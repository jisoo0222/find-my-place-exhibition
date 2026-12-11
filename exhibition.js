const artwork = document.querySelectorAll("[data-illustration]");

function exhibitDrawing({ x, y, width, height, html, src }) {
  if (src) {
    const image = document.createElement("img");
    image.className = "exhibit-image";
    image.width = width;
    image.height = height;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.src = src;
    return image;
  }

  const drawing = document.createElement("div");
  drawing.className = "exhibit-drawing";
  drawing.inert = true;
  drawing.setAttribute("aria-hidden", "true");
  drawing.style.setProperty("--illustration-x", `${-x}px`);
  drawing.style.setProperty("--illustration-y", `${-y}px`);
  if (x === 0 && y === 0) {
    drawing.style.width = `${width}px`;
    drawing.style.height = `${height}px`;
  }
  drawing.innerHTML = html;
  return drawing;
}

const artworkResize = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const { width } = exhibitionIllustrations[target.dataset.illustration];
    target.style.setProperty("--illustration-scale", contentRect.width / width);
  }
});

const artworkVisibility = new IntersectionObserver((entries, observer) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    const illustration = exhibitionIllustrations[target.dataset.illustration];
    if (!illustration.src) {
      target.style.setProperty("--illustration-scale", target.clientWidth / illustration.width);
      artworkResize.observe(target);
    }
    target.append(exhibitDrawing(illustration));
    observer.unobserve(target);
  }
}, { rootMargin: "360px" });

for (const element of artwork) {
  const { width, height } = exhibitionIllustrations[element.dataset.illustration];
  element.style.aspectRatio = `${width} / ${height}`;
  artworkVisibility.observe(element);
}

const exhibition = document.querySelector(".exhibition");
const reducedExhibitMotion = matchMedia("(prefers-reduced-motion: reduce)");
const exhibitPhone = matchMedia("(max-width: 640px), (orientation: landscape) and (max-width: 960px) and (max-height: 500px) and (pointer: coarse)");
let exhibitPreview;

