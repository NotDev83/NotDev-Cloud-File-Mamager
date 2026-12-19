import initSqlJs, { Database, SqlJsStatic } from "sql.js";
import fs from "fs";
import path from "path";
import os from "os";

let SQL: SqlJsStatic | null = null;
let dbInstance: Database | null = null;

export function getProjectRootDirFromDb(): string {
  if (typeof __dirname !== "undefined") {
    const dirBase = path.basename(__dirname);
    if (dirBase === "dist" || dirBase === "server") {
      return path.resolve(__dirname, "..");
    }
    return __dirname;
  }
  return process.cwd();
}

// Determine database path according to specification:
// Target: ../private/database.sqlite relative to project root
export function getDbPaths() {
  const projectRoot = getProjectRootDirFromDb();
  const primaryDir = path.resolve(projectRoot, "..", "private");
  const fallbackDir = path.resolve(projectRoot, "private");

  let targetDir = primaryDir;
  try {
    if (!fs.existsSync(primaryDir)) {
      fs.mkdirSync(primaryDir, { recursive: true });
    }
  } catch (err) {
    targetDir = fallbackDir;
    if (!fs.existsSync(fallbackDir)) {
      fs.mkdirSync(fallbackDir, { recursive: true });
    }
  }

  const dbFilePath = path.join(targetDir, "database.sqlite");
  return { targetDir, dbFilePath };
}

export interface FileItem {
  id: string;
  name: string;
  size: number;
  type: string;
  parentId: string | null;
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

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  createdAt?: string;
  color?: string;
  isCloudFolder?: boolean;
  cloudService?: string;
  storageId?: string;
}

export interface AppSettings {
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
  cloud?: Record<string, any>;
  cloudQuotas?: Record<string, any>;
  apiTokenHash?: string;
  apiTokenScopes?: Array<"read" | "write" | "delete" | "backup">;
  apiTokenCreatedAt?: string;
}

export function getDefaultTempDir(): string {
  return path.join(os.homedir(), "app_tmp");
}

export function getDefaultYtdlpPath(): string {
  return path.join(os.homedir(), "bin", "yt-dlp");
}

export function getDefaultFfmpegPath(): string {
  return "/usr/local/bin/ffmpeg";
}

export interface AppStats {
  totalUploadedBytes: number;
  totalDownloadedBytes: number;
}

export interface DBMetadata {
  folders: FolderItem[];
  files: FileItem[];
  stats: AppStats;
  settings: AppSettings;
}

export const defaultSettings: AppSettings = {
  language: "en",
  theme: "dark",
  youtubeCookies: "",
  passwordVal: "",
  ytdlpPath: getDefaultYtdlpPath(),
  ffmpegPath: getDefaultFfmpegPath(),
  cookiesPath: "../private/youtube-cookies.txt",
  tempDirPath: getDefaultTempDir(),
  torrentTcpPort: 6950,
  torrentUdpPort: 6955,
  cloud: {},
  cloudQuotas: {}
};

export const defaultStats: AppStats = {
  totalUploadedBytes: 0,
  totalDownloadedBytes: 0
};

export async function getDb(uploadsDirOverride?: string): Promise<Database> {
  if (dbInstance) {
    return dbInstance;
  }

  if (!SQL) {
    SQL = await initSqlJs();
  }

  const { dbFilePath } = getDbPaths();

  if (fs.existsSync(dbFilePath)) {
    try {
      const fileBuffer = fs.readFileSync(dbFilePath);
      dbInstance = new SQL.Database(fileBuffer);
      console.log(`[SQLite] Loaded database from ${dbFilePath}`);
    } catch (e) {
      console.error(`[SQLite] Error reading database file, creating fresh:`, e);
      dbInstance = new SQL.Database();
    }
  } else {
    console.log(`[SQLite] Creating fresh database at ${dbFilePath}`);
    dbInstance = new SQL.Database();
  }

  // Initialize Schema
  initSchema(dbInstance);

  // Auto-migrate from any legacy metadata.json and delete it from disk
  migrateAndCleanupMetadataJson(dbInstance);

  // Run cleanup migration for folder hierarchy & remove duplicates/loops
  cleanAndNormalizeFolderHierarchy(dbInstance);

  // Reconcile physical local uploads and prune ghost files
  const uploadsDir = uploadsDirOverride || path.resolve(getProjectRootDirFromDb(), "uploads");
  reconcileLocalFilesInDb(uploadsDir, dbInstance);

  saveDbToDisk();

  return dbInstance;
}

export function getDbSync(): Database {
  if (!dbInstance) {
    throw new Error("[SQLite] Database is not initialized. Ensure getDb() was awaited on startup.");
  }
  return dbInstance;
}

function initSchema(db: Database) {
  db.run(`
    CREATE TABLE IF NOT EXISTS storages (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      credentials TEXT NOT NULL,
      is_private INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      size INTEGER DEFAULT 0,
      type TEXT NOT NULL,
      parent_id TEXT,
      created_at TEXT,
      download_url TEXT,
      direct_url TEXT,
      direct_download_url TEXT,
      file_path TEXT,
      source_url TEXT,
      is_favorite INTEGER DEFAULT 0,
      storage_target TEXT,
      storage_provider TEXT,
      storage_id TEXT,
      is_private INTEGER DEFAULT 0,
      is_remote_upload INTEGER DEFAULT 0,
      cloud_ref TEXT,
      cloud_file_id TEXT,
      cloud_key TEXT,
      cloud_identifier TEXT,
      identifier_or_folder TEXT,
      telegram_message_id INTEGER,
      telegram_chat_id TEXT
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT,
      created_at TEXT,
      color TEXT,
      is_cloud_folder INTEGER DEFAULT 0,
      cloud_service TEXT,
      storage_id TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
    CREATE INDEX IF NOT EXISTS idx_files_parent ON files(parent_id);
    CREATE INDEX IF NOT EXISTS idx_files_storage ON files(storage_target, storage_provider);
  `);
}

