// ========================================================
// ✅ FINOVO BACKEND SERVER (FIXED MARKET ROUTE PLACEMENT)
// ========================================================

import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import cookieParser from "cookie-parser";

// ========================================================
// ✅ LOAD ENVIRONMENT VARIABLES FIRST
// ========================================================
dotenv.config();

// === Verify Environment Variables ===
console.log("🔑 DeepSeek API Key Loaded:", !!process.env.DEEPSEEK_API_KEY);
console.log("🌍 Mongo URI Loaded:", !!process.env.MONGO_URI);
console.log("💻 Client URL:", process.env.CLIENT_URL || "http://localhost:3000");

// ========================================================
// ✅ NOW IMPORT ROUTES (After env is loaded)
// ========================================================
import incomeRoutes from "./routes/incomeRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import transactionRoutes from "./routes/transactions.js";
import aiSuggestionsRouter from "./routes/aiSuggestions.js";
import marketRoutes from "./routes/marketRoutes.js";

// === Import Models ===
import Bill from "./models/Bill.js";
import Settings from "./models/Settings.js";

// === Import Middleware ===
import { protect, tenantMiddleware } from "./middleware/authMiddleware.js";

const app = express();

// === Environment Variables ===
const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:3000";
const MONGO_URI = process.env.MONGO_URI;
const NODE_ENV = process.env.NODE_ENV || "development";

// ========================================================
// ✅ CORS CONFIGURATION
// ========================================================
const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5173", // ✅ ADD VITE DEFAULT PORT
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173", // ✅ ADD VITE DEFAULT PORT
  process.env.CLIENT_URL,
].filter(Boolean);

console.log("✅ Allowed Origins:", allowedOrigins);

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);

      if (allowedOrigins.indexOf(origin) !== -1) {
        console.log("✅ CORS allowed for origin:", origin);
        callback(null, true);
      } else {
        console.warn("⚠️ CORS warning - origin not in allowlist:", origin);
        callback(null, true);
      }
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Tenant-ID",
      "X-Tenant-ID",
      "x-tenant-id", // ✅ ADD LOWERCASE VERSION
      "Accept",
      "Origin",
    ],
    exposedHeaders: ["Content-Length", "X-JSON"],
    credentials: true,
    optionsSuccessStatus: 200,
  })
);

app.options("*", cors());

// ========================================================
// ✅ MIDDLEWARES
// ========================================================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// --- Request Logger ---
app.use((req, res, next) => {
  const tenantId =
    req.headers["tenant-id"] || req.headers["x-tenant-id"] || "N/A";
  const origin = req.headers.origin || "N/A";
  console.log(
    `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} [Origin: ${origin}] [Tenant: ${tenantId}]`
  );
  next();
});

// ========================================================
// ✅ DATABASE CONNECTION
// ========================================================
const connectDB = async () => {
  try {
    if (!MONGO_URI) {
      console.error("❌ MONGO_URI missing in .env file!");
      process.exit(1);
    }
    await mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log("✅ MongoDB Connected Successfully!");
  } catch (err) {
    console.error(`❌ MongoDB Connection Error: ${err.message}`);
    process.exit(1);
  }
};

// ========================================================
// ✅ ERROR HANDLER
// ========================================================
const sendErrorResponse = (res, statusCode, message, error = null) => {
  console.error(
    `[${new Date().toISOString()}] [Error ${statusCode}] ${message}`,
    error
  );
  res.status(statusCode).json({
    success: false,
    message,
    error: error ? error.message : null,
    details: NODE_ENV === "development" && error ? error.stack : undefined,
  });
};

// ========================================================
// ✅ PUBLIC ROUTES (BEFORE TENANT CHECK)
// ========================================================
app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "✅ Finovo Backend API is running!",
    version: "1.0.0",
    endpoints: {
      health: "/api/health",
      auth: "/api/auth",
      income: "/api/income",
      bills: "/api/bills",
      settings: "/api/settings",
      transactions: "/api/transactions",
      chatbot: "/api/chatbot/suggestions",
      marketData: "/api/market-data", // ✅ ADD THIS
    },
  });
});

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Server is running",
    timestamp: new Date().toISOString(),
    environment: NODE_ENV,
  });
});

// ========================================================
// ✅ AI CHATBOT ROUTE (PUBLIC)
// ========================================================
console.log("📦 Registering AI Chatbot routes at /api/chatbot");
app.use("/api/chatbot", aiSuggestionsRouter);

// ========================================================
// ✅ MARKET DATA ROUTE (PROTECTED - BEFORE TENANT MIDDLEWARE)
// ========================================================
console.log("📊 Registering Market Data routes at /api/market-data");
app.use("/api/market-data", marketRoutes);

// ========================================================
// ✅ OPTIONAL AUTH MIDDLEWARE FOR SETTINGS
// ========================================================
const optionalAuthMiddleware = (req, res, next) => {
  const tenantId = req.headers["tenant-id"] || req.headers["x-tenant-id"];
  if (tenantId) {
    req.tenantId = tenantId;
    console.log(`🔑 Using Tenant ID from header: ${tenantId}`);
  }
  next();
};

