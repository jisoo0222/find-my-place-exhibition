const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const format = new Intl.NumberFormat("ko-KR");
const money = (value) => format.format(value);
const rankLabel = (rank) => String(rank).padStart(2, "0");
const text = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const numberText = (value) => value.split(/(\d[\d,]*(?:\.\d+)?)/).map((part, i) =>
  i % 2 ? `<span class="number">${part}</span>` : text(part)).join("");

// The data file uses its original indicator order. Display it in the order of the Figma controls.
const categories = [
  { label: "교통·이동", sourceIndex: 3, profile: [0, .14, .33, .57, .82, 1, .95, .72, .45, .23, .09, 0],
    area: [0, .14, .28, .37, .68, .98, .93, .62, .33, .18, .08, 0] },
  { label: "소비·상권", sourceIndex: 1, profile: [0, .15, .31, .57, .84, .98, .99, .77, .52, .28, .11, 0],
    area: [0, .13, .26, .39, .65, .98, .91, .65, .47, .32, .16, 0] },
  { label: "의료·안전", sourceIndex: 2, profile: [0, .13, .31, .51, .80, .98, .92, .66, .51, .34, .11, 0],
    area: [0, .17, .37, .66, .91, 1, .78, .53, .57, .48, .22, 0] },
  { label: "여가·문화", sourceIndex: 0, profile: [0, .12, .27, .57, .79, .87, .93, .96, .71, .49, .22, 0],
    area: [0, .21, .42, .81, .98, .87, .78, .90, .95, .63, .25, 0] },
  { label: "생활·편의", sourceIndex: 4, profile: [0, .16, .31, .50, .65, .82, .96, .92, .69, .46, .15, 0],
    area: [0, .12, .34, .51, .67, .82, .94, 1, .89, .55, .22, 0] },
].map((category) => ({ ...category, colors: placePalettes[category.sourceIndex] }));

const defaults = [30, 25, 20, 15, 10];
const defaultBudget = 65;
const screenNames = ["cover", "background", "settings", "intro", "rhythm", "cards", "result", "directory"];
const budgetField = $("#budget");
const budgetRange = $("#budget-range");
const dial = $("#budget-dial");
const minBudget = Number(budgetRange.min);
const maxBudget = Number(budgetRange.max);
const coverCanvas = $("#cover-wave");
const openingWaves = { cover: coverCanvas, background: $("#background-wave"), intro: $("#intro-wave-canvas") };
const coverTouch = $(".cover-wave-touch");
const coverRippleDuration = 760;
let coverRipples = [];
let lastCoverTouch = -Infinity;
const budgetCanvas = $("#budget-wave");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const weightBox = $("#weights");
const list = $("#districts");
const recommendationBudget = $("#recommendation-budget");
const recommendationEmpty = $("#recommendation-empty");
const recommendationAlbum = $(".recommendation-album");
const compareRecommendation = $("#compare-label").closest("button");
const directoryList = $("#all-districts");
const directorySort = $("#directory-sort");
const resultDistrict = $("#result-district");
const directoryComparison = $("#directory-comparison");
const directoryCompareDock = $(".directory-compare-dock");
const colorPanel = $(".color-compare");
const switcher = $(".spectrum-switch");
const frequencyGraph = $("#frequency-graph");
const rhythmCanvas = $("#rhythm-wave");
const rhythmArt = rhythmCanvas.parentElement;
const screenWaves = { ...openingWaves, settings: budgetCanvas, rhythm: rhythmCanvas };
const currentFlips = new Set();
const directoryFlips = new Set();
let screen = null;
let budget = defaultBudget;
let shares = [...defaults];
let myTone;
let selectedDistrict = null;
let selectedByUser = false;
let chartMode = "overlay";
let statusTimer;
let resultScroll;

function gradient(colors) {
  return `linear-gradient(180deg, ${colors[0]}, ${colors[1]} 63%, ${colors[2]})`;
}

const introPalette = $("#intro-palette");
// Horizontal peaks measured from the shared opening wave artwork.
const introPeaks = [.1276, .3047, .5026, .6953, .8776];
let previewStarted = 0;
const previewLevels = categories.map(() => 0);
const previewBeats = categories.map(() => 0);
let introBudgetFrame = null;
introPalette.innerHTML = categories.map(({ label, colors }, i) => {
  const offset = (introPeaks[i] * categories.length - i - .5) * 100;
  return `<li style="--gradient:${gradient(colors)};--palette-shift:${offset}%">
    <span class="palette-label"><i aria-hidden="true"></i>${label}</span>
  </li>`;
}).join("");
const paletteItems = $$("li", introPalette);

// Rounding the largest remainders keeps the displayed percentages exactly at 100.
function distribute(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((value) => total * (sum ? value / sum : 1 / weights.length));
  const result = exact.map(Math.floor);
  const remaining = total - result.reduce((a, b) => a + b, 0);
  const order = exact.map((value, index) => ({ index, remainder: value - result[index] }));
  order.sort((a, b) => b.remainder - a.remainder);
  order.slice(0, remaining).forEach(({ index }) => { result[index] += 1; });
  return result;
}

function regionIndicators(place) {
  return categories.map(({ sourceIndex }) => place.indicators[sourceIndex]);
}

function recommendedPlaces(withinBudget = false) {
  const personalProfile = toneProfile(myTone);
  return districts.map((place, index) => {
    const score = districtProfiles[index].reduce((sum, channel, i) =>
      sum + (channel - personalProfile[i]) ** 2, 0);
    return { place, index, score };
  }).filter(({ place }) => !withinBudget || place.rent <= budget)
    .sort((a, b) => a.score - b.score || a.place.overall - b.place.overall).slice(0, 6);
}

function budgetStatus(rent) {
  const difference = rent - budget;
  if (difference === 0) return "예산과 같음";
  return `${money(Math.abs(difference))}만 원 ${difference > 0 ? "초과" : "여유"}`;
}

const dialGeometry = { width: 619.429, height: 542, x: 309.715, y: 271, radius: 205.2, sweep: Math.PI * .75 };
const dialActiveArc = $(".dial-progress", dial);
const dialDemo = $(".dial-demo", dial);
const demoArc = $("path", dialDemo);
const demoMarker = $("circle", dialDemo);
let dialDrag = null;
let budgetIntensity;
let budgetDemoStart = null;
let budgetDemoShown = false;

function dialPoint(angle, radius = dialGeometry.radius) {
  const { x, y } = dialGeometry;
  return [x + Math.sin(angle) * radius, y - Math.cos(angle) * radius];
}

function dialArc(start, end, radius) {
  if (end <= start) return "";
  const [x1, y1] = dialPoint(start, radius);
  const [x2, y2] = dialPoint(end, radius);
  return `M${x1} ${y1} A${radius} ${radius} 0 ${Number(end - start > Math.PI)} 1 ${x2} ${y2}`;
}

$(".dial-labels", dial).innerHTML = Array.from({ length: 7 }, (_, i) => {
  const { width, height, radius, sweep } = dialGeometry;
  const [x, y] = dialPoint((i / 3 - 1) * sweep, radius + 55);
  const value = minBudget + i * (maxBudget - minBudget) / 6;
  return `<span class="dial-label" style="left:${x / width * 100}%;top:${y / height * 100}%">${value}</span>`;
}).join("");

const hitAngles = Array.from({ length: 49 }, (_, i) => (i / 24 - 1) * (dialGeometry.sweep + .1));
const hitPoint = (angle, offset) => {
  const [x, y] = dialPoint(angle, dialGeometry.radius + offset);
  return `${x / dialGeometry.width * 100}% ${y / dialGeometry.height * 100}%`;
};
const hitOutline = [...hitAngles.map((angle) => hitPoint(angle, 64)),
  ...hitAngles.reverse().map((angle) => hitPoint(angle, -64))];
$(".dial-hit", dial).style.clipPath = `polygon(${hitOutline.join(",")})`;

function budgetProgress() {
  return (budget - minBudget) / (maxBudget - minBudget);
}

function renderDial() {
  const { width, height, radius, sweep } = dialGeometry;
  const angle = (budgetProgress() * 2 - 1) * sweep;
  const [x, y] = dialPoint(angle);
  dial.style.setProperty("--thumb-x", `${x / width * 100}%`);
  dial.style.setProperty("--thumb-y", `${y / height * 100}%`);
  dialActiveArc.setAttribute("d", dialArc(-sweep, angle, radius));
}

function startBudgetDemo(delay) {
  if (budgetDemoShown || motionPreference.matches) return;
  budgetDemoShown = true;
  budgetScreen.dataset.budgetDemo = "waiting";
  budgetDemoStart = performance.now() + delay;
  scheduleSignalFrame();
}

function stopBudgetDemo() {
  if (budgetDemoStart === null) return;
  budgetDemoStart = null;
  dialDemo.style.removeProperty("opacity");
  delete budgetScreen.dataset.budgetDemo;
}

function previewBudgetIntensity(now) {
  if (budgetDemoStart === null || now < budgetDemoStart) return budgetIntensity;
  const time = now - budgetDemoStart;
  const returnAt = 2050;
  const returnDuration = 670;
  const waveDelay = 80;
  if (time >= returnAt + returnDuration + waveDelay) {
    stopBudgetDemo();
    return budgetIntensity;
  }

  if (budgetScreen.dataset.budgetDemo === "waiting") budgetScreen.dataset.budgetDemo = "playing";
  const pulse = (elapsed) => smoothStep(clamp(elapsed / 640, 0, 1))
    * (1 - smoothStep(clamp((elapsed - returnAt) / returnDuration, 0, 1)));
  const change = budgetIntensity <= .65 ? .33 : -.33;
  const movement = pulse(time);
  const { radius, sweep } = dialGeometry;
  const current = (budgetIntensity * 2 - 1) * sweep;
  const tip = current + 2 * sweep * change * movement;
  const track = radius + 6;
  const [x, y] = dialPoint(tip, track);
  demoMarker.setAttribute("cx", x);
  demoMarker.setAttribute("cy", y);
  demoArc.setAttribute("d", dialArc(Math.min(current, tip), Math.max(current, tip), track));
  dialDemo.style.opacity = Math.min(.9, movement * 2);
  return budgetIntensity + change * pulse(time - waveDelay);
}

function setBudget(value, syncField = true) {
  stopBudgetDemo();
  budget = clamp(Math.round(value), minBudget, maxBudget);
  if (syncField) budgetField.value = budget;
  budgetRange.value = budget;
  budgetRange.setAttribute("aria-valuetext", `${budget}만 원`);
  $("#mine-summary").innerHTML = `월세 예산 <span class="number">${money(budget)}</span>만 원`;
  budgetIntensity = budgetProgress();
  renderDial();
  scheduleSignalFrame();
}

budgetField.addEventListener("input", () => {
  budgetField.value = budgetField.value.replace(/\D/g, "");
  const value = Number(budgetField.value);
  if (value >= minBudget && value <= maxBudget) setBudget(value, false);
});
budgetField.addEventListener("change", () => setBudget(budgetField.value ? Number(budgetField.value) : budget));
budgetField.addEventListener("keydown", (event) => {
  if (event.key === "Enter") budgetField.blur();
  if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  setBudget(budget + (event.key === "ArrowUp" ? 1 : -1));
});
budgetRange.addEventListener("input", () => setBudget(Number(budgetRange.value)));
dial.addEventListener("pointerdown", stopBudgetDemo);
dial.addEventListener("focusin", stopBudgetDemo);

function dialOffset(event) {
  const box = dial.getBoundingClientRect();
  return [
    (event.clientX - box.left) * dialGeometry.width / box.width - dialGeometry.x,
    (event.clientY - box.top) * dialGeometry.height / box.height - dialGeometry.y,
  ];
}

function setDialAngle(angle) {
  const { sweep } = dialGeometry;
  const progress = clamp((angle / sweep + 1) / 2, 0, 1);
  const next = Math.round(minBudget + progress * (maxBudget - minBudget));
  if (next !== budget) setBudget(next);
}

dial.addEventListener("pointerdown", (event) => {
  if (dialDrag || event.target.closest(".budget-readout") || event.button !== 0) return;
  const [x, y] = dialOffset(event);
  const angle = Math.atan2(x, -y);
  if (Math.abs(Math.hypot(x, y) - dialGeometry.radius) > 69 ||
      Math.abs(angle) > dialGeometry.sweep + .16) return;
  event.preventDefault();
  budgetRange.focus({ preventScroll: true });
  dial.setPointerCapture(event.pointerId);
  dialDrag = { id: event.pointerId, angle, lastAngle: angle };
  dial.setAttribute("data-dragging", "");
  setDialAngle(angle);
});
dial.addEventListener("pointermove", (event) => {
  if (event.pointerId !== dialDrag?.id) return;
  const [x, y] = dialOffset(event);
  if (Math.hypot(x, y) < 82) return;
  const angle = Math.atan2(x, -y);
  const delta = angle - dialDrag.lastAngle;
  dialDrag.angle += Math.atan2(Math.sin(delta), Math.cos(delta));
  dialDrag.lastAngle = angle;
  setDialAngle(dialDrag.angle);
});
["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => {
  dial.addEventListener(name, (event) => {
    if (event.pointerId !== dialDrag?.id) return;
    dialDrag = null;
    dial.removeAttribute("data-dragging");
  });
});