// ----------------------------------------------------
// Database Cleanup & Hierarchy Normalization Migration
// ----------------------------------------------------
export function cleanAndNormalizeFolderHierarchy(db: Database): { repaired: number; duplicatesRemoved: number } {
  let repaired = 0;
  let duplicatesRemoved = 0;

  try {
    // 1. (MIGRATION) Completely wipe out old static cloud-folder-* items per user request
    db.run(`DELETE FROM folders WHERE id LIKE 'cloud-folder-%'`);
    
    // Also remove any files that somehow anchored to them directly (should be handled by instance migration, but just in case)
    db.run(`DELETE FROM files WHERE parent_id LIKE 'cloud-folder-%'`);

    // 2. Normalize text 'null', 'root', '' strings to SQL NULL
    db.run(`UPDATE folders SET parent_id = NULL WHERE parent_id IN ('null', 'root', '', 'undefined')`);
    db.run(`UPDATE files SET parent_id = NULL WHERE parent_id IN ('null', 'root', '', 'undefined')`);

    // Migrate old default enabled_providers ("gdrive", "telegram", "github") to include huggingface and remove github from defaults
    try {
      const cfgStmt = db.prepare("SELECT value FROM system_config WHERE key = 'enabled_providers'");
      if (cfgStmt.step()) {
        const val = cfgStmt.get()[0] as string;
        cfgStmt.free();
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed) && parsed.length === 3 && parsed.includes("gdrive") && parsed.includes("telegram") && parsed.includes("github")) {
          const updated = ["gdrive", "telegram", "huggingface"];
          db.run(
            "UPDATE system_config SET value = ?, updated_at = ? WHERE key = 'enabled_providers'",
            [JSON.stringify(updated), new Date().toISOString()]
          );
        }
      } else {
        cfgStmt.free();
      }
    } catch (e) {
      console.error("[Migration enabled_providers error]", e);
    }

    // Ensure storages with uninitialized active state default to active
    db.run(`UPDATE storages SET is_active = 1 WHERE is_active IS NULL AND credentials IS NOT NULL AND credentials != '{}'`);

    // 3. Prevent local files from having cloud/instance folder as parentId
    db.run(`UPDATE files SET parent_id = NULL WHERE (storage_target = 'local' OR storage_target IS NULL) AND (parent_id LIKE 'cloud-folder-%' OR parent_id LIKE 'instance-folder-%' OR parent_id LIKE 'gdrive-folder-%')`);

    // 4. Break direct self-reference cycles
    db.run(`UPDATE folders SET parent_id = NULL WHERE parent_id = id`);

    // 5. Remove fake/corrupted nested duplicates of root provider folders
    const rootProviderNames = [
      "google drive", "telegram cloud", "github releases", 
      "hugging face", "koofr (webdav)", "backblaze b2", "archive.org", "mtproto"
    ];

    const allFolders = getAllFoldersFromDb(db);

    // Break multi-node circular cycles
    for (const folder of allFolders) {
      const visited = new Set<string>();
      let curr: FolderItem | undefined = folder;
      let hasCycle = false;
      while (curr && curr.parentId) {
        if (visited.has(curr.id)) {
          hasCycle = true;
          break;
        }
        visited.add(curr.id);
        const nextParentId: string | null = curr.parentId;
        curr = allFolders.find(f => f.id === nextParentId);
      }
      if (hasCycle) {
        db.run("UPDATE folders SET parent_id = NULL WHERE id = ?", [folder.id]);
        repaired++;
      }
    }

    // 5. Deduplicate folders: If multiple folders share the same (parent_id, name, cloud_service, storage_id)
    const freshFolders = getAllFoldersFromDb(db);
    const folderGroups = new Map<string, FolderItem[]>();

    for (const f of freshFolders) {
      const normParent = f.parentId || "__ROOT__";
      const normName = f.name.trim().toLowerCase();
      const normService = f.cloudService || "__NONE__";
      const normStorage = f.storageId || "__NONE__";
      const key = `${normParent}:::${normName}:::${normService}:::${normStorage}`;

      if (!folderGroups.has(key)) {
        folderGroups.set(key, []);
      }
      folderGroups.get(key)!.push(f);
    }

    for (const [key, group] of folderGroups.entries()) {
      if (group.length > 1) {
        // Keep the best canonical folder (prefer recognized ID or earliest created)
        const canonical = group.find(f => f.id.startsWith("cloud-folder-") || f.id.startsWith("instance-folder-")) || group[0];
        const duplicates = group.filter(f => f.id !== canonical.id);

        for (const dup of duplicates) {
          // Re-anchor any child files to the canonical folder
          db.run("UPDATE files SET parent_id = ? WHERE parent_id = ?", [canonical.id, dup.id]);
          // Re-anchor any child folders to the canonical folder
          db.run("UPDATE folders SET parent_id = ? WHERE parent_id = ?", [canonical.id, dup.id]);
          // Delete duplicate folder row
          db.run("DELETE FROM folders WHERE id = ?", [dup.id]);
          duplicatesRemoved++;
        }
      }
    }

    // 6. Prune nested duplicate root providers (e.g., a folder named "Telegram Cloud" inside another folder)
    for (const f of freshFolders) {
      const isRootName = rootProviderNames.includes(f.name.trim().toLowerCase());
      const isNested = f.parentId !== null && !f.id.startsWith("instance-folder-");
      if (isRootName && isNested && !f.id.startsWith("cloud-folder-")) {
        // Re-anchor child files/folders and remove corrupt folder
        db.run("UPDATE files SET parent_id = ? WHERE parent_id = ?", [f.parentId, f.id]);
        db.run("UPDATE folders SET parent_id = ? WHERE parent_id = ?", [f.parentId, f.id]);
        db.run("DELETE FROM folders WHERE id = ?", [f.id]);
        duplicatesRemoved++;
      }
    }

    console.log(`[SQLite Folder Hierarchy Cleanup] Repaired: ${repaired}, Duplicates Removed: ${duplicatesRemoved}`);
  } catch (err) {
    console.error("[SQLite Folder Hierarchy Cleanup Error]:", err);
  }

  return { repaired, duplicatesRemoved };
}

