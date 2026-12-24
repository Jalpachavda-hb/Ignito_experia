import crypto from "crypto";
import dotenv from "dotenv";
import { isPrivateMode } from "../lib/ipManager.js";

import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const port = Number(process.env.PORT || 8080);
const apiPrefix = process.env.API_PREFIX || "/api";

/** Origin only (scheme + host + port), derived from a full API base URL. */
export const getApiOrigin = (apiPublicUrl) => {
  const value = apiPublicUrl || `http://localhost:${port}${apiPrefix}`;
  try {
    const parsed = new URL(value);
    return parsed.origin;
  } catch {
    return value.replace(/\/api\/?$/i, "");
  }
};

/**
 * JWT signing secret. The old hard-coded fallback let anyone forge access tokens when JWT_SECRET
 * was unset. Production now refuses the fallback and uses a random per-process secret instead
 * (tokens stop working after a restart, but cannot be forged); set JWT_SECRET to fix that.
 */
function resolveJwtSecret() {
  const configured = process.env.JWT_SECRET;
  if (configured && configured !== "change-me-in-production") return configured;
  if ((process.env.NODE_ENV || "development") === "production") {
    console.error("[env] JWT_SECRET is not set. Using a random per-process secret; set JWT_SECRET in backend/.env.");
    return crypto.randomBytes(48).toString("hex");
  }
  return "change-me-in-production";
}

export const ENV = {
  port,
  nodeEnv: process.env.NODE_ENV || "development",
  apiPrefix,
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "24h",
  awsRegion: process.env.AWS_REGION || "ap-south-1",
  ecsCluster: process.env.ECS_CLUSTER || "",
  ecsSubnets: ((isPrivateMode ? process.env.ECS_PRIVATE_SUBNETS : process.env.ECS_PUBLIC_SUBNETS) || process.env.ECS_SUBNETS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  ecsSecurityGroups: (process.env.ECS_SECURITY_GROUPS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  sessionsTable: process.env.SESSIONS_TABLE_NAME || process.env.DYNAMODB_TABLE_NAME || "",
  runsTable: process.env.RUNS_TABLE_NAME || "",
  submissionsTable: process.env.SUBMISSIONS_TABLE_NAME || "",
  resultsTable: process.env.RESULTS_TABLE_NAME || "",
  containerHostMode: isPrivateMode ? "private" : "public",
  defaultSessionMinutes: Number(process.env.DEFAULT_SESSION_TIMEOUT || 120),
  corsOrigin: process.env.CORS_ORIGIN || "*",
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  /** Public URL students' browsers use to reach this API (for Jupyter iframe proxy links). */
  apiPublicUrl: process.env.API_PUBLIC_URL || `http://localhost:${port}${apiPrefix}`,
  /** API server origin without path (for trusted origins, sockets, etc.). */
  apiOrigin: getApiOrigin(process.env.API_PUBLIC_URL || `http://localhost:${port}${apiPrefix}`),
  testCasesBucket: process.env.TEST_CASES_BUCKET || "vlab-dev-lab-files-0kdrg0q8",
  labBootstrapPresignTtlSeconds: Number(process.env.LAB_BOOTSTRAP_PRESIGN_TTL_SECONDS || 3600),
  executeCommandMaxRetries: Number(process.env.EXECUTE_COMMAND_MAX_RETRIES || 6),
  executeCommandTimeout: Number(process.env.EXECUTE_COMMAND_TIMEOUT || 360000),
  // One execution time budget for the whole chain (container limit = what the student gets).
  // The backend waits that long plus a grace period so it never gives up before the container
  // reports its own timeout. A run request answers within runSyncWaitMs (below the usual 60 s
  // reverse-proxy timeout); longer runs continue in the background and are polled via GET /runs/:id.
  runTimeoutMs: Number(process.env.RUN_TIMEOUT_MS || process.env.EXECUTE_COMMAND_TIMEOUT || 360000),
  runHttpGraceMs: Number(process.env.RUN_HTTP_GRACE_MS || 30000),
  runSyncWaitMs: Number(process.env.RUN_SYNC_WAIT_MS || 25000),
  // ASP.NET Core MVC lab. The application port has NO default on purpose: it must be a port the
  // lab task's security group lets the API server reach (lab config `appPort` wins over this).
  dotnetMvcAppPort: process.env.DOTNET_MVC_APP_PORT ? Number(process.env.DOTNET_MVC_APP_PORT) : null,
  dotnetMvcStartTimeoutMs: Number(process.env.DOTNET_MVC_START_TIMEOUT_MS || 90000),
  mvcPreviewTokenTtl: process.env.MVC_PREVIEW_TOKEN_TTL || "4h",
  executeCommandInitialDelay: Number(process.env.EXECUTE_COMMAND_INITIAL_DELAY || 2000),
  executeCommandMaxDelay: Number(process.env.EXECUTE_COMMAND_MAX_DELAY || 30000),
  executeCommandBackoffFactor: Number(process.env.EXECUTE_COMMAND_BACKOFF_FACTOR || 1.5),
  awsCliPath: process.env.AWS_CLI_PATH || "aws",
  awsPtyPathAdditions: process.env.AWS_PTY_PATH_ADDITIONS || "",
  ecsContainerName: process.env.ECS_CONTAINER_NAME || "lab-runtime",
  ecsInteractiveShell: process.env.ECS_INTERACTIVE_SHELL || 'sh -c "[ -x /bin/bash ] && exec bash || exec sh"',
  internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN || "ignito-internal-service-secret-token",
  studentProfileApiUrl: process.env.STUDENT_PROFILE_API_URL || "https://verse.ignitolearn.com/api/StudentAPI/GetStudentProfile",
  redisHost: process.env.REDIS_HOST || "127.0.0.1",
  redisPort: Number(process.env.REDIS_PORT || 6379),
  redisPassword: process.env.REDIS_PASSWORD || "",
  redisTtlSeconds: Number(process.env.REDIS_LMS_PROFILE_TTL || 600), // 10 minutes default
};

export const useDynamoDb = () => Boolean(ENV.sessionsTable);
