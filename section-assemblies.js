import { mountGalleryRim } from "./gallery-rim.js";

const clamp = value => Math.min(1, Math.max(0, value));
const smooth = value => value * value * (3 - 2 * value);
const blend = (a, b, t) => a + (b - a) * t;
const random = Math.random;
const rainColors = ["#78eaff", "#b7edff", "#ff8fbe", "#ffd3a8"];

function wrapGalleryCard(panel) {
  const wrap = document.createElement("div");
  wrap.className = "gallery-card";
  panel.replaceWith(wrap);
  wrap.append(panel);
  mountGalleryRim(wrap, panel);
  return wrap;
}

function getSamples(element, box, pitch, heading, rain) {
  const image = element.querySelector("img");
  if (!heading && !image?.naturalWidth) return null;
  const sample = document.createElement("canvas");
  sample.width = Math.max(1, Math.ceil(box.width / pitch));
  sample.height = Math.max(1, Math.ceil(box.height / pitch));
  const paint = sample.getContext("2d", {willReadFrequently: true});
  if (!paint) return null;
  if (heading) {
    const title = element.querySelector("h2");
    const text = title.getBoundingClientRect();
    const font = getComputedStyle(title);
    paint.scale(1 / pitch, 1 / pitch);
    paint.font = font.fontWeight + " " + font.fontSize + " " + font.fontFamily;
    paint.textBaseline = "middle";
    paint.fillStyle = "#fff";
    if (rain) {
      // Measure each glyph in the laid-out heading so wrapped titles assemble in place.
      const node = title.firstChild;
      const range = document.createRange();
      for (let index = 0; index < node.length; index++) {
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const glyph = range.getBoundingClientRect();
        paint.fillText(node.data[index], glyph.left - box.left, glyph.top - box.top + glyph.height * .52);
      }
    } else {
      paint.fillText(title.textContent, 0, text.top - box.top + text.height * .54, box.width);
    }
  } else {
    const picture = image.getBoundingClientRect();
    paint.drawImage(image, (picture.left - box.left) / pitch, (picture.top - box.top) / pitch,
      picture.width / pitch, picture.height / pitch);
  }
  return {width: sample.width, pixels: paint.getImageData(0, 0, sample.width, sample.height).data};
}

function targetsFor(page, targets, paint, isCollision, rain) {
  const pageBox = page.getBoundingClientRect();
  const narrow = page.clientWidth < 650;
  const pitch = rain ? (narrow ? 6 : 8) : isCollision ? (narrow ? 6 : 10) : (narrow ? 5 : 7);
  const dots = [];
  for (const target of targets) {
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const x0 = box.left - pageBox.left;
    const y0 = box.top - pageBox.top;
    const heading = target.classList.contains("section-head");
    const samples = getSamples(target, box, pitch, heading, rain);
    const outline = isCollision && target.style.clipPath.match(/^path\("(.+)"\)$/);
    const path = outline && new Path2D(outline[1]);
    const inset = path ? target.offsetWidth / box.width : 1;
    const radius = rain && !heading ? parseFloat(getComputedStyle(target).borderTopLeftRadius) : 0;
    for (let row = 0; row * pitch < box.height; row++) {
      for (let column = 0; column * pitch < box.width; column++) {
        const x = (column + .5) * pitch;
        const y = (row + .5) * pitch;
        if (x0 + x < 6 || x0 + x > page.clientWidth - 6 || y0 + y < 12 || y0 + y > page.clientHeight - 10) continue;
        if (path && !paint.isPointInPath(path, x * inset, y)) continue;
        if (radius && Math.hypot(
          Math.max(0, radius - Math.min(x, box.width - x)),
          Math.max(0, radius - Math.min(y, box.height - y))
        ) > radius) continue;
        const i = (row * (samples?.width ?? 0) + column) * 4;
        const pixel = samples?.pixels;
        const light = pixel && pixel[i + 3] ? Math.max(pixel[i], pixel[i + 1], pixel[i + 2]) / 255 : 0;
        const rim = Math.min(x, y, box.width - x, box.height - y) < pitch * 1.6;
        const density = heading ? light * (rain ? .91 : .67)
          : rain ? (rim ? .68 : .11)
          : isCollision ? .14 + light * .23 : (rim ? .75 : .105 + .58 * light);
        if (random() > density) continue;
        dots.push({x: x0 + x, y: y0 + y, color: light > .24
          ? "rgb(" + pixel[i] + "," + pixel[i + 1] + "," + pixel[i + 2] + ")" : null,
          light, heading, rim});
      }
    }
  }
  return dots;
}