export function saveDbToDisk() {
  if (!dbInstance) return;
  try {
    const { dbFilePath } = getDbPaths();
    const data = dbInstance.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbFilePath, buffer);
  } catch (err) {
    console.error("[SQLite Save Error]:", err);
  }
}

// ----------------------------------------------------
// Automatic Migration from metadata.json & Disk Cleanup
// ----------------------------------------------------
function migrateAndCleanupMetadataJson(db: Database) {
  const possiblePaths = [
    path.resolve(process.cwd(), "..", "private", "metadata.json"),
    path.resolve(process.cwd(), "private", "metadata.json"),
    path.resolve(process.cwd(), "uploads", "metadata.json")
  ];

  for (const metadataFilePath of possiblePaths) {
    if (fs.existsSync(metadataFilePath)) {
      try {
        console.log(`[SQLite Migration] Found legacy metadata file: ${metadataFilePath}. Migrating data to SQLite...`);
        const raw = fs.readFileSync(metadataFilePath, "utf-8");
        const parsed = JSON.parse(raw);

        // 1. Migrate Folders
        if (parsed.folders && Array.isArray(parsed.folders) && parsed.folders.length > 0) {
          for (const folder of parsed.folders) {
            insertOrUpdateFolderInDb(folder, db);
          }
          console.log(`[SQLite Migration] Migrated ${parsed.folders.length} folders into SQLite.`);
        }

        // 2. Migrate Files
        if (parsed.files && Array.isArray(parsed.files) && parsed.files.length > 0) {
          for (const file of parsed.files) {
            insertOrUpdateFileInDb(file, db);
          }
          console.log(`[SQLite Migration] Migrated ${parsed.files.length} files into SQLite.`);
        }

        // 3. Migrate Settings
        if (parsed.settings && typeof parsed.settings === "object") {
          const currentSettings = getSettingsFromDb(db);
          const mergedSettings = { ...currentSettings, ...parsed.settings };
          setSystemConfig("settings", JSON.stringify(mergedSettings), db);
          console.log(`[SQLite Migration] Migrated settings into SQLite.`);
        }

        // 4. Migrate Stats
        if (parsed.stats && typeof parsed.stats === "object") {
          const currentStats = getStatsFromDb(db);
          const mergedStats = { ...currentStats, ...parsed.stats };
          setSystemConfig("stats", JSON.stringify(mergedStats), db);
          console.log(`[SQLite Migration] Migrated stats into SQLite.`);
        }

        // Delete the legacy metadata.json from disk
        fs.unlinkSync(metadataFilePath);
        console.log(`[SQLite Migration] Successfully removed ${metadataFilePath} from disk. SQLite is now 100% authoritative.`);
      } catch (migErr) {
        console.error(`[SQLite Migration Error for ${metadataFilePath}]:`, migErr);
      }
    }
  }
}

// ----------------------------------------------------
// System Config (Settings & Stats) Helpers
// ----------------------------------------------------
export function getSystemConfig(key: string, db?: Database): string | null {
  const activeDb = db || dbInstance;
  if (!activeDb) return null;
  const stmt = activeDb.prepare("SELECT value FROM system_config WHERE key = ?");
  stmt.bind([key]);
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    return row[0] as string;
  }
  stmt.free();
  return null;
}

export function setSystemConfig(key: string, value: string, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run(
    "INSERT INTO system_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    [key, value, new Date().toISOString()]
  );
}

export function getSettingsFromDb(db?: Database): AppSettings {
  const raw = getSystemConfig("settings", db);
  if (!raw) {
    return { ...defaultSettings };
  }
  try {
    const parsed = JSON.parse(raw);
    const settings: AppSettings = {
      ...defaultSettings,
      ...parsed,
      cloud: parsed.cloud || {},
      cloudQuotas: parsed.cloudQuotas || {}
    };
    // Migrate legacy default paths to dynamic os.homedir() defaults
    if (!settings.ytdlpPath || settings.ytdlpPath === "/tmp/yt-dlp" || settings.ytdlpPath === "/usr/home/User/bin/yt-dlp") {
      settings.ytdlpPath = getDefaultYtdlpPath();
    }
    if (!settings.ffmpegPath) {
      settings.ffmpegPath = getDefaultFfmpegPath();
    }
    if (!settings.tempDirPath) {
      settings.tempDirPath = getDefaultTempDir();
    }
    return settings;
  } catch (e) {
    return { ...defaultSettings };
  }
}

