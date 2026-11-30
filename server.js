// D’SOLÉA Atelier — سيرفر الموقع + API المنتجات + لوحة التحكم
// التشغيل: npm install ثم npm start  →  http://localhost:3000
const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const customers = require("./customers");

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dsolea-admin";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_FILE = path.join(__dirname, "data", "products.json");
const UPLOAD_DIR = path.join(PUBLIC_DIR, "images", "uploads");

// القيم المسموحة (نفس فلاتر المتجر)
const SCENTS = ["Floral", "Woody", "Citrus", "Oriental", "Fresh"];
const MATERIALS = ["Clear Glass", "Resin", "Metal Tin", "Travel Edition"];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- تخزين المنتجات في ملف JSON ----------
function readProducts() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

function writeProducts(products) {
  // نكتب في ملف مؤقت ثم نستبدل، حتى لا يتلف الملف إذا انقطع السيرفر أثناء الكتابة
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(products, null, 2) + "\n");
  fs.renameSync(tmp, DATA_FILE);
}

// ---------- التحقق من بيانات المنتج ----------
const FIELD_AR = {
  title: "الاسم بالإنجليزي", titleAr: "الاسم بالعربي", notes: "المكوّنات بالإنجليزي", notesAr: "المكوّنات بالعربي",
  price: "السعر", scent: "العائلة العطرية", material: "نوع الوعاء", burn: "مدة الاحتراق", img: "مسار الصورة",
  stock: "الكمية بالمخزون",
};

function validateProduct(body, { partial = false } = {}) {
  const errors = [];
  const out = {};
  const str = (key, { required = false, max = 200 } = {}) => {
    if (body[key] === undefined) {
      if (required && !partial) errors.push(`${FIELD_AR[key] || key} مطلوب`);
      return;
    }
    const v = String(body[key]).trim();
    if (required && !v) errors.push(`${FIELD_AR[key] || key} لا يمكن أن يكون فارغاً`);
    else if (v.length > max) errors.push(`${FIELD_AR[key] || key} أطول من ${max} حرف`);
    else out[key] = v;
  };
  const num = (key, { required = false, min = 0, max = 1e9 } = {}) => {
    if (body[key] === undefined || body[key] === "") {
      if (required && !partial) errors.push(`${FIELD_AR[key] || key} مطلوب`);
      return;
    }
    const v = Number(body[key]);
    if (!Number.isFinite(v) || v < min || v > max) errors.push(`${FIELD_AR[key] || key} يجب أن يكون رقماً بين ${min} و ${max}`);
    else out[key] = Math.round(v);
  };
  const oneOf = (key, list) => {
    if (body[key] === undefined) {
      if (!partial) errors.push(`${FIELD_AR[key] || key} مطلوب`);
      return;
    }
    if (!list.includes(body[key])) errors.push(`${FIELD_AR[key] || key} يجب أن يكون أحد: ${list.join(", ")}`);
    else out[key] = body[key];
  };

  str("title", { required: true, max: 120 });
  str("titleAr", { max: 120 });
  str("notes", { required: true, max: 300 });
  str("notesAr", { max: 300 });
  num("price", { required: true, min: 0, max: 100000000 });
  oneOf("scent", SCENTS);
  oneOf("material", MATERIALS);
  num("burn", { required: true, min: 1, max: 500 });
  num("stock", { min: 0, max: 100000 });
  str("img", { max: 300 });
  if (body.featured !== undefined) out.featured = body.featured === true || body.featured === "true";

  return { errors, data: out };
}

// ---------- صلاحية الأدمن ----------
// عند تسجيل الدخول يرجع السيرفر توكن يبقى صالحاً حتى إعادة تشغيل السيرفر (أو 12 ساعة)
const sessions = new Map(); // token -> expiresAt
const SESSION_MS = 12 * 60 * 60 * 1000;

function requireAdmin(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const exp = sessions.get(token);
  if (!exp || exp < Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ error: "يجب تسجيل الدخول إلى لوحة التحكم" });
  }
  next();
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------- رفع الصور ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || ".png";
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype);
    cb(ok ? null : new Error("نوع الملف غير مدعوم. استخدمي PNG أو JPG أو WEBP أو GIF"), ok);
  },
});

// ---------- التطبيق ----------
const app = express();
app.use(express.json({ limit: "1mb" }));

// حسابات الزبائن (تسجيل دخول / إنشاء حساب)
app.use("/api/auth", customers.router);

// تسجيل دخول الأدمن
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body || {};
  if (!password || !safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: "كلمة المرور غير صحيحة" });
  }
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, Date.now() + SESSION_MS);
  res.json({ token });
});