function updateExhibitPreviews() {
  if (!exhibitPhone.matches) {
    if (exhibitPreview?.open) exhibitPreview.close();
    return;
  }
  if (exhibitPreview) return;

  exhibitPreview = document.createElement("dialog");
  exhibitPreview.className = "exhibit-preview";
  exhibitPreview.setAttribute("aria-labelledby", "exhibit-preview-title");
  exhibitPreview.innerHTML = `
    <header>
      <h2 id="exhibit-preview-title"></h2>
      <form method="dialog"><button aria-label="그래픽 닫기">닫기</button></form>
    </header>
    <div class="exhibit-preview-scroller" tabindex="0" role="region" aria-label="확대한 그래픽">
      <div class="exhibit-preview-sheet"></div>
    </div>
    <div class="exhibit-preview-actions" role="group" aria-label="그래픽 확대 조절">
      <span>밀어서 보기</span>
      <button type="button" data-preview-zoom="fit">맞춤</button>
      <button type="button" data-preview-zoom="out" aria-label="그래픽 축소">−</button>
      <button type="button" data-preview-zoom="in" aria-label="그래픽 확대">+</button>
    </div>`;
  exhibition.append(exhibitPreview);

  const scroller = exhibitPreview.querySelector(".exhibit-preview-scroller");
  const sheet = exhibitPreview.querySelector(".exhibit-preview-sheet");
  const title = exhibitPreview.querySelector("h2");
  const zoomOut = exhibitPreview.querySelector('[data-preview-zoom="out"]');
  const zoomIn = exhibitPreview.querySelector('[data-preview-zoom="in"]');
  let illustration;
  let scale;
  let trigger;
  const fittedScale = () => Math.min(1, scroller.clientWidth / illustration.width);

  function setPreviewScale(next, anchor = "start") {
    const x = scale ? (scroller.scrollLeft + scroller.clientWidth / 2) / scale : 0;
    const y = scale ? (scroller.scrollTop + scroller.clientHeight / 2) / scale : 0;
    const fit = fittedScale();
    scale = Math.min(1.6, Math.max(fit, next));
    sheet.style.width = `${illustration.width * scale}px`;
    sheet.style.height = `${illustration.height * scale}px`;
    sheet.style.setProperty("--illustration-scale", scale);
    const left = anchor === "center" ? (illustration.width * scale - scroller.clientWidth) / 2
      : anchor === "keep" ? x * scale - scroller.clientWidth / 2 : 0;
    scroller.scrollTo(left, anchor === "keep" ? y * scale - scroller.clientHeight / 2 : 0);
    zoomOut.disabled = scale <= fit + .001;
    zoomIn.disabled = scale >= 1.599;
  }

  exhibitPreview.addEventListener("click", (event) => {
    const operation = event.target.closest("[data-preview-zoom]")?.dataset.previewZoom;
    if (!operation) return;
    if (operation === "fit") setPreviewScale(fittedScale());
    else setPreviewScale(operation === "in" ? scale * 1.4 : scale / 1.4, "keep");
  });
  exhibitPreview.addEventListener("close", () => {
    sheet.replaceChildren();
    trigger?.focus({ preventScroll: true });
  });
  for (const figure of artwork) {
    const label = figure.getAttribute("aria-label");
    if (!figure.matches("figure") || figure.getAttribute("aria-hidden") === "true" || !label) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "exhibit-preview-trigger";
    button.textContent = "크게 보기 ↗";
    button.setAttribute("aria-label", `${label} 크게 보기`);
    button.setAttribute("aria-haspopup", "dialog");
    figure.after(button);
    button.addEventListener("click", () => {
      trigger = button;
      title.textContent = label;
      const art = figure.dataset.illustration;
      illustration = exhibitionIllustrations[art];
      sheet.dataset.previewArt = art;
      sheet.replaceChildren(exhibitDrawing(illustration));
      sheet.querySelectorAll("img").forEach((img) => { img.loading = "eager"; });
      exhibitPreview.showModal();
      setPreviewScale(Math.min(.85, 1280 / illustration.width), "center");
    });
  }
}

updateExhibitPreviews();
exhibitPhone.addEventListener("change", updateExhibitPreviews);

if (!reducedExhibitMotion.matches) {
  const exhibitReveal = new IntersectionObserver((entries, observer) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.dataset.exhibitReveal = "visible";
      observer.unobserve(target);
    }
  }, { rootMargin: "0px 0px -24px 0px" });

  const highlights = exhibition.querySelectorAll(
    ".exhibit-heading, .exhibit-conversation figure, .exhibit-section > figure, " +
    ".exhibit-research-grid > :not(.exhibit-comparison-arrow), .exhibit-criteria-content > figure, .exhibit-criteria-summary > figure, " +
    ".exhibit-monitor, .exhibit-visuals > section, .exhibit-steps > section > figure, " +
    ".exhibit-deep > .exhibit-steps > figure, .exhibit-result-body > *, .exhibit-footer-copy"
  );
  for (const highlight of highlights) {
    highlight.dataset.exhibitReveal = "waiting";
    exhibitReveal.observe(highlight);
  }
}

const exhibitProgress = document.querySelector(".exhibit-reading-progress");
let exhibitProgressFrame = 0;

function updateExhibitProgress() {
  exhibitProgressFrame = 0;
  const { top, height } = exhibition.getBoundingClientRect();
  const progress = Math.min(1, Math.max(0, -top / Math.max(1, height - innerHeight)));
  exhibitProgress.style.setProperty("--reading-progress", progress);
}

function scheduleExhibitProgress() {
  if (!exhibitProgressFrame) exhibitProgressFrame = requestAnimationFrame(updateExhibitProgress);
}

window.addEventListener("scroll", scheduleExhibitProgress, { passive: true });
window.addEventListener("resize", scheduleExhibitProgress);
new ResizeObserver(scheduleExhibitProgress).observe(exhibition);
