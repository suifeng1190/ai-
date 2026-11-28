const trailDuration = 760;
const flashDuration = 470;

export function installPixelCursor(canvas, grid, drawCell, reducedMotion) {
  const context = canvas.getContext("2d");
  if (!context) return null;

  const trail = new Map();
  const flashes = [];
  let pointer = null;
  let frame = 0;

  function nearby(point, radius, draw) {
    const firstCol = Math.max(0, Math.floor(point.x - radius));
    const lastCol = Math.min(grid.columns - 1, Math.floor(point.x + radius));
    const firstRow = Math.max(0, Math.floor(point.y - radius));
    const lastRow = Math.min(grid.rows - 1, Math.floor(point.y + radius));
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const distance = Math.hypot(col + .5 - point.x, row + .5 - point.y);
        if (distance <= radius) draw(col, row, distance);
      }
    }
  }

  function fade(light, now) {
    const age = Math.max(0, now - light.time);
    return light.strength * Math.pow(Math.max(0, 1 - age / trailDuration), 1.65);
  }

  function leaveTrail(point, now) {
    nearby(point, 1.85, (col, row, distance) => {
      const variation = 1 - ((col * 43 + row * 59) & 7) * .048;
      const strength = Math.max(0, 1 - distance / 1.85) * .71 * variation;
      const key = row * grid.columns + col;
      const previous = trail.get(key);
      if (!previous || strength >= fade(previous, now)) {
        trail.set(key, {col, row, time: now, strength});
      }
    });
  }

  function paint(now) {
    frame = 0;
    context.clearRect(0, 0, grid.width, grid.height);
    for (const [key, light] of trail) {
      const strength = fade(light, now);
      if (strength < .018) {
        trail.delete(key);
      } else {
        drawCell(context, light.col, light.row, .36 + strength * .75, strength * .88);
      }
    }

    if (pointer) {
      nearby(pointer, 1.48, (col, row, distance) => {
        const strength = 1 - distance / 1.48;
        drawCell(context, col, row, .62 + strength * .27, strength * .68);
      });
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      const flash = flashes[i];
      const progress = Math.min(1, Math.max(0, now - flash.time) / flashDuration);
      if (progress >= 1) {
        flashes.splice(i, 1);
        continue;
      }

      const radius = .45 + 4.15 * progress;
      const remaining = Math.pow(1 - progress, 1.28);
      nearby(flash, radius + 1.22, (col, row, distance) => {
        const grain = .72 + ((col * 37 + row * 13) & 7) * .04;
        const ring = Math.max(0, 1 - Math.abs(distance - radius) / 1.16);
        const core = Math.max(0, 1 - distance / 1.65) * Math.max(0, 1 - progress * 4);
        const strength = Math.min(1, (ring * remaining * grain + core) * 1.23);
        if (strength > .02) {
          drawCell(context, col, row, .67 + strength * .33, strength);
        }
      });
    }

    context.globalAlpha = 1;
    if (trail.size || flashes.length) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function pointFor(event) {
    return {x: event.clientX / grid.stepX, y: event.clientY / grid.stepY};
  }

  function canGlow(event) {
    return !reducedMotion.matches && (event.pointerType === "mouse" || event.pointerType === "pen");
  }

  function move(event) {
    if (!canGlow(event)) return;
    const now = performance.now();
    const next = pointFor(event);
    if (pointer) {
      const dx = next.x - pointer.x;
      const dy = next.y - pointer.y;
      if (!dx && !dy) return;
      const steps = Math.min(48, Math.ceil(Math.hypot(dx, dy) / .45));
      for (let i = 1; i < steps; i++) {
        leaveTrail({x: pointer.x + dx * i / steps, y: pointer.y + dy * i / steps}, now);
      }
    }
    pointer = next;
    leaveTrail(pointer, now);
    schedule();
  }

  function flash(event) {
    if (event.button !== 0 || !canGlow(event)) return;
    pointer = pointFor(event);
    if (flashes.length === 4) flashes.shift();
    flashes.push({...pointer, time: performance.now()});
    schedule();
  }

  function leave() {
    pointer = null;
    schedule();
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    trail.clear();
    flashes.length = 0;
    context.clearRect(0, 0, grid.width, grid.height);
  }

  window.addEventListener("pointermove", move, {capture: true, passive: true});
  window.addEventListener("pointerdown", flash, {capture: true, passive: true});
  document.documentElement.addEventListener("pointerleave", leave, {passive: true});
  window.addEventListener("blur", leave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
  });
  reducedMotion.addEventListener("change", clear);

  return {
    resize() {
      canvas.width = Math.ceil(grid.width * grid.scale);
      canvas.height = Math.ceil(grid.height * grid.scale);
      context.setTransform(grid.scale, 0, 0, grid.scale, 0, 0);
      context.imageSmoothingEnabled = false;
      clear();
    }
  };
}
