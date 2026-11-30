// ملف: js/session.js — جلسة الزبون (تسجيل الدخول) مشتركة بين الصفحات
(function () {
  const SESSION_KEY = "dsolea_session";        // { token, user: { id, name, email } }
  const PENDING_KEY = "dsolea_pending_cart";   // منتج ينتظر الإضافة بعد تسجيل الدخول

  const read = (storage, key) => {
    try { return JSON.parse(storage.getItem(key)); } catch (e) { return null; }
  };
  const write = (storage, key, value) => {
    try { value == null ? storage.removeItem(key) : storage.setItem(key, JSON.stringify(value)); } catch (e) {}
  };

  // يقبل فقط روابط داخل الموقع نفسه (حماية من التحويل لموقع خارجي)
  function safeRedirect(target, fallback) {
    if (!target) return fallback;
    try {
      const url = new URL(target, window.location.origin);
      if (url.origin !== window.location.origin) return fallback;
      return url.pathname.replace(/^\//, "") + url.search + url.hash;
    } catch (e) {
      return fallback;
    }
  }

  window.customerSession = {
    get() { return read(localStorage, SESSION_KEY); },
    set(session) { write(localStorage, SESSION_KEY, session); },
    clear() { write(localStorage, SESSION_KEY, null); },

    // يتأكد من السيرفر أن الجلسة ما زالت صالحة
    async verify() {
      const session = this.get();
      if (!session || !session.token) return null;
      try {
        const res = await fetch("/api/auth/me", { headers: { Authorization: "Bearer " + session.token } });
        if (res.status === 401) { this.clear(); return null; }
        if (!res.ok) return session; // مشكلة مؤقتة بالسيرفر: لا نُخرج الزبون
        const { user } = await res.json();
        const fresh = { token: session.token, user };
        this.set(fresh);
        return fresh;
      } catch (e) {
        return session; // لا يوجد اتصال: نعتمد على الجلسة المحفوظة
      }
    },

    // يحوّل لصفحة تسجيل الدخول ثم يعيد الزبون لنفس الصفحة
    goToSignIn(reason) {
      const back = window.location.pathname.replace(/^\//, "") + window.location.search;
      const params = new URLSearchParams({ redirect: back });
      if (reason) params.set("reason", reason);
      window.location.href = "auth.html?" + params.toString();
    },

    setPending(item) { write(sessionStorage, PENDING_KEY, item); },
    takePending() {
      const item = read(sessionStorage, PENDING_KEY);
      write(sessionStorage, PENDING_KEY, null);
      return item;
    },
    peekPending() { return read(sessionStorage, PENDING_KEY); },

    safeRedirect,
  };
})();