export function updateSettingsInDb(updates: Partial<AppSettings>, db?: Database): AppSettings {
  const current = getSettingsFromDb(db);
  const updated: AppSettings = {
    ...current,
    ...updates,
    cloud: { ...(current.cloud || {}), ...(updates.cloud || {}) },
    cloudQuotas: { ...(current.cloudQuotas || {}), ...(updates.cloudQuotas || {}) }
  };
  setSystemConfig("settings", JSON.stringify(updated), db);
  saveDbToDisk();
  return updated;
}

export function getStatsFromDb(db?: Database): AppStats {
  const raw = getSystemConfig("stats", db);
  if (!raw) {
    return { ...defaultStats };
  }
  try {
    return { ...defaultStats, ...JSON.parse(raw) };
  } catch (e) {
    return { ...defaultStats };
  }
}

export function updateStatsInDb(deltaUploaded: number, deltaDownloaded: number, db?: Database): AppStats {
  const current = getStatsFromDb(db);
  const updated: AppStats = {
    totalUploadedBytes: Math.max(0, current.totalUploadedBytes + deltaUploaded),
    totalDownloadedBytes: Math.max(0, current.totalDownloadedBytes + deltaDownloaded)
  };
  setSystemConfig("stats", JSON.stringify(updated), db);
  saveDbToDisk();
  return updated;
}

// ----------------------------------------------------
// Folder SQL Operations (CRUD)
// ----------------------------------------------------
export function getAllFoldersFromDb(db?: Database): FolderItem[] {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  const res = activeDb.exec("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders ORDER BY rowid ASC");
  if (!res || res.length === 0 || !res[0].values) return [];
  return res[0].values.map((row: any[]) => ({
    id: String(row[0]),
    name: String(row[1]),
    parentId: row[2] ? String(row[2]) : null,
    createdAt: row[3] ? String(row[3]) : undefined,
    color: row[4] ? String(row[4]) : undefined,
    isCloudFolder: Boolean(row[5]),
    cloudService: row[6] ? String(row[6]) : undefined,
    storageId: row[7] ? String(row[7]) : undefined
  }));
}

export function getFolderByIdFromDb(id: string, db?: Database): FolderItem | null {
  const activeDb = db || dbInstance;
  if (!activeDb) return null;
  const stmt = activeDb.prepare("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders WHERE id = ?");
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    return {
      id: String(row[0]),
      name: String(row[1]),
      parentId: row[2] ? String(row[2]) : null,
      createdAt: row[3] ? String(row[3]) : undefined,
      color: row[4] ? String(row[4]) : undefined,
      isCloudFolder: Boolean(row[5]),
      cloudService: row[6] ? String(row[6]) : undefined,
      storageId: row[7] ? String(row[7]) : undefined
    };
  }
  stmt.free();
  return null;
}

export function getFoldersByParentIdFromDb(parentId: string | null, db?: Database): FolderItem[] {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  let stmt;
  if (!parentId || parentId === "null" || parentId === "root" || parentId === "") {
    stmt = activeDb.prepare("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders WHERE parent_id IS NULL OR parent_id = '' OR parent_id = 'null' OR parent_id = 'root' ORDER BY rowid ASC");
  } else {
    stmt = activeDb.prepare("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders WHERE parent_id = ? ORDER BY rowid ASC");
    stmt.bind([parentId]);
  }
  const list: FolderItem[] = [];
  while (stmt.step()) {
    const row = stmt.get();
    list.push({
      id: String(row[0]),
      name: String(row[1]),
      parentId: row[2] ? String(row[2]) : null,
      createdAt: row[3] ? String(row[3]) : undefined,
      color: row[4] ? String(row[4]) : undefined,
      isCloudFolder: Boolean(row[5]),
      cloudService: row[6] ? String(row[6]) : undefined,
      storageId: row[7] ? String(row[7]) : undefined
    });
  }
  stmt.free();
  return list;
}

export function insertOrUpdateFolderInDb(folder: FolderItem, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;

  // 1. Root protection: Root provider folders (cloud-folder-*) MUST NEVER have a parent
  let finalParentId = folder.parentId || null;
  if (folder.id.startsWith("cloud-folder-") || (folder.isCloudFolder && !folder.storageId && !folder.parentId)) {
    finalParentId = null;
  }
  if (finalParentId === "null" || finalParentId === "root" || finalParentId === "") {
    finalParentId = null;
  }

  // 2. Cycle prevention: A folder cannot be its own parent
  if (finalParentId === folder.id) {
    finalParentId = null;
  }

  // 3. Check for existing duplicate with same (parent_id, name, cloud_service, storage_id)
  let targetId = folder.id;
  try {
    let checkStmt;
    if (finalParentId === null) {
      checkStmt = activeDb.prepare(`
        SELECT id FROM folders 
        WHERE (parent_id IS NULL OR parent_id = '' OR parent_id = 'null' OR parent_id = 'root')
          AND LOWER(TRIM(name)) = LOWER(TRIM(?))
          AND (cloud_service = ? OR (cloud_service IS NULL AND ? IS NULL))
          AND (storage_id = ? OR (storage_id IS NULL AND ? IS NULL))
        LIMIT 1
      `);
      checkStmt.bind([
        folder.name,
        folder.cloudService || null, folder.cloudService || null,
        folder.storageId || null, folder.storageId || null
      ]);
    } else {
      checkStmt = activeDb.prepare(`
        SELECT id FROM folders 
        WHERE parent_id = ?
          AND LOWER(TRIM(name)) = LOWER(TRIM(?))
          AND (cloud_service = ? OR (cloud_service IS NULL AND ? IS NULL))
          AND (storage_id = ? OR (storage_id IS NULL AND ? IS NULL))
        LIMIT 1
      `);
      checkStmt.bind([
        finalParentId,
        folder.name,
        folder.cloudService || null, folder.cloudService || null,
        folder.storageId || null, folder.storageId || null
      ]);
    }

    if (checkStmt.step()) {
      const existingId = String(checkStmt.get()[0]);
      if (existingId !== folder.id) {
        // If the existing folder has a well-defined id or this is an auto-generated id, update the existing one
        targetId = existingId;
      }
    }
    checkStmt.free();
  } catch (err) {
    // Non-critical check failure, continue with normal upsert
  }

  activeDb.run(
    `INSERT INTO folders (id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       parent_id = excluded.parent_id,
       color = excluded.color,
       is_cloud_folder = excluded.is_cloud_folder,
       cloud_service = excluded.cloud_service,
       storage_id = excluded.storage_id`,
    [
      targetId,
      folder.name,
      finalParentId,
      folder.createdAt || new Date().toISOString(),
      folder.color || null,
      folder.isCloudFolder ? 1 : 0,
      folder.cloudService || null,
      folder.storageId || null
    ]
  );
}

