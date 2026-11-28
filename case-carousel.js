const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = (value, count) => ((value % count) + count) % count;
const smoothstep = value => value * value * (3 - 2 * value);

function roundedCover(top, bottom, radius, scale) {
  const outline = [...top, ...bottom];
  const corners = new Set([0, top.length - 1, top.length, outline.length - 1]);
  const format = ([x, y]) => (x / scale).toFixed(2) + " " + y.toFixed(2);
  function toward([x, y], [endX, endY]) {
    const distance = Math.hypot(endX - x, endY - y);
    const t = Math.min(.84, radius / Math.max(distance, .01));
    return [x + (endX - x) * t, y + (endY - y) * t];
  }
  return outline.map((point, i) => {
    if (!corners.has(i)) return "L " + format(point);
    const entry = toward(point, outline[(i + outline.length - 1) % outline.length]);
    const exit = toward(point, outline[(i + 1) % outline.length]);
    return (i ? "L " : "M ") + format(entry) + " Q " + format(point) + " " + format(exit);
  }).join(" ") + " Z";
}

function makeMosaic(card) {
  const image = card.querySelector("img");
  const canvas = document.createElement("canvas");
  canvas.className = "case-mosaic";
  canvas.hidden = true;
  canvas.setAttribute("aria-hidden", "true");
  card.append(canvas);
  return {image, canvas, paint: canvas.getContext("2d"), last: ""};
}

function drawMosaic(layer, width, height, visibleWidth, amount, outward) {
  const {image, canvas, paint} = layer;
  canvas.hidden = !paint || !image.naturalWidth || amount < .015 || visibleWidth < 3;
  if (canvas.hidden) return;
  const size = 3 + 24 * amount;
  const columns = Math.max(2, Math.round(visibleWidth / size));
  const rows = Math.max(2, Math.round(height / size));
  const intensity = Math.round(amount * 20);
  const cropHeight = Math.round(height / 4) * 4;
  const key = [columns, rows, cropHeight, intensity, outward].join(":");
  if (key === layer.last) return;
  layer.last = key;
  canvas.width = columns;
  canvas.height = rows;
  paint.imageSmoothingQuality = "high";
  const zoom = Math.max(width / image.naturalWidth, cropHeight / image.naturalHeight);
  const sampleWidth = width / zoom;
  const sampleHeight = cropHeight / zoom;
  paint.drawImage(image, (image.naturalWidth - sampleWidth) / 2, (image.naturalHeight - sampleHeight) / 2,
    sampleWidth, sampleHeight, 0, 0, columns, rows);

  // The tiles at the outer edge dissolve into gaps and tinted reflections.
  const erosion = Math.max(0, (intensity - 6) / 14);
  const palette = ["#93f5ff80", "#eea2ff80", "#ffc39270"];
  for (let x = 0; x < columns; x++) {
    const distance = (outward > 0 ? x : columns - 1 - x) / (columns - 1);
    for (let y = 0; y < rows; y++) {
      const noise = Math.imul((x + 1) * 199 + (y + 1) * 313, 0x62a9d9ed) >>> 0;
      const grain = (noise & 1023) / 1023;
      if (grain < erosion * distance ** 2 * .58) {
        paint.clearRect(x, y, 1, 1);
      } else if (grain > 1 - erosion * distance * .15) {
        paint.fillStyle = palette[(noise >>> 12) % palette.length];
        paint.fillRect(x, y, 1, 1);
      }
    }
  }
}

