import { paintRosePortrait } from "./rose-portrait.js";
import { installPixelCursor } from "./cursor.js";

const palette = [
  [0, [7, 2, 3]],
  [.13, [42, 5, 4]],
  [.27, [81, 9, 10]],
  [.43, [142, 17, 22]],
  [.58, [193, 26, 28]],
  [.71, [228, 55, 23]],
  [.82, [250, 128, 51]],
  [.91, [255, 181, 97]],
  [1, [252, 235, 190]]
];
const sunPalette = [
  [0, [8, 3, 3]],
  [.17, [64, 16, 6]],
  [.39, [139, 53, 14]],
  [.62, [213, 104, 27]],
  [.82, [252, 166, 65]],
  [1, [255, 219, 151]]
];
const colorSteps = 48;
const clamp = value => Math.min(1, Math.max(0, value));

function colorAt(heat, stops) {
  const stop = stops.findIndex(([level]) => level >= heat);
  const [upper, bright] = stops[stop];
  const [lower, dark] = stops[Math.max(0, stop - 1)];
  const weight = (heat - lower) / (upper - lower || 1);
  return dark.map((channel, i) => channel + (bright[i] - channel) * weight);
}

function makePhosphorTiles(atlas, grid, stops) {
  const {stepX, stepY} = grid;
  atlas.width = colorSteps * stepX;
  atlas.height = stepY;
  const context = atlas.getContext("2d");
  const width = stepX - Math.max(1, Math.round(stepX * .045));
  const height = stepY - Math.max(1, Math.round(stepY * .055));
  const bands = stepX < 16 ? [.87, 1, .88] : [.82, 1, .93, .86];

  for (let level = 0; level < colorSteps; level++) {
    const color = colorAt(level / (colorSteps - 1), stops);
    const x = level * stepX;
    const phosphor = gain => "rgb(" + color.map(channel => Math.round(channel * gain)).join(" ") + ")";
    context.fillStyle = phosphor(.66);
    context.fillRect(x, 0, width, height);
    for (const [i, gain] of bands.entries()) {
      const start = Math.round(i * width / bands.length);
      const end = Math.round((i + 1) * width / bands.length) - 1;
      context.fillStyle = phosphor(gain);
      context.fillRect(x + start, 0, Math.max(1, end - start), height);
    }
  }
}

function makeSunlight({columns, rows}) {
  const glow = value => Math.exp(-(value ** 2));
  // The light source sits offscreen. The beams widen as they cross toward the lower left.
  return Float32Array.from({length: columns * rows}, (_, index) => {
    const fromRight = 1.045 - (index % columns + .5) / columns;
    const fromTop = (Math.floor(index / columns) + .5) / rows + .075;
    const distance = Math.hypot(fromRight, fromTop);
    const cross = (fromTop - fromRight * .68) / (.062 + fromRight * .17);
    const flare = .74 * glow(distance / .255);
    const falloff = glow(distance / .99);
    const rays = .37 * glow(cross * .73)
      + .18 * glow((cross + .82) / .24)
      + .20 * glow((cross - .43) / .25)
      + .12 * glow((cross - 1.44) / .32);
    return clamp(flare + rays * falloff);
  });
}