weightBox.innerHTML = categories.map(({ label, colors }) => `
  <label class="weight" style="--gradient:${gradient(colors)};--slider-ink:${colors[1]}">
    <span class="weight-title">${label}</span>
    <span class="weight-slider">
      <input type="range" min="0" max="100" aria-label="${label} 비중" aria-orientation="vertical">
      <span class="weight-track" aria-hidden="true"><i></i></span>
      <span class="weight-marks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
      <span class="weight-thumb" aria-hidden="true"></span>
    </span>
    <span class="allocation" aria-hidden="true"></span>
  </label>
`).join("");

const weightRows = $$(".weight", weightBox);
let adjustedWeight = -1;
let referenceShares = shares;

// Assign each percentage point in the same order as the available total changes.
// That way raising one slider never rounds another one upward.
function distributeSliderShares(total, weights) {
  const ratios = weights.some(Boolean) ? weights : weights.map(() => 1);
  const values = weights.map(() => 0);
  for (let point = 0; point < total; point++) {
    let next = 0;
    for (let i = 1; i < ratios.length; i++) {
      if (ratios[i] / (values[i] + .5) > ratios[next] / (values[next] + .5)) next = i;
    }
    values[next]++;
  }
  return values;
}

function paintWeightValues(values) {
  weightRows.forEach((row, i) => {
    const value = values[i];
    row.style.setProperty("--ratio", value / 100);
    $(".allocation", row).textContent = `${value}%`;
  });
}

function updateWeights() {
  paintWeightValues(shares);
  weightRows.forEach((row, i) => {
    const input = $("input", row);
    input.value = shares[i];
    input.setAttribute("aria-valuetext", `${shares[i]}%`);
  });
  updateMyTone();
  scheduleSignalFrame();
}

weightBox.addEventListener("pointerdown", stopEqualizerDemo);
weightBox.addEventListener("focusin", stopEqualizerDemo);
weightBox.addEventListener("keydown", stopEqualizerDemo);
weightRows.forEach((row, i) => {
  const input = $("input", row);
  const thumb = $(".weight-thumb", row);

  function dragWeight(event) {
    if (!input.hasPointerCapture(event.pointerId)) return;
    const track = input.getBoundingClientRect();
    const thumbHeight = thumb.getBoundingClientRect().height;
    const travel = track.height - thumbHeight;
    if (travel <= 0) return;
    const ratio = (track.bottom - thumbHeight / 2 - event.clientY) / travel;
    const value = Math.round(100 * clamp(ratio, 0, 1));
    if (value === input.valueAsNumber) return;
    input.valueAsNumber = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  input.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
    dragWeight(event);
  });
  input.addEventListener("pointermove", dragWeight);
  input.addEventListener("pointerup", dragWeight);
  input.addEventListener("input", (event) => {
    stopEqualizerDemo();
    const value = Number(event.target.value);
    if (value === shares[i]) return;
    finishRhythmHandoff();
    if (adjustedWeight !== i) {
      adjustedWeight = i;
      referenceShares = shares;
    }
    const others = referenceShares.filter((_, index) => index !== i);
    shares = distributeSliderShares(100 - value, others);
    shares.splice(i, 0, value);
    selectedByUser = false;
    currentFlips.clear();
    updateWeights();
  });
});

function interpolate(profile, t) {
  const index = clamp(t, 0, 1) * (profile.length - 1);
  const i = Math.floor(index);
  const fraction = index - i;
  const start = profile[i];
  const end = profile[Math.min(profile.length - 1, i + 1)];
  const before = profile[Math.max(0, i - 1)];
  const after = profile[Math.min(profile.length - 1, i + 2)];
  const slopeIn = (end - before) / 2;
  const slopeOut = (after - start) / 2;
  const value = start + fraction * (
    slopeIn + fraction * (3 * (end - start) - 2 * slopeIn - slopeOut
      + fraction * (2 * (start - end) + slopeIn + slopeOut))
  );
  return clamp(value, 0, 1);
}

let signalFrame = 0;
let signalTime = null;
let signalPhase = .17;
let displayedShares = [...defaults];
const coverTempo = .8;
const openingWaveBands = 192;
const coverPeaks = [.61, .82, 1, .74, .58];
const equalizerInks = categories.map(({ colors }, i) => colors[i === 0 ? 2 : 1]);
const rhythmWaveBaseline = .94;
const budgetWaveStops = [
  [0, "#3c435300"], [.13, "#59647780"], [.57, "#465269a3"], [.88, "#59647780"], [1, "#34394900"],
];
const mix = (start, end, progress) => start + (end - start) * progress;

let openingArt;
let introArt;
let openingOutline;
let lastOpeningPaint = -Infinity;
const visibleSignalCanvases = new Set();
const coverImages = $$("img", coverCanvas.parentElement);

Promise.all(coverImages.map((image) => image.decode())).then(() => {
  const [upper, lower] = coverImages;
  const artwork = document.createElement("canvas");
  artwork.width = upper.naturalWidth;
  // Join the halves before animating so fractional scaling cannot expose a seam.
  artwork.height = upper.naturalHeight + lower.naturalHeight - 4;
  const ctx = artwork.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(upper, 0, 0);
  ctx.translate(0, artwork.height);
  ctx.scale(1, -1);
  ctx.drawImage(lower, 0, 0);
  openingArt = artwork;
  openingOutline = measureWaveOutline(ctx, artwork.width, artwork.height);
  const muted = document.createElement("canvas");
  muted.width = artwork.width;
  muted.height = artwork.height;
  const mutedContext = muted.getContext("2d");
  if (mutedContext) {
    mutedContext.filter = "grayscale(1) brightness(.83)";
    mutedContext.drawImage(artwork, 0, 0);
    introArt = muted;
  }
  scheduleSignalFrame();
}).catch(() => {
  // Keep the image-based cover if the browser cannot prepare the animation.
});

const signalVisibility = new IntersectionObserver((entries) => {
  entries.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) visibleSignalCanvases.add(target);
    else visibleSignalCanvases.delete(target);
  });
  scheduleSignalFrame();
});
Object.values(openingWaves).forEach((canvas) => signalVisibility.observe(canvas));

function shouldRenderSignal() {
  return !document.hidden && (introHandoff || screen === "settings" || screen === "rhythm" ||
    ((openingArt || (screen === "intro" && introBudgetFrame)) &&
      visibleSignalCanvases.has(openingWaves[screen]) && (screen === "intro" || !motionPreference.matches)));
}

function scheduleSignalFrame() {
  if (shouldRenderSignal() && !signalFrame) {
    signalFrame = requestAnimationFrame(renderSignalFrame);
  }
}

function travelingWave(position, phase) {
  return Math.cos(2 * Math.PI * (phase - position));
}

function sizeWaveCanvas(canvas, width, height, maxResolution = 2) {
  const resolution = Math.min(window.devicePixelRatio || 1, maxResolution);
  const pixelWidth = Math.round(width * resolution);
  const pixelHeight = Math.round(height * resolution);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
}

function clearWave(canvas, width, height) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function waveDrawing(canvas) {
  const { width, height } = canvas.parentElement.getBoundingClientRect();
  if (!width || !height) return null;
  sizeWaveCanvas(canvas, width, height);
  return clearWave(canvas, width, height);
}

function previewBeat(age, start, duration) {
  const progress = clamp((age - start) / duration, 0, 1);
  return (4 * progress * (1 - progress)) ** 2;
}

function advanceRhythmPreview(now, animate) {
  const elapsed = now - previewStarted - 320;
  const interval = 1050;
  introPalette.toggleAttribute("data-revealing", animate);
  paletteItems.forEach((item, i) => {
    const age = elapsed - i * interval;
    previewLevels[i] = animate ? smoothStep(clamp(age / 740, 0, 1)) : 1;
    previewBeats[i] = animate ? previewBeat(age, 100, 390) + .52 * previewBeat(age, 470, 380) : 0;
    item.toggleAttribute("data-revealed", !animate || age >= 290);
  });
}

function measureWaveOutline(ctx, width, height) {
  const pixels = ctx.getImageData(0, 0, width, height).data;
  return Array.from({ length: openingWaveBands }, (_, i) => {
    const left = Math.floor(width * i / openingWaveBands);
    const right = Math.floor(width * (i + 1) / openingWaveBands);
    let top = height;
    let bottom = 0;
    let weight = 0;
    let red = 0;
    let green = 0;
    let blue = 0;
    for (let y = 0; y < height; y++) {
      for (let x = left; x < right; x++) {
        const index = (y * width + x) * 4;
        const alpha = pixels[index + 3];
        if (alpha < 48) continue;
        top = Math.min(top, y);
        bottom = y;
        weight += alpha;
        red += pixels[index] * alpha;
        green += pixels[index + 1] * alpha;
        blue += pixels[index + 2] * alpha;
      }
    }
    return {
      center: (top + bottom) / (2 * height),
      span: Math.max(.02, (bottom - top + 1) / height),
      color: weight ? [red, green, blue].map((channel) => Math.round(channel / weight)) : [82, 93, 114],
    };
  });
}

function outlineAt(position) {
  return openingOutline?.[clamp(Math.floor(position * openingWaveBands), 0, openingWaveBands - 1)];
}

function coverBandMotion(position, seconds) {
  const angle = 2 * Math.PI * (seconds * coverTempo % 1 - position * .95);
  const beat = Math.max(0, Math.cos(angle)) ** 3;
  const echo = Math.max(0, Math.cos(angle - Math.PI * .46)) ** 4;
  const swell = travelingWave(position * 1.45 + .2, seconds * .32);
  const drift = travelingWave(-position * 2.1, seconds * .23);
  return {
    height: Math.min(1.2, .89 + .18 * beat + .055 * echo + .115 * swell + .045 * drift),
    offset: (.034 * swell + .012 * drift) * 4 * position * (1 - position),
  };
}

function touchCoverWave(event, strength) {
  if (motionPreference.matches) {
    coverScreen.toggleAttribute("data-wave-ripple");
    return;
  }
  const box = coverCanvas.getBoundingClientRect();
  const position = event.type === "click" && !event.detail ? .72 : (event.clientX - box.left) / box.width;
  coverRipples.push({ position: clamp(position, 0, 1), start: performance.now(), strength });
  coverRipples = coverRipples.slice(-3);
  scheduleSignalFrame();
}

coverTouch.addEventListener("click", (event) => touchCoverWave(event, .7));
coverTouch.addEventListener("pointermove", (event) => {
  const now = performance.now();
  if (motionPreference.matches || now - lastCoverTouch < 165) return;
  lastCoverTouch = now;
  touchCoverWave(event, .25);
});

