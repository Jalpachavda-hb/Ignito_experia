import express from "express";
import fs from "fs"; // refreshed terminal handler
import path from "path";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { createServer } from "http";
import { Server } from "socket.io";
import { ENV } from "./config/env.js";
import { ROUTES } from "./router.js";
import { expressRoute } from "./lib/apigw.js";
import { setupTerminal } from "./terminalHandler.js";
import { setupJupyterProxy, attachJupyterProxyUpgrade } from "./jupyterProxy.js";
import { cleanupExpiredSessions } from "./services/sessionCleanup.js";
import { sessionCleanupService } from "./services/SessionCleanupService.js";
import { verifyDbConnection } from "./lib/mysql.js";
import { chemistryReady } from "./lib/chemistrySchema.js";
import { physicsReady } from "./lib/physicsSchema.js";
import { scienceReady } from "./repositories/scienceRepository.js";
import { getRedis } from "./lib/redisClient.js";
import { lmsTokenService } from "./services/lms/LmsTokenService.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

import { auditContextMiddleware } from "./middleware/auditContext.js";
import { auditCleanupService } from "./services/AuditCleanupService.js";
import { startWorkerInterval as startLabExpiryWorker } from "./services/LabExpiryWorker.js";
import { startWarmPoolWorker } from "./services/warmPoolService.js";
import { startUsageBillingWorker } from "./workers/UsageBillingWorker.js";
import { startRuntimeStopWorker } from "./workers/RuntimeStopWorker.js";
import { startSessionExpiryWorker } from "./workers/SessionExpiryWorker.js";
import notificationService from "./services/NotificationService.js";
import { createMvcPreviewProxy } from "./mvcPreviewProxy.js";
import { mvcRuntime, noteMvcPreviewFailure, tunnelFetch } from "./services/mvc/index.js";
import { getSession } from "./services/sessionRepository.js";
import { getContainerHost } from "./lib/labTools.js";
import { PLATFORM_DOMAINS } from "./lib/platformDomain.js";

// Wire NotificationService to Socket.IO for real-time client events
notificationService.onNotification((event, payload) => {
  if (io && payload.studentId) {
    io.to(`user:${payload.studentId}`).emit(event, payload);
  }
});

const app = express();
const httpServer = createServer(app);

// MVC application preview: first in the chain, so cors/helmet/body parsers/multer never touch
// the student application's requests (form posts and uploads stream through unchanged).
const previewFrameAncestors = (() => {
  const origins = new Set();
  try { origins.add(new URL(ENV.frontendUrl).origin); } catch { /* not a URL */ }
  for (const apex of PLATFORM_DOMAINS) {
    origins.add(`https://${apex}`);
    origins.add(`https://*.${apex}`);
  }
  if (ENV.nodeEnv !== "production") {
    origins.add("http://localhost:*");
    origins.add("http://127.0.0.1:*");
  }
  return [...origins];
})();
const mvcPreviewProxy = createMvcPreviewProxy({
  getSession,
  getHost: getContainerHost,
  getTarget: (session) => mvcRuntime.previewTarget(session),
  tunnelFetch,
  onUpstreamFailure: (sessionId) => { noteMvcPreviewFailure(sessionId, getSession); },
  sandbox: process.env.MVC_PREVIEW_SANDBOX !== "false",
  frameAncestors: previewFrameAncestors,
});
app.use(mvcPreviewProxy.middleware);
httpServer.on("upgrade", (req, socket, head) => {
  mvcPreviewProxy.handleUpgrade(req, socket, head).catch((err) => {
    console.error("[mvcPreviewProxy upgrade]", err.message);
    socket.destroy();
  });
});

// Verify DB on startup
verifyDbConnection();
chemistryReady().catch((e) => console.error("[chemistry] tables not ready, will retry on first use:", e.message));
physicsReady().catch((e) => console.error("[physics] tables not ready, will retry on first use:", e.message));
scienceReady().catch((e) => console.error("[science-lab] settings table not ready, will retry on first use:", e.message));
getRedis().then((redis) => {
  if (redis) lmsTokenService.setRedis(redis);
});

const io = new Server(httpServer, {
  pingTimeout: 60000,
  pingInterval: 25000,
  maxHttpBufferSize: 5e6,
  cors: {
    origin: ENV.corsOrigin,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  },
});

app.use(cors({
  origin: (origin, callback) => callback(null, true),
  credentials: true
}));

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(auditContextMiddleware);

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50000,
  skip: (req) => process.env.NODE_ENV !== "production" || req.ip === "127.0.0.1" || req.ip === "::1" || req.ip === "::ffff:127.0.0.1",
  message: { success: false, message: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);
