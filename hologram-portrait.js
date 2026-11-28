import { createPortraitGaze } from "./portrait-gaze.js";

const cell = 4;
const fringe = 7;

function distanceField(silhouette, width, height, target) {
  const distances = Float32Array.from(silhouette, value => value === target ? 0 : Infinity);
  for (const step of [1, -1]) {
    for (let y = step === 1 ? 0 : height - 1; y >= 0 && y < height; y += step) {
      for (let x = step === 1 ? 0 : width - 1; x >= 0 && x < width; x += step) {
        const i = y * width + x;
        const previous = x - step;
        const row = y - step;
        if (previous >= 0 && previous < width) {
          distances[i] = Math.min(distances[i], distances[i - step] + 1);
        }
        if (row >= 0 && row < height) {
          distances[i] = Math.min(distances[i], distances[row * width + x] + 1);
          if (x > 0) distances[i] = Math.min(distances[i], distances[row * width + x - 1] + Math.SQRT2);
          if (x + 1 < width) distances[i] = Math.min(distances[i], distances[row * width + x + 1] + Math.SQRT2);
        }
      }
    }
  }
  return distances;
}

function grain(index) {
  const bits = Math.imul(index ^ (index >>> 13), 0x85ebca6b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
}

function preparePortrait(image) {
  const portrait = document.createElement("canvas");
  const padding = (fringe + 1) * cell;
  const width = 672;
  const height = Math.round(width * image.naturalHeight / image.naturalWidth);
  const columns = Math.ceil((width + 2 * padding) / cell);
  const rows = Math.ceil((height + 2 * padding) / cell);
  portrait.width = columns * cell;
  portrait.height = rows * cell;
  const paint = portrait.getContext("2d", {willReadFrequently: true});
  if (!paint) return null;
  paint.imageSmoothingQuality = "high";
  paint.drawImage(image, padding, padding, width, height);
  const pixels = paint.getImageData(0, 0, portrait.width, portrait.height);
  const {data} = pixels;
  const silhouette = Uint8Array.from({length: columns * rows}, (_, i) => {
    const x = i % columns * cell + cell / 2;
    const y = Math.floor(i / columns) * cell + cell / 2;
    return Number(data[(y * portrait.width + x) * 4 + 3] > 112);
  });
  const inside = distanceField(silhouette, columns, rows, 0);
  const outside = distanceField(silhouette, columns, rows, 1);
  const particles = [];
  const emitters = [];

  for (let i = 0; i < silhouette.length; i++) {
    const x = i % columns * cell;
    const y = Math.floor(i / columns) * cell;
    const seed = grain(i + 41);
    if (inside[i] < fringe) {
      const falloff = 1 - inside[i] / fringe;
      const opacity = seed < falloff * .66 ? .08 + (1 - falloff) * .64 : 1 - falloff * .31;
      for (let py = y; py < y + cell; py++) {
        for (let px = x; px < x + cell; px++) {
          const alpha = (py * portrait.width + px) * 4 + 3;
          data[alpha] *= opacity;
        }
      }
    }
    const spread = 1 - outside[i] / fringe;
    if (!silhouette[i] && spread > 0 && seed < .63 * spread ** 1.7) {
      const dot = {x, y, size: grain(i + 9021) > .36 ? cell - 1 : cell - 2,
        alpha: (.12 + spread * .66) * (.49 + grain(i + 93) * .51)};
      particles.push(dot);
      if (outside[i] <= 2.5 && y < padding + height * .94 && grain(i + 6819) < .52) {
        const life = 850 + grain(i + 547) * 1050;
        const period = life + 220 + grain(i + 719) * 770;
        const across = (x - padding) / width;
        emitters.push({
          ...dot, life, period, phase: grain(i + 2891) * period, age: Infinity,
          rise: 33 + grain(i + 3973) * 73,
          drift: Math.sign(across - .5) * (4 + grain(i + 6271) * 22),
          sway: (grain(i + 53) - .5) * 12,
          color: across < .39 ? "#ff8ddc" : across > .61 ? "#83efff" : "#d9a6ff",
        });
      }
    }
  }

  paint.putImageData(pixels, 0, 0);
  paint.globalCompositeOperation = "source-atop";
  paint.fillStyle = "rgba(20, 6, 42, .20)";
  for (let y = 0; y < portrait.height; y += 4) paint.fillRect(0, y, portrait.width, 1);
  paint.globalCompositeOperation = "source-over";
  const fringeColor = paint.createLinearGradient(padding, 0, width + padding, 0);
  fringeColor.addColorStop(0, "#ff74dc");
  fringeColor.addColorStop(.46, "#ce95ff");
  fringeColor.addColorStop(1, "#71f0ff");
  paint.fillStyle = fringeColor;
  for (const dot of particles) {
    paint.globalAlpha = dot.alpha;
    paint.fillRect(dot.x, dot.y, dot.size, dot.size);
  }
  return {portrait, artwork: {padding, width, height}, emitters};
}

function createFringeDrift(portraitCanvas, emitters, rig) {
  const layer = document.createElement("canvas");
  const paint = layer.getContext("2d");
  if (!paint || !emitters.length) return null;
  const {width, height} = portraitCanvas;
  layer.width = width;
  layer.height = height;
  layer.className = "hologram-drift";
  layer.setAttribute("aria-hidden", "true");
  portraitCanvas.before(layer);

  const clear = () => paint.clearRect(0, 0, width, height);
  function draw(time, head) {
    clear();
    for (const dot of emitters) {
      const previousAge = dot.age;
      const age = (time + dot.phase) % dot.period;
      dot.age = age;
      if (age >= dot.life) continue;
      if (previousAge >= dot.life || age < previousAge) {
        dot.startX = dot.x + rig.headOffsetX(dot.y, head.x);
        dot.startY = dot.y + rig.headOffsetY(dot.y, head.y);
      }
      const progress = age / dot.life;
      const rise = Math.min(dot.rise, Math.max(0, dot.startY - 3));
      const x = dot.startX + dot.drift * progress + dot.sway * Math.sin(Math.PI * progress);
      const y = dot.startY - rise * progress * (.85 + .15 * progress);
      paint.globalAlpha = (.48 + dot.alpha * .65) *
        Math.min(1, progress / .13) * (1 - progress) ** 1.55;
      paint.fillStyle = dot.color;
      paint.fillRect(Math.round(x), Math.round(y), dot.size, dot.size);
    }
    paint.globalAlpha = 1;
  }
  return {draw, clear};
}

function tinted(source, color, canvas = document.createElement("canvas")) {
  if (canvas.width !== source.width) canvas.width = source.width;
  if (canvas.height !== source.height) canvas.height = source.height;
  const paint = canvas.getContext("2d");
  paint.globalCompositeOperation = "source-over";
  paint.clearRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(source, 0, 0);
  paint.globalCompositeOperation = "multiply";
  paint.fillStyle = color;
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.globalCompositeOperation = "destination-in";
  paint.drawImage(source, 0, 0);
  return canvas;
}

const signedClamp = value => Math.max(-1, Math.min(1, value));

function approach(state, target, elapsed, response) {
  const blend = 1 - Math.exp(-elapsed / response);
  const x = Math.abs(state.x - target.x) < .0015 ? target.x : state.x + (target.x - state.x) * blend;
  const y = Math.abs(state.y - target.y) < .0015 ? target.y : state.y + (target.y - state.y) * blend;
  const changed = x !== state.x || y !== state.y;
  state.x = x;
  state.y = y;
  return changed;
}

async function mountPortrait(figure) {
  const image = figure.querySelector("img");
  const canvas = figure.querySelector("canvas");
  const paint = canvas.getContext("2d");
  if (!paint) return;
  try {
    await image.decode();
  } catch {
    return;
  }
  const prepared = preparePortrait(image);
  if (!prepared) return;
  const {portrait, artwork, emitters} = prepared;
  const {width, height} = portrait;
  canvas.width = width;
  canvas.height = height;
  const rig = createPortraitGaze(portrait, artwork);
  const drift = createFringeDrift(canvas, emitters, rig);
  const channels = [
    {color: "#ff244d", offset: -20, opacity: .73},
    {color: "#34ff93", offset: 4, opacity: .52},
    {color: "#4c77ff", offset: 21, opacity: .71},
  ].map(channel => ({...channel, layer: tinted(portrait, channel.color)}));
  const strength = [1, .68, .86, .39, .55, .20];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const target = {x: 0, y: 0};
  const eyes = {x: 0, y: 0};
  const head = {x: 0, y: 0};
  let source = portrait;
  let visible = false;
  let timeout;
  let frame = 0;
  let previousFrame = 0;
  let driftTime = 0;
  let lastStep = -1;
  let glitch;

  function paintFrame(step) {
    paint.clearRect(0, 0, width, height);
    paint.drawImage(source, 0, 0);
    if (step < 0) return;
    const layers = channels.map(channel => {
      if (source === portrait) return channel.layer;
      channel.live = tinted(source, channel.color, channel.live);
      return channel.live;
    });
    for (const [i, band] of glitch.bands.entries()) {
      if ((i + step) % 5 === 4) continue;
      const {y, height: line, shift} = band;
      const dx = Math.round(shift * strength[step]);
      paint.clearRect(0, y, width, line);
      paint.globalAlpha = .76;
      paint.drawImage(source, 0, y, width, line, dx, y, width, line);
      paint.globalCompositeOperation = "screen";
      for (const [index, {offset, opacity}] of channels.entries()) {
        paint.globalAlpha = opacity * (.52 + strength[step] * .48);
        const split = Math.round(offset * strength[step]);
        paint.drawImage(layers[index], 0, y, width, line, dx + split, y, width, line);
      }
      paint.globalAlpha = 1;
      paint.globalCompositeOperation = "source-over";
    }
  }
  paintFrame(-1);
  figure.dataset.hologram = "";

  function canAnimate() {
    return visible && !document.hidden && !reduced.matches;
  }

  function requestFrame() {
    if (!frame && canAnimate()) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = 0;
    if (!canAnimate()) {
      update();
      return;
    }
    const elapsed = previousFrame ? Math.min(50, now - previousFrame) : 16;
    previousFrame = now;
    const eyesMoved = approach(eyes, target, elapsed, 46);
    const headMoved = approach(head, target, elapsed, 144);
    if (eyesMoved || headMoved) {
      source = eyes.x || eyes.y || head.x || head.y
        ? rig.render(head.x, head.y, signedClamp(eyes.x - head.x * .26), signedClamp(eyes.y - head.y * .22))
        : portrait;
    }
    let step = glitch ? Math.floor(Math.max(0, now - glitch.start) / 70) : -1;
    if (step >= strength.length) {
      step = -1;
      glitch = null;
      delete figure.dataset.glitching;
      schedule();
    }
    if (eyesMoved || headMoved || step !== lastStep) {
      paintFrame(step);
      lastStep = step;
    }
    if (drift) {
      driftTime += elapsed;
      drift.draw(driftTime, head);
    }
    if (drift || glitch || eyesMoved || headMoved) frame = requestAnimationFrame(draw);
    else previousFrame = 0;
  }

  function burst() {
    if (!canAnimate()) return;
    glitch = {
      start: performance.now(),
      bands: [.19, .34, .465, .60, .755].map((part, i) => ({
        y: Math.round(height * (part + (Math.random() - .5) * .10)),
        height: 8 + Math.round(Math.random() * 19),
        shift: (i % 2 ? -1 : 1) * (18 + Math.round(Math.random() * 27)),
      })),
    };
    figure.dataset.glitching = "";
    requestFrame();
  }

  function schedule(first = false) {
    clearTimeout(timeout);
    if (canAnimate()) {
      timeout = setTimeout(burst, first ? 1250 + Math.random() * 850 : 2200 + Math.random() * 1700);
    }
  }

  function update() {
    cancelAnimationFrame(frame);
    frame = previousFrame = 0;
    lastStep = -1;
    glitch = null;
    target.x = target.y = eyes.x = eyes.y = head.x = head.y = 0;
    source = portrait;
    delete figure.dataset.glitching;
    paintFrame(-1);
    drift?.clear();
    if (drift) requestFrame();
    schedule(true);
  }

  function rest() {
    target.x = target.y = 0;
    requestFrame();
  }

  window.addEventListener("pointermove", event => {
    if (!canAnimate() || event.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    const fit = Math.min(box.width / width, box.height / height);
    const anchorX = box.left + box.width / 2 + (rig.anchorX - width / 2) * fit;
    const anchorY = box.top + box.height / 2 + (rig.anchorY - height / 2) * fit;
    target.x = signedClamp((event.clientX - anchorX) / (window.innerWidth * .43));
    target.y = signedClamp((event.clientY - anchorY) / (window.innerHeight * .40));
    requestFrame();
  }, {passive: true});
  window.addEventListener("pointerout", event => {
    if (event.pointerType === "mouse" && !event.relatedTarget) rest();
  }, {passive: true});
  window.addEventListener("blur", rest);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .24;
    update();
  }, {threshold: .24}).observe(figure);
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
}

for (const figure of document.querySelectorAll(".digital-human")) mountPortrait(figure);
