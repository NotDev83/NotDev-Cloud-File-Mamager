import { getDb, saveDbToDisk, insertOrUpdateFolderInDb, deleteFolderFromDb } from "./db";
import fs from "fs";
import path from "path";
import { S3Client, HeadBucketCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { google } from "googleapis";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";

const ROOT_DIR = (() => {
  if (typeof __dirname !== "undefined") {
    return path.basename(__dirname) === "dist" ? path.join(__dirname, "..") : __dirname;
  }
  return process.cwd();
})();
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");

export function getSanitizedPath(provider: string, label: string) {
  const safeLabel = label.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_");
  return path.join(UPLOADS_DIR, "storage", provider, safeLabel);
}

export type StorageProviderType = "github" | "huggingface" | "telegram" | "koofr" | "gdrive" | "backblaze";

export interface StorageRecord {
  id: string;
  provider: StorageProviderType;
  label: string;
  credentials: Record<string, any>;
  is_private: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  isConnected?: boolean;
  usedBytes?: number;
  fileCount?: number;
}

export function calculateStorageUsedBytes(
  db: any,
  id: string,
  provider: StorageProviderType,
  credentials?: Record<string, any>
): { usedBytes: number; fileCount: number } {
  try {
    let usedBytes = 0;
    let fileCount = 0;
    const instanceFolderId = `instance-folder-${id}`;

    if (provider === "telegram") {
      const rawChatId = credentials?.chatId !== undefined ? String(credentials.chatId).trim() : (credentials?.targetChat ? String(credentials.targetChat).trim() : null);
      let cleanChatId = rawChatId;
      if (cleanChatId && cleanChatId.startsWith("-100")) {
        cleanChatId = cleanChatId.slice(4);
      }
      const stmt = db.prepare(`
        SELECT COALESCE(SUM(size), 0), COUNT(*)
        FROM files
        WHERE storage_id = :id
           OR parent_id = :instanceFolderId
           OR (
             (storage_provider = 'telegram' OR storage_target = 'telegram' OR telegram_message_id IS NOT NULL)
             AND (
               storage_id = :id
               OR storage_id IS NULL
               OR storage_id = ''
               OR (:rawChatId IS NOT NULL AND (telegram_chat_id = :rawChatId OR telegram_chat_id = :cleanChatId OR cloud_identifier = :rawChatId))
             )
           )
      `);
      stmt.bind({ ":id": id, ":instanceFolderId": instanceFolderId, ":rawChatId": rawChatId, ":cleanChatId": cleanChatId });
      if (stmt.step()) {
        const row = stmt.get();
        usedBytes = Number(row[0]) || 0;
        fileCount = Number(row[1]) || 0;
      }
      stmt.free();
    } else {
      const bucketName = credentials?.bucketName ? String(credentials.bucketName).trim() : null;
      const stmt = db.prepare(`
        SELECT COALESCE(SUM(size), 0), COUNT(*)
        FROM files
        WHERE storage_id = :id
           OR parent_id = :instanceFolderId
           OR (storage_provider = :provider AND (storage_id IS NULL OR storage_id = ''))
           OR (:bucketName IS NOT NULL AND cloud_identifier = :bucketName)
      `);
      stmt.bind({ ":id": id, ":instanceFolderId": instanceFolderId, ":provider": provider, ":bucketName": bucketName });
      if (stmt.step()) {
        const row = stmt.get();
        usedBytes = Number(row[0]) || 0;
        fileCount = Number(row[1]) || 0;
      }
      stmt.free();
    }
    return { usedBytes, fileCount };
  } catch (e) {
    console.error("[calculateStorageUsedBytes Error]", e);
    return { usedBytes: 0, fileCount: 0 };
  }
}

export function isStorageConnected(provider: StorageProviderType, credentials: Record<string, any>): boolean {
  if (!credentials) return false;
  switch (provider) {
    case "github":
      return Boolean(credentials.token?.trim() && credentials.repo?.trim());
    case "huggingface":
      return Boolean(credentials.token?.trim() && credentials.repo?.trim());
    case "telegram":
      return Boolean(
        (credentials.mode === "bot" && credentials.botToken?.trim() && credentials.chatId?.trim()) ||
        (credentials.sessionString?.trim() && (credentials.chatId?.trim() || credentials.apiId?.trim()))
      );
    case "koofr":
      return Boolean(credentials.username?.trim() && (credentials.appPassword?.trim() || credentials.password?.trim()));
    case "gdrive":
      return Boolean(credentials.clientId?.trim() && credentials.clientSecret?.trim() && credentials.refreshToken?.trim());
    case "backblaze":
      return Boolean(credentials.keyId?.trim() && credentials.appKey?.trim() && credentials.bucketName?.trim());
    default:
      return false;
  }
}

export interface StorageQuotaResult {
  service: string;
  storageId: string;
  connected: boolean;
  isEnabled: boolean;
  accountName?: string;
  usedBytes?: number;
  fileCount?: number;
  totalBytes?: number;
  usagePercent?: number;
  unlimited?: boolean;
  details?: string;
  error?: string;
  isPrivate?: boolean;
  lastChecked?: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

// 1. Get All Storages
export async function getAllStorages(): Promise<StorageRecord[]> {
  const db = await getDb();
  const res = db.exec("SELECT id, provider, label, credentials, is_private, is_active, created_at, updated_at FROM storages ORDER BY created_at ASC");
  
  if (!res || res.length === 0 || !res[0].values) {
    return [];
  }

  return res[0].values.map((row: any[]) => {
    let creds: Record<string, any> = {};
    try {
      creds = JSON.parse(row[3] || "{}");
    } catch (e) {
      creds = {};
    }

    const provider = row[1] as StorageProviderType;
    const isActive = row[5] === null || row[5] === undefined ? true : Boolean(row[5]);
    const isConnected = isActive ? isStorageConnected(provider, creds) : false;
    const stats = calculateStorageUsedBytes(db, String(row[0]), provider, creds);
    return {
      id: String(row[0]),
      provider,
      label: String(row[2]),
      credentials: creds,
      is_private: Boolean(row[4]),
      is_active: isActive,
      created_at: String(row[6] || new Date().toISOString()),
      updated_at: String(row[7] || new Date().toISOString()),
      isConnected,
      usedBytes: stats.usedBytes,
      fileCount: stats.fileCount
    };
  });
}

// 2. Get Storage By ID
export async function getStorageById(id: string): Promise<StorageRecord | null> {
  const db = await getDb();
  const stmt = db.prepare("SELECT id, provider, label, credentials, is_private, is_active, created_at, updated_at FROM storages WHERE id = :id");
  stmt.bind({ ":id": id });
  
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    let creds: Record<string, any> = {};
    try {
      creds = JSON.parse((row[3] as string) || "{}");
    } catch (e) {
      creds = {};
    }

    const provider = row[1] as StorageProviderType;
    const isActive = row[5] === null || row[5] === undefined ? true : Boolean(row[5]);
    const isConnected = isActive ? isStorageConnected(provider, creds) : false;
    const stats = calculateStorageUsedBytes(db, String(row[0]), provider, creds);
    return {
      id: String(row[0]),
      provider,
      label: String(row[2]),
      credentials: creds,
      is_private: Boolean(row[4]),
      is_active: isActive,
      created_at: String(row[6] || new Date().toISOString()),
      updated_at: String(row[7] || new Date().toISOString()),
      isConnected,
      usedBytes: stats.usedBytes,
      fileCount: stats.fileCount
    };
  }
  stmt.free();
  return null;
}

// 3. Save Storage (Upsert)
export async function saveStorage(data: {
  id?: string;
  provider: StorageProviderType;
  label: string;
  credentials: Record<string, any>;
  is_private?: boolean;
  is_active?: boolean;
}): Promise<StorageRecord> {
  const db = await getDb();
  const id = data.id || `storage_${data.provider}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  
  // Try to rename folder if updating an existing record with a new label
  if (data.id) {
    const oldStorage = await getStorageById(data.id);
    if (oldStorage && oldStorage.label !== data.label.trim()) {
      const oldPath = getSanitizedPath(oldStorage.provider, oldStorage.label);
      const newPath = getSanitizedPath(data.provider, data.label.trim());
      if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
        try {
          fs.mkdirSync(path.dirname(newPath), { recursive: true });
          fs.renameSync(oldPath, newPath);
        } catch (e) {
          console.error("Failed to rename storage folder", e);
        }
      }
    }
  }

  // Ensure target folder exists
  const targetPath = getSanitizedPath(data.provider, data.label.trim());
  if (!fs.existsSync(targetPath)) {
    try {
      fs.mkdirSync(targetPath, { recursive: true });
    } catch (e) {
      console.error("Failed to create storage folder", e);
    }
  }

  const now = new Date().toISOString();
  const isPrivate = data.is_private ? 1 : 0;
  // Respect inactive state if explicitly set to false
  const isActive = data.is_active === false ? 0 : 1;
  const credsStr = JSON.stringify(data.credentials || {});

  db.run(
    `INSERT INTO storages (id, provider, label, credentials, is_private, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       provider = excluded.provider,
       label = excluded.label,
       credentials = excluded.credentials,
       is_private = excluded.is_private,
       is_active = excluded.is_active,
       updated_at = excluded.updated_at`,
    [id, data.provider, data.label.trim(), credsStr, isPrivate, isActive, now, now]
  );

  saveDbToDisk();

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

  // Ensure Root Provider Folder exists at Root (parentId: null)
  insertOrUpdateFolderInDb({
    id: `provider-${data.provider}`,
    name: providerDisplayNames[data.provider] || data.provider,
    parentId: null,
    color: providerColors[data.provider] || "blue",
    isCloudFolder: true,
    cloudService: data.provider
  });

  // Ensure Instance Folder exists inside the Provider Folder
  insertOrUpdateFolderInDb({
    id: `instance-folder-${id}`,
    name: data.label.trim(),
    parentId: `provider-${data.provider}`,
    color: providerColors[data.provider] || "blue",
    isCloudFolder: true,
    cloudService: data.provider,
    storageId: id
  });

  // Re-link existing files from previous sessions or matching chat/bucket to this account
  try {
    const instanceFolderId = `instance-folder-${id}`;
    if (data.provider === "telegram") {
      const rawChatId = data.credentials?.chatId !== undefined ? String(data.credentials.chatId).trim() : (data.credentials?.targetChat ? String(data.credentials.targetChat).trim() : null);
      let cleanChatId = rawChatId;
      if (cleanChatId && cleanChatId.startsWith("-100")) cleanChatId = cleanChatId.slice(4);

      if (rawChatId) {
        db.run(
          `UPDATE files SET storage_id = ?, parent_id = ?
           WHERE (storage_provider = 'telegram' OR storage_target = 'telegram' OR telegram_message_id IS NOT NULL)
             AND (
               storage_id = ?
               OR storage_id IS NULL
               OR storage_id = ''
               OR telegram_chat_id = ?
               OR telegram_chat_id = ?
               OR cloud_identifier = ?
             )`,
          [id, instanceFolderId, id, rawChatId, cleanChatId, rawChatId]
        );
      } else {
        db.run(
          `UPDATE files SET storage_id = ?, parent_id = ?
           WHERE (storage_provider = 'telegram' OR storage_target = 'telegram')
             AND (storage_id = ? OR storage_id IS NULL OR storage_id = '')`,
          [id, instanceFolderId, id]
        );
      }
    } else if (data.provider === "backblaze") {
      const bucket = data.credentials?.bucketName ? String(data.credentials.bucketName).trim() : null;
      if (bucket) {
        db.run(
          `UPDATE files SET storage_id = ?, parent_id = ?
           WHERE (storage_provider = 'backblaze' OR storage_target = 'backblaze' OR cloud_identifier = ?)
             AND (storage_id IS NULL OR storage_id = '' OR storage_id = ?)`,
          [id, instanceFolderId, bucket, id]
        );
      }
    }
    saveDbToDisk();
  } catch (relinkErr) {
    console.warn("[saveStorage Relink Warning]", relinkErr);
  }

  return {
    id,
    provider: data.provider,
    label: data.label.trim(),
    credentials: data.credentials,
    is_private: Boolean(isPrivate),
    is_active: Boolean(isActive),
    created_at: now,
    updated_at: now
  };
}

// 4. Update Storage Label
export async function updateStorageLabel(id: string, newLabel: string): Promise<boolean> {
  const db = await getDb();
  
  const oldStorage = await getStorageById(id);
  if (oldStorage && oldStorage.label !== newLabel.trim()) {
    const oldPath = getSanitizedPath(oldStorage.provider, oldStorage.label);
    const newPath = getSanitizedPath(oldStorage.provider, newLabel.trim());
    if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
      try {
        fs.mkdirSync(path.dirname(newPath), { recursive: true });
        fs.renameSync(oldPath, newPath);
      } catch (e) {
        console.error("Failed to rename storage folder", e);
      }
    } else if (!fs.existsSync(newPath)) {
      try {
        fs.mkdirSync(newPath, { recursive: true });
      } catch (e) {
        console.error("Failed to create storage folder", e);
      }
    }
  }

  const now = new Date().toISOString();
  db.run(`UPDATE storages SET label = ?, is_active = 1, updated_at = ? WHERE id = ?`, [newLabel.trim(), now, id]);
  
  if (oldStorage) {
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

    insertOrUpdateFolderInDb({
      id: `provider-${oldStorage.provider}`,
      name: providerDisplayNames[oldStorage.provider] || oldStorage.provider,
      parentId: null,
      color: providerColors[oldStorage.provider] || "blue",
      isCloudFolder: true,
      cloudService: oldStorage.provider
    });

    insertOrUpdateFolderInDb({
      id: `instance-folder-${id}`,
      name: newLabel.trim(),
      parentId: `provider-${oldStorage.provider}`,
      color: providerColors[oldStorage.provider] || "blue",
      isCloudFolder: true,
      cloudService: oldStorage.provider,
      storageId: id
    });
  } else {
    db.run(`UPDATE folders SET name = ? WHERE id = ?`, [newLabel.trim(), `instance-folder-${id}`]);
  }

  saveDbToDisk();
  return true;
}

// 5. Toggle Storage Active
export async function toggleStorageActive(id: string, isActive: boolean): Promise<boolean> {
  const db = await getDb();
  const now = new Date().toISOString();
  db.run(`UPDATE storages SET is_active = ?, updated_at = ? WHERE id = ?`, [isActive ? 1 : 0, now, id]);

  if (!isActive) {
    // 1. Delete instance folder of this disconnected storage from folders table
    try {
      db.run(`DELETE FROM folders WHERE id = ? OR storage_id = ?`, [`instance-folder-${id}`, id]);
    } catch (e) {}

    // 2. Check if any other storage with the same provider is still active
    try {
      const storageRes = db.exec("SELECT provider FROM storages WHERE id = '" + id.replace(/'/g, "''") + "'");
      if (storageRes && storageRes.length > 0 && storageRes[0].values?.length > 0) {
        const provider = storageRes[0].values[0][0];
        const otherActive = db.exec("SELECT count(*) FROM storages WHERE provider = '" + String(provider).replace(/'/g, "''") + "' AND is_active = 1 AND id != '" + id.replace(/'/g, "''") + "'");
        const activeCount = otherActive && otherActive[0]?.values?.[0]?.[0] ? Number(otherActive[0].values[0][0]) : 0;
        if (activeCount === 0) {
          db.run(`DELETE FROM folders WHERE id = ?`, [`provider-${provider}`]);
        }
      }
    } catch (e) {}
  }
  saveDbToDisk();
  return true;
}

// 5.1 System Configuration & Enabled Providers
export async function getEnabledProviders(): Promise<StorageProviderType[]> {
  try {
    const db = await getDb();
    const stmt = db.prepare("SELECT value FROM system_config WHERE key = 'enabled_providers'");
    if (stmt.step()) {
      const val = stmt.get()[0] as string;
      stmt.free();
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } else {
      stmt.free();
    }
  } catch (e) {
    console.error("[getEnabledProviders Error]", e);
  }
  // Default enabled providers per user requirement: Google Drive, Telegram Cloud, Hugging Face
  return ["gdrive", "telegram", "huggingface"];
}

export async function setEnabledProviders(providers: StorageProviderType[]): Promise<boolean> {
  try {
    const db = await getDb();
    const now = new Date().toISOString();
    const valStr = JSON.stringify(providers);
    db.run(
      `INSERT INTO system_config (key, value, updated_at)
       VALUES ('enabled_providers', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [valStr, now]
    );
    saveDbToDisk();
    return true;
  } catch (e) {
    console.error("[setEnabledProviders Error]", e);
    return false;
  }
}

// 6. Delete Storage
export async function deleteStorage(id: string): Promise<boolean> {
  const db = await getDb();
  
  // Cascade Cleanup on Disconnect
  // 1. Find all folders belonging to this storage and delete them
  db.run(`DELETE FROM folders WHERE storage_id = ?`, [id]);
  
  // 2. Also ensure the root instance folder is deleted
  db.run(`DELETE FROM folders WHERE id = ?`, [`instance-folder-${id}`]);

  // 3. Delete all files belonging to this storage
  db.run(`DELETE FROM files WHERE storage_id = ? OR storage_target = ?`, [id, id]);

  // 4. Finally delete the storage account itself
  db.run(`DELETE FROM storages WHERE id = ?`, [id]);

  saveDbToDisk();
  return true;
}

// 7. Test Connection & Get Quota for a Storage Instance
export async function testStorageConnection(storage: StorageRecord, lang = "fa"): Promise<StorageQuotaResult> {
  const isFa = lang === "fa";
  const db = await getDb();
  const { provider, credentials, label, is_private, id } = storage;

  try {
    // A. GitHub Test
    if (provider === "github") {
      const token = credentials.token?.trim();
      const repo = credentials.repo?.trim();
      const releaseTag = (credentials.releaseTag?.trim() || "storage-v1").trim();

      if (!token || !repo) {
        throw new Error(isFa ? "لطفاً توکن گیت‌هاب و نام رپو (owner/repo) را وارد کنید." : "Please enter GitHub Token and Repository (owner/repo).");
      }

      const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "PersonalFileManager/2.1.0"
      };

      const repoRes = await fetch(`https://api.github.com/repos/${cleanRepo}`, { 
        headers,
        signal: AbortSignal.timeout(8000)
      });
      if (!repoRes.ok) {
        if (repoRes.status === 401) throw new Error(isFa ? "توکن گیت‌هاب نامعتبر است (401 Unauthorized)." : "Invalid GitHub Token (401).");
        if (repoRes.status === 404) throw new Error(isFa ? `مخزن "${cleanRepo}" یافت نشد یا توکن دسترسی ندارد.` : `Repository "${cleanRepo}" not found or unauthorized.`);
        throw new Error(`GitHub API Error: HTTP ${repoRes.status}`);
      }

      const repoData = (await repoRes.json()) as any;
      const repoIsPrivate = Boolean(repoData.private);

      // Check or ensure release tag
      let releaseData: any = null;
      const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(releaseTag)}`, { 
        headers,
        signal: AbortSignal.timeout(8000)
      });
      if (relRes.ok) {
        releaseData = await relRes.json();
      } else if (relRes.status === 404) {
        const createRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            tag_name: releaseTag,
            name: `Storage Partition (${releaseTag})`,
            body: "Storage partition automatically created by Personal File Manager",
            draft: false,
            prerelease: false
          })
        });
        if (createRes.ok) releaseData = await createRes.json();
      }

      const assetCount = releaseData?.assets?.length || 0;
      const assetBytes = (releaseData?.assets || []).reduce((acc: number, a: any) => acc + (a.size || 0), 0);

      return {
        service: "github",
        storageId: id,
        connected: true,
        isEnabled: storage.is_active,
        accountName: `GitHub: ${cleanRepo} (${repoIsPrivate || is_private ? (isFa ? "خصوصی" : "Private") : (isFa ? "عمومی" : "Public")})`,
        usedBytes: assetBytes,
        totalBytes: 0,
        usagePercent: 0,
        unlimited: true,
        isPrivate: is_private || repoIsPrivate,
        details: isFa
          ? `ریلیز: "${releaseTag}" • تعداد ${assetCount} فایل (${formatBytes(assetBytes)}) • ${is_private || repoIsPrivate ? "پروکسی استریم امن" : "لینک مستقیم CDN"}`
          : `Release: "${releaseTag}" • ${assetCount} assets (${formatBytes(assetBytes)}) • ${is_private || repoIsPrivate ? "Secure Proxy Stream" : "Direct CDN"}`
      };
    }

    // B. Hugging Face Test
    if (provider === "huggingface") {
      const token = credentials.token?.trim();
      const repo = credentials.repo?.trim();

      if (!token || !repo) {
        throw new Error(isFa ? "لطفاً توکن Hugging Face (با دسترسی Write) و نام دیتاست (username/dataset) را وارد کنید." : "Please enter Hugging Face Write Token and Dataset name (username/dataset).");
      }

      const rawTrimmed = repo.trim();
      let preferredType: "dataset" | "model" | "space" = credentials.repoType === "model" || credentials.repoType === "space" ? credentials.repoType : "dataset";
      if (/^https?:\/\/huggingface\.co\/spaces\//i.test(rawTrimmed)) preferredType = "space";
      else if (/^https?:\/\/huggingface\.co\/models\//i.test(rawTrimmed)) preferredType = "model";

      const cleanRepo = rawTrimmed
        .replace(/^https?:\/\/huggingface\.co\/(datasets\/|models\/|spaces\/)?/i, "")
        .replace(/\/(tree|blob|resolve)\/.*$/i, "")
        .replace(/^\/+|\/+$/g, "")
        .trim();
      const headers = {
        Authorization: `Bearer ${token}`,
        "User-Agent": "PersonalFileManager/2.1.0"
      };

      const candidateTypes: Array<"dataset" | "model" | "space"> = Array.from(new Set([preferredType, "dataset", "model", "space"]));
      let hfRes: Response | null = null;
      let resolvedType: "dataset" | "model" | "space" = preferredType;
      for (const rType of candidateTypes) {
        const endpointType = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
        const attemptRes = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}`, {
          headers,
          signal: AbortSignal.timeout(8000)
        });
        hfRes = attemptRes;
        if (attemptRes.ok || attemptRes.status === 401 || attemptRes.status === 403) {
          resolvedType = rType;
          break;
        }
      }

      if (!hfRes || !hfRes.ok) {
        if (hfRes?.status === 401 || hfRes?.status === 403) throw new Error(isFa ? "توکن Hugging Face نامعتبر است (401/403)." : "Invalid Hugging Face Token (401/403).");
        if (hfRes?.status === 404 || !hfRes) throw new Error(isFa ? `دیتاست "${cleanRepo}" یافت نشد. لطفاً در سایت بسازید.` : `Dataset "${cleanRepo}" not found.`);
        throw new Error(`Hugging Face API Error: HTTP ${hfRes.status}`);
      }

      const hfData = (await hfRes.json()) as any;
      const hfIsPrivate = Boolean(hfData.private);
      const author = hfData.author || cleanRepo.split("/")[0];
      const defaultBranch = encodeURIComponent(hfData.defaultBranch || "main");
      const endpointType = resolvedType === "model" ? "models" : resolvedType === "space" ? "spaces" : "datasets";

      // Calculate total files & size in repo tree
      let hfBytes = 0;
      let hfCount = 0;
      try {
        const treeRes = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}/tree/${defaultBranch}?recursive=true`, { 
          headers,
          signal: AbortSignal.timeout(5000)
        });
        if (treeRes.ok) {
          const treeData = (await treeRes.json()) as any[];
          if (Array.isArray(treeData)) {
            for (const item of treeData) {
              if (item.type === "file") {
                hfCount++;
                hfBytes += (item.size || 0);
              }
            }
          }
        }
      } catch (e) {
        // Fallback gracefully if tree fetch times out
      }

      return {
        service: "huggingface",
        storageId: id,
        connected: true,
        isEnabled: storage.is_active,
        accountName: `HF: ${cleanRepo} (${hfIsPrivate || is_private ? (isFa ? "خصوصی" : "Private") : (isFa ? "عمومی" : "Public")})`,
        usedBytes: hfBytes,
        totalBytes: 0,
        usagePercent: 0,
        unlimited: true,
        isPrivate: is_private || hfIsPrivate,
        details: isFa
          ? `مالک: ${author} • تعداد ${hfCount} فایل (${formatBytes(hfBytes)}) • ${is_private || hfIsPrivate ? "دیتاست اختصاصی (پروکسی امن)" : "دیتاست عمومی (لینک مستقیم CDN)"}`
          : `Author: ${author} • ${hfCount} files (${formatBytes(hfBytes)}) • ${is_private || hfIsPrivate ? "Private Dataset" : "Public Dataset"}`
      };
    }

    // C. Koofr (WebDAV) Test
    if (provider === "koofr") {
      const username = credentials.username?.trim();
      const password = (credentials.appPassword || credentials.password)?.trim();
      const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");

      if (!username || !password) {
        throw new Error(isFa ? "لطفاً نام کاربری (ایمیل) و رمز عبور اپلیکیشن Koofr را وارد کنید." : "Please enter your Koofr username and App Password.");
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

      const koofrRes = await fetch(endpoint, {
        method: "PROPFIND",
        headers: {
          Authorization: authHeader,
          Depth: "0",
          "Content-Type": "application/xml; charset=utf-8",
          "User-Agent": "PersonalFileManager/2.1.0"
        },
        signal: AbortSignal.timeout(8000),
        body: propfindXml
      });

      if (!koofrRes.ok) {
        if (koofrRes.status === 401 || koofrRes.status === 403) {
          throw new Error(isFa ? "اطلاعات احراز هویت Koofr نامعتبر است (نام کاربری یا App Password اشتباه است)." : "Invalid Koofr credentials (401 Unauthorized). Please check your email and App Password.");
        }
        throw new Error(`Koofr WebDAV Error: HTTP ${koofrRes.status} ${koofrRes.statusText}`);
      }

      const xmlText = await koofrRes.text();
      
      // Parse quota from WebDAV XML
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
        service: "koofr",
        storageId: id,
        connected: true,
        isEnabled: storage.is_active,
        accountName: username,
        usedBytes,
        totalBytes,
        usagePercent,
        unlimited: false,
        isPrivate: true,
        details: isFa
          ? `کاربر: ${username} • مصرف: ${formatBytes(usedBytes)} از ${formatBytes(totalBytes)} (${usagePercent}%) • پروتکل WebDAV`
          : `User: ${username} • Used: ${formatBytes(usedBytes)} / ${formatBytes(totalBytes)} (${usagePercent}%) • WebDAV Protocol`
      };
    }

    // D. Telegram Test
    if (provider === "telegram") {
      const mode = credentials.mode || (credentials.botToken ? "bot" : "user");
      const stats = calculateStorageUsedBytes(db, id, "telegram", credentials);

      if (mode === "bot") {
        const botToken = credentials.botToken?.trim();
        const chatId = credentials.chatId?.trim();
        if (!botToken || !chatId) {
          throw new Error(isFa ? "لطفاً توکن ربات تلگرام و شناسه چت (Chat ID) را وارد کنید." : "Please enter Telegram Bot Token and Chat ID.");
        }

        const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
          signal: AbortSignal.timeout(6000)
        });
        const meData = (await meRes.json()) as any;
        if (!meData.ok) {
          throw new Error(isFa ? "توکن ربات تلگرام نامعتبر است." : "Invalid Telegram Bot Token.");
        }

        return {
          service: "telegram",
          storageId: id,
          connected: true,
          isEnabled: storage.is_active,
          accountName: `@${meData.result?.username || "Telegram Bot"}`,
          usedBytes: stats.usedBytes,
          fileCount: stats.fileCount,
          totalBytes: 0,
          unlimited: true,
          isPrivate: true,
          details: isFa
            ? `ربات متصل: @${meData.result?.username} (چت مقصد: ${chatId}) • ${formatBytes(stats.usedBytes)} (${stats.fileCount} فایل)`
            : `Bot: @${meData.result?.username} (Chat: ${chatId}) • ${formatBytes(stats.usedBytes)} (${stats.fileCount} files)`
        };
      } else {
        const sessionString = credentials.sessionString?.trim();
        const apiId = credentials.apiId ? parseInt(String(credentials.apiId).trim(), 10) : 0;
        const apiHash = credentials.apiHash ? String(credentials.apiHash).trim() : "";
        if (!sessionString) {
          throw new Error(isFa ? "لطفاً سشن کلاینت تلگرام را وارد کنید." : "Telegram session string missing.");
        }

        let accountName = isFa ? "کلاینت تلگرام (MTProto)" : "Telegram MTProto Account";
        let liveBytes = stats.usedBytes;
        let liveCount = stats.fileCount;
        let channelName = "";

        if (apiId && apiHash && sessionString) {
          let client: TelegramClient | null = null;
          try {
            const session = new StringSession(sessionString);
            client = new TelegramClient(session, apiId, apiHash, { connectionRetries: 1 });
            
            await Promise.race([
              (async () => {
                await client!.connect();
                try {
                  const me = await client!.getMe() as any;
                  if (me) {
                    const name = [me.firstName, me.lastName].filter(Boolean).join(" ");
                    accountName = me.username ? `@${me.username}` : (name || "Telegram User");
                  }
                } catch (e) {}

                const rawChat = credentials.chatId !== undefined && credentials.chatId !== ""
                  ? String(credentials.chatId).trim()
                  : (credentials.targetChat ? String(credentials.targetChat).trim() : "");

                if (rawChat) {
                  try {
                    await client!.getDialogs({ limit: 20 });
                  } catch (dErr) {}

                  let targetPeer: any = rawChat;
                  if (rawChat !== "me") {
                    const isNumeric = /^-?\d+$/.test(rawChat);
                    const peerAsId = isNumeric ? BigInt(rawChat) : rawChat;
                    try {
                      targetPeer = await client!.getEntity(peerAsId as any);
                    } catch (e1) {
                      try {
                        targetPeer = await client!.getInputEntity(peerAsId as any);
                      } catch (e2) {
                        targetPeer = peerAsId;
                      }
                    }
                  }

                  if (targetPeer?.title || targetPeer?.username) {
                    channelName = targetPeer.title || `@${targetPeer.username}`;
                  }

                  const messages = await client!.getMessages(targetPeer, { limit: 100 });
                  let scannedBytes = 0;
                  let scannedCount = 0;
                  for (const msg of messages as any[]) {
                    if (!msg || msg.className === "MessageEmpty" || !msg.id) continue;
                    const media = msg.media || msg.document || msg.photo || msg.video || msg.file;
                    if (!media) continue;
                    const doc = media.document || media;
                    const size = Number(doc?.size || 0);
                    if (size > 0) {
                      scannedBytes += size;
                      scannedCount++;
                    }
                  }
                  if (scannedCount > 0 || scannedBytes > 0) {
                    liveBytes = Math.max(stats.usedBytes, scannedBytes);
                    liveCount = Math.max(stats.fileCount, scannedCount);
                  }
                }
              })(),
              new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram operation timed out")), 5000))
            ]);
          } catch (mErr) {
            console.warn("[Telegram MTProto testStorageConnection]", mErr);
          } finally {
            if (client) {
              try {
                await Promise.race([
                  client.disconnect(),
                  new Promise(r => setTimeout(r, 1000))
                ]);
              } catch (e) {}
            }
          }
        }

        return {
          service: "telegram",
          storageId: id,
          connected: true,
          isEnabled: storage.is_active,
          accountName,
          usedBytes: liveBytes,
          fileCount: liveCount,
          totalBytes: 0,
          unlimited: true,
          isPrivate: true,
          details: isFa
            ? `متصل به اکانت تلگرام (${channelName || "سشن تایید شده"}) • ${formatBytes(liveBytes)} (${liveCount} فایل)`
            : `Connected via MTProto (${channelName || "Verified Session"}) • ${formatBytes(liveBytes)} (${liveCount} files)`
        };
      }
    }

    // E. Google Drive Test
    if (provider === "gdrive") {
      const clientId = credentials.clientId?.trim();
      const clientSecret = credentials.clientSecret?.trim();
      const refreshToken = credentials.refreshToken?.trim();
      if (!clientId || !clientSecret || !refreshToken) {
        throw new Error(isFa ? "اطلاعات گوگل درایو ناقص است." : "Google Drive credentials incomplete.");
      }

      const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret);
      oAuth2Client.setCredentials({ refresh_token: refreshToken });
      await Promise.race([
        oAuth2Client.getAccessToken(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive auth timeout")), 6000))
      ]);
      const drive = google.drive({ version: "v3", auth: oAuth2Client });
      const about = await Promise.race([
        drive.about.get({ fields: "user, storageQuota" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive about request timeout")), 6000))
      ]) as any;

      const user = about.data?.user?.displayName || about.data?.user?.emailAddress || "Google User";
      const quota = about.data?.storageQuota;
      // 1. Dynamic Account Limit directly from drive.about.get() storageQuota.limit
      const dynamicLimit = quota?.limit ? parseInt(quota.limit, 10) : 0;
      const accountUsage = quota?.usage ? parseInt(quota.usage, 10) : 0;

      const folderId = credentials.folderId?.trim();
      let effectiveUsedBytes = accountUsage;
      let folderFileCount = 0;

      // 2. Used space calculation:
      // If folderId is provided, sum size of files in that folder with drive.files.list
      // If folderId is empty, use storageQuota.usage
      if (folderId) {
        try {
          const listRes = await Promise.race([
            drive.files.list({
              q: `'${folderId}' in parents and trashed = false`,
              fields: "files(id, name, size)",
              pageSize: 1000
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive list files timeout")), 6000))
          ]) as any;
          if (listRes.data?.files && Array.isArray(listRes.data.files)) {
            folderFileCount = listRes.data.files.length;
            effectiveUsedBytes = listRes.data.files.reduce((sum: number, f: any) => sum + parseInt(f.size || "0", 10), 0);
          }
        } catch (fErr) {
          console.warn("[GDrive Folder Query]", fErr);
        }
      }

      const usagePercent = dynamicLimit > 0 ? Math.round((effectiveUsedBytes / dynamicLimit) * 100) : 0;

      // 3. Final format: [folder or account size] / [dynamic limit] (e.g. 450 MB / 2 TB)
      return {
        service: "gdrive",
        storageId: id,
        connected: true,
        isEnabled: storage.is_active,
        accountName: user,
        usedBytes: effectiveUsedBytes,
        totalBytes: dynamicLimit,
        usagePercent,
        unlimited: dynamicLimit === 0,
        isPrivate: true,
        details: isFa
          ? `حساب: ${user} • ${formatBytes(effectiveUsedBytes)} / ${dynamicLimit > 0 ? formatBytes(dynamicLimit) : "نامحدود"}${folderId ? ` (${folderFileCount} فایل)` : ""}`
          : `Account: ${user} • ${formatBytes(effectiveUsedBytes)} / ${dynamicLimit > 0 ? formatBytes(dynamicLimit) : "Unlimited"}${folderId ? ` (${folderFileCount} files)` : ""}`
      };
    }

    // F. Backblaze B2 Test
    if (provider === "backblaze") {
      const keyId = credentials.keyId?.trim();
      const appKey = credentials.appKey?.trim();
      const bucketName = credentials.bucketName?.trim();
      let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
      endpoint = endpoint.replace(/^https?:\/\//, "");
      
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";

      if (!keyId || !appKey || !bucketName) {
        throw new Error(isFa ? "اطلاعات Backblaze B2 ناقص است." : "Backblaze B2 credentials incomplete.");
      }

      const s3 = new S3Client({
        endpoint: `https://${endpoint}`,
        region,
        credentials: { accessKeyId: keyId, secretAccessKey: appKey },
        forcePathStyle: true
      });

      await s3.send(new HeadBucketCommand({ Bucket: bucketName }));

      // Fetch usedBytes from bucket contents or local database
      const stats = calculateStorageUsedBytes(db, id, "backblaze", credentials);
      let s3Bytes = 0;
      let s3Count = 0;
      try {
        const listCmd = new ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 1000 });
        const listRes = await s3.send(listCmd);
        if (listRes.Contents && Array.isArray(listRes.Contents)) {
          for (const obj of listRes.Contents) {
            s3Bytes += obj.Size || 0;
            s3Count++;
          }
        }
      } catch (listErr) {
        console.warn("[Backblaze Test List Warning]", listErr);
      }

      const effectiveUsedBytes = s3Bytes > 0 ? s3Bytes : stats.usedBytes;
      const effectiveCount = s3Count > 0 ? s3Count : stats.fileCount;

      return {
        service: "backblaze",
        storageId: id,
        connected: true,
        isEnabled: storage.is_active,
        accountName: `Bucket: ${bucketName}`,
        usedBytes: effectiveUsedBytes,
        fileCount: effectiveCount,
        totalBytes: 0,
        unlimited: true,
        isPrivate: true,
        details: isFa
          ? `باکت "${bucketName}" متصل است • ${formatBytes(effectiveUsedBytes)} (${effectiveCount} فایل)`
          : `Bucket "${bucketName}" active & connected • ${formatBytes(effectiveUsedBytes)} (${effectiveCount} files)`
      };
    }

    throw new Error(`سرویس ناشناخته: ${provider}`);
  } catch (err: any) {
    return {
      service: provider,
      storageId: id,
      connected: false,
      isEnabled: storage.is_active,
      error: err.message || "Connection test failed",
      lastChecked: new Date().toISOString()
    };
  }
}

