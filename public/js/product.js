let basePrice = 30000;   // السعر المعروض حالياً (حسب الحجم المختار)
let productPrice = 30000; // سعر المنتج الأساسي (الحجم الوسط)
let productStock = null;  // الكمية المتوفرة (null = غير معروفة، مثلاً روابط قديمة بدون id)
const LOW_STOCK = 3;

// نسبة سعر كل حجم من سعر المنتج (نفس النسب السابقة: 25,000 / 30,000 / 40,000)
const SIZE_FACTORS = { Small: 25000 / 30000, Medium: 1, Large: 40000 / 30000 };

function priceForSize(size) {
  const factor = SIZE_FACTORS[size] || 1;
  return Math.round((productPrice * factor) / 500) * 500;
}

function fillProduct({ title, notes, img, price, stock }) {
  productStock = stock === undefined || stock === null ? null : Number(stock) || 0;
  const titleEl = document.getElementById("prod-title");
  const notesEl = document.getElementById("prod-notes");
  const imgEl = document.getElementById("prod-img");

  if (title && titleEl) titleEl.textContent = title;
  if (notes && notesEl) notesEl.textContent = notes;
  if (img && imgEl) {
    imgEl.src = img;
    imgEl.alt = title || "Candle Preview";
  }
  if (price) {
    const num = parseInt(String(price).replace(/[^0-9]/g, ""), 10);
    if (num) productPrice = num;
  }

  const activeSize = document.querySelector("#size-options .opt-btn.active");
  basePrice = priceForSize(activeSize ? activeSize.dataset.size : "Medium");
  updatePriceDisplay();
  updateStockMessage();
}

// كم قطعة من هذا المنتج موجودة أصلاً في السلة (كل الأحجام والأوعية)
function inCartCount() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) return 0;
  let cart;
  try { cart = JSON.parse(localStorage.getItem("cart")) || []; } catch (e) { cart = []; }
  return cart.filter((i) => i.id === id).reduce((n, i) => n + (Number(i.quantity) || 0), 0);
}

// رسالة المخزون تحت المكونات: نفدت الكمية / بقي عدد قليل
function updateStockMessage() {
  const msg = document.getElementById("stock-msg");
  if (!msg) return;
  msg.classList.remove("is-out", "is-low");
  if (productStock === null) { msg.hidden = true; return; }
  if (productStock === 0) {
    msg.textContent = "Sorry, this candle is currently out of stock.";
    msg.classList.add("is-out");
    msg.hidden = false;
  } else if (productStock <= LOW_STOCK) {
    msg.textContent = productStock === 1 ? "Only 1 left in stock" : `Only ${productStock} left in stock`;
    msg.classList.add("is-low");
    msg.hidden = false;
  } else {
    msg.hidden = true;
  }
  document.querySelector(".product-detail-container")?.classList.toggle("is-out-of-stock", productStock === 0);
}

function showNotFound() {
  const titleEl = document.getElementById("prod-title");
  const notesEl = document.getElementById("prod-notes");
  if (titleEl) titleEl.textContent = "Product not found";
  if (notesEl) notesEl.textContent = "This product may have been removed. Browse the shop to find another scent.";
  const btn = document.getElementById("add-to-cart-btn");
  if (btn) btn.disabled = true;
  document.querySelectorAll(".option-group").forEach((g) => (g.hidden = true));
  const priceEl = document.getElementById("prod-price");
  if (priceEl) priceEl.hidden = true;
}

