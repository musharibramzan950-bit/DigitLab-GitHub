"use strict";

const find = selector => document.querySelector(selector);
const pad = find("#pad");
const samples = JSON.parse(find("#sample-data").textContent);
const sampleButtons = [...document.querySelectorAll("#examples button")];
const bars = [...document.querySelectorAll("#bars li")];
let strokes = [];
let sampleIndex = null;
let activePointer = null;
let latest = null;
let pending = null;
let timer;
let coordinateScale = 1;

function drawLines(canvas, lines, color, width, scale, cx, cy) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const line of lines) {
    ctx.beginPath();
    ctx.moveTo(...line[0]);
    // Midpoints keep pen movement smooth without overshooting corners.
    for (let i = 1; i < line.length - 1; i++) {
      const [x, y] = line[i], [nextX, nextY] = line[i + 1];
      ctx.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    ctx.lineTo(...line.at(-1));
    ctx.stroke();
  }
  ctx.restore();
}

function sizeCanvas(canvas) {
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  return ratio;
}

function renderPad() {
  const ink = getComputedStyle(pad).color;
  if (sampleIndex !== null) {
    const scale = Math.min(pad.width, pad.height) / 181;
    drawLines(pad, strokes, ink, 10, scale, 50, 55);
  } else {
    drawLines(pad, strokes, ink, 8, coordinateScale, 0, 0);
  }
}

function syncDrawing() {
  find("#hint").textContent = sampleIndex !== null ? "Draw here to replace the sample" : "Draw a digit";
  find("#hint").hidden = sampleIndex === null && strokes.length > 0;
  find("#hint").classList.toggle("empty", !strokes.length);
  find("#clear").disabled = find("#undo").disabled = !strokes.length;
  const palette = getComputedStyle(document.documentElement);
  sampleButtons.forEach((button, i) => {
    button.setAttribute("aria-pressed", String(i === sampleIndex));
    const color = palette.getPropertyValue(i === sampleIndex ? "--accent" : "--text");
    drawLines(button.firstElementChild, samples[i], color, 11, .43, 50, 50);
  });
  renderPad();
}

function resize() {
  if (!pad.clientWidth) return;
  sizeCanvas(pad);
  // Preserve proportions across screen rotations and keep existing strokes in view.
  coordinateScale = Math.min(pad.width, pad.height) / 180;
  if (sampleIndex === null) {
    for (const [x, y] of strokes.flat()) {
      coordinateScale = Math.min(coordinateScale,
        pad.width / (2 * Math.abs(x) + 8), pad.height / (2 * Math.abs(y) + 8));
    }
  }
  renderPad();
  drawWave();
}