function collisionMotion(dot, width, height, delay) {
  const side = Math.abs(dot.x - width / 2) < width * .08
    ? (random() < .5 ? -1 : 1) : (dot.x < width / 2 ? -1 : 1);
  return {
    ...dot, delay, side,
    fromX: side < 0 ? -8 - random() * width * .17 : width + 8 + random() * width * .17,
    fromY: clamp(dot.y / height + (random() - .5) * .24) * height,
    hitX: width * .5 + side * (4 + random() * Math.min(38, width * .068)),
    hitY: blend(height * .53, dot.y, .42) + (random() - .5) * height * .14,
    rebound: (35 + random() * Math.min(124, width * .24)) * side,
    lift: (random() - .5) * height * .24,
    size: 2.3 + random() * Math.min(6.5, width * .013),
    glow: side < 0 ? (random() < .54 ? "#60ddff" : "#ab9bff") : (random() < .62 ? "#ff9d56" : "#ffc68f"),
  };
}

function streamMotion(dot, width, height) {
  const direction = Math.floor(random() * 6);
  const fromLeft = direction === 0 || direction === 4;
  const fromRight = direction === 1 || direction === 5;
  const fromX = fromLeft ? -18 - random() * 170 : fromRight ? width + 18 + random() * 170 : width * random();
  const fromY = direction === 2 ? -24 - random() * 155 : direction === 3 ? height + 20 + random() * 110
    : height * ((direction < 2 ? .14 : .75) + (random() - .5) * .41);
  const curl = (direction % 2 ? 1 : -1) * (.21 + random() * .20);
  const dx = dot.x - fromX;
  const dy = dot.y - fromY;
  const orange = direction % 2 === 0;
  return {
    ...dot, fromX, fromY, delay: random() * .24 + (dot.heading ? 0 : .045),
    travel: .45 + random() * .20,
    c1x: fromX + dx * .20 - dy * curl,
    c1y: fromY + dy * .20 + dx * curl,
    c2x: fromX + dx * .78 + dy * curl * .31,
    c2y: fromY + dy * .78 - dx * curl * .30,
    size: .85 + random() * 1.95,
    glow: orange ? (random() < .72 ? "#ff8c37" : "#ffd292") : (random() < .72 ? "#4aa9ff" : "#9deaff"),
  };
}

function rainMotion(dot, height) {
  const fromY = -24 - random() * 136;
  const distance = dot.y - fromY;
  const delay = dot.y / height * .19 + random() * .19;
  const fall = .19 + .15 * Math.sqrt(distance / (height + 160)) + random() * .08;
  const bounce = .10 + random() * .06;
  return {
    ...dot, fromY, delay, fall, bounce,
    lift: Math.min(47, 9 + distance * (.036 + random() * .027)),
    size: 1.8 + random() * (dot.heading ? 3.3 : 2.6),
    glow: rainColors[Math.floor(random() * rainColors.length)],
    fade: Math.max(delay + fall + bounce, dot.heading ? .64 : .75),
  };
}

function drawRainDot(paint, dot, time) {
  const elapsed = time - dot.delay;
  if (elapsed < 0) return;
  const fall = elapsed / dot.fall;
  const rebound = clamp((elapsed - dot.fall) / dot.bounce);
  const y = fall < 1 ? blend(dot.fromY, dot.y, fall ** 2)
    : dot.y - 4 * dot.lift * rebound * (1 - rebound);
  if (y < -24) return;
  const opacity = 1 - smooth(clamp((time - dot.fade) / (1 - dot.fade)));
  const alpha = opacity * (dot.heading || dot.rim ? .88 : .62);
  const x = dot.x - dot.size / 2;
  paint.fillStyle = dot.glow;
  if (fall < 1) {
    const tail = 4 + fall * 12;
    paint.globalAlpha = alpha * .22;
    paint.fillRect(dot.x - dot.size * .28, y - tail, dot.size * .56, tail - 2);
  }
  paint.globalAlpha = alpha;
  paint.fillRect(x, y - dot.size / 2, dot.size, dot.size);
}

function drawImpact(paint, width, height, time) {
  if (time < .43 || time > .67) return;
  const t = (time - .43) / .24;
  for (let i = 0; i < 112; i++) {
    const angle = i * 2.39996;
    const step = 10 + ((i * 1597) % 117) * t;
    const x = width / 2 + Math.cos(angle) * step;
    const y = height * .53 + Math.sin(angle) * step * .67;
    paint.globalAlpha = (1 - t) * (.39 + (i % 5) * .10);
    paint.fillStyle = i % 2 ? "#a5e6ff" : "#ffb978";
    paint.fillRect(x, y, 1.8 + i % 5, 1.8 + i % 5);
  }
}

