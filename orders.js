// الطلبات: إنشاء طلب من الزبون، وعرضها وتغيير حالتها من لوحة التحكم
// عند إنشاء الطلب تُخصم الكميات من المخزون، وعند إلغائه تُعاد للمخزون.
const express = require("express");
const fs = require("fs");
const path = require("path");

const ORDERS_FILE = path.join(__dirname, "data", "orders.json");

// نفس نسب الأحجام في صفحة المنتج (الوسط = سعر المنتج)
const SIZE_FACTORS = { Small: 25000 / 30000, Medium: 1, Large: 40000 / 30000 };
const VESSELS = ["Clear Glass", "Resin", "Metal Tin", "Travel Edition"];
const WICKS = ["Cotton Wick", "Wood Wick"];
const PAYMENTS = { Shamcash: "Shamcash", cod: "Cash on Delivery" };

// حالات الطلب بالترتيب
const STATUSES = ["new", "processing", "shipped", "delivered", "cancelled"];

function readOrders() {
  try {
    return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

function writeOrders(orders) {
  const tmp = ORDERS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(orders, null, 2) + "\n");
  fs.renameSync(tmp, ORDERS_FILE);
}

const priceForSize = (price, size) => Math.round((price * (SIZE_FACTORS[size] || 1)) / 500) * 500;

function nextOrderNumber(orders) {
  const max = orders.reduce((m, o) => Math.max(m, parseInt(String(o.number).replace(/\D/g, ""), 10) || 1000), 1000);
  return "DS-" + (max + 1);
}

module.exports = function createOrders({ readProducts, writeProducts, requireAdmin, requireCustomer }) {
  const router = express.Router();

  // ---------- إنشاء طلب (الزبون المسجّل) ----------
  router.post("/", requireCustomer, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || "").trim();
    const address = String(body.address || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const payment = String(body.payment || "");
    const items = Array.isArray(body.items) ? body.items : [];

    if (!name || name.length > 100) return res.status(400).json({ code: "INVALID_NAME", error: "Please enter your full name." });
    if (!address || address.length > 300) return res.status(400).json({ code: "INVALID_ADDRESS", error: "Please enter your shipping address." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ code: "INVALID_EMAIL", error: "Please enter a valid email address." });
    if (!PAYMENTS[payment]) return res.status(400).json({ code: "INVALID_PAYMENT", error: "Please select a payment method." });
    if (!items.length || items.length > 50) return res.status(400).json({ code: "EMPTY_CART", error: "Your cart is empty." });

    const products = readProducts();
    const byId = new Map(products.map((p) => [p.id, p]));

    // نجمع الكمية المطلوبة من كل منتج (قد يكون نفس المنتج بأحجام مختلفة)
    const lines = [];
    const needed = new Map();
    const problems = [];

    for (const raw of items) {
      const product = byId.get(String(raw.id || ""));
      const quantity = Number(raw.quantity);
      if (!product) {
        problems.push({ id: raw.id || null, title: raw.name || "", code: "UNAVAILABLE", available: 0 });
        continue;
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return res.status(400).json({ code: "INVALID_QUANTITY", error: "Invalid quantity." });
      }
      const size = SIZE_FACTORS[raw.size] ? raw.size : "Medium";
      const vessel = VESSELS.includes(raw.vessel) ? raw.vessel : "Clear Glass";
      const wick = WICKS.includes(raw.wick) ? raw.wick : "Cotton Wick";
      const unitPrice = priceForSize(Number(product.price) || 0, size);
      lines.push({
        productId: product.id,
        title: product.title,
        titleAr: product.titleAr || "",
        img: product.img || "",
        vessel, wick, size,
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
      });
      needed.set(product.id, (needed.get(product.id) || 0) + quantity);
    }

    // التحقق من المخزون قبل خصم أي شيء
    for (const [id, qty] of needed) {
      const product = byId.get(id);
      const available = Number(product.stock) || 0;
      if (qty > available) {
        problems.push({ id, title: product.title, titleAr: product.titleAr || "", code: available === 0 ? "OUT_OF_STOCK" : "NOT_ENOUGH", available });
      }
    }
    if (problems.length) {
      return res.status(409).json({ code: "STOCK", error: "Some items in your cart are no longer available in the requested quantity.", problems });
    }

    // خصم الكميات من المخزون
    for (const [id, qty] of needed) {
      const product = byId.get(id);
      product.stock = (Number(product.stock) || 0) - qty;
      product.updatedAt = new Date().toISOString();
    }
    writeProducts(products);

    const orders = readOrders();
    const now = new Date().toISOString();
    const order = {
      id: "o" + Date.now().toString(36),
      number: nextOrderNumber(orders),
      status: "new",
      customer: { userId: req.user.id, name, email, address },
      payment: PAYMENTS[payment],
      items: lines,
      total: lines.reduce((sum, l) => sum + l.lineTotal, 0),
      createdAt: now,
      updatedAt: now,
      history: [{ status: "new", at: now }],
    };
    orders.push(order);
    writeOrders(orders);

    res.status(201).json({ id: order.id, number: order.number, total: order.total, status: order.status });
  });

  // ---------- لوحة التحكم ----------
  router.get("/", requireAdmin, (req, res) => {
    const orders = readOrders().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json(orders);
  });

  router.put("/:id", requireAdmin, (req, res) => {
    const status = String((req.body || {}).status || "");
    if (!STATUSES.includes(status)) return res.status(400).json({ error: "حالة غير صحيحة" });

    const orders = readOrders();
    const order = orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: "الطلب غير موجود" });
    if (order.status === status) return res.json(order);
    if (order.status === "cancelled") {
      return res.status(400).json({ error: "لا يمكن تغيير حالة طلب ملغى. أنشئي طلباً جديداً إذا لزم." });
    }

    // الإلغاء يعيد الكميات للمخزون
    if (status === "cancelled") {
      const products = readProducts();
      for (const line of order.items) {
        const product = products.find((p) => p.id === line.productId);
        if (product) {
          product.stock = (Number(product.stock) || 0) + line.quantity;
          product.updatedAt = new Date().toISOString();
        }
      }
      writeProducts(products);
    }

    const now = new Date().toISOString();
    order.status = status;
    order.updatedAt = now;
    order.history = [...(order.history || []), { status, at: now }];
    writeOrders(orders);
    res.json(order);
  });

  return { router, STATUSES };
};
