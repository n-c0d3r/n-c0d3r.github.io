// Copy-email button.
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