function renderOpeningWave(canvas, now, animate = !motionPreference.matches, force = false) {
  if (!force && animate && now - lastOpeningPaint < 30) return;
  lastOpeningPaint = now;

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const carried = canvas === openingWaves.intro ? introBudgetFrame?.canvas : null;
  if (carried) {
    if (canvas.width !== carried.width) canvas.width = carried.width;
    if (canvas.height !== carried.height) canvas.height = carried.height;
  } else {
    const maxResolution = Math.min(2, Math.sqrt(3_200_000 / (width * height)));
    sizeWaveCanvas(canvas, width, height, maxResolution);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { width: pixels, height: rows } = canvas;
  const bands = Math.min(pixels, openingWaveBands);
  if (carried) {
    advanceRhythmPreview(now, animate);
    ctx.clearRect(0, 0, pixels, rows);
    ctx.drawImage(carried, 0, 0);
    paintPreviewColors(ctx, pixels, rows);
    canvas.parentElement.toggleAttribute("data-beat", true);
    return;
  }
  const onCover = canvas !== openingWaves.intro;
  const interactive = canvas === coverCanvas && animate;
  if (interactive) {
    coverRipples = coverRipples.filter(({ start }) => now - start < coverRippleDuration);
    coverScreen.toggleAttribute("data-wave-ripple", coverRipples.length > 0);
  }
  const artwork = onCover ? openingArt : (introArt ?? openingArt);
  const seconds = now / 1000;
  const phase = animate ? (seconds * .94) % 1 : .17;
  const restHeight = onCover ? rows / 1.3 : rows / 1.18 * (.64 + .36 * budgetIntensity);
  if (!onCover) advanceRhythmPreview(now, animate);
  ctx.clearRect(0, 0, pixels, rows);
  for (let i = 0; i < bands; i++) {
    const left = Math.round(pixels * i / bands);
    const right = Math.round(pixels * (i + 1) / bands);
    const position = (i + .5) / bands;
    let motion;
    if (onCover && animate) {
      motion = coverBandMotion(position, seconds);
      if (interactive && coverRipples.length) {
        const ripple = coverRipples.reduce((sum, { position: origin, start, strength }) => {
          const age = (now - start) / coverRippleDuration;
          if (age < 0) return sum;
          const distance = Math.abs(position - origin) - age * .34;
          const envelope = Math.exp(-210 * distance ** 2) * (1 - age) ** 1.8;
          return sum + strength * envelope * Math.cos(distance * 28);
        }, 0);
        const response = clamp(ripple, -.85, .85);
        motion.height += .11 * response;
        motion.offset += .025 * response;
      }
    } else {
      const angle = 2 * Math.PI * (phase - position * .95);
      const beat = Math.max(0, Math.cos(angle)) ** 3;
      const echo = Math.max(0, Math.cos(angle - Math.PI * .46)) ** 4;
      const band = position * categories.length;
      const index = Math.floor(band);
      const lift = onCover || !animate ? 0 : .19 * previewLevels[index] * interpolate(categories[index].profile, band - index);
      motion = { height: Math.min(1.18, 1 + .76 * (-.18 + .29 * beat + .10 * echo) + lift), offset: 0 };
    }
    const amplitude = restHeight * motion.height;
    ctx.drawImage(artwork, artwork.width * left / pixels, 0, artwork.width * (right - left) / pixels,
      artwork.height, left, (rows - amplitude) / 2 + restHeight * motion.offset, right - left, amplitude);
  }
  if (!onCover) paintPreviewColors(ctx, pixels, rows);
  canvas.parentElement.toggleAttribute("data-beat", true);
}

function paintPreviewColors(ctx, width, height, settled = false) {
  const span = width / categories.length;
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  previewLevels.forEach((previewLevel, i) => {
    const level = settled ? 1 : previewLevel;
    if (level < .01) return;
    const center = introPeaks[i] * width;
    const beat = settled ? 0 : previewBeats[i];
    const radius = span * (.27 + .43 * level + .12 * beat);
    const [light, base] = categories[i].colors;
    const color = beat ? tint(base, light, .3 * beat) : base;
    const gradient = ctx.createLinearGradient(center - radius, 0, center + radius, 0);
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(.36, color);
    gradient.addColorStop(.64, color);
    gradient.addColorStop(1, "transparent");
    ctx.globalAlpha = Math.min(.99, level * .96 + .48 * beat);
    ctx.fillStyle = gradient;
    ctx.fillRect(center - radius, 0, radius * 2, height);
  });
  ctx.restore();
}

function renderSignalFrame(now) {
  signalFrame = 0;
  if (!shouldRenderSignal()) {
    signalTime = null;
    return;
  }
  if (budgetHandoff) {
    renderBudgetHandoff(now);
    scheduleSignalFrame();
    return;
  }
  if (introHandoff) {
    renderIntroHandoff(now);
    scheduleSignalFrame();
    return;
  }
  const openingWave = openingWaves[screen];
  if (openingWave) {
    renderOpeningWave(openingWave, now);
    const carriedWaveSettled = screen === "intro" && introBudgetFrame &&
      previewLevels.every((level, i) => level === 1 && previewBeats[i] === 0);
    if (!motionPreference.matches && !carriedWaveSettled) scheduleSignalFrame();
    return;
  }
  const animate = !motionPreference.matches;
  const elapsed = signalTime === null ? 16 : Math.min(now - signalTime, 48);
  signalTime = animate ? now : null;
  if (animate && !rhythmHandoff) {
    const tempo = screen === "settings" ? .43 + budgetIntensity * .11 : .26 + budgetIntensity * .22;
    signalPhase = (signalPhase + elapsed / 1000 * tempo) % 1;
  }
  if (rhythmHandoff) renderRhythmHandoff(now);
  else if (screen === "settings") {
    renderBudgetWave(animate ? signalPhase : .17, animate ? previewBudgetIntensity(now) : budgetIntensity);
  } else renderRhythmWave(elapsed, animate, animate ? previewEqualizer(now) : shares);
  if (animate) scheduleSignalFrame();
}

function waveGradient(ctx, left, width, stops) {
  const paint = ctx.createLinearGradient(left, 0, left + width, 0);
  stops.forEach(([at, color]) => paint.addColorStop(at, color));
  return paint;
}

function budgetWaveGeometry(width) {
  const span = width < 420 ? .954 : .9;
  return { span, count: Math.max(26, Math.round(width * span / 9.6)) };
}

const budgetWaveFill = (width) => width < 420 ? .96 : .91;

function budgetWaveGain(intensity) {
  return .11 + .85 * intensity ** .8;
}

function budgetWaveBeat(position, phase) {
  const angle = (phase - position * 1.28) * 2 * Math.PI;
  const beat = Math.max(0, Math.cos(angle)) ** 4;
  const echo = Math.max(0, Math.cos(angle - Math.PI * .85)) ** 4;
  return 1 + .12 * Math.sin(angle) + .17 * (beat - .1875) + .07 * (echo - .1875);
}

function paintBudgetFallback({ ctx, width, height }, phase, intensity) {
  const center = height * .5;
  const plotLeft = width * .014;
  const { span, count } = budgetWaveGeometry(width);
  const plotWidth = width * span;
  const gain = height * .49 * budgetWaveGain(intensity);
  const animated = !motionPreference.matches;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    const x = plotLeft + t * plotWidth;
    const heightAtBand = sampleWave(t * graphWidth, coverPeaks, "profile", gain);
    const amplitude = Math.min(height * .495, heightAtBand * (animated ? budgetWaveBeat(t, phase) : 1));
    ctx.moveTo(x, center - amplitude);
    ctx.lineTo(x, center + amplitude);
  }
  ctx.strokeStyle = waveGradient(ctx, plotLeft, plotWidth, budgetWaveStops);
  ctx.lineCap = "round";
  ctx.lineWidth = 1.5 + intensity * .2;
  ctx.stroke();
}

function paintBudgetWave(drawing, phase, intensity, join = null) {
  const artwork = introArt ?? openingArt;
  if (!artwork) {
    paintBudgetFallback(drawing, phase, intensity);
    return;
  }

  const { ctx, height } = drawing;
  const width = drawing.width * budgetWaveFill(drawing.width);
  const fullHeight = height * budgetWaveGain(intensity);
  const animated = !motionPreference.matches;
  const bands = 128;
  const joinLength = width < 420 ? .34 : .25;
  for (let i = 0; i < bands; i++) {
    const position = (i + .5) / bands;
    const connection = join ? join.weight * (1 - smoothStep(clamp((position - .02) / joinLength, 0, 1))) : 0;
    const outline = connection ? outlineAt(position) : null;
    let amplitude = Math.min(height * .99, fullHeight * (animated ? budgetWaveBeat(position, phase) : 1));
    let center = height / 2;
    if (outline) {
      amplitude = mix(amplitude, join.height / outline.span, connection);
      center += connection * (join.center - center - amplitude * (outline.center - .5));
    }
    const y = center - amplitude / 2;
    ctx.drawImage(artwork, artwork.width * i / bands, 0, artwork.width / bands, artwork.height,
      width * i / bands, y, width / bands, amplitude);
  }
  if (join?.weight && join.color) {
    const reach = Math.min(100, width * .27);
    const tint = ctx.createLinearGradient(0, 0, reach, 0);
    tint.addColorStop(0, `rgba(${join.color.join(", ")}, ${join.weight * .9})`);
    tint.addColorStop(.25, `rgba(${join.color.join(", ")}, ${join.weight * .57})`);
    tint.addColorStop(1, "transparent");
    const overdraw = Math.abs(join.center - height / 2) + join.height;
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = tint;
    ctx.fillRect(0, -overdraw, reach, height + 2 * overdraw);
    ctx.restore();
  }
}

let lastBudgetFrame;
function renderBudgetWave(phase, intensity = budgetIntensity) {
  const drawing = waveDrawing(budgetCanvas);
  if (!drawing) return;
  paintBudgetWave(drawing, phase, intensity);
  lastBudgetFrame = { width: drawing.width, height: drawing.height, intensity };
}

function paintRhythmWave({ ctx, width, height }, elapsed, animate, weights) {
  displayedShares = displayedShares.map((value, i) => {
    const target = weights[i];
    if (!animate || Math.abs(value - target) < .12) return target;
    const responseTime = target > value ? 38 : 82;
    return mix(value, target, 1 - Math.exp(-elapsed / responseTime));
  });
  const strength = height * (.82 + budgetIntensity * .15);
  const artwork = (introBudgetFrame?.budget === budget ? introBudgetFrame.canvas : null) ?? introArt ?? openingArt;
  const baseline = height * rhythmWaveBaseline;
  if (artwork) {
    const amplitudes = displayedShares.map((share) => .10 + .90 * (share / 100) ** .56);
    const bandWidth = width / openingWaveBands;
    const sourceBand = artwork.width / openingWaveBands;
    for (let i = 0; i < openingWaveBands; i++) {
      const position = (i + .5) / openingWaveBands;
      const channel = clamp(position * categories.length - .5, 0, amplitudes.length - 1);
      const first = Math.floor(channel);
      const next = Math.min(first + 1, amplitudes.length - 1);
      const gain = mix(amplitudes[first], amplitudes[next], smoothStep(channel - first));
      const swell = animate ? 1 + .075 * travelingWave(position, signalPhase) : 1;
      const span = Math.min(baseline, strength * gain * swell);
      ctx.drawImage(artwork, sourceBand * i, 0, sourceBand, artwork.height / 2,
        bandWidth * i, baseline - span, bandWidth, span);
    }
    paintPreviewColors(ctx, width, height, true);
    return;
  }

  const amplitudes = displayedShares.map((share) => (share / 100) ** .56);
  const count = Math.max(52, Math.round(width / 4));
  const halfBar = width / count * .23;
  ctx.beginPath();
  for (let j = 0; j < count; j++) {
    const t = (j + .5) / count;
    const envelope = sampleWave(t * graphWidth, amplitudes, "profile", strength);
    const swell = animate ? 1 + .075 * travelingWave(t, signalPhase) : 1;
    const span = Math.min(baseline, envelope * swell);
    if (span < .35) continue;
    const x = width * t;
    ctx.moveTo(x, baseline - span);
    ctx.lineTo(x + halfBar, baseline);
    ctx.lineTo(x - halfBar, baseline);
    ctx.closePath();
  }
  ctx.fillStyle = waveGradient(ctx, 0, width, spectrumColorStops(equalizerInks));
  ctx.fill();
}

function renderRhythmWave(elapsed, animate, weights = shares) {
  const drawing = waveDrawing(rhythmCanvas);
  if (drawing) paintRhythmWave(drawing, elapsed, animate, weights);
}
const waveSize = new ResizeObserver(scheduleSignalFrame);
waveSize.observe(budgetCanvas.parentElement);
waveSize.observe(rhythmArt);
motionPreference.addEventListener("change", scheduleSignalFrame);
document.addEventListener("visibilitychange", () => {
  signalTime = null;
  scheduleSignalFrame();
});

const featuredMetrics = {
  강남구: [[1, "카페"], [2, "병원"]],
  서초구: [[0, "정류소"], [3, "체육"]],
  송파구: [[1, "카페"], [3, "체육"]],
  강서구: [[0, "정류소"], [1, "카페"]],
  마포구: [[1, "카페"], [3, "문화공간"]],
  영등포구: [[4, "무인민원발급기"], [0, "정류소"]],
};

function metricSummaries(place) {
  const indicators = regionIndicators(place);
  const best = indicators.map(({ rank }, i) => ({ i, rank })).sort((a, b) => a.rank - b.rank);
  const picks = featuredMetrics[place.name] ?? best.slice(0, 2).map(({ i }) => [i, ""]);
  return picks.map(([i, preferred]) => {
    const { description, rank } = indicators[i];
    const pieces = description.split(/[·\n]/).map((part) => part.trim());
    const section = pieces.find((part) => preferred && part.startsWith(preferred)) ?? pieces[0];
    const item = section
      .replace(/^카페\s+([\d,]+)$/, "카페 $1곳")
      .replace(/^체육 /, "체육시설 ")
      .replace(/\d{4,}/g, (number) => money(Number(number)));
    return `${categories[i].label} ${rank}위 · ${item}`;
  });
}

const toneLayers = [
  { name: "base", color: "one", top: -7.55, height: 115.1, blur: 16.8 },
  { name: "low", color: "two", top: 89, height: 24, blur: 19.3 },
  { name: "mid", color: "three", top: -26.4, height: 93.8, blur: 30.8 },
  { name: "high", color: "four", top: -17.5, height: 26.4, blur: 14.4 },
];
const toneMarkup = toneLayers.map(({ name, color, top, height, blur }) =>
  `<i class="card-color ${name}" style="top:var(--${name}-top,${top}%);height:var(--${name}-height,${height}%);--blur:var(--${name}-blur,${blur});background:var(--${color});mix-blend-mode:var(--${color}-blend,normal)"></i>`).join("");