function drawDot(paint, dot, time, isCollision) {
  const t = (time - dot.delay) / (isCollision ? 1 - dot.delay : dot.travel);
  if (t < 0) return;
  let x;
  let y;
  let tail;
  if (isCollision) {
    if (t < .44) {
      const approach = (t / .44) ** 1.56;
      x = blend(dot.fromX, dot.hitX, approach);
      y = blend(dot.fromY, dot.hitY, approach) + Math.sin(approach * Math.PI) * dot.lift * .38;
    } else if (t < .62) {
      const rebound = Math.sin(((t - .44) / .18) * Math.PI / 2);
      x = dot.hitX + dot.rebound * rebound;
      y = dot.hitY + dot.lift * rebound;
    } else {
      const settle = smooth(clamp((t - .62) / .34));
      x = blend(dot.hitX + dot.rebound, dot.x, settle);
      y = blend(dot.hitY + dot.lift, dot.y, settle);
    }
    tail = t < .76 ? .38 : 0;
  } else {
    const u = smooth(clamp(t));
    const v = 1 - u;
    x = v ** 3 * dot.fromX + 3 * v * v * u * dot.c1x + 3 * v * u * u * dot.c2x + u ** 3 * dot.x;
    y = v ** 3 * dot.fromY + 3 * v * v * u * dot.c1y + 3 * v * u * u * dot.c2y + u ** 3 * dot.y;
    tail = t < .90 ? .48 : 0;
  }
  const opacity = clamp(t * 10) * (1 - smooth(clamp((time - .74) / .26)));
  paint.fillStyle = isCollision && time > .79 && dot.color ? dot.color : dot.glow;
  if (tail && dot.lastX !== undefined) {
    paint.globalAlpha = opacity * .32;
    paint.fillRect(blend(x, dot.lastX, tail), blend(y, dot.lastY, tail), dot.size * .64, dot.size * .64);
  }
  paint.globalAlpha = opacity * (.56 + dot.light * .34);
  paint.fillRect(x, y, dot.size, dot.size);
  dot.lastX = x;
  dot.lastY = y;
}

const rippleColors = ["#b7f3ff", "#71c8ff", "#eba9cf"];
const rippleHighlights = ["#e9fdff", "#b0edff", "#ffdaf0"];

function makeRipple(width, height, pageTop) {
  const viewHeight = Math.min(height, window.innerHeight);
  const x = width / 2;
  const y = Math.min(height, Math.max(viewHeight / 2, viewHeight / 2 - pageTop));
  const extent = Math.hypot(width / 2, Math.max(y, height - y));
  const pitch = Math.max(7, Math.round(width / 162));
  const spacing = Math.max(pitch * 10, extent * .14);
  const band = Math.max(pitch * 3.1, extent * .038);
  const dots = [];

  // Anchor the screen grid at the impact point so the first squares start at its center.
  for (let row = y % pitch; row < height; row += pitch) {
    for (let column = x % pitch; column < width; column += pitch) {
      const distance = Math.hypot(column - x, row - y);
      dots.push({x: column, y: row, distance, grain: random()});
    }
  }
  return {x, y, extent, pitch, spacing, band, dots};
}

function drawRipple(paint, ripple, time) {
  const {extent, pitch, spacing, band, dots} = ripple;
  const front = (extent + spacing * 1.6) * time;
  const energy = clamp(time / .05) * (1 - smooth(clamp((time - .72) / .28)));

  for (const dot of dots) {
    const offset = front - dot.distance;
    const wave = Math.round(offset / spacing);
    if (wave < 0 || wave >= rippleColors.length) continue;
    const distanceFromCrest = Math.abs(offset - wave * spacing);
    const strength = 1 - distanceFromCrest / band - dot.grain * .44;
    if (strength <= 0) continue;
    const size = Math.round(pitch * (.26 + strength * .66));
    const falloff = 1 - .30 * dot.distance / extent;
    paint.globalAlpha = energy * strength * falloff * (1 - wave * .17);
    paint.fillStyle = strength > .68 ? rippleHighlights[wave] : rippleColors[wave];
    paint.fillRect(Math.round(dot.x - size / 2), Math.round(dot.y - size / 2), size, size);
  }
  return Math.max(0, front - band * .55);
}

