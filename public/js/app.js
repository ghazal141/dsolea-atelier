// ملف: js/app.js — فلترة المتجر
// المنتجات تُرسم من السيرفر (catalog.js)، لذلك نبحث عن البطاقات في كل مرة نفلتر.
document.addEventListener("DOMContentLoaded", () => {
  const scentCheckboxes = document.querySelectorAll(".scent-filter");
  const materialCheckboxes = document.querySelectorAll(".material-filter");
  const burnSlider = document.getElementById("burn-filter");
  const noResults = document.getElementById("no-results");
  const clearBtn = document.getElementById("clear-filters");
  const timeValue = document.getElementById("time-value");
  const grid = document.querySelector(".products-grid");

  if (!grid) return; // ليست صفحة المتجر

  function filterProducts() {
    const selectedScents = Array.from(scentCheckboxes).filter((cb) => cb.checked).map((cb) => cb.value);
    const selectedMaterials = Array.from(materialCheckboxes).filter((cb) => cb.checked).map((cb) => cb.value);
    const maxBurnTime = burnSlider ? parseInt(burnSlider.value, 10) : Infinity;

    const cards = grid.querySelectorAll(".product-card");
    let visibleCount = 0;

    cards.forEach((card) => {
      const cardBurn = parseInt(card.dataset.burn, 10) || 0;
      const matches =
        (selectedScents.length === 0 || selectedScents.includes(card.dataset.scent)) &&
        (selectedMaterials.length === 0 || selectedMaterials.includes(card.dataset.material)) &&
        cardBurn <= maxBurnTime;

      card.style.display = matches ? "" : "none";
      if (matches) visibleCount++;
    });

    // رسالة "لا توجد نتائج" تظهر فقط بعد تحميل المنتجات وعندما لا تطابق أي شمعة
    if (noResults) noResults.hidden = cards.length === 0 || visibleCount > 0;
  }

  // يضبط أقصى قيمة لشريط مدة الاحتراق حسب أطول شمعة موجودة
  function syncBurnSlider() {
    if (!burnSlider) return;
    const burns = Array.from(grid.querySelectorAll(".product-card")).map((c) => parseInt(c.dataset.burn, 10) || 0);
    if (!burns.length) return;
    const step = parseInt(burnSlider.step, 10) || 5;
    const max = Math.max(60, Math.ceil(Math.max(...burns) / step) * step);
    const wasAtMax = parseInt(burnSlider.value, 10) >= parseInt(burnSlider.max, 10);
    burnSlider.max = max;
    if (wasAtMax) burnSlider.value = max;
    if (timeValue) timeValue.textContent = burnSlider.value;
  }

  scentCheckboxes.forEach((cb) => cb.addEventListener("change", filterProducts));
  materialCheckboxes.forEach((cb) => cb.addEventListener("change", filterProducts));
  if (burnSlider) {
    burnSlider.addEventListener("input", () => {
      if (timeValue) timeValue.textContent = burnSlider.value;
      filterProducts();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      scentCheckboxes.forEach((cb) => (cb.checked = false));
      materialCheckboxes.forEach((cb) => (cb.checked = false));
      if (burnSlider) {
        burnSlider.value = burnSlider.max;
        if (timeValue) timeValue.textContent = burnSlider.max;
      }
      filterProducts();
    });
  }

  // بعد وصول المنتجات من السيرفر
  document.addEventListener("catalog:loaded", () => {
    syncBurnSlider();
    filterProducts();
  });
  if (window.catalogReady) window.catalogReady.then(() => { syncBurnSlider(); filterProducts(); });
});