const glowBlur = 36.7;

function districtTone(place) {
  const [one, two, three, four] = place.colors;
  const [, twoBlend, threeBlend, fourBlend] = place.blends;
  const startColor = ["강남구", "송파구"].includes(place.name) ? "#ffffff" : one;
  const geometry = {
    강남구: { "low-top": 91, "low-blur": 25.22 },
    마포구: { "high-top": -12 },
    영등포구: { "low-top": 91.5, "high-top": -18.4, "high-blur": 20.95 },
  };
  return {
    base: startColor, one, two, three, four,
    "two-blend": twoBlend, "three-blend": threeBlend, "four-blend": fourBlend,
    glow: place.glow, ...geometry[place.name],
  };
}

function toneStyle(tone) {
  const { profile, ...paint } = tone;
  return Object.entries({ "glow-blur": glowBlur, ...paint }).map(([property, value]) =>
    `--${property}:${value}${property.endsWith("-top") || property.endsWith("-height") ? "%" : ""}`).join(";");
}

function paintTones(selector, tone) {
  const style = toneStyle(tone);
  $$(selector).forEach((surface) => {
    surface.style.cssText = style;
    if (!tone.profile && !surface.firstChild) surface.innerHTML = toneMarkup;
  });
}

function rgbChannels(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
}

function perceptualColor(rgb) {
  const [r, g, b] = rgb.map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [
    .2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s,
  ];
}