app.use(express.json({
  limit: "25mb",
  // Razorpay signs the exact webhook bytes, so keep them for that one route.
  verify: (req, _res, buf) => {
    if (req.originalUrl && req.originalUrl.includes("/token-orders/webhook")) req.rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname || '') || '.png';
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'profile-' + uniqueSuffix + ext);
  }
});
const upload = multer({ storage });
app.use(upload.any());

const staticUploadsMiddleware = express.static(uploadsDir, {
  setHeaders: (res, filePath) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    if (!path.extname(filePath)) {
      res.setHeader("Content-Type", "image/png");
    }
  }
});
app.use("/uploads", staticUploadsMiddleware);
app.use(`${ENV.apiPrefix}/uploads`, staticUploadsMiddleware);
app.use("/owner-api/uploads", staticUploadsMiddleware);



// URL rewrite fallback to handle download requests missing the /api prefix
app.use((req, res, next) => {
  if (req.path === "/files/download") {
    req.url = `/api${req.url}`;
  }
  next();
});

for (const route of ROUTES) {
  expressRoute(app, route, ENV.apiPrefix);
}

// Global active SSE logs streams registry
global.activeLogStreams = global.activeLogStreams || new Map();

app.get("/api/runs/:runId/logs", (req, res) => {
  const { runId } = req.params;
  
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.flushHeaders();

  let streamEntry = global.activeLogStreams.get(runId);
  if (!streamEntry) {
    streamEntry = { clients: [], history: [], completed: false };
    global.activeLogStreams.set(runId, streamEntry);
  }

  // Send history logs
  for (const log of streamEntry.history) {
    res.write(`data: ${JSON.stringify(log)}\n\n`);
  }

  // Add client to stream
  streamEntry.clients.push(res);

  // Send initial message if empty to establish connection
  if (streamEntry.history.length === 0) {
    const initMsg = { type: "info", message: "Connecting to execution logs stream...", timestamp: new Date().toISOString() };
    res.write(`data: ${JSON.stringify(initMsg)}\n\n`);
  }

  // Heartbeat ping every 15s to prevent cloud proxy disconnects
  const pingInterval = setInterval(() => {
    try {
      res.write(`data: ${JSON.stringify({ type: "heartbeat", timestamp: new Date().toISOString() })}\n\n`);
    } catch (err) {
      clearInterval(pingInterval);
    }
  }, 15000);

  req.on("close", () => {
    clearInterval(pingInterval);
    const entry = global.activeLogStreams.get(runId);
    if (entry) {
      entry.clients = entry.clients.filter((client) => client !== res);
      if (entry.clients.length === 0 && entry.completed) {
        global.activeLogStreams.delete(runId);
      }
    }
  });
});


setupJupyterProxy(app, ENV.apiPrefix);
attachJupyterProxyUpgrade(httpServer, ENV.apiPrefix);

setupTerminal(io);

// Periodically check and auto-stop expired lab sessions every 30 seconds
setInterval(() => {
  cleanupExpiredSessions();
}, 30000);

// Initialize MySQL Lab Expiry Worker (runs every 60 seconds)
startLabExpiryWorker(60000);
startWarmPoolWorker(); // no-op unless WARM_POOL_ENABLED=true

// Initialize Minute-Wise Lab Token Billing Worker (runs every 30 seconds)
startUsageBillingWorker(30000);

// Initialize Container Stop Retry Worker (runs every 15 seconds)
startRuntimeStopWorker(15000);

// Initialize Precise Token Expiry Worker (runs every 10 seconds)
startSessionExpiryWorker(10000);

// Run Enterprise Auth Session Cleanup every 5 minutes
setInterval(() => {
  sessionCleanupService.runCleanupJob().catch(console.error);
}, 5 * 60 * 1000);

// Run Enterprise Audit Retention Archive daily
setInterval(() => {
  auditCleanupService.runRetentionCleanup().catch(console.error);
}, 24 * 60 * 60 * 1000);

// Error handlers must be last
app.use(notFoundHandler);
app.use(errorHandler);

httpServer.listen(ENV.port, () => {
  console.log(`VLab API server: ${ENV.apiPublicUrl}`);
  console.log(`Storage: ${ENV.sessionsTable ? `DynamoDB (${ENV.sessionsTable})` : "in-memory"}`);
  console.log(`ECS: ${ENV.ecsCluster || "disabled (mock sessions)"}`);
  console.log(`Container access: ${ENV.containerHostMode} (8080=IDE, 8888=Jupyter)`);
});