// ========================================================
// ✅ SETTINGS ROUTES
// ========================================================
app.get("/api/settings", optionalAuthMiddleware, async (req, res) => {
  try {
    const tenantId = req.tenantId || req.query.tenantId;
    if (!tenantId) {
      return res.status(200).json({ platforms: [] });
    }

    console.log("⚙️ Fetching settings for tenant:", tenantId);
    const settings = await Settings.findOne({ tenantId }).sort({
      updatedAt: -1,
    });
    res.status(200).json(settings || { platforms: [], tenantId });
  } catch (error) {
    sendErrorResponse(res, 500, "Failed to fetch settings", error);
  }
});

app.post("/api/settings", optionalAuthMiddleware, async (req, res) => {
  try {
    const { platforms, tenantId: bodyTenantId } = req.body;
    const tenantId = req.tenantId || bodyTenantId;

    if (!platforms || !Array.isArray(platforms))
      return sendErrorResponse(res, 400, "Platforms array is required");

    if (!tenantId)
      return sendErrorResponse(res, 400, "Tenant ID is required");

    let settings = await Settings.findOne({ tenantId });
    if (settings) {
      settings.platforms = platforms;
      settings = await settings.save();
    } else {
      settings = await Settings.create({ platforms, tenantId });
    }

    res.status(200).json({
      success: true,
      message: "Settings saved successfully",
      data: settings,
    });
  } catch (error) {
    sendErrorResponse(res, 500, "Failed to save settings", error);
  }
});

// ========================================================
// ✅ TENANT CHECK MIDDLEWARE (IMPROVED)
// ========================================================
app.use((req, res, next) => {
  // ✅ UPDATED: Skip tenant check for public AND protected-but-handled routes
  if (
    req.originalUrl.startsWith("/api/auth") ||
    req.originalUrl.startsWith("/api/health") ||
    req.originalUrl.startsWith("/api/settings") ||
    req.originalUrl.startsWith("/api/chatbot") ||
    req.originalUrl.startsWith("/api/market-data") || // ✅ ADD THIS LINE
    req.originalUrl === "/"
  ) {
    return next();
  }

  const tenantId = req.headers["tenant-id"] || req.headers["x-tenant-id"];
  if (!tenantId) {
    console.warn("⚠️ Tenant ID missing for protected route:", req.originalUrl);
    return res.status(400).json({
      success: false,
      message: "❌ Tenant ID missing in request header.",
    });
  }

  req.tenantId = tenantId;
  console.log(`🔑 Tenant ID from header: ${tenantId}`);
  next();
});

// ========================================================
// ✅ PROTECTED ROUTES (AFTER TENANT CHECK)
// ========================================================
app.use("/api/income", incomeRoutes);
app.use("/api/transactions", transactionRoutes);

// ========================================================
// ✅ BILLS ROUTES
// ========================================================
app.get("/api/bills", protect, tenantMiddleware, async (req, res) => {
  try {
    const bills = await Bill.find({ tenantId: req.tenantId }).sort({
      dueDate: 1,
    });
    res.status(200).json(bills);
  } catch (error) {
    sendErrorResponse(res, 500, "Failed to fetch bills", error);
  }
});

app.post("/api/bills", protect, tenantMiddleware, async (req, res) => {
  try {
    const { name, amount, dueDate, category } = req.body;
    if (!name || !amount || !dueDate || !category)
      return sendErrorResponse(res, 400, "All fields are required");

    const newBill = new Bill({
      name,
      amount: Number(amount),
      dueDate: new Date(dueDate),
      category,
      paid: false,
      tenantId: req.tenantId,
    });

    const savedBill = await newBill.save();
    res.status(201).json(savedBill);
  } catch (error) {
    sendErrorResponse(res, 500, "Failed to create bill", error);
  }
});

// ========================================================
// ✅ GLOBAL ERROR HANDLING
// ========================================================
app.use((req, res) => {
  sendErrorResponse(res, 404, `Route not found: ${req.originalUrl}`);
});

app.use((err, req, res, next) => {
  console.error(`❌ Unhandled Error: ${err.stack}`);
  sendErrorResponse(res, 500, "Internal Server Error", err);
});

// ========================================================
// ✅ START SERVER
// ========================================================
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════════╗
║        🚀 FINOVO BACKEND STARTED                      ║
║   Port: ${PORT}                                       
║   Environment: ${NODE_ENV}                            
║   Allowed Origins: ${allowedOrigins.length}           
╚═══════════════════════════════════════════════════════╝
    `);
    console.log(`✅ Frontend URL: ${CLIENT_URL}`);
    console.log(`✅ Auth API: http://localhost:${PORT}/api/auth`);
    console.log(`✅ Chatbot API: http://localhost:${PORT}/api/chatbot/suggestions`);
    console.log(`✅ Market Data API: http://localhost:${PORT}/api/market-data`);
    console.log(`✅ Transactions API: http://localhost:${PORT}/api/transactions`);
    console.log(`✅ Health Check: http://localhost:${PORT}/api/health`);
  });
});