export function updateFolderInDb(id: string, updates: Partial<FolderItem>, db?: Database): void {
  const current = getFolderByIdFromDb(id, db);
  if (!current) return;
  const merged: FolderItem = { ...current, ...updates };
  insertOrUpdateFolderInDb(merged, db);
  saveDbToDisk();
}

export function deleteFolderFromDb(id: string, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM folders WHERE id = ?", [id]);
  saveDbToDisk();
}

export function deleteMultipleFoldersFromDb(ids: string[], db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb || ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(",");
  activeDb.run(`DELETE FROM folders WHERE id IN (${placeholders})`, ids);
  saveDbToDisk();
}

export function reorderFoldersInDb(folders: FolderItem[], db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM folders");
  for (const f of folders) {
    insertOrUpdateFolderInDb(f, activeDb);
  }
  saveDbToDisk();
}

// ----------------------------------------------------
// File SQL Operations (CRUD)
// ----------------------------------------------------
export function getAllFilesFromDb(db?: Database): FileItem[] {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  const res = activeDb.exec(`
    SELECT id, name, size, type, parent_id, created_at, download_url, direct_url,
           direct_download_url, file_path, source_url, is_favorite, storage_target,
           storage_provider, storage_id, is_private, is_remote_upload, cloud_ref,
           cloud_file_id, cloud_key, cloud_identifier, identifier_or_folder,
           telegram_message_id, telegram_chat_id
    FROM files ORDER BY rowid ASC
  `);
  if (!res || res.length === 0 || !res[0].values) return [];
  return res[0].values.map((row: any[]) => mapRowToFileItem(row));
}

export function getFileByIdFromDb(id: string, db?: Database): FileItem | null {
  const activeDb = db || dbInstance;
  if (!activeDb) return null;
  const stmt = activeDb.prepare(`
    SELECT id, name, size, type, parent_id, created_at, download_url, direct_url,
           direct_download_url, file_path, source_url, is_favorite, storage_target,
           storage_provider, storage_id, is_private, is_remote_upload, cloud_ref,
           cloud_file_id, cloud_key, cloud_identifier, identifier_or_folder,
           telegram_message_id, telegram_chat_id
    FROM files WHERE id = ?
  `);
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    return mapRowToFileItem(row);
  }
  stmt.free();
  return null;
}

function mapRowToFileItem(row: any[]): FileItem {
  return {
    id: String(row[0]),
    name: String(row[1]),
    size: Number(row[2] || 0),
    type: String(row[3] || "raw"),
    parentId: row[4] ? String(row[4]) : null,
    createdAt: String(row[5] || new Date().toISOString()),
    downloadUrl: String(row[6] || `/api/files/download/${row[0]}`),
    direct_url: row[7] ? String(row[7]) : undefined,
    directDownloadUrl: row[8] ? String(row[8]) : undefined,
    filePath: String(row[9] || ""),
    sourceUrl: row[10] ? String(row[10]) : undefined,
    isFavorite: Boolean(row[11]),
    storageTarget: row[12] ? String(row[12]) : undefined,
    storage_provider: row[13] ? String(row[13]) : undefined,
    storageId: row[14] ? String(row[14]) : undefined,
    is_private: Boolean(row[15]),
    isRemoteUpload: Boolean(row[16]),
    is_remote_upload: Boolean(row[16]),
    cloudRef: row[17] ? String(row[17]) : undefined,
    cloudFileId: row[18] ? String(row[18]) : undefined,
    cloudKey: row[19] ? String(row[19]) : undefined,
    cloudIdentifier: row[20] ? String(row[20]) : undefined,
    identifier_or_folder: row[21] ? String(row[21]) : undefined,
    telegramMessageId: row[22] ? Number(row[22]) : undefined,
    telegramChatId: row[23] ? String(row[23]) : undefined
  };
}

