// ملف: js/cart-badge.js — رابط "السلة" بالهيدر مع عدد القطع
(function () {
  function count() {
    try {
      return (JSON.parse(localStorage.getItem("cart")) || []).reduce((n, i) => n + (Number(i.quantity) || 0), 0);
    } catch (e) {
      return 0;
    }
  }
  window.updateCartBadge = function () {
    const n = count();
    document.querySelectorAll(".cart-count").forEach((b) => {
      b.textContent = n;
      b.hidden = n === 0;
    });
  };
  window.addEventListener("storage", (e) => { if (e.key === "cart") window.updateCartBadge(); });
  window.updateCartBadge();
})();