async function loadProduct() {
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("id");

  // 1) الطريقة الجديدة: product.html?id=p001 → نجلب المنتج من السيرفر
  if (id && window.catalog) {
    try {
      const product = await window.catalog.fetchProduct(id);
      if (!product) return showNotFound();
      window.catalog.registerTranslations(product);
      return fillProduct(product);
    } catch (err) {
      console.error("تعذّر تحميل المنتج:", err);
      return showNotFound();
    }
  }

  // 2) الطريقة القديمة: البيانات داخل الرابط (?title=...&price=...)
  fillProduct({
    title: urlParams.get("title"),
    notes: urlParams.get("notes"),
    img: urlParams.get("img"),
    price: urlParams.get("price"),
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadProduct();
  await resumePendingAdd();
});

// دالة لتحديث السعر وعرضه مع تنسيق الأرقام وزر السلة
function updatePriceDisplay() {
  const priceDisplay = document.getElementById("prod-price");
  const addToCartBtn = document.getElementById("add-to-cart-btn");

  const formattedPrice = `${basePrice.toLocaleString()} SYP`;

  if (priceDisplay) {
    priceDisplay.textContent = formattedPrice;
  }

  if (addToCartBtn) {
    const isArabic = document.documentElement.lang === "ar";
    const soldOut = productStock === 0;
    addToCartBtn.disabled = soldOut;
    if (soldOut) {
      addToCartBtn.textContent = isArabic ? "نفدت الكمية" : "OUT OF STOCK";
    } else {
      addToCartBtn.textContent = isArabic
        ? `أضف إلى السلة - ${basePrice.toLocaleString()} ل.س`
        : `ADD TO CART - ${formattedPrice}`;
    }
  }
}

// دالة لتفعيل شكل الزر (للـ Vessel و Wick) عند الضغط عليه
function selectOption(button) {
  const parent = button.parentElement;
  if (!parent) return;
  parent.querySelectorAll(".opt-btn").forEach((btn) => btn.classList.remove("active"));
  button.classList.add("active");
}

// دالة لتغيير السعر والحجم عند اختيار الـ Size
function selectSize(button) {
  const parent = button.parentElement;
  if (!parent) return;
  parent.querySelectorAll(".opt-btn").forEach((btn) => btn.classList.remove("active"));
  button.classList.add("active");

  basePrice = priceForSize(button.dataset.size);
  updatePriceDisplay();
}

// ---------- السلة ----------
const en = (el) => (window.siteI18n ? window.siteI18n.originalText(el) : el.textContent.trim());
const shown = (el) => el.textContent.trim();
const currentPage = () => window.location.pathname.replace(/^\//, "") + window.location.search;

// الاختيارات الحالية (بالإنجليزي دائماً حتى تُحفظ السلة بنفس الصيغة)
function currentSelection() {
  const vesselEl = document.querySelector("#vessel-options .opt-btn.active");
  const wickEl = document.querySelector("#wick-options .opt-btn.active");
  const sizeEl = document.querySelector("#size-options .opt-btn.active");
  return {
    vessel: vesselEl ? en(vesselEl) : "Clear Glass",
    wick: wickEl ? en(wickEl) : "Cotton Wick",
    size: sizeEl ? sizeEl.dataset.size || en(sizeEl) : "Medium",
  };
}

// يعيد تفعيل نفس الاختيارات (بعد الرجوع من تسجيل الدخول)
function restoreSelection({ vessel, wick, size }) {
  const pick = (groupId, value, attr) => {
    const buttons = document.querySelectorAll(`#${groupId} .opt-btn`);
    const match = Array.from(buttons).find((b) => (attr ? b.dataset[attr] : en(b)) === value);
    if (match) {
      buttons.forEach((b) => b.classList.remove("active"));
      match.classList.add("active");
    }
  };
  pick("vessel-options", vessel);
  pick("wick-options", wick);
  pick("size-options", size, "size");
  basePrice = priceForSize(size);
  updatePriceDisplay();
}

function saveToCart({ vessel, wick, size }) {
  // لا نسمح بإضافة أكثر من الكمية المتوفرة
  if (productStock !== null) {
    const isArabic = document.documentElement.lang === "ar";
    if (productStock === 0) {
      alert(isArabic ? "عذراً، نفدت كمية هذه الشمعة." : "Sorry, this candle is out of stock.");
      return false;
    }
    if (inCartCount() + 1 > productStock) {
      alert(isArabic
        ? `لديك في السلة كل الكمية المتوفرة من هذه الشمعة (${productStock}).`
        : `You already have all available pieces of this candle in your cart (${productStock}).`);
      return false;
    }
  }
  const titleEl = document.getElementById("prod-title");
  const title = titleEl ? en(titleEl) : "Candle";
  const imgEl = document.getElementById("prod-img");
  const imgSrc = imgEl ? imgEl.getAttribute("src") : "";

  let cart;
  try { cart = JSON.parse(localStorage.getItem("cart")) || []; } catch (e) { cart = []; }

  const existing = cart.find(
    (item) => item.name === title && item.vessel === vessel && item.wick === wick && item.size === size
  );
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({
      id: new URLSearchParams(window.location.search).get("id") || undefined,
      name: title,
      price: Number(basePrice) || 30000,
      quantity: 1,
      img: imgSrc,
      vessel,
      wick,
      size,
    });
  }
  localStorage.setItem("cart", JSON.stringify(cart));
  if (window.updateCartBadge) window.updateCartBadge();
  showAddedMessage();
  return true;
}

function showAddedMessage() {
  const titleEl = document.getElementById("prod-title");
  const vesselEl = document.querySelector("#vessel-options .opt-btn.active");
  const wickEl = document.querySelector("#wick-options .opt-btn.active");
  const sizeEl = document.querySelector("#size-options .opt-btn.active");
  const show = (el, fallback) => (el ? shown(el) : fallback);

  if (document.documentElement.lang === "ar") {
    alert(
      `✨ تمت الإضافة إلى السلة!\n\nالشمعة: ${show(titleEl, "")}\nالوعاء: ${show(vesselEl, "")}\nالفتيل: ${show(wickEl, "")}\nالحجم: ${show(sizeEl, "")}\nالسعر: ${basePrice.toLocaleString()} ل.س`
    );
  } else {
    const sel = currentSelection();
    alert(
      `✨ Added to Cart!\n\nCandle: ${titleEl ? en(titleEl) : ""}\nVessel: ${sel.vessel}\nWick: ${sel.wick}\nSize: ${sel.size}\nPrice: ${basePrice.toLocaleString()} SYP`
    );
  }
}

// زر "Add to Cart": يتطلب تسجيل الدخول
async function addToBag() {
  const btn = document.getElementById("add-to-cart-btn");
  if (btn) btn.disabled = true;
  try {
    const selection = currentSelection();
    const session = window.customerSession ? await window.customerSession.verify() : { guest: true };

    if (!session) {
      // نحفظ اختيار الزبون، ونحوّله لتسجيل الدخول، ثم نكمل الإضافة عند رجوعه
      window.customerSession.setPending({ page: currentPage(), ...selection, at: Date.now() });
      window.customerSession.goToSignIn("cart");
      return;
    }
    await refreshStock();
    saveToCart(selection);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// بعد الرجوع من تسجيل الدخول: إكمال الإضافة التي بدأها الزبون
async function resumePendingAdd() {
  if (!window.customerSession) return;
  const pending = window.customerSession.peekPending();
  if (!pending || pending.page !== currentPage()) return;
  // طلب قديم (أكثر من 30 دقيقة) لا نكمله تلقائياً
  if (!pending.at || Date.now() - pending.at > 30 * 60 * 1000) {
    window.customerSession.takePending();
    return;
  }
  const session = await window.customerSession.verify();
  if (!session) return; // ما زال غير مسجّل، نترك الطلب لمحاولته التالية
  window.customerSession.takePending();
  restoreSelection(pending);
  saveToCart(pending);
}

// يجلب آخر كمية من السيرفر (قد تكون تغيّرت منذ فتح الصفحة)
async function refreshStock() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id || !window.catalog) return;
  try {
    const product = await window.catalog.fetchProduct(id);
    if (product) {
      productStock = Number(product.stock) || 0;
      updatePriceDisplay();
      updateStockMessage();
    }
  } catch (e) {}
}