export function mountCaseCarousel(track) {
  const cards = Array.from(track.querySelectorAll(".case-cover"));
  const mosaics = cards.map(makeMosaic);
  const count = cards.length;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 750px)");
  let position = Math.floor(count / 2);
  let centered = -1;
  let layout;
  let animation;
  let frame = 0;
  let drag;
  let suppressClick = false;
  let wheelTimer = 0;
  let wheelStart = 0;

  function paint() {
    if (!layout) return;
    const {width, height, cardWidth, cardHeight, pitch, bend} = layout;
    const shape = x => {
      const t = x / (width * .53);
      return -bend * Math.tanh(t * (.24 + 1.52 * t * t));
    };
    const center = wrap(Math.round(position), count);
    if (center !== centered) {
      centered = center;
      cards.forEach((card, index) => {
        card.tabIndex = index === center ? 0 : -1;
        card.toggleAttribute("data-centered", index === center);
      });
    }

    cards.forEach((card, index) => {
      // At the wrap point the edge of the card is facing the viewer.
      const offset = wrap(index - position + count / 2, count) - count / 2;
      const edge = smoothstep(clamp((Math.abs(offset) - 1.03) / .47, 0, 1));
      const scale = Math.max(.008, 1 - edge);
      const x = offset * pitch;
      const halfWidth = cardWidth * scale / 2;
      const left = shape(x - halfWidth);
      const right = shape(x + halfWidth);
      const top = (height - cardHeight) / 2;
      const upper = [];
      const lower = [];
      const insetUpper = [];
      const insetLower = [];
      const inset = Math.min(.27, 1.8 / (2 * halfWidth));
      const radius = Math.min(19, halfWidth * .64);
      let overscan = 0;

      for (let segment = 0; segment <= 14; segment++) {
        const t = segment / 14;
        const shift = shape(x + (2 * t - 1) * halfWidth);
        upper.push([t * 2 * halfWidth, top + shift]);
        lower.unshift([t * 2 * halfWidth, top + shift + cardHeight]);
        const inner = inset + (1 - inset * 2) * t;
        const innerShift = shape(x + (2 * inner - 1) * halfWidth);
        insetUpper.push([inner * 2 * halfWidth, top + innerShift + 2.2]);
        insetLower.unshift([inner * 2 * halfWidth, top + innerShift + cardHeight - 2.2]);
        overscan = Math.max(overscan, Math.abs(shift - (left + (right - left) * t)));
      }

      const imageHeight = cardHeight + overscan * 2 + 10;
      const outline = roundedCover(upper, lower, radius, scale);
      const insetPath = roundedCover(insetUpper, insetLower, Math.max(0, radius - 2), scale);
      card.style.clipPath = 'path("' + outline + '")';
      card.style.setProperty("--cover-bevel", 'path(evenodd, "' + outline + " " + insetPath + '")');
      card.style.transform = "translate3d(" + (x - cardWidth / 2).toFixed(2) + "px, 0, 0) scaleX(" + scale.toFixed(4) + ")";
      card.style.opacity = (1 - edge).toFixed(4);
      card.style.pointerEvents = edge > .87 ? "none" : "";
      card.style.setProperty("--cover-image-height", imageHeight.toFixed(2) + "px");
      card.style.setProperty("--cover-image-top", ((height + left + right - imageHeight) / 2).toFixed(2) + "px");
      card.style.setProperty("--cover-image-skew", Math.atan((right - left) / cardWidth).toFixed(5) + "rad");
      card.style.setProperty("--cover-text-bottom", (top + cardHeight + Math.min(left, right)).toFixed(2) + "px");
      const outward = offset < 0 ? -1 : 1;
      const amount = smoothstep(clamp((Math.abs(offset) - .53) / .92, 0, 1));
      card.style.setProperty("--cover-pixel-edge", (118 - 127 * amount).toFixed(1) + "%");
      card.style.setProperty("--cover-pixel-direction", outward < 0 ? "to left" : "to right");
      card.style.setProperty("--cover-pixel-blur", (.24 + amount * .54).toFixed(2) + "px");
      drawMosaic(mosaics[index], cardWidth, imageHeight, halfWidth * 2, amount, outward);
      if (compact.matches) {
        const label = 1 - smoothstep(clamp((Math.abs(offset) - .10) / .14, 0, 1));
        card.style.setProperty("--cover-label-opacity", label.toFixed(3));
      }
    });
  }

  function requestPaint() {
    if (frame) return;
    frame = requestAnimationFrame(now => {
      frame = 0;
      if (animation) {
        const progress = reducedMotion.matches ? 1 : clamp((now - animation.start) / animation.duration, 0, 1);
        const eased = 1 - (1 - progress) ** 3;
        position = animation.from + (animation.to - animation.from) * eased;
        if (progress === 1) {
          position = wrap(animation.to, count);
          animation = null;
        }
      }
      paint();
      if (animation) requestPaint();
    });
  }

  function settle(target) {
    const distance = Math.abs(target - position);
    if (distance < .002 || reducedMotion.matches) {
      position = wrap(target, count);
      animation = null;
    } else {
      animation = {from: position, to: target, start: performance.now(), duration: Math.min(610, 300 + distance * 145)};
    }
    requestPaint();
  }

  function gestureTarget(start, momentum, minimum) {
    const initial = Math.round(start);
    const target = Math.round(position + momentum);
    const travel = position - start;
    return target === initial && Math.abs(travel) >= minimum ? initial + Math.sign(travel) : target;
  }

  function resize() {
    const width = track.clientWidth;
    const height = track.clientHeight;
    if (!width || !height) return;
    const gap = Math.round(clamp(width * .017, 12, 22));
    const cardWidth = Math.floor(compact.matches
      ? Math.min(width * .74, 342)
      : (width - gap * (count - 1) - 4) / count);
    const bend = Math.min(compact.matches ? 54 : 104, height * .165);
    const cardHeight = height - 2 * bend - 16;
    layout = {width, height, cardWidth, cardHeight, pitch: cardWidth + gap, bend};
    track.style.setProperty("--cover-width", cardWidth + "px");
    paint();
  }

  track.setAttribute("data-ready", "");
  resize();
  for (const {image} of mosaics) image.addEventListener("load", requestPaint, {once: true});
  new ResizeObserver(resize).observe(track);

  track.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const destination = (animation?.to ?? Math.round(position)) + direction;
    settle(destination);
    cards[wrap(destination, count)].focus({preventScroll: true});
  });

  track.addEventListener("wheel", event => {
    if (!layout || drag || event.ctrlKey || !event.cancelable) return;
    const axis = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!axis) return;
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? layout.width : 1;
    const delta = axis * unit;
    event.preventDefault();
    if (!wheelTimer) wheelStart = position;
    clearTimeout(wheelTimer);
    animation = null;
    position += delta / layout.pitch;
    requestPaint();
    wheelTimer = setTimeout(() => {
      wheelTimer = 0;
      settle(gestureTarget(wheelStart, 0, .09));
    }, 125);
  }, {passive: false});

  track.addEventListener("pointerdown", event => {
    if (!layout || drag || !event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    const target = animation?.to ?? Math.round(position);
    animation = null;
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, start: position, target,
      lastX: event.clientX, lastTime: event.timeStamp, velocity: 0, active: false,
    };
  });

  window.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(dy)) return;
      track.setPointerCapture(event.pointerId);
      drag.active = true;
      suppressClick = true;
      track.setAttribute("data-dragging", "");
    }

    const elapsed = event.timeStamp - drag.lastTime;
    if (elapsed > 0) {
      const instant = (event.clientX - drag.lastX) / elapsed;
      drag.velocity = elapsed > 95 ? 0 : drag.velocity * .36 + instant * .64;
    }
    drag.lastX = event.clientX;
    drag.lastTime = event.timeStamp;
    position = drag.start - dx / layout.pitch;
    requestPaint();
  }, {passive: true});

  function finishDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const {active, lastTime, velocity, start, target} = drag;
    drag = null;
    track.removeAttribute("data-dragging");
    if (!active) {
      settle(target);
      return;
    }
    const released = event.type === "pointerup";
    const throwDistance = released && event.timeStamp - lastTime < 90
      ? clamp(-velocity * 115 / layout.pitch, -.78, .78)
      : 0;
    settle(released ? gestureTarget(start, throwDistance, 36 / layout.pitch) : Math.round(position));
  }

  window.addEventListener("pointerup", finishDrag, {passive: true});
  window.addEventListener("pointercancel", finishDrag, {passive: true});
  track.addEventListener("lostpointercapture", event => {
    if (event.target === track) finishDrag(event);
  });
  track.addEventListener("click", event => {
    if (!suppressClick || event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, {capture: true});
}