// 8. Auto-migration from legacy metadata
export async function migrateLegacyMetadata(legacySettings?: any) {
  try {
    const existing = await getAllStorages();
    if (existing.length > 0) {
      return; // Already migrated or has records
    }

    // Check if legacy settings exist
    const cfg = legacySettings || {};

    // 1. Google Drive
    if (cfg.gdriveClientId && cfg.gdriveClientSecret) {
      await saveStorage({
        id: "gdrive_default",
        provider: "gdrive",
        label: "Google Drive (Main)",
        credentials: {
          clientId: cfg.gdriveClientId,
          clientSecret: cfg.gdriveClientSecret,
          refreshToken: cfg.gdriveRefreshToken,
          folderId: cfg.gdriveFolderId
        },
        is_private: true,
        is_active: cfg.gdriveEnabled !== false
      });
    }

    // 2. Telegram
    if (cfg.telegramBotToken || cfg.telegramSessionString) {
      await saveStorage({
        id: "telegram_default",
        provider: "telegram",
        label: "Telegram Cloud",
        credentials: {
          mode: cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user"),
          botToken: cfg.telegramBotToken,
          chatId: cfg.telegramChatId,
          apiId: cfg.telegramApiId,
          apiHash: cfg.telegramApiHash,
          phoneNumber: cfg.telegramPhoneNumber,
          sessionString: cfg.telegramSessionString
        },
        is_private: true,
        is_active: cfg.telegramEnabled !== false
      });
    }

    // 3. Backblaze B2
    if (cfg.backblazeKeyId && cfg.backblazeAppKey) {
      await saveStorage({
        id: "backblaze_default",
        provider: "backblaze",
        label: "Backblaze B2",
        credentials: {
          keyId: cfg.backblazeKeyId,
          appKey: cfg.backblazeAppKey,
          bucketName: cfg.backblazeBucketName,
          endpoint: cfg.backblazeEndpoint
        },
        is_private: true,
        is_active: cfg.backblazeEnabled !== false
      });
    }

    // 4. Koofr (WebDAV)
    if (cfg.koofrUsername && (cfg.koofrAppPassword || (cfg as any).koofrPassword)) {
      await saveStorage({
        id: "koofr_default",
        provider: "koofr",
        label: "Koofr (WebDAV)",
        credentials: {
          username: cfg.koofrUsername,
          appPassword: cfg.koofrAppPassword || (cfg as any).koofrPassword,
          endpoint: cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr"
        },
        is_private: true,
        is_active: cfg.koofrEnabled !== false
      });
    }

    // 5. GitHub Public
    const ghPubToken = cfg.githubPublicToken || cfg.githubToken;
    const ghPubRepo = cfg.githubPublicRepo || cfg.githubRepo;
    if (ghPubToken && ghPubRepo) {
      await saveStorage({
        id: "github_pub_default",
        provider: "github",
        label: "🐙 GitHub - Public Releases",
        credentials: {
          token: ghPubToken,
          repo: ghPubRepo,
          releaseTag: cfg.githubPublicReleaseTag || cfg.githubReleaseTag || "storage-v1"
        },
        is_private: false,
        is_active: cfg.githubPublicEnabled !== false
      });
    }

    // 6. GitHub Private
    if (cfg.githubPrivateToken && cfg.githubPrivateRepo) {
      await saveStorage({
        id: "github_priv_default",
        provider: "github",
        label: "🔒 GitHub - Private Releases",
        credentials: {
          token: cfg.githubPrivateToken,
          repo: cfg.githubPrivateRepo,
          releaseTag: cfg.githubPrivateReleaseTag || "storage-v1"
        },
        is_private: true,
        is_active: cfg.githubPrivateEnabled !== false
      });
    }

    // 7. Hugging Face Public
    const hfPubToken = cfg.huggingfacePublicToken || cfg.huggingfaceToken;
    const hfPubRepo = cfg.huggingfacePublicRepo || cfg.huggingfaceRepo;
    if (hfPubToken && hfPubRepo) {
      await saveStorage({
        id: "hf_pub_default",
        provider: "huggingface",
        label: "🤗 Hugging Face - Public Dataset",
        credentials: {
          token: hfPubToken,
          repo: hfPubRepo
        },
        is_private: false,
        is_active: cfg.huggingfacePublicEnabled !== false
      });
    }

    // 8. Hugging Face Private
    if (cfg.huggingfacePrivateToken && cfg.huggingfacePrivateRepo) {
      await saveStorage({
        id: "hf_priv_default",
        provider: "huggingface",
        label: "🔒 Hugging Face - Private Dataset",
        credentials: {
          token: cfg.huggingfacePrivateToken,
          repo: cfg.huggingfacePrivateRepo
        },
        is_private: true,
        is_active: cfg.huggingfacePrivateEnabled !== false
      });
    }

    console.log("[SQLite Migration] Successfully migrated legacy settings to storages table.");
  } catch (err) {
    console.error("[SQLite Migration Error]:", err);
  }
}