export function insertOrUpdateFileInDb(file: FileItem, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run(
    `INSERT INTO files (
      id, name, size, type, parent_id, created_at, download_url, direct_url,
      direct_download_url, file_path, source_url, is_favorite, storage_target,
      storage_provider, storage_id, is_private, is_remote_upload, cloud_ref,
      cloud_file_id, cloud_key, cloud_identifier, identifier_or_folder,
      telegram_message_id, telegram_chat_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      size = excluded.size,
      type = excluded.type,
      parent_id = excluded.parent_id,
      download_url = excluded.download_url,
      direct_url = excluded.direct_url,
      direct_download_url = excluded.direct_download_url,
      file_path = excluded.file_path,
      source_url = excluded.source_url,
      is_favorite = excluded.is_favorite,
      storage_target = excluded.storage_target,
      storage_provider = excluded.storage_provider,
      storage_id = excluded.storage_id,
      is_private = excluded.is_private,
      is_remote_upload = excluded.is_remote_upload,
      cloud_ref = excluded.cloud_ref,
      cloud_file_id = excluded.cloud_file_id,
      cloud_key = excluded.cloud_key,
      cloud_identifier = excluded.cloud_identifier,
      identifier_or_folder = excluded.identifier_or_folder,
      telegram_message_id = excluded.telegram_message_id,
      telegram_chat_id = excluded.telegram_chat_id`,
    [
      file.id,
      file.name,
      file.size || 0,
      file.type || "raw",
      file.parentId || null,
      file.createdAt || new Date().toISOString(),
      file.downloadUrl || `/api/files/download/${file.id}`,
      file.direct_url || null,
      file.directDownloadUrl || null,
      file.filePath || "",
      file.sourceUrl || null,
      file.isFavorite ? 1 : 0,
      file.storageTarget || null,
      file.storage_provider || file.storageTarget || null,
      file.storageId || null,
      file.is_private ? 1 : 0,
      file.isRemoteUpload || file.is_remote_upload ? 1 : 0,
      file.cloudRef || null,
      file.cloudFileId || null,
      file.cloudKey || null,
      file.cloudIdentifier || null,
      file.identifier_or_folder || null,
      file.telegramMessageId || null,
      file.telegramChatId || null
    ]
  );
}

export function insertMultipleFilesInDb(files: FileItem[], db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  for (const f of files) {
    insertOrUpdateFileInDb(f, activeDb);
  }
  saveDbToDisk();
}

export function updateFileInDb(id: string, updates: Partial<FileItem>, db?: Database): void {
  const current = getFileByIdFromDb(id, db);
  if (!current) return;
  const merged: FileItem = { ...current, ...updates };
  insertOrUpdateFileInDb(merged, db);
  saveDbToDisk();
}

export function deleteFileFromDb(id: string, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM files WHERE id = ?", [id]);
  saveDbToDisk();
}

export function deleteMultipleFilesFromDb(ids: string[], db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb || ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(",");
  activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, ids);
  saveDbToDisk();
}

export function deleteFilesByParentIdsFromDb(parentIds: string[], db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb || parentIds.length === 0) return;
  const placeholders = parentIds.map(() => "?").join(",");
  activeDb.run(`DELETE FROM files WHERE parent_id IN (${placeholders})`, parentIds);
  saveDbToDisk();
}

export function replaceStorageFilesInDb(
  storageTarget: string,
  newFiles: FileItem[],
  storageId?: string,
  db?: Database
): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  if (storageId) {
    activeDb.run("DELETE FROM files WHERE storage_target = ? AND storage_id = ?", [storageTarget, storageId]);
  } else {
    activeDb.run("DELETE FROM files WHERE storage_target = ?", [storageTarget]);
  }
  for (const f of newFiles) {
    insertOrUpdateFileInDb(f, activeDb);
  }
  saveDbToDisk();
}

export interface ReconcileResult {
  added: number;
  updated: number;
  deleted: number;
  total: number;
  orphanedIds?: string[];
}

export function getFilesByStorageFromDb(storageTarget: string, storageId?: string, db?: Database): FileItem[] {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  
  let sql = `SELECT * FROM files WHERE (storage_target = ? OR storage_provider = ?`;
  const params: any[] = [storageTarget, storageTarget];

  if (storageId) {
    // Include legacy records whose storageTarget/storage_provider accidentally
    // contains the storage instance ID instead of its provider name.
    sql += ` OR storage_target = ? OR storage_provider = ?`;
    params.push(storageId, storageId);
  }
  sql += ")";

  if (storageId) {
    sql += ` AND (storage_id = ? OR storage_id IS NULL OR storage_id = '')`;
    params.push(storageId);
  }
  
  const stmt = activeDb.prepare(sql);
  stmt.bind(params);
  const rows: FileItem[] = [];
  while (stmt.step()) {
    rows.push(mapRowToFileItem(stmt.get()));
  }
  stmt.free();
  return rows;
}

