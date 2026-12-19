import 'dotenv/config';
import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { Readable, PassThrough, Transform } from "stream";
import { pipeline } from "stream/promises";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import { spawn } from "child_process";
import { google } from "googleapis";
import { S3Client, ListObjectsV2Command, HeadBucketCommand, PutObjectCommand, DeleteObjectCommand, ListObjectVersionsCommand, DeleteObjectsCommand, GetObjectCommand, CopyObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { TelegramClient, Api } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { signInWithPassword } from "telegram/client/auth.js";
import { uploadFile, listFiles } from "@huggingface/hub";
import { createClient as createWebDAVClient } from "webdav";
import { ZipArchive } from "archiver";
import { normalizeHuggingFaceRepo, uploadTelegramBotMultipart, createHuggingFaceTrackedFetch } from "./server/storageDriver";
import {
  getDb,
  getDbSync,
  saveDbToDisk,
  getDatabaseState,
  saveDatabaseState,
  getAllFilesFromDb,
  getFileByIdFromDb,
  insertOrUpdateFileInDb,
  insertMultipleFilesInDb,
  updateFileInDb,
  deleteFileFromDb,
  deleteMultipleFilesFromDb,
  deleteFilesByParentIdsFromDb,
  replaceStorageFilesInDb,
  reconcileStorageFilesInDb,
  reconcileLocalFilesInDb,
  getFilesByStorageFromDb,
  getAllFoldersFromDb,
  getFolderByIdFromDb,
  insertOrUpdateFolderInDb,
  updateFolderInDb,
  deleteFolderFromDb,
  deleteMultipleFoldersFromDb,
  reorderFoldersInDb,
  getSettingsFromDb,
  updateSettingsInDb,
  getStatsFromDb,
  updateStatsInDb,
  getDefaultTempDir,
  getDefaultYtdlpPath,
  getDefaultFfmpegPath
} from "./server/db";
import {
  getAllStorages,
  getStorageById,
  saveStorage,
  updateStorageLabel,
  toggleStorageActive,
  deleteStorage,
  testStorageConnection,
  migrateLegacyMetadata,
  getEnabledProviders,
  setEnabledProviders
} from "./server/storageRepository";
import { uploadToStorageInstance, deleteFromStorageInstance, deleteWithTelegram } from "./server/storageDriver";
import { fetchTorrentMetadata, getWebTorrentClient, getCachedTorrent, TorrentMetadata, defaultTrackers, configureTorrentPorts, resolveTorrentFileName } from "./server/torrentService";
import { registerFileApi } from "./server/fileApi";

// Prevent unexpected socket/network crashes (e.g. EPERM on BSD/shared hosts) from killing Node daemon
process.on("uncaughtException", (err: any) => {
  console.error("[Node uncaughtException]:", err?.message || err);
});

process.on("unhandledRejection", (reason: any) => {
  console.error("[Node unhandledRejection]:", reason);
});

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Resolve the root directory robustly (supports both development under tsx and production under dist/server.cjs)
const getProjectRootDir = () => {
  if (typeof __dirname !== "undefined") {
    // If running from dist/server.cjs, the root is one level up
    return path.basename(__dirname) === "dist" ? path.join(__dirname, "..") : __dirname;
  }
  return process.cwd();
};

const ROOT_DIR = getProjectRootDir();
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");

// Resolve the private directory:
// 1. First priority: '../private' relative to project root (e.g. /domains/domain.com/private alongside public_nodejs)
// 2. Fallback: If '../private' cannot be accessed or written, use './private' inside the project root.
const getPrivateDir = () => {
  const candidateParentPrivate = path.resolve(ROOT_DIR, "..", "private");
  try {
    if (!fs.existsSync(candidateParentPrivate)) {
      fs.mkdirSync(candidateParentPrivate, { recursive: true });
    }
    fs.accessSync(candidateParentPrivate, fs.constants.W_OK);
    return candidateParentPrivate;
  } catch (err) {
    const localPrivate = path.join(ROOT_DIR, "private");
    if (!fs.existsSync(localPrivate)) {
      fs.mkdirSync(localPrivate, { recursive: true });
    }
    return localPrivate;
  }
};

const PRIVATE_DIR = getPrivateDir();

// Private, bounded transfer diagnostics. Never store credentials, tokens, or signed URLs.
const TRANSFER_LOG_FILE = path.join(PRIVATE_DIR, "transfer-logs.jsonl");
type TransferLogEntry = { id: string; timestamp: string; level: "info" | "success" | "error"; event: string; details: Record<string, any> };
let transferLogEntries: TransferLogEntry[] = [];
try {
  if (fs.existsSync(TRANSFER_LOG_FILE)) {
    transferLogEntries = fs.readFileSync(TRANSFER_LOG_FILE, "utf8").split("\n").filter(Boolean)
      .map(line => JSON.parse(line)).filter((entry: any) => entry && typeof entry.id === "string").slice(-500);
  }
} catch (error: any) {
  console.error("[Transfer Logs] Could not load diagnostics:", error?.message || error);
}
const persistTransferLogs = () => {
  try {
    fs.writeFileSync(TRANSFER_LOG_FILE, transferLogEntries.map(entry => JSON.stringify(entry)).join("\n") + (transferLogEntries.length ? "\n" : ""), { mode: 0o600 });
  } catch (error: any) {
    console.error("[Transfer Logs] Could not persist diagnostics:", error?.message || error);
  }
};
const writeTransferLog = (level: TransferLogEntry["level"], event: string, details: Record<string, any> = {}) => {
  const entry: TransferLogEntry = {
    id: crypto.randomBytes(8).toString("hex"),
    timestamp: new Date().toISOString(),
    level,
    event,
    details
  };
  transferLogEntries.push(entry);
  if (transferLogEntries.length > 500) transferLogEntries = transferLogEntries.slice(-500);
  persistTransferLogs();
  const method = level === "error" ? "error" : "info";
  console[method]("[Transfer Diagnostics]", JSON.stringify(entry));
};


// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Universal Temp Directory Resolver (Public Release / multi-host compatible)
// 1. Checks user-configured tempDirPath from Settings
// 2. Falls back to os.homedir() + 'app_tmp' (no hardcoded usernames)
// 3. Automatically ensures directory exists using fs.mkdirSync(..., { recursive: true })
const resolveAppTempDir = (configuredPath?: string | null): string => {
  const target = (configuredPath && configuredPath.trim()) ? configuredPath.trim() : getDefaultTempDir();
  const absolutePath = path.isAbsolute(target) ? target : path.resolve(ROOT_DIR, target);
  try {
    if (!fs.existsSync(absolutePath)) {
      fs.mkdirSync(absolutePath, { recursive: true });
    }
  } catch (err) {
    console.error(`[TempDir Error] Failed to create ${absolutePath}, falling back:`, err);
    try {
      const fallback = getDefaultTempDir();
      if (!fs.existsSync(fallback)) {
        fs.mkdirSync(fallback, { recursive: true });
      }
      return fallback;
    } catch (e) {
      return UPLOADS_DIR;
    }
  }
  return absolutePath;
};

// Returns true only for real filesystem paths contained by the configured temp directory.
const isPathInsideDirectory = (candidatePath: string | undefined, directoryPath: string): boolean => {
  if (!candidatePath || /^(?:[a-z]+:\/\/|https?:\/\/)/i.test(candidatePath)) return false;
  const absoluteCandidate = path.resolve(candidatePath);
  const absoluteDirectory = path.resolve(directoryPath);
  const relative = path.relative(absoluteDirectory, absoluteCandidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
};

// Ensure default temp directory exists on startup
try {
  const startupTempDir = resolveAppTempDir();
  console.log(`[Startup] Universal temporary directory ready at: ${startupTempDir}`);
} catch (e) {
  console.error("[Startup] Error initializing default temp directory:", e);
}

// Initial Metadata Structure
type StorageTarget =
  | "local"
  | "gdrive"
  | "telegram"
  | "backblaze"
  | "koofr"
  | "github_public"
  | "github_private"
  | "huggingface_public"
  | "huggingface_private"
  | "github"
  | "huggingface"
  | "archive";

interface CloudStorageQuota {
  service: StorageTarget | string;
  connected: boolean;
  isEnabled?: boolean;
  accountName?: string;
  usedBytes?: number;
  totalBytes?: number;
  unlimited?: boolean;
  details?: string;
  error?: string;
  remoteUploadedBytes?: number;
}

interface FileItem {
  id: string;
  name: string;
  size: number;
  type: string; // e.g., "pdf", "video", "audio", "image", "raw"
  parentId: string | null; // null means root, or custom folder id
  createdAt: string;
  downloadUrl: string;
  direct_url?: string;
  directDownloadUrl?: string;
  filePath: string;
  sourceUrl?: string;
  isFavorite?: boolean;
  storageTarget?: string;
  storage_provider?: string;
  storageId?: string;
  is_private?: boolean;
  isRemoteUpload?: boolean;
  is_remote_upload?: boolean;
  cloudRef?: string;
  cloudFileId?: string;
  cloudKey?: string;
  cloudIdentifier?: string;
  identifier_or_folder?: string;
  telegramMessageId?: number;
  telegramChatId?: string;
}

interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  createdAt?: string;
  color?: string; // custom folder colors for design polish
  isCloudFolder?: boolean;
  cloudService?: string;
  storageId?: string;
}

interface CloudStorageSettings {
  // Archive.org (S3 - legacy)
  archiveEnabled?: boolean;
  archiveAccessKey?: string;
  archiveSecretKey?: string;
  archiveIdentifier?: string;

  // Backblaze B2 (S3)
  backblazeEnabled?: boolean;
  backblazeKeyId?: string;
  backblazeAppKey?: string;
  backblazeBucketName?: string;
  backblazeEndpoint?: string;

  // Google Drive (OAuth2)
  gdriveEnabled?: boolean;
  gdriveClientId?: string;
  gdriveClientSecret?: string;
  gdriveRefreshToken?: string;
  gdriveFolderId?: string;

  // Telegram Cloud (MTProto / Bot API)
  telegramEnabled?: boolean;
  telegramMode?: "bot" | "user";
  telegramBotToken?: string;
  telegramApiId?: string;
  telegramApiHash?: string;
  telegramPhoneNumber?: string;
  telegramSessionString?: string;
  telegramChatId?: string;

  // Koofr (WebDAV - App Password)
  koofrEnabled?: boolean;
  koofrUsername?: string;
  koofrAppPassword?: string;
  koofrEndpoint?: string;
  koofrFolderPath?: string;

  // GitHub Public Releases (Free Direct CDN)
  githubPublicEnabled?: boolean;
  githubPublicToken?: string;
  githubPublicRepo?: string;
  githubPublicReleaseTag?: string;

  // GitHub Private Releases (Secure Proxy Stream)
  githubPrivateEnabled?: boolean;
  githubPrivateToken?: string;
  githubPrivateRepo?: string;
  githubPrivateReleaseTag?: string;

  // Hugging Face Public Datasets (High Bandwidth CDN)
  huggingfacePublicEnabled?: boolean;
  huggingfacePublicToken?: string;
  huggingfacePublicRepo?: string;

  // Hugging Face Private Datasets (Secure Datasets)
  huggingfacePrivateEnabled?: boolean;
  huggingfacePrivateToken?: string;
  huggingfacePrivateRepo?: string;

  // Legacy fallback fields
  githubEnabled?: boolean;
  githubToken?: string;
  githubRepo?: string;
  githubReleaseTag?: string;
  githubIsPrivate?: boolean;
  huggingfaceEnabled?: boolean;
  huggingfaceToken?: string;
  huggingfaceRepo?: string;
  huggingfaceIsPrivate?: boolean;
}

interface DBMetadata {
  folders: FolderItem[];
  files: FileItem[];
  stats: {
    totalUploadedBytes: number;
    totalDownloadedBytes: number;
  };
  settings: {
    language: "fa" | "en";
    theme: "dark" | "light";
    youtubeCookies: string;
    passwordVal: string;
    ytdlpPath: string;
    ffmpegPath?: string;
    cookiesPath: string;
    tempDirPath?: string;
    torrentTcpPort?: number;
    torrentUdpPort?: number;
    cloud?: CloudStorageSettings;
    cloudQuotas?: Record<string, any>;
  };
}

const defaultMetadata: DBMetadata = {
  folders: [],
  files: [],
  stats: {
    totalUploadedBytes: 0,
    totalDownloadedBytes: 0
  },
  settings: {
    language: "en",
    theme: "dark",
    youtubeCookies: "",
    passwordVal: "",
    ytdlpPath: getDefaultYtdlpPath(),
    ffmpegPath: getDefaultFfmpegPath(),
    cookiesPath: "../private/youtube-cookies.txt",
    tempDirPath: getDefaultTempDir(),
    torrentTcpPort: 6950,
    torrentUdpPort: 6955
  }
};

function resolveTargetFolderId(
  storageTarget: string | undefined,
  parentId: string | null | undefined,
  customTargetFolderId?: string | null
): string | null {
  const target = storageTarget || "local";
  if (target === "local") {
    return parentId === "null" || !parentId ? null : parentId;
  }

  // Check custom target folder or explicit parent folder
  const candidate = customTargetFolderId || parentId;
  if (candidate && candidate !== "null" && candidate !== "root") {
    return candidate;
  }

  // If target is an instance ID, auto-route to its instance folder
  if (target.startsWith("storage_")) {
    return `instance-folder-${target}`;
  }

  // Auto-route to the dedicated root cloud folder for this service (legacy/fallback)
  return null;
}

const sanitizeAndRepairCycles = (parsed: DBMetadata): boolean => {
  let changed = false;
  if (!parsed.folders || !Array.isArray(parsed.folders)) return false;

  for (const folder of parsed.folders) {
    const visited = new Set<string>();
    let current: any = folder;
    while (current && current.parentId) {
      if (visited.has(current.id)) {
        console.warn(`[Auto-Repair] Found folder cycle at folder ${current.id}. Setting parentId to null.`);
        current.parentId = null;
        changed = true;
        break;
      }
      visited.add(current.id);
      const nextId = current.parentId;
      current = parsed.folders.find(f => f.id === nextId);
    }
  }
  return changed;
};

// Helper to read metadata from SQLite database
const getMetadata = (): DBMetadata => {
  try {
    const data = getDatabaseState();
    let changed = false;

    // Remove legacy static folders (music, software, document, video) from Root
    const legacyFolderIds = ["root-software", "root-musics", "root-videos", "root-docs"];
    const legacyFolderNames = ["music", "musics", "software", "document", "documents", "video", "videos"];
    if (data.folders && Array.isArray(data.folders)) {
      const removedIds: string[] = [];
      const remainingFolders = data.folders.filter(f => {
        const isLegacy = legacyFolderIds.includes(f.id) || (f.parentId === null && legacyFolderNames.includes(f.name.toLowerCase().trim()));
        if (isLegacy) {
          removedIds.push(f.id);
          return false;
        }
        return true;
      });

      if (remainingFolders.length !== data.folders.length) {
        data.folders = remainingFolders;
        changed = true;
        if (data.files && Array.isArray(data.files)) {
          data.files.forEach(f => {
            if (f.parentId && removedIds.includes(f.parentId)) {
              f.parentId = null;
              changed = true;
            }
          });
        }
      }
    }

    if (data.settings) {
      if (!data.settings.ytdlpPath || data.settings.ytdlpPath === "/tmp/yt-dlp" || data.settings.ytdlpPath === "/usr/home/User/bin/yt-dlp") {
        data.settings.ytdlpPath = getDefaultYtdlpPath();
        changed = true;
      }
      if (!data.settings.ffmpegPath) {
        data.settings.ffmpegPath = getDefaultFfmpegPath();
        changed = true;
      }
      if (!data.settings.tempDirPath) {
        data.settings.tempDirPath = getDefaultTempDir();
        changed = true;
      }
      if (data.settings.torrentTcpPort === 45123) {
        data.settings.torrentTcpPort = 6950;
        changed = true;
      }
      if (data.settings.torrentUdpPort === 45124) {
        data.settings.torrentUdpPort = 6955;
        changed = true;
      }
    }

    // Auto-repair cycles
    const hasCycles = sanitizeAndRepairCycles(data);
    if (hasCycles || changed) {
      saveDatabaseState(data);
    }

    return data;
  } catch (e) {
    console.error("[SQLite getMetadata Error]:", e);
    return defaultMetadata;
  }
};

// Helper to write metadata directly to SQLite database
const saveMetadata = (data: DBMetadata) => {
  try {
    saveDatabaseState(data);
  } catch (e) {
    console.error("[SQLite saveMetadata Error]:", e);
  }
};

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  }
});

const upload = multer({ storage });

// Express Middlewares
// The panel is same-origin. Do not enable wildcard CORS for an authenticated file manager.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", req.path.startsWith("/api/") ? "no-store" : "no-cache");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.use(express.json({ limit: "10mb" }));

// Make backend resilient to subfolder proxying (e.g., /administrator/api/...)
app.use((req, res, next) => {
  const apiIdx = req.url.indexOf('/api/');
  if (apiIdx > 0) {
    req.url = req.url.substring(apiIdx);
  }
  next();
});

app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// --- Authentication / Session Security ---
const SESSION_COOKIE = "fm_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const activeSessions = new Map<string, number>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const telegramDownloadCache = new Map<string, { filePath: string; dirPath: string; expiresAt: number; pending?: Promise<string> }>();
const TELEGRAM_DOWNLOAD_CACHE_TTL_MS = 20 * 60 * 1000;
const LOGIN_ATTEMPT_LIMIT = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

const hashPassword = (password: string): string => {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
};

const verifyPassword = (password: string, stored: string): { valid: boolean; needsUpgrade: boolean } => {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3 || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) {
      return { valid: false, needsUpgrade: false };
    }
    const calculated = crypto.scryptSync(password, parts[1], 64).toString("hex");
    return { valid: safeEqual(calculated, parts[2]), needsUpgrade: false };
  }
  // One-time compatibility migration for installations that stored plaintext passwords.
  return { valid: safeEqual(password, stored), needsUpgrade: true };
};

const getCookieValue = (req: express.Request, name: string): string | undefined => {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
};

const setSessionCookie = (req: express.Request, res: express.Response, token: string) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const secure = req.secure || forwardedProto === "https";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? "; Secure" : ""}`);
};

const clearSessionCookie = (req: express.Request, res: express.Response) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const secure = req.secure || forwardedProto === "https";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`);
};

const createSession = (req: express.Request, res: express.Response): string => {
  const now = Date.now();
  for (const [sessionToken, expiresAt] of activeSessions) {
    if (expiresAt <= now) activeSessions.delete(sessionToken);
  }
  const token = crypto.randomBytes(32).toString("hex");
  activeSessions.set(token, now + SESSION_TTL_MS);
  setSessionCookie(req, res, token);
  return token;
};

const getSessionToken = (req: express.Request): string | undefined => {
  const cookieToken = getCookieValue(req, SESSION_COOKIE);
  if (cookieToken) return cookieToken;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const queryToken = req.query?.token;
  if (typeof queryToken === "string" && queryToken.trim()) {
    return queryToken.trim();
  }
  return undefined;
};

const isAuthenticated = (req: express.Request): boolean => {
  const token = getSessionToken(req);
  if (!token) return false;
  const expiresAt = activeSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    activeSessions.delete(token);
    return false;
  }
  // Sliding expiration while the user is active.
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  return true;
};

const getAttemptKey = (req: express.Request) => {
  // Serv00 and other reverse proxies commonly forward the client address here.
  // Prefer the last hop, which is normally appended by the trusted proxy.
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) {
    const hops = String(forwarded).split(",").map(value => value.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket.remoteAddress || "unknown";
};
const isRateLimited = (req: express.Request): boolean => {
  const key = getAttemptKey(req);
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return false;
  }
  current.count += 1;
  return current.count > LOGIN_ATTEMPT_LIMIT;
};

const authPublicPaths = new Set([
  "/api/health",
  "/api/settings/auth-status",
  "/api/settings/setup-password",
  "/api/settings/verify-password",
  "/api/auth/session",
  "/api/auth/logout"
]);

// Reject cross-site browser requests. SameSite cookies provide an additional CSRF barrier.
app.use(async (req, res, next) => {
  if (!req.path.startsWith("/api/")) return next();
  const isSafeMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
  if (!isSafeMethod) {
    const fetchSite = req.headers["sec-fetch-site"];
    if (fetchSite === "cross-site") return res.status(403).json({ success: false, message: "Cross-site request blocked" });
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const requestHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
        if (!requestHost || originHost !== requestHost) return res.status(403).json({ success: false, message: "Invalid request origin" });
      } catch {
        return res.status(403).json({ success: false, message: "Invalid request origin" });
      }
    }
  }
  // Allow shareable direct downloads only for existing Telegram MTProto records.
  // This covers both synced IDs (telegram-mtproto-...) and uploaded files (file-...)
  // while keeping every other API route session-protected.
  const directDownloadMatch = req.path.match(/^\/api\/files\/download\/([^/]+)$/);
  if (directDownloadMatch && (req.method === "GET" || req.method === "HEAD")) {
    let requestedId = directDownloadMatch[1];
    try { requestedId = decodeURIComponent(requestedId); } catch {}
    const file = getMetadata().files.find((entry: any) => entry.id === requestedId);
    const provider = String(file?.storage_provider || file?.storageTarget || "").toLowerCase();
    if (file && provider === "telegram") {
      // Preserve the existing synced-file behavior.
      if (requestedId.startsWith("telegram-mtproto-")) return next();

      // Generic file IDs are public only when they point to a configured MTProto
      // Telegram storage instance with a complete user session.
      const storageId = String(file.storageId || (String(file.storageTarget || "").startsWith("storage_") ? file.storageTarget : ""));
      if (storageId) {
        try {
          const storage = await getStorageById(storageId);
          const credentials = storage?.credentials || {};
          if (storage?.provider === "telegram" &&
              credentials.sessionString && credentials.apiId && credentials.apiHash &&
              (credentials.mode || "user") !== "bot") {
            return next();
          }
        } catch (storageLookupError: any) {
          console.warn("[Direct Telegram Download Auth] Storage lookup failed:", storageLookupError?.message || storageLookupError);
        }
      }
    }
  }
  // API-token endpoints authenticate independently from the browser session.
  if (req.path.startsWith("/api/v1/")) return next();
  if (authPublicPaths.has(req.path)) return next();
  if (!isAuthenticated(req)) return res.status(401).json({ success: false, message: "Authentication required" });
  next();
});


// Authenticated transfer diagnostics API.
app.get("/api/transfer-logs", (_req, res) => {
  res.json({ success: true, logs: transferLogEntries });
});
app.delete("/api/transfer-logs", (_req, res) => {
  transferLogEntries = [];
  persistTransferLogs();
  res.json({ success: true });
});
app.delete("/api/transfer-logs/:id", (req, res) => {
  const before = transferLogEntries.length;
  transferLogEntries = transferLogEntries.filter(entry => entry.id !== req.params.id);
  if (before === transferLogEntries.length) return res.status(404).json({ success: false, message: "Log entry not found." });
  persistTransferLogs();
  res.json({ success: true });
});

// --- Independent API Token + Project File API ---
registerFileApi(
  app,
  ROOT_DIR,
  () => {
    const settings = getMetadata().settings as any;
    return {
      apiTokenHash: settings.apiTokenHash || "",
      apiTokenScopes: Array.isArray(settings.apiTokenScopes) ? settings.apiTokenScopes : [],
      apiTokenCreatedAt: settings.apiTokenCreatedAt || ""
    };
  },
  (tokenSettings) => {
    const db = getMetadata();
    Object.assign(db.settings as any, tokenSettings);
    saveMetadata(db);
  }
);

// --- API ROUTES ---

// Health Check API (required for platform / container monitoring)
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// 0. Settings API
const getClientSafeSettings = (settings: any) => {
  const { passwordVal: _passwordVal, apiTokenHash: _apiTokenHash, ...safeSettings } = settings;
  return safeSettings;
};

app.get("/api/settings", (req, res) => {
  const db = getMetadata();
  res.json({ success: true, settings: getClientSafeSettings(db.settings) });
});

app.post("/api/settings", (req, res) => {
  const { language, theme } = req.body;
  const db = getMetadata();
  if (language) db.settings.language = language;
  if (theme) db.settings.theme = theme;
  saveMetadata(db);
  res.json({ success: true, settings: getClientSafeSettings(db.settings) });
});

function resolveFilePath(rawPath?: string, fallback = "../private/youtube-cookies.txt"): string {
  let p = (rawPath || "").trim();
  if (!p) p = fallback;

  if (!path.isAbsolute(p)) {
    p = path.resolve(ROOT_DIR, p);
  }
  return p;
}

function saveCookieToFile(cookiesContent: string, rawPath?: string): { success: boolean; path: string; error?: string } {
  if (!cookiesContent) {
    return { success: true, path: "" };
  }

  const resolvedPath = resolveFilePath(rawPath, "../private/youtube-cookies.txt");
  const parentDir = path.dirname(resolvedPath);

  try {
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    fs.writeFileSync(resolvedPath, cookiesContent, "utf-8");
    console.log(`[YouTube Cookies] Successfully saved cookies to ${resolvedPath}`);
    return {
      success: true,
      path: resolvedPath
    };
  } catch (err: any) {
    console.error(`[YouTube Cookies] Error saving cookies to ${resolvedPath}:`, err);
    return { success: false, path: resolvedPath, error: err.message };
  }
}

app.post("/api/settings/youtube-cookies", (req, res) => {
  const { cookies } = req.body;
  const db = getMetadata();
  db.settings.youtubeCookies = (cookies || "").trim();
  saveMetadata(db);

  if (db.settings.youtubeCookies) {
    saveCookieToFile(db.settings.youtubeCookies, db.settings.cookiesPath);
  }

  res.json({
    success: true,
    message: "کوکی‌ها با موفقیت ذخیره و فعال شدند."
  });
});

app.post("/api/settings/paths", (req, res) => {
  const { ytdlpPath, ffmpegPath, cookiesPath, tempDirPath, torrentTcpPort, torrentUdpPort } = req.body;
  const db = getMetadata();
  db.settings.ytdlpPath = (ytdlpPath || getDefaultYtdlpPath()).trim();
  db.settings.ffmpegPath = (ffmpegPath || getDefaultFfmpegPath()).trim();
  db.settings.cookiesPath = (cookiesPath || "../private/youtube-cookies.txt").trim();
  db.settings.tempDirPath = (tempDirPath || getDefaultTempDir()).trim();

  // Ensure temp dir is valid and created
  resolveAppTempDir(db.settings.tempDirPath);

  if (torrentTcpPort !== undefined) {
    db.settings.torrentTcpPort = Number(torrentTcpPort) || 6950;
  }
  if (torrentUdpPort !== undefined) {
    db.settings.torrentUdpPort = Number(torrentUdpPort) || 6955;
  }
  saveMetadata(db);

  if (db.settings.youtubeCookies) {
    saveCookieToFile(db.settings.youtubeCookies, db.settings.cookiesPath);
  }

  configureTorrentPorts(db.settings.torrentTcpPort, db.settings.torrentUdpPort);

  res.json({
    success: true,
    message: "تنظیمات مسیرها و پورت‌های تورنت با موفقیت ذخیره شدند.",
    settings: getClientSafeSettings(db.settings)
  });
});

app.get("/api/settings/auth-status", (req, res) => {
  const db = getMetadata();
  res.json({ success: true, isConfigured: db.settings.passwordVal !== "" });
});

app.get("/api/auth/session", (req, res) => {
  res.json({ success: true, authenticated: isAuthenticated(req) });
});

app.post("/api/auth/logout", (req, res) => {
  const token = getSessionToken(req);
  if (token) activeSessions.delete(token);
  clearSessionCookie(req, res);
  res.json({ success: true });
});

app.post("/api/settings/setup-password", (req, res) => {
  if (isRateLimited(req)) return res.status(429).json({ success: false, message: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره تلاش کنید." });
  const newPassword = String(req.body?.newPassword || "");
  const db = getMetadata();
  if (db.settings.passwordVal !== "") {
    return res.status(400).json({ success: false, message: "رمز عبور قبلا تنظیم شده است / Password already configured." });
  }
  if (newPassword.length < 8 || newPassword.length > 1024) {
    return res.status(400).json({ success: false, message: "رمز عبور باید حداقل ۸ کاراکتر داشته باشد / Password must be at least 8 characters." });
  }
  db.settings.passwordVal = hashPassword(newPassword);
  saveMetadata(db);
  const token = createSession(req, res);
  res.json({ success: true, token, message: "رمز عبور با موفقیت تنظیم شد / Password configured successfully." });
});

app.post("/api/settings/change-password", (req, res) => {
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  const db = getMetadata();
  const check = verifyPassword(currentPassword, db.settings.passwordVal || "");
  if (!check.valid) return res.status(400).json({ success: false, message: "رمز عبور فعلی نادرست است." });
  if (newPassword.length < 8 || newPassword.length > 1024) {
    return res.status(400).json({ success: false, message: "رمز عبور جدید باید حداقل ۸ کاراکتر داشته باشد." });
  }
  db.settings.passwordVal = hashPassword(newPassword);
  saveMetadata(db);
  activeSessions.clear();
  const token = createSession(req, res);
  res.json({ success: true, token, message: "رمز عبور با موفقیت به روز رسانی شد." });
});

app.post("/api/settings/verify-password", (req, res) => {
  if (isRateLimited(req)) return res.status(429).json({ success: false, message: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره تلاش کنید." });
  const password = String(req.body?.password || "");
  const db = getMetadata();
  const storedPassword = db.settings.passwordVal || "";
  if (!storedPassword) {
    return res.status(401).json({ success: false, message: "رمز عبور تنظیم نشده است. ابتدا رمز عبور را تنظیم کنید." });
  }
  const result = verifyPassword(password, storedPassword);
  if (!result.valid) return res.status(401).json({ success: false, message: "Unauthorized" });

  if (result.needsUpgrade) {
    db.settings.passwordVal = hashPassword(password);
    saveMetadata(db);
  }
  loginAttempts.delete(getAttemptKey(req));
  const token = createSession(req, res);
  res.json({ success: true, token });
});

// --- CLOUD STORAGE HANDLERS & HELPERS ---

const EXT_TO_MIME_MAP: Record<string, string> = {
  // Video
  "mp4": "video/mp4",
  "m4v": "video/mp4",
  "mkv": "video/x-matroska",
  "webm": "video/webm",
  "avi": "video/x-msvideo",
  "mov": "video/quicktime",
  "flv": "video/x-flv",
  "wmv": "video/x-ms-wmv",
  "ts": "video/mp2t",
  "m2ts": "video/mp2t",
  "3gp": "video/3gpp",
  "vob": "video/x-ms-vob",
  "mpg": "video/mpeg",
  "mpeg": "video/mpeg",
  "ogv": "video/ogg",
  // Audio
  "mp3": "audio/mpeg",
  "wav": "audio/wav",
  "ogg": "audio/ogg",
  "oga": "audio/ogg",
  "aac": "audio/aac",
  "flac": "audio/flac",
  "m4a": "audio/m4a",
  "m4b": "audio/m4b",
  "opus": "audio/opus",
  "wma": "audio/x-ms-wma",
  "aiff": "audio/x-aiff",
  "mid": "audio/midi",
  "midi": "audio/midi",
  "amr": "audio/amr",
  // Images
  "jpg": "image/jpeg",
  "jpeg": "image/jpeg",
  "png": "image/png",
  "gif": "image/gif",
  "webp": "image/webp",
  "svg": "image/svg+xml",
  "bmp": "image/bmp",
  "ico": "image/x-icon",
  "tif": "image/tiff",
  "tiff": "image/tiff",
  "avif": "image/avif",
  "heic": "image/heic",
  "psd": "image/vnd.adobe.photoshop",
  "raw": "image/x-dcraw",
  "cr2": "image/x-canon-cr2",
  "nef": "image/x-nikon-nef",
  // Documents & Text
  "pdf": "application/pdf",
  "doc": "application/msword",
  "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "xls": "application/vnd.ms-excel",
  "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "ppt": "application/vnd.ms-powerpoint",
  "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "odt": "application/vnd.oasis.opendocument.text",
  "ods": "application/vnd.oasis.opendocument.spreadsheet",
  "odp": "application/vnd.oasis.opendocument.presentation",
  "rtf": "application/rtf",
  "txt": "text/plain; charset=utf-8",
  "md": "text/markdown; charset=utf-8",
  "csv": "text/csv; charset=utf-8",
  "json": "application/json; charset=utf-8",
  "xml": "application/xml; charset=utf-8",
  "html": "text/html; charset=utf-8",
  "htm": "text/html; charset=utf-8",
  "epub": "application/epub+zip",
  "mobi": "application/x-mobipocket-ebook",
  "azw3": "application/vnd.amazon.ebook",
  // Windows Executables & Installers
  "exe": "application/x-msdownload",
  "msi": "application/x-msi",
  "msix": "application/msix",
  "appx": "application/appx",
  "bat": "application/x-bat",
  "cmd": "text/plain",
  "ps1": "text/plain",
  "vbs": "text/vbscript",
  "reg": "text/plain",
  "dll": "application/x-msdownload",
  "sys": "application/octet-stream",
  "cab": "application/vnd.ms-cab-compressed",
  "iso": "application/x-iso9660-image",
  "img": "application/octet-stream",
  "vhd": "application/octet-stream",
  "vhdx": "application/octet-stream",
  "wim": "application/x-ms-wim",
  // Android Packages
  "apk": "application/vnd.android.package-archive",
  "xapk": "application/vnd.android.package-archive",
  "apks": "application/vnd.android.package-archive",
  "aab": "application/octet-stream",
  "obb": "application/octet-stream",
  // macOS & iOS Packages
  "dmg": "application/x-apple-diskimage",
  "pkg": "application/x-newton-compatible-pkg",
  "app": "application/octet-stream",
  "ipa": "application/octet-stream",
  "dylib": "application/x-dylib",
  "kext": "application/octet-stream",
  // Linux & Unix Binaries & Packages
  "deb": "application/vnd.debian.binary-package",
  "rpm": "application/x-rpm",
  "appimage": "application/x-executable",
  "sh": "application/x-sh",
  "bin": "application/octet-stream",
  "run": "application/x-executable",
  "snap": "application/octet-stream",
  "flatpak": "application/octet-stream",
  // Archives & Compressed
  "zip": "application/zip",
  "rar": "application/x-rar-compressed",
  "7z": "application/x-7z-compressed",
  "tar": "application/x-tar",
  "gz": "application/gzip",
  "tgz": "application/gzip",
  "bz2": "application/x-bzip2",
  "tbz2": "application/x-bzip2",
  "xz": "application/x-xz",
  "txz": "application/x-xz",
  "zst": "application/zstd",
  "arj": "application/x-arj",
  "lzh": "application/x-lzh-compressed"
};

const MIME_TO_EXT_MAP: Record<string, string> = {
  "video/mp4": "mp4",
  "video/x-matroska": "mkv",
  "video/webm": "webm",
  "video/x-msvideo": "avi",
  "video/quicktime": "mov",
  "video/x-flv": "flv",
  "video/x-ms-wmv": "wmv",
  "video/mp2t": "ts",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/opus": "opus",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/x-icon": "ico",
  "image/avif": "avif",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "application/x-rar-compressed": "rar",
  "application/vnd.rar": "rar",
  "application/x-rar": "rar",
  "application/rar": "rar",
  "application/x-7z-compressed": "7z",
  "application/x-tar": "tar",
  "application/gzip": "gz",
  "application/x-gzip": "gz",
  "application/x-bzip2": "bz2",
  "application/x-xz": "xz",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/json": "json",
  "application/xml": "xml",
  "text/xml": "xml",
  "text/html": "html",
  "application/vnd.android.package-archive": "apk",
  "application/x-iso9660-image": "iso",
  "application/x-msdownload": "exe",
  "application/x-msi": "msi",
  "application/x-apple-diskimage": "dmg",
  "application/vnd.debian.binary-package": "deb",
  "application/x-rpm": "rpm"
};

function getContentTypeForFile(fileName: string, fileType?: string): string {
  const ext = path.extname(fileName).toLowerCase().replace(/^\./, "");
  if (EXT_TO_MIME_MAP[ext]) {
    return EXT_TO_MIME_MAP[ext];
  }
  if (fileType === "image") return "image/png";
  if (fileType === "video") return "video/mp4";
  if (fileType === "audio") return "audio/mpeg";
  if (fileType === "pdf") return "application/pdf";
  if (fileType === "document") return "application/pdf";
  if (fileType === "text") return "text/plain; charset=utf-8";
  if (fileType === "archive") return "application/zip";
  return "application/octet-stream";
}

function classifyFileType(ext: string, mime?: string): string {
  const cleanExt = ext.toLowerCase().replace(/^\./, "");
  if (["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "ico", "tif", "tiff", "avif", "heic", "psd", "raw", "cr2", "nef"].includes(cleanExt)) return "image";
  if (["mp4", "m4v", "mkv", "webm", "avi", "mov", "flv", "wmv", "ts", "m2ts", "3gp", "vob", "mpg", "mpeg", "ogv"].includes(cleanExt)) return "video";
  if (["mp3", "wav", "ogg", "oga", "aac", "flac", "m4a", "m4b", "opus", "wma", "aiff", "mid", "midi", "amr"].includes(cleanExt)) return "audio";
  if (["pdf"].includes(cleanExt)) return "pdf";
  if (["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "epub", "mobi", "azw3"].includes(cleanExt)) return "document";
  if (["txt", "md", "csv", "json", "xml", "html", "htm", "log", "js", "ts", "py", "sh", "c", "cpp", "java", "sql", "yaml", "yml", "ini", "env"].includes(cleanExt)) return "text";
  if (["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "tbz2", "xz", "txz", "zst", "iso", "dmg", "apk", "xapk", "apks", "aab", "obb", "exe", "msi", "msix", "appx", "bat", "cmd", "ps1", "vbs", "reg", "dll", "sys", "cab", "img", "vhd", "vhdx", "wim", "pkg", "app", "ipa", "dylib", "kext", "deb", "rpm", "appimage", "bin", "run", "snap", "flatpak", "arj", "lzh"].includes(cleanExt)) return "archive";
  
  if (mime) {
    const cleanMime = mime.toLowerCase();
    if (cleanMime.startsWith("image/")) return "image";
    if (cleanMime.startsWith("video/")) return "video";
    if (cleanMime.startsWith("audio/")) return "audio";
    if (cleanMime.startsWith("audio/")) return "audio";
    if (cleanMime === "application/pdf") return "pdf";
    if (cleanMime.includes("document") || cleanMime.includes("excel") || cleanMime.includes("word") || cleanMime.includes("powerpoint")) return "document";
    if (cleanMime.startsWith("text/")) return "text";
    if (cleanMime.includes("zip") || cleanMime.includes("compressed") || cleanMime.includes("tar") || cleanMime.includes("archive") || cleanMime.includes("rar") || cleanMime.includes("executable") || cleanMime.includes("package") || cleanMime.includes("octet-stream")) return "archive";
  }
  return "raw";
}

function formatBytesServer(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(1) + " " + sizes[i];
}

async function testGoogleDrive(cfg: CloudStorageSettings, lang = "en") {
  const isEn = lang === "en";
  if (!cfg.gdriveClientId?.trim() || !cfg.gdriveClientSecret?.trim() || !cfg.gdriveRefreshToken?.trim()) {
    throw new Error(
      isEn
        ? "Please enter Google Drive Client ID, Client Secret, and Refresh Token."
        : "لطفاً Client ID، Client Secret و Refresh Token گوگل درایو را به طور کامل وارد کنید."
    );
  }
  const oauth2Client = new google.auth.OAuth2(
    cfg.gdriveClientId.trim(),
    cfg.gdriveClientSecret.trim(),
    "https://developers.google.com/oauthplayground"
  );
  oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
  const drive = google.drive({ version: "v3", auth: oauth2Client });
  
  try {
    const about = await drive.about.get({
      fields: "user(displayName, emailAddress), storageQuota(limit, usage, usageInDrive)"
    });

    const user = about.data.user;
    const quota = about.data.storageQuota;
    const totalBytes = quota?.limit ? parseInt(quota.limit, 10) : 0;
    const accountUsage = quota?.usage ? parseInt(quota.usage, 10) : 0;

    let effectiveUsedBytes = accountUsage;
    let folderFileCount = 0;
    let details = "";

    if (cfg.gdriveFolderId?.trim()) {
      try {
        const resolvedFolderId = await resolveGoogleDriveFolderId(drive, cfg.gdriveFolderId);
        try {
          const listRes = await Promise.race([
            drive.files.list({
              q: `'${resolvedFolderId}' in parents and trashed = false`,
              fields: "files(id, name, size)",
              pageSize: 1000
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Drive list timeout")), 6000))
          ]) as any;
          if (listRes.data?.files && Array.isArray(listRes.data.files)) {
            folderFileCount = listRes.data.files.length;
            effectiveUsedBytes = listRes.data.files.reduce((sum: number, f: any) => sum + parseInt(f.size || "0", 10), 0);
          }
        } catch (lErr) {}

        details = isEn
          ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"} (${folderFileCount} files in "${cfg.gdriveFolderId.trim()}")`
          : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "نامحدود"} (${folderFileCount} فایل در پوشه "${cfg.gdriveFolderId.trim()}")`;
      } catch (fErr: any) {
        details = isEn
          ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"}`
          : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "نامحدود"}`;
      }
    } else {
      details = isEn
        ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"}`
        : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "نامحدود"}`;
    }

    return {
      service: "gdrive" as StorageTarget,
      connected: true,
      isEnabled: true,
      accountName: user?.displayName ? `${user.displayName} (${user.emailAddress})` : (user?.emailAddress || "Google Drive Connected"),
      usedBytes: effectiveUsedBytes,
      totalBytes: totalBytes || 0,
      unlimited: !totalBytes || totalBytes <= 0,
      details: details || (isEn ? "Successfully connected to Google Drive." : "اتصال با موفقیت به Google Drive برقرار شد.")
    };
  } catch (err: any) {
    console.error("[Google Drive Test Error]", err);
    if (err.message?.includes("invalid_grant") || err.response?.data?.error === "invalid_grant") {
      throw new Error(
        isEn
          ? "Error invalid_grant: The Refresh Token has expired or is invalid. Please generate a new Refresh Token via Google OAuth Playground, or ensure your Client ID and Client Secret match the ones used during token generation."
          : "خطای invalid_grant: توکن Refresh Token منقضی یا نامعتبر است. لطفاً مجدداً از طریق OAuth Playground توکن تازه دریافت کنید یا مطمئن شوید Client ID و Client Secret دقیقاً همان مقادیری است که در ساخت توکن استفاده شده است."
      );
    }
    throw err;
  }
}

async function testBackblaze(cfg: CloudStorageSettings, lang = "en") {
  const isEn = lang === "en";
  if (!cfg.backblazeKeyId?.trim() || !cfg.backblazeAppKey?.trim() || !cfg.backblazeBucketName?.trim()) {
    throw new Error(
      isEn
        ? "Please enter Key ID, Application Key, and Bucket Name."
        : "لطفاً Key ID (یا keyID)، Application Key و نام باکت (Bucket Name) را وارد کنید."
    );
  }
  let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
  endpoint = endpoint.replace(/^https?:\/\//, "");

  const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  const region = regionMatch ? regionMatch[1] : "us-west-004";

  const s3 = new S3Client({
    endpoint: `https://${endpoint}`,
    region,
    credentials: {
      accessKeyId: cfg.backblazeKeyId.trim(),
      secretAccessKey: cfg.backblazeAppKey.trim()
    },
    forcePathStyle: true
  });

  let usedBytes = 0;
  let fileCount = 0;
  let isTruncated = true;
  let continuationToken: string | undefined = undefined;

  while (isTruncated) {
    const listRes: any = await s3.send(new ListObjectsV2Command({
      Bucket: cfg.backblazeBucketName.trim(),
      MaxKeys: 1000,
      ContinuationToken: continuationToken
    }));

    if (listRes.Contents) {
      fileCount += listRes.Contents.length;
      for (const item of listRes.Contents) {
        if (item.Size) usedBytes += item.Size;
      }
    }

    isTruncated = !!listRes.IsTruncated;
    continuationToken = listRes.NextContinuationToken;
  }

  // Backblaze B2 10 GB free tier
  const freeTierBytes = 10 * 1024 * 1024 * 1024;
  const totalBytes = Math.max(freeTierBytes, usedBytes);

  return {
    service: "backblaze" as StorageTarget,
    connected: true,
    isEnabled: true,
    accountName: `Bucket: ${cfg.backblazeBucketName.trim()}`,
    usedBytes,
    totalBytes: freeTierBytes,
    unlimited: false,
    details: isEn
      ? `Connected to Backblaze B2 (S3) • Region: ${region} • ${fileCount} objects in bucket.`
      : `اتصال با موفقیت به S3 Backblaze B2 برقرار شد • منطقه: ${region} • تعداد ${fileCount} فایل در باکت.`
  };
}

async function testKoofr(cfg: CloudStorageSettings, lang = "en") {
  const isEn = lang === "en";
  const username = cfg.koofrUsername?.trim();
  const password = (cfg.koofrAppPassword || (cfg as any).koofrPassword)?.trim();
  const endpoint = (cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");

  if (!username || !password) {
    throw new Error(
      isEn
        ? "Please enter your Koofr username and App Password."
        : "لطفاً نام کاربری (ایمیل) و رمز عبور اپلیکیشن Koofr را وارد کنید."
    );
  }

  const authHeader = "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
  const propfindXml = `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:">
  <D:prop>
    <D:quota-available-bytes/>
    <D:quota-used-bytes/>
    <D:displayname/>
  </D:prop>
</D:propfind>`;

  const response = await fetch(endpoint, {
    method: "PROPFIND",
    headers: {
      Authorization: authHeader,
      Depth: "0",
      "Content-Type": "application/xml; charset=utf-8",
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: propfindXml
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        isEn
          ? "Invalid Koofr credentials. (HTTP 401 Unauthorized)"
          : "اطلاعات احراز هویت Koofr نامعتبر است (خطای ۴۰۱ دسترسی غیرمجاز)."
      );
    }
    throw new Error(`Koofr WebDAV Error: HTTP ${response.status}`);
  }

  const xmlText = await response.text();
  let usedBytes = 0;
  let availableBytes = 0;

  const usedMatch = xmlText.match(/<(?:\w+:)?quota-used-bytes[^>]*>(\d+)<\/(?:\w+:)?quota-used-bytes>/i);
  if (usedMatch && usedMatch[1]) {
    usedBytes = parseInt(usedMatch[1], 10) || 0;
  }

  const availMatch = xmlText.match(/<(?:\w+:)?quota-available-bytes[^>]*>(\d+)<\/(?:\w+:)?quota-available-bytes>/i);
  if (availMatch && availMatch[1]) {
    availableBytes = parseInt(availMatch[1], 10) || 0;
  }

  const totalBytes = (usedBytes + availableBytes) > 0 ? (usedBytes + availableBytes) : (10 * 1024 * 1024 * 1024);
  const usagePercent = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;

  return {
    service: "koofr" as StorageTarget,
    connected: true,
    isEnabled: true,
    accountName: username,
    usedBytes,
    totalBytes,
    usagePercent,
    unlimited: false,
    details: isEn
      ? `Connected as ${username} • Used: ${formatBytesServer(usedBytes)} / ${formatBytesServer(totalBytes)} (${usagePercent}%) • WebDAV`
      : `متصل به عنوان ${username} • مصرف: ${formatBytesServer(usedBytes)} از ${formatBytesServer(totalBytes)} (${usagePercent}%) • پروتکل WebDAV`
  };
}

async function testGitHub(cfg: CloudStorageSettings, mode: "public" | "private", lang = "en") {
  const isEn = lang === "en";
  const token = (mode === "public" ? cfg.githubPublicToken?.trim() : cfg.githubPrivateToken?.trim()) || cfg.githubToken?.trim();
  const repo = (mode === "public" ? cfg.githubPublicRepo?.trim() : cfg.githubPrivateRepo?.trim()) || cfg.githubRepo?.trim();
  const releaseTag = ((mode === "public" ? cfg.githubPublicReleaseTag?.trim() : cfg.githubPrivateReleaseTag?.trim()) || cfg.githubReleaseTag?.trim() || "storage-v1").trim();

  if (!token || !repo) {
    throw new Error(
      isEn
        ? `Please enter GitHub ${mode === "public" ? "Public" : "Private"} Personal Access Token (PAT) and Repository (owner/repo).`
        : `لطفاً Personal Access Token (PAT) و نام مخزن (owner/repo) را برای گیت‌هاب ${mode === "public" ? "عمومی (Public)" : "خصوصی (Private)"} وارد کنید.`
    );
  }

  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };

  const repoRes = await fetch(`https://api.github.com/repos/${cleanRepo}`, { headers });
  if (!repoRes.ok) {
    if (repoRes.status === 401) {
      throw new Error(isEn ? "Invalid GitHub Personal Access Token (HTTP 401)." : "توکن GitHub Personal Access Token نامعتبر است (خطای ۴۰۱).");
    }
    if (repoRes.status === 404) {
      throw new Error(isEn ? `Repository "${cleanRepo}" not found or token has no access.` : `مخزن "${cleanRepo}" یافت نشد یا توکن دسترسی به آن را ندارد.`);
    }
    throw new Error(`GitHub API Error: HTTP ${repoRes.status}`);
  }

  const repoData = (await repoRes.json()) as any;
  const isPrivate = !!repoData.private;

  // Check or ensure release tag exists
  let releaseData: any = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(releaseTag)}`, { headers });
  if (relRes.ok) {
    releaseData = await relRes.json();
  } else if (relRes.status === 404) {
    // Attempt auto-create release tag
    try {
      const createRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          tag_name: releaseTag,
          name: `Storage Partition (${releaseTag})`,
          body: "Storage partition automatically created by Personal File Manager",
          draft: false,
          prerelease: false
        })
      });
      if (createRes.ok) {
        releaseData = await createRes.json();
      }
    } catch (e) {}
  }

  const assetCount = releaseData?.assets?.length || 0;
  const assetBytes = (releaseData?.assets || []).reduce((acc: number, a: any) => acc + (a.size || 0), 0);

  return {
    service: (mode === "public" ? "github_public" : "github_private") as StorageTarget,
    connected: true,
    isEnabled: true,
    accountName: `GitHub: ${cleanRepo} (${isPrivate ? "Private" : "Public"})`,
    usedBytes: assetBytes,
    totalBytes: 0,
    unlimited: true,
    details: isEn
      ? `Release: "${releaseTag}" • ${assetCount} assets • ${isPrivate ? "Private Proxy Stream" : "Public Direct CDN"}`
      : `ریلیز: "${releaseTag}" • تعداد ${assetCount} فایل • ${isPrivate ? "استریم اختصاصی امن" : "لینک مستقیم CDN"}`
  };
}

async function testHuggingFace(cfg: CloudStorageSettings, mode: "public" | "private", lang = "en") {
  const isEn = lang === "en";
  const token = (mode === "public" ? cfg.huggingfacePublicToken?.trim() : cfg.huggingfacePrivateToken?.trim()) || cfg.huggingfaceToken?.trim();
  const repo = (mode === "public" ? cfg.huggingfacePublicRepo?.trim() : cfg.huggingfacePrivateRepo?.trim()) || cfg.huggingfaceRepo?.trim();

  if (!token || !repo) {
    throw new Error(
      isEn
        ? `Please enter Hugging Face ${mode === "public" ? "Public" : "Private"} Write Token and Dataset Name (username/dataset).`
        : `لطفاً Access Token (دارای دسترسی Write) و نام دیتاست (username/dataset) را برای هاگینگ‌فیس ${mode === "public" ? "عمومی (Public)" : "خصوصی (Private)"} وارد کنید.`
    );
  }

  const { repoId: cleanRepo, repoType: initialType } = normalizeHuggingFaceRepo(repo, (cfg as any).huggingfaceRepoType);
  const headers = {
    Authorization: `Bearer ${token}`,
    "User-Agent": "PersonalFileManager/2.1.0"
  };

  const candidateTypes: Array<"dataset" | "model" | "space"> = Array.from(new Set([initialType, "dataset", "model", "space"]));
  let hfRes: Response | null = null;
  for (const rType of candidateTypes) {
    const endpointType = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
    const attempt = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}`, { headers });
    hfRes = attempt;
    if (attempt.ok || attempt.status === 401 || attempt.status === 403) break;
  }

  if (!hfRes || !hfRes.ok) {
    if (hfRes?.status === 401 || hfRes?.status === 403) {
      throw new Error(isEn ? "Invalid Hugging Face Token or unauthorized (HTTP 401/403)." : "توکن Hugging Face نامعتبر است یا دسترسی مجاز نیست (خطای ۴۰۱/۴۰۳).");
    }
    if (hfRes?.status === 404 || !hfRes) {
      throw new Error(isEn ? `Dataset "${cleanRepo}" not found. Please create it at huggingface.co/new-dataset` : `دیتاست "${cleanRepo}" یافت نشد. لطفاً ابتدا آن را در huggingface.co/new-dataset بسازید.`);
    }
    throw new Error(`Hugging Face API Error: HTTP ${hfRes.status}`);
  }

  const hfData = (await hfRes.json()) as any;
  const isPrivate = !!hfData.private;
  const author = hfData.author || cleanRepo.split("/")[0];

  return {
    service: (mode === "public" ? "huggingface_public" : "huggingface_private") as StorageTarget,
    connected: true,
    isEnabled: true,
    accountName: `HF: ${cleanRepo} (${isPrivate ? "Private" : "Public"})`,
    usedBytes: 0,
    totalBytes: 0,
    unlimited: true,
    details: isEn
      ? `Author: ${author} • Type: ${isPrivate ? "Private Dataset" : "Public Dataset"} • High Speed CDN`
      : `مالک: ${author} • وضعیت: ${isPrivate ? "دیتاست اختصاصی" : "دیتاست عمومی"} • پهنای باند بالا CDN`
  };
}

async function testTelegram(cfg: CloudStorageSettings, lang = "en", currentDb?: any) {
  const isEn = lang === "en";
  const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");

  // Calculate dynamic SUM(size) of all files stored in Telegram
  const db = currentDb || getMetadata();
  const telegramFiles = (db.files || []).filter((f: FileItem) =>
    (f.storageTarget === "telegram" || f.storage_provider === "telegram" || f.telegramMessageId || f.storageId === "telegram_default")
  );
  const telegramUsedBytes = telegramFiles.reduce((acc: number, f: FileItem) => acc + (f.size || 0), 0);

  if (mode === "bot") {
    if (!cfg.telegramBotToken?.trim()) {
      throw new Error(isEn ? "Please enter Telegram Bot Token." : "لطفاً توکن ربات تلگرام (Bot Token) را وارد کنید.");
    }

    const meRes = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/getMe`);
    const meData = await meRes.json() as any;

    if (!meData.ok) {
      throw new Error(meData.description || (isEn ? "Invalid Telegram Bot Token." : "توکن ربات تلگرام نامعتبر است."));
    }

    const botUser = meData.result;
    let chatDetails = isEn ? "Bot active" : "ربات فعال است";

    if (cfg.telegramChatId?.trim()) {
      try {
        const chatRes = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/getChat?chat_id=${encodeURIComponent(cfg.telegramChatId.trim())}`);
        const chatData = await chatRes.json() as any;
        if (chatData.ok) {
          const chatTitle = chatData.result.title || chatData.result.username || cfg.telegramChatId;
          chatDetails = isEn ? `Destination: "${chatTitle}"` : `کانال/گروه مقصد: "${chatTitle}"`;
        }
      } catch (e: any) {}
    }

    return {
      service: "telegram" as StorageTarget,
      connected: true,
      isEnabled: true,
      accountName: `@${botUser.username} (${botUser.first_name || "Bot"})`,
      usedBytes: telegramUsedBytes,
      remoteUploadedBytes: telegramUsedBytes,
      totalBytes: 0,
      unlimited: true,
      details: isEn
        ? `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} files) • ${chatDetails}`
        : `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} فایل) • ${chatDetails}`
    };
  } else {
    if (!cfg.telegramSessionString?.trim()) {
      throw new Error(
        isEn
          ? "Please log in via phone number or enter Session String."
          : "لطفاً ابتدا از طریق دکمه «ورود با شماره موبایل»، نشست خود را متصل نمایید یا Session String را وارد کنید."
      );
    }
    return {
      service: "telegram" as StorageTarget,
      connected: true,
      isEnabled: true,
      accountName: isEn ? `Telegram MTProto (API ID: ${cfg.telegramApiId || "Verified"})` : `اکانت تلگرام (API ID: ${cfg.telegramApiId || "تایید شده"})`,
      usedBytes: telegramUsedBytes,
      remoteUploadedBytes: telegramUsedBytes,
      totalBytes: 0,
      unlimited: true,
      details: isEn
        ? `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} files)`
        : `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} فایل)`
    };
  }
}

async function calculateAllCloudQuotas(db: any, lang = "en", force = false): Promise<Record<string, CloudStorageQuota>> {
  const cfg = db.settings?.cloud || {};
  const currentLang = lang || db.settings?.language || "en";
  const result: Record<string, CloudStorageQuota> = {};

  // 1. Google Drive
  if (cfg.gdriveEnabled && cfg.gdriveClientId?.trim() && cfg.gdriveClientSecret?.trim() && cfg.gdriveRefreshToken?.trim()) {
    try {
      result.gdrive = await testGoogleDrive(cfg, currentLang);
    } catch (err: any) {
      result.gdrive = {
        service: "gdrive",
        connected: false,
        isEnabled: true,
        error: err.message || "Google Drive connection failed."
      };
    }
  } else {
    result.gdrive = {
      service: "gdrive",
      connected: false,
      isEnabled: false,
      error: cfg.gdriveEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 2. Backblaze B2
  if (cfg.backblazeEnabled && cfg.backblazeKeyId?.trim() && cfg.backblazeAppKey?.trim() && cfg.backblazeBucketName?.trim()) {
    try {
      result.backblaze = await testBackblaze(cfg, currentLang);
    } catch (err: any) {
      result.backblaze = {
        service: "backblaze",
        connected: false,
        isEnabled: true,
        error: err.message || "Backblaze B2 connection failed."
      };
    }
  } else {
    result.backblaze = {
      service: "backblaze",
      connected: false,
      isEnabled: false,
      error: cfg.backblazeEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 3. Telegram
  const hasTgCreds = (cfg.telegramMode === "user" && cfg.telegramSessionString?.trim()) ||
                     (cfg.telegramMode !== "user" && cfg.telegramBotToken?.trim());
  if (cfg.telegramEnabled && hasTgCreds) {
    try {
      result.telegram = await testTelegram(cfg, currentLang, db);
    } catch (err: any) {
      result.telegram = {
        service: "telegram",
        connected: false,
        isEnabled: true,
        error: err.message || "Telegram connection failed."
      };
    }
  } else {
    result.telegram = {
      service: "telegram",
      connected: false,
      isEnabled: false,
      error: cfg.telegramEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 4. Koofr (WebDAV)
  if (cfg.koofrEnabled && cfg.koofrUsername?.trim() && (cfg.koofrAppPassword?.trim() || (cfg as any).koofrPassword?.trim())) {
    try {
      result.koofr = await testKoofr(cfg, currentLang);
    } catch (err: any) {
      result.koofr = {
        service: "koofr",
        connected: false,
        isEnabled: true,
        error: err.message || "Koofr connection failed."
      };
    }
  } else {
    result.koofr = {
      service: "koofr",
      connected: false,
      isEnabled: false,
      error: cfg.koofrEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 5. GitHub Public
  const hasGhPub = (cfg.githubPublicToken?.trim() || cfg.githubToken?.trim()) && (cfg.githubPublicRepo?.trim() || cfg.githubRepo?.trim());
  if (cfg.githubPublicEnabled && hasGhPub) {
    try {
      result.github_public = await testGitHub(cfg, "public", currentLang);
    } catch (err: any) {
      result.github_public = {
        service: "github_public",
        connected: false,
        isEnabled: true,
        error: err.message || "GitHub Public connection failed."
      };
    }
  } else {
    result.github_public = {
      service: "github_public",
      connected: false,
      isEnabled: false,
      error: cfg.githubPublicEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 6. GitHub Private
  const hasGhPriv = cfg.githubPrivateToken?.trim() && cfg.githubPrivateRepo?.trim();
  if (cfg.githubPrivateEnabled && hasGhPriv) {
    try {
      result.github_private = await testGitHub(cfg, "private", currentLang);
    } catch (err: any) {
      result.github_private = {
        service: "github_private",
        connected: false,
        isEnabled: true,
        error: err.message || "GitHub Private connection failed."
      };
    }
  } else {
    result.github_private = {
      service: "github_private",
      connected: false,
      isEnabled: false,
      error: cfg.githubPrivateEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 7. Hugging Face Public
  const hasHfPub = (cfg.huggingfacePublicToken?.trim() || cfg.huggingfaceToken?.trim()) && (cfg.huggingfacePublicRepo?.trim() || cfg.huggingfaceRepo?.trim());
  if (cfg.huggingfacePublicEnabled && hasHfPub) {
    try {
      result.huggingface_public = await testHuggingFace(cfg, "public", currentLang);
    } catch (err: any) {
      result.huggingface_public = {
        service: "huggingface_public",
        connected: false,
        isEnabled: true,
        error: err.message || "Hugging Face Public connection failed."
      };
    }
  } else {
    result.huggingface_public = {
      service: "huggingface_public",
      connected: false,
      isEnabled: false,
      error: cfg.huggingfacePublicEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  // 8. Hugging Face Private
  const hasHfPriv = cfg.huggingfacePrivateToken?.trim() && cfg.huggingfacePrivateRepo?.trim();
  if (cfg.huggingfacePrivateEnabled && hasHfPriv) {
    try {
      result.huggingface_private = await testHuggingFace(cfg, "private", currentLang);
    } catch (err: any) {
      result.huggingface_private = {
        service: "huggingface_private",
        connected: false,
        isEnabled: true,
        error: err.message || "Hugging Face Private connection failed."
      };
    }
  } else {
    result.huggingface_private = {
      service: "huggingface_private",
      connected: false,
      isEnabled: false,
      error: cfg.huggingfacePrivateEnabled ? "Credentials incomplete" : "Disabled"
    };
  }

  return result;
}

function triggerBackgroundQuotaRecalculate() {
  setTimeout(async () => {
    try {
      const curDb = getMetadata();
      const quotas = await calculateAllCloudQuotas(curDb, curDb.settings?.language || "en", true);
      curDb.settings.cloudQuotas = quotas;
      saveMetadata(curDb);
    } catch (e) {
      console.error("[Background Quota Recalculate Error]", e);
    }
  }, 100);
}

// 0.4. Google Drive Folder Resolver (Find by name or ID, or create folder automatically)
async function resolveGoogleDriveFolderId(drive: any, folderInput?: string): Promise<string> {
  if (!folderInput || !folderInput.trim() || folderInput.trim().toLowerCase() === "root") {
    return "root";
  }
  const input = folderInput.trim();

  try {
    // 1. Search for existing folder by name (mimeType = 'application/vnd.google-apps.folder' and name = 'FolderName' and trashed = false)
    const escapedName = input.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapedName}' and trashed = false`;
    const searchRes = await drive.files.list({
      q: query,
      fields: "files(id, name, mimeType)",
      spaces: "drive"
    });

    if (searchRes.data.files && searchRes.data.files.length > 0) {
      const foundFolder = searchRes.data.files[0];
      console.log(`[GDrive Folder Resolver] Found existing folder "${foundFolder.name}" with ID: ${foundFolder.id}`);
      return foundFolder.id;
    }

    // 2. If not found by name, check if the input is already a valid existing Folder ID in Google Drive
    try {
      const getRes = await drive.files.get({
        fileId: input,
        fields: "id, name, mimeType, trashed"
      });
      if (getRes.data && getRes.data.mimeType === "application/vnd.google-apps.folder" && !getRes.data.trashed) {
        console.log(`[GDrive Folder Resolver] Valid folder ID found: ${getRes.data.id} ("${getRes.data.name}")`);
        return getRes.data.id;
      }
    } catch (idErr) {
      // Not a folder ID, proceed to create
    }

    // 3. Folder does not exist: Create new folder with the given name in root
    console.log(`[GDrive Folder Resolver] Folder "${input}" not found in Drive. Creating new folder automatically...`);
    const createFolderRes = await drive.files.create({
      requestBody: {
        name: input,
        mimeType: "application/vnd.google-apps.folder",
        parents: ["root"]
      },
      fields: "id, name"
    });

    console.log(`[GDrive Folder Resolver] Successfully created new Google Drive folder "${input}" with ID: ${createFolderRes.data.id}`);
    return createFolderRes.data.id || "root";
  } catch (err: any) {
    console.error(`[GDrive Folder Resolver Error] Could not resolve folder "${input}", using root fallback:`, err);
    return "root";
  }
}

// 0.45. Delete Sync: Remove file from all connected cloud storages
async function deleteFromCloudStorage(file: FileItem, cfg: CloudStorageSettings): Promise<{ success: boolean; error?: string }> {
  const target = file.storageTarget || file.storage_provider;
  if (!target || target === "local") {
    // If it has telegram message info or cloud ref, do not ignore
    if (!file.telegramMessageId && !file.filePath?.startsWith("telegram_") && !file.cloudRef?.startsWith("telegram_") && !file.storageId) {
      return { success: true };
    }
  }

  console.log(`[Cloud Delete Sync] Initiating deletion of "${file.name}" (id: ${file.id}, target: ${target}, storageId: ${file.storageId})...`);

  try {
    // 1. Check if file belongs to a SQLite storage instance
    const allDbStorages = await getAllStorages();
    let matchedStorage = null;

    if (file.storageId) {
      matchedStorage = allDbStorages.find(s => s.id === file.storageId) || null;
    }
    if (!matchedStorage && file.storageTarget) {
      matchedStorage = allDbStorages.find(s => s.id === file.storageTarget) || null;
    }
    if (!matchedStorage && file.storage_provider) {
      matchedStorage = allDbStorages.find(s => s.id === file.storage_provider) || null;
    }
    if (!matchedStorage && file.parentId && file.parentId.startsWith("instance-folder-")) {
      const instanceId = file.parentId.replace("instance-folder-", "");
      matchedStorage = allDbStorages.find(s => s.id === instanceId) || null;
    }

    if (matchedStorage) {
      console.log(`[Cloud Delete Sync] Routing delete to storage instance "${matchedStorage.label}" (${matchedStorage.provider})...`);
      const driverRes = await deleteFromStorageInstance(matchedStorage, file);
      if (driverRes.success) {
        console.log(`[Cloud Delete Sync] Successfully deleted from storage instance "${matchedStorage.label}".`);
      }
      return driverRes;
    }

    // 2. Telegram Storage File Check (covers all formats & legacy)
    const isTelegramFile = 
      target === "telegram" || 
      file.telegramMessageId != null || 
      (typeof file.filePath === "string" && file.filePath.startsWith("telegram_")) || 
      (typeof file.cloudRef === "string" && file.cloudRef.startsWith("telegram_")) || 
      (typeof file.id === "string" && file.id.startsWith("telegram-mtproto-")) ||
      false;

    if (isTelegramFile) {
      console.log(`[Telegram Delete Sync] Processing Telegram file deletion for "${file.name}"...`);
      // Try active telegram instances
      const tgStorages = allDbStorages.filter(s => s.provider === "telegram" && s.is_active !== false);
      for (const tgStorage of tgStorages) {
        try {
          await deleteWithTelegram(tgStorage, file);
        } catch (tgErr: any) {
          console.warn(`[Telegram Delete Sync Warning on ${tgStorage.label}]`, tgErr.message);
        }
      }

      // Also check legacy Telegram config
      let msgId = file.telegramMessageId;
      if (!msgId && file.cloudRef && typeof file.cloudRef === "string") {
        if (file.cloudRef.startsWith("tg_msg_")) {
          msgId = parseInt(file.cloudRef.replace("tg_msg_", ""), 10);
        } else if (file.cloudRef.startsWith("telegram_")) {
          const parts = file.cloudRef.split("_");
          const parsed = parseInt(parts[parts.length - 1], 10);
          if (!isNaN(parsed)) msgId = parsed;
        }
      }
      if (!msgId && file.filePath && typeof file.filePath === "string" && file.filePath.startsWith("telegram_")) {
        const parts = file.filePath.split("_");
        const parsed = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(parsed)) msgId = parsed;
      }
      if (!msgId && file.id && typeof file.id === "string") {
        if (file.id.startsWith("telegram-mtproto-") || file.id.startsWith("tg-")) {
          const parts = file.id.split("-");
          const parsed = parseInt(parts[parts.length - 1], 10);
          if (!isNaN(parsed)) msgId = parsed;
        }
      }
      if (!msgId && file.cloudFileId && !isNaN(Number(file.cloudFileId))) {
        msgId = parseInt(file.cloudFileId, 10);
      }

      const chatId = file.telegramChatId || cfg.telegramChatId;

      if (msgId) {
        if (cfg.telegramBotToken && chatId) {
          try {
            console.log(`[Telegram Delete Sync] Deleting message ${msgId} from chat ${chatId} via Bot API (legacy)...`);
            const res = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/deleteMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId.trim(),
                message_id: msgId
              })
            });
            const data = await res.json() as any;
            console.log(`[Telegram Delete Sync] Bot API delete response:`, data);
          } catch (botErr: any) {
            console.warn(`[Telegram Delete Sync Bot Warning]`, botErr.message);
          }
        }

        if (cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
          try {
            console.log(`[Telegram Delete Sync] Deleting message ${msgId} via MTProto (legacy)...`);
            const session = new StringSession(cfg.telegramSessionString.trim());
            const client = new TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
            await client.connect();
            try {
              const peer = (chatId && chatId.trim()) ? chatId.trim() : (cfg.telegramChatId ? cfg.telegramChatId.trim() : "me");
              await client.deleteMessages(peer, [msgId], { revoke: true });
              console.log(`[Telegram Delete Sync] MTProto deletion completed.`);
            } finally {
              await client.disconnect();
            }
          } catch (mtErr: any) {
            console.error(`[Telegram Delete Sync MTProto Error]`, mtErr.message || mtErr);
          }
        }
      }
      return { success: true };
    }

    // 3. Google Drive Legacy
    if (target === "gdrive") {
      const fileId = file.cloudFileId || file.cloudRef;
      if (fileId && cfg.gdriveClientId && cfg.gdriveClientSecret && cfg.gdriveRefreshToken) {
        const oauth2Client = new google.auth.OAuth2(
          cfg.gdriveClientId.trim(),
          cfg.gdriveClientSecret.trim(),
          "https://developers.google.com/oauthplayground"
        );
        oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
        const drive = google.drive({ version: "v3", auth: oauth2Client });
        console.log(`[GDrive Delete Sync] Deleting file ${fileId} from Google Drive...`);
        await drive.files.delete({ fileId });
        console.log(`[GDrive Delete Sync] Successfully deleted file ${fileId} from Google Drive.`);
      }
    } else if (target === "backblaze") {
      const key = file.cloudKey || file.name;
      if (cfg.backblazeKeyId && cfg.backblazeAppKey && cfg.backblazeBucketName) {
        let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
        if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
          endpoint = `https://${endpoint}`;
        }
        const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
        const region = regionMatch ? regionMatch[1] : "us-west-004";

        const s3 = new S3Client({
          endpoint,
          region,
          credentials: {
            accessKeyId: cfg.backblazeKeyId.trim(),
            secretAccessKey: cfg.backblazeAppKey.trim()
          },
          forcePathStyle: true
        });

        console.log(`[Backblaze Delete Sync] Querying all object versions and delete markers for "${key}" in bucket ${cfg.backblazeBucketName}...`);
        
        try {
          const versionsRes = await s3.send(new ListObjectVersionsCommand({
            Bucket: cfg.backblazeBucketName.trim(),
            Prefix: key
          }));

          const objectsToDelete: { Key: string; VersionId: string }[] = [];

          if (versionsRes.Versions) {
            for (const v of versionsRes.Versions) {
              if (v.Key === key && v.VersionId) {
                objectsToDelete.push({ Key: v.Key, VersionId: v.VersionId });
              }
            }
          }

          if (versionsRes.DeleteMarkers) {
            for (const dm of versionsRes.DeleteMarkers) {
              if (dm.Key === key && dm.VersionId) {
                objectsToDelete.push({ Key: dm.Key, VersionId: dm.VersionId });
              }
            }
          }

          if (objectsToDelete.length > 0) {
            console.log(`[Backblaze Delete Sync] Hard-deleting ${objectsToDelete.length} versions/markers for "${key}"...`);
            await s3.send(new DeleteObjectsCommand({
              Bucket: cfg.backblazeBucketName.trim(),
              Delete: {
                Objects: objectsToDelete,
                Quiet: true
              }
            }));
            console.log(`[Backblaze Delete Sync] Successfully permanently purged all versions of "${key}".`);
          } else {
            await s3.send(new DeleteObjectCommand({
              Bucket: cfg.backblazeBucketName.trim(),
              Key: key
            }));
            console.log(`[Backblaze Delete Sync] Deleted single instance of "${key}" from Backblaze B2.`);
          }
        } catch (versionErr: any) {
          console.warn(`[Backblaze Delete Sync] Version lookup failed, falling back to simple DeleteObject:`, versionErr.message);
          await s3.send(new DeleteObjectCommand({
            Bucket: cfg.backblazeBucketName.trim(),
            Key: key
          }));
        }
      }
    } else if (target === "archive") {
      const identifier = file.cloudIdentifier || cfg.archiveIdentifier?.trim() || "my-personal-file-manager";
      const key = file.cloudKey || file.name;
      recordArchiveTombstone(identifier, key);
      if (cfg.archiveAccessKey && cfg.archiveSecretKey) {
        const deleteUrl = `https://s3.us.archive.org/${identifier}/${encodeURIComponent(key)}`;
        console.log(`[Archive.org Delete Sync] Deleting "${key}" from Archive.org identifier "${identifier}"...`);
        const res = await fetch(deleteUrl, {
          method: "DELETE",
          headers: {
            "authorization": `LOW ${cfg.archiveAccessKey.trim()}:${cfg.archiveSecretKey.trim()}`
          }
        });
        console.log(`[Archive.org Delete Sync] Archive.org delete response status: ${res.status}`);
      }
    }
    return { success: true };
  } catch (err: any) {
    console.error(`[Cloud Delete Sync Error on ${target}]:`, err);
    return { success: false, error: err.message };
  }
}

// 0.46. Cloud Storage Rename Sync Helper
async function renameFileOnCloudStorage(
  file: FileItem,
  newName: string,
  cfg: CloudStorageSettings
): Promise<{ success: boolean; error?: string }> {
  const target = file.storageTarget || file.storage_provider || (file.filePath?.startsWith("telegram://") ? "telegram" : undefined);
  if (!target || target === "local") return { success: true };

  try {
    if (target === "gdrive") {
      const fileId = file.cloudFileId || file.cloudRef;
      if (fileId && cfg.gdriveClientId && cfg.gdriveClientSecret && cfg.gdriveRefreshToken) {
        const oauth2Client = new google.auth.OAuth2(
          cfg.gdriveClientId.trim(),
          cfg.gdriveClientSecret.trim(),
          "https://developers.google.com/oauthplayground"
        );
        oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
        const drive = google.drive({ version: "v3", auth: oauth2Client });
        console.log(`[GDrive Rename] Renaming file ${fileId} in Google Drive to "${newName}"...`);
        await drive.files.update({
          fileId,
          requestBody: { name: newName }
        });
        console.log(`[GDrive Rename] Successfully renamed file in Google Drive.`);
      }
    } else if (target === "telegram") {
      let msgId = file.telegramMessageId;
      if (!msgId && file.cloudRef && typeof file.cloudRef === "string" && file.cloudRef.startsWith("tg_msg_")) {
        msgId = parseInt(file.cloudRef.replace("tg_msg_", ""), 10);
      }
      if (!msgId && file.id && typeof file.id === "string" && file.id.startsWith("tg-")) {
        const parts = file.id.split("-");
        const parsed = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(parsed)) msgId = parsed;
      }
      const chatId = file.telegramChatId || cfg.telegramChatId;

      // 1. Update caption via Bot API
      if (msgId && chatId && cfg.telegramBotToken) {
        console.log(`[Telegram Rename] Updating message caption for msg ${msgId} to "${newName}" via Bot API...`);
        await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/editMessageCaption`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId.trim(),
            message_id: msgId,
            caption: `File: ${newName}`
          })
        }).catch(e => console.warn("[Telegram Rename Caption Non-fatal]", e.message));
      }

      // 2. Update caption via MTProto User session (Saved Messages or peer)
      if (msgId && cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
        try {
          console.log(`[Telegram Rename] Updating message caption for msg ${msgId} to "${newName}" via MTProto...`);
          const session = new StringSession(cfg.telegramSessionString.trim());
          const client = new TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
          await client.connect();
          try {
            const peer = (chatId && chatId.trim()) ? chatId.trim() : (cfg.telegramChatId ? cfg.telegramChatId.trim() : "me");
            await client.editMessage(peer, {
              message: msgId,
              text: `File: ${newName}`
            });
            console.log(`[Telegram Rename] Successfully updated message caption in Telegram via MTProto.`);
          } finally {
            await client.disconnect();
          }
        } catch (mtErr: any) {
          console.warn(`[Telegram Rename MTProto Warning]`, mtErr.message || mtErr);
        }
      }
    } else if (target === "backblaze") {
      const oldKey = file.cloudKey || file.name;
      const oldDir = path.dirname(oldKey);
      const newKey = oldDir && oldDir !== "." ? `${oldDir}/${newName}` : newName;

      if (cfg.backblazeKeyId && cfg.backblazeAppKey && cfg.backblazeBucketName && oldKey !== newKey) {
        let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
        if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
          endpoint = `https://${endpoint}`;
        }
        const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
        const region = regionMatch ? regionMatch[1] : "us-west-004";

        const s3 = new S3Client({
          endpoint,
          region,
          credentials: {
            accessKeyId: cfg.backblazeKeyId.trim(),
            secretAccessKey: cfg.backblazeAppKey.trim()
          },
          forcePathStyle: true
        });

        console.log(`[Backblaze Rename] Copying "${oldKey}" to "${newKey}"...`);
        await s3.send(new CopyObjectCommand({
          Bucket: cfg.backblazeBucketName.trim(),
          CopySource: `${cfg.backblazeBucketName.trim()}/${encodeURIComponent(oldKey)}`,
          Key: newKey
        }));
        await s3.send(new DeleteObjectCommand({
          Bucket: cfg.backblazeBucketName.trim(),
          Key: oldKey
        }));
        file.cloudKey = newKey;
        console.log(`[Backblaze Rename] Successfully renamed in Backblaze B2.`);
      }
    } else if (target === "archive") {
      console.log(`[Archive.org Rename] Updated local display name for Archive file "${file.name}" to "${newName}".`);
    }
    return { success: true };
  } catch (err: any) {
    console.error(`[Cloud Rename Error on ${target}]:`, err);
    return { success: false, error: err.message };
  }
}

function createTrackedUploadStream(
  input: string | NodeJS.ReadableStream | Buffer,
  totalBytes: number,
  onProgress?: (loaded: number, total: number) => void
): Readable {
  const source: Readable = typeof input === "string"
    ? fs.createReadStream(input, { highWaterMark: 64 * 1024 })
    : Buffer.isBuffer(input)
      ? Readable.from([input])
      : input as Readable;
  let loaded = 0;
  const tracker = new Transform({
    transform(chunk, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      loaded += buffer.length;
      if (onProgress) {
        onProgress(totalBytes > 0 ? Math.min(loaded, totalBytes) : loaded, totalBytes > 0 ? totalBytes : 0);
      }
      callback(null, buffer);
    }
  });
  source.on("error", error => tracker.destroy(error));
  return source.pipe(tracker);
}

async function ensureKnownUploadSize(
  input: string | NodeJS.ReadableStream | Buffer,
  suppliedTotal?: number
): Promise<{ input: string | NodeJS.ReadableStream | Buffer; totalBytes: number }> {
  if (typeof input === "string") return { input, totalBytes: suppliedTotal || fs.statSync(input).size };
  if (Buffer.isBuffer(input)) return { input, totalBytes: suppliedTotal || input.length };
  if (suppliedTotal && suppliedTotal > 0) return { input, totalBytes: suppliedTotal };
  const chunks: Buffer[] = [];
  for await (const chunk of input as any) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const buffer = Buffer.concat(chunks);
  return { input: buffer, totalBytes: buffer.length };
}

async function uploadToKoofr(
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  cfg: CloudStorageSettings,
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ success: boolean; cloudRef?: string; cloudFileId?: string; cloudKey?: string; error?: string }> {
  const username = cfg.koofrUsername?.trim();
  const password = (cfg.koofrAppPassword || (cfg as any).koofrPassword)?.trim();
  const endpoint = (cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const subfolder = (cfg.koofrFolderPath || "").replace(/^\/+|\/+$/g, "");

  if (!username || !password) {
    throw new Error("Koofr username or App Password is missing.");
  }

  const normalized = await ensureKnownUploadSize(input, totalBytes);
  const bodyStream = createTrackedUploadStream(normalized.input, normalized.totalBytes, onProgress);
  const contentLength = normalized.totalBytes;

  const authHeader = "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
  const targetPath = subfolder ? `${subfolder}/${filename}` : filename;
  const encodedPath = targetPath.split("/").map(seg => encodeURIComponent(seg)).join("/");
  const uploadUrl = `${endpoint}/${encodedPath}`;

  console.log(`[Koofr Upload] Uploading "${filename}" (${contentLength} bytes) to ${uploadUrl}...`);

  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: authHeader,
      "Content-Type": mimeType || getContentTypeForFile(filename) || "application/octet-stream",
      ...(contentLength > 0 ? { "Content-Length": contentLength.toString() } : {}),
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: bodyStream as any,
    duplex: "half"
  } as any);

  if (!response.ok && response.status !== 201 && response.status !== 204 && response.status !== 200) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Koofr WebDAV upload failed (HTTP ${response.status}): ${errText}`);
  }

  console.log(`[Koofr Upload] Success! Target Path: ${targetPath}`);

  return {
    success: true,
    cloudRef: uploadUrl,
    cloudFileId: targetPath,
    cloudKey: targetPath
  };
}

async function uploadToGitHub(
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  cfg: CloudStorageSettings,
  mode: "public" | "private",
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ success: boolean; cloudRef?: string; cloudFileId?: string; cloudKey?: string; cloudIdentifier?: string; error?: string }> {
  const token = (mode === "public" ? cfg.githubPublicToken?.trim() : cfg.githubPrivateToken?.trim()) || cfg.githubToken?.trim();
  const repo = (mode === "public" ? cfg.githubPublicRepo?.trim() : cfg.githubPrivateRepo?.trim()) || cfg.githubRepo?.trim();
  const tag = ((mode === "public" ? cfg.githubPublicReleaseTag?.trim() : cfg.githubPrivateReleaseTag?.trim()) || cfg.githubReleaseTag?.trim() || "storage-v1").trim();

  if (!token || !repo) {
    throw new Error(`GitHub ${mode === "public" ? "Public" : "Private"} credentials (Token, Repo) are missing.`);
  }

  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };

  // 1. Get or create release
  let releaseId: number | null = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(tag)}`, { headers: ghHeaders });
  if (relRes.ok) {
    const relData = (await relRes.json()) as any;
    releaseId = relData.id;
  } else {
    // Auto-create release tag
    console.log(`[GitHub Upload] Release tag "${tag}" not found. Creating release...`);
    const createRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, {
      method: "POST",
      headers: { ...ghHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        tag_name: tag,
        name: `Storage Partition (${tag})`,
        body: "Automated storage partition generated by Personal File Manager",
        draft: false,
        prerelease: false
      })
    });
    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw new Error(`Failed to create release tag "${tag}" in repo "${cleanRepo}" (HTTP ${createRes.status}): ${errText}`);
    }
    const createData = (await createRes.json()) as any;
    releaseId = createData.id;
  }

  const normalized = await ensureKnownUploadSize(input, totalBytes);
  const contentLength = normalized.totalBytes;

  // Delete existing asset with the exact same name if any
  try {
    const assetsRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/${releaseId}/assets`, { headers: ghHeaders });
    if (assetsRes.ok) {
      const assets = (await assetsRes.json()) as any[];
      const existing = assets.find((a: any) => a.name === filename);
      if (existing) {
        console.log(`[GitHub Upload] Deleting older asset with same name: ${existing.id}...`);
        await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${existing.id}`, {
          method: "DELETE",
          headers: ghHeaders
        });
      }
    }
  } catch (e) {}

  const uploadEndpoint = `https://uploads.github.com/repos/${cleanRepo}/releases/${releaseId}/assets?name=${encodeURIComponent(filename)}`;
  console.log(`[GitHub Upload] Uploading asset "${filename}" (${contentLength} bytes) to GitHub release ${releaseId}...`);

  const uploadBody = createTrackedUploadStream(normalized.input, contentLength, onProgress);
  const uploadRes = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || getContentTypeForFile(filename) || "application/octet-stream",
      ...(contentLength > 0 ? { "Content-Length": contentLength.toString() } : {}),
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: uploadBody as any,
    duplex: "half"
  } as any);

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`GitHub asset upload failed (HTTP ${uploadRes.status}): ${errText}`);
  }

  const assetData = (await uploadRes.json()) as any;
  const assetId = assetData.id;
  const browserDownloadUrl = assetData.browser_download_url || `https://github.com/${cleanRepo}/releases/download/${tag}/${encodeURIComponent(filename)}`;

  console.log(`[GitHub Upload] Success! Asset ID: ${assetId}, URL: ${browserDownloadUrl}`);

  return {
    success: true,
    cloudRef: browserDownloadUrl,
    cloudFileId: String(assetId),
    cloudIdentifier: cleanRepo,
    cloudKey: filename
  };
}

async function uploadToHuggingFace(
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  cfg: CloudStorageSettings,
  mode: "public" | "private",
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ success: boolean; cloudRef?: string; cloudFileId?: string; cloudKey?: string; cloudIdentifier?: string; error?: string }> {
  const token = (mode === "public" ? cfg.huggingfacePublicToken?.trim() : cfg.huggingfacePrivateToken?.trim()) || cfg.huggingfaceToken?.trim();
  const repo = (mode === "public" ? cfg.huggingfacePublicRepo?.trim() : cfg.huggingfacePrivateRepo?.trim()) || cfg.huggingfaceRepo?.trim();

  if (!token || !repo) {
    throw new Error(`Hugging Face ${mode === "public" ? "Public" : "Private"} credentials (Token, Repo) are missing.`);
  }

  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo);

  let bodyBuffer: Buffer;
  if (typeof input === "string") {
    bodyBuffer = fs.readFileSync(input);
  } else if (Buffer.isBuffer(input)) {
    bodyBuffer = input;
  } else {
    const chunks: Buffer[] = [];
    for await (const chunk of input as any) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    bodyBuffer = Buffer.concat(chunks);
  }

  const contentLength = bodyBuffer.length || totalBytes || 0;
  onProgress?.(0, contentLength);
  console.log(`[Hugging Face Upload] Uploading "${filename}" (${contentLength} bytes) to Hugging Face ${repoType} "${cleanRepo}" via @huggingface/hub...`);

  const trackedFetch = createHuggingFaceTrackedFetch(contentLength, onProgress);

  try {
    await uploadFile({
      repo: {
        type: repoType,
        name: cleanRepo
      },
      accessToken: token,
      file: {
        path: filename,
        content: new Blob([bodyBuffer as any])
      },
      commitTitle: `Upload ${filename}`,
      commitDescription: `Uploaded via Personal File Manager`,
      fetch: trackedFetch
    });
    if (contentLength > 0) {
      onProgress?.(contentLength, contentLength);
    }
  } catch (err: any) {
    console.error("[Hugging Face Upload Error]", err);
    throw new Error(`Hugging Face upload failed: ${err?.message || String(err)}`);
  }

  const encodedPath = filename.split("/").map(seg => encodeURIComponent(seg)).join("/");
  const directCdnUrl = repoType === "model"
    ? `https://huggingface.co/${cleanRepo}/resolve/main/${encodedPath}`
    : repoType === "space"
      ? `https://huggingface.co/spaces/${cleanRepo}/resolve/main/${encodedPath}`
      : `https://huggingface.co/datasets/${cleanRepo}/resolve/main/${encodedPath}`;
  console.log(`[Hugging Face Upload] Success! CDN URL: ${directCdnUrl}`);

  return {
    success: true,
    cloudRef: directCdnUrl,
    cloudFileId: filename,
    cloudIdentifier: cleanRepo,
    cloudKey: filename
  };
}

// Direct stream uploader (Pass-through without intermediate disk writes)
async function streamToCloudStorage(
  inputStream: NodeJS.ReadableStream,
  filename: string,
  mimeType: string,
  totalBytes: number,
  target: string,
  cfg: CloudStorageSettings,
  onProgress?: (loaded: number, total?: number) => void,
  customFolderId?: string | null,
  customCaption?: string
): Promise<{ success: boolean; cloudRef?: string; cloudFileId?: string; cloudKey?: string; cloudIdentifier?: string; telegramMessageId?: number; telegramChatId?: string; error?: string }> {
  if (!target || target === "local") {
    return { success: true, cloudRef: "local" };
  }

  console.log(`[Cloud Stream Pipe] Starting direct pass-through stream of "${filename}" to ${target} (total: ${totalBytes} bytes)...`);

  try {
    if (target === "gdrive") {
      if (!cfg.gdriveClientId || !cfg.gdriveClientSecret || !cfg.gdriveRefreshToken) {
        throw new Error("Google Drive credentials missing.");
      }
      console.log(`[GDrive Stream] Initializing Google Drive stream upload for "${filename}"...`);
      const oauth2Client = new google.auth.OAuth2(
        cfg.gdriveClientId.trim(),
        cfg.gdriveClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
      const drive = google.drive({ version: "v3", auth: oauth2Client });

      let targetParentId = "root";
      if (customFolderId && customFolderId.startsWith("gdrive-folder-")) {
        targetParentId = customFolderId.replace("gdrive-folder-", "");
      } else if (customFolderId && customFolderId !== "null" && customFolderId !== "root" ) {
        targetParentId = customFolderId;
      } else if (cfg.gdriveFolderId?.trim()) {
        targetParentId = await resolveGoogleDriveFolderId(drive, cfg.gdriveFolderId);
      }

      const fileMetadata: any = {
        name: filename,
        parents: [targetParentId]
      };

      const trackedBody = createTrackedUploadStream(inputStream, totalBytes, onProgress);

      console.log(`[GDrive Stream] Uploading file with metadata:`, JSON.stringify(fileMetadata));
      const res = await drive.files.create({
        requestBody: fileMetadata,
        media: {
          mimeType: mimeType || getContentTypeForFile(filename),
          body: trackedBody
        },
        fields: "id, name, parents, webViewLink, size"
      });
      if (onProgress && totalBytes > 0) {
        onProgress(totalBytes, totalBytes);
      }

      console.log(`[GDrive Stream] Google Drive API response_data:`, JSON.stringify(res.data, null, 2));
      return {
        success: true,
        cloudRef: res.data.id || undefined,
        cloudFileId: res.data.id || undefined,
        cloudKey: filename
      };
    } else if (target === "backblaze") {
      if (!cfg.backblazeKeyId || !cfg.backblazeAppKey || !cfg.backblazeBucketName) {
        throw new Error("Backblaze B2 credentials missing.");
      }
      let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        endpoint = `https://${endpoint}`;
      }
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      const s3 = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: cfg.backblazeKeyId.trim(),
          secretAccessKey: cfg.backblazeAppKey.trim()
        },
        forcePathStyle: true
      });

      let b2Key = filename;
      if (customFolderId && customFolderId.startsWith("b2-folder-")) {
        const sub = customFolderId.replace(`b2-folder-${cfg.backblazeBucketName}-`, "").replace(/_/g, "/");
        b2Key = `${sub}/${filename}`;
      }

      console.log(`[Backblaze Stream] Uploading pass-through stream to bucket ${cfg.backblazeBucketName} (Key: ${b2Key})...`);
      const parallelUpload = new Upload({
        client: s3,
        params: {
          Bucket: cfg.backblazeBucketName.trim(),
          Key: b2Key,
          Body: inputStream as any,
          ContentType: mimeType || getContentTypeForFile(filename)
        }
      });

      parallelUpload.on("httpUploadProgress", (progress) => {
        if (progress.loaded !== undefined && onProgress) {
          onProgress(progress.loaded, progress.total || totalBytes || 0);
        }
      });

      await parallelUpload.done();
      console.log(`[Backblaze Stream] Completed upload for "${filename}" (Key: ${b2Key}).`);
      return {
        success: true,
        cloudRef: `b2_${cfg.backblazeBucketName}_${b2Key}`,
        cloudKey: b2Key
      };
    } else if (target === "koofr") {
      return await uploadToKoofr(inputStream, filename, mimeType, cfg, totalBytes, onProgress);
    } else if (target === "github_public" || (target === "github" && !cfg.githubIsPrivate)) {
      return await uploadToGitHub(inputStream, filename, mimeType, cfg, "public", totalBytes, onProgress);
    } else if (target === "github_private" || (target === "github" && cfg.githubIsPrivate)) {
      return await uploadToGitHub(inputStream, filename, mimeType, cfg, "private", totalBytes, onProgress);
    } else if (target === "huggingface_public" || (target === "huggingface" && !cfg.huggingfaceIsPrivate)) {
      return await uploadToHuggingFace(inputStream, filename, mimeType, cfg, "public", totalBytes, onProgress);
    } else if (target === "huggingface_private" || (target === "huggingface" && cfg.huggingfaceIsPrivate)) {
      return await uploadToHuggingFace(inputStream, filename, mimeType, cfg, "private", totalBytes, onProgress);
    } else if (target === "telegram") {
      const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");
      const captionText = (customCaption && customCaption.trim()) ? customCaption.trim() : filename;

      if (mode === "bot" && cfg.telegramBotToken && cfg.telegramChatId) {
        const tgData = await uploadTelegramBotMultipart({
          botToken: cfg.telegramBotToken.trim(),
          chatId: cfg.telegramChatId.trim(),
          caption: captionText,
          filename,
          mimeType,
          input: inputStream,
          totalBytes,
          onProgress
        });
        
        const docObj = tgData.result?.document || tgData.result?.video || tgData.result?.audio || (Array.isArray(tgData.result?.photo) ? tgData.result.photo[tgData.result.photo.length - 1] : null);
        const fileId = docObj?.file_id;

        console.log(`[Telegram Stream] Uploaded "${filename}" to Telegram via Bot! Message ID: ${tgData.result?.message_id}, File ID: ${fileId}`);
        return {
          success: true,
          cloudRef: `tg_msg_${tgData.result?.message_id}`,
          cloudFileId: fileId,
          telegramMessageId: tgData.result?.message_id,
          telegramChatId: cfg.telegramChatId,
          cloudKey: filename
        };
      } else if (cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
        // User Account (MTProto) Upload for Remote Downloads
        console.log(`[Telegram Stream] Uploading "${filename}" via MTProto user session to peer "${cfg.telegramChatId || 'me'}"...`);
        
        const tempFolder = path.join(UPLOADS_DIR, `tg_stream_${Date.now()}_${Math.round(Math.random() * 10000)}`);
        if (!fs.existsSync(tempFolder)) {
          fs.mkdirSync(tempFolder, { recursive: true });
        }
        const tempPath = path.join(tempFolder, filename);
        const fileWriteStream = fs.createWriteStream(tempPath);
        
        await new Promise<void>((resolve, reject) => {
          inputStream.pipe(fileWriteStream);
          fileWriteStream.on("finish", () => resolve());
          fileWriteStream.on("error", (err) => reject(err));
          inputStream.on("error", (err) => reject(err));
        });

        const tempFileSize = fs.existsSync(tempPath) ? fs.statSync(tempPath).size : totalBytes;
        const session = new StringSession(cfg.telegramSessionString.trim());
        const client = new TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
        await client.connect();
        
        let msgId;
        const peer = cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
        try {
          const resultMsg = await client.sendFile(peer, {
            file: tempPath,
            caption: captionText,
            progressCallback: (progress: number) => {
              if (onProgress && tempFileSize > 0) {
                onProgress(Math.round(progress * tempFileSize), tempFileSize);
              }
            }
          });
          if (onProgress && tempFileSize > 0) {
            onProgress(tempFileSize, tempFileSize);
          }
          
          msgId = (resultMsg as any)?.id;
        } finally {
          try {
            await Promise.race([
              client.disconnect(),
              new Promise(resolve => setTimeout(resolve, 1500))
            ]);
          } catch (dcErr) {}
        }
        
        if (fs.existsSync(tempPath)) {
          try { fs.unlinkSync(tempPath); } catch (e) {}
        }
        if (fs.existsSync(tempFolder)) {
          try { fs.rmdirSync(tempFolder); } catch (e) {}
        }
        
        console.log(`[Telegram Stream] Uploaded "${filename}" via MTProto user session! Message ID: ${msgId}`);
        return {
          success: true,
          cloudRef: msgId ? `tg_msg_${msgId}` : "tg_user_session",
          cloudKey: filename,
          telegramMessageId: msgId,
          telegramChatId: String(peer)
        };
      } else {
        throw new Error(
          cfg.telegramMode === "user"
            ? "Telegram User Account credentials (Session String, API ID, API Hash) are missing."
            : "Telegram Bot Token or Chat ID is missing."
        );
      }
    }
  } catch (err: any) {
    console.error(`[Cloud Stream Error to ${target}]:`, err);
    return { success: false, error: err.message || "Cloud stream upload failed" };
  }

  return { success: true };
}

// Direct cloud forwarder for local files on disk
async function forwardToCloudStorage(
  filePath: string,
  filename: string,
  mimeType: string,
  target: string,
  cfg: CloudStorageSettings,
  customFolderId?: string | null,
  onProgress?: (loaded: number, total: number) => void,
  customCaption?: string
): Promise<{ success: boolean; cloudRef?: string; cloudFileId?: string; cloudKey?: string; cloudIdentifier?: string; telegramMessageId?: number; telegramChatId?: string; error?: string }> {
  if (!target || target === "local") {
    return { success: true, cloudRef: "local" };
  }

  const dbStorage = await getStorageById(target);
  if (dbStorage) {
    const stats = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
    const totalSize = stats ? stats.size : 0;
    return await uploadToStorageInstance(
      dbStorage.id,
      filePath,
      filename,
      mimeType,
      totalSize,
      onProgress,
      customCaption,
      customFolderId
    );
  }

  console.log(`[Cloud Forwarder] Starting transfer of "${filename}" to destination: ${target}`);
  const resolvedMime = (mimeType && mimeType.includes("/")) ? mimeType : getContentTypeForFile(filename);
  const totalFileSize = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  const captionText = (customCaption && customCaption.trim()) ? customCaption.trim() : filename;

  try {
    if (target === "telegram") {
      const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");
      if (mode === "bot" && cfg.telegramBotToken && cfg.telegramChatId) {
        console.log(`[Telegram Cloud] Uploading file "${filename}" to Telegram chat ${cfg.telegramChatId}...`);
        const tgData = await uploadTelegramBotMultipart({
          botToken: cfg.telegramBotToken.trim(),
          chatId: cfg.telegramChatId.trim(),
          caption: captionText,
          filename,
          mimeType: resolvedMime,
          input: filePath,
          totalBytes: totalFileSize,
          onProgress
        });
        
        const docObj = tgData.result?.document || tgData.result?.video || tgData.result?.audio || (Array.isArray(tgData.result?.photo) ? tgData.result.photo[tgData.result.photo.length - 1] : null);
        const fileId = docObj?.file_id;

        console.log(`[Telegram Cloud] File "${filename}" successfully uploaded to Telegram! Message ID: ${tgData.result?.message_id}, File ID: ${fileId}`);
        return {
          success: true,
          cloudRef: `tg_msg_${tgData.result?.message_id}`,
          cloudFileId: fileId,
          telegramMessageId: tgData.result?.message_id,
          telegramChatId: cfg.telegramChatId,
          cloudKey: filename
        };
      } else if (cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
        let uploadTargetFile = filePath;
        let cleanTempDir: string | null = null;
        if (path.basename(filePath) !== filename) {
          cleanTempDir = path.join(UPLOADS_DIR, `tg_up_${Date.now()}_${Math.round(Math.random() * 10000)}`);
          fs.mkdirSync(cleanTempDir, { recursive: true });
          uploadTargetFile = path.join(cleanTempDir, filename);
          try {
            fs.copyFileSync(filePath, uploadTargetFile);
          } catch (e) {
            uploadTargetFile = filePath;
          }
        }

        const session = new StringSession(cfg.telegramSessionString.trim());
        const client = new TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
        await client.connect();
        let msgId;
        const peer = cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
        try {
          const resultMsg = await client.sendFile(peer, {
            file: uploadTargetFile,
            caption: captionText,
            progressCallback: (progress: number) => {
              if (onProgress && totalFileSize > 0) {
                onProgress(Math.round(progress * totalFileSize), totalFileSize);
              }
            }
          });
          if (onProgress && totalFileSize > 0) {
            onProgress(totalFileSize, totalFileSize);
          }
          msgId = (resultMsg as any)?.id;
        } finally {
          try {
            await Promise.race([
              client.disconnect(),
              new Promise(resolve => setTimeout(resolve, 1500))
            ]);
          } catch (dcErr) {}
        }

        if (cleanTempDir && fs.existsSync(uploadTargetFile)) {
          try { fs.unlinkSync(uploadTargetFile); } catch (e) {}
        }
        if (cleanTempDir && fs.existsSync(cleanTempDir)) {
          try { fs.rmdirSync(cleanTempDir); } catch (e) {}
        }

        console.log(`[Telegram Cloud] File "${filename}" uploaded via user session. Message ID: ${msgId}`);
        return { 
          success: true, 
          cloudRef: msgId ? `tg_msg_${msgId}` : "tg_user_session", 
          cloudKey: filename,
          telegramMessageId: msgId,
          telegramChatId: String(peer)
        };
      } else {
        throw new Error("Telegram credentials or Chat ID are missing.");
      }
    } else if (target === "gdrive") {
      if (!cfg.gdriveClientId || !cfg.gdriveClientSecret || !cfg.gdriveRefreshToken) {
        throw new Error("Google Drive credentials missing.");
      }
      console.log(`[GDrive Cloud] Uploading file "${filename}" to Google Drive...`);
      const oauth2Client = new google.auth.OAuth2(
        cfg.gdriveClientId.trim(),
        cfg.gdriveClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
      const drive = google.drive({ version: "v3", auth: oauth2Client });

      let targetParentId = "root";
      if (customFolderId && customFolderId.startsWith("gdrive-folder-")) {
        targetParentId = customFolderId.replace("gdrive-folder-", "");
      } else if (customFolderId && customFolderId !== "null" && customFolderId !== "root" ) {
        targetParentId = customFolderId;
      } else if (cfg.gdriveFolderId?.trim()) {
        targetParentId = await resolveGoogleDriveFolderId(drive, cfg.gdriveFolderId);
      }

      const fileMetadata: any = {
        name: filename,
        parents: [targetParentId]
      };

      let sentBytes = 0;
      const trackedStream = new PassThrough();
      const readStream = fs.createReadStream(filePath);
      readStream.on("data", (chunk: any) => {
        sentBytes += chunk.length;
        if (onProgress && totalFileSize > 0) {
          onProgress(sentBytes, totalFileSize);
        }
      });
      readStream.pipe(trackedStream);

      const media = {
        mimeType: resolvedMime || "application/octet-stream",
        body: trackedStream
      };

      console.log(`[GDrive Cloud] Creating file in Drive with metadata:`, JSON.stringify(fileMetadata), `Mime: ${resolvedMime}`);
      const res = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: "id, name, parents, webViewLink, size"
      });
      if (onProgress && totalFileSize > 0) {
        onProgress(totalFileSize, totalFileSize);
      }
      console.log(`[GDrive Cloud] Google Drive API response_data:`, JSON.stringify(res.data, null, 2));
      return {
        success: true,
        cloudRef: res.data.id || undefined,
        cloudFileId: res.data.id || undefined,
        cloudKey: filename
      };
    } else if (target === "backblaze") {
      if (!cfg.backblazeKeyId || !cfg.backblazeAppKey || !cfg.backblazeBucketName) {
        throw new Error("Backblaze B2 credentials missing.");
      }
      let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        endpoint = `https://${endpoint}`;
      }
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      const s3 = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: cfg.backblazeKeyId.trim(),
          secretAccessKey: cfg.backblazeAppKey.trim()
        },
        forcePathStyle: true
      });

      let b2Key = filename;
      if (customFolderId && customFolderId.startsWith("b2-folder-")) {
        const sub = customFolderId.replace(`b2-folder-${cfg.backblazeBucketName}-`, "").replace(/_/g, "/");
        b2Key = `${sub}/${filename}`;
      }

      console.log(`[Backblaze Cloud] Uploading "${filename}" to bucket ${cfg.backblazeBucketName} (Key: ${b2Key})...`);
      const fileStream = fs.createReadStream(filePath);
      const parallelUpload = new Upload({
        client: s3,
        params: {
          Bucket: cfg.backblazeBucketName.trim(),
          Key: b2Key,
          Body: fileStream,
          ContentType: resolvedMime || "application/octet-stream"
        }
      });

      parallelUpload.on("httpUploadProgress", (p) => {
        if (p.loaded !== undefined && onProgress) {
          onProgress(p.loaded, p.total || totalFileSize || 0);
        }
      });

      await parallelUpload.done();
      console.log(`[Backblaze Cloud] Upload completed for "${filename}" (Key: ${b2Key}).`);
      return {
        success: true,
        cloudRef: `b2_${cfg.backblazeBucketName}_${b2Key}`,
        cloudKey: b2Key
      };
    } else if (target === "koofr") {
      return await uploadToKoofr(filePath, filename, resolvedMime, cfg, totalFileSize, onProgress);
    } else if (target === "github_public" || (target === "github" && !cfg.githubIsPrivate)) {
      return await uploadToGitHub(filePath, filename, resolvedMime, cfg, "public", totalFileSize, onProgress);
    } else if (target === "github_private" || (target === "github" && cfg.githubIsPrivate)) {
      return await uploadToGitHub(filePath, filename, resolvedMime, cfg, "private", totalFileSize, onProgress);
    } else if (target === "huggingface_public" || (target === "huggingface" && !cfg.huggingfaceIsPrivate)) {
      return await uploadToHuggingFace(filePath, filename, resolvedMime, cfg, "public", totalFileSize, onProgress);
    } else if (target === "huggingface_private" || (target === "huggingface" && cfg.huggingfaceIsPrivate)) {
      return await uploadToHuggingFace(filePath, filename, resolvedMime, cfg, "private", totalFileSize, onProgress);
    }
  } catch (err: any) {
    console.error(`[Cloud Upload Error to ${target}]:`, err);
    return { success: false, error: err.message || "Cloud upload failed" };
  }

  return { success: true };
}

// 0.5. Cloud Settings Routes
app.get("/api/cloud/quotas", async (req, res) => {
  try {
    const db = getMetadata();
    const shouldRefresh = req.query.refresh === "true" || req.query.refresh === "1";
    const lang = (req.query.lang as string) || db.settings?.language || "en";

    if (shouldRefresh || !db.settings.cloudQuotas) {
      const liveQuotas = await calculateAllCloudQuotas(db, lang, true);
      db.settings.cloudQuotas = liveQuotas;
      saveMetadata(db);
      return res.json({ success: true, quotas: liveQuotas });
    }

    res.json({ success: true, quotas: db.settings.cloudQuotas || {} });
  } catch (err: any) {
    console.error("[Get Cloud Quotas Error]", err);
    res.status(500).json({ success: false, message: err.message || "Failed to fetch cloud quotas" });
  }
});

app.post("/api/settings/cloud", async (req, res) => {
  const db = getMetadata();
  db.settings.cloud = {
    ...(db.settings.cloud || {}),
    ...req.body
  };

  // Sync disabled states in cached quotas immediately
  const cfg = db.settings.cloud || {};
  if (!db.settings.cloudQuotas) db.settings.cloudQuotas = {};

  if (!cfg.gdriveEnabled && db.settings.cloudQuotas.gdrive) {
    delete db.settings.cloudQuotas.gdrive;
  } else if (cfg.gdriveEnabled && db.settings.cloudQuotas.gdrive) {
    db.settings.cloudQuotas.gdrive.isEnabled = true;
  }
  
  if (!cfg.backblazeEnabled && db.settings.cloudQuotas.backblaze) {
    delete db.settings.cloudQuotas.backblaze;
  } else if (cfg.backblazeEnabled && db.settings.cloudQuotas.backblaze) {
    db.settings.cloudQuotas.backblaze.isEnabled = true;
  }
  
  if (!cfg.telegramEnabled && db.settings.cloudQuotas.telegram) {
    delete db.settings.cloudQuotas.telegram;
  } else if (cfg.telegramEnabled && db.settings.cloudQuotas.telegram) {
    db.settings.cloudQuotas.telegram.isEnabled = true;
  }

  if (!cfg.koofrEnabled && db.settings.cloudQuotas.koofr) {
    delete db.settings.cloudQuotas.koofr;
  } else if (cfg.koofrEnabled && db.settings.cloudQuotas.koofr) {
    db.settings.cloudQuotas.koofr.isEnabled = true;
  }

  if (!cfg.githubPublicEnabled && db.settings.cloudQuotas.github_public) {
    delete db.settings.cloudQuotas.github_public;
  } else if (cfg.githubPublicEnabled && db.settings.cloudQuotas.github_public) {
    db.settings.cloudQuotas.github_public.isEnabled = true;
  }

  if (!cfg.githubPrivateEnabled && db.settings.cloudQuotas.github_private) {
    delete db.settings.cloudQuotas.github_private;
  } else if (cfg.githubPrivateEnabled && db.settings.cloudQuotas.github_private) {
    db.settings.cloudQuotas.github_private.isEnabled = true;
  }

  if (!cfg.huggingfacePublicEnabled && db.settings.cloudQuotas.huggingface_public) {
    delete db.settings.cloudQuotas.huggingface_public;
  } else if (cfg.huggingfacePublicEnabled && db.settings.cloudQuotas.huggingface_public) {
    db.settings.cloudQuotas.huggingface_public.isEnabled = true;
  }

  if (!cfg.huggingfacePrivateEnabled && db.settings.cloudQuotas.huggingface_private) {
    delete db.settings.cloudQuotas.huggingface_private;
  } else if (cfg.huggingfacePrivateEnabled && db.settings.cloudQuotas.huggingface_private) {
    db.settings.cloudQuotas.huggingface_private.isEnabled = true;
  }

  saveMetadata(db);
  console.log("[Cloud Settings] Configuration saved successfully.");

  res.json({ success: true, cloud: db.settings.cloud, quotas: db.settings.cloudQuotas, message: "Settings saved successfully." });
});

app.post("/api/settings/cloud/test", async (req, res) => {
  const { service, config: incomingConfig, lang } = req.body;
  const db = getMetadata();
  const activeConfig = { ...(db.settings.cloud || {}), ...(incomingConfig || {}) };
  const currentLang = lang || "en";

  console.log(`[Cloud Test] Testing service: ${service} (lang: ${currentLang})`);

  try {
    let quotaResult: any = null;

    if (service === "gdrive") {
      quotaResult = await testGoogleDrive(activeConfig, currentLang);
    } else if (service === "backblaze") {
      quotaResult = await testBackblaze(activeConfig, currentLang);
    } else if (service === "telegram") {
      quotaResult = await testTelegram(activeConfig, currentLang, db);
    } else if (service === "koofr") {
      quotaResult = await testKoofr(activeConfig, currentLang);
    } else if (service === "github_public") {
      quotaResult = await testGitHub(activeConfig, "public", currentLang);
    } else if (service === "github_private") {
      quotaResult = await testGitHub(activeConfig, "private", currentLang);
    } else if (service === "github") {
      const mode = activeConfig.githubIsPrivate ? "private" : "public";
      quotaResult = await testGitHub(activeConfig, mode, currentLang);
    } else if (service === "huggingface_public") {
      quotaResult = await testHuggingFace(activeConfig, "public", currentLang);
    } else if (service === "huggingface_private") {
      quotaResult = await testHuggingFace(activeConfig, "private", currentLang);
    } else if (service === "huggingface") {
      const mode = activeConfig.huggingfaceIsPrivate ? "private" : "public";
      quotaResult = await testHuggingFace(activeConfig, mode, currentLang);
    } else {
      return res.status(400).json({ success: false, message: `Unknown service: ${service}` });
    }

    console.log(`[Cloud Test Success] Service ${service} passed test.`, quotaResult);
    
    // Persist quota info so user returns to active state without re-testing delay
    db.settings.cloudQuotas = {
      ...(db.settings.cloudQuotas || {}),
      [service]: quotaResult
    };
    saveMetadata(db);

    res.json({ success: true, quota: quotaResult });
  } catch (err: any) {
    console.error(`[Cloud Test Error] Service ${service} failed:`, err);
    res.json({
      success: false,
      message: err.message || (currentLang === "en" ? "Failed to connect to cloud service. Please verify your credentials." : "خطا در برقراری اتصال به سرویس ابری. لطفاً مقادیر وارد شده را بررسی کنید.")
    });
  }
});

// --- MULTI-INSTANCE STORAGE ENGINE ROUTES (SQLite Powered) ---
app.get("/api/storages", async (req, res) => {
  try {
    const storages = await getAllStorages();
    res.json({ success: true, storages });
  } catch (err: any) {
    console.error("[Get Storages Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get("/api/storages/:id", async (req, res) => {
  try {
    const storage = await getStorageById(req.params.id);
    if (!storage) return res.status(404).json({ success: false, message: "Storage instance not found" });
    res.json({ success: true, storage });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/storages", async (req, res) => {
  try {
    const { id, provider, label, credentials, is_private, is_active } = req.body;
    if (!provider || !label) {
      return res.status(400).json({ success: false, message: "Provider and label are required" });
    }
    // Any storage created/edited in settings is active
    const isActive = is_active !== false;
    const saved = await saveStorage({ id, provider, label, credentials, is_private, is_active: isActive });

    const providerDisplayNames: Record<string, string> = {
      telegram: "Telegram Cloud",
      gdrive: "Google Drive",
      koofr: "Koofr WebDAV",
      github: "GitHub Releases",
      huggingface: "Hugging Face",
      backblaze: "Backblaze B2",
      local: "Local Storage"
    };

    const providerColors: Record<string, string> = {
      telegram: "sky",
      gdrive: "emerald",
      backblaze: "red",
      github: "violet",
      huggingface: "amber",
      koofr: "blue",
      local: "gray"
    };

    // Synchronize in-memory folders so My Files reflects the changes immediately
    const db = getMetadata();
    const providerFolderId = `provider-${saved.provider}`;
    const provIdx = db.folders.findIndex(f => f.id === providerFolderId);
    if (provIdx === -1) {
      db.folders.push({
        id: providerFolderId,
        name: providerDisplayNames[saved.provider] || saved.provider,
        parentId: null,
        color: providerColors[saved.provider] || "blue",
        isCloudFolder: true,
        cloudService: saved.provider
      });
    }

    const targetFolderId = `instance-folder-${saved.id}`;
    const existingIdx = db.folders.findIndex(f => f.id === targetFolderId);
    if (existingIdx !== -1) {
      db.folders[existingIdx].name = saved.label;
      db.folders[existingIdx].parentId = providerFolderId;
      db.folders[existingIdx].color = providerColors[saved.provider] || "blue";
      db.folders[existingIdx].isCloudFolder = true;
      db.folders[existingIdx].cloudService = saved.provider;
      db.folders[existingIdx].storageId = saved.id;
    } else {
      db.folders.push({
        id: targetFolderId,
        name: saved.label,
        parentId: providerFolderId,
        color: providerColors[saved.provider] || "blue",
        isCloudFolder: true,
        cloudService: saved.provider,
        storageId: saved.id
      });
    }
    saveMetadata(db);

    if (saved.is_active) {
      syncCloudFiles(saved.provider, getMetadata()).catch((syncErr: any) => {
        console.warn(`[Auto Sync after Save Storage (${saved.provider})]`, syncErr?.message || syncErr);
      });
    }

    res.json({ success: true, storage: saved, message: "Storage instance saved successfully." });
  } catch (err: any) {
    console.error("[Save Storage Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch("/api/storages/:id/label", async (req, res) => {
  try {
    const { label } = req.body;
    if (!label || !label.trim()) {
      return res.status(400).json({ success: false, message: "Label cannot be empty" });
    }
    await updateStorageLabel(req.params.id, label.trim());

    // Sync in-memory folder name
    const db = getMetadata();
    const targetFolderId = `instance-folder-${req.params.id}`;
    const storageInstance = await getStorageById(req.params.id);
    const existingIdx = db.folders.findIndex(f => f.id === targetFolderId);

    const providerDisplayNames: Record<string, string> = {
      telegram: "Telegram Cloud",
      gdrive: "Google Drive",
      koofr: "Koofr WebDAV",
      github: "GitHub Releases",
      huggingface: "Hugging Face Datasets",
      backblaze: "Backblaze B2",
      local: "Local Storage"
    };

    const providerColors: Record<string, string> = {
      telegram: "sky",
      gdrive: "emerald",
      backblaze: "red",
      github: "violet",
      huggingface: "amber",
      koofr: "blue",
      local: "gray"
    };

    if (storageInstance) {
      const providerFolderId = `provider-${storageInstance.provider}`;
      const provIdx = db.folders.findIndex(f => f.id === providerFolderId);
      if (provIdx === -1) {
        db.folders.push({
          id: providerFolderId,
          name: providerDisplayNames[storageInstance.provider] || storageInstance.provider,
          parentId: null,
          color: providerColors[storageInstance.provider] || "blue",
          isCloudFolder: true,
          cloudService: storageInstance.provider
        });
      }
      if (existingIdx !== -1) {
        db.folders[existingIdx].name = label.trim();
        db.folders[existingIdx].parentId = providerFolderId;
      } else {
        db.folders.push({
          id: targetFolderId,
          name: label.trim(),
          parentId: providerFolderId,
          color: providerColors[storageInstance.provider] || "blue",
          isCloudFolder: true,
          cloudService: storageInstance.provider,
          storageId: req.params.id
        });
      }
      saveMetadata(db);
    }

    res.json({ success: true, message: "Storage label updated successfully." });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch("/api/storages/:id/toggle", async (req, res) => {
  try {
    const { is_active } = req.body;
    await toggleStorageActive(req.params.id, Boolean(is_active));
    res.json({ success: true, message: "Storage active state updated." });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/storages/disconnect", async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ success: false, message: "Storage ID is required" });
    }
    const storage = await getStorageById(id);
    if (!storage) {
      return res.status(404).json({ success: false, message: "Storage not found" });
    }
    await toggleStorageActive(id, false);

    // Sync in-memory DB metadata
    const metaDb = getMetadata();
    metaDb.folders = (metaDb.folders || []).filter(f => f.id !== `instance-folder-${id}` && f.storageId !== id);

    // Check if other active accounts exist for the same cloud provider
    const allSt = await getAllStorages();
    const hasOtherActive = allSt.some(s => s.provider === storage.provider && s.id !== id && s.is_active === true);
    if (!hasOtherActive) {
      metaDb.folders = metaDb.folders.filter(f => f.id !== `provider-${storage.provider}`);
      try {
        const sqlite = await getDb();
        sqlite.run("DELETE FROM folders WHERE id = ?", [`provider-${storage.provider}`]);
      } catch (e) {}
    }

    try {
      const sqlite = await getDb();
      sqlite.run("DELETE FROM folders WHERE id = ? OR storage_id = ?", [`instance-folder-${id}`, id]);
      saveDbToDisk();
    } catch (e) {}

    saveMetadata(metaDb);
    res.json({ success: true, message: "Storage disconnected successfully." });
  } catch (err: any) {
    console.error("[Disconnect Storage Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete("/api/storages/:id", async (req, res) => {
  try {
    const id = req.params.id;
    await deleteStorage(id);

    // Sync in-memory DB
    const db = getMetadata();
    db.folders = db.folders.filter(f => f.id !== `instance-folder-${id}` && f.storageId !== id);
    db.files = db.files.filter(f => f.storageId !== id);
    saveMetadata(db);

    res.json({ success: true, message: "Storage instance deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/storages/:id/test", async (req, res) => {
  try {
    const storage = await getStorageById(req.params.id);
    if (!storage) return res.status(404).json({ success: false, message: "Storage instance not found" });
    const lang = (req.query.lang as string) || "fa";
    const quotaResult = await testStorageConnection(storage, lang);
    res.json({ success: true, result: quotaResult });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/storages/test-credentials", async (req, res) => {
  try {
    const { provider, credentials, label, is_private } = req.body;
    const dummyRecord: any = {
      id: "temp_test",
      provider,
      label: label || "Test Account",
      credentials: credentials || {},
      is_private: Boolean(is_private),
      is_active: true
    };
    const lang = (req.query.lang as string) || "fa";
    const result = await testStorageConnection(dummyRecord, lang);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// System Enabled Providers Routes (Google Drive, Telegram, Hugging Face ON by default)
app.get("/api/system/enabled-providers", async (req, res) => {
  try {
    const enabledProviders = await getEnabledProviders();
    res.json({ success: true, enabledProviders });
  } catch (err: any) {
    console.error("[Get Enabled Providers Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/system/enabled-providers", async (req, res) => {
  try {
    const { enabledProviders } = req.body;
    if (!Array.isArray(enabledProviders)) {
      return res.status(400).json({ success: false, message: "enabledProviders must be an array" });
    }
    await setEnabledProviders(enabledProviders);
    res.json({ success: true, enabledProviders, message: "Enabled providers updated successfully." });
  } catch (err: any) {
    console.error("[Set Enabled Providers Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Dynamic Google Drive folder fetch endpoint
app.get("/api/cloud/gdrive/folders", async (req, res) => {
  const db = getMetadata();
  const cfg = db.settings?.cloud || {};

  if (!cfg.gdriveClientId?.trim() || !cfg.gdriveClientSecret?.trim() || !cfg.gdriveRefreshToken?.trim()) {
    return res.json({
      success: true,
      connected: false,
      folders: [{ id: "root", name: "Root Folder" }]
    });
  }

  try {
    const oauth2Client = new google.auth.OAuth2(
      cfg.gdriveClientId.trim(),
      cfg.gdriveClientSecret.trim(),
      "https://developers.google.com/oauthplayground"
    );
    oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
    const drive = google.drive({ version: "v3", auth: oauth2Client });

    const searchRes = await drive.files.list({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "files(id, name, parents)",
      pageSize: 100,
      orderBy: "name"
    });

    const driveFolders = (searchRes.data.files || []).map((f: any) => ({
      id: f.id,
      name: f.name
    }));

    return res.json({
      success: true,
      connected: true,
      folders: [
        { id: "root", name: "Root Folder" },
        ...driveFolders
      ]
    });
  } catch (err: any) {
    console.error("[GDrive Folders Fetch Error]", err);
    return res.json({
      success: false,
      message: err.message || "Failed to fetch Google Drive folders",
      folders: [{ id: "root", name: "Root Folder" }]
    });
  }
});

// Archive.org & Cloud Tombstones to handle eventual consistency propagation delays
interface CloudTombstone {
  identifier: string;
  key: string;
  deletedAt: number;
}
const archiveTombstones: CloudTombstone[] = [];

function recordArchiveTombstone(identifier: string, key: string) {
  archiveTombstones.push({
    identifier: (identifier || "").toLowerCase(),
    key: (key || "").toLowerCase(),
    deletedAt: Date.now()
  });
}

function isArchiveTombstoned(identifier: string, key: string): boolean {
  const now = Date.now();
  const TEN_MINUTES = 10 * 60 * 1000;
  while (archiveTombstones.length > 0 && now - archiveTombstones[0].deletedAt > TEN_MINUTES) {
    archiveTombstones.shift();
  }
  const idLower = (identifier || "").toLowerCase();
  const keyLower = (key || "").toLowerCase();
  return archiveTombstones.some(t => (t.identifier === idLower || !t.identifier) && t.key === keyLower && (now - t.deletedAt <= TEN_MINUTES));
}

// Helper to verify if storage is configured & credentials present
async function isCloudConfigured(service: string, cfg: CloudStorageSettings): Promise<boolean> {
  if (service === "local" || service === "all") return true;
  try {
    const storages = await getAllStorages();
    const activeStorages = storages.filter(s => s.provider === service && s.is_active !== false);
    if (activeStorages.length > 0) {
      const hasValidAccount = activeStorages.some(s => {
        const c = s.credentials || {};
        if (service === "gdrive") {
          return Boolean(c.clientId?.trim() && c.clientSecret?.trim() && c.refreshToken?.trim());
        }
        if (service === "telegram") {
          const mode = c.mode || (c.botToken ? "bot" : "user");
          if (mode === "bot") {
            return Boolean(c.botToken?.trim() && c.chatId?.trim());
          } else {
            return Boolean(c.sessionString?.trim() && c.apiId && c.apiHash);
          }
        }
        if (service === "github") {
          return Boolean(c.token?.trim() && c.repo?.trim());
        }
        if (service === "huggingface") {
          return Boolean(c.token?.trim() && c.repo?.trim());
        }
        if (service === "koofr") {
          return Boolean(c.username?.trim() && (c.appPassword?.trim() || c.password?.trim()));
        }
        if (service === "backblaze") {
          return Boolean(c.keyId?.trim() && c.appKey?.trim() && c.bucketName?.trim());
        }
        return false;
      });
      if (hasValidAccount) return true;
    }
  } catch (e) {}

  if (service === "gdrive") {
    return Boolean(cfg.gdriveClientId?.trim() && cfg.gdriveClientSecret?.trim() && cfg.gdriveRefreshToken?.trim());
  }
  if (service === "telegram") {
    const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");
    if (mode === "bot") {
      return Boolean(cfg.telegramBotToken?.trim() && cfg.telegramChatId?.trim());
    } else {
      return Boolean(cfg.telegramSessionString?.trim() && cfg.telegramApiId?.trim() && cfg.telegramApiHash?.trim());
    }
  }
  if (service === "backblaze") {
    return Boolean(cfg.backblazeKeyId?.trim() && cfg.backblazeAppKey?.trim() && cfg.backblazeBucketName?.trim());
  }
  if (service === "archive") {
    return Boolean(cfg.archiveAccessKey?.trim() && cfg.archiveSecretKey?.trim());
  }
  if (service === "github") {
    return Boolean(cfg.githubToken?.trim() && cfg.githubRepo?.trim());
  }
  if (service === "huggingface") {
    return Boolean(cfg.huggingfaceToken?.trim() && cfg.huggingfaceRepo?.trim());
  }
  if (service === "koofr") {
    return Boolean(cfg.koofrUsername?.trim() && (cfg.koofrAppPassword?.trim() || (cfg as any).koofrPassword?.trim()));
  }
  return false;
}

// Live Cloud Sync Helper Function with Stale Record Pruning
async function syncCloudFiles(service: string, db: DBMetadata): Promise<FileItem[]> {
  const cfg = db.settings?.cloud || {};
  const { getAllStorages } = await import("./server/storageRepository");
  const storages = await getAllStorages();

  if (service === "all") {
    await syncCloudFiles("local", db).catch((err) => console.warn("[Full Sync local]", err));
    const providers = Array.from(new Set(storages.filter(s => s.is_active !== false).map(s => s.provider)));
    await Promise.allSettled(
      providers.map(provider => syncCloudFiles(provider, getMetadata()))
    );
    return getAllFilesFromDb();
  }

  if (service === "local") {
    const { reconcileLocalFilesInDb, getFilesByStorageFromDb } = await import("./server/db");
    const recRes = reconcileLocalFilesInDb(UPLOADS_DIR);
    console.log(`[Local Sync] Reconciled: +${recRes.added} ~${recRes.updated} -${recRes.deleted} (${recRes.total} total)`);
    const tempDir = resolveAppTempDir(db.settings?.tempDirPath);
    return getFilesByStorageFromDb("local").filter(file =>
      path.resolve(tempDir) === path.resolve(UPLOADS_DIR) || !isPathInsideDirectory(file.filePath, tempDir)
    );
  }
  
  if (service === "archive") {
    if (!cfg.archiveAccessKey?.trim() || !cfg.archiveSecretKey?.trim()) {
      throw new Error("Archive.org S3 Access Key or Secret Key is missing");
    }

    const rawId = cfg.archiveIdentifier?.trim() || "my-personal-file-manager";
    const identifier = rawId
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-")
      .replace(/^-+|-+$/g, "") || "my-personal-file-manager";

    console.log(`[Cloud Sync Archive] Querying Archive.org Metadata API for identifier: ${identifier}...`);
    const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
    if (!metaRes.ok) {
      throw new Error(`Archive.org metadata query failed with HTTP status ${metaRes.status}`);
    }

    const metaData = (await metaRes.json()) as any;
    const remoteFiles = Array.isArray(metaData?.files) ? metaData.files : [];
    
    const validFiles = remoteFiles.filter((f: any) => {
      if (!f.name) return false;
      if (isArchiveTombstoned(identifier, f.name)) {
        return false;
      }
      const fn = f.name.toLowerCase();
      return (
        !fn.endsWith(".xml") &&
        !fn.endsWith("_meta.sqlite") &&
        !fn.endsWith("_meta.txt") &&
        !fn.endsWith("__ia_thumb.jpg") &&
        !fn.endsWith("_files.xml") &&
        !fn.endsWith("_reviews.xml") &&
        f.format !== "Metadata" &&
        f.format !== "Item Tile"
      );
    });

    const syncedItems: FileItem[] = validFiles.map((f: any) => {
      const sanitizedId = "archive-" + identifier + "-" + f.name.replace(/[^a-zA-Z0-9-_.]/g, "_");
      const sizeBytes = parseInt(f.size || "0", 10);
      const ext = path.extname(f.name).toLowerCase();
      let fileType = "raw";
      if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext)) fileType = "video";
      else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
      else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext)) fileType = "image";
      else if (ext === ".pdf") fileType = "pdf";
      else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
      else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";

      const directDownload = `https://archive.org/download/${identifier}/${encodeURIComponent(f.name)}`;
      const existingFile = db.files.find(item => item.id === sanitizedId || (item.storageTarget === "archive" && (item.cloudKey === f.name || item.name === f.name)));
      
      let resolvedParentId: string | null = null;
      if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
        resolvedParentId = existingFile.parentId;
      }

      return {
        id: existingFile ? existingFile.id : sanitizedId,
        name: existingFile ? existingFile.name : f.name,
        size: sizeBytes || (existingFile ? existingFile.size : 0),
        type: fileType,
        parentId: resolvedParentId,
        createdAt: f.mtime ? new Date(parseInt(f.mtime, 10) * 1000).toISOString() : (existingFile?.createdAt || new Date().toISOString()),
        downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
        filePath: directDownload,
        sourceUrl: directDownload,
        storageTarget: "archive",
        storage_provider: "archive",
        cloudIdentifier: identifier,
        cloudKey: f.name,
        isFavorite: existingFile?.isFavorite,
        isRemoteUpload: existingFile?.isRemoteUpload
      };
    });

    const reconcileRes = reconcileStorageFilesInDb("archive", syncedItems);
    console.log(`[Cloud Sync Archive] Reconciliation complete: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted}`);
    return getFilesByStorageFromDb("archive");
  }

  if (service === "backblaze") {
    const b2Storages = storages.filter(s => s.provider === "backblaze" && s.is_active !== false);
    if (b2Storages.length === 0) {
      throw new Error("No active Backblaze B2 accounts configured");
    }

    const allSyncedItems: FileItem[] = [];

    for (const acc of b2Storages) {
      const keyId = acc.credentials?.keyId?.trim();
      const appKey = acc.credentials?.appKey?.trim();
      const bucketName = acc.credentials?.bucketName?.trim();
      if (!keyId || !appKey || !bucketName) continue;

      let endpoint = (acc.credentials?.endpoint || "s3.us-west-004.backblazeb2.com").trim();
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        endpoint = `https://${endpoint}`;
      }
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      const s3 = new S3Client({
        endpoint,
        region,
        credentials: { accessKeyId: keyId, secretAccessKey: appKey },
        forcePathStyle: true
      });

      console.log(`[Cloud Sync B2] Listing objects in bucket ${bucketName}...`);
      let s3Items: any[] = [];
      let isTruncated = true;
      let continuationToken: string | undefined = undefined;

      while (isTruncated) {
        const cmd: any = new ListObjectsV2Command({
          Bucket: bucketName,
          ContinuationToken: continuationToken
        });
        const resp: any = await s3.send(cmd);
        if (resp.Contents) {
          s3Items = s3Items.concat(resp.Contents);
        }
        isTruncated = resp.IsTruncated || false;
        continuationToken = resp.NextContinuationToken;
      }

      const instanceFolderId = `instance-folder-${acc.id}`;
      insertOrUpdateFolderInDb({
        id: instanceFolderId,
        name: acc.label,
        parentId: "provider-backblaze",
        color: "rose",
        isCloudFolder: true,
        cloudService: "backblaze",
        storageId: acc.id
      });

      const syncedItems: FileItem[] = s3Items.map((f: any) => {
        const key = f.Key || "unnamed";
        const sanitizedId = `b2-${bucketName}-${key.replace(/[^a-zA-Z0-9-_]/g, "_")}`;
        const sizeBytes = f.Size || 0;
        const ext = path.extname(key).toLowerCase();
        let fileType = "raw";
        if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
        else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
        else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
        else if (ext === ".pdf") fileType = "pdf";
        else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
        else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";

        const existingFile = db.files.find(item => item.id === sanitizedId || (item.storageTarget === "backblaze" && item.cloudIdentifier === bucketName && item.cloudKey === key));

        let resolvedParentId: string | null = instanceFolderId;
        if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
          resolvedParentId = existingFile.parentId;
        }

        return {
          id: existingFile ? existingFile.id : sanitizedId,
          name: existingFile ? existingFile.name : key,
          size: sizeBytes || (existingFile ? existingFile.size : 0),
          type: fileType,
          parentId: resolvedParentId,
          createdAt: f.LastModified ? new Date(f.LastModified).toISOString() : (existingFile?.createdAt || new Date().toISOString()),
          downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
          filePath: `b2_${bucketName}_${key}`,
          sourceUrl: `b2_${bucketName}_${key}`,
          storageTarget: "backblaze",
          storage_provider: "backblaze",
          storageId: acc.id,
          cloudIdentifier: bucketName,
          cloudKey: key,
          isFavorite: existingFile?.isFavorite,
          isRemoteUpload: existingFile?.isRemoteUpload
        };
      });

      const reconcileRes = reconcileStorageFilesInDb("backblaze", syncedItems, acc.id);
      console.log(`[Cloud Sync B2 ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted}`);
      allSyncedItems.push(...syncedItems);
    }

    return getFilesByStorageFromDb("backblaze");
  }

  if (service === "gdrive") {
    const gdriveStorages = storages.filter(s => s.provider === "gdrive" && s.is_active !== false);
    if (gdriveStorages.length === 0) {
      throw new Error("No active Google Drive accounts configured");
    }

    const allSyncedItems: FileItem[] = [];

    for (const acc of gdriveStorages) {
      const clientId = acc.credentials?.clientId?.trim();
      const clientSecret = acc.credentials?.clientSecret?.trim();
      const refreshToken = acc.credentials?.refreshToken?.trim();

      if (!clientId || !clientSecret || !refreshToken) continue;

      const oauth2Client = new google.auth.OAuth2(
        clientId,
        clientSecret,
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const drive = google.drive({ version: "v3", auth: oauth2Client });

      const instanceFolderId = `instance-folder-${acc.id}`;
      insertOrUpdateFolderInDb({
        id: instanceFolderId,
        name: acc.label,
        parentId: "provider-gdrive",
        color: "emerald",
        isCloudFolder: true,
        cloudService: "gdrive",
        storageId: acc.id
      });

      const allDriveFolderIdsForAcc = new Set<string>();
      allDriveFolderIdsForAcc.add(instanceFolderId);

      const targetFolderId = (acc.credentials.folderId || acc.credentials.folder_id || cfg.gdriveFolderId || "").trim();

      console.log(`[Cloud Sync GDrive] Listing folders and files for ${acc.label}...`);

      let folderQuery = "mimeType = 'application/vnd.google-apps.folder' and trashed = false";
      let fileQuery = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";

      if (targetFolderId && targetFolderId !== "root") {
        const escapedFolderId = targetFolderId.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        folderQuery = `'${escapedFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
        fileQuery = `'${escapedFolderId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
        console.log(`[Cloud Sync GDrive] Filtering for account "${acc.label}" by Folder ID: ${targetFolderId}`);
      }

      let gdriveFoldersList: any[] = [];
      let folderPageToken: string | undefined = undefined;
      do {
        const folderRes: any = await drive.files.list({
          q: folderQuery,
          fields: "nextPageToken, files(id, name, parents, trashed)",
          pageSize: 1000,
          pageToken: folderPageToken,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true
        });
        if (folderRes.data.files) {
          gdriveFoldersList = gdriveFoldersList.concat(folderRes.data.files);
        }
        folderPageToken = folderRes.data.nextPageToken;
      } while (folderPageToken);

      const folderMapById = new Map<string, any>();
      gdriveFoldersList.forEach(f => folderMapById.set(f.id, f));

      gdriveFoldersList.forEach((gf) => {
        const folderInternalId = `gdrive-folder-${gf.id}`;
        allDriveFolderIdsForAcc.add(folderInternalId);

        const parentFolderId = gf.parents && gf.parents.length > 0 ? gf.parents[0] : null;
        const hasParent = parentFolderId && parentFolderId !== "root" && folderMapById.has(parentFolderId);
        const parentId = hasParent ? `gdrive-folder-${parentFolderId}` : instanceFolderId;

        insertOrUpdateFolderInDb({
          id: folderInternalId,
          name: gf.name || "Drive Folder",
          parentId,
          createdAt: new Date().toISOString(),
          color: "emerald",
          isCloudFolder: true,
          cloudService: "gdrive",
          storageId: acc.id
        });
      });

      // Prune deleted remote subfolders for this account (DO NOT delete the root instance folder)
      const existingAccountFolders = getAllFoldersFromDb().filter(
        f => f.cloudService === "gdrive" && 
             f.storageId === acc.id && 
             f.id !== instanceFolderId && 
             !f.id.startsWith("instance-folder-")
      );
      for (const ef of existingAccountFolders) {
        if (!allDriveFolderIdsForAcc.has(ef.id)) {
          deleteFolderFromDb(ef.id);
        }
      }

      let filesList: any[] = [];
      let filePageToken: string | undefined = undefined;
      do {
        const driveRes: any = await drive.files.list({
          q: fileQuery,
          fields: "nextPageToken, files(id, name, mimeType, size, createdTime, parents, webViewLink, webContentLink, trashed)",
          pageSize: 1000,
          pageToken: filePageToken,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true
        });
        if (driveRes.data.files) {
          filesList = filesList.concat(driveRes.data.files);
        }
        filePageToken = driveRes.data.nextPageToken;
      } while (filePageToken);

      const syncedItems: FileItem[] = filesList.map((f) => {
        const sanitizedId = `gdrive-${f.id}`;
        const sizeBytes = parseInt(f.size || "0", 10);
        const name = f.name || "unnamed";
        const ext = path.extname(name).toLowerCase();
        let fileType = "raw";
        if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext) || f.mimeType?.startsWith("video/")) fileType = "video";
        else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext) || f.mimeType?.startsWith("audio/")) fileType = "audio";
        else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext) || f.mimeType?.startsWith("image/")) fileType = "image";
        else if (ext === ".pdf" || f.mimeType === "application/pdf") fileType = "pdf";
        else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
        else if ([".zip", ".rar", ".7z", ".tar", ".gz", ".apk", ".exe"].includes(ext)) fileType = "archive";

        const parentFolderId = f.parents && f.parents.length > 0 ? f.parents[0] : null;
        const hasParent = parentFolderId && parentFolderId !== "root" && folderMapById.has(parentFolderId);
        const resolvedParentId = hasParent ? `gdrive-folder-${parentFolderId}` : instanceFolderId;

        const existingFile = db.files.find(item => item.id === sanitizedId || item.cloudFileId === f.id || item.cloudRef === f.id);

        return {
          id: existingFile ? existingFile.id : sanitizedId,
          name: existingFile ? existingFile.name : name,
          size: sizeBytes || (existingFile ? existingFile.size : 0),
          type: fileType,
          parentId: resolvedParentId,
          createdAt: f.createdTime || (existingFile?.createdAt || new Date().toISOString()),
          downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
          filePath: f.webContentLink || f.webViewLink || `https://drive.google.com/uc?id=${f.id}`,
          sourceUrl: f.webViewLink || `https://drive.google.com/open?id=${f.id}`,
          storageTarget: "gdrive",
          storage_provider: "gdrive",
          storageId: acc.id,
          cloudFileId: f.id,
          cloudRef: f.webContentLink || f.webViewLink || f.id,
          isFavorite: existingFile?.isFavorite,
          isRemoteUpload: existingFile?.isRemoteUpload
        };
      });

      const reconcileRes = reconcileStorageFilesInDb("gdrive", syncedItems, acc.id);
      console.log(`[Cloud Sync GDrive ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted} (${syncedItems.length} total)`);
      allSyncedItems.push(...syncedItems);
    }

    return getFilesByStorageFromDb("gdrive");
  }

  if (service === "telegram") {
    const tgStorages = storages.filter(s => s.provider === "telegram" && s.is_active !== false);
    if (tgStorages.length === 0) {
      throw new Error("No active Telegram accounts configured");
    }

    for (const acc of tgStorages) {
      const mode = acc.credentials?.mode || (acc.credentials?.botToken ? "bot" : "user");
      const instanceFolderId = `instance-folder-${acc.id}`;
      insertOrUpdateFolderInDb({
        id: instanceFolderId,
        name: acc.label,
        parentId: "provider-telegram",
        color: "sky",
        isCloudFolder: true,
        cloudService: "telegram",
        storageId: acc.id
      });

      const syncedTgItemsForAccount: FileItem[] = [];
      const seenMsgIdsForAccount = new Set<number>();
      const existingTgFilesForAcc = db.files.filter(f => f.storageId === acc.id || f.storageTarget === "telegram");

      if (mode === "bot" && acc.credentials?.botToken?.trim()) {
        const botToken = acc.credentials.botToken.trim();
        try {
          const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
          const meData = (await meRes.json()) as any;
          if (meData.ok) {
            console.log(`[Cloud Sync Telegram] Telegram Bot connected: @${meData.result?.username}`);
          }
          const unverifiedTgFiles = existingTgFilesForAcc.filter(f => f.storageId === acc.id && f.cloudFileId);
          if (unverifiedTgFiles.length > 0) {
            await Promise.allSettled(
              unverifiedTgFiles.map(async (ef) => {
                if (!ef.cloudFileId) return;
                try {
                  const getFileRes = await fetch(
                    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(ef.cloudFileId)}`,
                    { signal: AbortSignal.timeout(4000) }
                  );
                  const fileData = (await getFileRes.json()) as any;
                  if (fileData.ok && fileData.result) {
                    const updatedSize = Number(fileData.result.file_size || ef.size || 0);
                    syncedTgItemsForAccount.push({
                      ...ef,
                      parentId: instanceFolderId,
                      size: updatedSize || ef.size
                    });
                  } else if (fileData.error_code === 400 || fileData.error_code === 404) {
                    console.log(`[Telegram Bot Sync] File "${ef.name}" (${ef.id}) was deleted on Telegram. Pruning from local database.`);
                  }
                } catch (checkErr) {}
              })
            );
          }
        } catch (err) {}
      } else if (mode === "user" && acc.credentials?.sessionString && acc.credentials?.apiId && acc.credentials?.apiHash) {
        try {
          console.log(`[Cloud Sync Telegram] Connecting MTProto client for ${acc.label}...`);
          const session = new StringSession(acc.credentials.sessionString.trim());
          const client = new TelegramClient(session, parseInt(acc.credentials.apiId.trim(), 10), acc.credentials.apiHash.trim(), { connectionRetries: 2 });
          await Promise.race([
            client.connect(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram client connection timed out")), 7000))
          ]);
          try {
            // Warm up entity cache so channels and groups can be resolved properly
            try {
              await client.getDialogs({ limit: 100 });
            } catch (dErr) {
              console.warn("[Telegram MTProto] Dialogs warmup error:", dErr);
            }

            const peer = (acc.credentials?.chatId !== undefined && acc.credentials?.chatId !== "" ? String(acc.credentials.chatId) : (acc.credentials?.targetChat || acc.credentials?.peer || "me")).trim();
            console.log(`[Cloud Sync Telegram] Scanning messages in peer "${peer}"...`);

            let targetPeer: any = peer;
            if (peer !== "me") {
              const isNumeric = /^-?\d+$/.test(peer);
              const peerAsId = isNumeric ? BigInt(peer) : peer;
              
              try {
                targetPeer = await client.getEntity(peerAsId as any);
              } catch (e1) {
                try {
                  targetPeer = await client.getInputEntity(peerAsId as any);
                } catch (e2) {
                  if (isNumeric) {
                    let cleanPeer = peer;
                    if (cleanPeer.startsWith("-100")) cleanPeer = cleanPeer.slice(4);
                    else if (cleanPeer.startsWith("-")) cleanPeer = cleanPeer.slice(1);
                    try {
                      targetPeer = await client.getEntity(BigInt(cleanPeer) as any);
                    } catch (e3) {
                      targetPeer = peerAsId;
                    }
                  } else {
                    targetPeer = peerAsId;
                  }
                }
              }
            }

            const messages = await client.getMessages(targetPeer, { limit: 500 });
            for (const msg of messages as any[]) {
              if (!msg || msg.className === "MessageEmpty" || !msg.id) continue;
              if (seenMsgIdsForAccount.has(msg.id)) continue;

              const media = msg.media || msg.document || msg.photo || msg.video || msg.file;
              if (!media) continue;

              let docName = `telegram_file_${msg.id}`;
              let docSize = 0;
              let hasValidMedia = false;

              if (media.document || media.className === "MessageMediaDocument" || media.className === "Document") {
                const doc = media.document || media;
                docSize = Number(doc.size || 0);
                hasValidMedia = true;

                if (Array.isArray(doc.attributes)) {
                  const nameAttr = doc.attributes.find((a: any) => a.fileName || a.className === "DocumentAttributeFilename");
                  if (nameAttr?.fileName) {
                    docName = nameAttr.fileName;
                  } else {
                    const audioAttr = doc.attributes.find((a: any) => a.className === "DocumentAttributeAudio" || a.title);
                    if (audioAttr?.title) {
                      docName = `${audioAttr.performer ? audioAttr.performer + " - " : ""}${audioAttr.title}.mp3`;
                    } else {
                      const videoAttr = doc.attributes.find((a: any) => a.className === "DocumentAttributeVideo");
                      if (videoAttr) {
                        docName = `telegram_video_${msg.id}.mp4`;
                      }
                    }
                  }
                }

                if (docName.startsWith("telegram_file_") && msg.message && typeof msg.message === "string") {
                  const cleanCap = msg.message.trim().split("\n")[0].slice(0, 60).replace(/[^a-zA-Z0-9-_\. ]/g, "_").trim();
                  if (cleanCap.length > 2) {
                    docName = cleanCap;
                  }
                }

              } else if (media.photo || media.className === "MessageMediaPhoto" || media.className === "Photo") {
                const photo = media.photo || media;
                hasValidMedia = true;
                docName = `telegram_photo_${msg.id}.jpg`;
                if (msg.message && typeof msg.message === "string") {
                  const cleanCap = msg.message.trim().split("\n")[0].slice(0, 40).replace(/[^a-zA-Z0-9-_\. ]/g, "_").trim();
                  if (cleanCap.length > 2) {
                    docName = `${cleanCap}.jpg`;
                  }
                }
                if (Array.isArray(photo.sizes)) {
                  const largestSize = photo.sizes[photo.sizes.length - 1];
                  docSize = Number(largestSize?.size || largestSize?.sizes?.[0] || 0);
                }
              } else if (media.webPage?.document || media.webPage?.photo) {
                const doc = media.webPage.document;
                if (doc) {
                  docSize = Number(doc.size || 0);
                  hasValidMedia = true;
                  const nameAttr = doc.attributes?.find((a: any) => a.fileName);
                  if (nameAttr?.fileName) docName = nameAttr.fileName;
                  else docName = `telegram_web_doc_${msg.id}`;
                }
              }

              if (!hasValidMedia) continue;

              const ext = path.extname(docName).toLowerCase();
              let fileType = "raw";
              if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext) || docName.includes("video")) fileType = "video";
              else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
              else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext) || docName.includes("photo")) fileType = "image";
              else if (ext === ".pdf") fileType = "pdf";
              else if ([".txt", ".md", ".doc", ".docx", ".json", ".csv"].includes(ext)) fileType = "document";
              else if ([".zip", ".rar", ".7z", ".tar", ".gz", ".apk", ".exe"].includes(ext)) fileType = "archive";

              const msgId = msg.id;
              const sanitizedId = `telegram-mtproto-${acc.id}-${msgId}`;
              
              const existingFile = existingTgFilesForAcc.find(item => 
                item.id === sanitizedId || 
                (item.storageId === acc.id && Number(item.telegramMessageId) === msgId)
              );

              syncedTgItemsForAccount.push({
                id: existingFile ? existingFile.id : sanitizedId,
                name: existingFile ? existingFile.name : docName,
                size: docSize || (existingFile ? existingFile.size : 0),
                type: fileType,
                parentId: instanceFolderId,
                createdAt: msg.date ? new Date(msg.date * 1000).toISOString() : (existingFile?.createdAt || new Date().toISOString()),
                downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
                filePath: `telegram_${peer}_${msgId}`,
                sourceUrl: `telegram_${peer}_${msgId}`,
                storageTarget: "telegram",
                storage_provider: "telegram",
                storageId: acc.id,
                cloudIdentifier: peer,
                cloudKey: docName,
                cloudFileId: String(msgId),
                telegramMessageId: msgId,
                telegramChatId: peer,
                is_private: true,
                isFavorite: existingFile?.isFavorite,
                isRemoteUpload: existingFile?.isRemoteUpload
              });

              seenMsgIdsForAccount.add(msgId);
            }

            // Check any existing files for this account that were not in the recent batch
            const unverifiedExisting = existingTgFilesForAcc.filter(ef => 
              ef.storageId === acc.id && 
              ef.telegramMessageId && 
              !seenMsgIdsForAccount.has(Number(ef.telegramMessageId))
            );

            if (unverifiedExisting.length > 0) {
              const idsToCheck = unverifiedExisting.map(ef => Number(ef.telegramMessageId)).filter(id => !isNaN(id) && id > 0);
              if (idsToCheck.length > 0) {
                try {
                  const verifiedMsgs: any = await client.getMessages(targetPeer, { ids: idsToCheck });
                  const msgsArray = Array.isArray(verifiedMsgs) ? verifiedMsgs : [verifiedMsgs];
                  for (let i = 0; i < unverifiedExisting.length; i++) {
                    const ef = unverifiedExisting[i];
                    const vMsg = msgsArray[i];
                    if (vMsg && vMsg.className !== "MessageEmpty" && (vMsg.media || vMsg.document || vMsg.photo || vMsg.video)) {
                      // File still exists in Telegram
                      syncedTgItemsForAccount.push({
                        ...ef,
                        parentId: instanceFolderId
                      });
                      seenMsgIdsForAccount.add(Number(ef.telegramMessageId));
                    } else {
                      console.log(`[Telegram MTProto Sync] File "${ef.name}" (msgId ${ef.telegramMessageId}) was deleted on Telegram. Removing from local database.`);
                    }
                  }
                } catch (batchErr) {
                  console.warn("[Telegram MTProto Sync] Batch message verification error:", batchErr);
                }
              }
            }
          } finally {
            try {
              await Promise.race([
                client.disconnect(),
                new Promise(r => setTimeout(r, 1000))
              ]);
            } catch (dcErr) {}
          }
        } catch (err) {
          console.error(`[Cloud Sync Telegram MTProto Error] for ${acc.label}`, err);
        }
      }

      const reconcileRes = reconcileStorageFilesInDb("telegram", syncedTgItemsForAccount, acc.id);
      console.log(`[Cloud Sync Telegram ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted} (${syncedTgItemsForAccount.length} in chat)`);
    }

    return getFilesByStorageFromDb("telegram");
  }

  if (service === "github") {
    const ghStorages = storages.filter(s => s.provider === "github" && s.is_active !== false);
    if (ghStorages.length === 0) {
      throw new Error("No active GitHub accounts configured");
    }

    const allSyncedItems: FileItem[] = [];

    for (const acc of ghStorages) {
      const token = acc.credentials?.token?.trim();
      const repo = acc.credentials?.repo?.trim();
      if (!token || !repo) continue;
      
      const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "PersonalFileManager/2.1.0"
      };

      try {
        const releasesRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, { headers });
        if (!releasesRes.ok) continue;

        const releases = (await releasesRes.json()) as any[];
        if (!Array.isArray(releases)) continue;

        const instanceFolderId = `instance-folder-${acc.id}`;
        insertOrUpdateFolderInDb({
          id: instanceFolderId,
          name: acc.label,
          parentId: "provider-github",
          color: "slate",
          isCloudFolder: true,
          cloudService: "github",
          storageId: acc.id
        });

        const syncedItemsForAcc: FileItem[] = [];

        for (const rel of releases) {
          const assets = Array.isArray(rel.assets) ? rel.assets : [];
          for (const asset of assets) {
            const assetName = asset.name || "unnamed";
            const assetSize = Number(asset.size || 0);
            const assetId = String(asset.id);
            const sanitizedId = `github-${cleanRepo.replace(/[^a-zA-Z0-9-_]/g, "_")}-${assetId}`;
            const ext = path.extname(assetName).toLowerCase();
            let fileType = "raw";
            if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext)) fileType = "video";
            else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
            else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext)) fileType = "image";
            else if (ext === ".pdf") fileType = "pdf";
            else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
            else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";

            const directDownloadUrl = asset.browser_download_url || `https://github.com/${cleanRepo}/releases/download/${rel.tag_name}/${encodeURIComponent(assetName)}`;
            const existingFile = db.files.find(item => item.id === sanitizedId || item.cloudFileId === assetId || (item.storageTarget === "github" && item.name === assetName && item.storageId === acc.id));

            let resolvedParentId: string | null = instanceFolderId;
            if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
              resolvedParentId = existingFile.parentId;
            }

            syncedItemsForAcc.push({
              id: existingFile ? existingFile.id : sanitizedId,
              name: existingFile ? existingFile.name : assetName,
              size: assetSize || (existingFile ? existingFile.size : 0),
              type: fileType,
              parentId: resolvedParentId,
              createdAt: asset.created_at || (existingFile?.createdAt || new Date().toISOString()),
              downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
              filePath: directDownloadUrl,
              sourceUrl: directDownloadUrl,
              storageTarget: "github",
              storage_provider: "github",
              storageId: acc.id,
              cloudFileId: assetId,
              cloudRef: directDownloadUrl,
              cloudIdentifier: cleanRepo,
              cloudKey: assetName,
              is_private: Boolean(acc.is_private),
              isFavorite: existingFile?.isFavorite,
              isRemoteUpload: existingFile?.isRemoteUpload
            });
          }
        }

        const reconcileRes = reconcileStorageFilesInDb("github", syncedItemsForAcc, acc.id);
        console.log(`[Cloud Sync GitHub ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted}`);
        allSyncedItems.push(...syncedItemsForAcc);
      } catch (err) {}
    }

    return getFilesByStorageFromDb("github");
  }

  if (service === "huggingface") {
    const hfStorages = storages.filter(s => s.provider === "huggingface" && s.is_active !== false);
    if (hfStorages.length === 0) {
      throw new Error("No active Hugging Face accounts configured");
    }

    const allSyncedItems: FileItem[] = [];
    let lastSyncError: Error | null = null;
    let successfulAccounts = 0;

    for (const acc of hfStorages) {
      const token = (acc.credentials?.token || "").replace(/^Bearer\s+/i, "").trim();
      const repo = acc.credentials?.repo?.trim();
      if (!token || !repo) continue;

      const { repoId: cleanRepo, repoType: initialType } = normalizeHuggingFaceRepo(repo, acc.credentials?.repoType as string);
      const headers = {
        Authorization: `Bearer ${token}`,
        "User-Agent": "PersonalFileManager/2.1.0"
      };

      try {
        const candidateTypes: Array<"dataset" | "model" | "space"> = Array.from(new Set([initialType, "dataset", "model", "space"]));
        let resolvedType: "dataset" | "model" | "space" = initialType;
        let defaultBranch = "main";
        let repoInfoOk = false;

        for (const rType of candidateTypes) {
          const endpointType = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
          const infoRes = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}`, {
            headers,
            signal: AbortSignal.timeout(10000)
          });
          if (infoRes.ok) {
            const infoJson = (await infoRes.json()) as any;
            resolvedType = rType;
            defaultBranch = infoJson.defaultBranch || "main";
            repoInfoOk = true;
            break;
          }
          if (infoRes.status === 401 || infoRes.status === 403) {
            throw new Error(`Hugging Face authorization failed for "${cleanRepo}" (HTTP ${infoRes.status})`);
          }
        }

        if (!repoInfoOk) {
          throw new Error(`Hugging Face repository "${cleanRepo}" not found`);
        }

        const instanceFolderId = `instance-folder-${acc.id}`;
        insertOrUpdateFolderInDb({
          id: instanceFolderId,
          name: acc.label,
          parentId: "provider-huggingface",
          color: "amber",
          isCloudFolder: true,
          cloudService: "huggingface",
          storageId: acc.id
        });

        const syncedItemsForAcc: FileItem[] = [];
        const existingHfFiles = db.files.filter(f => f.storageId === acc.id || f.storageTarget === "huggingface");
        const rawEntriesByPath = new Map<string, any>();

        try {
          for await (const item of listFiles({
            repo: { type: resolvedType, name: cleanRepo },
            accessToken: token,
            recursive: true,
            revision: defaultBranch
          })) {
            if (item && item.path) {
              rawEntriesByPath.set(item.path, item);
            }
          }
        } catch (hubListErr: any) {
          console.warn(`[Cloud Sync HuggingFace ${acc.label}] listFiles SDK fallback triggered:`, hubListErr?.message || hubListErr);
        }

        if (rawEntriesByPath.size === 0) {
          const endpointType = resolvedType === "model" ? "models" : resolvedType === "space" ? "spaces" : "datasets";
          let nextTreeUrl: string | null = `https://huggingface.co/api/${endpointType}/${cleanRepo}/tree/${encodeURIComponent(defaultBranch)}?recursive=true`;
          while (nextTreeUrl) {
            const treeRes: Response = await fetch(nextTreeUrl, {
              headers: { ...headers, Accept: "application/json" },
              signal: AbortSignal.timeout(12000)
            });
            if (!treeRes.ok) {
              if (treeRes.status === 401 || treeRes.status === 403) {
                throw new Error(`Hugging Face authorization failed listing files for "${cleanRepo}" (HTTP ${treeRes.status})`);
              }
              break;
            }
            const treeItems = (await treeRes.json()) as any[];
            if (Array.isArray(treeItems)) {
              for (const item of treeItems) {
                if (item && item.path && !rawEntriesByPath.has(item.path)) {
                  rawEntriesByPath.set(item.path, item);
                }
              }
            }
            const linkHeader: string = treeRes.headers.get("link") || "";
            const nextMatch: RegExpMatchArray | null = linkHeader.match(/<([^>]+)>;\s*rel="next"/i);
            nextTreeUrl = nextMatch ? nextMatch[1] : null;
          }
        }

        for (const item of rawEntriesByPath.values()) {
          if (item.type !== "file") continue;
          if (!item.path || item.path === ".gitattributes" || item.path.startsWith(".git")) continue;

          const fileName = path.basename(item.path);
          const pathHash = crypto.createHash("sha1").update(item.path).digest("hex").slice(0, 10);
          const sanitizedId = `hf-${cleanRepo.replace(/[^a-zA-Z0-9-_]/g, "_")}-${pathHash}-${fileName.replace(/[^a-zA-Z0-9-_.]/g, "_").slice(0, 40)}`;
          const ext = path.extname(fileName).toLowerCase();
          let fileType = "raw";
          if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
          else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
          else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
          else if (ext === ".pdf") fileType = "pdf";
          else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
          else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";

          const encodedItemPath = item.path.split("/").map((seg: string) => encodeURIComponent(seg)).join("/");
          const basePrefix = resolvedType === "model" ? "" : `${resolvedType}s/`;
          const directDownloadUrl = `https://huggingface.co/${basePrefix}${cleanRepo}/resolve/${encodeURIComponent(defaultBranch)}/${encodedItemPath}`;
          const existingFile = existingHfFiles.find(
            f => f.id === sanitizedId || (f.storageId === acc.id && (f.cloudKey === item.path || f.name === fileName))
          );

          let resolvedParentId: string | null = instanceFolderId;
          if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root" && !existingFile.parentId.startsWith("provider-")) {
            resolvedParentId = existingFile.parentId;
          }

          syncedItemsForAcc.push({
            id: existingFile ? existingFile.id : sanitizedId,
            name: existingFile ? existingFile.name : fileName,
            size: Number(item.size || item.lfs?.size || (existingFile ? existingFile.size : 0) || 0),
            type: fileType,
            parentId: resolvedParentId,
            createdAt: existingFile?.createdAt || new Date().toISOString(),
            downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
            filePath: directDownloadUrl,
            sourceUrl: directDownloadUrl,
            storageTarget: "huggingface",
            storage_provider: "huggingface",
            storageId: acc.id,
            cloudFileId: item.oid || item.path,
            cloudRef: directDownloadUrl,
            cloudIdentifier: cleanRepo,
            cloudKey: item.path,
            is_private: Boolean(acc.is_private),
            isFavorite: existingFile?.isFavorite,
            isRemoteUpload: existingFile?.isRemoteUpload
          });
        }

        const reconcileRes = reconcileStorageFilesInDb("huggingface", syncedItemsForAcc, acc.id);
        console.log(`[Cloud Sync HuggingFace ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted} (${syncedItemsForAcc.length} remote files)`);
        allSyncedItems.push(...syncedItemsForAcc);
        successfulAccounts++;
      } catch (err: any) {
        console.error(`[Cloud Sync HuggingFace Error for ${acc.label}]:`, err?.message || err);
        lastSyncError = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (successfulAccounts === 0 && lastSyncError) {
      throw lastSyncError;
    }

    return getFilesByStorageFromDb("huggingface");
  }
  
  if (service === "koofr") {
    const koofrStorages = storages.filter(s => s.provider === "koofr" && s.is_active !== false);
    if (koofrStorages.length === 0) {
      return getFilesByStorageFromDb("koofr");
    }

    const allSyncedItems: FileItem[] = [];

    for (const acc of koofrStorages) {
      const username = acc.credentials?.username?.trim();
      const password = (acc.credentials?.appPassword || acc.credentials?.password)?.trim();
      const endpoint = (acc.credentials?.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
      const subfolder = (acc.credentials?.subfolder || acc.credentials?.folderPath || "").replace(/^\/+|\/+$/g, "");
      if (!username || !password) continue;

      try {
        const client = createWebDAVClient(endpoint, { username, password });
        const listPath = subfolder ? `/${subfolder}` : "/";
        const contents = (await client.getDirectoryContents(listPath)) as any[];

        if (Array.isArray(contents)) {
          const instanceFolderId = `instance-folder-${acc.id}`;
          insertOrUpdateFolderInDb({
            id: instanceFolderId,
            name: acc.label,
            parentId: "provider-koofr",
            color: "blue",
            isCloudFolder: true,
            cloudService: "koofr",
            storageId: acc.id
          });

          const syncedItemsForAcc: FileItem[] = [];

          for (const item of contents) {
            if (item.type !== "file") continue;
            const fileName = item.basename || path.basename(item.filename);
            if (!fileName || fileName === "." || fileName === "..") continue;

            const sanitizedId = `koofr-${acc.id}-${encodeURIComponent(fileName).replace(/[^a-zA-Z0-9-_.]/g, "_")}`;
            const ext = path.extname(fileName).toLowerCase();
            let fileType = "raw";
            if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
            else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
            else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
            else if (ext === ".pdf") fileType = "pdf";
            else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
            else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";

            const relKey = subfolder ? `${subfolder}/${fileName}` : fileName;
            const existingFile = db.files.find(f => f.id === sanitizedId || (f.storageTarget === "koofr" && f.cloudKey === relKey && f.storageId === acc.id));

            let resolvedParentId: string | null = instanceFolderId;
            if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
              resolvedParentId = existingFile.parentId;
            }

            syncedItemsForAcc.push({
              id: existingFile ? existingFile.id : sanitizedId,
              name: existingFile ? existingFile.name : fileName,
              size: item.size || (existingFile ? existingFile.size : 0),
              type: fileType,
              parentId: resolvedParentId,
              createdAt: item.lastmod ? new Date(item.lastmod).toISOString() : (existingFile?.createdAt || new Date().toISOString()),
              downloadUrl: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
              filePath: `/api/files/download/${existingFile ? existingFile.id : sanitizedId}`,
              storageTarget: "koofr",
              storage_provider: "koofr",
              storageId: acc.id,
              cloudFileId: relKey,
              cloudRef: `${endpoint}/${encodeURIComponent(relKey)}`,
              cloudIdentifier: username,
              cloudKey: relKey,
              is_private: Boolean(acc.is_private !== false),
              isFavorite: existingFile?.isFavorite,
              isRemoteUpload: existingFile?.isRemoteUpload
            });
          }

          const reconcileRes = reconcileStorageFilesInDb("koofr", syncedItemsForAcc, acc.id);
          console.log(`[Cloud Sync Koofr ${acc.label}] Reconciled: +${reconcileRes.added} ~${reconcileRes.updated} -${reconcileRes.deleted}`);
          allSyncedItems.push(...syncedItemsForAcc);
        }
      } catch (err) {
        console.error(`[Koofr Sync Error for ${acc.label}]:`, err);
      }
    }

    return getFilesByStorageFromDb("koofr");
  }

  return [];
}


// --- Live Sync API ---
app.all("/api/files/cloud/sync", async (req, res) => {
  const service = (req.query.service || req.body.service) as string;
  if (!service) {
    return res.status(400).json({ success: false, isConnected: false, message: "Service parameter is required" });
  }

  const db = getMetadata();
  const cfg = db.settings?.cloud || {};

  // 1. Validate connection status before initiating sync
  const isConnected = await isCloudConfigured(service, cfg);
  if (!isConnected) {
    console.warn(`[API Cloud Sync] Service "${service}" is not connected/configured.`);
    return res.json({
      success: false,
      isConnected: false,
      errorType: "not_connected",
      message: "Storage is not Connected"
    });
  }

  try {
    const syncedFiles = await syncCloudFiles(service, db);
    return res.json({
      success: true,
      isConnected: true,
      service,
      count: syncedFiles.length,
      message: "Live sync completed successfully.",
      files: syncedFiles
    });
  } catch (err: any) {
    console.error(`[API Cloud Sync Error for ${service}]:`, err);
    let errMsg = err.message || "Connection or sync error";
    if (errMsg.includes("invalid_grant")) errMsg = "Invalid or expired OAuth refresh token";
    else if (errMsg.includes("ENOTFOUND")) errMsg = "Network unreachable or DNS lookup failed";
    else if (errMsg.includes("403")) errMsg = "Permission denied or invalid API credentials";
    else if (errMsg.includes("401")) errMsg = "Unauthorized credentials";

    return res.json({
      success: false,
      isConnected: true,
      errorType: "sync_failed",
      message: `Sync Failed: ${errMsg}`
    });
  }
});

// Auto-Health Check & Reconnect background interval (every 60 seconds)
setInterval(async () => {
  try {
    const db = getMetadata();
    const cfg = db.settings?.cloud;
    if (!cfg) return;

    const updatedQuotas = await calculateAllCloudQuotas(db, db.settings?.language || "en", false);
    db.settings.cloudQuotas = updatedQuotas;
    saveMetadata(db);
  } catch (err) {
    console.error("[Auto Health-Check Error]", err);
  }
}, 60 * 1000);

// Pending telegram auth sessions map
const pendingTelegramAuth: Record<string, { client: any; phoneCodeHash: string; phoneNumber: string; apiId: number; apiHash: string }> = {};

const handleTelegramSendCode = async (req: any, res: any) => {
  try {
    const { apiId, apiHash, phoneNumber } = req.body;
    if (!apiId || !apiHash || !phoneNumber) {
      return res.status(400).json({ success: false, message: "API ID، API Hash و شماره موبایل الزامی هستند." });
    }
    const session = new StringSession("");
    const client = new TelegramClient(session, parseInt(apiId, 10), apiHash, { connectionRetries: 2 });
    await Promise.race([
      client.connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram client connection timed out")), 7000))
    ]);
    try {
      const result = await client.sendCode(
        {
          apiId: parseInt(apiId, 10),
          apiHash: apiHash
        },
        phoneNumber
      );
      const authKey = "tg-auth-" + Date.now();
      pendingTelegramAuth[authKey] = {
        client,
        phoneCodeHash: result.phoneCodeHash,
        phoneNumber,
        apiId: parseInt(apiId, 10),
        apiHash
      };
      res.json({ success: true, authKey });
    } catch (err: any) {
      try {
        await Promise.race([client.disconnect(), new Promise(r => setTimeout(r, 1000))]);
      } catch (e) {}
      throw err;
    }
  } catch (err: any) {
    console.error("[Telegram Send Code Error]", err);
    res.status(400).json({ success: false, message: err.message || "خطا در ارسال کد تایید تلگرام" });
  }
};

const handleTelegramVerifyCode = async (req: any, res: any) => {
  try {
    const { authKey, phoneCode, password, storageId } = req.body;
    const authData = pendingTelegramAuth[authKey];
    if (!authData) {
      return res.status(400).json({ success: false, message: "نشست منقضی شده است، لطفاً مجدداً شماره موبایل را وارد نمایید." });
    }
    const { client, phoneNumber, phoneCodeHash, apiId, apiHash } = authData;

    try {
      await client.invoke(
        new Api.auth.SignIn({
          phoneNumber: String(phoneNumber).trim(),
          phoneCodeHash: String(phoneCodeHash).trim(),
          phoneCode: String(phoneCode).trim()
        })
      );
    } catch (signInErr: any) {
      if (signInErr.errorMessage === "SESSION_PASSWORD_NEEDED") {
        if (!password || !String(password).trim()) {
          return res.status(400).json({
            success: false,
            message: "SESSION_PASSWORD_NEEDED"
          });
        }
        await signInWithPassword(
          client,
          { apiId, apiHash },
          {
            password: async () => String(password).trim(),
            onError: (err: any) => { throw err; }
          }
        );
      } else {
        try {
          await Promise.race([client.disconnect(), new Promise(r => setTimeout(r, 1000))]);
        } catch (e) {}
        delete pendingTelegramAuth[authKey];
        throw signInErr;
      }
    }

    const sessionString = client.session.save();
    try {
      await Promise.race([client.disconnect(), new Promise(r => setTimeout(r, 1000))]);
    } catch (e) {}
    delete pendingTelegramAuth[authKey];

    // If storageId is passed, save directly to storageRepository & db settings
    if (storageId) {
      try {
        const { getStorageById, saveStorage } = await import("./server/storageRepository");
        const existing = await getStorageById(storageId);
        if (existing) {
          await saveStorage({
            ...existing,
            credentials: {
              ...existing.credentials,
              sessionString,
              phoneNumber,
              mode: "user"
            }
          });
        }
      } catch (saveErr) {
        console.error("[Telegram Save Storage Error]", saveErr);
      }
    }

    const db = getMetadata();
    if (!db.settings) db.settings = {} as any;
    if (!db.settings.cloud) db.settings.cloud = {};
    db.settings.cloud.telegramSessionString = sessionString;
    db.settings.cloud.telegramPhoneNumber = phoneNumber;
    db.settings.cloud.telegramMode = "user";
    saveMetadata(db);

    res.json({ success: true, sessionString });
  } catch (err: any) {
    console.error("[Telegram Verify Code Error]", err);
    let msg = err.message || "کد وارد شده یا رمز دومرحله‌ای نادرست است.";
    if (err.errorMessage === "PHONE_CODE_INVALID") {
      msg = "کد تایید پیامک/تلگرام وارد شده نامعتبر یا نادرست است.";
    } else if (err.errorMessage === "PHONE_CODE_EXPIRED") {
      msg = "کد تایید منقضی شده است. لطفاً مجدداً درخواست ارسال کد دهید.";
    } else if (err.errorMessage === "PASSWORD_HASH_INVALID") {
      msg = "رمز عبور تایید دومرحله‌ای (2FA) اشتباه است.";
    }

    // Attempt to disconnect if still in pending
    try {
      const authKey = req.body.authKey;
      if (authKey && pendingTelegramAuth[authKey]) {
        await pendingTelegramAuth[authKey].client.disconnect();
        delete pendingTelegramAuth[authKey];
      }
    } catch (e) {}

    res.status(400).json({ success: false, message: msg });
  }
};

app.post("/api/settings/telegram/send-code", handleTelegramSendCode);
app.post("/api/telegram/send-code", handleTelegramSendCode);

app.post("/api/settings/telegram/verify-code", handleTelegramVerifyCode);
app.post("/api/telegram/verify-code", handleTelegramVerifyCode);

// 1. Get all files and folders
app.get("/api/files", async (req, res) => {
  const db = getMetadata();
  let diskSpace = { total: 2 * 1024 * 1024 * 1024, free: 2 * 1024 * 1024 * 1024 };
  try {
    const stats = fs.statfsSync(ROOT_DIR);
    diskSpace = {
      total: stats.blocks * stats.bsize,
      free: stats.bavail * stats.bsize
    };
  } catch (e) {
    // Fallback if statfs fails
  }

  const { getAllStorages } = await import("./server/storageRepository");
  const allStorages = await getAllStorages();
  const folderMap = new Map<string, FolderItem>();
  
  const providerDisplayNames: Record<string, string> = {
    telegram: "Telegram Cloud",
    gdrive: "Google Drive",
    koofr: "Koofr WebDAV",
    github: "GitHub Releases",
    huggingface: "Hugging Face Datasets",
    backblaze: "Backblaze B2",
    local: "Local Storage"
  };

  const providerColors: Record<string, string> = {
    telegram: "sky",
    gdrive: "emerald",
    backblaze: "red",
    github: "violet",
    huggingface: "amber",
    koofr: "blue",
    local: "gray"
  };

  // Create folders directly at root for all active storages
  const activeStorages = allStorages.filter(s => s.is_active === true);

  // 1. Create provider root folders dynamically for active providers
  const activeProviders = Array.from(new Set(activeStorages.map(s => s.provider)));
  for (const provider of activeProviders) {
    const providerFolderId = `provider-${provider}`;
    folderMap.set(providerFolderId, {
      id: providerFolderId,
      name: providerDisplayNames[provider] || provider,
      parentId: null,
      color: providerColors[provider] || "blue",
      isCloudFolder: true,
      cloudService: provider
    });
  }

  // 2. Ensure all active storages have their instance folder present inside their provider root
  for (const storage of activeStorages) {
    const instanceFolderId = `instance-folder-${storage.id}`;
    const providerFolderId = `provider-${storage.provider}`;
    const folderItem: FolderItem = {
      id: instanceFolderId,
      name: storage.label,
      parentId: providerFolderId,
      color: providerColors[storage.provider] || "blue",
      isCloudFolder: true,
      cloudService: storage.provider,
      storageId: storage.id
    };
    insertOrUpdateFolderInDb(folderItem);
    folderMap.set(instanceFolderId, folderItem);
  }

  // 3. Add database folders with normalized parentId
  for (const f of db.folders) {
    if (f.id.startsWith("provider-")) continue;
    if (f.id.startsWith("instance-folder-")) {
      const storageId = f.id.replace("instance-folder-", "");
      const storage = activeStorages.find(s => s.id === storageId);
      if (!storage) continue;
      folderMap.set(f.id, {
        ...f,
        name: storage.label || f.name,
        parentId: `provider-${storage.provider}`,
        color: providerColors[storage.provider] || f.color || "blue",
        isCloudFolder: true,
        cloudService: storage.provider,
        storageId: storage.id
      });
      continue;
    }

    if (f.storageId && !activeStorages.some(s => s.id === f.storageId)) {
      continue;
    }

    if (f.parentId && f.parentId.startsWith("instance-folder-")) {
      const pStorageId = f.parentId.replace("instance-folder-", "");
      if (!activeStorages.some(s => s.id === pStorageId)) {
        continue;
      }
    }

    let parentId = f.parentId === "null" || f.parentId === "root" || f.parentId === "" ? null : f.parentId;
    folderMap.set(f.id, {
      ...f,
      parentId
    });
  }

  const allFolders = Array.from(folderMap.values());

  // Temporary download artifacts must never appear in the file manager.
  // Cloud uploads are reconciled from their provider; local files belong in uploads/.
  const appTempDir = resolveAppTempDir(db.settings?.tempDirPath);
  const validFiles = (db.files || []).filter(file => {
     if (path.resolve(appTempDir) !== path.resolve(UPLOADS_DIR) && isPathInsideDirectory(file.filePath, appTempDir)) return false;
     if (file.storageId) {
        const s = activeStorages.find(st => st.id === file.storageId);
        if (!s) return false;
     }
     return true;
  });
  
  const enrichedFiles = validFiles.map((file) => {
    // Ensure file parentId is placed into its instance folder if parentId was empty or pointed to root/provider
    let parentId = file.parentId === "null" || file.parentId === "root" || file.parentId === "" ? null : file.parentId;
    if (file.storageId && (!parentId || parentId.startsWith("provider-"))) {
      parentId = `instance-folder-${file.storageId}`;
    }

    const rawTarget = file.storageTarget || file.storage_provider || (file.filePath?.startsWith("telegram://") ? "telegram" : "local");
    // Older YouTube records stored the storage instance ID in storageTarget.
    // Resolve that ID to its provider so the file is categorized in the right cloud folder.
    const storage = file.storageId
      ? allStorages.find(s => s.id === file.storageId)
      : allStorages.find(s => s.id === rawTarget) || allStorages.find(s => s.provider === rawTarget);
    const target = storage?.provider || rawTarget;
    const isPrivate = file.is_private === true || file.storageTarget === "github_private" || file.storageTarget === "huggingface_private" || Boolean(storage?.is_private);
    let directUrl = `/api/files/download/${file.id}`;

    if ((target === "github" || target === "github_public") && !isPrivate) {
      const repo = storage?.credentials?.repo || file.cloudIdentifier || "";
      const releaseTag = storage?.credentials?.releaseTag || "storage-v1";
      const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
      const fileName = file.cloudKey || file.name;
      if (cleanRepo) {
        directUrl = `https://github.com/${cleanRepo}/releases/download/${encodeURIComponent(releaseTag)}/${encodeURIComponent(fileName)}`;
      }
    } else if ((target === "huggingface" || target === "huggingface_public") && !isPrivate) {
      const repo = storage?.credentials?.repo || file.cloudIdentifier || "";
      const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, storage?.credentials?.repoType as string);
      const fileName = file.cloudKey || file.name;
      if (file.cloudRef && file.cloudRef.startsWith("http")) {
        directUrl = `${file.cloudRef}${file.cloudRef.includes("?") ? "&" : "?"}download=true`;
      } else if (cleanRepo) {
        const prefix = repoType === "model" ? "" : `${repoType}s/`;
        const encodedKey = fileName.split("/").map((seg: string) => encodeURIComponent(seg)).join("/");
        directUrl = `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}?download=true`;
      }
    }

    return {
      ...file,
      storageTarget: target,
      storage_provider: target,
      storageId: file.storageId || (storage?.id === rawTarget ? storage.id : undefined),
      is_private: isPrivate,
      parentId,
      direct_url: directUrl,
      directDownloadUrl: directUrl,
      downloadUrl: directUrl
    };
  });

  res.json({ success: true, folders: allFolders, files: enrichedFiles, stats: db.stats, diskSpace });
});

// 2. Create new folder (with bidirectional cloud folder creation)
app.post("/api/folders", async (req, res) => {
  const { name, parentId, color } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, message: "Folder name is required" });
  }

  const { insertOrUpdateFolderInDb } = await import("./server/db");
  const { getStorageById } = await import("./server/storageRepository");

  let isCloudFolder = false;
  let cloudService: StorageTarget | undefined;
  let targetStorageId: string | undefined;
  let createdFolderId = "folder-" + Date.now() + "-" + Math.round(Math.random() * 1000);

  if (parentId) {
    if (parentId.startsWith("provider-")) {
      return res.status(400).json({ success: false, message: "Cannot create folders directly in a provider root. Create them inside a connected account folder." });
    }
    // Determine storage target from parent
    if (parentId.startsWith("instance-folder-")) {
      targetStorageId = parentId.replace("instance-folder-", "");
    } else {
      // Lookup parent in db to find its storageId
      const { getFolderByIdFromDb } = await import("./server/db");
      const pFolder = getFolderByIdFromDb(parentId);
      if (pFolder && pFolder.storageId) {
        targetStorageId = pFolder.storageId;
      }
    }
  }

  if (targetStorageId) {
    const storage = await getStorageById(targetStorageId);
    if (storage) {
      isCloudFolder = true;
      cloudService = storage.provider as StorageTarget;

      // Note: Full bidirectional folder creation (creating real folders in GDrive/B2)
      // would go here using storage.credentials. For now, we simply create a local
      // virtual folder associated with the storage instance.
      // E.g., for B2: createdFolderId = `b2-folder-${name}`;
      if (cloudService === "gdrive") createdFolderId = `gdrive-folder-${createdFolderId}`;
      if (cloudService === "backblaze") createdFolderId = `b2-folder-${createdFolderId}`;
      if (cloudService === "telegram") createdFolderId = `tg-folder-${createdFolderId}`;
    }
  }

  const newFolder: FolderItem = {
    id: createdFolderId,
    name,
    parentId: parentId || null,
    createdAt: new Date().toISOString(),
    color: color || (cloudService === "gdrive" ? "emerald" : cloudService === "backblaze" ? "red" : cloudService === "archive" ? "amber" : cloudService === "telegram" ? "blue" : "gray"),
    isCloudFolder,
    cloudService,
    storageId: targetStorageId
  };

  insertOrUpdateFolderInDb(newFolder);
  res.json({ success: true, folder: newFolder });
});

// 3. Local file upload

app.post("/api/folders/reorder", (req, res) => {
  const { folderIds } = req.body;
  if (!Array.isArray(folderIds)) {
    return res.status(400).json({ success: false, message: "Invalid data" });
  }
  const db = getMetadata();
  const currentFolders = [...db.folders];
  const reordered: any[] = [];
  
  folderIds.forEach(id => {
    const f = currentFolders.find(x => x.id === id);
    if (f) reordered.push(f);
  });
  
  currentFolders.forEach(f => {
    if (!folderIds.includes(f.id)) {
      reordered.push(f);
    }
  });
  
  db.folders = reordered;
  saveMetadata(db);
  
  res.json({ success: true, folders: db.folders });
});

app.post("/api/files/upload", upload.single("file"), async (req, res) => {
  if (req.body.parentId && req.body.parentId.startsWith("provider-")) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ success: false, message: "Cannot upload directly to a provider root. Select an account folder first." });
  }
  if (!req.file) {
    return res.status(400).json({ success: false, message: "No file uploaded" });
  }

  try {
    let storageTarget = (req.body.storageTarget || "local") as StorageTarget;
    const rawParentId = req.body.parentId;
    let parentId = resolveTargetFolderId(storageTarget, rawParentId, req.body.targetFolderId);
    const db = getMetadata();
    const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1000);
    
    // Determine file type
    const ext = path.extname(req.file.originalname).toLowerCase().replace(".", "");
    let type = "raw";
    if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) type = "image";
    else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) type = "video";
    else if (["mp3", "wav", "ogg", "aac", "flac"].includes(ext)) type = "audio";
    else if (["pdf"].includes(ext)) type = "pdf";
    else if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext)) type = "document";
    else if (["txt", "md", "csv"].includes(ext)) type = "text";
    else if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) type = "archive";

    let targetStorageId = req.body.storageId;
    
    // Detect target storage from parentId if not explicitly passed
    if (!targetStorageId && rawParentId) {
      if (rawParentId.startsWith("instance-folder-")) {
        targetStorageId = rawParentId.replace("instance-folder-", "");
      } else if (false) {
        storageTarget = null as any;
      }
    }

    const { getAllStorages, getStorageById } = await import("./server/storageRepository");
    let dbStorage: any = null;

    if (targetStorageId) {
      dbStorage = await getStorageById(targetStorageId);
    } else if (storageTarget && storageTarget !== "local") {
      const allSt = await getAllStorages();
      dbStorage = allSt.find(s => s.provider === storageTarget && s.is_active) || allSt.find(s => s.provider === storageTarget);
    }

    let cloudRef: string | undefined;
    let cloudFileId: string | undefined;
    let cloudKey: string | undefined;
    let cloudIdentifier: string | undefined;
    let isPrivate: boolean | undefined;
    let directUrl: string | undefined;
    let finalStorageTarget: StorageTarget = storageTarget;
    let finalStorageId: string | undefined;

    // Upload to SQLite-configured storage instance if present
    if (dbStorage && dbStorage.is_active) {
      finalStorageTarget = dbStorage.provider;
      finalStorageId = dbStorage.id;
      isPrivate = Boolean(dbStorage.is_private);

      try {
        const cRes = await uploadToStorageInstance(
          dbStorage.id,
          req.file.path,
          req.file.originalname,
          req.file.mimetype,
          req.file.size,
          undefined,
          undefined,
          parentId
        );

        if (cRes && cRes.success) {
          cloudRef = cRes.cloudRef;
          cloudFileId = cRes.cloudFileId;
          cloudKey = cRes.cloudKey;
          cloudIdentifier = cRes.cloudIdentifier;
          isPrivate = cRes.isPrivate ?? isPrivate;
          if (!isPrivate && cloudRef?.startsWith("http")) {
            directUrl = cloudRef;
          }

          // Clean up local temp file as file is now on remote storage
          if (fs.existsSync(req.file.path)) {
            try { fs.unlinkSync(req.file.path); } catch (e) {}
          }
        }
      } catch (err: any) {
        console.error(`[Upload to Storage Instance ${dbStorage.id} Error]`, err);
        return res.status(500).json({ success: false, message: `Upload to storage failed: ${err.message}` });
      }
    } else if (storageTarget && storageTarget !== "local") {
      // Legacy cloud forwarder
      forwardToCloudStorage(req.file.path, req.file.originalname, req.file.mimetype, storageTarget, db.settings.cloud || {})
        .then(cRes => {
          if (cRes && cRes.success) {
            const curDb = getMetadata();
            const targetItem = curDb.files.find(f => f.id === fileId);
            if (targetItem) {
              targetItem.cloudRef = cRes.cloudRef;
              targetItem.cloudFileId = cRes.cloudFileId;
              targetItem.cloudKey = cRes.cloudKey;
              targetItem.cloudIdentifier = cRes.cloudIdentifier;
              targetItem.telegramMessageId = cRes.telegramMessageId;
              targetItem.telegramChatId = cRes.telegramChatId;
              saveMetadata(curDb);
            }
          }
        })
        .catch(err => {
          console.error("[Background Cloud Forward Error]", err);
        });
    }

    const newFile: FileItem = {
      id: fileId,
      name: req.file.originalname,
      size: req.file.size,
      type,
      parentId,
      createdAt: new Date().toISOString(),
      downloadUrl: `/api/files/download/${fileId}`,
      filePath: cloudRef || req.file.path,
      storageTarget: finalStorageTarget,
      storage_provider: finalStorageTarget,
      storageId: finalStorageId,
      is_private: isPrivate,
      cloudRef,
      cloudFileId,
      cloudKey,
      cloudIdentifier,
      direct_url: directUrl,
      directDownloadUrl: directUrl
    };

    db.files.push(newFile);
    db.stats.totalUploadedBytes += req.file.size;
    saveMetadata(db);

    res.json({ success: true, file: newFile });
  } catch (outerErr: any) {
    console.error("[Upload Error]", outerErr);
    res.status(500).json({ success: false, message: outerErr.message });
  }
});

// 4. Remote uploader & Torrent Downloader transfers
const DOWNLOADS_DIR = path.join(ROOT_DIR, "downloads");
if (!fs.existsSync(DOWNLOADS_DIR)) {
  try { fs.mkdirSync(DOWNLOADS_DIR, { recursive: true }); } catch (e) {}
}

const activeTransfers: Record<string, {
  id: string;
  name: string;
  progress: number;
  status: string;
  total: number;
  loaded: number;
  errorMessage?: string;
  type?: "remote" | "youtube" | "torrent" | string;
  storageTarget?: StorageTarget;
  speed?: number;
  url?: string;
  format?: string;
  parentId?: string | null;
  seeds?: number;
  peers?: number;
  _lastLoaded?: number;
  _lastTime?: number;
  _abortController?: AbortController;
  _childProcess?: any;
  _targetPath?: string;
  _targetPrefix?: string;
  _torrent?: any;
  _tempDir?: string;
  _selectedIndices?: number[];
  _customFileNames?: Record<string | number, string>;
  _magnet?: string;
  _infoHash?: string;
  _destStorage?: string;
  _destParentId?: string | null;
  _telegramCaption?: string;
  _customName?: string;
  _zipFiles?: boolean;
  _stream?: any;
  phase?: string;
  sourceStorage?: string;
  destinationStorage?: string;
}> = {};

function sanitizeTransfer(t: any) {
  const sanitized: any = {};
  for (const key in t) {
    if (Object.prototype.hasOwnProperty.call(t, key) && !key.startsWith('_')) {
      sanitized[key] = t[key];
    }
  }
  return sanitized;
}

const sseClients: express.Response[] = [];
const broadcastTransfers = () => {
  if (sseClients.length === 0) return;
  const sanitizedTransfers = Object.values(activeTransfers).map(sanitizeTransfer);
  const payload = JSON.stringify(sanitizedTransfers);
  for (let i = sseClients.length - 1; i >= 0; i--) {
    try {
      sseClients[i].write(`data: ${payload}\n\n`);
    } catch (e) {
      sseClients.splice(i, 1);
    }
  }
};

setInterval(() => {
  const now = Date.now();
  let hasOngoing = false;
  for (const key in activeTransfers) {
    const t = activeTransfers[key] as any;
    const isOngoing = t.status !== "completed" && t.status !== "failed" && t.status !== "paused";
    if (isOngoing) {
      hasOngoing = true;
      if (t._lastTime && t._lastLoaded !== undefined) {
        const timeDiff = (now - t._lastTime) / 1000;
        if (timeDiff > 0) {
          if (t.loaded > t._lastLoaded) {
            const delta = t.loaded - t._lastLoaded;
            if (!t.speed || t.type !== "torrent") {
              const instant = delta / timeDiff;
              t.speed = t.speed && t.speed > 0 ? Math.round(t.speed * 0.35 + instant * 0.65) : Math.round(instant);
            }
            t._lastProgressTime = now;
            t._lastLoaded = t.loaded;
            t._lastTime = now;
          } else if (t._lastProgressTime && now - t._lastProgressTime > 2500 && t.type !== "torrent") {
            t.speed = 0;
            t._lastTime = now;
          }
        }
      } else {
        t._lastLoaded = t.loaded;
        t._lastTime = now;
        t._lastProgressTime = now;
      }
    } else if (t.status === "paused") {
      t.speed = 0;
    } else {
      t.speed = 0;
    }
  }
  if (hasOngoing || sseClients.length > 0) {
    broadcastTransfers();
  }
}, 500);

// Helper: Robust fetch with anti-hotlink referers, IDM-compatible headers, and retry logic
async function fetchRemoteSource(rawUrl: string, signal?: AbortSignal): Promise<{ response: Response; finalUrl: string; originFilename: string }> {
  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl);
  } catch (e: any) {
    throw new Error(`Invalid URL provided: ${rawUrl}`);
  }

  // Derive root referer and host
  const origin = urlObj.origin;
  const hostnameParts = urlObj.hostname.split(".");
  const mainDomain = hostnameParts.length >= 2 ? hostnameParts.slice(-2).join(".") : urlObj.hostname;
  const rootReferer = `${urlObj.protocol}//${mainDomain}/`;

  // Candidate attempts:
  // 1. Root domain referer (e.g. https://soft98.ir/ for dl2.soft98.ir)
  // 2. Subdomain origin referer
  // 3. Direct without Referer
  // 4. URL without query string + root referer
  // 5. URL without query string + no referer
  const attempts: { url: string; headers: Record<string, string> }[] = [
    { url: rawUrl, headers: { "Referer": rootReferer, "Origin": rootReferer } },
    { url: rawUrl, headers: { "Referer": origin + "/", "Origin": origin } },
    { url: rawUrl, headers: {} }
  ];

  if (urlObj.search && urlObj.search.length > 1) {
    const strippedUrl = `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
    attempts.push({ url: strippedUrl, headers: { "Referer": rootReferer } });
    attempts.push({ url: strippedUrl, headers: {} });
  }

  // Standard high-compatibility browser / IDM headers
  const baseHeaders: Record<string, string> = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": "en-US,en;q=0.9,fa;q=0.8",
    "Accept-Encoding": "identity",
    "Sec-Ch-Ua": '"Chromium";v="128", "Not;A=Brand";v="24", "Google Chrome";v="128"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "cross-site",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "Connection": "keep-alive"
  };

  let lastError: any = null;
  let lastStatus = 0;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      console.log(`[Remote Fetch] Strategy ${i + 1}/${attempts.length}: Fetching "${attempt.url}" (Referer: ${attempt.headers["Referer"] || "none"})...`);
      const res = await fetch(attempt.url, {
        headers: { ...baseHeaders, ...attempt.headers },
        signal,
        redirect: "follow"
      });

      if (res.ok) {
        let extractedName = "";
        const cd = res.headers.get("content-disposition");
        if (cd) {
          const utf8Match = cd.match(/filename\*=UTF-8''([^;\r\n]+)/i);
          const standardMatch = cd.match(/filename="?([^";\r\n]+)"?/i);
          if (utf8Match && utf8Match[1]) {
            try { extractedName = decodeURIComponent(utf8Match[1]); } catch (e) {}
          } else if (standardMatch && standardMatch[1]) {
            extractedName = standardMatch[1].trim();
          }
        }
        if (!extractedName) {
          const pathname = new URL(attempt.url).pathname;
          const base = path.basename(pathname);
          if (base && base.trim() && base !== "/") {
            extractedName = decodeURIComponent(base.split("?")[0].split("#")[0]);
          }
        }
        return { response: res, finalUrl: attempt.url, originFilename: extractedName || "remote_file" };
      }

      lastStatus = res.status;
      lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
      console.warn(`[Remote Fetch] Attempt ${i + 1} returned status ${res.status}.`);
    } catch (err: any) {
      if (signal?.aborted) throw err;
      lastError = err;
      console.warn(`[Remote Fetch] Attempt ${i + 1} failed:`, err.message);
    }
  }

  throw lastError || new Error(`Failed to fetch remote URL. (HTTP ${lastStatus})`);
}

app.post("/api/files/remote-info", async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ success: false, message: "URL is required" });
  }

  // 35s timeout to give sufficient time for CDNs and multiple strategy attempts
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => abortController.abort(), 35000);

  try {
    const { response, originFilename, finalUrl } = await fetchRemoteSource(url.trim(), abortController.signal);
    clearTimeout(timeoutId);

    let filename = originFilename || "remote_file";
    const rawContentType = response.headers.get("content-type") || "";
    const parsedMime = rawContentType.split(";")[0].trim().toLowerCase();

    // If filename has no extension or generic, infer from MIME
    const existingExt = path.extname(filename).toLowerCase().replace(/^\./, "");
    if ((!existingExt || existingExt === "bin" || existingExt === "file") && parsedMime) {
      const inferredExt = MIME_TO_EXT_MAP[parsedMime];
      if (inferredExt) {
        if (!existingExt) {
          filename = `${filename}.${inferredExt}`;
        } else {
          filename = `${path.basename(filename, path.extname(filename))}.${inferredExt}`;
        }
      }
    }

    const contentLength = response.headers.get("content-length");
    const totalBytes = contentLength ? parseInt(contentLength, 10) : null;

    if (response.body) {
      try {
        if (typeof (response.body as any).cancel === "function") {
          (response.body as any).cancel();
        }
      } catch (e) {}
    }

    return res.json({
      success: true,
      filename,
      size: totalBytes,
      contentType: parsedMime || getContentTypeForFile(filename),
      finalUrl
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    console.error("[Remote Info Error]", err.message || err);
    return res.status(400).json({
      success: false,
      message: err.message || "Failed to inspect remote URL"
    });
  }
});

app.post("/api/files/remote-upload", async (req, res) => {
  const { url, parentId, targetFolderId, storageTarget, customFilename, telegramCaption } = req.body;
  if (!url) {
    return res.status(400).json({ success: false, message: "URL is required" });
  }

  const transferId = "transfer-" + Date.now();
  const destStorage = (storageTarget || "local") as StorageTarget;
  const destParentId = resolveTargetFolderId(destStorage, parentId, targetFolderId);
  const gdriveFolder = destParentId;
  
  // Initial fallback filename from URL or customFilename
  let filename = customFilename ? customFilename.trim() : "remote_file";
  if (!customFilename || !customFilename.trim()) {
    try {
      const parsedUrl = new URL(url);
      const pathname = parsedUrl.pathname;
      const base = path.basename(pathname);
      if (base && base.trim() && base !== "/") {
        filename = decodeURIComponent(base.split("?")[0].split("#")[0]);
      } else {
        const qFile = parsedUrl.searchParams.get("file") || parsedUrl.searchParams.get("filename") || parsedUrl.searchParams.get("name");
        if (qFile) {
          filename = decodeURIComponent(qFile);
        } else {
          filename = `remote_${Date.now()}`;
        }
      }
    } catch (e) {
      filename = `remote_${Date.now()}`;
    }
  }

  activeTransfers[transferId] = {
    id: transferId,
    name: filename,
    progress: 0,
    status: "connecting",
    total: 0,
    loaded: 0,
    type: "remote",
    storageTarget: destStorage as StorageTarget
  };

  // Start download / streaming pass-through in background
  (async () => {
    try {
      const abortController = new AbortController();
      activeTransfers[transferId]._abortController = abortController;

      const { response, originFilename } = await fetchRemoteSource(url, abortController.signal);
      
      if (customFilename && customFilename.trim()) {
        filename = customFilename.trim();
        const userExt = path.extname(filename);
        const origExt = originFilename ? path.extname(originFilename) : "";
        if (!userExt && origExt) {
          filename = filename + origExt;
        }
      } else if (originFilename && originFilename !== "remote_file") {
        filename = originFilename;
      }

      const rawContentType = response.headers.get("content-type") || "";
      const parsedMime = rawContentType.split(";")[0].trim().toLowerCase();
      
      // If filename has no extension or is generic, infer from Content-Type
      const existingExt = path.extname(filename).toLowerCase().replace(/^\./, "");
      if ((!existingExt || existingExt === "bin" || existingExt === "file") && parsedMime) {
        const inferredExt = MIME_TO_EXT_MAP[parsedMime];
        if (inferredExt) {
          if (!existingExt) {
            filename = `${filename}.${inferredExt}`;
          } else {
            filename = `${path.basename(filename, path.extname(filename))}.${inferredExt}`;
          }
        }
      }

      activeTransfers[transferId].name = filename;

      const contentLength = response.headers.get("content-length");
      const parsedContentLength = contentLength ? Number.parseInt(contentLength, 10) : 0;
      const contentEncoding = (response.headers.get("content-encoding") || "identity").toLowerCase();
      const totalBytes = Number.isFinite(parsedContentLength) && parsedContentLength > 0 && contentEncoding === "identity"
        ? parsedContentLength
        : 0;
      const mimeType = parsedMime || getContentTypeForFile(filename);
      
      activeTransfers[transferId].total = totalBytes;

      if (!response.body) {
        throw new Error("Remote response body stream is null.");
      }

      const fileExt = path.extname(filename);
      const type = classifyFileType(fileExt, mimeType);

      const db = getMetadata();
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1000);

      // 2. Direct Stream-Piping for Cloud Targets (Bypasses local NVMe disk!)
      if (destStorage && destStorage !== "local") {
        const dbStorage = await getStorageById(destStorage);
        const targetProvider = (dbStorage?.provider || destStorage || "").toLowerCase();
        const isBufferedTwoStage = targetProvider.includes("telegram") || targetProvider.includes("huggingface");

        console.log(`[Remote Stream Pipe] Routing "${filename}" directly to cloud storage (${destStorage})...`);
        activeTransfers[transferId].status = isBufferedTwoStage ? "downloading" : "streaming_to_cloud";
        activeTransfers[transferId].loaded = 0;
        activeTransfers[transferId].total = totalBytes;
        activeTransfers[transferId].progress = 0;
        broadcastTransfers();

        let loadedBytes = 0;
        let lastStreamBroadcast = 0;
        const trackingStream = new Transform({
          transform(chunk, encoding, callback) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            loadedBytes += buf.length;
            const transfer = activeTransfers[transferId];
            if (transfer && transfer.status === "downloading") {
              transfer.loaded = totalBytes > 0 ? Math.min(loadedBytes, totalBytes) : loadedBytes;
              if (totalBytes > 0) {
                transfer.total = totalBytes;
                const nextPct = Math.min(49, Math.round((transfer.loaded / totalBytes) * 50));
                transfer.progress = Math.max(transfer.progress || 0, nextPct);
              }
              const now = Date.now();
              if (now - lastStreamBroadcast >= 250) {
                lastStreamBroadcast = now;
                broadcastTransfers();
              }
            }
            callback(null, buf);
          }
        });

        // Convert web ReadableStream to Node Readable and pipe into tracking transform
        const nodeStream = Readable.fromWeb(response.body as any);
        (activeTransfers[transferId] as any)._stream = nodeStream;
        nodeStream.pipe(trackingStream);
        nodeStream.on("error", (err) => trackingStream.destroy(err));

        let lastCloudBroadcast = 0;
        const onCloudUploadProgress = (uploaded: number, uploadedTotal: number = 0) => {
          const transfer = activeTransfers[transferId];
          if (!transfer) return;
          if (transfer.status !== "streaming_to_cloud") {
            transfer.status = "streaming_to_cloud";
            (transfer as any)._lastLoaded = 0;
            (transfer as any)._lastTime = Date.now();
            if (isBufferedTwoStage) {
              transfer.progress = Math.max(transfer.progress || 0, 50);
            }
            broadcastTransfers();
          }
          const effectiveTotal = uploadedTotal > 0 ? uploadedTotal : (totalBytes > 0 ? totalBytes : (loadedBytes > 0 ? loadedBytes : 0));
          transfer.total = effectiveTotal;
          transfer.loaded = effectiveTotal > 0 ? Math.min(uploaded, effectiveTotal) : uploaded;
          if (effectiveTotal > 0) {
            const pct = transfer.loaded / effectiveTotal;
            const nextPct = isBufferedTwoStage
              ? Math.min(99, 50 + Math.round(pct * 50))
              : Math.min(99, Math.round(pct * 100));
            transfer.progress = Math.max(transfer.progress || 0, nextPct);
          }
          const now = Date.now();
          if (now - lastCloudBroadcast >= 250) {
            lastCloudBroadcast = now;
            broadcastTransfers();
          }
        };

        let cloudRes: any;
        let finalProvider: string = destStorage;
        let isPrivate: boolean = false;
        let storageInstanceId: string | undefined = undefined;

        if (dbStorage) {
          finalProvider = dbStorage.provider;
          isPrivate = Boolean(dbStorage.is_private);
          storageInstanceId = dbStorage.id;
          cloudRes = await uploadToStorageInstance(
            dbStorage.id,
            trackingStream,
            filename,
            mimeType,
            totalBytes,
            onCloudUploadProgress,
            telegramCaption,
            destParentId
          );
        } else {
          cloudRes = await streamToCloudStorage(
            trackingStream,
            filename,
            mimeType,
            totalBytes,
            destStorage,
            db.settings.cloud || {},
            onCloudUploadProgress,
            destStorage === "gdrive" ? gdriveFolder : undefined,
            telegramCaption
          );
        }

        if (!cloudRes.success) {
          throw new Error(cloudRes.error || "خطا در استریم به سرویس کلود.");
        }

        const newFile: FileItem = {
          id: fileId,
          name: filename,
          size: loadedBytes,
          type,
          parentId: destParentId,
          createdAt: new Date().toISOString(),
          downloadUrl: `/api/files/download/${fileId}`,
          filePath: `cloud://${finalProvider}/${filename}`,
          sourceUrl: url,
          storageTarget: finalProvider as StorageTarget,
          storage_provider: finalProvider,
          storageId: storageInstanceId,
          is_private: isPrivate,
          isRemoteUpload: true,
          is_remote_upload: true,
          cloudRef: cloudRes.cloudRef,
          cloudFileId: cloudRes.cloudFileId,
          cloudKey: cloudRes.cloudKey,
          cloudIdentifier: cloudRes.cloudIdentifier,
          identifier_or_folder: finalProvider === "archive" ? (cloudRes.cloudIdentifier || db.settings?.cloud?.archiveIdentifier) : (finalProvider === "telegram" ? (cloudRes.telegramChatId || db.settings?.cloud?.telegramChatId) : undefined),
          telegramMessageId: cloudRes.telegramMessageId,
          telegramChatId: cloudRes.telegramChatId
        };

        db.files.push(newFile);
        db.stats.totalUploadedBytes += loadedBytes;
        saveMetadata(db);
        triggerBackgroundQuotaRecalculate();

        activeTransfers[transferId].status = "completed";
        activeTransfers[transferId].progress = 100;
        activeTransfers[transferId].loaded = loadedBytes;
        activeTransfers[transferId].total = loadedBytes;
        activeTransfers[transferId].speed = 0;
        broadcastTransfers();
      } else {
        // 3. Local Storage: Stream directly to disk
        activeTransfers[transferId].status = "downloading";
        broadcastTransfers();
        const fileSavePath = path.join(UPLOADS_DIR, `${Date.now()}-${filename}`);
        activeTransfers[transferId]._targetPath = fileSavePath;
        const writeStream = fs.createWriteStream(fileSavePath);
        activeTransfers[transferId]._stream = writeStream;
        let writeStreamError: any = null;
        writeStream.on("error", (err) => { writeStreamError = err; });

        let loadedBytes = 0;
        let lastLocalBroadcast = 0;
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (writeStreamError) throw writeStreamError;

          const chunk = Buffer.from(value);
          if (!writeStream.write(chunk)) {
            await new Promise<void>((resolve, reject) => {
              const onDrain = () => { cleanup(); resolve(); };
              const onError = (err: any) => { cleanup(); reject(err); };
              const cleanup = () => {
                writeStream.removeListener("drain", onDrain);
                writeStream.removeListener("error", onError);
              };
              writeStream.once("drain", onDrain);
              writeStream.once("error", onError);
            });
          }

          loadedBytes += chunk.length;
          activeTransfers[transferId].loaded = loadedBytes;
          if (totalBytes > 0) {
            const nextPct = Math.min(99, Math.round((loadedBytes / totalBytes) * 100));
            activeTransfers[transferId].progress = Math.max(activeTransfers[transferId].progress || 0, nextPct);
          }
          const now = Date.now();
          if (now - lastLocalBroadcast >= 250) {
            lastLocalBroadcast = now;
            broadcastTransfers();
          }
        }

        await new Promise<void>((resolve, reject) => {
          if (writeStreamError) return reject(writeStreamError);
          writeStream.once("finish", resolve);
          writeStream.once("error", reject);
          writeStream.end();
        });
        delete activeTransfers[transferId]._stream;

        const newFile: FileItem = {
          id: fileId,
          name: filename,
          size: loadedBytes,
          type,
          parentId: destParentId,
          createdAt: new Date().toISOString(),
          downloadUrl: `/api/files/download/${fileId}`,
          filePath: fileSavePath,
          sourceUrl: url,
          storageTarget: destStorage,
          storage_provider: destStorage,
          isRemoteUpload: true,
          is_remote_upload: true
        };

        db.files.push(newFile);
        db.stats.totalUploadedBytes += loadedBytes;
        saveMetadata(db);
        triggerBackgroundQuotaRecalculate();

        delete activeTransfers[transferId]._targetPath;
        delete activeTransfers[transferId]._stream;

        activeTransfers[transferId].status = "completed";
        activeTransfers[transferId].progress = 100;
        activeTransfers[transferId].loaded = loadedBytes;
        activeTransfers[transferId].total = loadedBytes;
        activeTransfers[transferId].speed = 0;
        broadcastTransfers();
      }
    } catch (err: any) {
      console.error("Remote upload failed for:", url, err);
      try { activeTransfers[transferId]._stream?.destroy(); } catch (cleanupError) {}
      delete activeTransfers[transferId]._stream;
      const partialPath = activeTransfers[transferId]._targetPath;
      if (partialPath && fs.existsSync(partialPath)) {
        try { fs.unlinkSync(partialPath); } catch (cleanupError) {}
      }
      activeTransfers[transferId].status = "failed";
      activeTransfers[transferId].errorMessage = err.message || "خطا در دانلود یا استریم فایل";
      triggerBackgroundQuotaRecalculate();
    }
  })();

  res.json({ success: true, transferId, filename });
});

// 5. YouTube video format fetching and advanced downloading
app.post("/api/files/youtube-formats", (req, res) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ success: false, message: "YouTube URL is required" });
  }

  const db = getMetadata();
  const cookies = db.settings?.youtubeCookies || "";
  const ytdlpRawPath = db.settings?.ytdlpPath || "/usr/home/User/bin/yt-dlp";
  const ffmpegPath = db.settings?.ffmpegPath || "/usr/local/bin/ffmpeg";
  const cookiesPath = db.settings?.cookiesPath || "../private/youtube-cookies.txt";

  const ytDlpParts = ytdlpRawPath.trim().split(" ");
  const ytDlpExe = ytDlpParts[0];
  const ytDlpBaseArgs = ytDlpParts.slice(1);

  // If the exe is python/python3, or it exists, or it's simply 'yt-dlp'
  const isYtDlpPresent = ytDlpExe === "yt-dlp" || ytDlpExe.includes("python") || fs.existsSync(ytDlpExe);

  if (isYtDlpPresent) {
    const args = [
      ...ytDlpBaseArgs,
      "--ffmpeg-location",
      ffmpegPath.trim(),
      "-j",
      "--no-playlist",
      "--no-check-certificate"
    ];

    const fullCookiesPath = path.isAbsolute(cookiesPath) ? cookiesPath : path.resolve(process.cwd(), cookiesPath);
    if (fs.existsSync(fullCookiesPath)) {
      args.push("--cookies", fullCookiesPath);
    }
    args.push("--", url);

    // Use spawn with an argument array; shell interpolation is unnecessary and unsafe here.
    const child = spawn(ytDlpExe, args, { shell: false });
    let stdout = "";
    let fallbackStarted = false;
    const runFallbackOnce = () => {
      if (fallbackStarted || res.headersSent) return;
      fallbackStarted = true;
      return runFallback();
    };
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { console.error("[yt-dlp metadata stderr]:", chunk.toString()); });
    child.on("error", () => { runFallbackOnce(); });
    child.on("close", (code) => {
        if (code === 0 && stdout.trim()) {
          try {
            const data = JSON.parse(stdout);
            if (data && data.title) {
              const rawFormats = data.formats || [];
              const formatsList: any[] = [];

              const duration = data.duration || 0;
              // Add standard MP3 option
              formatsList.push({
                formatId: "mp3",
                ext: "mp3",
                quality: "Audio (MP3)",
                size: duration ? duration * 16000 : null,
                note: "فقط صدا (صوتی)"
              });

              const qualityMap: Record<string, string> = {
                "1080p": "1080p (Full HD)",
                "720p": "720p (HD)",
                "480p": "480p (Medium)",
                "360p": "360p (SD)",
                "240p": "240p (Low)"
              };

              const seenQualities = new Set<string>();
              for (const f of rawFormats) {
                const height = f.height;
                if (!height) continue;
                const qKey = height + "p";
                if (qualityMap[qKey] && !seenQualities.has(qKey)) {
                  seenQualities.add(qKey);
                  // Approximate total size by adding average audio size if tbr/vbr is available, or fallback to file size
                  const duration = data.duration || 0;
                  const estimatedAudioSize = 128 * 128 * duration; // ~128kbps audio
                  let size = f.filesize || f.filesize_approx;
                  if (!size && f.tbr && duration) {
                    size = f.tbr * 128 * duration;
                  }
                  if (!size && f.vbr && duration) {
                    size = (f.vbr * 128 * duration) + estimatedAudioSize;
                  }
                  
                  formatsList.push({
                    formatId: qKey,
                    ext: "mp4",
                    quality: qualityMap[qKey],
                    size: size || null,
                    note: f.fps ? `${f.fps}fps, ${f.vcodec || ''}` : ''
                  });
                }
              }

              // Sort formats
              formatsList.sort((a, b) => {
                if (a.formatId === 'mp3') return 1;
                if (b.formatId === 'mp3') return -1;
                return parseInt(b.formatId) - parseInt(a.formatId);
              });

              const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
              const videoId = match ? match[1] : null;

              return res.json({
                success: true,
                title: data.title || data.fulltitle || "YouTube Video",
                thumbnail: data.thumbnail || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null),
                duration: data.duration || 0,
                formats: formatsList
              });
            }
          } catch (e) {
            console.error("Failed to parse yt-dlp metadata JSON:", e);
          }
        }
        return runFallbackOnce();
    });
  } else {
    return runFallback();
  }

  async function runFallback() {
    let videoTitle = "YouTube Video";
    let thumbnail: string | null = null;
    let videoId: string | null = null;

    try {
      const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
      videoId = match ? match[1] : null;
      if (videoId) {
        thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      }
    } catch (e) {}

    if (videoId) {
      // 1. Try YouTube official oEmbed
      try {
        const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
        });
        if (oembedRes.ok) {
          const oembedData = await oembedRes.json();
          if (oembedData && oembedData.title) {
            videoTitle = oembedData.title.trim();
            if (oembedData.thumbnail_url) {
              thumbnail = oembedData.thumbnail_url;
            }
          }
        }
      } catch (e) {}

      // 2. Try NoEmbed fallback if title not obtained
      if (videoTitle === "YouTube Video") {
        try {
          const noembedRes = await fetch(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${videoId}`);
          if (noembedRes.ok) {
            const noembedData = await noembedRes.json();
            if (noembedData && noembedData.title) {
              videoTitle = noembedData.title.trim();
              if (noembedData.thumbnail_url) {
                thumbnail = noembedData.thumbnail_url;
              }
            }
          }
        } catch (e) {}
      }

      // 3. Try scraping YouTube HTML page for title
      if (videoTitle === "YouTube Video") {
        try {
          const ytRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
          });
          if (ytRes.ok) {
            const html = await ytRes.text();
            const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) || html.match(/<title>([^<]+)<\/title>/i);
            if (ogTitle && ogTitle[1]) {
              const cleaned = ogTitle[1].replace(/ - YouTube$/i, "").trim();
              if (cleaned) {
                videoTitle = cleaned;
              }
            }
          }
        } catch (e) {}
      }
    }

    return res.json({
      success: true,
      title: videoTitle,
      thumbnail: thumbnail,
      duration: 210,
      formats: [
        {
          formatId: "1080p",
          ext: "mp4",
          quality: "1080p (Full HD)",
          size: 48000000,
          note: "کیفیت فول اچ‌دی"
        },
        {
          formatId: "720p",
          ext: "mp4",
          quality: "720p (HD)",
          size: 24000000,
          note: "کیفیت اچ‌دی"
        },
        {
          formatId: "480p",
          ext: "mp4",
          quality: "480p (Medium)",
          size: 12000000,
          note: "کیفیت متوسط"
        },
        {
          formatId: "360p",
          ext: "mp4",
          quality: "360p (SD)",
          size: 7500000,
          note: "کیفیت معمولی"
        },
        {
          formatId: "mp3",
          ext: "mp3",
          quality: "Audio (MP3)",
          size: 4500000,
          note: "صدا با کیفیت بالا"
        }
      ]
    });
  }
});

app.post("/api/files/youtube-download", async (req, res) => {
  const { url, parentId, targetFolderId, format, title, storageTarget, telegramCaption } = req.body;
  if (!url) {
    return res.status(400).json({ success: false, message: "YouTube URL is required" });
  }

  const db = getMetadata();
  const cookies = db.settings?.youtubeCookies || "";
  const ytdlpPath = db.settings?.ytdlpPath || "/usr/home/User/bin/yt-dlp";
  const ffmpegPath = db.settings?.ffmpegPath || "/usr/local/bin/ffmpeg";
  const cookiesPath = db.settings?.cookiesPath || "../private/youtube-cookies.txt";
  const destStorage = (storageTarget || "local") as StorageTarget;
  const selectedStorage = destStorage !== "local" ? await getStorageById(destStorage) : null;
  const destStorageProvider = selectedStorage?.provider || (
    destStorage.startsWith("huggingface") ? "huggingface" :
    destStorage.startsWith("github") ? "github" : destStorage
  );
  const destParentId = resolveTargetFolderId(destStorage, parentId, targetFolderId);
  const gdriveFolder = destParentId;

  // Check if cookies are missing or contain test error strings
  const hasCookieError = !cookies || cookies.trim().toLowerCase().includes("expired") || cookies.trim().toLowerCase().includes("error");

  const transferId = "youtube-" + Date.now();
  const isAudioOnly = format === "mp3";

  // Parse a readable name from YouTube link or use passed title
  let videoTitle = title ? title.replace(/[\\/:*?"<>|]/g, "_") : "YouTube Video";
  if (!title) {
    try {
      const ytUrl = new URL(url);
      const videoId = ytUrl.searchParams.get("v");
      if (videoId) {
        videoTitle = `YouTube Video [${videoId}]`;
      } else if (ytUrl.pathname.includes("shorts/")) {
        const parts = ytUrl.pathname.split("/");
        const shortId = parts[parts.length - 1];
        videoTitle = `YouTube Short [${shortId}]`;
      }
    } catch (e) {
      videoTitle = "YouTube Video Link";
    }
  }

  // Include quality in filename for video, but keep clean for MP3
  const targetBaseTitle = isAudioOnly ? videoTitle : `${videoTitle}.${format}`;
  const targetFilename = isAudioOnly ? `${videoTitle}.mp3` : `${targetBaseTitle}.mp4`;

  activeTransfers[transferId] = {
    id: transferId,
    name: targetFilename,
    progress: 0,
    status: "fetching_metadata",
    total: 0,
    loaded: 0,
    type: "youtube",
    storageTarget: destStorage as StorageTarget,
    url: url,
    format: format,
    parentId: destParentId
  };

  // Only attempt real child process if yt-dlp binary is present on disk OR configured as global executable
  const ytDlpParts = ytdlpPath.trim().split(" ");
  const ytDlpExe = ytDlpParts[0];
  const ytDlpBaseArgs = ytDlpParts.slice(1);
  const isYtDlpPresent = ytDlpExe === "yt-dlp" || ytDlpExe.includes("python") || fs.existsSync(ytDlpExe);

  if (isYtDlpPresent) {
    try {
      console.log(`[YouTube Downloader] Attempting real yt-dlp download from path: ${ytdlpPath}`);
      const baseTempDir = resolveAppTempDir(db.settings?.tempDirPath);
      const downloadDir = destStorage === "local" ? UPLOADS_DIR : baseTempDir;
      fs.mkdirSync(downloadDir, { recursive: true });
      const filePrefix = `${Date.now()}-`;
      const outPath = path.join(downloadDir, filePrefix + targetBaseTitle.replace(/[\\/:*?"<>|]/g, "_") + ".%(ext)s");
      activeTransfers[transferId]._targetPrefix = filePrefix;

      const args = [
        ...ytDlpBaseArgs,
        "--ffmpeg-location",
        ffmpegPath.trim(),
        "-o", outPath,
        "--newline",
        "--progress",
        "--no-colors",
        "--progress-template",
        "download:__ND_PROGRESS__%(progress.filename)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.fragment_index)s|%(progress.fragment_count)s",
        "--no-playlist",
        "--no-check-certificate"
      ];

      // Use cookies if cookies file is configured and present
      const fullCookiesPath = path.isAbsolute(cookiesPath) ? cookiesPath : path.resolve(process.cwd(), cookiesPath);
      if (fs.existsSync(fullCookiesPath)) {
        args.push("--cookies", fullCookiesPath);
        console.log(`[YouTube Downloader] Using cookies file at: ${fullCookiesPath}`);
      } else if (cookies) {
        // Try creating on the fly
        try {
          const parentDir = path.dirname(fullCookiesPath);
          if (!fs.existsSync(parentDir)) {
            fs.mkdirSync(parentDir, { recursive: true });
          }
          fs.writeFileSync(fullCookiesPath, cookies, "utf-8");
          args.push("--cookies", fullCookiesPath);
          console.log(`[YouTube Downloader] Dynamically created and used cookies file at: ${fullCookiesPath}`);
        } catch (cookieErr) {
          console.error("[YouTube Downloader] Failed to write cookies file:", cookieErr);
        }
      }

      // Add format selection
      if (isAudioOnly) {
        args.push("-x", "--audio-format", "mp3");
      } else {
        if (format === "1080p") args.push("-f", "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best");
        else if (format === "720p") args.push("-f", "bestvideo[height<=720]+bestaudio/best[height<=720]/best");
        else if (format === "480p") args.push("-f", "bestvideo[height<=480]+bestaudio/best[height<=480]/best");
        else if (format === "360p") args.push("-f", "bestvideo[height<=360]+bestaudio/best[height<=360]/best");
        args.push("--merge-output-format", "mp4");
      }

      // Keep URL after the option terminator so it cannot be parsed as a yt-dlp flag.
      args.push("--", url);

      const child = spawn(ytDlpExe, args, { shell: false });
      activeTransfers[transferId]._childProcess = child;
      activeTransfers[transferId].status = "fetching_metadata";
      broadcastTransfers();

      // yt-dlp may download separate video and audio streams. Track each output
      // independently and enforce monotonic stage progress so stream transitions never jump backward.
      const ytDlpFileProgress: Record<string, { loaded: number; total: number; fragIndex?: number; fragCount?: number }> = {};
      const streamOrder: string[] = [];
      let hasStructuredProgress = false;
      let highestStageProgress = 0;
      let lastYtBroadcast = 0;
      const throttledBroadcast = () => {
        const now = Date.now();
        if (now - lastYtBroadcast >= 250) {
          lastYtBroadcast = now;
          broadcastTransfers();
        }
      };

      const applyMonotonicDownloadPercent = (transfer: any, downloadPercent: number) => {
        const clampedRaw = Math.max(0, Math.min(100, downloadPercent));
        const mapped = destStorage && destStorage !== "local"
          ? Math.min(49, Math.round((clampedRaw / 100) * 49))
          : Math.min(98, Math.round((clampedRaw / 100) * 98));
        highestStageProgress = Math.max(highestStageProgress, mapped);
        transfer.progress = Math.max(transfer.progress || 0, highestStageProgress);
      };

      const parseYtDlpProgressLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;

        if (line.includes("__ND_PROGRESS__")) {
          hasStructuredProgress = true;
          const payload = line.slice(line.indexOf("__ND_PROGRESS__") + "__ND_PROGRESS__".length);
          const fields = payload.trim().split("|");
          const outputName = fields[0] || "current";
          const downloaded = Number(fields[1]);
          const exactTotal = Number(fields[2]);
          const estimatedTotal = Number(fields[3]);
          const speed = Number(fields[4]);
          const fragIndex = Number(fields[5]);
          const fragCount = Number(fields[6]);
          const total = Number.isFinite(exactTotal) && exactTotal > 0
            ? exactTotal
            : (Number.isFinite(estimatedTotal) && estimatedTotal > 0 ? estimatedTotal : 0);

          if (Number.isFinite(downloaded) && downloaded >= 0) {
            const transfer = activeTransfers[transferId];
            if (!transfer) return;
            if (!streamOrder.includes(outputName)) {
              streamOrder.push(outputName);
            }
            const isSecondStream = streamOrder.length >= 2 && streamOrder[0] !== outputName;
            transfer.status = isAudioOnly || isSecondStream ? "downloading_audio" : "downloading_video";
            ytDlpFileProgress[outputName] = {
              loaded: downloaded,
              total,
              fragIndex: Number.isFinite(fragIndex) && fragIndex > 0 ? fragIndex : undefined,
              fragCount: Number.isFinite(fragCount) && fragCount > 0 ? fragCount : undefined
            };
            const items = Object.values(ytDlpFileProgress);
            const aggregateLoaded = items.reduce((sum, item) => sum + item.loaded, 0);
            const aggregateTotal = items.reduce((sum, item) => sum + Math.max(item.total, item.loaded), 0);
            transfer.loaded = Math.max(transfer.loaded || 0, aggregateLoaded);
            transfer.total = Math.max(transfer.total || 0, aggregateTotal);
            if (Number.isFinite(speed) && speed > 0) transfer.speed = speed;

            let stagePercent = 0;
            if (aggregateTotal > 0) {
              const rawRatio = Math.min(1, aggregateLoaded / aggregateTotal);
              const firstLooksSplit = !isAudioOnly && /\.f\d+\.[^.]+$/i.test(streamOrder[0] || "");
              if (streamOrder.length === 1 && firstLooksSplit) {
                stagePercent = rawRatio * 82;
              } else {
                stagePercent = rawRatio * 100;
              }
            } else {
              const fragItems = items.filter(i => i.fragCount && i.fragCount > 0 && i.fragIndex);
              if (fragItems.length > 0) {
                const avgFragRatio = fragItems.reduce((s, i) => s + Math.min(1, (i.fragIndex || 0) / (i.fragCount || 1)), 0) / items.length;
                const firstLooksSplit = !isAudioOnly && /\.f\d+\.[^.]+$/i.test(streamOrder[0] || "");
                stagePercent = firstLooksSplit && streamOrder.length === 1 ? avgFragRatio * 82 : avgFragRatio * 100;
              }
            }
            if (stagePercent > 0) {
              applyMonotonicDownloadPercent(transfer, stagePercent);
            }
            throttledBroadcast();
          }
          return;
        }

        // Compatibility fallback for yt-dlp builds without the custom progress template.
        if (/\[download\]\s+(?:Destination:|Downloading)/i.test(line) || /\[info\]\s+Downloading .*format/i.test(line)) {
          const transfer = activeTransfers[transferId];
          if (transfer) {
            transfer.status = isAudioOnly ? "downloading_audio" : "downloading_video";
            throttledBroadcast();
          }
        }
        const percentMatch = line.match(/\[download\]\s+([\d.]+)%/);
        if (percentMatch && !hasStructuredProgress) {
          const percent = Math.max(0, Math.min(100, parseFloat(percentMatch[1])));
          const transfer = activeTransfers[transferId];
          if (transfer) {
            transfer.status = isAudioOnly ? "downloading_audio" : "downloading_video";
            applyMonotonicDownloadPercent(transfer, percent);
            const sizeMatch = line.match(/of\s*~?\s*([\d.]+)\s*(KiB|MiB|GiB|B|KB|MB|GB)/i);
            if (sizeMatch) {
              const sizeVal = parseFloat(sizeMatch[1]);
              const unit = sizeMatch[2].toLowerCase();
              const multiplier = (unit === "kib" || unit === "kb") ? 1024
                : (unit === "gib" || unit === "gb") ? 1024 * 1024 * 1024
                : unit === "b" ? 1 : 1024 * 1024;
              const fallbackTotal = Math.round(sizeVal * multiplier);
              transfer.total = Math.max(transfer.total || 0, fallbackTotal);
              transfer.loaded = Math.max(transfer.loaded || 0, Math.round((percent / 100) * fallbackTotal));
            }
            throttledBroadcast();
          }
        }

        if (/\[(Merger|ExtractAudio|VideoRemuxer)\]/i.test(line)) {
          const transfer = activeTransfers[transferId];
          if (transfer) {
            transfer.status = "merging_muxing";
            const mergePct = destStorage && destStorage !== "local" ? 49 : 99;
            highestStageProgress = Math.max(highestStageProgress, mergePct);
            transfer.progress = Math.max(transfer.progress || 0, highestStageProgress);
            broadcastTransfers();
          }
        }
      };

      const outputBuffers: Record<string, string> = { stdout: "", stderr: "" };
      const consumeYtDlpOutput = (streamName: "stdout" | "stderr", chunk: any) => {
        const combined = outputBuffers[streamName] + chunk.toString();
        const parts = combined.split(/\r\n|\n|\r/);
        outputBuffers[streamName] = parts.pop() || "";
        for (const line of parts) parseYtDlpProgressLine(line);
      };
      child.stdout.on("data", (data) => consumeYtDlpOutput("stdout", data));
      child.stderr.on("data", (data) => consumeYtDlpOutput("stderr", data));

      child.on("close", async (code) => {
        try {
          for (const streamName of ["stdout", "stderr"] as const) {
            if (outputBuffers[streamName]) parseYtDlpProgressLine(outputBuffers[streamName]);
          }
          console.log(`[yt-dlp] process finished with exit code ${code}`);
          if (code === 0) {
            activeTransfers[transferId].status = "merging_muxing";
            activeTransfers[transferId].progress = destStorage === "local"
              ? Math.max(activeTransfers[transferId].progress || 0, 99)
              : Math.max(activeTransfers[transferId].progress || 0, 49);
            broadcastTransfers();

            let finalFilePath = outPath;
            let finalFilename = targetFilename;

            // yt-dlp replaces %(ext)s and may leave separate .fNNN stream files.
            // Select the merged/final output, never a .part file or an intermediate stream.
            const outputCandidates = fs.existsSync(downloadDir)
              ? fs.readdirSync(downloadDir)
                  .filter(name => name.startsWith(filePrefix))
                  .filter(name => !/\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(name))
                  .filter(name => !/\.f\d+\.[^.]+$/i.test(name))
                  .filter(name => {
                    try { return fs.statSync(path.join(downloadDir, name)).isFile(); } catch { return false; }
                  })
              : [];
            if (!fs.existsSync(finalFilePath) && outputCandidates.length > 0) {
              const expectedExtension = isAudioOnly ? ".mp3" : ".mp4";
              const chosen = outputCandidates.find(name => name.toLowerCase().endsWith(expectedExtension))
                || outputCandidates.sort((a, b) => fs.statSync(path.join(downloadDir, b)).size - fs.statSync(path.join(downloadDir, a)).size)[0];
              finalFilePath = path.join(downloadDir, chosen);
              finalFilename = chosen.substring(filePrefix.length);
            }

            if (fs.existsSync(finalFilePath) && fs.statSync(finalFilePath).isFile() && fs.statSync(finalFilePath).size > 0) {
              const stats = fs.statSync(finalFilePath);
              const currentDb = getMetadata();
              const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1000);

              // Determine dynamic file type based on extension of the actual file saved on disk
              const ext = path.extname(finalFilePath).toLowerCase().replace(".", "");
              let finalType = isAudioOnly ? "audio" : "video";
              let finalMime = isAudioOnly ? "audio/mpeg" : "video/mp4";
              if (["mp3", "wav", "ogg", "aac", "m4a", "opus"].includes(ext)) {
                finalType = "audio";
                finalMime = `audio/${ext === "mp3" ? "mpeg" : ext}`;
              } else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) {
                finalType = "video";
                finalMime = `video/${ext === "mkv" ? "x-matroska" : ext}`;
              }

              // Ensure video filename contains quality
              if (!isAudioOnly && !finalFilename.includes(`.${format}`)) {
                const fileExt = path.extname(finalFilename);
                const fileBase = path.basename(finalFilename, fileExt);
                finalFilename = `${fileBase}.${format}${fileExt}`;
              }

              let cloudRes: any = null;
              if (destStorage && destStorage !== "local") {
                // Stage 2: Cloud upload occupies the second half of the overall operation.
                activeTransfers[transferId].status = "streaming_to_cloud";
                activeTransfers[transferId].progress = 50;
                activeTransfers[transferId].loaded = 0;
                activeTransfers[transferId].total = stats.size;
                activeTransfers[transferId].speed = 0;
                broadcastTransfers();

                let lastCloudUploadSample = { time: Date.now(), loaded: 0 };
                let lastCloudBroadcast = 0;
                cloudRes = await forwardToCloudStorage(
                  finalFilePath,
                  finalFilename,
                  finalMime,
                  destStorage,
                  currentDb.settings.cloud || {},
                  gdriveFolder,
                  (loaded, total) => {
                    const transfer = activeTransfers[transferId];
                    if (!transfer) return;
                    const effectiveTotal = total > 0 ? total : stats.size;
                    const now = Date.now();
                    const elapsedMs = now - lastCloudUploadSample.time;
                    if (elapsedMs > 0 && loaded > lastCloudUploadSample.loaded) {
                      transfer.speed = Math.round(((loaded - lastCloudUploadSample.loaded) * 1000) / elapsedMs);
                      lastCloudUploadSample = { time: now, loaded };
                    }
                    transfer.loaded = effectiveTotal > 0 ? Math.min(loaded, effectiveTotal) : loaded;
                    transfer.total = effectiveTotal;
                    const nextCloudPct = effectiveTotal > 0
                      ? Math.min(99, 50 + Math.round((transfer.loaded / effectiveTotal) * 50))
                      : 50;
                    transfer.progress = Math.max(transfer.progress || 50, nextCloudPct);
                    if (now - lastCloudBroadcast >= 250) {
                      lastCloudBroadcast = now;
                      broadcastTransfers();
                    }
                  },
                  telegramCaption
                );

                if (!cloudRes.success) {
                  activeTransfers[transferId].status = "failed";
                  activeTransfers[transferId].errorMessage = cloudRes.error || "خطا در آپلود به فضای ابری.";
                  activeTransfers[transferId].speed = 0;
                  broadcastTransfers();
                  return;
                }
                // Delete every temporary artifact from this download after successful cloud upload.
                try {
                  for (const name of fs.readdirSync(downloadDir)) {
                    if (name.startsWith(filePrefix)) fs.rmSync(path.join(downloadDir, name), { recursive: true, force: true });
                  }
                } catch (cleanupError) {
                  console.warn("[yt-dlp] Failed to clean temporary cloud-upload artifacts:", cleanupError);
                }
              }

              const newFile: FileItem = {
                id: fileId,
                name: finalFilename,
                size: stats.size,
                type: finalType,
                parentId: destParentId,
                createdAt: new Date().toISOString(),
                downloadUrl: `/api/files/download/${fileId}`,
                filePath: destStorage && destStorage !== "local"
                  ? `cloud://${destStorageProvider}/${finalFilename}`
                  : finalFilePath,
                sourceUrl: url,
                storageTarget: destStorageProvider,
                storage_provider: destStorageProvider,
                storageId: selectedStorage?.id || cloudRes?.storageId,
                is_private: selectedStorage?.is_private ?? cloudRes?.isPrivate ?? (destStorage.endsWith("_private")),
                isRemoteUpload: true,
                is_remote_upload: true,
                cloudRef: cloudRes?.cloudRef,
                cloudFileId: cloudRes?.cloudFileId,
                cloudKey: cloudRes?.cloudKey,
                cloudIdentifier: cloudRes?.cloudIdentifier,
                identifier_or_folder: destStorageProvider === "archive" ? (cloudRes?.cloudIdentifier || currentDb.settings?.cloud?.archiveIdentifier) : (destStorageProvider === "telegram" ? (cloudRes?.telegramChatId || currentDb.settings?.cloud?.telegramChatId) : undefined),
                telegramMessageId: cloudRes?.telegramMessageId,
                telegramChatId: cloudRes?.telegramChatId
              };

              currentDb.files.push(newFile);
              currentDb.stats.totalUploadedBytes += stats.size;
              saveMetadata(currentDb);
              triggerBackgroundQuotaRecalculate();

              delete activeTransfers[transferId]._targetPrefix;
              delete activeTransfers[transferId]._childProcess;

              activeTransfers[transferId].status = "completed";
              activeTransfers[transferId].progress = 100;
              activeTransfers[transferId].total = stats.size;
              activeTransfers[transferId].loaded = stats.size;
              activeTransfers[transferId].speed = 0;
              broadcastTransfers();
            } else {
              console.error(`[yt-dlp] Final output file was not found after a successful process: ${finalFilePath}`);
              try {
                for (const name of fs.readdirSync(downloadDir)) {
                  if (name.startsWith(filePrefix)) fs.rmSync(path.join(downloadDir, name), { recursive: true, force: true });
                }
              } catch (cleanupError) {
                console.warn("[yt-dlp] Failed to clean missing-output artifacts:", cleanupError);
              }
              activeTransfers[transferId].status = "failed";
              activeTransfers[transferId].errorMessage = "فایل نهایی پس از پایان دانلود و ادغام پیدا نشد؛ فایل ناقص ثبت نشد.";
              activeTransfers[transferId].speed = 0;
              broadcastTransfers();
            }
          } else {
            // Remove incomplete downloads; they must never be registered as finished files.
            try {
              for (const name of fs.readdirSync(downloadDir)) {
                if (name.startsWith(filePrefix)) fs.rmSync(path.join(downloadDir, name), { recursive: true, force: true });
              }
            } catch (cleanupError) {
              console.warn("[yt-dlp] Failed to clean incomplete output:", cleanupError);
            }
            activeTransfers[transferId].status = "failed";
            activeTransfers[transferId].speed = 0;
            if (!activeTransfers[transferId].errorMessage) {
              activeTransfers[transferId].errorMessage = `خطا در اجرای فرآیند yt-dlp (کد خروجی: ${code}). لطفاً کوکی‌ها یا لینک یوتیوب خود را مجدداً چک نمایید.`;
            }
            broadcastTransfers();
          }
        } catch (closeErr: any) {
          console.error("[yt-dlp] Post-download handler exception:", closeErr);
          if (activeTransfers[transferId]) {
            activeTransfers[transferId].status = "failed";
            activeTransfers[transferId].speed = 0;
            activeTransfers[transferId].errorMessage = closeErr?.message || "خطا در پردازش یا آپلود فایل دانلود شده.";
            broadcastTransfers();
          }
        }
      });

      child.on("error", (err) => {
        console.error("[yt-dlp] Child process failed with spawning error:", err);
        try {
          for (const name of fs.readdirSync(downloadDir)) {
            if (name.startsWith(filePrefix)) fs.rmSync(path.join(downloadDir, name), { recursive: true, force: true });
          }
        } catch (cleanupError) {
          console.warn("[yt-dlp] Failed to clean spawn-error output:", cleanupError);
        }
        activeTransfers[transferId].status = "failed";
        activeTransfers[transferId].speed = 0;
        activeTransfers[transferId].errorMessage = `اجرای yt-dlp ناموفق بود: ${err.message || err}`;
        broadcastTransfers();
      });
    } catch (e: any) {
      console.error("[yt-dlp] Spawn handler exception:", e);
      activeTransfers[transferId].status = "failed";
      activeTransfers[transferId].speed = 0;
      activeTransfers[transferId].errorMessage = `اجرای yt-dlp ناموفق بود: ${e?.message || e}`;
      broadcastTransfers();
    }
  } else {
    activeTransfers[transferId].status = "failed";
    activeTransfers[transferId].errorMessage = `فایل اجرایی yt-dlp پیدا نشد: ${ytDlpExe}`;
    broadcastTransfers();
  }

  broadcastTransfers();
  res.json({ success: true, transferId, name: targetFilename });
});

// 6. Get status of remote-uploads / YouTube downloading / Torrent downloading
app.get("/api/transfers/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.setHeader("Content-Encoding", "none");
  res.flushHeaders();

  const sanitizedTransfers = Object.values(activeTransfers).map(sanitizeTransfer);
  res.write(`data: ${JSON.stringify(sanitizedTransfers)}\n\n`);
  sseClients.push(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: keepalive\n\n`);
    } catch (e) {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on("close", () => {
    clearInterval(heartbeat);
    const idx = sseClients.indexOf(res);
    if (idx !== -1) sseClients.splice(idx, 1);
  });
});

app.get("/api/transfers", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  const sanitizedTransfers = Object.values(activeTransfers).map(sanitizeTransfer);
  res.json({ success: true, transfers: sanitizedTransfers });
});

// Torrent Info Inspection Endpoint
app.post("/api/torrent/info", upload.single("torrentFile"), async (req, res) => {
  try {
    let buffer: Buffer | undefined;
    if (req.file) {
      if (req.file.buffer) {
        buffer = req.file.buffer;
      } else if (req.file.path && fs.existsSync(req.file.path)) {
        buffer = fs.readFileSync(req.file.path);
        try { fs.unlinkSync(req.file.path); } catch (e) {}
      }
    }

    const magnet = req.body?.magnet;
    if (!buffer && (!magnet || !magnet.trim())) {
      return res.status(400).json({ success: false, message: "Please provide a valid magnet link or upload a .torrent file" });
    }

    const metadata = await fetchTorrentMetadata({ magnet: magnet?.trim(), buffer });
    return res.json({
      success: true,
      name: metadata.name,
      totalLength: metadata.length,
      seeds: metadata.seeds,
      peers: metadata.peers,
      files: metadata.files,
      metadata,
    });
  } catch (err: any) {
    console.error("[Torrent Info Error]:", err?.message);
    return res.status(500).json({ success: false, message: err?.message || "Failed to inspect torrent metadata" });
  }
});

// Async helper to run torrent download & cloud stream
async function runTorrentDownload(transferId: string, params: {
  magnet?: string;
  infoHash?: string;
  selectedIndices?: number[];
  customFileNames?: Record<string | number, string>;
  destStorage?: string;
  destParentId?: string | null;
  telegramCaption?: string;
  customName?: string;
  zipFiles?: boolean;
}) {
  const {
    magnet,
    infoHash,
    selectedIndices = [],
    customFileNames = {},
    destStorage = "local",
    destParentId = null,
    telegramCaption = "",
    customName,
    zipFiles = false,
  } = params;

  const transfer = activeTransfers[transferId];
  if (!transfer) return;

  try {
    const client = await getWebTorrentClient();
    const cached = infoHash ? getCachedTorrent(infoHash) : null;
    const torrentSource = cached?.buffer || cached?.magnet || magnet || infoHash;

    if (!torrentSource) {
      throw new Error("No torrent source available (missing magnet or .torrent data)");
    }

    const db = getMetadata();
    const baseTempDir = resolveAppTempDir(db.settings?.tempDirPath);
    const tempDir = transfer._tempDir || path.join(baseTempDir, "wt_" + transferId);
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    let torrent = infoHash ? (await client.get(infoHash)) : null;
    if (!torrent) {
      torrent = client.add(torrentSource, {
        path: tempDir,
        announce: defaultTrackers,
        maxConns: 55,
      });
    }
    transfer._torrent = torrent;

    const updateTorrentSwarmStats = () => {
      const peerCount = Math.max(
        torrent.numPeers || 0,
        torrent.wires ? torrent.wires.length : 0,
        torrent._peers ? torrent._peers.size : 0
      );
      const seederWires = torrent.wires ? torrent.wires.filter((w: any) => w.isSeeder).length : 0;
      transfer.peers = peerCount;
      transfer.seeds = seederWires > 0 ? seederWires : peerCount;
    };

    torrent.on("wire", updateTorrentSwarmStats);
    torrent.on("peer", updateTorrentSwarmStats);

    await new Promise<void>((resolve, reject) => {
      let isResolved = false;
      const onErr = (err: any) => {
        console.error(`[Torrent ${transferId}] background error:`, err?.message);
        if (!isResolved) { isResolved = true; reject(err); }
      };
      torrent.on("error", onErr);
      const onReady = () => {
        if (!isResolved) { isResolved = true; resolve(); }
      };
      if (torrent.ready || (torrent.files && torrent.files.length > 0)) {
        onReady();
      } else {
        torrent.once("ready", onReady);
      }
    });
    if (!transfer.name || transfer.name === "Torrent Download") {
      transfer.name = customName || torrent.name;
    }

    // Select only requested files
    const chosenFiles: any[] = [];
    torrent.files.forEach((file: any, idx: number) => {
      file._index = idx;
      if (selectedIndices.length === 0 || selectedIndices.includes(idx)) {
        file.select();
        chosenFiles.push(file);
      } else {
        file.deselect();
      }
    });

    const totalSelectedBytes = chosenFiles.reduce((acc: number, f: any) => acc + (f.length || 0), 0);
    transfer.total = totalSelectedBytes;
    transfer.status = "downloading";
    broadcastTransfers();

    // Track download progress
    torrent.on("download", () => {
      if (transfer.status === "paused") return;
      let loaded = 0;
      for (const f of chosenFiles) {
        loaded += (f.downloaded || 0);
      }
      transfer.loaded = loaded;
      const rawProgress = totalSelectedBytes > 0 
        ? (loaded / totalSelectedBytes) 
        : torrent.progress;

      if (destStorage !== "local") {
        transfer.progress = Math.min(50, Math.round(rawProgress * 50));
      } else {
        transfer.progress = Math.min(99, Math.round(rawProgress * 100));
      }
      transfer.speed = torrent.downloadSpeed || 0;
      updateTorrentSwarmStats();
    });

    // Wait until chosen files are finished
    await new Promise<void>((resolve, reject) => {
      const checkDone = () => {
        const allDone = chosenFiles.length > 0 && chosenFiles.every((f: any) => f.progress === 1);
        if (allDone || torrent.progress === 1) {
          resolve();
          return true;
        }
        return false;
      };

      if (checkDone()) return;

      const onDownloadTick = () => {
        if (checkDone()) {
          torrent.removeListener("download", onDownloadTick);
          torrent.removeListener("done", onDone);
        }
      };
      const onDone = () => {
        torrent.removeListener("download", onDownloadTick);
        torrent.removeListener("done", onDone);
        resolve();
      };

      torrent.on("download", onDownloadTick);
      torrent.once("done", onDone);
      torrent.once("error", (err: any) => {
        torrent.removeListener("download", onDownloadTick);
        torrent.removeListener("done", onDone);
        reject(err);
      });
    });

    // Finalize: save to local storage or stream to cloud destination
    transfer.status = (destStorage === "local" ? "finalizing_local" : "streaming_to_cloud");
    transfer.progress = destStorage === "local" ? 99 : 50;
    broadcastTransfers();

    const storageInstance = destStorage !== "local" ? await getStorageById(destStorage) : null;
    const finalProvider = storageInstance ? storageInstance.provider : destStorage;
    let previousFilesCloudLoaded = 0;
    let lastCloudSpeedSample = { time: Date.now(), loaded: 0 };
    transfer.speed = 0;

    if (zipFiles && chosenFiles.length > 0) {
      const zipFileName = (customName || torrent.name || "Torrent_Archive").replace(/[\\/:"*?<>|]+/g, "_") + ".zip";
      const zipFilePath = path.join(path.dirname(tempDir), `${transferId}.zip`);

      transfer.status = "finalizing_local";
      transfer.progress = 50;
      broadcastTransfers();

      const output = fs.createWriteStream(zipFilePath);
      const archive = new ZipArchive({ zlib: { level: 0 } }); 
      
      const zipPromise = new Promise((resolve, reject) => {
        output.on("close", () => resolve(true));
        archive.on("error", reject);
      });
      archive.pipe(output);

      for (const file of chosenFiles) {
         const filePath = path.join(tempDir, file.path);
         if (fs.existsSync(filePath)) {
            const effectiveFileName = resolveTorrentFileName(file, customFileNames, file._index);
            archive.file(filePath, { name: effectiveFileName });
         }
      }
      await archive.finalize();
      await zipPromise;

      const fileSize = fs.statSync(zipFilePath).size;
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 10000);
      // Download stage is based on selected torrent files; upload stage is based on
      // the actual ZIP payload (including ZIP headers/metadata).
      transfer.total = fileSize;
      transfer.loaded = 0;

      if (destStorage === "local") {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const savePath = path.join(UPLOADS_DIR, `${uniqueSuffix}-${zipFileName}`);
        fs.copyFileSync(zipFilePath, savePath);

        const newFile: FileItem = {
          id: fileId,
          name: zipFileName,
          size: fileSize,
          type: "archive",
          parentId: destParentId === "null" ? null : destParentId,
          createdAt: new Date().toISOString(),
          downloadUrl: `/api/files/download/${fileId}`,
          filePath: savePath,
          sourceUrl: magnet || `torrent:${infoHash}`,
          storageTarget: "local",
          storage_provider: "local",
          is_private: false,
          isRemoteUpload: true,
          is_remote_upload: true,
        };
        db.files.push(newFile);
        db.stats.totalUploadedBytes += fileSize;
        transfer.loaded = fileSize;
        transfer.total = fileSize;
      } else {
        transfer.status = "streaming_to_cloud";
        transfer.progress = 50;
        broadcastTransfers();

        const onCloudProgress = (fileLoaded: number, reportedTotal?: number) => {
          if (transfer.status === "paused") return;
          if (reportedTotal === 0) {
            transfer.loaded = 0;
            transfer.total = 0;
            transfer.progress = 50;
            transfer.speed = 0;
            return;
          }
          const now = Date.now();
          const elapsedMs = now - lastCloudSpeedSample.time;
          if (elapsedMs > 0 && fileLoaded >= lastCloudSpeedSample.loaded) {
            transfer.speed = Math.round(((fileLoaded - lastCloudSpeedSample.loaded) * 1000) / elapsedMs);
          }
          lastCloudSpeedSample = { time: now, loaded: fileLoaded };
          transfer.loaded = fileLoaded;
          transfer.total = reportedTotal || fileSize;
          transfer.progress = transfer.total > 0
            ? 50 + Math.min(50, Math.round((fileLoaded / transfer.total) * 50))
            : 50;
        };

        let cloudRes: any;
        if (storageInstance) {
          cloudRes = await uploadToStorageInstance(
            storageInstance.id,
            zipFilePath,
            zipFileName,
            "application/zip",
            fileSize,
            onCloudProgress,
            telegramCaption,
            destParentId
          );
        } else {
          const readStream = fs.createReadStream(zipFilePath, { highWaterMark: 64 * 1024 });
          cloudRes = await streamToCloudStorage(
            readStream,
            zipFileName,
            "application/zip",
            fileSize,
            destStorage,
            db.settings.cloud || {},
            onCloudProgress,
            destStorage === "gdrive" ? (destParentId || "root") : undefined,
            telegramCaption
          );
        }

        if (cloudRes && cloudRes.success) {
          // Restore the known final payload size after an indeterminate provider upload.
          transfer.loaded = fileSize;
          transfer.total = fileSize;
          const newFile: FileItem = {
            id: fileId,
            name: zipFileName,
            size: fileSize,
            type: "archive",
            parentId: destParentId === "null" ? null : destParentId,
            createdAt: new Date().toISOString(),
            downloadUrl: cloudRes.directDownloadUrl || `/api/files/download/${fileId}`,
            filePath: `cloud://${finalProvider}/${zipFileName}`,
            sourceUrl: magnet || `torrent:${infoHash}`,
            storageTarget: destStorage,
            storage_provider: finalProvider,
            storageId: storageInstance?.id,
            is_private: cloudRes.isPrivate,
            isRemoteUpload: true,
            is_remote_upload: true,
            cloudRef: cloudRes.cloudRef,
            cloudFileId: cloudRes.cloudFileId,
            cloudKey: cloudRes.cloudKey,
            cloudIdentifier: cloudRes.cloudIdentifier,
            telegramMessageId: cloudRes.messageId,
          };
          db.files.push(newFile);
          db.stats.totalUploadedBytes += fileSize;
        } else {
          throw new Error(cloudRes?.error || "Cloud upload of the torrent ZIP failed.");
        }
      }
      
      try { fs.unlinkSync(zipFilePath); } catch (e) {}
    } else {
      const totalUploadBytes = chosenFiles.reduce((sum: number, file: any) => {
        const selectedPath = path.join(tempDir, file.path);
        return sum + (fs.existsSync(selectedPath) ? fs.statSync(selectedPath).size : 0);
      }, 0);
      transfer.total = totalUploadBytes;
      transfer.loaded = 0;

      for (const file of chosenFiles) {
        const filePath = path.join(tempDir, file.path);
        if (!fs.existsSync(filePath)) continue;

        const effectiveFileName = resolveTorrentFileName(file, customFileNames, file._index);
        const fileSize = fs.statSync(filePath).size;
        const ext = path.extname(effectiveFileName).toLowerCase().replace(".", "");

        let type = "raw";
        if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) type = "image";
        else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) type = "video";
        else if (["mp3", "wav", "ogg", "aac", "flac"].includes(ext)) type = "audio";
        else if (["pdf"].includes(ext)) type = "pdf";
        else if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext)) type = "document";
        else if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso"].includes(ext)) type = "archive";

        const mimeType = getContentTypeForFile(effectiveFileName);
        const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 10000);

        if (destStorage === "local") {
          const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
          const savePath = path.join(UPLOADS_DIR, `${uniqueSuffix}-${effectiveFileName}`);
          fs.copyFileSync(filePath, savePath);

          const newFile: FileItem = {
            id: fileId,
            name: effectiveFileName,
            size: fileSize,
            type,
            parentId: destParentId === "null" ? null : destParentId,
            createdAt: new Date().toISOString(),
            downloadUrl: `/api/files/download/${fileId}`,
            filePath: savePath,
            sourceUrl: magnet || `torrent:${infoHash}`,
            storageTarget: "local",
            storage_provider: "local",
            is_private: false,
            isRemoteUpload: true,
            is_remote_upload: true,
          };
          db.files.push(newFile);
          db.stats.totalUploadedBytes += fileSize;
        } else {
          let cloudRes: any;
          const onCloudProgress = (fileLoaded: number, reportedTotal?: number) => {
            if (transfer.status === "paused") return;
            if (reportedTotal === 0) {
              transfer.loaded = 0;
              transfer.total = 0;
              transfer.progress = 50;
              transfer.speed = 0;
              return;
            }
            const totalCloudLoaded = previousFilesCloudLoaded + fileLoaded;
            const now = Date.now();
            const elapsedMs = now - lastCloudSpeedSample.time;
            if (elapsedMs > 0 && totalCloudLoaded >= lastCloudSpeedSample.loaded) {
              transfer.speed = Math.round(((totalCloudLoaded - lastCloudSpeedSample.loaded) * 1000) / elapsedMs);
            }
            lastCloudSpeedSample = { time: now, loaded: totalCloudLoaded };
            transfer.loaded = totalCloudLoaded;
            transfer.total = totalUploadBytes;
            transfer.progress = totalUploadBytes > 0
              ? 50 + Math.min(50, Math.round((totalCloudLoaded / totalUploadBytes) * 50))
              : 50;
          };

          if (storageInstance) {
            cloudRes = await uploadToStorageInstance(
              storageInstance.id,
              filePath,
              effectiveFileName,
              mimeType,
              fileSize,
              onCloudProgress,
              telegramCaption,
              destParentId
            );
          } else {
            const readStream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
            cloudRes = await streamToCloudStorage(
              readStream,
              effectiveFileName,
              mimeType,
              fileSize,
              destStorage,
              db.settings.cloud || {},
              onCloudProgress,
              destStorage === "gdrive" ? (destParentId || "root") : undefined,
              telegramCaption
            );
          }
          
          if (!cloudRes || !cloudRes.success) {
            throw new Error(cloudRes?.error || `Cloud upload failed for ${effectiveFileName}.`);
          }
          previousFilesCloudLoaded += fileSize;

          if (cloudRes && cloudRes.success) {
            const newFile: FileItem = {
              id: fileId,
              name: effectiveFileName,
              size: fileSize,
              type,
              parentId: destParentId === "null" ? null : destParentId,
              createdAt: new Date().toISOString(),
              downloadUrl: cloudRes.directDownloadUrl || `/api/files/download/${fileId}`,
              filePath: `cloud://${finalProvider}/${effectiveFileName}`,
              sourceUrl: magnet || `torrent:${infoHash}`,
            storageTarget: finalProvider as StorageTarget,
            storage_provider: finalProvider,
            storageId: storageInstance?.id,
            is_private: false,
            isRemoteUpload: true,
            is_remote_upload: true,
            cloudRef: cloudRes.cloudRef,
            cloudFileId: cloudRes.cloudFileId,
            cloudKey: cloudRes.cloudKey,
            cloudIdentifier: cloudRes.cloudIdentifier,
            identifier_or_folder: finalProvider === "archive" ? (cloudRes.cloudIdentifier || db.settings?.cloud?.archiveIdentifier) : (finalProvider === "telegram" ? (cloudRes.telegramChatId || db.settings?.cloud?.telegramChatId) : undefined),
            telegramMessageId: cloudRes.telegramMessageId,
            telegramChatId: cloudRes.telegramChatId
          };
          db.files.push(newFile);
          db.stats.totalUploadedBytes += fileSize;
            saveMetadata(db);
        }
      }
    }
    }

    saveMetadata(db);
    triggerBackgroundQuotaRecalculate();

    if (destStorage !== "local") {
      const finalUploadTotal = zipFiles
        ? (transfer.total || 0)
        : (previousFilesCloudLoaded || transfer.total || 0);
      transfer.total = finalUploadTotal;
      transfer.loaded = finalUploadTotal;
    } else {
      transfer.loaded = transfer.total;
    }

    // Clean up temporary files & torrent instance
    try { torrent.destroy(); } catch (e) {}
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) {}

    transfer.status = "completed";
    transfer.progress = 100;
    transfer.loaded = transfer.total;
    transfer.speed = 0;
    broadcastTransfers();
  } catch (err: any) {
    console.error(`[Torrent] Transfer ${transferId} failed:`, err?.message);
    transfer.status = "failed";
    transfer.errorMessage = err?.message || "Torrent download failed";
    transfer.speed = 0;
    try {
      if (transfer._torrent) transfer._torrent.destroy();
      const failedTempDir = transfer._tempDir;
      if (failedTempDir) {
        const failedZipPath = path.join(path.dirname(failedTempDir), `${transferId}.zip`);
        if (fs.existsSync(failedZipPath)) fs.unlinkSync(failedZipPath);
        if (fs.existsSync(failedTempDir)) fs.rmSync(failedTempDir, { recursive: true, force: true });
      }
    } catch (cleanupError) {
      console.warn(`[Torrent] Cleanup after failure was incomplete:`, cleanupError);
    }
    broadcastTransfers();
  }
}

// Start Torrent Download Endpoint
app.post("/api/torrent/download", async (req, res) => {
  try {
    const {
      magnet,
      infoHash,
      selectedIndices = [],
      selectedFiles = [],
      customFileNames = {},
      destStorage = "local",
      destParentId = null,
      telegramCaption = "",
      customName,
      zipFiles = false,
    } = req.body;

    if (!magnet && !infoHash) {
      return res.status(400).json({ success: false, message: "Missing magnet URI or torrent infoHash" });
    }

    // Merge selectedFiles & customFileNames
    const effectiveSelectedIndices: number[] = Array.isArray(selectedIndices) ? [...selectedIndices] : [];
    const effectiveCustomFileNames: Record<string | number, string> = { ...(customFileNames || {}) };

    if (Array.isArray(selectedFiles)) {
      for (const sf of selectedFiles) {
        if (typeof sf?.index === "number") {
          if (!effectiveSelectedIndices.includes(sf.index)) {
            effectiveSelectedIndices.push(sf.index);
          }
          if (sf.customFileName && typeof sf.customFileName === "string") {
            effectiveCustomFileNames[sf.index] = sf.customFileName.trim();
          }
        }
      }
    }

    const transferId = "torrent_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
    const db = getMetadata();
    const baseTempDir = resolveAppTempDir(db.settings?.tempDirPath);
    const tempDir = path.join(baseTempDir, "wt_" + transferId);

    activeTransfers[transferId] = {
      id: transferId,
      name: customName || "Torrent Download",
      progress: 0,
      status: "connecting",
      total: 0,
      loaded: 0,
      type: "torrent",
      storageTarget: destStorage as StorageTarget,
      parentId: destParentId,
      seeds: 0,
      peers: 0,
      speed: 0,
      _tempDir: tempDir,
      _selectedIndices: effectiveSelectedIndices,
      _customFileNames: effectiveCustomFileNames,
      _magnet: magnet,
      _infoHash: infoHash,
      _destStorage: destStorage,
      _destParentId: destParentId,
      _telegramCaption: telegramCaption,
      _customName: customName,
      _zipFiles: zipFiles,
    };

    broadcastTransfers();

    // Run async in background
    runTorrentDownload(transferId, {
      magnet,
      infoHash,
      selectedIndices: effectiveSelectedIndices,
      customFileNames: effectiveCustomFileNames,
      destStorage,
      destParentId,
      telegramCaption,
      customName,
      zipFiles,
    });

    return res.json({ success: true, transferId, name: activeTransfers[transferId].name });
  } catch (err: any) {
    console.error("[Torrent Download Error]:", err?.message);
    return res.status(500).json({ success: false, message: err?.message || "Failed to start torrent download" });
  }
});

// Universal Pause Endpoint
app.post("/api/transfers/:id/pause", (req, res) => {
  const transfer = activeTransfers[req.params.id] as any;
  if (!transfer) return res.status(404).json({ success: false, message: "Transfer not found" });

  transfer._prevStatus = transfer.status;
  
  if (transfer._torrent) {
    try { transfer._torrent.pause(); } catch (e) {}
  }
  if (transfer._childProcess) {
    try { transfer._childProcess.kill("SIGSTOP"); } catch (e) {}
  }
  if (transfer._stream) {
    try { transfer._stream.pause(); } catch (e) {}
  }

  transfer.status = "paused";
  transfer.speed = 0;
  broadcastTransfers();
  res.json({ success: true, status: "paused" });
});

// Universal Resume Endpoint
app.post("/api/transfers/:id/resume", (req, res) => {
  const transfer = activeTransfers[req.params.id] as any;
  if (!transfer) return res.status(404).json({ success: false, message: "Transfer not found" });

  if (transfer._torrent) {
    try { transfer._torrent.resume(); } catch (e) {}
  }
  if (transfer._childProcess) {
    try { transfer._childProcess.kill("SIGCONT"); } catch (e) {}
  }
  if (transfer._stream) {
    try { transfer._stream.resume(); } catch (e) {}
  }

  transfer.status = transfer._prevStatus || (transfer.type === "torrent" ? "downloading" : "streaming_to_cloud");
  broadcastTransfers();
  res.json({ success: true, status: transfer.status });
});

// Torrent Retry Endpoint
app.post("/api/torrent/retry/:id", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (transfer && transfer.type === "torrent") {
    transfer.status = "connecting";
    transfer.errorMessage = undefined;
    transfer.progress = 0;
    transfer.loaded = 0;
    broadcastTransfers();

    runTorrentDownload(transfer.id, {
      magnet: transfer._magnet,
      infoHash: transfer._infoHash,
      selectedIndices: transfer._selectedIndices,
      destStorage: transfer._destStorage,
      destParentId: transfer._destParentId,
      telegramCaption: transfer._telegramCaption,
      customName: transfer._customName,
      zipFiles: transfer._zipFiles,
    });

    return res.json({ success: true, status: "restarted" });
  }
  return res.status(404).json({ success: false, message: "Torrent transfer not found" });
});

app.delete("/api/transfers/:id", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (transfer) {
    // If transfer is completed, it finished successfully and the file belongs to user storage.
    // Dismissing or clearing the transfer card must NEVER delete the saved file on disk or database!
    if (transfer.status === "completed") {
      delete activeTransfers[req.params.id];
      broadcastTransfers();
      return res.json({ success: true });
    }

    // Only cancel active in-progress or failed transfers
    if (transfer._abortController) {
      try { transfer._abortController.abort(); } catch (e) {}
    }
    if (transfer._childProcess) {
      try { transfer._childProcess.kill("SIGKILL"); } catch (e) {}
    }
    if (transfer._torrent) {
      try { transfer._torrent.destroy(); } catch (e) {}
    }
    if (transfer._tempDir && fs.existsSync(transfer._tempDir)) {
      try { fs.rmSync(transfer._tempDir, { recursive: true, force: true }); } catch (e) {}
    }

    const currentMeta = getMetadata();
    const isSavedUserFile = (filePathToCheck?: string) => {
      if (!filePathToCheck) return false;
      return (currentMeta.files || []).some(f => f.filePath === filePathToCheck);
    };

    if (transfer._targetPath && fs.existsSync(transfer._targetPath) && !isSavedUserFile(transfer._targetPath)) {
      try { fs.unlinkSync(transfer._targetPath); } catch (e) {}
    }
    if (transfer._targetPrefix) {
      try {
        const baseTempDir = resolveAppTempDir(currentMeta.settings?.tempDirPath);
        if (fs.existsSync(baseTempDir)) {
          fs.readdirSync(baseTempDir).forEach(file => {
            if (file.startsWith(transfer._targetPrefix as string)) {
              const fullP = path.join(baseTempDir, file);
              if (!isSavedUserFile(fullP)) {
                try { fs.unlinkSync(fullP); } catch (e) {}
              }
            }
          });
        }
        if (fs.existsSync(UPLOADS_DIR)) {
          fs.readdirSync(UPLOADS_DIR).forEach(file => {
            if (file.startsWith(transfer._targetPrefix as string)) {
              const fullP = path.join(UPLOADS_DIR, file);
              const isIncompleteTemp = /\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(file);
              if (isIncompleteTemp && !isSavedUserFile(fullP)) {
                try { fs.unlinkSync(fullP); } catch (e) {}
              }
            }
          });
        }
      } catch (e) {}
    }
    delete activeTransfers[req.params.id];
    broadcastTransfers();
  }
  res.json({ success: true });
});

app.delete("/api/transfers", (req, res) => {
  const currentMeta = getMetadata();
  const baseTempDir = resolveAppTempDir(currentMeta.settings?.tempDirPath);
  const isSavedUserFile = (filePathToCheck?: string) => {
    if (!filePathToCheck) return false;
    return (currentMeta.files || []).some(f => f.filePath === filePathToCheck);
  };

  Object.keys(activeTransfers).forEach(key => {
    const transfer = activeTransfers[key];
    // If completed, only remove from active transfers tracking. NEVER delete saved files!
    if (transfer.status === "completed") {
      delete activeTransfers[key];
      return;
    }

    if (transfer._abortController) {
      try { transfer._abortController.abort(); } catch (e) {}
    }
    if (transfer._childProcess) {
      try { transfer._childProcess.kill("SIGKILL"); } catch (e) {}
    }
    if (transfer._torrent) {
      try { transfer._torrent.destroy(); } catch (e) {}
    }
    if (transfer._tempDir && fs.existsSync(transfer._tempDir)) {
      try { fs.rmSync(transfer._tempDir, { recursive: true, force: true }); } catch (e) {}
    }
    if (transfer._targetPath && fs.existsSync(transfer._targetPath) && !isSavedUserFile(transfer._targetPath)) {
      try { fs.unlinkSync(transfer._targetPath); } catch (e) {}
    }
    if (transfer._targetPrefix) {
      try {
        if (fs.existsSync(baseTempDir)) {
          fs.readdirSync(baseTempDir).forEach(file => {
            if (file.startsWith(transfer._targetPrefix as string)) {
              const fullP = path.join(baseTempDir, file);
              if (!isSavedUserFile(fullP)) {
                try { fs.unlinkSync(fullP); } catch (e) {}
              }
            }
          });
        }
        if (fs.existsSync(UPLOADS_DIR)) {
          fs.readdirSync(UPLOADS_DIR).forEach(file => {
            if (file.startsWith(transfer._targetPrefix as string)) {
              const fullP = path.join(UPLOADS_DIR, file);
              const isIncompleteTemp = /\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(file);
              if (isIncompleteTemp && !isSavedUserFile(fullP)) {
                try { fs.unlinkSync(fullP); } catch (e) {}
              }
            }
          });
        }
      } catch (e) {}
    }
    delete activeTransfers[key];
  });
  broadcastTransfers();
  res.json({ success: true });
});

app.get("/api/transfers/:id", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (!transfer) {
    return res.status(404).json({ success: false, message: "Transfer not found" });
  }
  res.json({ success: true, transfer: sanitizeTransfer(transfer) });
});

// 7. Move files and folders. Physical/cloud transfers run as tracked background jobs.
app.post("/api/files/move", async (req, res) => {
  const { itemIds, type, targetFolderId } = req.body;
  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    return res.status(400).json({ success: false, message: "itemIds array is required" });
  }

  const db = getMetadata();
  const rawTargetId = targetFolderId === "null" || targetFolderId === "root" ? null : (targetFolderId || null);
  const targetFolder = rawTargetId ? db.folders.find((folder: any) => folder.id === rawTargetId) : null;

  if (type === "folder") {
    if (rawTargetId && !targetFolder) {
      return res.status(404).json({ success: false, message: "Target folder does not exist" });
    }
    const isDescendant = (parent: string | null, child: string, visited = new Set<string>()): boolean => {
      if (!parent) return false;
      if (parent === child) return true;
      if (visited.has(parent)) return false;
      visited.add(parent);
      const parentFolder = db.folders.find((folder: any) => folder.id === parent);
      return parentFolder ? isDescendant(parentFolder.parentId, child, visited) : false;
    };
    let movedCount = 0;
    db.folders = db.folders.map((folder: any) => {
      if (!itemIds.includes(folder.id)) return folder;
      if (folder.id === rawTargetId || isDescendant(rawTargetId, folder.id)) return folder;
      movedCount++;
      return { ...folder, parentId: rawTargetId };
    });
    saveMetadata(db);
    return res.json({ success: true, movedCount, message: `Successfully moved ${movedCount} folders.` });
  }

  // Preserve the existing fast path for ordinary local-to-local moves.
  if (itemIds.length > 1) {
    return res.status(400).json({ success: false, message: "Cloud moves currently accept one file per operation. Move the files individually." });
  }
  const file = db.files.find((entry: any) => entry.id === itemIds[0]);
  if (!file) return res.status(404).json({ success: false, message: "File not found" });

  const sourceTarget = file.storageTarget || file.storage_provider || "local";
  const sourceStorageId = file.storageId || (String(sourceTarget).startsWith("storage_") ? sourceTarget : undefined);
  const sourceIsLocal = (!sourceStorageId && sourceTarget === "local") ||
    (!sourceStorageId && (!sourceTarget || sourceTarget === "local") && Boolean(file.filePath && fs.existsSync(file.filePath)));

  let targetStorageId: string | undefined = req.body.targetStorageId || targetFolder?.storageId;
  if (!targetStorageId && rawTargetId?.startsWith("instance-folder-")) {
    targetStorageId = rawTargetId.slice("instance-folder-".length);
  }

  let targetProvider: string | undefined;
  let targetStorage: any = null;
  if (targetStorageId) {
    targetStorage = await getStorageById(targetStorageId);
    if (!targetStorage || !targetStorage.is_active) {
      return res.status(400).json({ success: false, message: "Destination storage account is missing or inactive." });
    }
    targetProvider = targetStorage.provider;
  } else if (targetFolder?.cloudService) {
    targetProvider = targetFolder.cloudService;
    const accounts = (await getAllStorages()).filter((storage: any) => storage.provider === targetProvider && storage.is_active);
    if (accounts.length > 1) {
      return res.status(400).json({ success: false, message: "Choose a specific account for this cloud provider." });
    }
    if (accounts.length === 1) {
      targetStorage = accounts[0];
      targetStorageId = targetStorage.id;
    }
  }

  const destinationIsCloud = Boolean(targetProvider && targetProvider !== "local") ||
    Boolean(targetStorageId) ||
    Boolean(rawTargetId && rawTargetId.startsWith("provider-"));
  const destinationProvider = targetProvider || (targetStorage?.provider);
  const destinationParentId = targetStorageId && (!rawTargetId || rawTargetId.startsWith("provider-"))
    ? `instance-folder-${targetStorageId}`
    : rawTargetId;

  if (sourceStorageId && targetStorageId && sourceStorageId === targetStorageId && rawTargetId === file.parentId) {
    return res.json({ success: true, movedCount: 0, message: "File is already in the selected destination." });
  }
  if (sourceStorageId && targetStorageId && sourceStorageId === targetStorageId &&
      (targetStorage?.provider === "huggingface" || targetStorage?.provider === "koofr")) {
    return res.status(400).json({
      success: false,
      message: "Moving within the same Hugging Face or Koofr account is not supported safely yet. The original file has been left untouched."
    });
  }

  if (destinationIsCloud && !targetStorageId && !destinationProvider) {
    return res.status(400).json({ success: false, message: "Could not identify the destination cloud account." });
  }
  if (!destinationIsCloud && rawTargetId && !targetFolder) {
    return res.status(404).json({ success: false, message: "Target folder does not exist" });
  }

  // A local file moved into the same local tree is a metadata-only parent change.
  if (sourceIsLocal && !destinationIsCloud) {
    const sourcePath = file.filePath && fs.existsSync(file.filePath)
      ? file.filePath
      : path.join(UPLOADS_DIR, path.basename(file.filePath || file.name));
    if (!fs.existsSync(sourcePath)) {
      return res.status(404).json({ success: false, message: "Local source file is missing." });
    }
    file.parentId = rawTargetId;
    saveMetadata(db);
    return res.json({ success: true, movedCount: 1, message: "File moved locally." });
  }

  if (destinationIsCloud && !targetStorageId) {
    const legacyProvider = destinationProvider || rawTargetId?.replace(/^provider-/, "");
    const providerAccounts = (await getAllStorages()).filter((storage: any) => storage.provider === legacyProvider && storage.is_active);
    if (providerAccounts.length > 0) {
      return res.status(400).json({ success: false, message: "Select one of the configured accounts before moving to this cloud." });
    }
  }

  const transferId = "move_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  const safeName = path.basename(file.name || "file.bin").replace(/[\\/:*?"<>|]+/g, "_");
  const tempPath = path.join(DOWNLOADS_DIR, `${transferId}_${safeName}`);
  const mimeType = getContentTypeForFile(file.name, file.type);
  if (!sourceIsLocal && !sourceStorageId) {
    return res.status(400).json({
      success: false,
      message: "The source cloud account cannot be identified safely. Reconnect/select its account before moving this file."
    });
  }

  const sourceLabel = sourceStorageId || sourceTarget;
  const destinationLabel = targetStorage?.label || destinationProvider || "Local";

  activeTransfers[transferId] = {
    id: transferId,
    name: file.name,
    progress: 0,
    status: "connecting",
    total: Number(file.size) || 0,
    loaded: 0,
    type: "move",
    storageTarget: (destinationProvider || "local") as StorageTarget,
    speed: 0,
    sourceStorage: String(sourceLabel),
    destinationStorage: String(destinationLabel),
    _targetPath: tempPath
  };
  writeTransferLog("info", "move.started", {
    transferId,
    fileName: file.name,
    sourceProvider: String(sourceTarget), sourceAccount: String(sourceLabel),
    destinationProvider: String(destinationProvider || targetStorage?.provider || "local"), destinationAccount: String(destinationLabel),
    sourceType: sourceIsLocal ? "local" : "cloud",
    destinationType: destinationIsCloud ? "cloud" : "local",
    fileSize: Number(file.size) || 0
  });
  broadcastTransfers();

  (async () => {
    const transferStartedAt = Date.now();
    const transfer = activeTransfers[transferId];
    let downloadedPath = sourceIsLocal
      ? (file.filePath && fs.existsSync(file.filePath) ? file.filePath : path.join(UPLOADS_DIR, path.basename(file.filePath || file.name)))
      : tempPath;
    let downloadedBytes = 0;
    let uploadedResult: any = null;

    const updateSpeed = (loaded: number, sample: { time: number; loaded: number }) => {
      const now = Date.now();
      const elapsed = now - sample.time;
      if (elapsed > 0 && loaded >= sample.loaded) {
        transfer.speed = Math.round(((loaded - sample.loaded) * 1000) / elapsed);
      }
      return { time: now, loaded };
    };

    try {
      if (!sourceIsLocal) {
        transfer.phase = "downloading_from_source";
        transfer.status = "downloading";
        transfer.progress = 0;
        transfer.loaded = 0;
        transfer.total = Number(file.size) || 0;
        broadcastTransfers();

        const sourceStartedAt = Date.now();
        writeTransferLog("info", "source.download.request", {
          transferId, provider: String(sourceTarget), account: String(sourceLabel), fileName: file.name
        });
        // Passenger on shared hosting may expose the app through a Unix socket rather than 127.0.0.1:PORT.
        // Re-enter through the public HTTPS virtual host so the existing provider download handler is reused.
        const publicOrigin = (process.env.PUBLIC_APP_URL || "https://pipe.jabidl.ir").replace(/\/+$/, "");
        const sourceUrl = `${publicOrigin}/api/files/download/${encodeURIComponent(file.id)}?internalMove=1`;
        // The download route is protected by the panel session middleware.
        // Forward the already-authenticated move request's session token to this server-side fetch.
        const internalSessionToken = getSessionToken(req);
        if (!internalSessionToken) {
          throw new Error("Cannot authenticate internal source download: the current panel session is missing.");
        }
        let sourceResponse: Response;
        try {
          sourceResponse = await fetch(sourceUrl, {
            headers: { Authorization: `Bearer ${internalSessionToken}` }
          });
        } catch (requestError: any) {
          writeTransferLog("error", "source.download.request_error", {
            transferId, provider: String(sourceTarget), account: String(sourceLabel), fileName: file.name,
            error: String(requestError?.message || requestError).slice(0, 1000), causeCode: requestError?.cause?.code || null, causeMessage: requestError?.cause?.message || null,
            durationMs: Date.now() - sourceStartedAt
          });
          throw requestError;
        }
        writeTransferLog(sourceResponse.ok ? "info" : "error", "source.download.response", {
          transferId, provider: String(sourceTarget), account: String(sourceLabel), status: sourceResponse.status,
          contentLength: Number(sourceResponse.headers.get("content-length") || 0),
          durationMs: Date.now() - sourceStartedAt
        });
        if (!sourceResponse.ok || !sourceResponse.body) {
          throw new Error(`Source cloud download failed (HTTP ${sourceResponse.status}).`);
        }

        const headerTotal = Number(sourceResponse.headers.get("content-length") || 0);
        const downloadTotal = Number.isFinite(headerTotal) && headerTotal > 0 ? headerTotal : (Number(file.size) || 0);
        transfer.total = downloadTotal;
        let sample = { time: Date.now(), loaded: 0 };
        let lastBroadcast = 0;
        const tracker = new Transform({
          transform(chunk, _encoding, callback) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            downloadedBytes += buffer.length;
            transfer.loaded = downloadedBytes;
            if (downloadTotal > 0) {
              transfer.progress = Math.min(50, Math.round((downloadedBytes / downloadTotal) * 50));
            }
            sample = updateSpeed(downloadedBytes, sample);
            const now = Date.now();
            if (now - lastBroadcast >= 250) {
              lastBroadcast = now;
              broadcastTransfers();
            }
            callback(null, buffer);
          }
        });
        try {
          await pipeline(
            Readable.fromWeb(sourceResponse.body as any),
            tracker,
            fs.createWriteStream(tempPath)
          );
        } catch (streamError: any) {
          writeTransferLog("error", "source.download.stream_error", {
            transferId, provider: String(sourceLabel), fileName: file.name,
            error: String(streamError?.message || streamError).slice(0, 1000),
            durationMs: Date.now() - sourceStartedAt
          });
          throw streamError;
        }
        writeTransferLog("success", "source.download.completed", {
          transferId, provider: String(sourceLabel), fileName: file.name,
          bytesReceived: downloadedBytes, durationMs: Date.now() - sourceStartedAt
        });
        if (headerTotal > 0 && downloadedBytes !== headerTotal) {
          throw new Error(`Incomplete source download: expected ${headerTotal} bytes, received ${downloadedBytes}.`);
        }
        if (downloadedBytes <= 0) throw new Error("Source download returned an empty file.");
        transfer.loaded = downloadedBytes;
        transfer.total = downloadTotal || downloadedBytes;
        transfer.progress = 50;
        transfer.speed = 0;
        broadcastTransfers();
      } else {
        if (!fs.existsSync(downloadedPath)) throw new Error("Local source file is missing.");
        downloadedBytes = fs.statSync(downloadedPath).size;
      }

      if (destinationIsCloud) {
        transfer.phase = "uploading_to_destination";
        transfer.status = "streaming_to_cloud";
        transfer.loaded = 0;
        transfer.total = downloadedBytes;
        transfer.progress = sourceIsLocal ? 0 : 50;
        let sample = { time: Date.now(), loaded: 0 };
        let lastBroadcast = 0;
        const onUploadProgress = (loaded: number, total: number) => {
          const effectiveTotal = total > 0 ? total : downloadedBytes;
          transfer.loaded = effectiveTotal > 0 ? Math.min(loaded, effectiveTotal) : loaded;
          transfer.total = effectiveTotal;
          sample = updateSpeed(transfer.loaded, sample);
          const uploadPct = effectiveTotal > 0 ? transfer.loaded / effectiveTotal : 0;
          transfer.progress = sourceIsLocal
            ? Math.min(99, Math.round(uploadPct * 100))
            : 50 + Math.min(49, Math.round(uploadPct * 49));
          const now = Date.now();
          if (now - lastBroadcast >= 250) {
            lastBroadcast = now;
            broadcastTransfers();
          }
        };

        const uploadStartedAt = Date.now();
        writeTransferLog("info", "destination.upload.started", {
          transferId, provider: String(destinationLabel), fileName: file.name, fileSize: downloadedBytes
        });
        if (targetStorageId) {
          uploadedResult = await uploadToStorageInstance(
            targetStorageId,
            downloadedPath,
            file.name,
            mimeType,
            downloadedBytes,
            onUploadProgress,
            undefined,
            destinationParentId
          );
        } else {
          uploadedResult = await forwardToCloudStorage(
            downloadedPath,
            file.name,
            mimeType,
            destinationProvider || "local",
            db.settings?.cloud || {},
            destinationParentId,
            onUploadProgress
          );
        }
        if (!uploadedResult?.success) {
          throw new Error(uploadedResult?.error || "Upload to destination cloud failed.");
        }
        writeTransferLog("success", "destination.upload.completed", {
          transferId, provider: String(destinationLabel), fileName: file.name,
          fileSize: downloadedBytes, durationMs: Date.now() - uploadStartedAt
        });
      } else {
        // Cloud-to-local: persist the completed download into the normal uploads directory.
        const localPath = path.join(UPLOADS_DIR, `${Date.now()}_${safeName}`);
        if (!sourceIsLocal) fs.copyFileSync(downloadedPath, localPath);
        downloadedPath = localPath;
      }

      // Remove the source only after the destination upload/download is confirmed.
      let sourceRemoved = true;
      if (sourceIsLocal) {
        try {
          fs.unlinkSync(file.filePath && fs.existsSync(file.filePath) ? file.filePath : path.join(UPLOADS_DIR, path.basename(file.filePath || file.name)));
        } catch (deleteErr: any) {
          sourceRemoved = false;
          console.error("[Move] Could not remove local source after destination confirmation:", deleteErr?.message);
        }
      } else {
        const sourceFileForDelete = { ...file };
        const deleteResult = sourceStorageId
          ? await deleteFromStorageInstance(sourceStorageId, sourceFileForDelete)
          : await deleteFromCloudStorage(sourceFileForDelete, db.settings?.cloud || {});
        sourceRemoved = Boolean(deleteResult?.success);
        if (!sourceRemoved) {
          console.error("[Move] Destination was created but source deletion failed:", deleteResult?.error);
        }
      }

      const destinationFileId = sourceRemoved ? file.id : `file-${Date.now()}-${Math.round(Math.random() * 100000)}`;
      const destinationFile: any = {
        ...file,
        id: destinationFileId,
        parentId: destinationParentId,
        size: downloadedBytes,
        createdAt: new Date().toISOString(),
        storageTarget: destinationIsCloud ? (targetStorage?.provider || destinationProvider) : "local",
        storage_provider: destinationIsCloud ? (targetStorage?.provider || destinationProvider) : "local",
        storageId: destinationIsCloud ? (targetStorageId || uploadedResult?.storageId) : undefined,
        is_private: destinationIsCloud ? Boolean(targetStorage?.is_private ?? uploadedResult?.isPrivate) : false,
        filePath: destinationIsCloud
          ? `cloud://${targetStorage?.provider || destinationProvider}/${file.name}`
          : downloadedPath,
        cloudRef: uploadedResult?.cloudRef,
        cloudFileId: uploadedResult?.cloudFileId,
        cloudKey: uploadedResult?.cloudKey,
        cloudIdentifier: uploadedResult?.cloudIdentifier,
        telegramMessageId: uploadedResult?.telegramMessageId,
        telegramChatId: uploadedResult?.telegramChatId,
        downloadUrl: uploadedResult?.directDownloadUrl || `/api/files/download/${destinationFileId}`
      };

      if (sourceRemoved) {
        const currentDb = getMetadata();
        const index = currentDb.files.findIndex((entry: any) => entry.id === file.id);
        if (index >= 0) currentDb.files[index] = destinationFile;
        else currentDb.files.push(destinationFile);
        saveMetadata(currentDb);
      } else {
        // Keep the original record intact and register the completed destination copy.
        const currentDb = getMetadata();
        currentDb.files.push(destinationFile);
        saveMetadata(currentDb);
      }

      if (!sourceIsLocal && fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch (cleanupErr) {}
      }
      delete transfer._targetPath;
      transfer.status = sourceRemoved ? "completed" : "failed";
      transfer.progress = sourceRemoved ? 100 : 99;
      transfer.loaded = downloadedBytes;
      transfer.total = downloadedBytes;
      transfer.speed = 0;
      if (!sourceRemoved) {
        transfer.errorMessage = "Destination was uploaded, but the original could not be deleted. Both copies were kept safely.";
      }
      transfer.phase = sourceRemoved ? "completed" : "source_preserved";
      writeTransferLog(sourceRemoved ? "success" : "error", "move.completed", {
        transferId, fileName: file.name, sourceProvider: String(sourceTarget), sourceAccount: String(sourceLabel),
        destinationProvider: String(destinationProvider || targetStorage?.provider || "local"), destinationAccount: String(destinationLabel), sourceRemoved,
        durationMs: Date.now() - transferStartedAt
      });
      broadcastTransfers();
      triggerBackgroundQuotaRecalculate();
    } catch (err: any) {
      console.error(`[Move] Transfer ${transferId} failed:`, err?.message || err);
      writeTransferLog("error", "move.failed", {
        transferId, fileName: file.name, sourceProvider: String(sourceTarget), sourceAccount: String(sourceLabel),
        destinationProvider: String(destinationProvider || targetStorage?.provider || "local"), destinationAccount: String(destinationLabel), error: String(err?.message || err).slice(0, 1000),
        durationMs: Date.now() - transferStartedAt
      });
      if (fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch (cleanupErr) {}
      }
      delete transfer._targetPath;
      transfer.status = "failed";
      transfer.errorMessage = err?.message || "Move operation failed.";
      transfer.speed = 0;
      broadcastTransfers();
    }
  })();

  return res.json({
    success: true,
    transferId,
    async: true,
    message: "Move operation started."
  });
});

// 8. Rename file or folder
app.post("/api/files/rename", async (req, res) => {
  const { id, type, newName } = req.body;
  if (!id || !newName) {
    return res.status(400).json({ success: false, message: "ID and new name are required" });
  }

  const db = getMetadata();
  if (type === "folder") {
    const folder = db.folders.find(f => f.id === id);
    if (!folder) return res.status(404).json({ success: false, message: "Folder not found" });
    folder.name = newName;
    saveMetadata(db);
  } else {
    const file = db.files.find(f => f.id === id);
    if (!file) return res.status(404).json({ success: false, message: "File not found" });
    
    // Preserve extension if file renamed without it
    const oldExt = path.extname(file.name);
    const newExt = path.extname(newName);
    const finalNewName = (oldExt && !newExt) ? (newName + oldExt) : newName;

    // Trigger cloud rename if file is stored on cloud
    const isCloudFile = (file.storageTarget && file.storageTarget !== "local") || (file.storage_provider && file.storage_provider !== "local") || file.telegramMessageId || file.filePath?.startsWith("telegram://") || file.filePath?.startsWith("cloud://");
    if (isCloudFile) {
      renameFileOnCloudStorage(file, finalNewName, db.settings.cloud || {}).catch(err => {
        console.error("[Cloud Rename Async Error]", err);
      });
    }

    file.name = finalNewName;
    saveMetadata(db);
  }

  res.json({ success: true, message: "Successfully renamed." });
});

// 9. Delete file or folder
app.post("/api/files/delete", async (req, res) => {
  const { id, type } = req.body;
  if (!id) {
    return res.status(400).json({ success: false, message: "ID is required" });
  }

  const db = getMetadata();
  if (type === "folder") {
    // Recursive deletion helper
    const getFolderDescendantIds = (folderId: string): string[] => {
      let ids = [folderId];
      const children = db.folders.filter(f => f.parentId === folderId);
      for (const child of children) {
        ids = [...ids, ...getFolderDescendantIds(child.id)];
      }
      return ids;
    };

    const targetFolderIds = getFolderDescendantIds(id);
    
    // Delete folders
    deleteMultipleFoldersFromDb(targetFolderIds);
    db.folders = db.folders.filter(f => !targetFolderIds.includes(f.id));

    // Delete associated files from storage and array
    const filesToDelete = db.files.filter(f => f.parentId && targetFolderIds.includes(f.parentId));
    for (const f of filesToDelete) {
      const isCloud = (f.storageTarget && f.storageTarget !== "local") || 
        (f.storage_provider && f.storage_provider !== "local") || 
        f.storageId ||
        f.telegramMessageId != null || 
        (typeof f.filePath === "string" && f.filePath.startsWith("telegram_")) || 
        (typeof f.filePath === "string" && f.filePath.startsWith("telegram://")) || 
        (typeof f.filePath === "string" && f.filePath.startsWith("cloud://"));

      if (isCloud) {
        try {
          await deleteFromCloudStorage(f, db.settings?.cloud || {});
        } catch (err) {
          console.error("[Cloud Delete Sync Error on Folder Delete]", err);
        }
      }
      if (fs.existsSync(f.filePath)) {
        try { fs.unlinkSync(f.filePath); } catch (e) { console.error("Error deleting physical file:", e); }
      }
      deleteFileFromDb(f.id);
    }
    db.files = db.files.filter(f => !(f.parentId && targetFolderIds.includes(f.parentId)));
  } else {
    // Delete single file
    const fileIndex = db.files.findIndex(f => f.id === id);
    if (fileIndex !== -1) {
      const file = db.files[fileIndex];
      const isCloud = (file.storageTarget && file.storageTarget !== "local") || 
        (file.storage_provider && file.storage_provider !== "local") || 
        file.storageId ||
        file.telegramMessageId != null || 
        (typeof file.filePath === "string" && file.filePath.startsWith("telegram_")) || 
        (typeof file.filePath === "string" && file.filePath.startsWith("telegram://")) || 
        (typeof file.filePath === "string" && file.filePath.startsWith("cloud://"));

      if (isCloud) {
        try {
          await deleteFromCloudStorage(file, db.settings?.cloud || {});
        } catch (err) {
          console.error("[Cloud Delete Sync Error on Single File Delete]", err);
        }
      }
      if (fs.existsSync(file.filePath)) {
        try { fs.unlinkSync(file.filePath); } catch (e) { console.error("Error deleting physical file:", e); }
      }
      deleteFileFromDb(file.id);
      db.files.splice(fileIndex, 1);
    }
  }

  saveMetadata(db);
  triggerBackgroundQuotaRecalculate();
  res.json({ success: true, message: "Successfully deleted." });
});

function handleResumableFileTransfer(
  req: express.Request,
  res: express.Response,
  filePath: string,
  fileName: string,
  isAttachment: boolean,
  defaultMime?: string
) {
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("File not found on server");
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const mimeType = defaultMime || getContentTypeForFile(fileName);
  const encodedName = encodeURIComponent(fileName);

  const lastModified = stat.mtime.toUTCString();
  const etag = `W/"${fileSize.toString(16)}-${stat.mtime.getTime().toString(16)}"`;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Last-Modified", lastModified);
  res.setHeader("ETag", etag);
  res.setHeader("Content-Type", mimeType);
  res.setHeader(
    "Content-Disposition",
    `${isAttachment ? "attachment" : "inline"}; filename="${encodedName}"; filename*=UTF-8''${encodedName}`
  );

  // Handle HEAD requests (Download managers use HEAD to test ranges and get total size)
  if (req.method === "HEAD") {
    res.setHeader("Content-Length", fileSize);
    return res.status(200).end();
  }

  const range = req.headers.range;
  if (!range) {
    res.setHeader("Content-Length", fileSize);
    res.status(200);
    const fileStream = fs.createReadStream(filePath);
    fileStream.on("error", (err) => {
      console.error("[Download Stream Error]", err);
      if (!res.headersSent) res.status(500).send("Error reading file stream");
    });
    return fileStream.pipe(res);
  }

  // Parse HTTP Range header: e.g. "bytes=0-1023", "bytes=1024-", "bytes=-500"
  const match = range.match(/bytes=\s*(\d*)-(\d*)/i);
  if (!match) {
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.status(416).send("Requested Range Not Satisfiable");
  }

  const [, startStr, endStr] = match;
  let start: number;
  let end: number;

  if (startStr === "" && endStr !== "") {
    const suffix = parseInt(endStr, 10);
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else if (startStr !== "" && endStr === "") {
    start = parseInt(startStr, 10);
    end = fileSize - 1;
  } else if (startStr !== "" && endStr !== "") {
    start = parseInt(startStr, 10);
    end = parseInt(endStr, 10);
  } else {
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.status(416).send("Requested Range Not Satisfiable");
  }

  if (isNaN(start) || isNaN(end) || start > end || start >= fileSize || start < 0) {
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.status(416).send("Requested Range Not Satisfiable");
  }

  if (end >= fileSize) {
    end = fileSize - 1;
  }

  const chunkSize = end - start + 1;
  res.status(206);
  res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
  res.setHeader("Content-Length", chunkSize);

  const fileStream = fs.createReadStream(filePath, { start, end });
  fileStream.on("error", (err) => {
    console.error("[Partial Stream Error]", err);
    if (!res.headersSent) res.status(500).send("Error reading range file stream");
  });
  fileStream.pipe(res);
}

// 10. File downloading stream helper with full HTTP Range (Resume) and Multi-Instance Cloud Direct streaming support
app.all("/api/files/download/:id", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  const db = getMetadata();
  const rawId = req.params.id;
  let file = db.files.find(f => f.id === rawId);
  const cfg = db.settings?.cloud || {};
  
  const isDirectGDrive = rawId.startsWith("gdrive-");
  const gdriveFileId = file?.cloudFileId || file?.cloudRef || (isDirectGDrive ? rawId.replace(/^gdrive-/, "") : null);

  if (!file && !isDirectGDrive) {
    return res.status(404).send("File not found");
  }

  if (file && req.method === "GET" && !req.headers.range && req.query.internalMove !== "1") {
    db.stats.totalDownloadedBytes += file.size || 0;
    saveMetadata(db);
  }

  let storageInst: any = null;
  const legacyStorageId = file?.storageTarget?.startsWith("storage_") ? file.storageTarget : undefined;
  const resolvedStorageId = file?.storageId || legacyStorageId;
  if (resolvedStorageId) {
    try {
      storageInst = await getStorageById(resolvedStorageId);
    } catch (sErr) {
      console.warn(`[Download] Could not fetch storage instance ${resolvedStorageId}`, sErr);
    }
  }
  const resolvedStorageTarget = storageInst?.provider || file?.storageTarget || file?.storage_provider || "local";
  const creds = storageInst?.credentials || {};

  const mimeType = file ? getContentTypeForFile(file.name, file.type) : "application/octet-stream";
  const fileName = file?.name || (isDirectGDrive ? `gdrive-${gdriveFileId}.bin` : "file.bin");
  const encodedName = encodeURIComponent(fileName);

  // 1. Google Drive Cloud streaming with full Resume (HTTP Range / 206 Partial Content) support
  const gdClientId = creds.clientId || cfg.gdriveClientId;
  const gdClientSecret = creds.clientSecret || cfg.gdriveClientSecret;
  const gdRefreshToken = creds.refreshToken || cfg.gdriveRefreshToken;

  if ((resolvedStorageTarget === "gdrive" || isDirectGDrive) && gdriveFileId && gdClientId && gdClientSecret && gdRefreshToken) {
    try {
      const oauth2Client = new google.auth.OAuth2(
        gdClientId.trim(),
        gdClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: gdRefreshToken.trim() });
      await oauth2Client.getAccessToken().catch(() => {});
      const drive = google.drive({ version: "v3", auth: oauth2Client });

      let resolvedName = fileName;
      let fileSize = file?.size || 0;
      let resolvedMime = mimeType;

      try {
        const metaRes = await drive.files.get({
          fileId: gdriveFileId,
          fields: "id, name, size, mimeType"
        });
        if (metaRes.data) {
          if (metaRes.data.name) resolvedName = metaRes.data.name;
          if (metaRes.data.size) fileSize = parseInt(metaRes.data.size, 10);
          if (metaRes.data.mimeType && metaRes.data.mimeType !== "application/vnd.google-apps.file") {
            resolvedMime = metaRes.data.mimeType;
          }
        }
      } catch (metaErr) {
        console.warn("[GDrive Metadata Query]", metaErr);
      }

      const encName = encodeURIComponent(resolvedName);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", resolvedMime);
      res.setHeader("Content-Disposition", `attachment; filename="${encName}"; filename*=UTF-8''${encName}`);

      if (req.method === "HEAD") {
        if (fileSize > 0) res.setHeader("Content-Length", fileSize.toString());
        return res.status(200).end();
      }

      const reqHeaders: Record<string, string> = {};
      if (req.headers.range) {
        reqHeaders["Range"] = req.headers.range as string;
      }

      const driveStream = await drive.files.get(
        { fileId: gdriveFileId, alt: "media" },
        { responseType: "stream", headers: reqHeaders }
      );

      const status = (driveStream.status === 206 || req.headers.range) ? 206 : (driveStream.status || 200);
      res.status(status);

      if (driveStream.headers) {
        if (driveStream.headers["content-range"]) {
          res.setHeader("Content-Range", driveStream.headers["content-range"]);
        }
        if (driveStream.headers["content-length"]) {
          res.setHeader("Content-Length", driveStream.headers["content-length"]);
        } else if (fileSize > 0 && !req.headers.range) {
          res.setHeader("Content-Length", fileSize.toString());
        }
      }

      return (driveStream.data as any).pipe(res);
    } catch (gdErr) {
      console.error("[GDrive Download Stream Error]", gdErr);
    }
  }

  if (!file) {
    return res.status(404).send("File not found");
  }

  // 2. Backblaze B2 Direct Streaming
  const b2KeyId = creds.keyId || cfg.backblazeKeyId;
  const b2AppKey = creds.appKey || cfg.backblazeAppKey;
  const b2Bucket = creds.bucketName || file.cloudIdentifier || cfg.backblazeBucketName;
  const b2Endpoint = creds.endpoint || cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com";

  if (resolvedStorageTarget === "backblaze" && b2KeyId && b2AppKey && b2Bucket) {
    try {
      let endpoint = b2Endpoint.trim();
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        endpoint = `https://${endpoint}`;
      }
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      const s3 = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: b2KeyId.trim(),
          secretAccessKey: b2AppKey.trim()
        },
        forcePathStyle: true
      });

      const key = file.cloudKey || file.name;
      const s3Res = await s3.send(new GetObjectCommand({
        Bucket: b2Bucket.trim(),
        Key: key,
        Range: req.headers.range as string | undefined
      }));

      if (s3Res.ContentRange) {
        res.status(206);
        res.setHeader("Content-Range", s3Res.ContentRange);
      } else {
        res.status(200);
      }
      if (s3Res.ContentLength) res.setHeader("Content-Length", s3Res.ContentLength);
      if (s3Res.ContentType) res.setHeader("Content-Type", s3Res.ContentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);

      if (s3Res.Body) {
        (s3Res.Body as any).pipe(res);
        return;
      }
    } catch (b2Err) {
      console.error("[Backblaze Download Stream Error]", b2Err);
    }
  }

  // 3. Koofr WebDAV Direct Streaming using official webdav library
  const koofrUser = creds.username || cfg.koofrUsername;
  const koofrPass = creds.appPassword || creds.password || cfg.koofrAppPassword || (cfg as any).koofrPassword;
  const koofrEndpoint = (creds.endpoint || cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const koofrSubfolder = (creds.subfolder || creds.folderPath || cfg.koofrFolderPath || "").replace(/^\/+|\/+$/g, "");

  if (resolvedStorageTarget === "koofr" && koofrUser && koofrPass) {
    try {
      const client = createWebDAVClient(koofrEndpoint, { username: koofrUser.trim(), password: koofrPass.trim() });
      const relPath = file.cloudKey || file.cloudFileId || file.name;
      const targetPath = koofrSubfolder && !relPath.startsWith(koofrSubfolder) ? `/${koofrSubfolder}/${relPath}` : (relPath.startsWith("/") ? relPath : `/${relPath}`);

      const streamOptions: any = {};
      let isRange = false;
      if (req.headers.range) {
        const parts = (req.headers.range as string).replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : undefined;
        if (!isNaN(start)) {
          streamOptions.range = { start, end };
          isRange = true;
        }
      }

      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);

      try {
        const stat: any = await client.stat(targetPath);
        if (stat) {
          const totalSize = stat.size || file.size || 0;
          if (isRange && streamOptions.range) {
            const rStart = streamOptions.range.start || 0;
            const rEnd = streamOptions.range.end !== undefined ? streamOptions.range.end : (totalSize > 0 ? totalSize - 1 : 0);
            const chunkLength = (rEnd - rStart) + 1;
            res.status(206);
            res.setHeader("Content-Range", `bytes ${rStart}-${rEnd}/${totalSize || "*"}`);
            res.setHeader("Content-Length", chunkLength.toString());
          } else {
            res.status(200);
            if (totalSize > 0) res.setHeader("Content-Length", totalSize.toString());
          }
        }
      } catch (statErr) {
        res.status(isRange ? 206 : 200);
      }

      if (req.method === "HEAD") {
        return res.end();
      }

      const stream = client.createReadStream(targetPath, streamOptions);
      stream.on("error", (err) => {
        console.error("[Koofr WebDAV Stream Pipe Error]", err);
        if (!res.headersSent) res.status(500).send("WebDAV stream error");
      });
      stream.pipe(res);
      return;
    } catch (kErr) {
      console.error("[Koofr Download Error]", kErr);
    }
  }

  // 4. GitHub Release Assets Streaming (Handles private/public releases with 302/307 redirect and Authorization strip)
  if ((resolvedStorageTarget === "github" || resolvedStorageTarget === "github_public" || resolvedStorageTarget === "github_private") && (file.cloudFileId || file.sourceUrl || file.cloudRef)) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "github_private" || cfg.githubPrivateEnabled || cfg.githubIsPrivate);
    const token = creds.token || (isPrivate ? cfg.githubPrivateToken : cfg.githubPublicToken) || cfg.githubToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.githubPrivateRepo : cfg.githubPublicRepo) || cfg.githubRepo || "";
    const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();

    try {
      const ghHeaders: Record<string, string> = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) ghHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) ghHeaders["Range"] = req.headers.range as string;

      let fetchUrl = file.cloudRef || file.sourceUrl;
      if (file.cloudFileId && cleanRepo) {
        ghHeaders["Accept"] = "application/octet-stream";
        fetchUrl = `https://api.github.com/repos/${cleanRepo}/releases/assets/${file.cloudFileId}`;
      }

      if (fetchUrl) {
        // Step 1: Request with manual redirect handling to avoid passing Bearer token to S3/CloudFront
        const initialRes = await fetch(fetchUrl, {
          headers: ghHeaders,
          redirect: "manual"
        });

        if (initialRes.status === 302 || initialRes.status === 301 || initialRes.status === 307) {
          const s3Location = initialRes.headers.get("location");
          if (s3Location) {
            // Step 2: Fetch S3 URL WITHOUT the Authorization header
            const s3Headers: Record<string, string> = {
              "User-Agent": "PersonalFileManager/2.1.0"
            };
            if (req.headers.range) s3Headers["Range"] = req.headers.range as string;
            const s3Res = await fetch(s3Location, { headers: s3Headers });
            res.status(s3Res.status);
            s3Res.headers.forEach((v, k) => {
              if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
                res.setHeader(k, v);
              }
            });
            res.setHeader("Accept-Ranges", "bytes");
            res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
            if (s3Res.body) {
              Readable.fromWeb(s3Res.body as any).pipe(res);
              return;
            }
          }
        } else if (initialRes.ok) {
          res.status(initialRes.status);
          initialRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          if (initialRes.body) {
            Readable.fromWeb(initialRes.body as any).pipe(res);
            return;
          }
        }
      }
    } catch (ghErr) {
      console.error("[GitHub Download Error]", ghErr);
    }
  }

  // 5. Hugging Face Streaming (Handles dataset/model/space downloads with manual redirect to avoid CDN auth errors)
  if ((resolvedStorageTarget === "huggingface" || resolvedStorageTarget === "huggingface_public" || resolvedStorageTarget === "huggingface_private")) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "huggingface_private" || cfg.huggingfacePrivateEnabled || cfg.huggingfaceIsPrivate);
    const token = creds.token || (isPrivate ? cfg.huggingfacePrivateToken : cfg.huggingfacePublicToken) || cfg.huggingfaceToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.huggingfacePrivateRepo : cfg.huggingfacePublicRepo) || cfg.huggingfaceRepo || "";
    const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, creds.repoType as string);

    try {
      const hfHeaders: Record<string, string> = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) hfHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) hfHeaders["Range"] = req.headers.range as string;

      const prefix = repoType === "model" ? "" : `${repoType}s/`;
      const encodedKey = (file.cloudKey || file.name).split("/").map((seg: string) => encodeURIComponent(seg)).join("/");
      const fetchUrl = file.cloudRef || `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}`;
      const initialHf = await fetch(fetchUrl, {
        headers: hfHeaders,
        redirect: "manual"
      });

      if (initialHf.status === 302 || initialHf.status === 307 || initialHf.status === 301) {
        const cdnLocation = initialHf.headers.get("location");
        if (cdnLocation) {
          const cdnHeaders: Record<string, string> = {
            "User-Agent": "PersonalFileManager/2.1.0"
          };
          if (req.headers.range) cdnHeaders["Range"] = req.headers.range as string;
          const cdnRes = await fetch(cdnLocation, { headers: cdnHeaders });
          res.status(cdnRes.status);
          cdnRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          if (cdnRes.body) {
            Readable.fromWeb(cdnRes.body as any).pipe(res);
            return;
          }
        }
      } else if (initialHf.ok) {
        res.status(initialHf.status);
        initialHf.headers.forEach((v, k) => {
          if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
            res.setHeader(k, v);
          }
        });
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
        if (initialHf.body) {
          Readable.fromWeb(initialHf.body as any).pipe(res);
          return;
        }
      }
    } catch (hfErr) {
      console.error("[HuggingFace Download Error]", hfErr);
    }
  }

  // 6. Archive.org / remote URL streaming (never hijack local files saved on disk!)
  const resolvedLocalPath = (() => {
    if (file.filePath && fs.existsSync(file.filePath) && fs.statSync(file.filePath).isFile()) {
      return file.filePath;
    }
    if (resolvedStorageTarget === "local" && file.filePath) {
      const candidate = path.join(UPLOADS_DIR, path.basename(file.filePath));
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  })();

  if (!resolvedLocalPath && (resolvedStorageTarget === "archive" || (resolvedStorageTarget === "remote" && file.sourceUrl && file.sourceUrl.startsWith("http")))) {
    const archiveUrl = file.sourceUrl || `https://archive.org/download/${file.cloudIdentifier || cfg.archiveIdentifier || "my-personal-file-manager"}/${encodeURIComponent(file.cloudKey || file.name)}`;
    try {
      const fetchHeaders: Record<string, string> = {};
      if (req.headers.range) fetchHeaders["Range"] = req.headers.range as string;
      const remoteRes = await fetch(archiveUrl, { headers: fetchHeaders });
      res.status(remoteRes.status);
      remoteRes.headers.forEach((v, k) => {
        if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
          res.setHeader(k, v);
        }
      });
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
      if (remoteRes.body) {
        Readable.fromWeb(remoteRes.body as any).pipe(res);
        return;
      }
    } catch (err) {
      console.error("[Archive/URL Download Proxy Error]", err);
    }
  }

  // 7. Telegram cloud download: Bot API or MTProto user session.
  const telegramMode = creds.mode || (creds.botToken ? "bot" : "user");
  const tgToken = creds.botToken || cfg.telegramBotToken;
  if (resolvedStorageTarget === "telegram" && telegramMode === "bot" && tgToken && file.cloudFileId) {
    try {
      const getFileRes = await fetch(`https://api.telegram.org/bot${tgToken.trim()}/getFile?file_id=${file.cloudFileId}`);
      const getFileData = (await getFileRes.json()) as any;
      if (getFileData.ok && getFileData.result?.file_path) {
        const dlUrl = `https://api.telegram.org/file/bot${tgToken.trim()}/${getFileData.result.file_path}`;
        const tgHeaders: Record<string, string> = {};
        if (req.headers.range) tgHeaders["Range"] = req.headers.range as string;
        const tgFileRes = await fetch(dlUrl, { headers: tgHeaders });
        if (tgFileRes.ok && tgFileRes.body) {
          res.status(tgFileRes.status);
          tgFileRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          res.setHeader("Content-Type", mimeType);
          return Readable.fromWeb(tgFileRes.body as any).pipe(res);
        }
      }
    } catch (tgErr) {
      console.error("[Telegram Download Error]", tgErr);
    }
  }

  // 7b. Telegram MTProto download. Keep a short-lived disk cache so HEAD and
  // subsequent Range requests from download managers reuse the same transfer.
  if (resolvedStorageTarget === "telegram" && telegramMode !== "bot" && creds.sessionString && creds.apiId && creds.apiHash) {
    const msgId = Number(file.telegramMessageId || file.cloudFileId || String(file.id || "").split("-").pop());
    const peer = String(file.telegramChatId || file.cloudIdentifier || creds.chatId || "me").trim();
    if (!Number.isSafeInteger(msgId) || msgId <= 0) return res.status(404).send("Telegram message ID could not be identified.");

    const cacheKey = `${resolvedStorageId || storageInst?.id || "telegram"}:${peer}:${msgId}`;
    const now = Date.now();
    for (const [key, cachedItem] of telegramDownloadCache) {
      if (cachedItem.expiresAt <= now && !cachedItem.pending) {
        telegramDownloadCache.delete(key);
        await fs.promises.rm(cachedItem.dirPath, { recursive: true, force: true }).catch(() => {});
      }
    }

    let cached = telegramDownloadCache.get(cacheKey);
    if (!cached || (cached.expiresAt <= now && !cached.pending)) {
      if (cached) await fs.promises.rm(cached.dirPath, { recursive: true, force: true }).catch(() => {});
      const dirPath = await fs.promises.mkdtemp(path.join(os.tmpdir(), "notdev-telegram-download-"));
      const filePath = path.join(dirPath, "media.bin");
      const pending = (async () => {
        const client = new TelegramClient(new StringSession(String(creds.sessionString).trim()), parseInt(String(creds.apiId).trim(), 10), String(creds.apiHash).trim(), { connectionRetries: 3 });
        try {
          await client.connect();
          let targetPeer: any = peer;
          if (peer !== "me") {
            const peerId = /^-?\d+$/.test(peer) ? BigInt(peer) : peer;
            try { targetPeer = await client.getEntity(peerId as any); }
            catch {
              try { targetPeer = await client.getInputEntity(peerId as any); }
              catch { targetPeer = peerId; }
            }
          }
          const messages: any = await client.getMessages(targetPeer, { ids: [msgId] });
          const message = Array.isArray(messages) ? messages[0] : messages;
          if (!message || message.className === "MessageEmpty" || !message.media) throw new Error("Telegram message or media was not found.");
          await client.downloadMedia(message, { outputFile: filePath });
          const stat = await fs.promises.stat(filePath);
          if (!stat.isFile() || stat.size <= 0) throw new Error("Telegram returned an empty media file.");
          return filePath;
        } finally {
          try { await client.disconnect(); } catch {}
        }
      })();
      cached = { filePath, dirPath, expiresAt: now + TELEGRAM_DOWNLOAD_CACHE_TTL_MS, pending };
      telegramDownloadCache.set(cacheKey, cached);
      while (telegramDownloadCache.size > 12) {
        const oldestEntry = [...telegramDownloadCache.entries()].find(([key, value]) => key !== cacheKey && !value.pending);
        if (!oldestEntry) break;
        telegramDownloadCache.delete(oldestEntry[0]);
        await fs.promises.rm(oldestEntry[1].dirPath, { recursive: true, force: true }).catch(() => {});
      }
    }

    try {
      const tempFilePath = cached.pending ? await cached.pending : cached.filePath;
      cached.filePath = tempFilePath;
      cached.pending = undefined;
      cached.expiresAt = Date.now() + TELEGRAM_DOWNLOAD_CACHE_TTL_MS;
      return handleResumableFileTransfer(req, res, tempFilePath, fileName, true, mimeType);
    } catch (mtprotoErr: any) {
      telegramDownloadCache.delete(cacheKey);
      await fs.promises.rm(cached.dirPath, { recursive: true, force: true }).catch(() => {});
      console.error("[Telegram MTProto Download Error]", mtprotoErr?.message || mtprotoErr);
      return res.status(502).send("Telegram MTProto download failed.");
    }
  }

  // 8. Local physical file transfer. Never fabricate placeholder bytes for a missing file.
  if (!resolvedLocalPath) {
    console.error(`[Download] Local file is missing for record ${file?.id || rawId}: ${file?.filePath || "(empty path)"}`);
    return res.status(404).json({ success: false, message: "فایل محلی روی سرور پیدا نشد؛ رکورد فایل ممکن است قدیمی یا ناقص باشد." });
  }

  handleResumableFileTransfer(req, res, resolvedLocalPath, file.name, true, mimeType);
});

// 10.5. File live preview inline helper with full Range (seeking/streaming) support
app.all("/api/files/preview/:id", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  const db = getMetadata();
  const rawId = req.params.id;
  let file = db.files.find(f => f.id === rawId);
  const cfg = db.settings?.cloud || {};
  
  const isDirectGDrive = rawId.startsWith("gdrive-");
  const gdriveFileId = file?.cloudFileId || file?.cloudRef || (isDirectGDrive ? rawId.replace(/^gdrive-/, "") : null);

  if (!file && !isDirectGDrive) {
    return res.status(404).send("File not found");
  }

  let storageInst: any = null;
  const legacyStorageId = file?.storageTarget?.startsWith("storage_") ? file.storageTarget : undefined;
  const resolvedStorageId = file?.storageId || legacyStorageId;
  if (resolvedStorageId) {
    try {
      storageInst = await getStorageById(resolvedStorageId);
    } catch (sErr) {
      console.warn(`[Preview] Could not fetch storage instance ${resolvedStorageId}`, sErr);
    }
  }
  const resolvedStorageTarget = storageInst?.provider || file?.storageTarget || file?.storage_provider || "local";
  const creds = storageInst?.credentials || {};

  const mimeType = file ? getContentTypeForFile(file.name, file.type) : "application/octet-stream";
  const fileName = file?.name || (isDirectGDrive ? `gdrive-${gdriveFileId}.bin` : "file.bin");
  const encodedName = encodeURIComponent(fileName);

  // 1. Google Drive Cloud streaming
  const gdClientId = creds.clientId || cfg.gdriveClientId;
  const gdClientSecret = creds.clientSecret || cfg.gdriveClientSecret;
  const gdRefreshToken = creds.refreshToken || cfg.gdriveRefreshToken;

  if ((resolvedStorageTarget === "gdrive" || isDirectGDrive) && gdriveFileId && gdClientId && gdClientSecret && gdRefreshToken) {
    try {
      const oauth2Client = new google.auth.OAuth2(
        gdClientId.trim(),
        gdClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: gdRefreshToken.trim() });
      await oauth2Client.getAccessToken().catch(() => {});
      const drive = google.drive({ version: "v3", auth: oauth2Client });

      let resolvedName = fileName;
      let fileSize = file?.size || 0;
      let resolvedMime = mimeType;

      try {
        const metaRes = await drive.files.get({
          fileId: gdriveFileId,
          fields: "id, name, size, mimeType"
        });
        if (metaRes.data) {
          if (metaRes.data.name) resolvedName = metaRes.data.name;
          if (metaRes.data.size) fileSize = parseInt(metaRes.data.size, 10);
          if (metaRes.data.mimeType && metaRes.data.mimeType !== "application/vnd.google-apps.file") {
            resolvedMime = metaRes.data.mimeType;
          }
        }
      } catch (metaErr) {
        console.warn("[GDrive Preview Metadata Query]", metaErr);
      }

      const encName = encodeURIComponent(resolvedName);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", resolvedMime);
      res.setHeader("Content-Disposition", `inline; filename="${encName}"; filename*=UTF-8''${encName}`);

      if (req.method === "HEAD") {
        if (fileSize > 0) res.setHeader("Content-Length", fileSize.toString());
        return res.status(200).end();
      }

      const reqHeaders: Record<string, string> = {};
      if (req.headers.range) {
        reqHeaders["Range"] = req.headers.range as string;
      }

      const driveStream = await drive.files.get(
        { fileId: gdriveFileId, alt: "media" },
        { responseType: "stream", headers: reqHeaders }
      );

      const status = (driveStream.status === 206 || req.headers.range) ? 206 : (driveStream.status || 200);
      res.status(status);

      if (driveStream.headers) {
        if (driveStream.headers["content-range"]) {
          res.setHeader("Content-Range", driveStream.headers["content-range"]);
        }
        if (driveStream.headers["content-length"]) {
          res.setHeader("Content-Length", driveStream.headers["content-length"]);
        } else if (fileSize > 0 && !req.headers.range) {
          res.setHeader("Content-Length", fileSize.toString());
        }
      }

      return (driveStream.data as any).pipe(res);
    } catch (gdErr) {
      console.error("[GDrive Preview Stream Error]", gdErr);
    }
  }

  if (!file) {
    return res.status(404).send("File not found");
  }

  // 2. Backblaze B2 Direct Streaming Preview
  const b2KeyId = creds.keyId || cfg.backblazeKeyId;
  const b2AppKey = creds.appKey || cfg.backblazeAppKey;
  const b2Bucket = creds.bucketName || file.cloudIdentifier || cfg.backblazeBucketName;
  const b2Endpoint = creds.endpoint || cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com";

  if (resolvedStorageTarget === "backblaze" && b2KeyId && b2AppKey && b2Bucket) {
    try {
      let endpoint = b2Endpoint.trim();
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        endpoint = `https://${endpoint}`;
      }
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      const s3 = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: b2KeyId.trim(),
          secretAccessKey: b2AppKey.trim()
        },
        forcePathStyle: true
      });

      const key = file.cloudKey || file.name;
      const s3Res = await s3.send(new GetObjectCommand({
        Bucket: b2Bucket.trim(),
        Key: key,
        Range: req.headers.range as string | undefined
      }));

      if (s3Res.ContentRange) {
        res.status(206);
        res.setHeader("Content-Range", s3Res.ContentRange);
      } else {
        res.status(200);
      }
      if (s3Res.ContentLength) res.setHeader("Content-Length", s3Res.ContentLength);
      if (s3Res.ContentType) res.setHeader("Content-Type", s3Res.ContentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);

      if (s3Res.Body) {
        (s3Res.Body as any).pipe(res);
        return;
      }
    } catch (b2Err) {
      console.error("[Backblaze Preview Stream Error]", b2Err);
    }
  }

  // 3. Koofr WebDAV Direct Streaming Preview using webdav library
  const koofrUser = creds.username || cfg.koofrUsername;
  const koofrPass = creds.appPassword || creds.password || cfg.koofrAppPassword || (cfg as any).koofrPassword;
  const koofrEndpoint = (creds.endpoint || cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const koofrSubfolder = (creds.subfolder || creds.folderPath || cfg.koofrFolderPath || "").replace(/^\/+|\/+$/g, "");

  if (resolvedStorageTarget === "koofr" && koofrUser && koofrPass) {
    try {
      const client = createWebDAVClient(koofrEndpoint, { username: koofrUser.trim(), password: koofrPass.trim() });
      const relPath = file.cloudKey || file.cloudFileId || file.name;
      const targetPath = koofrSubfolder && !relPath.startsWith(koofrSubfolder) ? `/${koofrSubfolder}/${relPath}` : (relPath.startsWith("/") ? relPath : `/${relPath}`);

      const streamOptions: any = {};
      let isRange = false;
      if (req.headers.range) {
        const parts = (req.headers.range as string).replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : undefined;
        if (!isNaN(start)) {
          streamOptions.range = { start, end };
          isRange = true;
        }
      }

      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);

      try {
        const stat: any = await client.stat(targetPath);
        if (stat) {
          const totalSize = stat.size || file.size || 0;
          if (isRange && streamOptions.range) {
            const rStart = streamOptions.range.start || 0;
            const rEnd = streamOptions.range.end !== undefined ? streamOptions.range.end : (totalSize > 0 ? totalSize - 1 : 0);
            const chunkLength = (rEnd - rStart) + 1;
            res.status(206);
            res.setHeader("Content-Range", `bytes ${rStart}-${rEnd}/${totalSize || "*"}`);
            res.setHeader("Content-Length", chunkLength.toString());
          } else {
            res.status(200);
            if (totalSize > 0) res.setHeader("Content-Length", totalSize.toString());
          }
        }
      } catch (statErr) {
        res.status(isRange ? 206 : 200);
      }

      if (req.method === "HEAD") {
        return res.end();
      }

      const stream = client.createReadStream(targetPath, streamOptions);
      stream.on("error", (err) => {
        console.error("[Koofr WebDAV Preview Stream Error]", err);
        if (!res.headersSent) res.status(500).send("WebDAV stream error");
      });
      stream.pipe(res);
      return;
    } catch (kErr) {
      console.error("[Koofr Preview Error]", kErr);
    }
  }

  // 4. GitHub Release Assets Preview
  if ((resolvedStorageTarget === "github" || resolvedStorageTarget === "github_public" || resolvedStorageTarget === "github_private") && (file.cloudFileId || file.sourceUrl || file.cloudRef)) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "github_private" || cfg.githubPrivateEnabled || cfg.githubIsPrivate);
    const token = creds.token || (isPrivate ? cfg.githubPrivateToken : cfg.githubPublicToken) || cfg.githubToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.githubPrivateRepo : cfg.githubPublicRepo) || cfg.githubRepo || "";
    const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();

    try {
      const ghHeaders: Record<string, string> = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) ghHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) ghHeaders["Range"] = req.headers.range as string;

      let fetchUrl = file.cloudRef || file.sourceUrl;
      if (file.cloudFileId && cleanRepo) {
        ghHeaders["Accept"] = "application/octet-stream";
        fetchUrl = `https://api.github.com/repos/${cleanRepo}/releases/assets/${file.cloudFileId}`;
      }

      if (fetchUrl) {
        const initialRes = await fetch(fetchUrl, {
          headers: ghHeaders,
          redirect: "manual"
        });

        if (initialRes.status === 302 || initialRes.status === 301 || initialRes.status === 307) {
          const s3Location = initialRes.headers.get("location");
          if (s3Location) {
            const s3Headers: Record<string, string> = {
              "User-Agent": "PersonalFileManager/2.1.0"
            };
            if (req.headers.range) s3Headers["Range"] = req.headers.range as string;
            const s3Res = await fetch(s3Location, { headers: s3Headers });
            res.status(s3Res.status);
            s3Res.headers.forEach((v, k) => {
              if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
                res.setHeader(k, v);
              }
            });
            res.setHeader("Accept-Ranges", "bytes");
            res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
            if (s3Res.body) {
              Readable.fromWeb(s3Res.body as any).pipe(res);
              return;
            }
          }
        } else if (initialRes.ok) {
          res.status(initialRes.status);
          initialRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          if (initialRes.body) {
            Readable.fromWeb(initialRes.body as any).pipe(res);
            return;
          }
        }
      }
    } catch (ghErr) {
      console.error("[GitHub Preview Error]", ghErr);
    }
  }

  // 5. Hugging Face Preview
  if ((resolvedStorageTarget === "huggingface" || resolvedStorageTarget === "huggingface_public" || resolvedStorageTarget === "huggingface_private")) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "huggingface_private" || cfg.huggingfacePrivateEnabled || cfg.huggingfaceIsPrivate);
    const token = creds.token || (isPrivate ? cfg.huggingfacePrivateToken : cfg.huggingfacePublicToken) || cfg.huggingfaceToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.huggingfacePrivateRepo : cfg.huggingfacePublicRepo) || cfg.huggingfaceRepo || "";
    const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, creds.repoType as string);

    try {
      const hfHeaders: Record<string, string> = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) hfHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) hfHeaders["Range"] = req.headers.range as string;

      const prefix = repoType === "model" ? "" : `${repoType}s/`;
      const encodedKey = (file.cloudKey || file.name).split("/").map((seg: string) => encodeURIComponent(seg)).join("/");
      const fetchUrl = file.cloudRef || `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}`;
      const initialHf = await fetch(fetchUrl, {
        headers: hfHeaders,
        redirect: "manual"
      });

      if (initialHf.status === 302 || initialHf.status === 307 || initialHf.status === 301) {
        const cdnLocation = initialHf.headers.get("location");
        if (cdnLocation) {
          const cdnHeaders: Record<string, string> = {
            "User-Agent": "PersonalFileManager/2.1.0"
          };
          if (req.headers.range) cdnHeaders["Range"] = req.headers.range as string;
          const cdnRes = await fetch(cdnLocation, { headers: cdnHeaders });
          res.status(cdnRes.status);
          cdnRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          if (cdnRes.body) {
            Readable.fromWeb(cdnRes.body as any).pipe(res);
            return;
          }
        }
      } else if (initialHf.ok) {
        res.status(initialHf.status);
        initialHf.headers.forEach((v, k) => {
          if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
            res.setHeader(k, v);
          }
        });
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
        if (initialHf.body) {
          Readable.fromWeb(initialHf.body as any).pipe(res);
          return;
        }
      }
    } catch (hfErr) {
      console.error("[HuggingFace Preview Error]", hfErr);
    }
  }

  // 6. Archive.org / remote URL preview streaming (never hijack local files!)
  const resolvedPreviewLocalPath = (() => {
    if (file.filePath && fs.existsSync(file.filePath) && fs.statSync(file.filePath).isFile()) {
      return file.filePath;
    }
    if (resolvedStorageTarget === "local" && file.filePath) {
      const candidate = path.join(UPLOADS_DIR, path.basename(file.filePath));
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  })();

  if (!resolvedPreviewLocalPath && (resolvedStorageTarget === "archive" || (resolvedStorageTarget === "remote" && file.sourceUrl && file.sourceUrl.startsWith("http")))) {
    const archiveUrl = file.sourceUrl || `https://archive.org/download/${file.cloudIdentifier || cfg.archiveIdentifier || "my-personal-file-manager"}/${encodeURIComponent(file.cloudKey || file.name)}`;
    try {
      const fetchHeaders: Record<string, string> = {};
      if (req.headers.range) fetchHeaders["Range"] = req.headers.range as string;
      const remoteRes = await fetch(archiveUrl, { headers: fetchHeaders });
      res.status(remoteRes.status);
      remoteRes.headers.forEach((v, k) => {
        if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
          res.setHeader(k, v);
        }
      });
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
      if (remoteRes.body) {
        Readable.fromWeb(remoteRes.body as any).pipe(res);
        return;
      }
    } catch (err) {
      console.error("[Preview Proxy Error]", err);
    }
  }

  // 7. Telegram Bot API preview streaming
  const tgToken = creds.botToken || cfg.telegramBotToken;
  if (resolvedStorageTarget === "telegram" && tgToken && file.cloudFileId) {
    try {
      const getFileRes = await fetch(`https://api.telegram.org/bot${tgToken.trim()}/getFile?file_id=${file.cloudFileId}`);
      const getFileData = (await getFileRes.json()) as any;
      if (getFileData.ok && getFileData.result?.file_path) {
        const dlUrl = `https://api.telegram.org/file/bot${tgToken.trim()}/${getFileData.result.file_path}`;
        const tgHeaders: Record<string, string> = {};
        if (req.headers.range) tgHeaders["Range"] = req.headers.range as string;
        const tgFileRes = await fetch(dlUrl, { headers: tgHeaders });
        if (tgFileRes.ok && tgFileRes.body) {
          res.status(tgFileRes.status);
          tgFileRes.headers.forEach((v, k) => {
            if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
              res.setHeader(k, v);
            }
          });
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
          res.setHeader("Content-Type", mimeType);
          return Readable.fromWeb(tgFileRes.body as any).pipe(res);
        }
      }
    } catch (tgErr) {
      console.error("[Telegram Preview Error]", tgErr);
    }
  }

  // 8. Local physical file transfer (never fabricate fake files on preview miss)
  if (!resolvedPreviewLocalPath) {
    return res.status(404).json({ success: false, message: "فایل محلی روی سرور پیدا نشد." });
  }

  handleResumableFileTransfer(req, res, resolvedPreviewLocalPath, file.name, false, mimeType);
});

// --- VITE DEV / PRODUCTION HANDLERS ---
async function startServer() {
  // Initialize SQLite database and run migration
  try {
    await getDb(UPLOADS_DIR);
    const meta = getMetadata();
    if (meta.settings?.cloud) {
      await migrateLegacyMetadata(meta.settings.cloud);
    }
    configureTorrentPorts(meta.settings?.torrentTcpPort, meta.settings?.torrentUdpPort);
    console.log("[Startup] SQLite database, storage repository, and torrent network ports ready.");
  } catch (dbErr) {
    console.error("[Startup DB Error]", dbErr);
  }

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.basename(__dirname) === "dist" ? __dirname : path.join(ROOT_DIR, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
