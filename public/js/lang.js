// ملف: js/lang.js
// محرّك ترجمة الموقع: يبدّل كل النصوص بين الإنجليزية والعربية ويقلب اتجاه الصفحة.
// - العناصر التي تحمل data-i18n تُترجم من resources (translations.js)
// - باقي النصوص تُترجم من AR_TEXT حسب النص الإنجليزي نفسه
// - النصوص التي تضيفها السكربتات لاحقاً (صفحة المنتج، تسجيل الدخول...) تُترجم تلقائياً
(function () {
  const STORAGE_KEY = "site-lang";
  const ATTRS = ["placeholder", "aria-label", "title"];
  const DICT = typeof AR_TEXT !== "undefined" ? AR_TEXT : {};
  const PATTERNS = typeof AR_PATTERNS !== "undefined" ? AR_PATTERNS : [];
  const KEYS = typeof resources !== "undefined" ? resources : { en: { translation: {} }, ar: { translation: {} } };

  let lang = "en";
  try { lang = localStorage.getItem(STORAGE_KEY) === "ar" ? "ar" : "en"; } catch (e) {}

  const textRecords = new Map(); // textNode -> { en, ar }
  const attrRecords = new Map(); // element -> { attr: { en, ar } }
  let observer = null;

  const norm = (s) => s.replace(/\s+/g, " ").trim();

  function toArabic(text) {
    const key = norm(text);
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(DICT, key)) return DICT[key];
    for (const [re, rep] of PATTERNS) {
      if (re.test(key)) return key.replace(re, rep);
    }
    return null;
  }

  function skip(el) {
    return !el || el.closest("script, style, noscript, [data-i18n], [data-no-translate]");
  }

  function translateTextNode(node) {
    if (skip(node.parentElement)) return;
    const rec = textRecords.get(node);
    if (lang === "ar") {
      if (rec && node.nodeValue === rec.ar) return;
      const ar = toArabic(node.nodeValue);
      if (ar === null) return;
      const lead = node.nodeValue.match(/^\s*/)[0];
      const trail = node.nodeValue.match(/\s*$/)[0];
      const value = lead + ar + trail;
      textRecords.set(node, { en: node.nodeValue, ar: value });
      node.nodeValue = value;
    } else if (rec) {
      if (node.nodeValue === rec.ar) node.nodeValue = rec.en;
      textRecords.delete(node);
    }
  }

  function translateAttrs(el) {
    if (skip(el)) return;
    for (const attr of ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const recs = attrRecords.get(el) || {};
      const rec = recs[attr];
      const current = el.getAttribute(attr);
      if (lang === "ar") {
        if (rec && current === rec.ar) continue;
        const ar = toArabic(current);
        if (ar === null) continue;
        recs[attr] = { en: current, ar };
        attrRecords.set(el, recs);
        el.setAttribute(attr, ar);
      } else if (rec) {
        if (current === rec.ar) el.setAttribute(attr, rec.en);
        delete recs[attr];
      }
    }
  }

  function translateTree(root) {
    if (root.nodeType === Node.TEXT_NODE) { translateTextNode(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    translateAttrs(root);
    root.querySelectorAll("*").forEach(translateAttrs);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) translateTextNode(n);
  }

  function translateKeys() {
    const table = (KEYS[lang] || KEYS.en).translation;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (table[key] !== undefined) el.textContent = table[key];
    });
  }

  function updateButtons() {
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.textContent = lang === "ar" ? "English" : "العربية";
      btn.setAttribute("lang", lang === "ar" ? "en" : "ar");
    });
  }

  function apply() {
    document.documentElement.setAttribute("lang", lang);
    document.documentElement.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    if (!document.body) return;
    if (observer) observer.disconnect();
    if (typeof updatePriceDisplay === "function") updatePriceDisplay();
    translateKeys();
    translateTree(document.body);
    updateButtons();
    startObserver();
  }

  function startObserver() {
    if (!window.MutationObserver) return;
    if (!observer) {
      observer = new MutationObserver((mutations) => {
        if (lang !== "ar") return;
        observer.disconnect();
        for (const m of mutations) {
          if (m.type === "characterData") translateTextNode(m.target);
          else if (m.type === "attributes") translateAttrs(m.target);
          else m.addedNodes.forEach(translateTree);
        }
        startObserver();
      });
    }
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
  }

  // يعيد النص الإنجليزي الأصلي لعنصر (لحفظ بيانات السلة بالإنجليزي دائماً)
  function originalText(el) {
    if (!el) return "";
    let out = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const rec = textRecords.get(n);
      out += rec && n.nodeValue === rec.ar ? rec.en : n.nodeValue;
    }
    return norm(out);
  }

  window.toggleLanguage = function () {
    setLanguage(lang === "en" ? "ar" : "en");
  };

  window.setLanguage = function (newLang) {
    lang = newLang === "ar" ? "ar" : "en";
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    apply();
  };

  window.siteI18n = {
    get lang() { return lang; },
    t: (text) => (lang === "ar" ? toArabic(text) ?? text : text),
    originalText
  };

  // تطبيق اللغة المحفوظة فور التحميل (السكربت موضوع آخر الصفحة)
  document.documentElement.setAttribute("lang", lang);
  document.documentElement.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  if (document.readyState === "loading") {
    apply();
    document.addEventListener("DOMContentLoaded", apply);
  } else {
    apply();
  }
})();