function drawWave() {
  const wave = find("#wave");
  sizeCanvas(wave);
  const ctx = wave.getContext("2d");
  ctx.scale(wave.width / 450, wave.height / 130);
  // A field of dots follows the contour of a sine wave across the banner.
  for (let row = 0; row < 36; row++) {
    const t = row / 35;
    for (let col = 0; col < 58; col++) {
      const s = col / 57;
      const x = 219 + col * 4.3;
      const y = 144 - 63 * s + (t - .5) * (60 + s * 87) + 30 * Math.sin(6 * s - t * 3.6);
      ctx.fillStyle = "rgba(255,255,255," + s * (.13 + .44 * Math.sin(t * Math.PI)) + ")";
      ctx.beginPath();
      ctx.arc(x, y, .7 + .5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function pointFrom(event) {
  const rect = pad.getBoundingClientRect();
  return ["x", "y"].map(axis => {
    const size = axis === "x" ? "width" : "height";
    const cursor = axis === "x" ? event.clientX : event.clientY;
    const pos = Math.max(0, Math.min(1, (cursor - rect[axis]) / rect[size]));
    return Math.round((pos - .5) * pad[size] / coordinateScale * 10) / 10;
  });
}

function cancelPrediction() {
  clearTimeout(timer);
  pending?.abort();
  pending = null;
  latest = null;
  find("#view-input").disabled = true;
  find("#message").hidden = true;
}

function setDrawing(lines, index = null) {
  activePointer = null;
  cancelPrediction();
  strokes = lines;
  sampleIndex = index;
  syncDrawing();
  if (strokes.length) predict();
  else showResult(null);
}

sampleButtons.forEach((button, i) => {
  button.addEventListener("click", () => setDrawing(samples[i], i));
});
find("#clear").onclick = () => setDrawing([]);
find("#undo").onclick = () => setDrawing(sampleIndex !== null ? [] : strokes.slice(0, -1));

pad.addEventListener("pointerdown", event => {
  if (activePointer !== null || event.button !== 0) return;
  pad.setPointerCapture(event.pointerId);
  activePointer = event.pointerId;
  if (sampleIndex !== null) strokes = [];
  if (!strokes.length) coordinateScale = Math.min(pad.width, pad.height) / 180;
  sampleIndex = null;
  cancelPrediction();
  showResult(null);
  strokes.push([pointFrom(event)]);
  syncDrawing();
});

function addPoint(event) {
  const line = strokes.at(-1);
  const [x, y] = pointFrom(event), [px, py] = line.at(-1);
  if (Math.hypot(x - px, y - py) >= .7) line.push([x, y]);
}

pad.addEventListener("pointermove", event => {
  if (activePointer !== event.pointerId) return;
  for (const point of event.getCoalescedEvents?.() || []) addPoint(point);
  addPoint(event);
  renderPad();
});

function finishStroke(event) {
  if (activePointer !== event.pointerId) return;
  if (event.type === "pointerup") addPoint(event);
  activePointer = null;
  renderPad();
  timer = setTimeout(predict, 130);
}
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  pad.addEventListener(type, finishStroke);
}

function percent(value) {
  return (100 * value).toFixed(1) + "%";
}

function showResult(result) {
  latest = result;
  find("#view-input").disabled = !result;
  find("#answer").textContent = result?.digit ?? "–";
  find("#score").textContent = result ? percent(result.probabilities[result.digit]) : "–";
  bars.forEach((row, i) => {
    const p = result?.probabilities[i] ?? 0;
    row.classList.toggle("winner", i === result?.digit);
    row.querySelector(".track div").style.width = p * 100 + "%";
    row.querySelector(".amount").textContent = result ? percent(p) : "–";
    row.title = result ? "Digit " + i + " · " + (p * 100).toFixed(3) + "%" : "";
  });
}

async function predict() {
  cancelPrediction();
  const controller = new AbortController();
  pending = controller;
  const message = find("#message");
  const status = find("#status");
  try {
    const response = await fetch("/api/predict", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({strokes}),
      signal: controller.signal,
    });
    const result = await response.json();
    if (pending !== controller) return;
    status.classList.remove("offline");
    status.textContent = "Model ready";
    if (response.ok) {
      showResult(result);
    } else {
      showResult(null);
      message.textContent = result.error;
      message.hidden = false;
    }
  } catch {
    if (pending !== controller) return;
    showResult(null);
    status.classList.add("offline");
    status.textContent = "Offline";
    message.textContent = "Cannot reach DigitLab. Check that the Python server is running.";
    const retry = document.createElement("button");
    retry.textContent = "Retry";
    retry.onclick = predict;
    message.append(retry);
    message.hidden = false;
  }
}

find("#view-input").onclick = () => {
  if (!latest) return;
  const points = strokes.flat();
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const span = Math.max(right - left, bottom - top);
  drawLines(find("#original"), strokes, "#1d1c31", span * .085,
    234 / span, (left + right) / 2, (top + bottom) / 2);
  find("#pixel-grid").replaceChildren(...latest.pixels.flat().map(value => {
    const square = document.createElement("i");
    square.style.opacity = .045 + .955 * value / 16;
    square.title = value + " / 16";
    return square;
  }));
  find("#pixels").showModal();
};

find("#help").onclick = () => find("#guide").showModal();
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.addEventListener("click", event => {
    if (event.target.closest("a")) dialog.close();
    const box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
  });
});

function updatePage() {
  const insights = location.hash === "#insights";
  find("#insights").hidden = !insights;
  find("#playground").hidden = insights;
  document.querySelectorAll("nav a").forEach(link => {
    if (link.hash === (insights ? "#insights" : "#playground")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  resize();
}
window.addEventListener("hashchange", updatePage);
document.addEventListener("keydown", event => {
  if (find("dialog[open]") || find("#playground").hidden || activePointer !== null) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    find("#undo").click();
  } else if (event.key === "Delete") {
    find("#clear").click();
  }
});

const root = document.documentElement;
const theme = find("#theme");
theme.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
theme.onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  theme.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  syncDrawing();
};

new ResizeObserver(resize).observe(pad);
new ResizeObserver(drawWave).observe(find(".result"));
updatePage();
setDrawing(samples[7], 7);