function mountAssembly(page, parts, targets, mode) {
  const isCollision = mode === "collision";
  const rain = mode === "rain";
  const radial = mode === "ripple";
  const canvas = document.createElement("canvas");
  const paint = canvas.getContext("2d");
  if (!paint) return;
  canvas.className = "assembly-canvas";
  canvas.hidden = true;
  canvas.setAttribute("aria-hidden", "true");
  page.append(canvas);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const duration = radial ? 2160 : rain ? 2320 : isCollision ? 1600 : 1940;
  let entered = false;
  let frame = 0;
  let size;
  let resizeRipple;

  function finish(waiting = false) {
    cancelAnimationFrame(frame);
    frame = 0;
    resizeRipple = null;
    canvas.hidden = true;
    for (const part of parts) {
      part.style.removeProperty("--assembly-reveal");
      if (radial) {
        part.style.removeProperty("--ripple-x");
        part.style.removeProperty("--ripple-y");
      }
    }
    if (radial) page.style.removeProperty("--ripple-radius");
    if (waiting && !reduced.matches) page.dataset.assembly = "waiting";
    else delete page.dataset.assembly;
  }

  function start() {
    if (reduced.matches) return;
    let width, height, scale, ripple;

    function measureCanvas() {
      width = page.clientWidth;
      height = page.clientHeight;
      scale = Math.min(2, devicePixelRatio || 1);
      size = width + ":" + height;
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
    }

    function measureRipple() {
      const pageBox = page.getBoundingClientRect();
      ripple = makeRipple(width, height, pageBox.top);
      for (const part of parts) {
        const box = part.getBoundingClientRect();
        part.style.setProperty("--ripple-x", (ripple.x - box.left + pageBox.left) + "px");
        part.style.setProperty("--ripple-y", (ripple.y - box.top + pageBox.top) + "px");
        part.style.setProperty("--assembly-reveal", "1");
      }
    }

    measureCanvas();
    const points = radial ? [] : targetsFor(page, targets, paint, isCollision, rain);
    if (!radial && !points.length) { finish(); return; }
    paint.setTransform(scale, 0, 0, scale, 0, 0);
    const dots = points.map(dot => rain ? rainMotion(dot, height) : isCollision
      ? collisionMotion(dot, width, height, random() * .075) : streamMotion(dot, width, height));
    if (radial) {
      measureRipple();
      resizeRipple = () => {
        measureCanvas();
        paint.setTransform(scale, 0, 0, scale, 0, 0);
        measureRipple();
      };
    }
    const started = performance.now();
    canvas.hidden = false;
    page.dataset.assembly = "playing";
    function tick(now) {
      const t = clamp((now - started) / duration);
      if (t >= 1) { finish(); return; }
      paint.clearRect(0, 0, width, height);
      if (ripple) {
        page.style.setProperty("--ripple-radius", drawRipple(paint, ripple, t).toFixed(1) + "px");
        paint.globalAlpha = 1;
        frame = requestAnimationFrame(tick);
        return;
      }
      if (rain) {
        for (const dot of dots) drawRainDot(paint, dot, t);
      } else {
        for (const dot of dots) drawDot(paint, dot, t, isCollision);
      }
      if (isCollision) drawImpact(paint, width, height, t);
      paint.globalAlpha = 1;
      for (const [index, part] of parts.entries()) {
        const revealAt = rain ? .44 + index * .17 : isCollision ? .70 : .50 + Math.min(.19, index * .045);
        const revealEnd = rain && index === 0 ? .83 : 1;
        part.style.setProperty("--assembly-reveal", smooth(clamp((t - revealAt) / (revealEnd - revealAt))).toFixed(3));
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  finish(true);
  new IntersectionObserver(([entry]) => {
    const enoughVisible = radial
      ? entry.intersectionRect.height >= Math.min(page.clientHeight * .51, window.innerHeight * .61)
      : entry.intersectionRatio >= .28;
    if (enoughVisible && !entered) {
      entered = true;
      start();
    } else if (entry.intersectionRatio < .08) {
      entered = false;
      finish(true);
    }
  }, {threshold: radial ? [.08, .16, .24, .32, .40, .48, .56, .64, .72] : [.08, .28]}).observe(page);
  page.addEventListener("focusin", () => {
    if (page.hasAttribute("data-assembly")) {
      entered = true;
      finish();
    }
  });
  reduced.addEventListener("change", () => finish(!entered));
  new ResizeObserver(() => {
    if (!frame || size === page.clientWidth + ":" + page.clientHeight) return;
    if (resizeRipple) resizeRipple();
    else finish();
  }).observe(page);
}

const cases = document.querySelector("#cases");
const gallery = document.querySelector("#gallery");
if (cases) {
  mountAssembly(cases, [cases.querySelector(".case-covers")], [...cases.querySelectorAll(".case-cover")], "collision");
}
if (gallery) {
  const cards = Array.from(gallery.querySelectorAll(".research-comparison, .research-notes article"), wrapGalleryCard);
  const parts = [gallery.querySelector(".section-head"), ...cards];
  mountAssembly(gallery, parts, parts, "stream");
}
for (const [id, mode] of [["discussion", "rain"], ["research-subject", "ripple"]]) {
  const chapter = document.getElementById(id);
  if (!chapter) continue;
  const parts = [...chapter.querySelectorAll(".section-head, .summary-essay, .research-model")];
  mountAssembly(chapter, parts, parts, mode);
}
