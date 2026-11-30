// لوحة التحكم: المنتجات والمخزون + الطلبات
(function () {
  const TOKEN_KEY = "dsolea_admin_token";
  const LOW_STOCK = 3; // "كمية قليلة" إذا كانت 3 أو أقل

  const SCENT_AR = { Floral: "زهرية", Woody: "خشبية", Citrus: "حمضيات", Oriental: "شرقية", Fresh: "منعشة" };
  const MATERIAL_AR = { "Clear Glass": "زجاج شفاف", Resin: "ريزن", "Metal Tin": "علبة معدنية", "Travel Edition": "إصدار السفر" };
  const WICK_AR = { "Cotton Wick": "فتيل قطني", "Wood Wick": "فتيل خشبي" };
  const SIZE_AR = { Small: "صغير", Medium: "وسط", Large: "كبير" };
  const PAYMENT_AR = { Shamcash: "شام كاش", "Cash on Delivery": "الدفع عند الاستلام" };
  const STATUS_AR = { new: "جديد", processing: "قيد التجهيز", shipped: "تم الشحن", delivered: "تم التسليم", cancelled: "ملغى" };

  const $ = (id) => document.getElementById(id);
  let products = [];
  let orders = [];
  let editingId = null;
  let meta = { scents: Object.keys(SCENT_AR), materials: Object.keys(MATERIAL_AR) };

  // ---------- أدوات ----------
  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; }
  }
  function setToken(t) {
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = "Bearer " + token;
    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    let res;
    try {
      res = await fetch(path, { ...options, headers });
    } catch (e) {
      throw new Error("تعذّر الاتصال بالسيرفر. تأكدي أن السيرفر يعمل (npm start).");
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "/api/admin/login") {
      setToken("");
      showLogin();
      throw new Error(data.error || "انتهت الجلسة، سجّلي الدخول من جديد");
    }
    if (!res.ok) throw new Error(data.error || "حدث خطأ (" + res.status + ")");
    return data;
  }

  let toastTimer;
  function toast(message, type = "ok") {
    const el = $("toast");
    el.textContent = message;
    el.className = "toast" + (type === "error" ? " error" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 3200);
  }

  const formatPrice = (n) => Number(n).toLocaleString("en-US") + " ل.س";
  const formatDate = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-SY-u-nu-latn", { year: "numeric", month: "short", day: "numeric" }) +
      " – " + d.toLocaleTimeString("ar-SY-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
  };
  const stockOf = (p) => Number(p.stock) || 0;

  function imageSrc(p) {
    if (!p) return "";
    return /^(https?:)?\//.test(p) ? p : "/" + p;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("data-") || k.startsWith("aria-")) node.setAttribute(k, v);
      else node[k] = v;
    }
    [].concat(children).forEach((c) => c && node.append(c));
    return node;
  }

  // ---------- عرض عام ----------
  function showLogin() {
    $("app-view").hidden = true;
    $("login-view").hidden = false;
    $("login-password").value = "";
    setTimeout(() => $("login-password").focus(), 50);
  }

  async function showApp() {
    $("login-view").hidden = true;
    $("app-view").hidden = false;
    await Promise.all([loadProducts(), loadOrders()]);
  }

  function switchTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    $("products-view").hidden = name !== "products";
    $("orders-view").hidden = name !== "orders";
    if (name === "orders") loadOrders();
  }

  function updateStats() {
    $("stat-products").textContent = products.length;
    $("stat-low").textContent = products.filter((p) => stockOf(p) > 0 && stockOf(p) <= LOW_STOCK).length;
    $("stat-out").textContent = products.filter((p) => stockOf(p) === 0).length;
    const newOrders = orders.filter((o) => o.status === "new").length;
    $("stat-new-orders").textContent = newOrders;
    const badge = $("orders-badge");
    badge.textContent = newOrders;
    badge.hidden = newOrders === 0;
  }

  // ---------- المنتجات ----------
  async function loadProducts() {
    $("products-body").innerHTML = '<tr><td colspan="9" class="state">جارٍ التحميل...</td></tr>';
    try {
      products = await api("/api/products");
      renderTable();
    } catch (e) {
      $("products-body").innerHTML = "";
      $("products-body").append(el("tr", {}, el("td", { colSpan: 9, class: "state", text: e.message })));
    }
    updateStats();
  }

  function filtered() {
    const q = $("search").value.trim().toLowerCase();
    const scent = $("filter-scent").value;
    const material = $("filter-material").value;
    const stock = $("filter-stock").value;
    return products
      .filter((p) => !scent || p.scent === scent)
      .filter((p) => !material || p.material === material)
      .filter((p) => {
        const s = stockOf(p);
        if (stock === "out") return s === 0;
        if (stock === "low") return s > 0 && s <= LOW_STOCK;
        if (stock === "in") return s > 0;
        return true;
      })
      .filter((p) => !q || [p.title, p.titleAr, p.notes, p.notesAr].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  function stockCell(p) {
    const s = stockOf(p);
    const wrap = el("div", { class: "stock-ctrl" }, [
      el("button", { type: "button", "data-stock-dec": p.id, "aria-label": "إنقاص الكمية", text: "−", disabled: s === 0 }),
      el("input", { type: "number", min: 0, step: 1, value: s, "data-stock-set": p.id, "aria-label": "الكمية بالمخزون", dir: "ltr" }),
      el("button", { type: "button", "data-stock-inc": p.id, "aria-label": "زيادة الكمية", text: "+" }),
    ]);
    const note = s === 0
      ? el("span", { class: "stock-note out", text: "نفدت الكمية" })
      : s <= LOW_STOCK ? el("span", { class: "stock-note low", text: "كمية قليلة" }) : null;
    return el("td", { class: "col-stock", "data-label": "المخزون" }, [wrap, note]);
  }

  function renderTable() {
    const list = filtered();
    const body = $("products-body");
    body.innerHTML = "";
    $("count-text").textContent = list.length === products.length
      ? `${products.length} منتج`
      : `${list.length} من أصل ${products.length} منتج`;

    if (!list.length) {
      body.append(el("tr", {}, el("td", { colSpan: 9, class: "state",
        text: products.length ? "لا توجد منتجات تطابق البحث" : "لا توجد منتجات بعد. اضغطي \"+ إضافة منتج\"." })));
      return;
    }

    for (const p of list) {
      const img = el("img", { class: "thumb", alt: "", loading: "lazy", src: imageSrc(p.img) });
      img.onerror = () => { img.removeAttribute("src"); };
      const row = el("tr", { class: stockOf(p) === 0 ? "is-out" : "", "data-row": p.id }, [
        el("td", { class: "col-img" }, img),
        el("td", {}, [
          el("div", { class: "p-name", dir: "ltr", style: "text-align:right", text: p.title }),
          p.titleAr ? el("div", { class: "p-name-ar", text: p.titleAr }) : null,
          el("div", { class: "p-notes", text: p.notesAr || p.notes }),
        ]),
        el("td", { "data-label": "العائلة" }, el("span", { class: "pill", text: SCENT_AR[p.scent] || p.scent })),
        el("td", { "data-label": "الوعاء" }, el("span", { class: "pill", text: MATERIAL_AR[p.material] || p.material })),
        el("td", { "data-label": "الاحتراق", text: p.burn + " ساعة" }),
        el("td", { "data-label": "السعر" }, el("span", { class: "price", text: formatPrice(p.price) })),
        stockCell(p),
        el("td", { "data-label": "مميز" }, p.featured ? el("span", { class: "star", title: "يظهر بالصفحة الرئيسية", text: "★" }) : el("span", { class: "muted", text: "—" })),
        el("td", { class: "col-actions" }, el("div", { class: "actions" }, [
          el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-edit": p.id, text: "تعديل" }),
          el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-delete": p.id, text: "حذف", style: "color:#c0392b" }),
        ])),
      ]);
      body.append(row);
    }
  }

  // تحديث صف واحد فقط (حتى لا يقفز الجدول أثناء الضغط على + و −)
  function refreshRow(id) {
    const p = products.find((x) => x.id === id);
    const row = document.querySelector(`[data-row="${id}"]`);
    if (!p || !row) return renderTable();
    row.classList.toggle("is-out", stockOf(p) === 0);
    row.querySelector(".col-stock").replaceWith(stockCell(p));
    updateStats();
  }

  async function changeStock(id, body) {
    const row = document.querySelector(`[data-row="${id}"]`);
    row && row.querySelectorAll(".stock-ctrl button, .stock-ctrl input").forEach((b) => (b.disabled = true));
    try {
      const updated = await api(`/api/products/${id}/stock`, { method: "PATCH", body });
      products = products.map((p) => (p.id === id ? updated : p));
      if (stockOf(updated) === 0) toast(`"${updated.titleAr || updated.title}" نفدت كميته — سيظهر بالموقع "نفدت الكمية"`);
    } catch (err) {
      toast(err.message, "error");
    }
    refreshRow(id);
  }

  // ---------- نموذج الإضافة/التعديل ----------
  function fillSelect(select, values, labels, placeholder) {
    select.innerHTML = "";
    if (placeholder) select.append(el("option", { value: "", text: placeholder }));
    values.forEach((v) => select.append(el("option", { value: v, text: labels[v] || v })));
  }

  function setPreview(path) {
    const box = $("img-preview");
    box.innerHTML = "";
    if (!path) { box.append(el("span", { text: "لا توجد صورة" })); return; }
    const img = el("img", { alt: "", src: imageSrc(path) });
    img.onerror = () => { box.innerHTML = ""; box.append(el("span", { text: "الصورة غير موجودة بهذا المسار" })); };
    box.append(img);
  }

  function openForm(product) {
    editingId = product ? product.id : null;
    $("modal-title").textContent = product ? "تعديل المنتج" : "إضافة منتج";
    $("save-btn").textContent = product ? "حفظ التعديلات" : "إضافة المنتج";
    const p = product || { title: "", titleAr: "", notes: "", notesAr: "", price: "", burn: 30, stock: 10, scent: meta.scents[0], material: meta.materials[0], img: "", featured: false };
    $("f-title").value = p.title;
    $("f-titleAr").value = p.titleAr || "";
    $("f-notes").value = p.notes;
    $("f-notesAr").value = p.notesAr || "";
    $("f-price").value = p.price;
    $("f-burn").value = p.burn;
    $("f-stock").value = stockOf(p);
    $("f-scent").value = p.scent;
    $("f-material").value = p.material;
    $("f-img").value = p.img || "";
    $("f-featured").checked = !!p.featured;
    $("f-file").value = "";
    $("form-error").textContent = "";
    setPreview(p.img);
    $("product-modal").hidden = false;
    setTimeout(() => $("f-title").focus(), 50);
  }

  function closeForm() {
    $("product-modal").hidden = true;
    editingId = null;
  }

  async function saveForm(e) {
    e.preventDefault();
    const errorBox = $("form-error");
    errorBox.textContent = "";

    const data = {
      title: $("f-title").value.trim(),
      titleAr: $("f-titleAr").value.trim(),
      notes: $("f-notes").value.trim(),
      notesAr: $("f-notesAr").value.trim(),
      price: $("f-price").value,
      burn: $("f-burn").value,
      stock: $("f-stock").value,
      scent: $("f-scent").value,
      material: $("f-material").value,
      img: $("f-img").value.trim(),
      featured: $("f-featured").checked,
    };

    const missing = [];
    if (!data.title) missing.push("الاسم بالإنجليزي");
    if (!data.notes) missing.push("المكوّنات بالإنجليزي");
    if (data.price === "" || Number(data.price) < 0) missing.push("السعر");
    if (data.burn === "" || Number(data.burn) < 1) missing.push("مدة الاحتراق");
    if (data.stock === "" || Number(data.stock) < 0 || !Number.isInteger(Number(data.stock))) missing.push("الكمية بالمخزون (رقم صحيح 0 أو أكثر)");
    if (missing.length) {
      errorBox.textContent = "يرجى تعبئة: " + missing.join("، ");
      return;
    }

    const btn = $("save-btn");
    btn.disabled = true;
    try {
      if (editingId) {
        const updated = await api("/api/products/" + editingId, { method: "PUT", body: data });
        products = products.map((p) => (p.id === editingId ? updated : p));
        toast("تم حفظ التعديلات ✓");
      } else {
        const created = await api("/api/products", { method: "POST", body: data });
        products.push(created);
        toast("تمت إضافة المنتج ✓");
      }
      closeForm();
      renderTable();
      updateStats();
    } catch (err) {
      errorBox.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  }

  async function uploadImage() {
    const file = $("f-file").files[0];
    if (!file) return;
    const errorBox = $("form-error");
    errorBox.textContent = "";
    if (file.size > 5 * 1024 * 1024) {
      errorBox.textContent = "حجم الصورة أكبر من 5 ميغابايت";
      $("f-file").value = "";
      return;
    }
    const fd = new FormData();
    fd.append("image", file);
    $("img-preview").innerHTML = "<span>جارٍ الرفع...</span>";
    try {
      const { path } = await api("/api/upload", { method: "POST", body: fd });
      $("f-img").value = path;
      setPreview(path);
      toast("تم رفع الصورة ✓");
    } catch (err) {
      errorBox.textContent = err.message;
      setPreview($("f-img").value);
    } finally {
      $("f-file").value = "";
    }
  }

  // ---------- نافذة التأكيد ----------
  function confirmBox({ title, text, ok = "تأكيد", danger = true }) {
    return new Promise((resolve) => {
      $("confirm-title").textContent = title;
      $("confirm-text").textContent = text;
      const okBtn = $("confirm-ok");
      okBtn.textContent = ok;
      okBtn.className = "btn " + (danger ? "btn-danger" : "btn-primary");
      const modal = $("confirm-modal");
      modal.hidden = false;
      const done = (answer) => {
        modal.hidden = true;
        okBtn.onclick = null;
        modal.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = null));
        resolve(answer);
      };
      okBtn.onclick = () => done(true);
      modal.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = () => done(false)));
      okBtn.focus();
    });
  }

  async function deleteProduct(id) {
    const product = products.find((p) => p.id === id);
    if (!product) return;
    const yes = await confirmBox({ title: "حذف المنتج؟", text: `سيتم حذف "${product.titleAr || product.title}" نهائياً من المتجر.`, ok: "حذف" });
    if (!yes) return;
    try {
      await api("/api/products/" + id, { method: "DELETE" });
      products = products.filter((p) => p.id !== id);
      renderTable();
      updateStats();
      toast("تم حذف المنتج");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  // ---------- الطلبات ----------
  async function loadOrders() {
    try {
      orders = await api("/api/orders");
      renderOrders();
    } catch (e) {
      $("orders-body").innerHTML = "";
      $("orders-body").append(el("tr", {}, el("td", { colSpan: 7, class: "state", text: e.message })));
    }
    updateStats();
  }

  const itemsSummary = (o) => o.items.map((i) => `${i.titleAr || i.title} ×${i.quantity}`).join("، ");
  const itemsCount = (o) => o.items.reduce((n, i) => n + i.quantity, 0);

  function statusSelect(o) {
    const select = el("select", { class: "status-select status-" + o.status, "data-order-status": o.id, disabled: o.status === "cancelled", "aria-label": "حالة الطلب" });
    Object.entries(STATUS_AR).forEach(([value, label]) => select.append(el("option", { value, text: label, selected: value === o.status })));
    return select;
  }

  function renderOrders() {
    const q = $("orders-search").value.trim().toLowerCase();
    const status = $("orders-status").value;
    const list = orders
      .filter((o) => !status || o.status === status)
      .filter((o) => !q || [o.number, o.customer.name, o.customer.email, o.customer.address].join(" ").toLowerCase().includes(q));

    const active = orders.filter((o) => o.status !== "cancelled");
    $("orders-count-text").textContent = orders.length
      ? `${orders.length} طلب · مجموع المبيعات (بدون الملغاة): ${formatPrice(active.reduce((s, o) => s + o.total, 0))}`
      : "لا توجد طلبات بعد";

    const body = $("orders-body");
    body.innerHTML = "";
    if (!list.length) {
      body.append(el("tr", {}, el("td", { colSpan: 7, class: "state",
        text: orders.length ? "لا توجد طلبات تطابق البحث" : "لا توجد طلبات بعد. ستظهر هنا عندما يُتم زبون عملية الشراء." })));
      return;
    }
    for (const o of list) {
      body.append(el("tr", {}, [
        el("td", { "data-label": "رقم الطلب" }, el("span", { class: "order-no", text: o.number })),
        el("td", { "data-label": "التاريخ", text: formatDate(o.createdAt) }),
        el("td", { "data-label": "الزبون" }, [el("div", { class: "p-name", text: o.customer.name }), el("div", { class: "p-notes", dir: "ltr", style: "text-align:right", text: o.customer.email })]),
        el("td", { "data-label": "المنتجات" }, el("div", { class: "order-items", text: `${itemsCount(o)} قطعة: ${itemsSummary(o)}` })),
        el("td", { "data-label": "المجموع" }, el("span", { class: "price", text: formatPrice(o.total) })),
        el("td", { "data-label": "الحالة" }, statusSelect(o)),
        el("td", { class: "col-actions" }, el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-order-view": o.id, text: "عرض التفاصيل" })),
      ]));
    }
  }

  async function changeOrderStatus(id, status, select) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    if (status === "cancelled") {
      const yes = await confirmBox({
        title: `إلغاء الطلب ${order.number}؟`,
        text: `ستُعاد ${itemsCount(order)} قطعة إلى المخزون. لا يمكن التراجع عن الإلغاء.`,
        ok: "إلغاء الطلب",
      });
      if (!yes) { select.value = order.status; return; }
    }
    select.disabled = true;
    try {
      const updated = await api("/api/orders/" + id, { method: "PUT", body: { status } });
      orders = orders.map((o) => (o.id === id ? updated : o));
      toast(`الطلب ${updated.number}: ${STATUS_AR[status]}` + (status === "cancelled" ? " — أُعيدت الكميات للمخزون" : ""));
      if (status === "cancelled") await loadProducts();
    } catch (err) {
      toast(err.message, "error");
    }
    renderOrders();
    updateStats();
  }

  function openOrder(id) {
    const o = orders.find((x) => x.id === id);
    if (!o) return;
    $("order-modal-title").textContent = "الطلب " + o.number;
    const body = $("order-modal-body");
    body.innerHTML = "";

    const kv = (pairs) => el("dl", { class: "kv" }, pairs.flatMap(([k, v, ltr]) => [el("dt", { text: k }), el("dd", { text: v, dir: ltr ? "ltr" : undefined, style: ltr ? "text-align:right" : undefined })]));

    const lines = el("table", { class: "lines" }, [
      el("thead", {}, el("tr", {}, ["المنتج", "التفاصيل", "الكمية", "السعر"].map((h) => el("th", { text: h })))),
      el("tbody", {}, o.items.map((i) => el("tr", {}, [
        el("td", { text: i.titleAr || i.title }),
        el("td", { text: `${MATERIAL_AR[i.vessel] || i.vessel} · ${WICK_AR[i.wick] || i.wick} · ${SIZE_AR[i.size] || i.size}` }),
        el("td", { text: "×" + i.quantity }),
        el("td", {}, el("span", { class: "price", text: formatPrice(i.lineTotal) })),
      ]))),
      el("tfoot", {}, el("tr", {}, [el("td", { colSpan: 3, text: "المجموع" }), el("td", {}, el("span", { class: "price", text: formatPrice(o.total) }))])),
    ]);

    body.append(el("div", { class: "order-details" }, [
      el("h3", { text: "الحالة" }),
      el("span", { class: "pill status-" + o.status, text: STATUS_AR[o.status] }),
      el("h3", { text: "معلومات الزبون" }),
      kv([
        ["الاسم", o.customer.name],
        ["البريد", o.customer.email, true],
        ["عنوان الشحن", o.customer.address],
        ["طريقة الدفع", PAYMENT_AR[o.payment] || o.payment],
        ["تاريخ الطلب", formatDate(o.createdAt)],
      ]),
      el("h3", { text: "المنتجات" }),
      lines,
      el("h3", { text: "سجل الحالة" }),
      el("ul", { class: "timeline" }, (o.history || []).map((h) => el("li", {}, [el("b", { text: STATUS_AR[h.status] || h.status }), " — " + formatDate(h.at)]))),
    ]));
    $("order-modal").hidden = false;
  }

  // ---------- الأحداث ----------
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-error").textContent = "";
    try {
      const { token } = await api("/api/admin/login", { method: "POST", body: { password: $("login-password").value } });
      setToken(token);
      await showApp();
    } catch (err) {
      $("login-error").textContent = err.message;
    }
  });

  $("logout-btn").addEventListener("click", async () => {
    try { await api("/api/admin/logout", { method: "POST" }); } catch (e) {}
    setToken("");
    showLogin();
  });

  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  document.querySelectorAll(".stat").forEach((s) => s.addEventListener("click", () => {
    if (s.dataset.goto === "products") {
      $("filter-stock").value = s.dataset.stockFilter || "";
      renderTable();
    }
    switchTab(s.dataset.goto);
  }));

  $("add-btn").addEventListener("click", () => openForm(null));
  $("product-form").addEventListener("submit", saveForm);
  $("product-modal").querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeForm));
  $("f-file").addEventListener("change", uploadImage);
  $("f-img").addEventListener("change", () => setPreview($("f-img").value.trim()));
  ["search", "filter-scent", "filter-material", "filter-stock"].forEach((id) => $(id).addEventListener("input", renderTable));

  $("products-body").addEventListener("click", (e) => {
    const t = e.target.closest("[data-edit], [data-delete], [data-stock-inc], [data-stock-dec]");
    if (!t) return;
    if (t.dataset.edit) openForm(products.find((p) => p.id === t.dataset.edit));
    else if (t.dataset.delete) deleteProduct(t.dataset.delete);
    else if (t.dataset.stockInc) changeStock(t.dataset.stockInc, { delta: 1 });
    else if (t.dataset.stockDec) changeStock(t.dataset.stockDec, { delta: -1 });
  });
  $("products-body").addEventListener("change", (e) => {
    const input = e.target.closest("[data-stock-set]");
    if (!input) return;
    const value = Number(input.value);
    if (input.value === "" || !Number.isInteger(value) || value < 0) {
      toast("الكمية يجب أن تكون رقماً صحيحاً 0 أو أكثر", "error");
      refreshRow(input.dataset.stockSet);
      return;
    }
    changeStock(input.dataset.stockSet, { set: value });
  });
  $("products-body").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("[data-stock-set]")) e.target.blur();
  });

  ["orders-search", "orders-status"].forEach((id) => $(id).addEventListener("input", renderOrders));
  $("refresh-orders").addEventListener("click", async () => { await loadOrders(); await loadProducts(); toast("تم التحديث"); });
  $("orders-body").addEventListener("change", (e) => {
    const select = e.target.closest("[data-order-status]");
    if (select) changeOrderStatus(select.dataset.orderStatus, select.value, select);
  });
  $("orders-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-order-view]");
    if (btn) openOrder(btn.dataset.orderView);
  });
  $("order-modal").querySelectorAll("[data-close-order]").forEach((b) => b.addEventListener("click", () => ($("order-modal").hidden = true)));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("confirm-modal").hidden) $("confirm-modal").querySelector("[data-cancel]").click();
    else if (!$("order-modal").hidden) $("order-modal").hidden = true;
    else if (!$("product-modal").hidden) closeForm();
  });

  // ---------- البداية ----------
  (async function init() {
    try { meta = await api("/api/meta"); } catch (e) {}
    fillSelect($("f-scent"), meta.scents, SCENT_AR);
    fillSelect($("f-material"), meta.materials, MATERIAL_AR);
    fillSelect($("filter-scent"), meta.scents, SCENT_AR, "كل العائلات");
    fillSelect($("filter-material"), meta.materials, MATERIAL_AR, "كل الأوعية");
    fillSelect($("orders-status"), Object.keys(STATUS_AR), STATUS_AR, "كل الحالات");
    if (getToken()) {
      try { await api("/api/admin/me"); await showApp(); return; } catch (e) {}
    }
    showLogin();
  })();
})();
