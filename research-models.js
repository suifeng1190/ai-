const routeColumns = 9;
const routeRows = 7;
const routeSize = routeColumns * routeRows;
const routeStart = routeColumns * 3;
const routeEnd = routeStart + routeColumns - 1;
const initialSlopes = [4, 5, 15, 29, 30, 31, 32, 33, 43, 46, 55, 56];

const offsets = {
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
};

function neighboringCell(index, dx, dy) {
  const column = index % routeColumns + dx;
  const row = Math.floor(index / routeColumns) + dy;
  return column >= 0 && column < routeColumns && row >= 0 && row < routeRows
    ? row * routeColumns + column : -1;
}

function findRoute(slopes, mode) {
  const distance = Array(routeSize).fill(Infinity);
  const previous = Array(routeSize).fill(-1);
  const frontier = new Set([routeStart]);
  distance[routeStart] = 0;

  // Search the same map with either unit steps or a charge for the terrain entered.
  while (frontier.size) {
    let current = -1;
    for (const index of frontier) {
      if (current === -1 || distance[index] < distance[current]) current = index;
    }
    if (current === routeEnd) break;
    frontier.delete(current);
    for (const [dx, dy] of Object.values(offsets)) {
      const next = neighboringCell(current, dx, dy);
      if (next < 0) continue;
      const cost = distance[current] + (mode === "cost" && slopes.has(next) ? 4 : 1);
      if (cost >= distance[next]) continue;
      distance[next] = cost;
      previous[next] = current;
      frontier.add(next);
    }
  }

  const cells = new Set();
  let total = 0;
  for (let index = routeEnd; index !== routeStart; index = previous[index]) {
    cells.add(index);
    total += slopes.has(index) ? 4 : 1;
  }
  const steps = cells.size;
  cells.add(routeStart);
  return {cells, steps, total};
}

function mountRoute(panel) {
  const grid = panel.querySelector(".route-grid");
  const controls = [...panel.querySelectorAll("[data-route-mode]")];
  const steps = panel.querySelector("[data-route-steps]");
  const cost = panel.querySelector("[data-route-cost]");
  let slopes = new Set(initialSlopes);
  let mode = "steps";
  let tabStop = 0;
  const cells = Array.from({length: routeSize}, (_, index) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.dataset.cell = index;
    if (index === routeStart || index === routeEnd) {
      cell.dataset.endpoint = index === routeStart ? "start" : "end";
      cell.textContent = index === routeStart ? "起" : "终";
      cell.disabled = true;
    }
    return cell;
  });
  grid.style.setProperty("--route-columns", routeColumns);
  grid.replaceChildren(...cells);

  function render() {
    const route = findRoute(slopes, mode);
    grid.dataset.mode = mode;
    for (const control of controls) control.setAttribute("aria-pressed", control.dataset.routeMode === mode);
    for (const [index, cell] of cells.entries()) {
      const slope = slopes.has(index);
      cell.dataset.terrain = slope ? "slope" : "level";
      cell.toggleAttribute("data-route", route.cells.has(index));
      cell.tabIndex = index === tabStop ? 0 : -1;
      const label = "第 " + (Math.floor(index / routeColumns) + 1) + " 行，第 "
        + (index % routeColumns + 1) + " 列";
      const terrain = slope ? "坡地，代价 4" : "平地，代价 1";
      const name = cell.disabled ? (index === routeStart ? "起点" : "终点") : terrain;
      cell.setAttribute("aria-label", label + "，" + name + (route.cells.has(index) ? "，在当前路线中" : ""));
      if (!cell.disabled) cell.setAttribute("aria-pressed", slope);
    }
    steps.textContent = route.steps;
    cost.textContent = route.total;
  }

  for (const control of controls) control.addEventListener("click", () => {
    mode = control.dataset.routeMode;
    render();
  });
  grid.addEventListener("click", event => {
    const cell = event.target.closest("button");
    if (!cell || cell.disabled) return;
    const index = Number(cell.dataset.cell);
    if (slopes.has(index)) slopes.delete(index);
    else slopes.add(index);
    tabStop = index;
    render();
  });
  grid.addEventListener("keydown", event => {
    if (!Object.hasOwn(offsets, event.key) || !event.target.matches("[data-cell]")) return;
    event.preventDefault();
    const [dx, dy] = offsets[event.key];
    let next = neighboringCell(Number(event.target.dataset.cell), dx, dy);
    if (next >= 0 && cells[next].disabled) next = neighboringCell(next, dx, dy);
    if (next < 0) return;
    cells[tabStop].tabIndex = -1;
    tabStop = next;
    cells[next].tabIndex = 0;
    cells[next].focus();
  });
  panel.querySelector("[data-route-reset]").addEventListener("click", () => {
    slopes = new Set(initialSlopes);
    render();
  });
  render();
}

// The independent sample positions are absent from all three fits.
const signal = x => 1.17 + .35 * x + .75 * x ** 2;
const trainingSamples = [.02, -.12, .11, -.15, .12, -.10, .08].map((noise, index) => {
  const x = (index - 3) * .308;
  return [x, signal(x) + noise];
});
const checkSamples = [-.98, -.72, -.43, -.14, .14, .43, .72, .98].map(x => [x, signal(x)]);

