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