export function findMatchingDbFile(remoteFile: FileItem, existingFiles: FileItem[]): FileItem | undefined {
  if (!existingFiles || existingFiles.length === 0) return undefined;

  // 1. Match by primary ID if present
  if (remoteFile.id) {
    const match = existingFiles.find(e => e.id === remoteFile.id);
    if (match) return match;
  }
  
  // 2. Match by Cloud File ID (GDrive file id, Telegram file id, GitHub asset ID, etc.)
  if (remoteFile.cloudFileId) {
    const match = existingFiles.find(e => e.cloudFileId && String(e.cloudFileId) === String(remoteFile.cloudFileId));
    if (match) return match;
  }

  // 3. Match by Telegram message ID & chat ID
  if (typeof remoteFile.telegramMessageId === "number" && remoteFile.telegramMessageId > 0) {
    const match = existingFiles.find(e => 
      Number(e.telegramMessageId) === Number(remoteFile.telegramMessageId) &&
      (!remoteFile.telegramChatId || !e.telegramChatId || String(e.telegramChatId) === String(remoteFile.telegramChatId))
    );
    if (match) return match;
  }

  // 4. Match by cloudKey & cloudIdentifier (Backblaze key+bucket, Archive name+id, Koofr relKey, HuggingFace path+repo)
  if (remoteFile.cloudKey) {
    const match = existingFiles.find(e => {
      if (e.cloudKey && e.cloudKey === remoteFile.cloudKey) {
        if (remoteFile.cloudIdentifier && e.cloudIdentifier) {
          return e.cloudIdentifier === remoteFile.cloudIdentifier;
        }
        return true;
      }
      return false;
    });
    if (match) return match;
  }

  // 5. Match by cloudRef (direct URL or unique ref)
  if (remoteFile.cloudRef && remoteFile.cloudRef.length > 5) {
    const match = existingFiles.find(e => e.cloudRef === remoteFile.cloudRef);
    if (match) return match;
  }

  // 6. Match by filePath or sourceUrl
  if (remoteFile.filePath && remoteFile.filePath.length > 5) {
    const match = existingFiles.find(e => e.filePath === remoteFile.filePath || (e.sourceUrl && e.sourceUrl === remoteFile.filePath));
    if (match) return match;
  }

  // 7. Match by exact name + storageId
  if (remoteFile.name && remoteFile.storageId) {
    const match = existingFiles.find(e => 
      e.name === remoteFile.name && 
      e.storageId === remoteFile.storageId &&
      (remoteFile.size === 0 || e.size === remoteFile.size || e.size === 0)
    );
    if (match) return match;
  }

  // 8. Match by exact name + size in current target
  if (remoteFile.name && remoteFile.size) {
    const match = existingFiles.find(e => 
      e.name === remoteFile.name && 
      e.size === remoteFile.size
    );
    if (match) return match;
  }

  // 9. Match by exact name alone if single match
  if (remoteFile.name) {
    const nameMatches = existingFiles.filter(e => e.name === remoteFile.name);
    if (nameMatches.length === 1) return nameMatches[0];
  }

  return undefined;
}

export function reconcileStorageFilesInDb(
  storageTarget: string,
  remoteFiles: FileItem[],
  storageId?: string,
  db?: Database
): ReconcileResult {
  const activeDb = db || dbInstance;
  if (!activeDb) return { added: 0, updated: 0, deleted: 0, total: 0 };

  const existingFiles = getFilesByStorageFromDb(storageTarget, storageId, activeDb);
  const matchedExistingIds = new Set<string>();
  const allKeptIds = new Set<string>();
  let added = 0;
  let updated = 0;
  let deleted = 0;

  for (const remoteFile of remoteFiles) {
    const matched = findMatchingDbFile(remoteFile, existingFiles);
    if (matched) {
      matchedExistingIds.add(matched.id);
      allKeptIds.add(matched.id);
      
      // Merge remote metadata while strictly preserving user state (favorites, custom folder, creation date)
      const merged: FileItem = {
        ...remoteFile,
        id: matched.id, // Preserve established ID
        createdAt: matched.createdAt || remoteFile.createdAt,
        // Preserve user customization
        isFavorite: matched.isFavorite ?? remoteFile.isFavorite ?? false,
        isRemoteUpload: matched.isRemoteUpload ?? remoteFile.isRemoteUpload ?? false,
        is_remote_upload: matched.is_remote_upload ?? remoteFile.is_remote_upload ?? false,
        // For cloud synced files, the remote folder hierarchy is authoritative
        parentId: remoteFile.parentId !== undefined
          ? remoteFile.parentId
          : (matched.parentId && matched.parentId !== "null" && matched.parentId !== "root" && !matched.parentId.startsWith("cloud-folder-")
              ? matched.parentId
              : null),
        storageId: storageId || remoteFile.storageId || matched.storageId,
        storage_provider: remoteFile.storage_provider || matched.storage_provider || storageTarget,
        storageTarget: remoteFile.storageTarget || matched.storageTarget || storageTarget
      };
      insertOrUpdateFileInDb(merged, activeDb);
      updated++;
    } else {
      // New file discovered in remote storage
      const newFile: FileItem = {
        ...remoteFile,
        storageId: storageId || remoteFile.storageId,
        storage_provider: remoteFile.storage_provider || storageTarget,
        storageTarget: remoteFile.storageTarget || storageTarget
      };
      allKeptIds.add(newFile.id);
      insertOrUpdateFileInDb(newFile, activeDb);
      added++;
    }
  }

  // Delete orphaned records that exist in DB but no longer in remote storage (Two-Way Pruning)
  const orphanedFiles = existingFiles.filter(e => {
    if (matchedExistingIds.has(e.id)) return false;
    // If a record explicitly belongs to another storageId, don't prune it during this instance's sync
    if (storageId && e.storageId && e.storageId !== storageId) return false;
    return true;
  });

  if (orphanedFiles.length > 0) {
    const orphanIds = orphanedFiles.map(o => o.id);
    const placeholders = orphanIds.map(() => "?").join(",");
    activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, orphanIds);
    deleted = orphanedFiles.length;
    console.log(`[Reconciliation Sync] Pruned ${deleted} orphaned records for target "${storageTarget}"${storageId ? ` (ID: ${storageId})` : ""}.`);
  }

  // Clean non-synced files inside instance folder without pruning newly discovered remote files
  if (storageId && storageTarget !== "telegram" && remoteFiles.length > 0) {
    const instanceFolderId = `instance-folder-${storageId}`;
    const keptIdsArray = Array.from(allKeptIds);
    if (keptIdsArray.length > 0) {
      const placeholders = keptIdsArray.map(() => "?").join(",");
      activeDb.run(`DELETE FROM files WHERE parent_id = ? AND id NOT IN (${placeholders})`, [instanceFolderId, ...keptIdsArray]);
    }
  }

  saveDbToDisk();
  return { added, updated, deleted, total: remoteFiles.length, orphanedIds: orphanedFiles.map(o => o.id) };
}

