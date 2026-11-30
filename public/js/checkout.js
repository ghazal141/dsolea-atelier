// ملف: js/checkout.js — إتمام الطلب
// يتطلب تسجيل الدخول، يعرض ملخص السلة، ويرسل الطلب للسيرفر الذي يخصم الكميات من المخزون.
(function () {
  const form = document.getElementById("checkout-form");
  const errorBox = document.getElementById("checkout-error");
  const itemsList = document.getElementById("summary-items");
  const totalEl = document.getElementById("summary-total");
  const placeBtn = document.getElementById("place-order");

  const readCart = () => {
    try { return JSON.parse(localStorage.getItem("cart")) || []; } catch (e) { return []; }
  };

  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  function showError(message, withCartLink) {
    errorBox.innerHTML = "";
    errorBox.append(el("p", "", message));
    if (withCartLink) {
      const a = el("a", "", "Review your cart");
      a.href = "cart.html";
      errorBox.append(a);
    }
    errorBox.hidden = false;
    errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderSummary(cart) {
    itemsList.innerHTML = "";
    let total = 0;
    for (const item of cart) {
      total += item.price * item.quantity;
      const li = el("li");
      li.append(el("span", "summary-name", item.name), " ");
      li.append(el("span", "summary-qty", "×" + item.quantity));
      const details = el("small", "summary-details");
      [item.vessel, item.wick, item.size].filter(Boolean).forEach((part, i) => {
        if (i) details.append(" · ");
        details.append(el("span", "", part));
      });
      li.append(details, el("span", "summary-price", `${(item.price * item.quantity).toLocaleString("en-US")} SYP`));
      itemsList.append(li);
    }
    totalEl.textContent = `${total.toLocaleString("en-US")} SYP`;
  }

  async function init() {
    // لازم يكون الزبون مسجّلاً
    const session = await window.customerSession.verify();
    if (!session) {
      window.customerSession.goToSignIn("checkout");
      return;
    }

    const cart = readCart();
    if (!cart.length) {
      form.hidden = true;
      document.getElementById("order-summary").hidden = true;
      showError("Your cart is empty.", false);
      const a = el("a", "", "Browse the shop");
      a.href = "shop.html";
      errorBox.append(a);
      return;
    }

    // أسماء عربية للمنتجات (لترجمة الملخص)
    try {
      const products = await window.catalog.fetchAll();
      products.forEach((p) => window.catalog.registerTranslations(p));
    } catch (e) {}

    renderSummary(cart);

    // تعبئة الاسم والإيميل من الحساب
    const nameInput = document.getElementById("co-name");
    const emailInput = document.getElementById("co-email");
    if (!nameInput.value) nameInput.value = session.user.name || "";
    if (!emailInput.value) emailInput.value = session.user.email || "";
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.hidden = true;

    const name = document.getElementById("co-name").value.trim();
    const address = document.getElementById("co-address").value.trim();
    const email = document.getElementById("co-email").value.trim();
    const payment = document.getElementById("co-payment").value;

    if (!name || !address || !email || !payment) {
      showError("Please fill in all the fields.", false);
      return;
    }

    const session = window.customerSession.get();
    if (!session) {
      window.customerSession.goToSignIn("checkout");
      return;
    }

    const cart = readCart();
    const items = cart.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, vessel: i.vessel, wick: i.wick, size: i.size }));

    placeBtn.disabled = true;
    let res, data;
    try {
      res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
        body: JSON.stringify({ name, address, email, payment, items }),
      });
      data = await res.json().catch(() => ({}));
    } catch (err) {
      placeBtn.disabled = false;
      showError("Couldn't reach the server. Please check your connection and try again.", false);
      return;
    }
    placeBtn.disabled = false;

    if (res.ok) {
      localStorage.removeItem("cart");
      window.location.href = "order-confirmation.html?order=" + encodeURIComponent(data.number);
      return;
    }
    if (res.status === 401) {
      window.customerSession.clear();
      window.customerSession.goToSignIn("checkout");
      return;
    }
    if (data.code === "STOCK") {
      showError("Some items in your cart are no longer available in the requested quantity. Please review your cart.", true);
      return;
    }
    const messages = {
      INVALID_NAME: "Please enter your full name.",
      INVALID_ADDRESS: "Please enter your shipping address.",
      INVALID_EMAIL: "Please enter a valid email address.",
      INVALID_PAYMENT: "Please select a payment method.",
      EMPTY_CART: "Your cart is empty.",
    };
    showError(messages[data.code] || "Something went wrong. Please try again.", false);
  });

  init();
})();