function fitPolynomial(samples, degree) {
  const size = degree + 1;
  const moment = power => samples.reduce((sum, [x]) => sum + x ** power, 0);
  const matrix = Array.from({length: size}, (_, row) => [
    ...Array.from({length: size}, (_, column) => moment(row + column)),
    samples.reduce((sum, [x, y]) => sum + y * x ** row, 0),
  ]);

  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    }
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    const divisor = matrix[column][column];
    matrix[column] = matrix[column].map(value => value / divisor);
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = matrix[row][column];
      matrix[row] = matrix[row].map((value, index) => value - matrix[column][index] * factor);
    }
  }
  return matrix.map(row => row[size]);
}

function meanError(samples, model) {
  return samples.reduce((sum, [x, y]) => sum + Math.abs(y - model(x)), 0) / samples.length;
}

function paintFit(canvas, context, model, checking) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const density = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  context.setTransform(density, 0, 0, density, 0, 0);
  const left = 30;
  const right = width - 11;
  const top = 12;
  const bottom = height - 24;
  const screenX = x => left + (x + 1) * .5 * (right - left);
  const screenY = y => bottom - (y - .65) / 3.2 * (bottom - top);

  context.font = '10px "Space Mono", monospace';
  context.fillStyle = "#b2bfd8";
  context.strokeStyle = "#61709460";
  context.lineWidth = 1;
  context.beginPath();
  for (const value of [1, 2, 3]) {
    const y = screenY(value);
    context.fillText(value, 13, y + 3);
    context.moveTo(left, y);
    context.lineTo(right, y);
  }
  for (const value of [-1, -.5, 0, .5, 1]) {
    const x = screenX(value);
    if (Number.isInteger(value)) context.fillText(String(value), x - 6, height - 8);
    context.moveTo(x, top);
    context.lineTo(x, bottom);
  }
  context.stroke();

  context.save();
  context.beginPath();
  context.rect(left - 4, top - 4, right - left + 8, bottom - top + 8);
  context.clip();
  context.beginPath();
  context.moveTo(screenX(-1), screenY(model(-1)));
  for (let index = 1; index <= 144; index++) {
    const x = index / 72 - 1;
    context.lineTo(screenX(x), screenY(model(x)));
  }
  context.strokeStyle = "#87e5ff";
  context.lineWidth = 2;
  context.stroke();

  context.fillStyle = "#ff98ca";
  for (const [x, y] of trainingSamples) {
    context.beginPath();
    context.arc(screenX(x), screenY(y), 3.6, 0, Math.PI * 2);
    context.fill();
  }
  if (checking) {
    context.fillStyle = "#ffc67d";
    for (const [x, y] of checkSamples) context.fillRect(screenX(x) - 3, screenY(y) - 3, 6, 6);
  }
  context.restore();
}

function mountFit(panel) {
  const canvas = panel.querySelector(".fit-chart");
  const context = canvas.getContext("2d");
  if (!context) return;
  const controls = [...panel.querySelectorAll("[data-fit-degree]")];
  const reveal = panel.querySelector("[data-fit-reveal]");
  const trainingError = panel.querySelector("[data-fit-training]");
  const checkError = panel.querySelector("[data-fit-check]");
  const legend = panel.querySelector("[data-fit-legend]");
  const finding = panel.querySelector("[data-fit-finding]");
  const models = new Map(controls.map(button => {
    const degree = button.dataset.fitDegree;
    const coefficients = fitPolynomial(trainingSamples, Number(degree));
    const model = x => coefficients.reduceRight((value, coefficient) => value * x + coefficient, 0);
    return [degree, model];
  }));
  let degree = "6";
  let checking = false;

  function draw() {
    paintFit(canvas, context, models.get(degree), checking);
  }

  function render() {
    const model = models.get(degree);
    for (const control of controls) control.setAttribute("aria-pressed", control.dataset.fitDegree === degree);
    trainingError.textContent = meanError(trainingSamples, model).toFixed(3);
    checkError.textContent = checking ? meanError(checkSamples, model).toFixed(3) : "—";
    reveal.setAttribute("aria-pressed", checking);
    reveal.textContent = checking ? "隐藏复核样本" : "显示复核样本";
    canvas.setAttribute("aria-label", checking ? "曲线与训练、复核样本的分布" : "曲线与训练样本的分布");
    legend.hidden = finding.hidden = !checking;
    draw();
  }

  for (const control of controls) control.addEventListener("click", () => {
    degree = control.dataset.fitDegree;
    render();
  });
  reveal.addEventListener("click", () => {
    checking = !checking;
    render();
  });
  new ResizeObserver(draw).observe(canvas);
  render();
}

const routePanel = document.querySelector("#route-model");
const fitPanel = document.querySelector("#fit-model");
if (routePanel) mountRoute(routePanel);
if (fitPanel) mountFit(fitPanel);
