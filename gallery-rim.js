const bleed = 4;
const lapDuration = 4600;

function roundedPerimeter(width, height, corner) {
  const left = bleed - .55;
  const top = bleed - .55;
  const right = bleed + width + .55;
  const bottom = bleed + height + .55;
  const radius = Math.min(corner + .55, width / 2, height / 2);
  const line = (x, y, endX, endY) => ({
    length: Math.hypot(endX - x, endY - y),
    point: t => [x + (endX - x) * t, y + (endY - y) * t],
  });
  const arc = (x, y, from) => ({
    length: radius * Math.PI / 2,
    point(t) {
      const angle = from + t * Math.PI / 2;
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    },
  });

  // The top edge travels right first; the following corners and edges continue clockwise.
  const segments = [
    line(left + radius, top, right - radius, top),
    arc(right - radius, top + radius, -Math.PI / 2),
    line(right, top + radius, right, bottom - radius),
    arc(right - radius, bottom - radius, 0),
    line(right - radius, bottom, left + radius, bottom),
    arc(left + radius, bottom - radius, Math.PI / 2),
    line(left, bottom - radius, left, top + radius),
    arc(left + radius, top + radius, Math.PI),
  ].filter(segment => segment.length > 0);
  const length = segments.reduce((sum, segment) => sum + segment.length, 0);

  return {
    length,
    point(distance) {
      let remaining = ((distance % length) + length) % length;
      for (const segment of segments) {
        if (remaining < segment.length) return segment.point(remaining / segment.length);
        remaining -= segment.length;
      }
      return segments[0].point(0);
    },
  };
}

function drawLight(paint, path, center, color) {
  const span = Math.min(138, path.length * .105);
  const steps = Math.ceil(span / 3.8);
  const start = center - span / 2;
  let [x, y] = path.point(start);
  paint.strokeStyle = color;
  for (let i = 0; i < steps; i++) {
    const [nextX, nextY] = path.point(start + span * (i + 1) / steps);
    paint.globalAlpha = .86 * Math.sin(Math.PI * (i + .5) / steps) ** 1.65;
    paint.beginPath();
    paint.moveTo(x, y);
    paint.lineTo(nextX, nextY);
    paint.stroke();
    x = nextX;
    y = nextY;
  }
}

export function mountGalleryRim(card, panel) {
  const canvas = document.createElement("canvas");
  const paint = canvas.getContext("2d");
  if (!paint) return;
  canvas.className = "gallery-rim";
  canvas.hidden = true;
  canvas.setAttribute("aria-hidden", "true");
  card.append(canvas);

  let path;
  let width;
  let height;
  let started;
  let frame = 0;

  function measure() {
    width = card.clientWidth;
    height = card.clientHeight;
    if (!width || !height) {
      path = null;
      return;
    }
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil((width + bleed * 2) * scale);
    canvas.height = Math.ceil((height + bleed * 2) * scale);
    paint.setTransform(scale, 0, 0, scale, 0, 0);
    paint.lineWidth = 1.45;
    paint.lineCap = "round";
    const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
    path = roundedPerimeter(width, height, radius);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.hidden = true;
  }

  function tick(now) {
    if (!path || !card.matches(":hover")) {
      stop();
      return;
    }
    const travel = Math.max(0, now - started) / lapDuration * path.length;
    paint.clearRect(0, 0, width + bleed * 2, height + bleed * 2);
    drawLight(paint, path, travel, "#95f5ff");
    drawLight(paint, path, travel + path.length / 2, "#ffabd9");
    paint.globalAlpha = 1;
    frame = requestAnimationFrame(tick);
  }

  card.addEventListener("pointerenter", event => {
    if (event.pointerType !== "mouse" || frame) return;
    measure();
    if (!path) return;
    started = performance.now();
    canvas.hidden = false;
    frame = requestAnimationFrame(tick);
  });
  card.addEventListener("pointerleave", stop);
  card.addEventListener("pointercancel", stop);
  new ResizeObserver(() => {
    if (frame) measure();
  }).observe(card);
}
