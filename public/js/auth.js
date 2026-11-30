// ملف: js/auth.js — صفحة تسجيل الدخول / إنشاء حساب (عبر السيرفر /api/auth)
const REMEMBER_KEY = "dsolea_remembered_email";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const formTitle = document.getElementById("form-title");
const switchPrompt = document.getElementById("switch-prompt");
const switchBtn = document.getElementById("switch-btn");
const authNotice = document.getElementById("auth-notice");

const loginEmailInput = document.getElementById("login-email");
const loginPasswordInput = document.getElementById("login-password");
const rememberMeCheckbox = document.getElementById("remember-me");

const signupNameInput = document.getElementById("signup-name");
const signupEmailInput = document.getElementById("signup-email");
const signupPasswordInput = document.getElementById("signup-password");
const signupRememberCheckbox = document.getElementById("signup-remember");

const params = new URLSearchParams(window.location.search);
// الصفحة التي نعود إليها بعد تسجيل الدخول (مثلاً صفحة المنتج)
const redirectTo = window.customerSession.safeRedirect(params.get("redirect"), "index.html");

let isLogin = true;

function showNotice(message) {
  authNotice.textContent = message;
  authNotice.classList.add("show");
}

function hideNotice() {
  authNotice.textContent = "";
  authNotice.classList.remove("show");
}

function setMode(loginMode, prefillEmail = "", noticeText = "") {
  isLogin = loginMode;

  if (isLogin) {
    loginForm.classList.add("active");
    signupForm.classList.remove("active");
    formTitle.textContent = "Sign in to your D'SOLÉA account";
    switchPrompt.textContent = "Don't have an account?";
    switchBtn.textContent = "Sign Up";
    if (prefillEmail) loginEmailInput.value = prefillEmail;
  } else {
    signupForm.classList.add("active");
    loginForm.classList.remove("active");
    formTitle.textContent = "Create your D'SOLÉA account";
    switchPrompt.textContent = "Already have an account?";
    switchBtn.textContent = "Sign In";
    if (prefillEmail) signupEmailInput.value = prefillEmail;
  }

  if (noticeText) showNotice(noticeText);
  else hideNotice();
}

async function post(path, body) {
  let res;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return { ok: false, code: "NETWORK" };
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, ...data };
}

function setBusy(form, busy) {
  const btn = form.querySelector(".auth-submit-btn");
  if (btn) btn.disabled = busy;
}

function rememberEmail(checked, email) {
  try {
    if (checked) localStorage.setItem(REMEMBER_KEY, email);
    else localStorage.removeItem(REMEMBER_KEY);
  } catch (e) {}
}

function finishSignIn(result) {
  window.customerSession.set({ token: result.token, user: result.user });
  window.location.href = redirectTo;
}

const NETWORK_MESSAGE = "Couldn't reach the server. Please check your connection and try again.";

// عند فتح الصفحة
window.addEventListener("DOMContentLoaded", async () => {
  try {
    const savedEmail = localStorage.getItem(REMEMBER_KEY);
    if (savedEmail) {
      loginEmailInput.value = savedEmail;
      rememberMeCheckbox.checked = true;
    }
  } catch (e) {}

  // إذا وصل الزبون من صفحة أخرى (مثلاً زر السلة) وهو مسجّل أصلاً، نعيده مباشرة
  if (params.get("redirect")) {
    const session = await window.customerSession.verify();
    if (session) {
      window.location.replace(redirectTo);
      return;
    }
  }

  if (params.get("reason") === "cart") {
    showNotice("Please sign in to add items to your cart.");
  } else if (params.get("reason") === "checkout") {
    showNotice("Please sign in to complete your order.");
  }
});

// التبديل اليدوي بين Login و Sign Up
switchBtn.addEventListener("click", (e) => {
  e.preventDefault();
  setMode(!isLogin);
});

// إظهار وإخفاء كلمة المرور
document.querySelectorAll(".toggle-password").forEach((icon) => {
  icon.addEventListener("click", function () {
    const input = this.previousElementSibling;
    if (input.type === "password") {
      input.type = "text";
      this.classList.replace("fa-eye-slash", "fa-eye");
    } else {
      input.type = "password";
      this.classList.replace("fa-eye", "fa-eye-slash");
    }
  });
});

// تسجيل الدخول
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideNotice();
  const email = loginEmailInput.value.trim().toLowerCase();
  const password = loginPasswordInput.value;

  setBusy(loginForm, true);
  const result = await post("/api/auth/login", { email, password });
  setBusy(loginForm, false);

  if (result.ok) {
    rememberEmail(rememberMeCheckbox.checked, email);
    return finishSignIn(result);
  }
  if (result.code === "NO_ACCOUNT") {
    // لا يوجد حساب بهذا الإيميل -> تحويل تلقائي لإنشاء حساب
    setMode(false, email, "No account found with this email. Switched to Sign Up so you can create one.");
    signupNameInput.focus();
    return;
  }
  if (result.code === "WRONG_PASSWORD") {
    showNotice("Incorrect password. Please try again.");
    loginPasswordInput.select();
    return;
  }
  showNotice(result.code === "NETWORK" ? NETWORK_MESSAGE : "Something went wrong. Please try again.");
});

// إنشاء حساب
signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideNotice();
  const name = signupNameInput.value.trim();
  const email = signupEmailInput.value.trim().toLowerCase();
  const password = signupPasswordInput.value;

  if (password.length < 6) {
    showNotice("Password must be at least 6 characters.");
    return;
  }

  setBusy(signupForm, true);
  const result = await post("/api/auth/register", { name, email, password });
  setBusy(signupForm, false);

  if (result.ok) {
    rememberEmail(signupRememberCheckbox.checked, email);
    return finishSignIn(result);
  }
  if (result.code === "EMAIL_EXISTS") {
    setMode(true, email, "This email already has an account. Please sign in.");
    return;
  }
  const messages = {
    INVALID_NAME: "Please enter your full name.",
    INVALID_EMAIL: "Please enter a valid email address.",
    WEAK_PASSWORD: "Password must be at least 6 characters.",
    NETWORK: NETWORK_MESSAGE,
  };
  showNotice(messages[result.code] || "Something went wrong. Please try again.");
});
