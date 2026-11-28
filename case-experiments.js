const ZERO_ORDINATES = [
  14.134725, 21.022040, 25.010858, 30.424876,
  32.935062, 37.586178, 40.918719, 43.327073
];
const INITIAL_SPREAD = .13;
const TURN = 2 * Math.PI;

function makePlot(canvas, paint) {
  const context = canvas.getContext("2d");
  const draw = () => {
    const {clientWidth: width, clientHeight: height} = canvas;
    if (!context || !width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelsWide = Math.round(width * ratio);
    const pixelsHigh = Math.round(height * ratio);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    context.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
    context.clearRect(0, 0, width, height);
    paint(context, width, height);
  };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  return {draw, dispose: () => observer.disconnect()};
}

function strokeLine(context, x1, y1, x2, y2, color) {
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}

function zeroPosition(width, height, ordinate) {
  return [(width + 22) / 2, height - 36 - (ordinate - 10) / 35 * (height - 62)];
}

function paintZeros(context, width, height, selected) {
  const left = 44;
  const right = width - 22;
  const [middle] = zeroPosition(width, height, 10);
  const top = 26;
  const bottom = height - 36;
  const y = ordinate => zeroPosition(width, height, ordinate)[1];
  context.font = "11px system-ui, sans-serif";
  context.textBaseline = "middle";
  context.textAlign = "left";
  context.fillStyle = "#c0cde3";
  context.fillText("虚部 t", 12, 13);
  context.textAlign = "right";
  for (const tick of [10, 20, 30, 40]) {
    strokeLine(context, left, y(tick), right, y(tick), "#8190b02a");
    context.fillText(String(tick), left - 8, y(tick));
  }
  strokeLine(context, left, top, left, bottom, "#8190b076");
  strokeLine(context, right, top, right, bottom, "#8190b076");
  strokeLine(context, middle, top, middle, bottom, "#79e5f49c");
  context.textAlign = "center";
  context.fillText("0", left, bottom + 15);
  context.fillText("½", middle, bottom + 15);
  context.fillText("1", right, bottom + 15);
  context.textAlign = "right";
  context.fillText("实部", right, height - 9);

  ZERO_ORDINATES.forEach((ordinate, index) => {
    const current = index + 1 === selected;
    if (current) {
      strokeLine(context, middle, y(ordinate), right, y(ordinate), "#ff9fc379");
      context.shadowBlur = 14;
      context.shadowColor = "#fe82c5";
    }
    context.fillStyle = current ? "#ffe3f4" : index < selected ? "#79e5f4" : "#546078";
    context.beginPath();
    context.arc(middle, y(ordinate), current ? 5 : 3, 0, TURN);
    context.fill();
    context.shadowBlur = 0;
  });
}

function paintTube(context, width, height, stretch) {
  const radius = Math.min(width * .18, height * .34) / Math.sqrt(stretch);
  const halfLength = width * .10 * stretch;
  const project = (along, angle) => [
    width / 2 + along * halfLength + Math.cos(angle) * radius * .32,
    height / 2 - along * halfLength * .17 + Math.sin(angle) * radius
  ];
  const glow = context.createLinearGradient(0, 0, width, height);
  glow.addColorStop(0, "#f69fc1");
  glow.addColorStop(.54, "#b2fff8");
  glow.addColorStop(1, "#5ebcf6");

  const start = project(-1, 0);
  const end = project(1, 0);
  context.setLineDash([4, 5]);
  strokeLine(context, 12, start[1] + (start[0] - 12) * .17,
    width - 12, end[1] - (width - 12 - end[0]) * .17, "#93a2c44e");
  context.setLineDash([]);

  const drawCurve = (pointAt, segments) => {
    context.beginPath();
    context.moveTo(...pointAt(0));
    for (let index = 1; index <= segments; index++) {
      context.lineTo(...pointAt(index / segments));
    }
    context.stroke();
  };
  for (let ring = 0; ring <= 12; ring++) {
    context.strokeStyle = ring % 3 === 0 ? "#81ddf47a" : "#81ddf436";
    drawCurve(t => project(ring / 6 - 1, t * TURN), 36);
  }
  context.strokeStyle = glow;
  context.shadowColor = "#58e6f1";
  context.shadowBlur = 6;
  for (let strand = 0; strand < 6; strand++) {
    drawCurve(t => project(t * 2 - 1, (t * 1.45 + strand / 6) * TURN), 78);
  }
  context.shadowBlur = 0;
}

function paintDiffusion(context, width, height, spread) {
  const tile = Math.max(4, Math.floor(Math.min(width, height) / 33));
  const length = Math.min(width, height) / 2;
  const peak = INITIAL_SPREAD / spread;
  for (let y = height / 2 % tile; y < height; y += tile) {
    for (let x = width / 2 % tile; x < width; x += tile) {
      const dx = (x + tile / 2 - width / 2) / length;
      const dy = (y + tile / 2 - height / 2) / length;
      const level = peak * Math.exp(-(dx * dx + dy * dy) / spread);
      const light = Math.sqrt(level);
      context.fillStyle = `hsl(${290 + 122 * light} 84% ${7 + light * 73}%)`;
      context.fillRect(x, y, tile - 1, tile - 1);
    }
  }
}

export function mountCaseExperiment(experiment) {
  const type = experiment.dataset.caseExperiment;
  const controls = Object.fromEntries(
    Array.from(experiment.querySelectorAll("input[type=range]"), input => [input.dataset.parameter, input])
  );
  const readings = Object.fromEntries(
    Array.from(experiment.querySelectorAll("[data-reading]"), node => [node.dataset.reading, node])
  );
  const canvases = experiment.querySelectorAll("canvas");
  const read = name => Number(controls[name].value);
  const set = (name, value) => {
    const reading = readings[name];
    if (reading.textContent !== value) reading.textContent = value;
    controls[name]?.setAttribute("aria-valuetext", value);
  };
  const plots = [];
  let update;
  if (type === "zeros") {
    plots.push(makePlot(canvases[0], (context, width, height) => {
      paintZeros(context, width, height, read("index"));
    }));
    update = () => {
      const index = read("index");
      set("index", `${index} / ${ZERO_ORDINATES.length}`);
      set("ordinate", ZERO_ORDINATES[index - 1].toFixed(6));
      plots[0].draw();
    };
    const canvas = canvases[0];
    canvas.addEventListener("click", event => {
      const {clientWidth: width, clientHeight: height} = canvas;
      let distance = 13;
      let selected = 0;
      ZERO_ORDINATES.forEach((ordinate, index) => {
        const [x, y] = zeroPosition(width, height, ordinate);
        const candidate = Math.hypot(x - event.offsetX, y - event.offsetY);
        if (candidate >= distance) return;
        distance = candidate;
        selected = index + 1;
      });
      if (!selected) return;
      controls.index.value = selected;
      update();
    });
  } else if (type === "stretch") {
    plots.push(makePlot(canvases[0], (context, width, height) => {
      paintTube(context, width, height, read("length"));
    }));
    update = () => {
      const stretch = read("length");
      set("length", `${stretch.toFixed(1)} 倍`);
      set("area", `${Math.round(100 / stretch)}%`);
      set("vorticity", `${stretch.toFixed(1)} 倍`);
      plots[0].draw();
    };
  } else {
    const spread = () => INITIAL_SPREAD + 4 * read("viscosity") * read("time");
    plots.push(
      makePlot(canvases[0], (context, width, height) => paintDiffusion(context, width, height, INITIAL_SPREAD)),
      makePlot(canvases[1], (context, width, height) => paintDiffusion(context, width, height, spread()))
    );
    plots[0].draw();
    update = () => {
      set("viscosity", read("viscosity").toFixed(2));
      set("time", read("time").toFixed(1));
      set("peak", `${Math.round(100 * INITIAL_SPREAD / spread())}%`);
      set("width", `${Math.sqrt(spread() / INITIAL_SPREAD).toFixed(2)} 倍`);
      plots[1].draw();
    };
  }

  const play = experiment.querySelector("[data-experiment-play]");
  const playLabel = play?.textContent;
  const metrics = experiment.querySelector(".model-metrics");
  let frame = 0;
  const stop = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = playLabel;
    metrics.removeAttribute("aria-busy");
  };
  play?.addEventListener("click", () => {
    if (frame) {
      stop();
      return;
    }
    const control = controls.length || controls.time;
    const min = Number(control.min);
    const max = Number(control.max);
    const step = Number(control.step);
    const startValue = Number(control.value) === max ? min : Number(control.value);
    const startTime = performance.now();
    const duration = 2800;
    play.textContent = "暂停";
    metrics.setAttribute("aria-busy", "true");
    const animate = now => {
      const value = Math.min(max, startValue + (now - startTime) / duration * (max - min));
      const next = Math.min(max, min + Math.round((value - min) / step) * step).toFixed(1);
      if (Number(control.value) !== Number(next)) {
        control.value = next;
        update();
      }
      if (value === max) stop();
      else frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
  });
  for (const input of Object.values(controls)) {
    input.addEventListener("input", () => {
      stop();
      update();
    });
  }
  update();
  return () => {
    stop();
    plots.forEach(plot => plot.dispose());
  };
}
