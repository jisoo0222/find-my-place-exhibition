const artwork = document.querySelectorAll("[data-illustration]");

const artworkResize = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const { width } = exhibitionIllustrations[target.dataset.illustration];
    target.style.setProperty("--illustration-scale", contentRect.width / width);
  }
});

const artworkVisibility = new IntersectionObserver((entries, observer) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    const { x, y, width, html } = exhibitionIllustrations[target.dataset.illustration];
    const drawing = document.createElement("div");
    drawing.className = "exhibit-drawing";
    drawing.inert = true;
    drawing.setAttribute("aria-hidden", "true");
    drawing.style.setProperty("--illustration-x", `${-x}px`);
    drawing.style.setProperty("--illustration-y", `${-y}px`);
    target.style.setProperty("--illustration-scale", target.clientWidth / width);
    drawing.innerHTML = html;
    target.append(drawing);
    artworkResize.observe(target);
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

if (!reducedExhibitMotion.matches) {
  const exhibitReveal = new IntersectionObserver((entries, observer) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.dataset.exhibitReveal = "visible";
      observer.unobserve(target);
    }
  }, { rootMargin: "0px 0px -24px 0px" });

  const highlights = exhibition.querySelectorAll(
    ".exhibit-cover-copy, .exhibit-heading, .exhibit-conversation figure, .exhibit-section > figure, " +
    ".exhibit-research-grid > :not(.exhibit-comparison-arrow), .exhibit-criteria-content > figure, .exhibit-criteria-summary > figure, " +
    ".exhibit-monitor, .exhibit-visuals > section, .exhibit-steps > section > figure, " +
    ".exhibit-deep > .exhibit-steps > figure, .exhibit-result-body > *, .exhibit-footer > p"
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