app.post("/api/admin/logout", (req, res) => {
  const header = req.get("authorization") || "";
  sessions.delete(header.replace(/^Bearer /, ""));
  res.json({ ok: true });
});

// التحقق من أن جلسة الأدمن ما زالت صالحة
app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ ok: true }));

// القيم المسموحة للفلاتر (تستخدمها لوحة التحكم)
app.get("/api/meta", (req, res) => {
  res.json({ scents: SCENTS, materials: MATERIALS });
});

// جلب كل المنتجات (عام) — ?featured=true للمنتجات المميزة فقط
app.get("/api/products", (req, res) => {
  let products = readProducts();
  if (req.query.featured === "true") products = products.filter((p) => p.featured);
  res.json(products);
});

// جلب منتج واحد (عام)
app.get("/api/products/:id", (req, res) => {
  const product = readProducts().find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "المنتج غير موجود" });
  res.json(product);
});

// إضافة منتج
app.post("/api/products", requireAdmin, (req, res) => {
  const { errors, data } = validateProduct(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join("، "), errors });
  const products = readProducts();
  const now = new Date().toISOString();
  const product = {
    id: "p" + crypto.randomBytes(5).toString("hex"),
    titleAr: "",
    notesAr: "",
    img: "",
    featured: false,
    stock: 0,
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  products.push(product);
  writeProducts(products);
  res.status(201).json(product);
});

// تعديل منتج
app.put("/api/products/:id", requireAdmin, (req, res) => {
  const products = readProducts();
  const index = products.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "المنتج غير موجود" });
  const { errors, data } = validateProduct(req.body || {}, { partial: true });
  if (errors.length) return res.status(400).json({ error: errors.join("، "), errors });
  products[index] = { ...products[index], ...data, id: products[index].id, updatedAt: new Date().toISOString() };
  writeProducts(products);
  res.json(products[index]);
});

// حذف منتج
app.delete("/api/products/:id", requireAdmin, (req, res) => {
  const products = readProducts();
  const index = products.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "المنتج غير موجود" });
  const [removed] = products.splice(index, 1);
  writeProducts(products);
  res.json({ ok: true, deleted: removed });
});

// تعديل المخزون: { "delta": 1 } للزيادة، { "delta": -1 } للإنقاص، أو { "set": 20 } لتحديد رقم
app.patch("/api/products/:id/stock", requireAdmin, (req, res) => {
  const products = readProducts();
  const product = products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "المنتج غير موجود" });
  const { delta, set } = req.body || {};
  const current = Number(product.stock) || 0;
  let next;
  if (set !== undefined) next = Number(set);
  else if (delta !== undefined) next = current + Number(delta);
  else return res.status(400).json({ error: "أرسلي delta أو set" });
  if (!Number.isInteger(next)) return res.status(400).json({ error: "الكمية يجب أن تكون رقماً صحيحاً" });
  if (next < 0) return res.status(400).json({ error: "لا يمكن أن تكون الكمية أقل من صفر" });
  if (next > 100000) return res.status(400).json({ error: "الكمية كبيرة جداً" });
  product.stock = next;
  product.updatedAt = new Date().toISOString();
  writeProducts(products);
  res.json(product);
});

// الطلبات
const orders = require("./orders")({ readProducts, writeProducts, requireAdmin, requireCustomer: customers.requireCustomer });
app.use("/api/orders", orders.router);

// رفع صورة منتج
app.post("/api/upload", requireAdmin, (req, res) => {
  upload.single("image")(req, res, (err) => {
    if (err) {
      const msg = err.code === "LIMIT_FILE_SIZE" ? "حجم الصورة أكبر من 5 ميغابايت" : err.message;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: "لم يتم اختيار صورة" });
    res.status(201).json({ path: `images/uploads/${req.file.filename}` });
  });
});

// أي مسار API غير معروف
app.use("/api", (req, res) => res.status(404).json({ error: "المسار غير موجود" }));

// لوحة التحكم على /admin
app.get(["/admin", "/admin/"], (req, res) => res.sendFile(path.join(PUBLIC_DIR, "admin.html")));

// ملفات الموقع
app.use(express.static(PUBLIC_DIR, { extensions: ["html"] }));

// أخطاء غير متوقعة
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "حدث خطأ في السيرفر" });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`D’SOLÉA Atelier يعمل على: http://localhost:${PORT}`);
    console.log(`لوحة التحكم:            http://localhost:${PORT}/admin`);
    if (!process.env.ADMIN_PASSWORD) {
      console.log(`كلمة مرور لوحة التحكم الافتراضية: ${ADMIN_PASSWORD}  (غيّريها عبر ADMIN_PASSWORD)`);
    }
  });
}

module.exports = app;