function installRoseScreen(background, cursorLayer) {
  const screen = background.getContext("2d");
  const sample = document.createElement("canvas");
  const sampler = sample.getContext("2d", {willReadFrequently: true});
  if (!screen || !sampler) return;

  const rose = paintRosePortrait();
  const atlas = document.createElement("canvas");
  const sunAtlas = document.createElement("canvas");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const grid = {width: 0, height: 0, scale: 0, stepX: 1, stepY: 1, columns: 0, rows: 0};
  const started = performance.now();
  let grain;
  let sunlight;
  let animation = 0;
  let lastPaint = 0;

  function drawCell(context, col, row, heat, opacity = 1, tiles = atlas) {
    const {stepX, stepY} = grid;
    const level = Math.round(clamp(heat) * (colorSteps - 1));
    context.globalAlpha = opacity;
    context.drawImage(tiles, stepX * level, 0, stepX, stepY, col * stepX, row * stepY, stepX, stepY);
  }

  const cursor = installPixelCursor(cursorLayer, grid, drawCell, reducedMotion);

  // Keep the same viewport grid above the active case dialog and its backdrop.
  const dialog = document.querySelector(".detail-modal");
  if (dialog) {
    const moveCursorLayer = () => (dialog.open ? dialog : document.body).append(cursorLayer);
    new MutationObserver(moveCursorLayer).observe(dialog, { attributeFilter: ["open"] });
  }

  function paint(now) {
    const {width, height, stepX, stepY, columns, rows} = grid;
    const moving = !reducedMotion.matches;
    const time = moving ? (now - started) / 1000 : 0;
    const narrow = width <= 750;
    const sway = Math.sin(time * Math.PI * 2 / 22);
    const drift = sway * Math.min(50, width * .038);
    const centerX = width * (narrow ? .53 : .56) + drift;
    const centerY = height * (narrow ? .53 : .54);
    const size = Math.min(height * .89, width * (narrow ? 1.03 : .94), 940)
      * (1 + Math.sin(time * .62) * .008);
    const roseWidth = size * rose.width / rose.height;

    sampler.clearRect(0, 0, columns, rows);
    sampler.save();
    sampler.scale(1 / stepX, 1 / stepY);
    sampler.translate(centerX, centerY);
    sampler.rotate(sway * .012);
    sampler.drawImage(rose, -roseWidth / 2, -size / 2, roseWidth, size);
    sampler.restore();

    const colors = sampler.getImageData(0, 0, columns, rows).data;
    screen.clearRect(0, 0, width, height);

    // A soft travelling scan varies the exposure while the phosphor lattice stays fixed.
    for (let row = 0; row < rows; row++) {
      const light = .991 + .018 * Math.sin(row * .44 - time * 1.22) + .014 * Math.sin(time * .94);
      const petalHeight = ((row + .5) * stepY - centerY) / size;
      for (let col = 0; col < columns; col++) {
        const index = row * columns + col;
        const sun = sunlight[index];
        const opacity = colors[index * 4 + 3] / 255;
        const exposure = light + grain[index];
        if (opacity < 1 && sun > .032) drawCell(screen, col, row, sun * exposure, 1, sunAtlas);
        if (!opacity) continue;
        const signal = colors[index * 4] / 255;
        const petalOffset = ((col + .5) * stepX - centerX) / roseWidth;
        const facing = clamp(.57 + petalOffset * .67 - petalHeight * .84);
        const warmth = .10 + facing * .33 + sun * .40;
        const highlight = Math.max(0, signal - .34) * warmth;
        drawCell(screen, col, row, (signal * (1 + warmth * .19) + highlight) * exposure, opacity);
      }
    }
    lastPaint = now;
  }

  function fit() {
    const width = background.clientWidth;
    const height = background.clientHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    if (!width || !height || (width === grid.width && height === grid.height && scale === grid.scale)) return;

    const stepX = Math.round(Math.min(25, Math.max(8, Math.min(width, height) * .021)));
    const stepY = Math.round(stepX * .87);
    const columns = Math.ceil(width / stepX);
    const rows = Math.ceil(height / stepY);
    Object.assign(grid, {width, height, scale, stepX, stepY, columns, rows});
    background.width = Math.ceil(width * scale);
    background.height = Math.ceil(height * scale);
    screen.setTransform(scale, 0, 0, scale, 0, 0);
    screen.imageSmoothingEnabled = false;
    sample.width = columns;
    sample.height = rows;
    sampler.imageSmoothingQuality = "high";
    grain = Float32Array.from({length: columns * rows}, (_, i) => {
      const bits = Math.imul(i ^ (i >>> 5), 0x45d9f3b);
      return ((bits & 255) / 255 - .5) * .042;
    });
    sunlight = makeSunlight(grid);
    makePhosphorTiles(atlas, grid, palette);
    makePhosphorTiles(sunAtlas, grid, sunPalette);
    cursor?.resize();
    paint(performance.now());
  }

  function schedule() {
    if (!animation && !reducedMotion.matches && !document.hidden) {
      animation = requestAnimationFrame(now => {
        animation = 0;
        if (now - lastPaint >= 1000 / 30) paint(now);
        schedule();
      });
    }
  }

  function refreshMotion() {
    cancelAnimationFrame(animation);
    animation = 0;
    if (document.hidden) return;
    paint(performance.now());
    schedule();
  }

  fit();
  new ResizeObserver(fit).observe(background);
  window.addEventListener("resize", fit, {passive: true});
  document.addEventListener("visibilitychange", refreshMotion);
  reducedMotion.addEventListener("change", refreshMotion);
  schedule();
}

const background = document.querySelector(".pixel-flower");
const cursorLayer = document.querySelector(".pixel-cursor");
if (background && cursorLayer) installRoseScreen(background, cursorLayer);