function displayColor([light, a, b]) {
  const l = (light + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (light - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (light - .0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ].map((channel) => channel <= .0031308
    ? clamp(12.92 * channel, 0, 1)
    : clamp(1.055 * channel ** (1 / 2.4) - .055, 0, 1));
}

const toneOrder = [2, 0, 4, 3, 1];
const paletteLab = categories.map(({ colors }) => colors.map((color) => perceptualColor(rgbChannels(color))));
const colorHex = (rgb) => "#" + rgb.map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0")).join("");

function toneZones(weights) {
  let position = 0;
  return toneOrder.filter((i) => weights[i] > 0).map((i) => {
    const start = position;
    position += weights[i] / 100;
    return { index: i, start, end: position };
  });
}

function toneAtPosition(weights, position) {
  const zones = toneZones(weights);
  return (zones.find(({ end }) => position < end) ?? zones.at(-1)).index;
}

function toneEdge(distance) {
  return smoothStep(clamp((distance + .15) / .30, 0, 1));
}

function toneForWeights(weights) {
  const zones = toneZones(weights);
  const sample = (y) => {
    const paint = [0, 0, 0];
    zones.forEach(({ index, start, end }, i) => {
      const [light, mid, dark] = paletteLab[index];
      const middle = index === 0 || index === 4 ? dark : mid;
      const mask = (i === 0 ? 1 : toneEdge(y - start)) - (i === zones.length - 1 ? 0 : toneEdge(y - end));
      const highlight = .26 * (1 - y) ** 1.4;
      const depth = .18 * y ** 1.4;
      for (let k = 0; k < 3; k++) {
        paint[k] += mask * (middle[k] + (light[k] - middle[k]) * highlight + (dark[k] - middle[k]) * depth);
      }
    });
    return displayColor(paint);
  };
  const stops = Array.from({ length: 33 }, (_, i) => `${colorHex(sample(i / 32))} ${i / 32 * 100}%`);
  const glow = tint(colorHex(sample(.55)), "#f6f2ff", .46);
  const glowRgb = rgbChannels(glow);
  const profile = Array.from({ length: 19 }, (_, i) => {
    const y = (i + .5) / 19;
    const edgeAlpha = 1 - smoothCardEdge(Math.min(y, 1 - y) * 230, glowBlur);
    return perceptualColor(sample(y).map((channel, j) => channel + (glowRgb[j] - channel) * edgeAlpha));
  }).flat();
  return { base: `linear-gradient(180deg, ${stops.join(", ")})`, glow, profile };
}

function updateMyTone() {
  myTone = toneForWeights(shares);
  paintTones("[data-my-tone]", myTone);
}

function smoothCardEdge(distance, blur) {
  return 1 / (1 + Math.exp(-1.65 * distance / blur));
}

// Compare the visible gradient down the center of a card. Sample at fixed
// heights so the ranking stays the same across devices and window sizes.
function toneProfile(tone) {
  if (tone.profile) return tone.profile;
  const cardHeight = 230;
  const layers = toneLayers.map(({ name, color, top, height, blur }) => {
    const start = (tone[`${name}-top`] ?? top) * cardHeight / 100;
    const end = start + (tone[`${name}-height`] ?? height) * cardHeight / 100;
    return { start, end, blur: tone[`${name}-blur`] ?? blur, rgb: rgbChannels(tone[color]), blend: tone[`${color}-blend`] };
  });
  const glow = rgbChannels(tone.glow);
  return Array.from({ length: 19 }, (_, i) => {
    const y = (i + .5) * cardHeight / 19;
    let paint = rgbChannels(tone.base);
    for (const layer of layers) {
      const opacity = smoothCardEdge(y - layer.start, layer.blur) - smoothCardEdge(y - layer.end, layer.blur);
      paint = paint.map((backdrop, index) => {
        const front = layer.rgb[index];
        const mixed = layer.blend === "plus-lighter" ? Math.min(1, backdrop + front) :
          layer.blend === "color-dodge" ? Math.min(1, backdrop / Math.max(.001, 1 - front)) : front;
        return backdrop + (mixed - backdrop) * opacity;
      });
    }
    const edge = 1 - smoothCardEdge(Math.min(y, cardHeight - y), glowBlur);
    return perceptualColor(paint.map((channel, index) => channel + (glow[index] - channel) * edge));
  }).flat();
}

const districtProfiles = districts.map((place) => toneProfile(districtTone(place)));

const cardFlipIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55"
     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="3.7" y="8" width="10.7" height="12.4" rx="1.7"/>
  <path d="M16.8 17.1h1.5a1.6 1.6 0 0 0 1.6-1.6v-4.8M8.1 4.9a7.3 7.3 0 0 1 10.9.4l1.7 1.8"/>
  <path d="M20.7 3.5v3.6h-3.6"/>
</svg>`;

function districtCard({ place, index, metricRank }, position) {
  const isRecommendation = position !== undefined;
  const rank = isRecommendation ? rankLabel(position + 1) : metricRank ? rankLabel(metricRank) : "";
  const title = `${rank ? rank + "위 " : ""}${place.name}`;
  const detailsId = `${isRecommendation ? "recommended" : "directory"}-district-${index}`;
  const summary = metricSummaries(place);
  const status = isRecommendation ? budgetStatus(place.rent) : "";
  const overBudget = isRecommendation && place.rent > budget;
  const flipAttributes = `aria-label="${title} 카드 뒤집기" aria-expanded="false" aria-controls="${detailsId}"`;
  return `<li class="district-card" data-place="${index}" style="${toneStyle(districtTone(place))}">
    ${isRecommendation ?
      `<button class="card-select" type="button" aria-label="${title} 비교 대상으로 선택${overBudget ? ", " + status : ""}" aria-pressed="false"></button>
       <button class="flip-symbol" type="button" ${flipAttributes}>${cardFlipIcon}</button>` :
      `<button class="card-flip" type="button" ${flipAttributes}></button>
       <span class="flip-symbol" aria-hidden="true">${cardFlipIcon}</span>`}
    <span class="district-inner">
      <span class="card-front" aria-hidden="true">
        <span class="tone-art">${toneMarkup}</span>
        ${rank ? `<strong class="card-rank">${rank}</strong>` : ""}<span class="card-name">${place.name}</span>
        ${overBudget ? `<span class="card-over-budget">${status}</span>` : ""}
      </span>
      <span class="card-back" id="${detailsId}" aria-hidden="true">
        ${rank ? `<strong class="back-rank">${rank}</strong>` : ""}
        <span class="back-title">${place.name}</span>
        <span class="card-housing">
          <span><small>월세</small><strong><span class="number">${money(place.rent)}</span>만 원</strong></span>
          <span><small>중위보증금</small><strong><span class="number">${money(place.deposit)}</span>만 원</strong></span>
        </span>
        <span class="back-metrics">${summary.map((line) => `<span>${numberText(line)}</span>`).join("")}</span>
        ${status ? `<span class="card-budget-status">${numberText(status)}</span>` : ""}
      </span>
    </span>
  </li>`;
}

function applyCardState(container, flips) {
  $$("[data-place]", container).forEach((card) => {
    const index = Number(card.dataset.place);
    const flipped = flips.has(index);
    const active = container === list && selectedDistrict === index;
    card.toggleAttribute("data-flipped", flipped);
    card.toggleAttribute("data-selected", active);
    $("button.flip-symbol, .card-flip", card).setAttribute("aria-expanded", String(flipped));
    $(".card-back", card).setAttribute("aria-hidden", String(!flipped));
    if (container === list) $(".card-select", card).setAttribute("aria-pressed", String(active));
  });
  if (container === list && selectedDistrict != null) {
    $("#compare-label").textContent = `${districts[selectedDistrict].name} 비교`;
    const place = districts[selectedDistrict];
    const label = $("#recommendation-tone-name");
    $("#mine-summary").innerHTML = `<span>예산 ${money(budget)} · 월세 ${money(place.rent)}만 원</span>
      <strong>${budgetStatus(place.rent)}</strong>`;
    if (label.textContent !== place.name) {
      label.textContent = place.name;
      paintTones("#recommendation-tone", districtTone(place));
      if (!list.closest(".recommendations").hasAttribute("data-tone-in-flight")) revealRecommendationMatch();
    }
  }
  if (container === directoryList) {
    directoryCompareDock.hidden = directoryFlips.size < 2;
    $("#open-district-count").textContent = directoryFlips.size;
  }
}

let matchReveal = [];
function revealRecommendationMatch(delay = 0) {
  matchReveal.forEach((animation) => animation?.cancel());
  if (motionPreference.matches) return;
  matchReveal = [
    $("#recommendation-tone").animate?.([
      { clipPath: "inset(0 0 0 100%)" },
      { clipPath: "inset(0 0 0 50%)" },
    ], { duration: 520, delay, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "backwards" }),
    $("#recommendation-tone-name").animate?.([
      { opacity: 0 }, { opacity: 1 },
    ], { duration: 230, delay: delay + 150, easing: "ease-out", fill: "backwards" }),
  ];
}

const recommendationGuide = $(".recommendation-guide");
const recommendationGuideCopy = $("#recommendation-guide-copy");
let recommendationGuideShown = false;
let recommendationGuideTimer;

function stopRecommendationGuide() {
  clearTimeout(recommendationGuideTimer);
  delete recommendationsScreen.dataset.comparisonGuide;
  recommendationGuide.setAttribute("aria-hidden", "true");
}

function startRecommendationGuide() {
  if (selectedDistrict == null || recommendationGuideShown || motionPreference.matches) return false;
  recommendationGuideShown = true;
  const revealDelay = 260;
  revealRecommendationMatch(revealDelay);
  recommendationGuideTimer = setTimeout(() => {
    recommendationsScreen.dataset.comparisonGuide = "pair";
    recommendationGuide.setAttribute("aria-hidden", "false");
    recommendationGuideCopy.textContent = "동네 색은 추천 카드와 비교 화면에서 같아요. 색 영역을 누르면 생활 항목과 비중도 볼 수 있어요.";
    recommendationGuideTimer = setTimeout(stopRecommendationGuide, 4200);
  }, revealDelay);
  return true;
}

list.addEventListener("pointerdown", stopRecommendationGuide);
list.addEventListener("focusin", stopRecommendationGuide);

const toneWeightReadout = $("#tone-weight-readout");
function positionReadout(readout, x, y) {
  const { width, height } = readout.getBoundingClientRect();
  const edge = 8;
  const above = y - height - 10;
  const left = clamp(x - width / 2, edge, document.documentElement.clientWidth - width - edge);
  const top = clamp(above >= edge ? above : y + 12, edge, window.innerHeight - height - edge);
  readout.style.left = `${left}px`;
  readout.style.top = `${top}px`;
}

function inspectTone(surface, readout, show, keyboardPositions, onClick) {
  let step = 0;
  const hide = () => { readout.hidden = true; };
  const reveal = (position, x, y) => {
    show(position);
    readout.hidden = false;
    positionReadout(readout, x, y);
  };
  const readPointer = ({ clientX, clientY }) => {
    const box = surface.getBoundingClientRect();
    reveal(clamp((clientY - box.top) / box.height, 0, 1), clientX, clientY);
  };
  const readKeyboard = (direction) => {
    const positions = keyboardPositions();
    step = (step + direction + positions.length) % positions.length;
    const { left, top, width, height } = surface.getBoundingClientRect();
    reveal(positions[step], left + width / 2, top + height * positions[step]);
  };
  surface.addEventListener("pointermove", readPointer);
  surface.addEventListener("pointerleave", hide);
  surface.addEventListener("blur", hide);
  surface.addEventListener("focus", () => {
    step = 0;
    if (surface.matches(":focus-visible")) readKeyboard(0);
  });
  surface.addEventListener("click", (event) => {
    onClick?.();
    if (event.detail) readPointer(event);
    else readKeyboard(1);
  });
  surface.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    readKeyboard(event.key === "ArrowDown" ? 1 : -1);
  });
}

const inspectionStops = (values) => toneZones(values).map(({ start, end }) => (start + end) / 2);
$$("[data-tone-source]").forEach((button) => {
  const weights = () => button.dataset.toneSource === "personal" || selectedDistrict == null
    ? shares : comparisonShares(districts[selectedDistrict]);
  const name = $("span", toneWeightReadout);
  const percentage = $("strong", toneWeightReadout);
  inspectTone(button, toneWeightReadout, (position) => {
    const values = weights();
    const index = toneAtPosition(values, position);
    const { label, colors } = categories[index];
    const valueText = `${values[index]}%`;
    if (name.textContent !== label || percentage.textContent !== valueText) {
      name.textContent = label;
      percentage.textContent = valueText;
      toneWeightReadout.style.setProperty("--readout-ink", colors[1]);
    }
  }, () => inspectionStops(weights()), stopRecommendationGuide);
});

function renderRecommendations() {
  const places = recommendedPlaces(recommendationBudget.checked);
  if (!places.some(({ index }) => index === selectedDistrict)) {
    currentFlips.clear();
    selectedByUser = false;
  }
  if (!selectedByUser) selectedDistrict = places[0]?.index ?? null;
  const empty = !places.length;
  recommendationEmpty.hidden = !empty;
  compareRecommendation.disabled = empty;
  recommendationAlbum.toggleAttribute("data-no-match", empty);
  $("[data-tone-source='district']").disabled = empty;
  if (empty) {
    $("#compare-label").textContent = "동네 비교";
    $("#recommendation-tone-name").textContent = "";
    $("#mine-summary").textContent = `월세 예산 ${money(budget)}만 원`;
  }
  list.innerHTML = places.map(districtCard).join("");
  applyCardState(list, currentFlips);
}

recommendationBudget.addEventListener("change", () => {
  stopRecommendationGuide();
  hideColorReadouts();
  renderRecommendations();
});

const alphabeticalDistricts = districts.map((place, index) => ({ place, index }))
  .sort((a, b) => a.place.name.localeCompare(b.place.name, "ko"));
categories.forEach(({ label }, i) => directorySort.add(new Option(`${label} 순위`, String(i))));

function renderDirectory() {
  const mode = directorySort.value;
  const entries = alphabeticalDistricts.map((entry) => {
    const metricRank = mode === "name" ? null : mode === "rent" ?
      entry.place.rent : regionIndicators(entry.place)[Number(mode)].rank;
    return { ...entry, metricRank };
  });
  if (mode !== "name") entries.sort((a, b) => a.metricRank - b.metricRank);
  if (mode === "rent") {
    const rents = entries.map(({ metricRank }) => metricRank);
    entries.forEach((entry) => { entry.metricRank = rents.indexOf(entry.metricRank) + 1; });
  }
  directoryList.innerHTML = entries.map((entry) => districtCard(entry)).join("");
  applyCardState(directoryList, directoryFlips);
}

directorySort.addEventListener("change", renderDirectory);
renderDirectory();

[[list, currentFlips], [directoryList, directoryFlips]].forEach(([container, flips]) => {
  container.addEventListener("click", (event) => {
    const action = event.target.closest(".card-select, .card-flip, button.flip-symbol");
    if (!action) return;
    const index = Number(action.closest("[data-place]").dataset.place);
    if (action.classList.contains("card-select")) {
      selectedDistrict = index;
      selectedByUser = true;
    } else if (flips.has(index)) {
      flips.delete(index);
    } else {
      flips.add(index);
    }
    applyCardState(container, flips);
  });
});

$("#compare-open-districts").addEventListener("click", () => {
  if (directoryFlips.size < 2) return;
  const entries = [...directoryFlips].map((index) => ({ place: districts[index], indicators: regionIndicators(districts[index]) }));
  const heading = entries.map(({ place }) => `<th scope="col"><figure class="comparison-color-card">
    <div class="tone-art" aria-hidden="true" style="${toneStyle(districtTone(place))}">${toneMarkup}</div>
    <figcaption class="comparison-district-name">${place.name}</figcaption></figure>
  </th>`).join("");
  const housing = [
    ["월세", ({ place }) => `${money(place.rent)}만 원`],
    ["중위보증금", ({ place }) => `${money(place.deposit)}만 원`],
  ];
  const metrics = categories.map(({ label, colors }, i) => [label, ({ indicators }) => `${indicators[i].rank}위`, colors[1]]);
  const group = (label, rows) => `<tbody><tr class="comparison-group-heading">
    <th scope="rowgroup" colspan="${entries.length + 1}"><span>${label}</span></th></tr>
    ${rows.map(([name, value, color]) => `<tr><th scope="row">
      ${color ? `<i class="comparison-metric-dot" style="--metric-color:${color}" aria-hidden="true"></i>` : ""}${name}</th>
      ${entries.map((entry) => `<td>${numberText(value(entry))}</td>`).join("")}</tr>`).join("")}</tbody>`;
  directoryComparison.style.setProperty("--district-count", entries.length);
  $("#directory-comparison-count").innerHTML = numberText(`선택한 동네 ${entries.length}곳`);
  $("#open-district-table").innerHTML = `<thead><tr><th scope="col">동네 색</th>${heading}</tr></thead>
    ${group("주거비", housing)}${group("생활 지표", metrics)}`;
  directoryComparison.showModal();
  $(".district-table-frame", directoryComparison).scrollTo(0, 0);
});

function comparisonShares(place) {
  return distribute(100, regionIndicators(place).map(({ rank }) => districts.length + 1 - rank));
}

const colorComposite = $(".color-composite", colorPanel);
const differenceReadout = $("#color-difference-readout");
const differenceCategory = $("#difference-category");
const differenceWeights = $("#difference-shares");
let differenceColors = [];
let differenceShares = [];

function renderColorDifference(index, comparison) {
  const personal = toneProfile(myTone);
  const district = districtProfiles[index];
  differenceShares = comparison;
  differenceColors = Array.from({ length: personal.length / 3 }, (_, i) => {
    const offset = i * 3;
    const first = displayColor(personal.slice(offset, offset + 3));
    const second = displayColor(district.slice(offset, offset + 3));
    return first.map((channel, j) => Math.round(Math.abs(channel - second[j]) * 255) / 255);
  });
  const stops = differenceColors.map((color, i) => `${colorHex(color)} ${(i + .5) / differenceColors.length * 100}%`);
  colorComposite.style.setProperty("--difference-paint", `linear-gradient(180deg in srgb, ${stops.join(", ")})`);
  differenceReadout.hidden = true;
}

inspectTone(colorComposite, differenceReadout, (position) => {
  const offset = clamp(position * differenceColors.length - .5, 0, differenceColors.length - 1);
  const start = Math.floor(offset);
  const end = Math.ceil(offset);
  const color = differenceColors[start].map((channel, i) => channel + (differenceColors[end][i] - channel) * (offset - start));
  const index = toneAtPosition(shares, position);
  const weightText = `나 ${shares[index]}% · ${districts[Number(resultDistrict.value)].name} ${differenceShares[index]}%`;
  if (differenceWeights.textContent !== weightText || differenceCategory.textContent !== categories[index].label) {
    differenceCategory.textContent = categories[index].label;
    differenceWeights.textContent = weightText;
  }
  differenceReadout.style.setProperty("--readout-ink", colorHex(color));
}, () => inspectionStops(shares));

const hideColorReadouts = () => { toneWeightReadout.hidden = differenceReadout.hidden = true; };
window.addEventListener("scroll", hideColorReadouts, { passive: true });
window.addEventListener("resize", hideColorReadouts);
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("[data-tone-source], .color-composite")) hideColorReadouts();
});

function tint(hex, target, ratio) {
  const channels = (color) => color.match(/[\da-f]{2}/gi).map((component) => parseInt(component, 16));
  const toward = channels(target);
  return "#" + channels(hex).map((channel, i) =>
    Math.round(channel + (toward[i] - channel) * ratio).toString(16).padStart(2, "0")).join("");
}

const graphWidth = 1248;
const bandWidth = graphWidth / categories.length;
const point = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
const guides = (positions) => positions.map(([y, strength, dash]) =>
  `<line x1="0" x2="${graphWidth}" y1="${y}" y2="${y}" stroke="#8a99ad" stroke-opacity="${strength}"${dash ? ' stroke-dasharray="3 7"' : ""}/>`).join("");

const seamWidth = 36;
const lastBand = categories.length - 1;

function sampleWave(x, values, key, scalar) {
  const band = clamp(Math.floor(x / bandWidth), 0, lastBand);
  const local = x - band * bandWidth;
  const heightAt = (index, distance) => values[index] * scalar *
    interpolate(categories[index][key], distance / bandWidth);
  const seam = local < seamWidth && band > 0 ? band :
    local > bandWidth - seamWidth && band < lastBand ? band + 1 : 0;
  if (!seam) return heightAt(band, local);

  const offset = x - seam * bandWidth;
  const left = heightAt(seam - 1, bandWidth - seamWidth);
  const right = heightAt(seam, seamWidth);
  const trough = Math.min(left, right) * .64;
  const exiting = offset < 0;
  const t = Math.abs(offset) / seamWidth;
  const edge = exiting ? left : right;
  const farther = exiting ? heightAt(seam - 1, bandWidth - seamWidth - 4) : heightAt(seam, seamWidth + 4);
  const slope = (farther - edge) * seamWidth / 4;
  return Math.max(0, trough + (edge - trough) * t * t * (3 - 2 * t) + slope * t * t * (t - 1));
}

function spectrumColorStops(colors) {
  return colors.flatMap((color, i) => {
    const start = i === 0 ? 0 : (i * bandWidth + seamWidth) / graphWidth;
    const end = i === lastBand ? 1 : ((i + 1) * bandWidth - seamWidth) / graphWidth;
    return [[start, color], [end, color]];
  });
}

function spectrumGradient(id, colors) {
  const stops = spectrumColorStops(colors).map(([at, color]) =>
    `<stop offset="${at}" stop-color="${color}"/>`).join("");
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x2="${graphWidth}">${stops}</linearGradient>`;
}

function personalBars(baseline, scalar) {
  const paths = Array.from({ length: categories.length * 2 - 1 }, () => []);
  for (let x = 5; x < graphWidth - 4; x += 3.25) {
    const height = sampleWave(x, shares, "profile", scalar);
    if (height < .4) continue;
    const band = Math.floor(x / bandWidth);
    const local = x - band * bandWidth;
    let group = band * 2;
    if (local < seamWidth && band > 0) group -= 1;
    if (local > bandWidth - seamWidth && band < lastBand) group += 1;
    const y = baseline - height;
    paths[group].push(`M${point(x, y)} Q${point(x + .32, baseline - height * .42)} ${point(x + .7, baseline)}
      H${(x - .7).toFixed(2)} Q${point(x - .32, baseline - height * .42)} ${point(x, y)} Z`);
  }
  return paths.map((path, i) => {
    const paint = i % 2 ? "bar-seams" : `bars-${i / 2}`;
    return `<path d="${path.join("")}" fill="url(#${paint})" stroke="url(#${paint})" stroke-width=".83" stroke-linejoin="round"/>`;
  }).join("");
}

function renderSpectrum(place, comparison) {
  const baseline = 206;
  const max = Math.max(36.3, ...shares, ...comparison);
  const scalar = 193 / max;
  const fill = spectrumGradient("area-fill", categories.map(({ colors }) => tint(colors[1], "#ffffff", .42)));
  const outline = spectrumGradient("area-edge", categories.map(({ colors }) => tint(tint(colors[1], "#141824", .36), "#ffffff", .24)));
  const seams = spectrumGradient("bar-seams", categories.map(({ colors }) => colors[1]));
  const definitions = categories.map(({ colors }, i) => {
    return `<linearGradient id="bars-${i}" x2="0" y2="1"><stop offset="0" stop-color="${colors[0]}"/><stop offset=".63" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient>`;
  }).join("");
  const area = Array.from({ length: 321 }, (_, i) => {
    const x = 4 + i / 320 * (graphWidth - 8);
    return point(x, baseline - sampleWave(x, comparison, "area", scalar));
  });
  const crest = "M" + area.join(" L");
  frequencyGraph.innerHTML = `<defs>${fill}${outline}${seams}${definitions}</defs>
    <g class="guides-overlay">${guides([[36, .32, true], [92, .32, true], [150, .32, true], [206, .52]])}</g>
    <g class="guides-split">${guides([[93, .52], [112, .29, true], [208, .52]])}</g>
    <path class="frequency-district" d="${crest} L${graphWidth - 4} ${baseline} H4 Z" fill="url(#area-fill)" fill-opacity=".33"/>
    <g class="frequency-personal">${personalBars(baseline, scalar)}</g>
    <g class="frequency-district">
      <path d="${crest}" fill="none" stroke="#fff" stroke-opacity=".89" stroke-width="4.1" stroke-linejoin="round"/>
      <path d="${crest}" fill="none" stroke="url(#area-edge)" stroke-width="2.25" stroke-linejoin="round"/>
    </g>`;
  updateSpectrumMode(place, comparison);
}

function updateSpectrumMode(place, comparison) {
  frequencyGraph.dataset.mode = chartMode;
  frequencyGraph.setAttribute("aria-label", `${chartMode === "split" ? "분리" : "겹침"} 보기. ${categories.map(({ label }, i) =>
    `${label} 내 비중 ${shares[i]}%, ${place.name} ${comparison[i]}%`).join(". ")}`);
}

$("#frequency-axis").innerHTML = categories.map(({ label, colors }) =>
  `<span>${label}<i style="--gradient:${gradient(colors)}"></i></span>`).join("");

function renderResult() {
  const index = selectedDistrict ?? recommendedPlaces()[0].index;
  resultDistrict.value = index;
  const place = districts[index];
  const comparison = comparisonShares(place);
  const indicators = regionIndicators(place);
  const difference = place.rent - budget;
  const rentNote = difference === 0 ? "내 예산과 같아요" :
    `내 예산보다 ${money(Math.abs(difference))}만 원 ${difference > 0 ? "높아요" : "낮아요"}`;
  $("#result-rent").innerHTML = `<strong>${numberText(`${money(place.rent)}만 원`)}</strong><span>${numberText(rentNote)}</span>`;

  const highestShare = Math.max(...shares);
  const priority = $("#result-priority");
  priority.hidden = highestShare === 0;
  $("p", priority).innerHTML = categories.flatMap(({ label }, i) => highestShare > 0 && shares[i] === highestShare ?
    [`<span><strong>${label}</strong> <span>서울 ${numberText(`${indicators[i].rank}위`)}</span></span>`] : []).join("");

  $$("[data-district]").forEach((element) => { element.textContent = place.name; });
  paintTones("[data-district-tone]", districtTone(place));
  renderColorDifference(index, comparison);
  renderSpectrum(place, comparison);
  const max = Math.max(40, ...shares, ...comparison);
  const shareCell = (value, other = false) => `<td class="${other ? "share-other" : ""}"><div class="share-cell">
    <span class="share-bar" aria-hidden="true"><i style="--fill:${value / max * 100}%"></i></span><strong>${value}%</strong></div></td>`;
  $("#share-rows").innerHTML = categories.map(({ label, colors }, i) => {
    const difference = comparison[i] - shares[i];
    const sign = difference > 0 ? "+" : difference < 0 ? "−" : "";
    return `<tr style="--gradient:${gradient(colors)}"><th scope="row"><i class="metric-dot" aria-hidden="true"></i>${label}</th>
      ${shareCell(shares[i])}${shareCell(comparison[i], true)}<td class="share-difference">${sign}${Math.abs(difference)}%p</td></tr>`;
  }).join("");
  $("#district-details").innerHTML = categories.map(({ label, colors }, i) => `
    <article class="detail-card" style="--gradient:${gradient(colors)}">
      <i class="detail-accent" aria-hidden="true"></i>
      <header><h3>${label}</h3><strong class="indicator-rank">${indicators[i].rank}<small>위</small></strong></header>
      <p>${numberText(indicators[i].description)}</p>
    </article>
  `).join("") + `<article class="detail-card housing-card">
    <header><h3>주거비</h3></header>
    <div class="housing-grid"><div><span>월세</span><strong>${money(place.rent)}</strong><span>만 원</span></div>
      <div><span>중위보증금</span><strong>${money(place.deposit)}</strong><span>만 원</span></div>
    </div></article>`;
}

resultDistrict.addEventListener("change", () => {
  selectedDistrict = Number(resultDistrict.value);
  selectedByUser = true;
  renderResult();
});

colorPanel.addEventListener("click", (event) => {
  const button = event.target.closest("[data-color]");
  if (!button || button.dataset.color === colorPanel.dataset.colorMode) return;
  const mode = button.dataset.color;
  const side = mode === "side";
  hideColorReadouts();
  colorPanel.dataset.colorMode = mode;
  $$(".color-modes button", colorPanel).forEach((option) => {
    option.setAttribute("aria-pressed", String(option === button));
  });
  $(".color-pair", colorPanel).hidden = !side;
  $(".color-stack", colorPanel).hidden = side;
  if (!motionPreference.matches) {
    const view = $(side ? ".color-pair" : ".color-composite", colorPanel);
    view.getAnimations().forEach((animation) => animation.cancel());
    view.animate([{ opacity: .7 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  }
});

function setChartMode(mode) {
  if (mode === chartMode) return;
  chartMode = mode;
  switcher.dataset.mode = mode;
  $$("button", switcher).forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  const place = districts[selectedDistrict ?? recommendedPlaces()[0].index];
  updateSpectrumMode(place, comparisonShares(place));
}

switcher.addEventListener("click", (event) => {
  if (event.detail > 0 && event.timeStamp - lastSlideRelease < 100) return;
  const button = event.target.closest("button");
  if (button) setChartMode(button.dataset.mode);
});
switcher.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const next = event.key === "ArrowLeft" ? "overlay" : "split";
  setChartMode(next);
  $(`[data-mode="${next}"]`, switcher).focus();
});
let slide = null;
let lastSlideRelease = -Infinity;
switcher.addEventListener("pointerdown", (event) => {
  if (event.button === 0 && !slide) {
    lastSlideRelease = -Infinity;
    slide = { id: event.pointerId, x: event.clientX, dragging: false };
  }
});
switcher.addEventListener("pointermove", (event) => {
  if (slide?.id !== event.pointerId || (!slide.dragging && Math.abs(slide.x - event.clientX) < 6)) return;
  if (!slide.dragging) switcher.setPointerCapture(event.pointerId);
  slide.dragging = true;
  const { width } = switcher.getBoundingClientRect();
  const start = chartMode === "split" ? 1 : 0;
  const progress = clamp(start + (event.clientX - slide.x) / (width / 2), 0, 1);
  switcher.style.setProperty("--switch-offset", `${progress * (width / 2)}px`);
  switcher.setAttribute("data-dragging", "");
});
["pointerup", "pointercancel", "lostpointercapture", "pointerleave"].forEach((type) => {
  switcher.addEventListener(type, (event) => {
    if (event.pointerId !== slide?.id || (type === "pointerleave" && slide.dragging)) return;
    if (slide.dragging && type === "pointerup") {
      const distance = event.clientX - slide.x;
      if (Math.abs(distance) >= 14) setChartMode(distance < 0 ? "overlay" : "split");
      lastSlideRelease = event.timeStamp;
    }
    switcher.style.removeProperty("--switch-offset");
    switcher.removeAttribute("data-dragging");
    slide = null;
  });
});

function screenFromUrl() {
  const fragment = location.hash.slice(1);
  return screenNames.includes(fragment) ? fragment : "cover";
}

function showScreen(next, focus = true) {
  if (screen === next) return;
  const previous = screen;
  $("#status").hidden = true;
  if (previous === "result" && next === "directory") resultScroll = window.scrollY;
  if (["cover", "background"].includes(previous) && next === "settings") {
    signalPhase = (performance.now() / 1000 * coverTempo) % 1;
    signalTime = null;
    if (focus) startBudgetDemo(760);
  }
  screen = next;
  if (next === "intro") {
    if (introBudgetFrame?.budget !== budget) introBudgetFrame = null;
    introScreen.toggleAttribute("data-carried-wave", Boolean(introBudgetFrame));
    if (introBudgetFrame) {
      const { width, height } = introBudgetFrame.from;
      introScreen.style.setProperty("--intro-carried-width", `${width}px`);
      introScreen.style.setProperty("--intro-carried-height", `${height}px`);
    } else {
      introScreen.style.removeProperty("--intro-carried-width");
      introScreen.style.removeProperty("--intro-carried-height");
    }
    previewStarted = performance.now();
    previewLevels.fill(0);
    previewBeats.fill(0);
    introPalette.toggleAttribute("data-revealing", Boolean(openingArt || introBudgetFrame) && !motionPreference.matches);
    paletteItems.forEach((item) => item.removeAttribute("data-revealed"));
  }
  document.body.dataset.screen = next;
  $$(".screen").forEach((section) => { section.hidden = section.id !== next; });
  studioHeader.hidden = ["cover", "background", "intro"].includes(next);
  $$(".studio-steps button").forEach((button) => {
    if (button.dataset.step === next || (next === "directory" && button.dataset.step === "result")) {
      button.setAttribute("aria-current", "step");
    } else {
      button.removeAttribute("aria-current");
    }
  });
  scheduleSignalFrame();
  if (next === "rhythm" && (focus || !["settings", "intro"].includes(previous))) startEqualizerDemo(650);
  if (next === "cards") {
    renderRecommendations();
    if (!recommendationsScreen.hasAttribute("data-tone-in-flight")) startRecommendationGuide();
  }
  if (next === "result") {
    const filtered = recommendedPlaces(recommendationBudget.checked);
    const recommendations = filtered.length ? filtered : recommendedPlaces();
    if (!selectedByUser || selectedDistrict == null) {
      selectedByUser = false;
      selectedDistrict = recommendations[0].index;
    }
    const recommendedIndices = new Set(recommendations.map(({ index }) => index));
    const options = (entries) => entries.map(({ place, index }) => `<option value="${index}">${place.name}</option>`).join("");
    resultDistrict.innerHTML = `<optgroup label="추천 자치구">${options(recommendations)}</optgroup>
      <optgroup label="다른 자치구">${options(alphabeticalDistricts.filter(({ index }) => !recommendedIndices.has(index)))}</optgroup>`;
    renderResult();
  }
  if (focus) {
    const returnToResult = previous === "directory" && next === "result" && resultScroll != null;
    window.scrollTo(0, returnToResult ? resultScroll : 0);
    const target = returnToResult ? $("#result [data-step=directory]") : $("#" + next + " h1");
    if (!returnToResult) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
}

let screenNavigation = null;
let screenEntrance;
let screenWaveEntrance;
let budgetHandoff = null;
let introHandoff = null;
let rhythmHandoff = null;
let toneHandoff = null;
const coverScreen = $("#cover");
const stage = coverScreen.parentElement;
const budgetScreen = $("#settings");
const coverFlowWave = $("#cover-flow-wave");
const introScreen = $("#intro");
const studioHeader = $(".studio-header");
const budgetInterface = [studioHeader, ...$$(".page-heading, .budget-dial", budgetScreen)];
const rhythmScreen = $("#rhythm");
const rhythmInterface = [studioHeader, ...$$(".page-heading, .tone-preview, .weights, .rhythm-actions", rhythmScreen)];
const equalizerGuide = $("#equalizer-guide");
let equalizerDemo = null;
let equalizerDemoShown = false;
const waveTravelDuration = 740;
const recommendationsScreen = $("#cards");
const recommendationsInterface = [studioHeader, ...$$(".page-heading, .ranked-districts, .album-info", recommendationsScreen)];
const tonePreview = $(".tone-preview .tone-art");
const toneAlbum = $(".album-art");
const toneFlight = $("#tone-flight");
const toneFlightCard = $(".tone-flight-card", toneFlight);
const toneFlightFront = $(".tone-flight-front", toneFlight);
const toneFlightSummary = $("dl", toneFlight);
const smoothStep = (progress) => progress * progress * (3 - 2 * progress);

function carryOpeningToBudget(sourceCanvas) {
  window.scrollTo(0, 0);
  const from = sourceCanvas.getBoundingClientRect();
  if (!from.width || !from.height) {
    showScreen("settings");
    return;
  }

  const outgoing = sourceCanvas.closest(".screen");
  budgetScreen.dataset.coverArrival = "";
  showScreen("settings", false);
  budgetScreen.prepend(studioHeader);
  budgetScreen.inert = true;
  outgoing.dataset.outgoing = "";
  outgoing.inert = true;
  outgoing.hidden = false;
  coverFlowWave.hidden = false;

  const to = budgetCanvas.parentElement.getBoundingClientRect();
  const sheetWidth = budgetScreen.getBoundingClientRect().width;
  const { width, height } = coverFlowWave.getBoundingClientRect();
  const maxResolution = Math.min(2, Math.sqrt(3_200_000 / (width * height)));
  sizeWaveCanvas(coverFlowWave, width, height, maxResolution);
  const start = performance.now();
  budgetHandoff = { from, to, width, height, start, sheetWidth, outgoing, sourceCanvas };
  renderBudgetHandoff(start);
}

function renderBudgetHandoff(now) {
  const { from, to, width, height, start, sheetWidth, outgoing, sourceCanvas } = budgetHandoff;
  const progress = clamp((now - start) / 760, 0, 1);
  signalPhase = (now / 1000 * coverTempo) % 1;
  if (progress === 1) {
    signalTime = now;
    finishBudgetHandoff(true);
    return;
  }

  const move = smoothStep(progress);
  outgoing.style.transform = `translateX(${-100 * move}%)`;
  const incoming = `translateX(${100 * (1 - move)}%)`;
  budgetScreen.style.transform = incoming;
  const drawing = clearWave(coverFlowWave, width, height);
  if (!drawing) return;
  const { ctx } = drawing;
  const seam = sheetWidth * (1 - move);

  // The outgoing wave stays behind the opening copy while the incoming half meets it.
  if (seam > 0) renderOpeningWave(sourceCanvas, now);

  const landing = smoothStep(clamp((progress - .84) / .16, 0, 1));
  const left = to.left * landing;
  const coverCenter = from.top + from.height / 2;
  const edge = clamp((sheetWidth - from.left) / from.width, 0, 1);
  const outline = outlineAt(edge);
  const coverBands = Math.min(sourceCanvas.width, openingWaveBands);
  const bandPosition = (Math.min(Math.floor(edge * coverBands), coverBands - 1) + .5) / coverBands;
  const motion = coverBandMotion(bandPosition, lastOpeningPaint / 1000);
  const rest = from.height / 1.3;
  const join = outline ? {
    weight: 1 - landing,
    center: coverCenter - to.top + rest * (motion.offset + motion.height * (outline.center - .5)),
    height: rest * motion.height * outline.span,
    color: outline.color,
  } : null;
  ctx.save();
  ctx.beginPath();
  ctx.rect(seam, 0, Math.max(0, width - seam), height);
  ctx.clip();
  ctx.translate(seam + left, to.top);
  paintBudgetWave({ ctx, width: to.right - left, height: to.height }, signalPhase, budgetIntensity, join);
  ctx.restore();
}

function finishBudgetHandoff(reveal = false) {
  if (!budgetHandoff) return;
  const { outgoing } = budgetHandoff;
  budgetHandoff = null;
  outgoing.hidden = true;
  outgoing.inert = false;
  outgoing.style.removeProperty("transform");
  delete outgoing.dataset.outgoing;
  delete budgetScreen.dataset.coverArrival;
  budgetScreen.inert = false;
  budgetScreen.style.removeProperty("transform");
  stage.before(studioHeader);
  coverFlowWave.hidden = true;
  renderBudgetWave(motionPreference.matches ? .17 : signalPhase);
  if (reveal) {
    revealScreen(budgetScreen, budgetInterface);
    startBudgetDemo(320);
  }
}

function captureBudgetWave() {
  const source = budgetCanvas.getBoundingClientRect();
  if (!source.width || !source.height) return null;
  const layout = budgetCanvas.parentElement.getBoundingClientRect();
  if (!lastBudgetFrame || lastBudgetFrame.intensity !== budgetIntensity || Math.abs(lastBudgetFrame.width - layout.width) > 1 ||
      Math.abs(lastBudgetFrame.height - layout.height) > 1) {
    renderBudgetWave(motionPreference.matches ? .17 : signalPhase);
  }

  const pixelWidth = Math.round(budgetCanvas.width * budgetWaveFill(lastBudgetFrame?.width ?? layout.width));
  const pixelHeight = budgetCanvas.height;
  const context = budgetCanvas.getContext("2d");
  if (!context || !pixelWidth || !pixelHeight) return null;
  const pixels = context.getImageData(0, 0, pixelWidth, pixelHeight).data;
  const rowHasInk = (row) => {
    const offset = row * pixelWidth * 4;
    for (let alpha = offset + 3; alpha < offset + pixelWidth * 4; alpha += 4) {
      if (pixels[alpha] > 4) return true;
    }
    return false;
  };
  let top = 0;
  let bottom = pixelHeight - 1;
  while (top <= bottom && !rowHasInk(top)) top++;
  if (top > bottom) return null;
  while (!rowHasInk(bottom)) bottom--;
  top = Math.max(0, top - 2);
  bottom = Math.min(pixelHeight - 1, bottom + 2);

  const canvas = document.createElement("canvas");
  canvas.width = pixelWidth;
  canvas.height = bottom - top + 1;
  const copy = canvas.getContext("2d");
  if (!copy) return null;
  copy.drawImage(budgetCanvas, 0, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  const from = {
    left: source.left,
    top: source.top + top * source.height / pixelHeight,
    width: canvas.width * source.width / budgetCanvas.width,
    height: canvas.height * source.height / pixelHeight,
  };
  return { budget, canvas, from };
}

function carryBudgetToIntro() {
  if (!introBudgetFrame) {
    showScreen("intro");
    return;
  }
  const animate = !motionPreference.matches;
  if (animate) introScreen.dataset.budgetFlight = "";
  showScreen("intro", false);
  window.scrollTo(0, 0);
  if (!animate) {
    renderOpeningWave(openingWaves.intro, performance.now(), false, true);
    revealScreen(introScreen, []);
    return;
  }
  const to = openingWaves.intro.getBoundingClientRect();
  introScreen.inert = true;
  coverFlowWave.hidden = false;
  const { width, height } = coverFlowWave.getBoundingClientRect();
  sizeWaveCanvas(coverFlowWave, width, height, Math.min(2, Math.sqrt(3_200_000 / (width * height))));
  introHandoff = { from: introBudgetFrame.from, to, width, height, start: performance.now() };
  renderIntroHandoff(introHandoff.start);
  scheduleSignalFrame();
}

function renderIntroHandoff(now) {
  const { from, to, width, height, start } = introHandoff;
  const progress = clamp((now - start) / 820, 0, 1);
  if (progress === 1) {
    finishIntroHandoff(true);
    return;
  }
  const drawing = clearWave(coverFlowWave, width, height);
  const travel = smoothStep(progress);
  if (drawing) drawing.ctx.drawImage(introBudgetFrame.canvas,
    mix(from.left, to.left, travel), mix(from.top, to.top, travel),
    mix(from.width, to.width, travel), mix(from.height, to.height, travel));
}

function finishIntroHandoff(reveal = false) {
  if (!introHandoff) return;
  introHandoff = null;
  coverFlowWave.hidden = true;
  introScreen.inert = false;
  delete introScreen.dataset.budgetFlight;
  previewStarted = performance.now();
  renderOpeningWave(openingWaves.intro, previewStarted, !motionPreference.matches, true);
  if (reveal) revealScreen(introScreen, []);
}

function carryRhythmToEqualizer() {
  const fromIntro = screen === "intro";
  const sourceCanvas = fromIntro ? openingWaves.intro : budgetCanvas;
  if (fromIntro && !sourceCanvas.parentElement.hasAttribute("data-beat") && (openingArt || introBudgetFrame)) {
    renderOpeningWave(sourceCanvas, performance.now(), true, true);
  }
  const from = sourceCanvas.getBoundingClientRect();
  if (!from.width || !from.height || (fromIntro && !sourceCanvas.parentElement.hasAttribute("data-beat"))) {
    showScreen("rhythm");
    return;
  }
  if (!fromIntro) renderBudgetWave(signalPhase);
  rhythmScreen.dataset.waveInFlight = "travel";
  showScreen("rhythm", false);
  rhythmScreen.inert = true;
  window.scrollTo(0, 0);
  const to = rhythmArt.getBoundingClientRect();
  displayedShares = [...shares];
  renderRhythmWave(0, true);
  coverFlowWave.hidden = false;
  const { width, height } = coverFlowWave.getBoundingClientRect();
  sizeWaveCanvas(coverFlowWave, width, height, Math.min(2, Math.sqrt(3_200_000 / (width * height))));
  const start = performance.now();
  rhythmHandoff = {
    from, to, start, layerWidth: width, layerHeight: height, scrollY: window.scrollY, sourceCanvas,
  };
  renderRhythmHandoff(start);
  scheduleSignalFrame();
}

function renderRhythmHandoff(now) {
  const handoff = rhythmHandoff;
  const { from, to, start, layerWidth, layerHeight, scrollY, sourceCanvas } = handoff;
  const progress = clamp((now - start) / waveTravelDuration, 0, 1);
  if (progress === 1) {
    finishRhythmHandoff(true);
    return;
  }

  if (progress >= .64 && rhythmScreen.dataset.waveInFlight === "travel") {
    rhythmScreen.dataset.waveInFlight = "landing";
    rhythmInterface.forEach((part, index) => part.animate([
      { opacity: 0, translate: "0 7px" },
      { opacity: 1, translate: "0 0" },
    ], { delay: index * 18, duration: 225, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "backwards" }));
  }

  const move = 1 - (1 - progress) ** 2.5;
  const blend = smoothStep(clamp((progress - .12) / .84, 0, 1));
  const width = mix(from.width, to.width, move);
  const plannedHeight = mix(from.height, to.height, move);
  const landing = clamp((progress - .68) / .32, 0, 1);
  const height = plannedHeight * (1 + .035 * Math.sin(Math.PI * landing));
  const x = mix(from.left, to.left, move);
  const y = mix(from.top, to.top + scrollY - window.scrollY, move) - (height - plannedHeight) * rhythmWaveBaseline;
  const drawing = clearWave(coverFlowWave, layerWidth, layerHeight);
  if (!drawing) return;
  const { ctx } = drawing;
  ctx.save();
  ctx.globalAlpha = 1 - blend;
  const sourceFraction = 1 - blend / 2;
  const sourceY = y + (rhythmWaveBaseline - .5) * height * blend;
  ctx.drawImage(sourceCanvas, 0, 0, sourceCanvas.width, sourceCanvas.height * sourceFraction,
    x, sourceY, width, height * sourceFraction);
  if (blend > 0) {
    ctx.globalAlpha = blend;
    ctx.drawImage(rhythmCanvas, x, y, width, height);
  }
  ctx.restore();
}

function finishRhythmHandoff(reveal = false) {
  if (!rhythmHandoff) return;
  const arriving = rhythmScreen.dataset.waveInFlight === "landing";
  rhythmHandoff = null;
  rhythmScreen.inert = false;
  renderRhythmWave(0, !motionPreference.matches);
  coverFlowWave.hidden = true;
  delete rhythmScreen.dataset.waveInFlight;
  if (reveal) {
    revealScreen(rhythmScreen, arriving ? [] : rhythmInterface);
    startEqualizerDemo(1100);
  }
}

function startEqualizerDemo(delay) {
  if (equalizerDemoShown || motionPreference.matches) return;
  equalizerDemoShown = true;
  const index = shares[0] < 70 ? 0 : shares.indexOf(Math.min(...shares));
  const value = Math.min(100, shares[index] + 34);
  const target = distributeSliderShares(100 - value, shares.filter((_, i) => i !== index));
  target.splice(index, 0, value);
  equalizerGuide.style.setProperty("--equalizer-guide-ink", tint(equalizerInks[index], "#141418", .52));
  equalizerDemo = { index, target, start: performance.now() + delay, displayed: null };
  scheduleSignalFrame();
}

function stopEqualizerDemo() {
  if (!equalizerDemo) return;
  weightRows[equalizerDemo.index].removeAttribute("data-demo-channel");
  equalizerDemo = null;
  delete rhythmScreen.dataset.equalizerDemo;
  paintWeightValues(shares);
  paintTones("#rhythm .tone-art", myTone);
}

function previewEqualizer(now) {
  if (!equalizerDemo || now < equalizerDemo.start) return shares;
  const { index, target, start, displayed } = equalizerDemo;
  const time = now - start;
  if (time >= 2950) {
    stopEqualizerDemo();
    return shares;
  }
  if (!rhythmScreen.hasAttribute("data-equalizer-demo")) {
    rhythmScreen.dataset.equalizerDemo = "";
    weightRows[index].setAttribute("data-demo-channel", "");
  }
  const reach = smoothStep(clamp(time / 780, 0, 1)) * (1 - smoothStep(clamp((time - 2140) / 740, 0, 1)));
  const values = distribute(100, shares.map((value, i) => mix(value, target[i], reach)));
  if (!displayed || values.some((value, i) => value !== displayed[i])) {
    equalizerDemo.displayed = values;
    paintWeightValues(values);
    paintTones("#rhythm .tone-art", toneForWeights(values));
  }
  return values;
}

function carryToneToRecommendations() {
  const from = tonePreview.getBoundingClientRect();
  if (!from.width || !from.height) {
    showScreen("cards");
    return;
  }
  recommendationsScreen.dataset.toneInFlight = "";
  toneFlightFront.replaceChildren(tonePreview.cloneNode(true));
  toneFlightSummary.innerHTML = [
    ["월세 예산", `${money(budget)}만 원`],
    ...categories.map(({ label, colors }, i) => [label, `${shares[i]}%`, gradient(colors)]),
  ].map(([label, value, color]) => `<div><dt>${color ? `<i style="--gradient:${color}"></i>` : ""}${label}</dt><dd>${value}</dd></div>`).join("");
  showScreen("cards", false);
  window.scrollTo(0, 0);
  const to = toneAlbum.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const size = Math.min(412, width * .84, height * .77);
  const center = { left: (width - size) / 2, top: (height - size) / 2, width: size, height: size };
  const transformAt = (box) => `translate(${box.left}px, ${box.top}px)
    scale(${box.width / size}, ${box.height / size})`;
  toneFlight.style.width = `${size}px`;
  toneFlight.hidden = false;
  const duration = 3650;
  const flight = toneFlight.animate([
    { transform: transformAt(from), offset: 0, easing: "cubic-bezier(.25, .65, .25, 1)" },
    { transform: transformAt(center), offset: .14 },
    { transform: transformAt(center), offset: .86, easing: "cubic-bezier(.45, .05, .25, 1)" },
    { transform: transformAt(to), offset: 1 },
  ], { duration, fill: "both" });
  const flip = toneFlightCard.animate([
    { transform: "rotateY(0deg)", offset: 0 },
    { transform: "rotateY(0deg)", offset: .14, easing: "ease-in-out" },
    { transform: "rotateY(180deg)", offset: .29 },
    { transform: "rotateY(180deg)", offset: .72, easing: "ease-in-out" },
    { transform: "rotateY(360deg)", offset: .86 },
    { transform: "rotateY(360deg)", offset: 1 },
  ], { duration, fill: "both" });
  toneHandoff = { flight, flip };
  const finish = () => {
    if (toneHandoff?.flight === flight) finishToneHandoff(true);
  };
  flight.finished.then(finish, finish);
}

function finishToneHandoff(reveal) {
  if (!toneHandoff) return;
  const { flight, flip } = toneHandoff;
  toneHandoff = null;
  flight.cancel();
  flip.cancel();
  toneFlight.hidden = true;
  toneFlightFront.replaceChildren();
  delete recommendationsScreen.dataset.toneInFlight;
  if (reveal) {
    revealScreen(recommendationsScreen, recommendationsInterface);
    if (!startRecommendationGuide()) revealRecommendationMatch(350);
  }
}

function revealScreen(section, parts) {
  if (!motionPreference.matches) {
    parts.forEach((part) => part.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: 65, duration: 240, easing: "ease-out", fill: "backwards",
    }));
  }
  const heading = $("h1", section);
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function finishHandoffs(reveal) {
  finishBudgetHandoff(reveal);
  finishIntroHandoff(reveal);
  finishRhythmHandoff(reveal);
  finishToneHandoff(reveal);
}

function moveWaveBetween(from, to) {
  return `translate(${from.left - to.left}px, ${from.top - to.top}px)
    scale(${from.width / to.width}, ${from.height / to.height})`;
}

function paintScreenWave(name) {
  if (name === "settings") renderBudgetWave(signalPhase);
  else if (name === "rhythm") renderRhythmWave(0, !motionPreference.matches);
  else if (openingWaves[name] && (openingArt || (name === "intro" && introBudgetFrame))) {
    renderOpeningWave(openingWaves[name], performance.now(), !motionPreference.matches, true);
  }
}

window.addEventListener("resize", () => finishHandoffs(true));
motionPreference.addEventListener("change", () => {
  stopBudgetDemo();
  stopEqualizerDemo();
  stopRecommendationGuide();
  finishHandoffs(true);
});

function navigate(next, updateUrl = false) {
  if (next === (screenNavigation?.destination ?? screen)) return;
  screenNavigation?.transition.skipTransition();
  screenNavigation = null;
  if (directoryComparison.open) directoryComparison.close();
  stopBudgetDemo();
  stopEqualizerDemo();
  stopRecommendationGuide();
  hideColorReadouts();
  coverRipples = [];
  coverScreen.removeAttribute("data-wave-ripple");
  finishHandoffs(false);
  if (screen === "settings" && next === "intro") introBudgetFrame = captureBudgetWave();
  screenEntrance?.cancel();
  screenWaveEntrance?.cancel();
  const root = document.documentElement;
  delete root.dataset.screenMotion;
  delete root.dataset.openingMotion;
  delete root.dataset.coverSlide;

  if (updateUrl) {
    history.pushState(null, "", next === "cover" ? location.href.split("#")[0] : "#" + next);
  }
  if (next === screen) return;

  const sourceWave = openingWaves[screen];
  if (["cover", "background"].includes(screen) && next === "settings" &&
      !motionPreference.matches && sourceWave.parentElement.hasAttribute("data-beat")) {
    carryOpeningToBudget(sourceWave);
    return;
  }
  if (screen === "settings" && next === "intro") {
    carryBudgetToIntro();
    return;
  }

  if ((screen === "settings" || screen === "intro") && next === "rhythm" && !motionPreference.matches && rhythmCanvas.animate) {
    carryRhythmToEqualizer();
    return;
  }
  if (screen === "rhythm" && next === "cards" && !motionPreference.matches && toneAlbum.animate) {
    carryToneToRecommendations();
    return;
  }

  const forward = screenNames.indexOf(next) > screenNames.indexOf(screen);
  const openingPanels = ["cover", "background", "settings"];
  const coverSlide = openingPanels.includes(screen) && openingPanels.includes(next);
  if (motionPreference.matches || !document.startViewTransition) {
    const fromWave = screenWaves[screen]?.getBoundingClientRect();
    showScreen(next);
    if (!motionPreference.matches) {
      const entrance = coverSlide ? [
        { clipPath: forward ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)" },
        { clipPath: "inset(0)" },
      ] : [
        { opacity: .76, transform: `translateX(${forward ? 8 : -8}px)` },
        { opacity: 1, transform: "none" },
      ];
      screenEntrance = document.getElementById(next).animate?.(entrance, {
        duration: coverSlide ? 720 : 210, easing: coverSlide ? "cubic-bezier(.55, .04, .24, 1)" : "ease-out",
      });
      const incomingWave = screenWaves[next];
      const toWave = incomingWave?.getBoundingClientRect();
      if (fromWave?.width && toWave?.width && toWave.height) {
        paintScreenWave(next);
        screenWaveEntrance = incomingWave.animate?.([
          { transform: moveWaveBetween(fromWave, toWave), transformOrigin: "top left" },
          { transform: "none", transformOrigin: "top left" },
        ], { duration: 620, easing: "cubic-bezier(.22, .61, .36, 1)" });
      }
    }
    return;
  }

  root.dataset.screenMotion = forward ? "forward" : "back";
  if (screen !== "cover" && next !== "cover") root.dataset.openingMotion = "";
  if (coverSlide) root.dataset.coverSlide = root.dataset.screenMotion;
  const navigation = { destination: next, transition: null };
  screenNavigation = navigation;
  navigation.transition = document.startViewTransition(() => {
    if (screenNavigation !== navigation) return;
    showScreen(next);
    paintScreenWave(next);
  });
  const finish = () => {
    if (screenNavigation !== navigation) return;
    screenNavigation = null;
    delete root.dataset.screenMotion;
    delete root.dataset.openingMotion;
    delete root.dataset.coverSlide;
  };
  navigation.transition.ready.catch(() => {});
  navigation.transition.finished.then(finish, finish);
}

history.scrollRestoration = "manual";
$$("[data-step]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.step, true)));
window.addEventListener("popstate", () => navigate(screenFromUrl()));
window.addEventListener("hashchange", (event) => {
  navigate(screenFromUrl());
  if (!location.hash && new URL(event.oldURL).hash === "#exhibition") window.scrollTo(0, 0);
});

function downloadResult(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

$("#save").addEventListener("click", () => {
  const place = districts[selectedDistrict ?? recommendedPlaces()[0].index];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    showNotice("이 브라우저에서는 결과 이미지를 만들 수 없어요.");
    return;
  }

  const ink = "#141824";
  const muted = "#525d72";
  const paper = "#f7f8fb";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "top";

  function write(label, x, y, size, weight = 500, color = ink, maxWidth = 952) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Pretendard, sans-serif`;
    ctx.fillText(label, x, y, maxWidth);
  }

  write("Find My Place", 64, 57, 29, 650);
  write("Sound Check", 64, 108, 75, 650);
  write(`${place.name} 비교 결과`, 64, 205, 33, 550, muted);

  for (const [x, label, tone] of [[64, "내 색", myTone], [554, place.name, districtTone(place)]]) {
    const profile = toneProfile(tone);
    const fill = ctx.createLinearGradient(0, 264, 0, 582);
    for (let i = 0; i < profile.length; i += 3) {
      fill.addColorStop((i + 1.5) / profile.length, colorHex(displayColor(profile.slice(i, i + 3))));
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 264, 462, 380, 17);
    ctx.clip();
    ctx.fillStyle = fill;
    ctx.fillRect(x, 264, 462, 318);
    ctx.fillStyle = ink;
    ctx.fillRect(x, 582, 462, 62);
    write(label, x + 24, 597, 27, 650, paper, 414);
    ctx.restore();
  }

  write("내 월세 예산", 64, 695, 25, 550, muted);
  write(`${money(budget)}만 원`, 64, 735, 45, 750);
  write(`${place.name} 월세`, 554, 695, 25, 550, muted);
  write(`${money(place.rent)}만 원`, 554, 735, 45, 750);
  write(budgetStatus(place.rent), 554, 797, 28, 600, muted);

  ctx.fillStyle = "#ccd5e4";
  ctx.fillRect(64, 870, 952, 2);
  const highest = Math.max(...shares);
  const priorities = categories.filter((_, i) => shares[i] === highest).map(({ label }) => label);
  write("가장 중시한 생활 기준", 64, 910, 25, 550, muted);
  write(`${priorities.join(" · ")}   ${highest}%`, 64, 953, 39, 700);

  downloadResult(canvas.toDataURL("image/png"), `find-my-place-${place.name}.png`);
  showNotice("비교 결과 이미지를 저장했어요.");
});

$("#save-data").addEventListener("click", () => {
  const place = districts[selectedDistrict ?? recommendedPlaces()[0].index];
  const allocations = distribute(budget, shares);
  const detail = regionIndicators(place);
  const result = {
    "이름": "My Place",
    "월세 예산 (만원)": budget,
    "생활 요소 (%)": Object.fromEntries(categories.map(({ label }, i) => [label, shares[i]])),
    "생활 요소 배분 (만원)": Object.fromEntries(categories.map(({ label }, i) => [label, allocations[i]])),
    "미배분 예산 (만원)": 0,
    "비교 지역": place.name,
    "비교 지역 월세 (만원)": place.rent,
    "예산 대비 지역 월세 차이 (만원)": place.rent - budget,
    "중위보증금 (만원)": place.deposit,
    "상세 지표": Object.fromEntries(categories.map(({ label }, i) => [
      label, { "등급": detail[i].grade, "순위": detail[i].rank, "내용": detail[i].description },
    ])),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }));
  downloadResult(url, `find-my-place-${place.name}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showNotice("비교 결과 파일을 다운로드했습니다.");
});

function showNotice(message) {
  const status = $("#status");
  clearTimeout(statusTimer);
  status.textContent = message;
  status.hidden = false;
  statusTimer = setTimeout(() => { status.hidden = true; }, 3000);
}

function enableExperienceCursor() {
  const cursor = $(".experience-cursor");
  const mouse = matchMedia("(any-hover: hover) and (any-pointer: fine) and (forced-colors: none)");

  const hide = () => {
    if (cursor.hidden) return;
    cursor.hidden = true;
    delete document.body.dataset.experienceCursor;
  };
  const track = (event) => {
    const target = event.target;
    if (event.pointerType !== "mouse" || !mouse.matches || !(target instanceof Element) ||
        !target.closest(".screen, .studio-header") ||
        target.closest("dialog, select, textarea, input:not([type=range]), [contenteditable]")) {
      hide();
      return;
    }

    const entering = cursor.hidden;
    const { clientX, clientY } = event;
    cursor.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;
    cursor.toggleAttribute("data-action", Boolean(target.closest("button:not(:disabled), a[href]")));
    if (entering) {
      cursor.hidden = false;
      document.body.dataset.experienceCursor = "";
    }
  };

  document.addEventListener("pointerover", track, { passive: true });
  document.addEventListener("pointermove", track, { passive: true });
  document.documentElement.addEventListener("pointerleave", hide);
  document.addEventListener("pointercancel", hide);
  document.addEventListener("keydown", hide);
  window.addEventListener("blur", hide);
  window.addEventListener("resize", hide);
  window.addEventListener("scroll", hide, { passive: true });
  mouse.addEventListener("change", hide);
}

enableExperienceCursor();
setBudget(defaultBudget);
updateWeights();
showScreen(screenFromUrl(), false);