export function reconcileLocalFilesInDb(uploadsDir: string, db?: Database): ReconcileResult {
  const activeDb = db || dbInstance;
  if (!activeDb) return { added: 0, updated: 0, deleted: 0, total: 0 };

  if (!fs.existsSync(uploadsDir)) {
    try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (e) {}
  }

  // 1. Get all local files from DB
  const stmt = activeDb.prepare(`
    SELECT * FROM files 
    WHERE (storage_target = 'local' OR storage_target IS NULL OR storage_provider = 'local' OR storage_provider IS NULL)
      AND (file_path NOT LIKE 'cloud://%' AND file_path NOT LIKE 'telegram://%' AND file_path NOT LIKE 'https://%' AND file_path NOT LIKE 'b2_%')
  `);
  const existingLocalFiles: FileItem[] = [];
  while (stmt.step()) {
    existingLocalFiles.push(mapRowToFileItem(stmt.get()));
  }
  stmt.free();

  // 2. Scan physical uploads directory
  const physicalFiles: { name: string; fullPath: string; size: number; mtime: Date }[] = [];
  
  const scanDirectory = (dir: string) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "storage" && !entry.name.startsWith(".")) {
            scanDirectory(full);
          }
        } else if (entry.isFile()) {
          if (entry.name === ".gitkeep" || entry.name.endsWith(".tmp") || entry.name.startsWith(".download-")) continue;
          try {
            const stat = fs.statSync(full);
            physicalFiles.push({
              name: entry.name,
              fullPath: full,
              size: stat.size,
              mtime: stat.mtime
            });
          } catch (e) {}
        }
      }
    } catch (e) {}
  };

  scanDirectory(uploadsDir);

  const matchedExistingIds = new Set<string>();
  let added = 0;
  let updated = 0;
  let deleted = 0;

  for (const phys of physicalFiles) {
    // Match by filePath or name
    const matched = existingLocalFiles.find(e => {
      if (e.filePath === phys.fullPath) return true;
      if (path.basename(e.filePath) === phys.name) return true;
      if (e.name === phys.name) return true;
      return false;
    });

    const ext = path.extname(phys.name).toLowerCase().replace(".", "");
    let type = "raw";
    if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) type = "image";
    else if (["mp4", "mkv", "avi", "mov", "webm", "flv"].includes(ext)) type = "video";
    else if (["mp3", "wav", "ogg", "aac", "flac", "m4a"].includes(ext)) type = "audio";
    else if (["pdf"].includes(ext)) type = "pdf";
    else if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext)) type = "document";
    else if (["txt", "md", "csv", "json"].includes(ext)) type = "text";
    else if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) type = "archive";

    let displayName = phys.name;
    const matchPrefix = phys.name.match(/^\d{13}-(.*)$/);
    if (matchPrefix && matchPrefix[1]) {
      displayName = matchPrefix[1];
    }

    if (matched) {
      matchedExistingIds.add(matched.id);
      const merged: FileItem = {
        ...matched,
        name: matched.name || displayName,
        size: phys.size,
        filePath: phys.fullPath,
        storageTarget: "local",
        storage_provider: "local"
      };
      insertOrUpdateFileInDb(merged, activeDb);
      updated++;
    } else {
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1000);
      const newFile: FileItem = {
        id: fileId,
        name: displayName,
        size: phys.size,
        type,
        parentId: null,
        createdAt: phys.mtime.toISOString(),
        downloadUrl: `/api/files/download/${fileId}`,
        filePath: phys.fullPath,
        storageTarget: "local",
        storage_provider: "local"
      };
      insertOrUpdateFileInDb(newFile, activeDb);
      added++;
    }
  }

  // Delete orphaned local DB records whose files no longer exist physically
  const orphaned = existingLocalFiles.filter(e => {
    if (matchedExistingIds.has(e.id)) return false;
    if (e.filePath && fs.existsSync(e.filePath)) {
      return false;
    }
    return true;
  });

  if (orphaned.length > 0) {
    const orphanIds = orphaned.map(o => o.id);
    const placeholders = orphanIds.map(() => "?").join(",");
    activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, orphanIds);
    deleted = orphaned.length;
    console.log(`[Local Reconciliation] Pruned ${deleted} orphaned local database records.`);
  }

  saveDbToDisk();
  return { added, updated, deleted, total: physicalFiles.length };
}

// ----------------------------------------------------
// Complete Database Aggregation (High-Performance SQLite View)
// ----------------------------------------------------
export function getDatabaseState(db?: Database): DBMetadata {
  const activeDb = db || dbInstance;
  if (!activeDb) {
    return {
      folders: [],
      files: [],
      stats: { ...defaultStats },
      settings: { ...defaultSettings }
    };
  }
  return {
    folders: getAllFoldersFromDb(activeDb),
    files: getAllFilesFromDb(activeDb),
    stats: getStatsFromDb(activeDb),
    settings: getSettingsFromDb(activeDb)
  };
}

export function saveDatabaseState(data: DBMetadata, db?: Database): void {
  const activeDb = db || dbInstance;
  if (!activeDb) return;

  if (data.folders && Array.isArray(data.folders)) {
    for (const f of data.folders) {
      insertOrUpdateFolderInDb(f, activeDb);
    }
  }

  if (data.files && Array.isArray(data.files)) {
    for (const f of data.files) {
      insertOrUpdateFileInDb(f, activeDb);
    }
  }

  if (data.settings) {
    setSystemConfig("settings", JSON.stringify(data.settings), activeDb);
  }

  if (data.stats) {
    setSystemConfig("stats", JSON.stringify(data.stats), activeDb);
  }

  saveDbToDisk();
}

