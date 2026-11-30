// ملف: js/cart.js — صفحة السلة
// السلة محفوظة في localStorage، ونطابقها مع السيرفر لنعرف الكمية المتوفرة والسعر الحالي.
(function () {
  const SIZE_FACTORS = { Small: 25000 / 30000, Medium: 1, Large: 40000 / 30000 };
  const priceForSize = (price, size) => Math.round((price * (SIZE_FACTORS[size] || 1)) / 500) * 500;

  const container = document.getElementById("cart-container");
  const emptyBox = document.getElementById("cart-empty");
  const summary = document.getElementById("cart-summary");
  const subtotalEl = document.getElementById("subtotal");
  const checkoutBtn = document.getElementById("checkout-btn");
  const notice = document.getElementById("cart-notice");

  let productsById = new Map();
  let serverOk = true;

  function readCart() {
    try { return JSON.parse(localStorage.getItem("cart")) || []; } catch (e) { return []; }
  }
  function writeCart(cart) {
    localStorage.setItem("cart", JSON.stringify(cart));
    if (window.updateCartBadge) window.updateCartBadge();
  }

  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const totalFor = (cart, id) => cart.filter((i) => i.id === id).reduce((n, i) => n + i.quantity, 0);

  function showNotice(message) {
    if (!message) { notice.hidden = true; return; }
    notice.textContent = message;
    notice.hidden = false;
  }

  // يطابق السلة مع المخزون: يحدّث الأسعار، ويقلّل الكميات الزائدة عن المتوفر
  function reconcile(cart) {
    let adjusted = false;
    for (const item of cart) {
      const product = item.id ? productsById.get(item.id) : null;
      if (!product) continue;
      item.price = priceForSize(Number(product.price) || 0, item.size);
      item.img = product.img || item.img;
    }
    for (const id of new Set(cart.map((i) => i.id).filter(Boolean))) {
      const product = productsById.get(id);
      if (!product || (Number(product.stock) || 0) === 0) continue; // النافد يبقى ظاهراً مع رسالة
      let over = totalFor(cart, id) - (Number(product.stock) || 0);
      if (over <= 0) continue;
      // نقلّل من آخر العناصر أولاً
      for (const item of [...cart].reverse()) {
        if (item.id !== id || over <= 0) continue;
        const cut = Math.min(over, item.quantity);
        item.quantity -= cut;
        over -= cut;
        adjusted = true;
      }
    }
    return { cart: cart.filter((i) => i.quantity > 0), adjusted };
  }

  function itemStatus(item) {
    if (!serverOk) return { ok: true };
    const product = item.id ? productsById.get(item.id) : null;
    if (!product) return { ok: false, message: "This candle is no longer available." };
    if ((Number(product.stock) || 0) === 0) return { ok: false, message: "Out of stock" };
    return { ok: true, product };
  }

  function render() {
    const cart = readCart();
    container.innerHTML = "";

    if (!cart.length) {
      emptyBox.hidden = false;
      summary.hidden = true;
      return;
    }
    emptyBox.hidden = true;
    summary.hidden = false;

    let subtotal = 0;
    let blocked = false;

    cart.forEach((item, index) => {
      const status = itemStatus(item);
      if (!status.ok) blocked = true;

      const card = el("div", "cart-card" + (status.ok ? "" : " is-unavailable"));
      const img = document.createElement("img");
      img.src = item.img || "";
      img.alt = item.name;
      img.onerror = () => img.classList.add("img-missing");

      const name = el("h3", "product-name", item.name);
      const details = el("p", "cart-details");
      [item.vessel, item.wick, item.size].filter(Boolean).forEach((part, i) => {
        if (i) details.append(" · ");
        details.append(el("span", "", part));
      });
      const price = el("p", "product-price", `${(item.price * item.quantity).toLocaleString("en-US")} SYP`);

      card.append(img, name, details, price);

      if (status.ok) {
        subtotal += item.price * item.quantity;
        const stock = status.product ? Number(status.product.stock) || 0 : Infinity;
        const controls = el("div", "quantity-controls");
        const minus = el("button", "qty-btn", "−");
        minus.type = "button";
        minus.setAttribute("aria-label", "Decrease quantity");
        minus.onclick = () => changeQty(index, -1);
        const qty = el("span", "qty", String(item.quantity));
        const plus = el("button", "qty-btn", "+");
        plus.type = "button";
        plus.setAttribute("aria-label", "Increase quantity");
        plus.disabled = totalFor(cart, item.id) >= stock;
        plus.onclick = () => changeQty(index, +1);
        controls.append(minus, qty, plus);
        card.append(controls);

        if (stock !== Infinity && stock <= 3) {
          card.append(el("p", "cart-stock-note", stock === 1 ? "Only 1 left in stock" : `Only ${stock} left in stock`));
        }
      } else {
        card.append(el("p", "cart-stock-note is-out", status.message));
      }

      const remove = el("button", "remove-btn", "Remove");
      remove.type = "button";
      remove.onclick = () => removeItem(index);
      card.append(remove);
      container.append(card);
    });

    subtotalEl.textContent = `${subtotal.toLocaleString("en-US")} SYP`;
    checkoutBtn.disabled = blocked || subtotal === 0;
    if (blocked) showNotice("Please remove the unavailable items to continue to checkout.");
  }

  function changeQty(index, delta) {
    const cart = readCart();
    const item = cart[index];
    if (!item) return;
    const product = item.id ? productsById.get(item.id) : null;
    if (delta > 0 && product && totalFor(cart, item.id) >= (Number(product.stock) || 0)) return;
    item.quantity += delta;
    if (item.quantity <= 0) cart.splice(index, 1);
    writeCart(cart);
    showNotice("");
    render();
  }

  function removeItem(index) {
    const cart = readCart();
    cart.splice(index, 1);
    writeCart(cart);
    showNotice("");
    render();
  }

  checkoutBtn.addEventListener("click", () => {
    window.location.href = "checkout.html";
  });

  (async function init() {
    try {
      const products = await window.catalog.fetchAll();
      products.forEach((p) => window.catalog.registerTranslations(p));
      productsById = new Map(products.map((p) => [p.id, p]));
      const { cart, adjusted } = reconcile(readCart());
      writeCart(cart);
      if (adjusted) showNotice("Some quantities were updated to match the available stock.");
    } catch (e) {
      serverOk = false;
      showNotice("We couldn’t check the latest stock. Please refresh the page.");
    }
    render();
  })();
})();
