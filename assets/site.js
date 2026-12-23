// Copy-email button and the sideways quotes.
(() => {
  const copy = document.querySelector("[data-copy]");
  const status = document.querySelector("[data-copy-status]");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      status.textContent = "Copied to your clipboard.";
    } catch {
      status.textContent = "Could not copy. Select the address instead.";
    }
    setTimeout(() => (status.textContent = ""), 3000);
  });
})();

(() => {
  const root = document.querySelector("[data-quotes]");
  if (!root) return;
  const track = root.querySelector(".quotes-track");
  const slides = [...track.children];
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const marks = slides.map((slide, i) => {
    const mark = document.createElement("button");
    mark.type = "button";
    mark.setAttribute("aria-label", `Quote ${i + 1}`);
    mark.addEventListener("click", () => go(i));
    return mark;
  });
  root.querySelector(".quotes-marks").append(...marks);

  const pitch = () => slides[1].offsetLeft - slides[0].offsetLeft;
  const clamp = (index) => Math.min(slides.length - 1, Math.max(0, index));
  const current = () => clamp(Math.round(track.scrollLeft / pitch()));

  // Steps count from where the track is heading, so quick presses all register.
  let target = null;
  let settle = 0;
  const release = () => {
    clearTimeout(settle);
    settle = setTimeout(() => (target = null), 200);
  };
  const go = (index) => {
    target = clamp(index);
    track.scrollTo({ left: target * pitch(), behavior: still.matches ? "auto" : "smooth" });
    release();
  };

  const update = () => {
    const index = current();
    slides.forEach((slide, i) => slide.classList.toggle("is-aside", i !== index));
    marks.forEach((mark, i) =>
      i === index ? mark.setAttribute("aria-current", "true") : mark.removeAttribute("aria-current")
    );
  };

  track.addEventListener("scroll", () => {
    update();
    release();
  }, { passive: true });
  track.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    go((target ?? current()) + by);
  });

  // Touch scrolls natively. A mouse drags, or clicks the quote peeking in.
  let drag = null;
  track.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag = { x: event.clientX, left: track.scrollLeft, from: current(), slide: event.target.closest("li") };
    track.setPointerCapture(event.pointerId);
    track.classList.add("is-dragging");
  });
  track.addEventListener("pointermove", (event) => {
    if (drag) track.scrollLeft = drag.left - (event.clientX - drag.x);
  });
  const drop = (event) => {
    if (!drag) return;
    const moved = event.clientX - drag.x;
    const { from, slide } = drag;
    drag = null;
    if (Math.abs(moved) > 40) go(from - Math.sign(moved));
    else go(slide && Math.abs(moved) < 5 ? slides.indexOf(slide) : from);
    // snapping comes back once the glide is over, otherwise it would cut it short
    setTimeout(() => drag || track.classList.remove("is-dragging"), 600);
  };
  track.addEventListener("pointerup", drop);
  track.addEventListener("pointercancel", drop);

  addEventListener("resize", update);
  update();
})();
