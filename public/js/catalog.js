// ملف: js/catalog.js
// يجلب المنتجات من السيرفر (/api/products) ويعرضها في المتجر والصفحة الرئيسية.
// الأسماء العربية تأتي من لوحة التحكم وتُسجَّل في AR_TEXT حتى يترجمها زر اللغة تلقائياً.
(function () {
  const API = "/api/products";

  const SCENT_AR = { Floral: "زهرية", Woody: "خشبية", Citrus: "حمضيات", Oriental: "شرقية", Fresh: "منعشة" };
  const MATERIAL_AR = { "Clear Glass": "زجاج شفاف", Resin: "ريزن", "Metal Tin": "علبة معدنية", "Travel Edition": "إصدار السفر" };

  const dict = typeof AR_TEXT !== "undefined" ? AR_TEXT : null;
  const addArabic = (en, ar) => {
    if (dict && en && ar && !dict[en]) dict[en] = ar;
  };

  function registerTranslations(p) {
    addArabic(p.title, p.titleAr);
    addArabic(p.notes, p.notesAr);
    addArabic(badgeText(p), `${SCENT_AR[p.scent] || p.scent} · ${MATERIAL_AR[p.material] || p.material}`);
  }

  const badgeText = (p) => `${p.scent} · ${p.material}`;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderCard(p) {
    const card = el("div", "product-card");
    card.dataset.id = p.id;
    card.dataset.scent = p.scent;
    card.dataset.material = p.material;
    card.dataset.burn = p.burn;
    card.dataset.price = p.price;
    const soldOut = (Number(p.stock) || 0) === 0;
    card.dataset.stock = Number(p.stock) || 0;
    if (soldOut) card.classList.add("is-out-of-stock");

    const imageBox = el("div", "product-image-container");
    imageBox.append(el("span", "scent-badge", badgeText(p)));
    const img = document.createElement("img");
    img.src = p.img || "";
    img.alt = p.title;
    img.loading = "lazy";
    imageBox.append(img);
    if (soldOut) imageBox.append(el("span", "stock-badge", "Out of stock"));

    const info = el("div", "product-info");
    info.append(el("h3", "product-title", p.title), el("p", "product-notes", p.notes));

    const footer = el("div", "product-footer");
    const link = el("a", "cta-btn", "Quick View");
    link.href = "product.html?id=" + encodeURIComponent(p.id);
    footer.append(el("span", "product-price", `${p.price} SYP`), link);

    card.append(imageBox, info, footer);
    return card;
  }

  function showState(container, message, isError) {
    container.querySelectorAll(".catalog-state").forEach((n) => n.remove());
    if (!message) return;
    const box = el("div", "catalog-state" + (isError ? " is-error" : ""));
    box.append(el("p", "", message));
    container.append(box);
  }

  async function fetchProducts(query) {
    const res = await fetch(API + (query || ""), { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  async function load(container, query) {
    showState(container, "Loading products...");
    try {
      const products = await fetchProducts(query);
      products.forEach(registerTranslations);
      showState(container, null);
      const fragment = document.createDocumentFragment();
      products.forEach((p) => fragment.append(renderCard(p)));
      container.append(fragment);
      if (!products.length) showState(container, "No products available right now.");
      return products;
    } catch (err) {
      console.error("تعذّر تحميل المنتجات:", err);
      showState(container, "We couldn’t load the products. Please refresh the page or try again later.", true);
      return [];
    }
  }

  // صفحة المتجر: كل المنتجات (الأحدث أولاً حسب ترتيب الملف)
  const shopGrid = document.querySelector(".products-grid");
  // الصفحة الرئيسية: المنتجات المميزة فقط
  const featuredGrid = document.getElementById("featured-grid");

  window.catalogReady = (async () => {
    if (shopGrid) {
      await load(shopGrid, "");
      document.dispatchEvent(new CustomEvent("catalog:loaded"));
    }
    if (featuredGrid) {
      await load(featuredGrid, "?featured=true");
    }
  })();

  // تستخدمها صفحة المنتج
  window.catalog = {
    fetchProduct: (id) => fetch(API + "/" + encodeURIComponent(id)).then((r) => (r.ok ? r.json() : null)),
    fetchAll: () => fetchProducts(""),
    registerTranslations,
  };
})();
