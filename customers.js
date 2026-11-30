// حسابات الزبائن: إنشاء حساب، تسجيل دخول، والتحقق من الجلسة
// كلمات المرور تُحفظ مشفّرة (scrypt) في data/users.json — لا تُحفظ كلمة المرور نفسها أبداً.
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const SECRET_FILE = path.join(DATA_DIR, ".session-secret");
const TOKEN_DAYS = 30;

// مفتاح توقيع الجلسات: من المتغير SESSION_SECRET أو يُنشأ مرة واحدة ويُحفظ،
// حتى يبقى الزبون مسجّلاً بعد إعادة تشغيل السيرفر.
function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  try {
    return fs.readFileSync(SECRET_FILE, "utf8").trim();
  } catch (e) {
    const secret = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECRET_FILE, secret);
    return secret;
  }
}
const SECRET = loadSecret();

// ---------- التخزين ----------
function readUsers() {
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

function writeUsers(users) {
  const tmp = USERS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2) + "\n");
  fs.renameSync(tmp, USERS_FILE);
}

// ---------- كلمات المرور ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}

function checkPassword(password, user) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.passwordHash, "hex"));
}

// ---------- التوكن (موقّع، بدون تخزين على السيرفر) ----------
const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (data) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

function createToken(user) {
  const payload = b64(JSON.stringify({ uid: user.id, exp: Date.now() + TOKEN_DAYS * 864e5 }));
  return payload + "." + sign(payload);
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, signature] = token.split(".");
  const expected = sign(payload);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return readUsers().find((u) => u.id === data.uid) || null;
  } catch (e) {
    return null;
  }
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });
const normEmail = (e) => String(e || "").trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// يتحقق من تسجيل دخول الزبون (يُستخدم لأي مسار يحتاج حساباً)
function requireCustomer(req, res, next) {
  const header = req.get("authorization") || "";
  const user = verifyToken(header.startsWith("Bearer ") ? header.slice(7) : "");
  if (!user) return res.status(401).json({ code: "NOT_SIGNED_IN", error: "Please sign in first." });
  req.user = user;
  next();
}

// ---------- المسارات ----------
const router = express.Router();

router.post("/register", (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = normEmail(req.body?.email);
  const password = String(req.body?.password || "");

  if (!name || name.length > 80) return res.status(400).json({ code: "INVALID_NAME", error: "Please enter your full name." });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ code: "INVALID_EMAIL", error: "Please enter a valid email address." });
  if (password.length < 6) return res.status(400).json({ code: "WEAK_PASSWORD", error: "Password must be at least 6 characters." });

  const users = readUsers();
  if (users.some((u) => u.email === email)) {
    return res.status(409).json({ code: "EMAIL_EXISTS", error: "This email already has an account. Please sign in." });
  }
  const { salt, hash } = hashPassword(password);
  const user = { id: "u" + crypto.randomBytes(6).toString("hex"), name, email, salt, passwordHash: hash, createdAt: new Date().toISOString() };
  users.push(user);
  writeUsers(users);
  res.status(201).json({ token: createToken(user), user: publicUser(user) });
});

router.post("/login", (req, res) => {
  const email = normEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const user = readUsers().find((u) => u.email === email);
  if (!user) {
    return res.status(404).json({ code: "NO_ACCOUNT", error: "No account found with this email." });
  }
  if (!checkPassword(password, user)) {
    return res.status(401).json({ code: "WRONG_PASSWORD", error: "Incorrect password. Please try again." });
  }
  res.json({ token: createToken(user), user: publicUser(user) });
});

router.get("/me", requireCustomer, (req, res) => res.json({ user: publicUser(req.user) }));

module.exports = { router, requireCustomer, hashPassword };
