var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server/db.ts
var db_exports = {};
__export(db_exports, {
  cleanAndNormalizeFolderHierarchy: () => cleanAndNormalizeFolderHierarchy,
  defaultSettings: () => defaultSettings,
  defaultStats: () => defaultStats,
  deleteFileFromDb: () => deleteFileFromDb,
  deleteFilesByParentIdsFromDb: () => deleteFilesByParentIdsFromDb,
  deleteFolderFromDb: () => deleteFolderFromDb,
  deleteMultipleFilesFromDb: () => deleteMultipleFilesFromDb,
  deleteMultipleFoldersFromDb: () => deleteMultipleFoldersFromDb,
  findMatchingDbFile: () => findMatchingDbFile,
  getAllFilesFromDb: () => getAllFilesFromDb,
  getAllFoldersFromDb: () => getAllFoldersFromDb,
  getDatabaseState: () => getDatabaseState,
  getDb: () => getDb,
  getDbPaths: () => getDbPaths,
  getDbSync: () => getDbSync,
  getDefaultFfmpegPath: () => getDefaultFfmpegPath,
  getDefaultTempDir: () => getDefaultTempDir,
  getDefaultYtdlpPath: () => getDefaultYtdlpPath,
  getFileByIdFromDb: () => getFileByIdFromDb,
  getFilesByStorageFromDb: () => getFilesByStorageFromDb,
  getFolderByIdFromDb: () => getFolderByIdFromDb,
  getFoldersByParentIdFromDb: () => getFoldersByParentIdFromDb,
  getProjectRootDirFromDb: () => getProjectRootDirFromDb,
  getSettingsFromDb: () => getSettingsFromDb,
  getStatsFromDb: () => getStatsFromDb,
  getSystemConfig: () => getSystemConfig,
  insertMultipleFilesInDb: () => insertMultipleFilesInDb,
  insertOrUpdateFileInDb: () => insertOrUpdateFileInDb,
  insertOrUpdateFolderInDb: () => insertOrUpdateFolderInDb,
  reconcileLocalFilesInDb: () => reconcileLocalFilesInDb,
  reconcileStorageFilesInDb: () => reconcileStorageFilesInDb,
  reorderFoldersInDb: () => reorderFoldersInDb,
  replaceStorageFilesInDb: () => replaceStorageFilesInDb,
  saveDatabaseState: () => saveDatabaseState,
  saveDbToDisk: () => saveDbToDisk,
  setSystemConfig: () => setSystemConfig,
  updateFileInDb: () => updateFileInDb,
  updateFolderInDb: () => updateFolderInDb,
  updateSettingsInDb: () => updateSettingsInDb,
  updateStatsInDb: () => updateStatsInDb
});
function getProjectRootDirFromDb() {
  if (typeof __dirname !== "undefined") {
    const dirBase = import_path.default.basename(__dirname);
    if (dirBase === "dist" || dirBase === "server") {
      return import_path.default.resolve(__dirname, "..");
    }
    return __dirname;
  }
  return process.cwd();
}
function getDbPaths() {
  const projectRoot = getProjectRootDirFromDb();
  const primaryDir = import_path.default.resolve(projectRoot, "..", "private");
  const fallbackDir = import_path.default.resolve(projectRoot, "private");
  let targetDir = primaryDir;
  try {
    if (!import_fs.default.existsSync(primaryDir)) {
      import_fs.default.mkdirSync(primaryDir, { recursive: true });
    }
  } catch (err) {
    targetDir = fallbackDir;
    if (!import_fs.default.existsSync(fallbackDir)) {
      import_fs.default.mkdirSync(fallbackDir, { recursive: true });
    }
  }
  const dbFilePath = import_path.default.join(targetDir, "database.sqlite");
  return { targetDir, dbFilePath };
}
function getDefaultTempDir() {
  return import_path.default.join(import_os.default.homedir(), "app_tmp");
}
function getDefaultYtdlpPath() {
  return import_path.default.join(import_os.default.homedir(), "bin", "yt-dlp");
}
function getDefaultFfmpegPath() {
  return "/usr/local/bin/ffmpeg";
}
async function getDb(uploadsDirOverride) {
  if (dbInstance) {
    return dbInstance;
  }
  if (!SQL) {
    SQL = await (0, import_sql.default)();
  }
  const { dbFilePath } = getDbPaths();
  if (import_fs.default.existsSync(dbFilePath)) {
    try {
      const fileBuffer = import_fs.default.readFileSync(dbFilePath);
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
  initSchema(dbInstance);
  migrateAndCleanupMetadataJson(dbInstance);
  cleanAndNormalizeFolderHierarchy(dbInstance);
  const uploadsDir = uploadsDirOverride || import_path.default.resolve(getProjectRootDirFromDb(), "uploads");
  reconcileLocalFilesInDb(uploadsDir, dbInstance);
  saveDbToDisk();
  return dbInstance;
}
function getDbSync() {
  if (!dbInstance) {
    throw new Error("[SQLite] Database is not initialized. Ensure getDb() was awaited on startup.");
  }
  return dbInstance;
}
function initSchema(db) {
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
function cleanAndNormalizeFolderHierarchy(db) {
  let repaired = 0;
  let duplicatesRemoved = 0;
  try {
    db.run(`DELETE FROM folders WHERE id LIKE 'cloud-folder-%'`);
    db.run(`DELETE FROM files WHERE parent_id LIKE 'cloud-folder-%'`);
    db.run(`UPDATE folders SET parent_id = NULL WHERE parent_id IN ('null', 'root', '', 'undefined')`);
    db.run(`UPDATE files SET parent_id = NULL WHERE parent_id IN ('null', 'root', '', 'undefined')`);
    try {
      const cfgStmt = db.prepare("SELECT value FROM system_config WHERE key = 'enabled_providers'");
      if (cfgStmt.step()) {
        const val = cfgStmt.get()[0];
        cfgStmt.free();
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed) && parsed.length === 3 && parsed.includes("gdrive") && parsed.includes("telegram") && parsed.includes("github")) {
          const updated = ["gdrive", "telegram", "huggingface"];
          db.run(
            "UPDATE system_config SET value = ?, updated_at = ? WHERE key = 'enabled_providers'",
            [JSON.stringify(updated), (/* @__PURE__ */ new Date()).toISOString()]
          );
        }
      } else {
        cfgStmt.free();
      }
    } catch (e) {
      console.error("[Migration enabled_providers error]", e);
    }
    db.run(`UPDATE storages SET is_active = 1 WHERE is_active IS NULL AND credentials IS NOT NULL AND credentials != '{}'`);
    db.run(`UPDATE files SET parent_id = NULL WHERE (storage_target = 'local' OR storage_target IS NULL) AND (parent_id LIKE 'cloud-folder-%' OR parent_id LIKE 'instance-folder-%' OR parent_id LIKE 'gdrive-folder-%')`);
    db.run(`UPDATE folders SET parent_id = NULL WHERE parent_id = id`);
    const rootProviderNames = [
      "google drive",
      "telegram cloud",
      "github releases",
      "hugging face",
      "koofr (webdav)",
      "backblaze b2",
      "archive.org",
      "mtproto"
    ];
    const allFolders = getAllFoldersFromDb(db);
    for (const folder of allFolders) {
      const visited = /* @__PURE__ */ new Set();
      let curr = folder;
      let hasCycle = false;
      while (curr && curr.parentId) {
        if (visited.has(curr.id)) {
          hasCycle = true;
          break;
        }
        visited.add(curr.id);
        const nextParentId = curr.parentId;
        curr = allFolders.find((f) => f.id === nextParentId);
      }
      if (hasCycle) {
        db.run("UPDATE folders SET parent_id = NULL WHERE id = ?", [folder.id]);
        repaired++;
      }
    }
    const freshFolders = getAllFoldersFromDb(db);
    const folderGroups = /* @__PURE__ */ new Map();
    for (const f of freshFolders) {
      const normParent = f.parentId || "__ROOT__";
      const normName = f.name.trim().toLowerCase();
      const normService = f.cloudService || "__NONE__";
      const normStorage = f.storageId || "__NONE__";
      const key = `${normParent}:::${normName}:::${normService}:::${normStorage}`;
      if (!folderGroups.has(key)) {
        folderGroups.set(key, []);
      }
      folderGroups.get(key).push(f);
    }
    for (const [key, group] of folderGroups.entries()) {
      if (group.length > 1) {
        const canonical = group.find((f) => f.id.startsWith("cloud-folder-") || f.id.startsWith("instance-folder-")) || group[0];
        const duplicates = group.filter((f) => f.id !== canonical.id);
        for (const dup of duplicates) {
          db.run("UPDATE files SET parent_id = ? WHERE parent_id = ?", [canonical.id, dup.id]);
          db.run("UPDATE folders SET parent_id = ? WHERE parent_id = ?", [canonical.id, dup.id]);
          db.run("DELETE FROM folders WHERE id = ?", [dup.id]);
          duplicatesRemoved++;
        }
      }
    }
    for (const f of freshFolders) {
      const isRootName = rootProviderNames.includes(f.name.trim().toLowerCase());
      const isNested = f.parentId !== null && !f.id.startsWith("instance-folder-");
      if (isRootName && isNested && !f.id.startsWith("cloud-folder-")) {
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
function saveDbToDisk() {
  if (!dbInstance) return;
  try {
    const { dbFilePath } = getDbPaths();
    const data = dbInstance.export();
    const buffer = Buffer.from(data);
    import_fs.default.writeFileSync(dbFilePath, buffer);
  } catch (err) {
    console.error("[SQLite Save Error]:", err);
  }
}
function migrateAndCleanupMetadataJson(db) {
  const possiblePaths = [
    import_path.default.resolve(process.cwd(), "..", "private", "metadata.json"),
    import_path.default.resolve(process.cwd(), "private", "metadata.json"),
    import_path.default.resolve(process.cwd(), "uploads", "metadata.json")
  ];
  for (const metadataFilePath of possiblePaths) {
    if (import_fs.default.existsSync(metadataFilePath)) {
      try {
        console.log(`[SQLite Migration] Found legacy metadata file: ${metadataFilePath}. Migrating data to SQLite...`);
        const raw = import_fs.default.readFileSync(metadataFilePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed.folders && Array.isArray(parsed.folders) && parsed.folders.length > 0) {
          for (const folder of parsed.folders) {
            insertOrUpdateFolderInDb(folder, db);
          }
          console.log(`[SQLite Migration] Migrated ${parsed.folders.length} folders into SQLite.`);
        }
        if (parsed.files && Array.isArray(parsed.files) && parsed.files.length > 0) {
          for (const file of parsed.files) {
            insertOrUpdateFileInDb(file, db);
          }
          console.log(`[SQLite Migration] Migrated ${parsed.files.length} files into SQLite.`);
        }
        if (parsed.settings && typeof parsed.settings === "object") {
          const currentSettings = getSettingsFromDb(db);
          const mergedSettings = { ...currentSettings, ...parsed.settings };
          setSystemConfig("settings", JSON.stringify(mergedSettings), db);
          console.log(`[SQLite Migration] Migrated settings into SQLite.`);
        }
        if (parsed.stats && typeof parsed.stats === "object") {
          const currentStats = getStatsFromDb(db);
          const mergedStats = { ...currentStats, ...parsed.stats };
          setSystemConfig("stats", JSON.stringify(mergedStats), db);
          console.log(`[SQLite Migration] Migrated stats into SQLite.`);
        }
        import_fs.default.unlinkSync(metadataFilePath);
        console.log(`[SQLite Migration] Successfully removed ${metadataFilePath} from disk. SQLite is now 100% authoritative.`);
      } catch (migErr) {
        console.error(`[SQLite Migration Error for ${metadataFilePath}]:`, migErr);
      }
    }
  }
}
function getSystemConfig(key, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return null;
  const stmt = activeDb.prepare("SELECT value FROM system_config WHERE key = ?");
  stmt.bind([key]);
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    return row[0];
  }
  stmt.free();
  return null;
}
function setSystemConfig(key, value, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run(
    "INSERT INTO system_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    [key, value, (/* @__PURE__ */ new Date()).toISOString()]
  );
}
function getSettingsFromDb(db) {
  const raw = getSystemConfig("settings", db);
  if (!raw) {
    return { ...defaultSettings };
  }
  try {
    const parsed = JSON.parse(raw);
    const settings = {
      ...defaultSettings,
      ...parsed,
      cloud: parsed.cloud || {},
      cloudQuotas: parsed.cloudQuotas || {}
    };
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
function updateSettingsInDb(updates, db) {
  const current = getSettingsFromDb(db);
  const updated = {
    ...current,
    ...updates,
    cloud: { ...current.cloud || {}, ...updates.cloud || {} },
    cloudQuotas: { ...current.cloudQuotas || {}, ...updates.cloudQuotas || {} }
  };
  setSystemConfig("settings", JSON.stringify(updated), db);
  saveDbToDisk();
  return updated;
}
function getStatsFromDb(db) {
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
function updateStatsInDb(deltaUploaded, deltaDownloaded, db) {
  const current = getStatsFromDb(db);
  const updated = {
    totalUploadedBytes: Math.max(0, current.totalUploadedBytes + deltaUploaded),
    totalDownloadedBytes: Math.max(0, current.totalDownloadedBytes + deltaDownloaded)
  };
  setSystemConfig("stats", JSON.stringify(updated), db);
  saveDbToDisk();
  return updated;
}
function getAllFoldersFromDb(db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  const res = activeDb.exec("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders ORDER BY rowid ASC");
  if (!res || res.length === 0 || !res[0].values) return [];
  return res[0].values.map((row) => ({
    id: String(row[0]),
    name: String(row[1]),
    parentId: row[2] ? String(row[2]) : null,
    createdAt: row[3] ? String(row[3]) : void 0,
    color: row[4] ? String(row[4]) : void 0,
    isCloudFolder: Boolean(row[5]),
    cloudService: row[6] ? String(row[6]) : void 0,
    storageId: row[7] ? String(row[7]) : void 0
  }));
}
function getFolderByIdFromDb(id, db) {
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
      createdAt: row[3] ? String(row[3]) : void 0,
      color: row[4] ? String(row[4]) : void 0,
      isCloudFolder: Boolean(row[5]),
      cloudService: row[6] ? String(row[6]) : void 0,
      storageId: row[7] ? String(row[7]) : void 0
    };
  }
  stmt.free();
  return null;
}
function getFoldersByParentIdFromDb(parentId, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  let stmt;
  if (!parentId || parentId === "null" || parentId === "root" || parentId === "") {
    stmt = activeDb.prepare("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders WHERE parent_id IS NULL OR parent_id = '' OR parent_id = 'null' OR parent_id = 'root' ORDER BY rowid ASC");
  } else {
    stmt = activeDb.prepare("SELECT id, name, parent_id, created_at, color, is_cloud_folder, cloud_service, storage_id FROM folders WHERE parent_id = ? ORDER BY rowid ASC");
    stmt.bind([parentId]);
  }
  const list = [];
  while (stmt.step()) {
    const row = stmt.get();
    list.push({
      id: String(row[0]),
      name: String(row[1]),
      parentId: row[2] ? String(row[2]) : null,
      createdAt: row[3] ? String(row[3]) : void 0,
      color: row[4] ? String(row[4]) : void 0,
      isCloudFolder: Boolean(row[5]),
      cloudService: row[6] ? String(row[6]) : void 0,
      storageId: row[7] ? String(row[7]) : void 0
    });
  }
  stmt.free();
  return list;
}
function insertOrUpdateFolderInDb(folder, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  let finalParentId = folder.parentId || null;
  if (folder.id.startsWith("cloud-folder-") || folder.isCloudFolder && !folder.storageId && !folder.parentId) {
    finalParentId = null;
  }
  if (finalParentId === "null" || finalParentId === "root" || finalParentId === "") {
    finalParentId = null;
  }
  if (finalParentId === folder.id) {
    finalParentId = null;
  }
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
        folder.cloudService || null,
        folder.cloudService || null,
        folder.storageId || null,
        folder.storageId || null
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
        folder.cloudService || null,
        folder.cloudService || null,
        folder.storageId || null,
        folder.storageId || null
      ]);
    }
    if (checkStmt.step()) {
      const existingId = String(checkStmt.get()[0]);
      if (existingId !== folder.id) {
        targetId = existingId;
      }
    }
    checkStmt.free();
  } catch (err) {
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
      folder.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
      folder.color || null,
      folder.isCloudFolder ? 1 : 0,
      folder.cloudService || null,
      folder.storageId || null
    ]
  );
}
function updateFolderInDb(id, updates, db) {
  const current = getFolderByIdFromDb(id, db);
  if (!current) return;
  const merged = { ...current, ...updates };
  insertOrUpdateFolderInDb(merged, db);
  saveDbToDisk();
}
function deleteFolderFromDb(id, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM folders WHERE id = ?", [id]);
  saveDbToDisk();
}
function deleteMultipleFoldersFromDb(ids, db) {
  const activeDb = db || dbInstance;
  if (!activeDb || ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(",");
  activeDb.run(`DELETE FROM folders WHERE id IN (${placeholders})`, ids);
  saveDbToDisk();
}
function reorderFoldersInDb(folders, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM folders");
  for (const f of folders) {
    insertOrUpdateFolderInDb(f, activeDb);
  }
  saveDbToDisk();
}
function getAllFilesFromDb(db) {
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
  return res[0].values.map((row) => mapRowToFileItem(row));
}
function getFileByIdFromDb(id, db) {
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
function mapRowToFileItem(row) {
  return {
    id: String(row[0]),
    name: String(row[1]),
    size: Number(row[2] || 0),
    type: String(row[3] || "raw"),
    parentId: row[4] ? String(row[4]) : null,
    createdAt: String(row[5] || (/* @__PURE__ */ new Date()).toISOString()),
    downloadUrl: String(row[6] || `/api/files/download/${row[0]}`),
    direct_url: row[7] ? String(row[7]) : void 0,
    directDownloadUrl: row[8] ? String(row[8]) : void 0,
    filePath: String(row[9] || ""),
    sourceUrl: row[10] ? String(row[10]) : void 0,
    isFavorite: Boolean(row[11]),
    storageTarget: row[12] ? String(row[12]) : void 0,
    storage_provider: row[13] ? String(row[13]) : void 0,
    storageId: row[14] ? String(row[14]) : void 0,
    is_private: Boolean(row[15]),
    isRemoteUpload: Boolean(row[16]),
    is_remote_upload: Boolean(row[16]),
    cloudRef: row[17] ? String(row[17]) : void 0,
    cloudFileId: row[18] ? String(row[18]) : void 0,
    cloudKey: row[19] ? String(row[19]) : void 0,
    cloudIdentifier: row[20] ? String(row[20]) : void 0,
    identifier_or_folder: row[21] ? String(row[21]) : void 0,
    telegramMessageId: row[22] ? Number(row[22]) : void 0,
    telegramChatId: row[23] ? String(row[23]) : void 0
  };
}
function insertOrUpdateFileInDb(file, db) {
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
      file.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
function insertMultipleFilesInDb(files, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  for (const f of files) {
    insertOrUpdateFileInDb(f, activeDb);
  }
  saveDbToDisk();
}
function updateFileInDb(id, updates, db) {
  const current = getFileByIdFromDb(id, db);
  if (!current) return;
  const merged = { ...current, ...updates };
  insertOrUpdateFileInDb(merged, db);
  saveDbToDisk();
}
function deleteFileFromDb(id, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return;
  activeDb.run("DELETE FROM files WHERE id = ?", [id]);
  saveDbToDisk();
}
function deleteMultipleFilesFromDb(ids, db) {
  const activeDb = db || dbInstance;
  if (!activeDb || ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(",");
  activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, ids);
  saveDbToDisk();
}
function deleteFilesByParentIdsFromDb(parentIds, db) {
  const activeDb = db || dbInstance;
  if (!activeDb || parentIds.length === 0) return;
  const placeholders = parentIds.map(() => "?").join(",");
  activeDb.run(`DELETE FROM files WHERE parent_id IN (${placeholders})`, parentIds);
  saveDbToDisk();
}
function replaceStorageFilesInDb(storageTarget, newFiles, storageId, db) {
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
function getFilesByStorageFromDb(storageTarget, storageId, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return [];
  let sql = `SELECT * FROM files WHERE (storage_target = ? OR storage_provider = ?`;
  const params = [storageTarget, storageTarget];
  if (storageId) {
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
  const rows = [];
  while (stmt.step()) {
    rows.push(mapRowToFileItem(stmt.get()));
  }
  stmt.free();
  return rows;
}
function findMatchingDbFile(remoteFile, existingFiles) {
  if (!existingFiles || existingFiles.length === 0) return void 0;
  if (remoteFile.id) {
    const match = existingFiles.find((e) => e.id === remoteFile.id);
    if (match) return match;
  }
  if (remoteFile.cloudFileId) {
    const match = existingFiles.find((e) => e.cloudFileId && String(e.cloudFileId) === String(remoteFile.cloudFileId));
    if (match) return match;
  }
  if (typeof remoteFile.telegramMessageId === "number" && remoteFile.telegramMessageId > 0) {
    const match = existingFiles.find(
      (e) => Number(e.telegramMessageId) === Number(remoteFile.telegramMessageId) && (!remoteFile.telegramChatId || !e.telegramChatId || String(e.telegramChatId) === String(remoteFile.telegramChatId))
    );
    if (match) return match;
  }
  if (remoteFile.cloudKey) {
    const match = existingFiles.find((e) => {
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
  if (remoteFile.cloudRef && remoteFile.cloudRef.length > 5) {
    const match = existingFiles.find((e) => e.cloudRef === remoteFile.cloudRef);
    if (match) return match;
  }
  if (remoteFile.filePath && remoteFile.filePath.length > 5) {
    const match = existingFiles.find((e) => e.filePath === remoteFile.filePath || e.sourceUrl && e.sourceUrl === remoteFile.filePath);
    if (match) return match;
  }
  if (remoteFile.name && remoteFile.storageId) {
    const match = existingFiles.find(
      (e) => e.name === remoteFile.name && e.storageId === remoteFile.storageId && (remoteFile.size === 0 || e.size === remoteFile.size || e.size === 0)
    );
    if (match) return match;
  }
  if (remoteFile.name && remoteFile.size) {
    const match = existingFiles.find(
      (e) => e.name === remoteFile.name && e.size === remoteFile.size
    );
    if (match) return match;
  }
  if (remoteFile.name) {
    const nameMatches = existingFiles.filter((e) => e.name === remoteFile.name);
    if (nameMatches.length === 1) return nameMatches[0];
  }
  return void 0;
}
function reconcileStorageFilesInDb(storageTarget, remoteFiles, storageId, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return { added: 0, updated: 0, deleted: 0, total: 0 };
  const existingFiles = getFilesByStorageFromDb(storageTarget, storageId, activeDb);
  const matchedExistingIds = /* @__PURE__ */ new Set();
  const allKeptIds = /* @__PURE__ */ new Set();
  let added = 0;
  let updated = 0;
  let deleted = 0;
  for (const remoteFile of remoteFiles) {
    const matched = findMatchingDbFile(remoteFile, existingFiles);
    if (matched) {
      matchedExistingIds.add(matched.id);
      allKeptIds.add(matched.id);
      const merged = {
        ...remoteFile,
        id: matched.id,
        // Preserve established ID
        createdAt: matched.createdAt || remoteFile.createdAt,
        // Preserve user customization
        isFavorite: matched.isFavorite ?? remoteFile.isFavorite ?? false,
        isRemoteUpload: matched.isRemoteUpload ?? remoteFile.isRemoteUpload ?? false,
        is_remote_upload: matched.is_remote_upload ?? remoteFile.is_remote_upload ?? false,
        // For cloud synced files, the remote folder hierarchy is authoritative
        parentId: remoteFile.parentId !== void 0 ? remoteFile.parentId : matched.parentId && matched.parentId !== "null" && matched.parentId !== "root" && !matched.parentId.startsWith("cloud-folder-") ? matched.parentId : null,
        storageId: storageId || remoteFile.storageId || matched.storageId,
        storage_provider: remoteFile.storage_provider || matched.storage_provider || storageTarget,
        storageTarget: remoteFile.storageTarget || matched.storageTarget || storageTarget
      };
      insertOrUpdateFileInDb(merged, activeDb);
      updated++;
    } else {
      const newFile = {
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
  const orphanedFiles = existingFiles.filter((e) => {
    if (matchedExistingIds.has(e.id)) return false;
    if (storageId && e.storageId && e.storageId !== storageId) return false;
    return true;
  });
  if (orphanedFiles.length > 0) {
    const orphanIds = orphanedFiles.map((o) => o.id);
    const placeholders = orphanIds.map(() => "?").join(",");
    activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, orphanIds);
    deleted = orphanedFiles.length;
    console.log(`[Reconciliation Sync] Pruned ${deleted} orphaned records for target "${storageTarget}"${storageId ? ` (ID: ${storageId})` : ""}.`);
  }
  if (storageId && storageTarget !== "telegram" && remoteFiles.length > 0) {
    const instanceFolderId = `instance-folder-${storageId}`;
    const keptIdsArray = Array.from(allKeptIds);
    if (keptIdsArray.length > 0) {
      const placeholders = keptIdsArray.map(() => "?").join(",");
      activeDb.run(`DELETE FROM files WHERE parent_id = ? AND id NOT IN (${placeholders})`, [instanceFolderId, ...keptIdsArray]);
    }
  }
  saveDbToDisk();
  return { added, updated, deleted, total: remoteFiles.length, orphanedIds: orphanedFiles.map((o) => o.id) };
}
function reconcileLocalFilesInDb(uploadsDir, db) {
  const activeDb = db || dbInstance;
  if (!activeDb) return { added: 0, updated: 0, deleted: 0, total: 0 };
  if (!import_fs.default.existsSync(uploadsDir)) {
    try {
      import_fs.default.mkdirSync(uploadsDir, { recursive: true });
    } catch (e) {
    }
  }
  const stmt = activeDb.prepare(`
    SELECT * FROM files 
    WHERE (storage_target = 'local' OR storage_target IS NULL OR storage_provider = 'local' OR storage_provider IS NULL)
      AND (file_path NOT LIKE 'cloud://%' AND file_path NOT LIKE 'telegram://%' AND file_path NOT LIKE 'https://%' AND file_path NOT LIKE 'b2_%')
  `);
  const existingLocalFiles = [];
  while (stmt.step()) {
    existingLocalFiles.push(mapRowToFileItem(stmt.get()));
  }
  stmt.free();
  const physicalFiles = [];
  const scanDirectory = (dir) => {
    try {
      const entries = import_fs.default.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = import_path.default.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "storage" && !entry.name.startsWith(".")) {
            scanDirectory(full);
          }
        } else if (entry.isFile()) {
          if (entry.name === ".gitkeep" || entry.name.endsWith(".tmp") || entry.name.startsWith(".download-")) continue;
          try {
            const stat = import_fs.default.statSync(full);
            physicalFiles.push({
              name: entry.name,
              fullPath: full,
              size: stat.size,
              mtime: stat.mtime
            });
          } catch (e) {
          }
        }
      }
    } catch (e) {
    }
  };
  scanDirectory(uploadsDir);
  const matchedExistingIds = /* @__PURE__ */ new Set();
  let added = 0;
  let updated = 0;
  let deleted = 0;
  for (const phys of physicalFiles) {
    const matched = existingLocalFiles.find((e) => {
      if (e.filePath === phys.fullPath) return true;
      if (import_path.default.basename(e.filePath) === phys.name) return true;
      if (e.name === phys.name) return true;
      return false;
    });
    const ext = import_path.default.extname(phys.name).toLowerCase().replace(".", "");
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
      const merged = {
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
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e3);
      const newFile = {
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
  const orphaned = existingLocalFiles.filter((e) => {
    if (matchedExistingIds.has(e.id)) return false;
    if (e.filePath && import_fs.default.existsSync(e.filePath)) {
      return false;
    }
    return true;
  });
  if (orphaned.length > 0) {
    const orphanIds = orphaned.map((o) => o.id);
    const placeholders = orphanIds.map(() => "?").join(",");
    activeDb.run(`DELETE FROM files WHERE id IN (${placeholders})`, orphanIds);
    deleted = orphaned.length;
    console.log(`[Local Reconciliation] Pruned ${deleted} orphaned local database records.`);
  }
  saveDbToDisk();
  return { added, updated, deleted, total: physicalFiles.length };
}
function getDatabaseState(db) {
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
function saveDatabaseState(data, db) {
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
var import_sql, import_fs, import_path, import_os, SQL, dbInstance, defaultSettings, defaultStats;
var init_db = __esm({
  "server/db.ts"() {
    import_sql = __toESM(require("sql.js"), 1);
    import_fs = __toESM(require("fs"), 1);
    import_path = __toESM(require("path"), 1);
    import_os = __toESM(require("os"), 1);
    SQL = null;
    dbInstance = null;
    defaultSettings = {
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
    defaultStats = {
      totalUploadedBytes: 0,
      totalDownloadedBytes: 0
    };
  }
});

// server/storageRepository.ts
var storageRepository_exports = {};
__export(storageRepository_exports, {
  calculateStorageUsedBytes: () => calculateStorageUsedBytes,
  deleteStorage: () => deleteStorage,
  getAllStorages: () => getAllStorages,
  getEnabledProviders: () => getEnabledProviders,
  getSanitizedPath: () => getSanitizedPath,
  getStorageById: () => getStorageById,
  isStorageConnected: () => isStorageConnected,
  migrateLegacyMetadata: () => migrateLegacyMetadata,
  saveStorage: () => saveStorage,
  setEnabledProviders: () => setEnabledProviders,
  testStorageConnection: () => testStorageConnection,
  toggleStorageActive: () => toggleStorageActive,
  updateStorageLabel: () => updateStorageLabel
});
function getSanitizedPath(provider, label) {
  const safeLabel = label.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_");
  return import_path2.default.join(UPLOADS_DIR, "storage", provider, safeLabel);
}
function calculateStorageUsedBytes(db, id, provider, credentials) {
  try {
    let usedBytes = 0;
    let fileCount = 0;
    const instanceFolderId = `instance-folder-${id}`;
    if (provider === "telegram") {
      const rawChatId = credentials?.chatId !== void 0 ? String(credentials.chatId).trim() : credentials?.targetChat ? String(credentials.targetChat).trim() : null;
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
function isStorageConnected(provider, credentials) {
  if (!credentials) return false;
  switch (provider) {
    case "github":
      return Boolean(credentials.token?.trim() && credentials.repo?.trim());
    case "huggingface":
      return Boolean(credentials.token?.trim() && credentials.repo?.trim());
    case "telegram":
      return Boolean(
        credentials.mode === "bot" && credentials.botToken?.trim() && credentials.chatId?.trim() || credentials.sessionString?.trim() && (credentials.chatId?.trim() || credentials.apiId?.trim())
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
function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}
async function getAllStorages() {
  const db = await getDb();
  const res = db.exec("SELECT id, provider, label, credentials, is_private, is_active, created_at, updated_at FROM storages ORDER BY created_at ASC");
  if (!res || res.length === 0 || !res[0].values) {
    return [];
  }
  return res[0].values.map((row) => {
    let creds = {};
    try {
      creds = JSON.parse(row[3] || "{}");
    } catch (e) {
      creds = {};
    }
    const provider = row[1];
    const isActive = row[5] === null || row[5] === void 0 ? true : Boolean(row[5]);
    const isConnected = isActive ? isStorageConnected(provider, creds) : false;
    const stats = calculateStorageUsedBytes(db, String(row[0]), provider, creds);
    return {
      id: String(row[0]),
      provider,
      label: String(row[2]),
      credentials: creds,
      is_private: Boolean(row[4]),
      is_active: isActive,
      created_at: String(row[6] || (/* @__PURE__ */ new Date()).toISOString()),
      updated_at: String(row[7] || (/* @__PURE__ */ new Date()).toISOString()),
      isConnected,
      usedBytes: stats.usedBytes,
      fileCount: stats.fileCount
    };
  });
}
async function getStorageById(id) {
  const db = await getDb();
  const stmt = db.prepare("SELECT id, provider, label, credentials, is_private, is_active, created_at, updated_at FROM storages WHERE id = :id");
  stmt.bind({ ":id": id });
  if (stmt.step()) {
    const row = stmt.get();
    stmt.free();
    let creds = {};
    try {
      creds = JSON.parse(row[3] || "{}");
    } catch (e) {
      creds = {};
    }
    const provider = row[1];
    const isActive = row[5] === null || row[5] === void 0 ? true : Boolean(row[5]);
    const isConnected = isActive ? isStorageConnected(provider, creds) : false;
    const stats = calculateStorageUsedBytes(db, String(row[0]), provider, creds);
    return {
      id: String(row[0]),
      provider,
      label: String(row[2]),
      credentials: creds,
      is_private: Boolean(row[4]),
      is_active: isActive,
      created_at: String(row[6] || (/* @__PURE__ */ new Date()).toISOString()),
      updated_at: String(row[7] || (/* @__PURE__ */ new Date()).toISOString()),
      isConnected,
      usedBytes: stats.usedBytes,
      fileCount: stats.fileCount
    };
  }
  stmt.free();
  return null;
}
async function saveStorage(data) {
  const db = await getDb();
  const id = data.id || `storage_${data.provider}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  if (data.id) {
    const oldStorage = await getStorageById(data.id);
    if (oldStorage && oldStorage.label !== data.label.trim()) {
      const oldPath = getSanitizedPath(oldStorage.provider, oldStorage.label);
      const newPath = getSanitizedPath(data.provider, data.label.trim());
      if (import_fs2.default.existsSync(oldPath) && !import_fs2.default.existsSync(newPath)) {
        try {
          import_fs2.default.mkdirSync(import_path2.default.dirname(newPath), { recursive: true });
          import_fs2.default.renameSync(oldPath, newPath);
        } catch (e) {
          console.error("Failed to rename storage folder", e);
        }
      }
    }
  }
  const targetPath = getSanitizedPath(data.provider, data.label.trim());
  if (!import_fs2.default.existsSync(targetPath)) {
    try {
      import_fs2.default.mkdirSync(targetPath, { recursive: true });
    } catch (e) {
      console.error("Failed to create storage folder", e);
    }
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const isPrivate = data.is_private ? 1 : 0;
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
  const providerDisplayNames = {
    telegram: "Telegram Cloud",
    gdrive: "Google Drive",
    koofr: "Koofr WebDAV",
    github: "GitHub Releases",
    huggingface: "Hugging Face Datasets",
    backblaze: "Backblaze B2",
    local: "Local Storage"
  };
  const providerColors = {
    telegram: "sky",
    gdrive: "emerald",
    backblaze: "red",
    github: "violet",
    huggingface: "amber",
    koofr: "blue",
    local: "gray"
  };
  insertOrUpdateFolderInDb({
    id: `provider-${data.provider}`,
    name: providerDisplayNames[data.provider] || data.provider,
    parentId: null,
    color: providerColors[data.provider] || "blue",
    isCloudFolder: true,
    cloudService: data.provider
  });
  insertOrUpdateFolderInDb({
    id: `instance-folder-${id}`,
    name: data.label.trim(),
    parentId: `provider-${data.provider}`,
    color: providerColors[data.provider] || "blue",
    isCloudFolder: true,
    cloudService: data.provider,
    storageId: id
  });
  try {
    const instanceFolderId = `instance-folder-${id}`;
    if (data.provider === "telegram") {
      const rawChatId = data.credentials?.chatId !== void 0 ? String(data.credentials.chatId).trim() : data.credentials?.targetChat ? String(data.credentials.targetChat).trim() : null;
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
async function updateStorageLabel(id, newLabel) {
  const db = await getDb();
  const oldStorage = await getStorageById(id);
  if (oldStorage && oldStorage.label !== newLabel.trim()) {
    const oldPath = getSanitizedPath(oldStorage.provider, oldStorage.label);
    const newPath = getSanitizedPath(oldStorage.provider, newLabel.trim());
    if (import_fs2.default.existsSync(oldPath) && !import_fs2.default.existsSync(newPath)) {
      try {
        import_fs2.default.mkdirSync(import_path2.default.dirname(newPath), { recursive: true });
        import_fs2.default.renameSync(oldPath, newPath);
      } catch (e) {
        console.error("Failed to rename storage folder", e);
      }
    } else if (!import_fs2.default.existsSync(newPath)) {
      try {
        import_fs2.default.mkdirSync(newPath, { recursive: true });
      } catch (e) {
        console.error("Failed to create storage folder", e);
      }
    }
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.run(`UPDATE storages SET label = ?, is_active = 1, updated_at = ? WHERE id = ?`, [newLabel.trim(), now, id]);
  if (oldStorage) {
    const providerDisplayNames = {
      telegram: "Telegram Cloud",
      gdrive: "Google Drive",
      koofr: "Koofr WebDAV",
      github: "GitHub Releases",
      huggingface: "Hugging Face Datasets",
      backblaze: "Backblaze B2",
      local: "Local Storage"
    };
    const providerColors = {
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
async function toggleStorageActive(id, isActive) {
  const db = await getDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.run(`UPDATE storages SET is_active = ?, updated_at = ? WHERE id = ?`, [isActive ? 1 : 0, now, id]);
  if (!isActive) {
    try {
      db.run(`DELETE FROM folders WHERE id = ? OR storage_id = ?`, [`instance-folder-${id}`, id]);
    } catch (e) {
    }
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
    } catch (e) {
    }
  }
  saveDbToDisk();
  return true;
}
async function getEnabledProviders() {
  try {
    const db = await getDb();
    const stmt = db.prepare("SELECT value FROM system_config WHERE key = 'enabled_providers'");
    if (stmt.step()) {
      const val = stmt.get()[0];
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
  return ["gdrive", "telegram", "huggingface"];
}
async function setEnabledProviders(providers) {
  try {
    const db = await getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
async function deleteStorage(id) {
  const db = await getDb();
  db.run(`DELETE FROM folders WHERE storage_id = ?`, [id]);
  db.run(`DELETE FROM folders WHERE id = ?`, [`instance-folder-${id}`]);
  db.run(`DELETE FROM files WHERE storage_id = ? OR storage_target = ?`, [id, id]);
  db.run(`DELETE FROM storages WHERE id = ?`, [id]);
  saveDbToDisk();
  return true;
}
async function testStorageConnection(storage2, lang = "fa") {
  const isFa = lang === "fa";
  const db = await getDb();
  const { provider, credentials, label, is_private, id } = storage2;
  try {
    if (provider === "github") {
      const token = credentials.token?.trim();
      const repo = credentials.repo?.trim();
      const releaseTag = (credentials.releaseTag?.trim() || "storage-v1").trim();
      if (!token || !repo) {
        throw new Error(isFa ? "\u0644\u0637\u0641\u0627\u064B \u062A\u0648\u06A9\u0646 \u06AF\u06CC\u062A\u200C\u0647\u0627\u0628 \u0648 \u0646\u0627\u0645 \u0631\u067E\u0648 (owner/repo) \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." : "Please enter GitHub Token and Repository (owner/repo).");
      }
      const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      const repoRes = await fetch(`https://api.github.com/repos/${cleanRepo}`, {
        headers,
        signal: AbortSignal.timeout(8e3)
      });
      if (!repoRes.ok) {
        if (repoRes.status === 401) throw new Error(isFa ? "\u062A\u0648\u06A9\u0646 \u06AF\u06CC\u062A\u200C\u0647\u0627\u0628 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A (401 Unauthorized)." : "Invalid GitHub Token (401).");
        if (repoRes.status === 404) throw new Error(isFa ? `\u0645\u062E\u0632\u0646 "${cleanRepo}" \u06CC\u0627\u0641\u062A \u0646\u0634\u062F \u06CC\u0627 \u062A\u0648\u06A9\u0646 \u062F\u0633\u062A\u0631\u0633\u06CC \u0646\u062F\u0627\u0631\u062F.` : `Repository "${cleanRepo}" not found or unauthorized.`);
        throw new Error(`GitHub API Error: HTTP ${repoRes.status}`);
      }
      const repoData = await repoRes.json();
      const repoIsPrivate = Boolean(repoData.private);
      let releaseData = null;
      const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(releaseTag)}`, {
        headers,
        signal: AbortSignal.timeout(8e3)
      });
      if (relRes.ok) {
        releaseData = await relRes.json();
      } else if (relRes.status === 404) {
        const createRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(8e3),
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
      const assetBytes = (releaseData?.assets || []).reduce((acc, a) => acc + (a.size || 0), 0);
      return {
        service: "github",
        storageId: id,
        connected: true,
        isEnabled: storage2.is_active,
        accountName: `GitHub: ${cleanRepo} (${repoIsPrivate || is_private ? isFa ? "\u062E\u0635\u0648\u0635\u06CC" : "Private" : isFa ? "\u0639\u0645\u0648\u0645\u06CC" : "Public"})`,
        usedBytes: assetBytes,
        totalBytes: 0,
        usagePercent: 0,
        unlimited: true,
        isPrivate: is_private || repoIsPrivate,
        details: isFa ? `\u0631\u06CC\u0644\u06CC\u0632: "${releaseTag}" \u2022 \u062A\u0639\u062F\u0627\u062F ${assetCount} \u0641\u0627\u06CC\u0644 (${formatBytes(assetBytes)}) \u2022 ${is_private || repoIsPrivate ? "\u067E\u0631\u0648\u06A9\u0633\u06CC \u0627\u0633\u062A\u0631\u06CC\u0645 \u0627\u0645\u0646" : "\u0644\u06CC\u0646\u06A9 \u0645\u0633\u062A\u0642\u06CC\u0645 CDN"}` : `Release: "${releaseTag}" \u2022 ${assetCount} assets (${formatBytes(assetBytes)}) \u2022 ${is_private || repoIsPrivate ? "Secure Proxy Stream" : "Direct CDN"}`
      };
    }
    if (provider === "huggingface") {
      const token = credentials.token?.trim();
      const repo = credentials.repo?.trim();
      if (!token || !repo) {
        throw new Error(isFa ? "\u0644\u0637\u0641\u0627\u064B \u062A\u0648\u06A9\u0646 Hugging Face (\u0628\u0627 \u062F\u0633\u062A\u0631\u0633\u06CC Write) \u0648 \u0646\u0627\u0645 \u062F\u06CC\u062A\u0627\u0633\u062A (username/dataset) \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." : "Please enter Hugging Face Write Token and Dataset name (username/dataset).");
      }
      const rawTrimmed = repo.trim();
      let preferredType = credentials.repoType === "model" || credentials.repoType === "space" ? credentials.repoType : "dataset";
      if (/^https?:\/\/huggingface\.co\/spaces\//i.test(rawTrimmed)) preferredType = "space";
      else if (/^https?:\/\/huggingface\.co\/models\//i.test(rawTrimmed)) preferredType = "model";
      const cleanRepo = rawTrimmed.replace(/^https?:\/\/huggingface\.co\/(datasets\/|models\/|spaces\/)?/i, "").replace(/\/(tree|blob|resolve)\/.*$/i, "").replace(/^\/+|\/+$/g, "").trim();
      const headers = {
        Authorization: `Bearer ${token}`,
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      const candidateTypes = Array.from(/* @__PURE__ */ new Set([preferredType, "dataset", "model", "space"]));
      let hfRes = null;
      let resolvedType = preferredType;
      for (const rType of candidateTypes) {
        const endpointType2 = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
        const attemptRes = await fetch(`https://huggingface.co/api/${endpointType2}/${cleanRepo}`, {
          headers,
          signal: AbortSignal.timeout(8e3)
        });
        hfRes = attemptRes;
        if (attemptRes.ok || attemptRes.status === 401 || attemptRes.status === 403) {
          resolvedType = rType;
          break;
        }
      }
      if (!hfRes || !hfRes.ok) {
        if (hfRes?.status === 401 || hfRes?.status === 403) throw new Error(isFa ? "\u062A\u0648\u06A9\u0646 Hugging Face \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A (401/403)." : "Invalid Hugging Face Token (401/403).");
        if (hfRes?.status === 404 || !hfRes) throw new Error(isFa ? `\u062F\u06CC\u062A\u0627\u0633\u062A "${cleanRepo}" \u06CC\u0627\u0641\u062A \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0631 \u0633\u0627\u06CC\u062A \u0628\u0633\u0627\u0632\u06CC\u062F.` : `Dataset "${cleanRepo}" not found.`);
        throw new Error(`Hugging Face API Error: HTTP ${hfRes.status}`);
      }
      const hfData = await hfRes.json();
      const hfIsPrivate = Boolean(hfData.private);
      const author = hfData.author || cleanRepo.split("/")[0];
      const defaultBranch = encodeURIComponent(hfData.defaultBranch || "main");
      const endpointType = resolvedType === "model" ? "models" : resolvedType === "space" ? "spaces" : "datasets";
      let hfBytes = 0;
      let hfCount = 0;
      try {
        const treeRes = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}/tree/${defaultBranch}?recursive=true`, {
          headers,
          signal: AbortSignal.timeout(5e3)
        });
        if (treeRes.ok) {
          const treeData = await treeRes.json();
          if (Array.isArray(treeData)) {
            for (const item of treeData) {
              if (item.type === "file") {
                hfCount++;
                hfBytes += item.size || 0;
              }
            }
          }
        }
      } catch (e) {
      }
      return {
        service: "huggingface",
        storageId: id,
        connected: true,
        isEnabled: storage2.is_active,
        accountName: `HF: ${cleanRepo} (${hfIsPrivate || is_private ? isFa ? "\u062E\u0635\u0648\u0635\u06CC" : "Private" : isFa ? "\u0639\u0645\u0648\u0645\u06CC" : "Public"})`,
        usedBytes: hfBytes,
        totalBytes: 0,
        usagePercent: 0,
        unlimited: true,
        isPrivate: is_private || hfIsPrivate,
        details: isFa ? `\u0645\u0627\u0644\u06A9: ${author} \u2022 \u062A\u0639\u062F\u0627\u062F ${hfCount} \u0641\u0627\u06CC\u0644 (${formatBytes(hfBytes)}) \u2022 ${is_private || hfIsPrivate ? "\u062F\u06CC\u062A\u0627\u0633\u062A \u0627\u062E\u062A\u0635\u0627\u0635\u06CC (\u067E\u0631\u0648\u06A9\u0633\u06CC \u0627\u0645\u0646)" : "\u062F\u06CC\u062A\u0627\u0633\u062A \u0639\u0645\u0648\u0645\u06CC (\u0644\u06CC\u0646\u06A9 \u0645\u0633\u062A\u0642\u06CC\u0645 CDN)"}` : `Author: ${author} \u2022 ${hfCount} files (${formatBytes(hfBytes)}) \u2022 ${is_private || hfIsPrivate ? "Private Dataset" : "Public Dataset"}`
      };
    }
    if (provider === "koofr") {
      const username = credentials.username?.trim();
      const password = (credentials.appPassword || credentials.password)?.trim();
      const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
      if (!username || !password) {
        throw new Error(isFa ? "\u0644\u0637\u0641\u0627\u064B \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC (\u0627\u06CC\u0645\u06CC\u0644) \u0648 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u067E\u0644\u06CC\u06A9\u06CC\u0634\u0646 Koofr \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." : "Please enter your Koofr username and App Password.");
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
        signal: AbortSignal.timeout(8e3),
        body: propfindXml
      });
      if (!koofrRes.ok) {
        if (koofrRes.status === 401 || koofrRes.status === 403) {
          throw new Error(isFa ? "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A Koofr \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A (\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 App Password \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A)." : "Invalid Koofr credentials (401 Unauthorized). Please check your email and App Password.");
        }
        throw new Error(`Koofr WebDAV Error: HTTP ${koofrRes.status} ${koofrRes.statusText}`);
      }
      const xmlText = await koofrRes.text();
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
      const totalBytes = usedBytes + availableBytes > 0 ? usedBytes + availableBytes : 10 * 1024 * 1024 * 1024;
      const usagePercent = totalBytes > 0 ? Math.min(100, Math.round(usedBytes / totalBytes * 100)) : 0;
      return {
        service: "koofr",
        storageId: id,
        connected: true,
        isEnabled: storage2.is_active,
        accountName: username,
        usedBytes,
        totalBytes,
        usagePercent,
        unlimited: false,
        isPrivate: true,
        details: isFa ? `\u06A9\u0627\u0631\u0628\u0631: ${username} \u2022 \u0645\u0635\u0631\u0641: ${formatBytes(usedBytes)} \u0627\u0632 ${formatBytes(totalBytes)} (${usagePercent}%) \u2022 \u067E\u0631\u0648\u062A\u06A9\u0644 WebDAV` : `User: ${username} \u2022 Used: ${formatBytes(usedBytes)} / ${formatBytes(totalBytes)} (${usagePercent}%) \u2022 WebDAV Protocol`
      };
    }
    if (provider === "telegram") {
      const mode = credentials.mode || (credentials.botToken ? "bot" : "user");
      const stats = calculateStorageUsedBytes(db, id, "telegram", credentials);
      if (mode === "bot") {
        const botToken = credentials.botToken?.trim();
        const chatId = credentials.chatId?.trim();
        if (!botToken || !chatId) {
          throw new Error(isFa ? "\u0644\u0637\u0641\u0627\u064B \u062A\u0648\u06A9\u0646 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u0648 \u0634\u0646\u0627\u0633\u0647 \u0686\u062A (Chat ID) \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." : "Please enter Telegram Bot Token and Chat ID.");
        }
        const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
          signal: AbortSignal.timeout(6e3)
        });
        const meData = await meRes.json();
        if (!meData.ok) {
          throw new Error(isFa ? "\u062A\u0648\u06A9\u0646 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." : "Invalid Telegram Bot Token.");
        }
        return {
          service: "telegram",
          storageId: id,
          connected: true,
          isEnabled: storage2.is_active,
          accountName: `@${meData.result?.username || "Telegram Bot"}`,
          usedBytes: stats.usedBytes,
          fileCount: stats.fileCount,
          totalBytes: 0,
          unlimited: true,
          isPrivate: true,
          details: isFa ? `\u0631\u0628\u0627\u062A \u0645\u062A\u0635\u0644: @${meData.result?.username} (\u0686\u062A \u0645\u0642\u0635\u062F: ${chatId}) \u2022 ${formatBytes(stats.usedBytes)} (${stats.fileCount} \u0641\u0627\u06CC\u0644)` : `Bot: @${meData.result?.username} (Chat: ${chatId}) \u2022 ${formatBytes(stats.usedBytes)} (${stats.fileCount} files)`
        };
      } else {
        const sessionString = credentials.sessionString?.trim();
        const apiId = credentials.apiId ? parseInt(String(credentials.apiId).trim(), 10) : 0;
        const apiHash = credentials.apiHash ? String(credentials.apiHash).trim() : "";
        if (!sessionString) {
          throw new Error(isFa ? "\u0644\u0637\u0641\u0627\u064B \u0633\u0634\u0646 \u06A9\u0644\u0627\u06CC\u0646\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." : "Telegram session string missing.");
        }
        let accountName = isFa ? "\u06A9\u0644\u0627\u06CC\u0646\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 (MTProto)" : "Telegram MTProto Account";
        let liveBytes = stats.usedBytes;
        let liveCount = stats.fileCount;
        let channelName = "";
        if (apiId && apiHash && sessionString) {
          let client = null;
          try {
            const session = new import_sessions.StringSession(sessionString);
            client = new import_telegram.TelegramClient(session, apiId, apiHash, { connectionRetries: 1 });
            await Promise.race([
              (async () => {
                await client.connect();
                try {
                  const me = await client.getMe();
                  if (me) {
                    const name = [me.firstName, me.lastName].filter(Boolean).join(" ");
                    accountName = me.username ? `@${me.username}` : name || "Telegram User";
                  }
                } catch (e) {
                }
                const rawChat = credentials.chatId !== void 0 && credentials.chatId !== "" ? String(credentials.chatId).trim() : credentials.targetChat ? String(credentials.targetChat).trim() : "";
                if (rawChat) {
                  try {
                    await client.getDialogs({ limit: 20 });
                  } catch (dErr) {
                  }
                  let targetPeer = rawChat;
                  if (rawChat !== "me") {
                    const isNumeric = /^-?\d+$/.test(rawChat);
                    const peerAsId = isNumeric ? BigInt(rawChat) : rawChat;
                    try {
                      targetPeer = await client.getEntity(peerAsId);
                    } catch (e1) {
                      try {
                        targetPeer = await client.getInputEntity(peerAsId);
                      } catch (e2) {
                        targetPeer = peerAsId;
                      }
                    }
                  }
                  if (targetPeer?.title || targetPeer?.username) {
                    channelName = targetPeer.title || `@${targetPeer.username}`;
                  }
                  const messages = await client.getMessages(targetPeer, { limit: 100 });
                  let scannedBytes = 0;
                  let scannedCount = 0;
                  for (const msg of messages) {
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
              new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram operation timed out")), 5e3))
            ]);
          } catch (mErr) {
            console.warn("[Telegram MTProto testStorageConnection]", mErr);
          } finally {
            if (client) {
              try {
                await Promise.race([
                  client.disconnect(),
                  new Promise((r) => setTimeout(r, 1e3))
                ]);
              } catch (e) {
              }
            }
          }
        }
        return {
          service: "telegram",
          storageId: id,
          connected: true,
          isEnabled: storage2.is_active,
          accountName,
          usedBytes: liveBytes,
          fileCount: liveCount,
          totalBytes: 0,
          unlimited: true,
          isPrivate: true,
          details: isFa ? `\u0645\u062A\u0635\u0644 \u0628\u0647 \u0627\u06A9\u0627\u0646\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 (${channelName || "\u0633\u0634\u0646 \u062A\u0627\u06CC\u06CC\u062F \u0634\u062F\u0647"}) \u2022 ${formatBytes(liveBytes)} (${liveCount} \u0641\u0627\u06CC\u0644)` : `Connected via MTProto (${channelName || "Verified Session"}) \u2022 ${formatBytes(liveBytes)} (${liveCount} files)`
        };
      }
    }
    if (provider === "gdrive") {
      const clientId = credentials.clientId?.trim();
      const clientSecret = credentials.clientSecret?.trim();
      const refreshToken = credentials.refreshToken?.trim();
      if (!clientId || !clientSecret || !refreshToken) {
        throw new Error(isFa ? "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06AF\u0648\u06AF\u0644 \u062F\u0631\u0627\u06CC\u0648 \u0646\u0627\u0642\u0635 \u0627\u0633\u062A." : "Google Drive credentials incomplete.");
      }
      const oAuth2Client = new import_googleapis.google.auth.OAuth2(clientId, clientSecret);
      oAuth2Client.setCredentials({ refresh_token: refreshToken });
      await Promise.race([
        oAuth2Client.getAccessToken(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive auth timeout")), 6e3))
      ]);
      const drive = import_googleapis.google.drive({ version: "v3", auth: oAuth2Client });
      const about = await Promise.race([
        drive.about.get({ fields: "user, storageQuota" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive about request timeout")), 6e3))
      ]);
      const user = about.data?.user?.displayName || about.data?.user?.emailAddress || "Google User";
      const quota = about.data?.storageQuota;
      const dynamicLimit = quota?.limit ? parseInt(quota.limit, 10) : 0;
      const accountUsage = quota?.usage ? parseInt(quota.usage, 10) : 0;
      const folderId = credentials.folderId?.trim();
      let effectiveUsedBytes = accountUsage;
      let folderFileCount = 0;
      if (folderId) {
        try {
          const listRes = await Promise.race([
            drive.files.list({
              q: `'${folderId}' in parents and trashed = false`,
              fields: "files(id, name, size)",
              pageSize: 1e3
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Google Drive list files timeout")), 6e3))
          ]);
          if (listRes.data?.files && Array.isArray(listRes.data.files)) {
            folderFileCount = listRes.data.files.length;
            effectiveUsedBytes = listRes.data.files.reduce((sum, f) => sum + parseInt(f.size || "0", 10), 0);
          }
        } catch (fErr) {
          console.warn("[GDrive Folder Query]", fErr);
        }
      }
      const usagePercent = dynamicLimit > 0 ? Math.round(effectiveUsedBytes / dynamicLimit * 100) : 0;
      return {
        service: "gdrive",
        storageId: id,
        connected: true,
        isEnabled: storage2.is_active,
        accountName: user,
        usedBytes: effectiveUsedBytes,
        totalBytes: dynamicLimit,
        usagePercent,
        unlimited: dynamicLimit === 0,
        isPrivate: true,
        details: isFa ? `\u062D\u0633\u0627\u0628: ${user} \u2022 ${formatBytes(effectiveUsedBytes)} / ${dynamicLimit > 0 ? formatBytes(dynamicLimit) : "\u0646\u0627\u0645\u062D\u062F\u0648\u062F"}${folderId ? ` (${folderFileCount} \u0641\u0627\u06CC\u0644)` : ""}` : `Account: ${user} \u2022 ${formatBytes(effectiveUsedBytes)} / ${dynamicLimit > 0 ? formatBytes(dynamicLimit) : "Unlimited"}${folderId ? ` (${folderFileCount} files)` : ""}`
      };
    }
    if (provider === "backblaze") {
      const keyId = credentials.keyId?.trim();
      const appKey = credentials.appKey?.trim();
      const bucketName = credentials.bucketName?.trim();
      let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
      endpoint = endpoint.replace(/^https?:\/\//, "");
      const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
      const region = regionMatch ? regionMatch[1] : "us-west-004";
      if (!keyId || !appKey || !bucketName) {
        throw new Error(isFa ? "\u0627\u0637\u0644\u0627\u0639\u0627\u062A Backblaze B2 \u0646\u0627\u0642\u0635 \u0627\u0633\u062A." : "Backblaze B2 credentials incomplete.");
      }
      const s3 = new import_client_s3.S3Client({
        endpoint: `https://${endpoint}`,
        region,
        credentials: { accessKeyId: keyId, secretAccessKey: appKey },
        forcePathStyle: true
      });
      await s3.send(new import_client_s3.HeadBucketCommand({ Bucket: bucketName }));
      const stats = calculateStorageUsedBytes(db, id, "backblaze", credentials);
      let s3Bytes = 0;
      let s3Count = 0;
      try {
        const listCmd = new import_client_s3.ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 1e3 });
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
        isEnabled: storage2.is_active,
        accountName: `Bucket: ${bucketName}`,
        usedBytes: effectiveUsedBytes,
        fileCount: effectiveCount,
        totalBytes: 0,
        unlimited: true,
        isPrivate: true,
        details: isFa ? `\u0628\u0627\u06A9\u062A "${bucketName}" \u0645\u062A\u0635\u0644 \u0627\u0633\u062A \u2022 ${formatBytes(effectiveUsedBytes)} (${effectiveCount} \u0641\u0627\u06CC\u0644)` : `Bucket "${bucketName}" active & connected \u2022 ${formatBytes(effectiveUsedBytes)} (${effectiveCount} files)`
      };
    }
    throw new Error(`\u0633\u0631\u0648\u06CC\u0633 \u0646\u0627\u0634\u0646\u0627\u062E\u062A\u0647: ${provider}`);
  } catch (err) {
    return {
      service: provider,
      storageId: id,
      connected: false,
      isEnabled: storage2.is_active,
      error: err.message || "Connection test failed",
      lastChecked: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
}
async function migrateLegacyMetadata(legacySettings) {
  try {
    const existing = await getAllStorages();
    if (existing.length > 0) {
      return;
    }
    const cfg = legacySettings || {};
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
    if (cfg.koofrUsername && (cfg.koofrAppPassword || cfg.koofrPassword)) {
      await saveStorage({
        id: "koofr_default",
        provider: "koofr",
        label: "Koofr (WebDAV)",
        credentials: {
          username: cfg.koofrUsername,
          appPassword: cfg.koofrAppPassword || cfg.koofrPassword,
          endpoint: cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr"
        },
        is_private: true,
        is_active: cfg.koofrEnabled !== false
      });
    }
    const ghPubToken = cfg.githubPublicToken || cfg.githubToken;
    const ghPubRepo = cfg.githubPublicRepo || cfg.githubRepo;
    if (ghPubToken && ghPubRepo) {
      await saveStorage({
        id: "github_pub_default",
        provider: "github",
        label: "\u{1F419} GitHub - Public Releases",
        credentials: {
          token: ghPubToken,
          repo: ghPubRepo,
          releaseTag: cfg.githubPublicReleaseTag || cfg.githubReleaseTag || "storage-v1"
        },
        is_private: false,
        is_active: cfg.githubPublicEnabled !== false
      });
    }
    if (cfg.githubPrivateToken && cfg.githubPrivateRepo) {
      await saveStorage({
        id: "github_priv_default",
        provider: "github",
        label: "\u{1F512} GitHub - Private Releases",
        credentials: {
          token: cfg.githubPrivateToken,
          repo: cfg.githubPrivateRepo,
          releaseTag: cfg.githubPrivateReleaseTag || "storage-v1"
        },
        is_private: true,
        is_active: cfg.githubPrivateEnabled !== false
      });
    }
    const hfPubToken = cfg.huggingfacePublicToken || cfg.huggingfaceToken;
    const hfPubRepo = cfg.huggingfacePublicRepo || cfg.huggingfaceRepo;
    if (hfPubToken && hfPubRepo) {
      await saveStorage({
        id: "hf_pub_default",
        provider: "huggingface",
        label: "\u{1F917} Hugging Face - Public Dataset",
        credentials: {
          token: hfPubToken,
          repo: hfPubRepo
        },
        is_private: false,
        is_active: cfg.huggingfacePublicEnabled !== false
      });
    }
    if (cfg.huggingfacePrivateToken && cfg.huggingfacePrivateRepo) {
      await saveStorage({
        id: "hf_priv_default",
        provider: "huggingface",
        label: "\u{1F512} Hugging Face - Private Dataset",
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
var import_fs2, import_path2, import_client_s3, import_googleapis, import_telegram, import_sessions, ROOT_DIR, UPLOADS_DIR;
var init_storageRepository = __esm({
  "server/storageRepository.ts"() {
    init_db();
    import_fs2 = __toESM(require("fs"), 1);
    import_path2 = __toESM(require("path"), 1);
    import_client_s3 = require("@aws-sdk/client-s3");
    import_googleapis = require("googleapis");
    import_telegram = require("telegram");
    import_sessions = require("telegram/sessions/index.js");
    ROOT_DIR = (() => {
      if (typeof __dirname !== "undefined") {
        return import_path2.default.basename(__dirname) === "dist" ? import_path2.default.join(__dirname, "..") : __dirname;
      }
      return process.cwd();
    })();
    UPLOADS_DIR = import_path2.default.join(ROOT_DIR, "uploads");
  }
});

// server.ts
var import_config = require("dotenv/config");
var import_express = __toESM(require("express"), 1);
var import_path5 = __toESM(require("path"), 1);
var import_fs5 = __toESM(require("fs"), 1);
var import_crypto = __toESM(require("crypto"), 1);
var import_stream2 = require("stream");
var import_vite = require("vite");
var import_multer = __toESM(require("multer"), 1);
var import_child_process = require("child_process");
var import_googleapis3 = require("googleapis");
var import_client_s33 = require("@aws-sdk/client-s3");
var import_lib_storage2 = require("@aws-sdk/lib-storage");
var import_telegram3 = require("telegram");
var import_sessions3 = require("telegram/sessions/index.js");
var import_auth = require("telegram/client/auth.js");
var import_hub2 = require("@huggingface/hub");
var import_webdav2 = require("webdav");
var import_archiver = require("archiver");

// server/storageDriver.ts
var import_fs3 = __toESM(require("fs"), 1);
var import_os2 = __toESM(require("os"), 1);
var import_path3 = __toESM(require("path"), 1);
var import_http = __toESM(require("http"), 1);
var import_https = __toESM(require("https"), 1);
var import_client_s32 = require("@aws-sdk/client-s3");
var import_lib_storage = require("@aws-sdk/lib-storage");
var import_googleapis2 = require("googleapis");
var import_stream = require("stream");
var import_promises = require("stream/promises");
var import_telegram2 = require("telegram");
var import_sessions2 = require("telegram/sessions/index.js");
var import_uploads = require("telegram/client/uploads.js");
var import_hub = require("@huggingface/hub");
var import_webdav = require("webdav");
init_storageRepository();
init_db();
function normalizeHuggingFaceRepo(rawRepo, explicitType) {
  const trimmed = (rawRepo || "").trim();
  let detectedType = explicitType === "model" || explicitType === "space" || explicitType === "dataset" ? explicitType : "dataset";
  let cleaned = trimmed.replace(/^https?:\/\/(?:www\.)?huggingface\.co\//i, "").replace(/^\/+/, "");
  const prefixMatch = cleaned.match(/^(datasets|models|spaces)\//i);
  if (prefixMatch) {
    const prefix = prefixMatch[1].toLowerCase();
    detectedType = prefix === "spaces" ? "space" : prefix === "models" ? "model" : "dataset";
    cleaned = cleaned.slice(prefixMatch[0].length);
  }
  const stripped = cleaned.replace(/\/(tree|blob|resolve)\/.*$/i, "").replace(/^\/+|\/+$/g, "").trim();
  const parts = stripped.split("/").filter(Boolean);
  const repoId = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : stripped;
  return { repoId, repoType: detectedType };
}
function getContentType(filename) {
  const ext = import_path3.default.extname(filename).toLowerCase();
  switch (ext) {
    case ".mp4":
      return "video/mp4";
    case ".mkv":
      return "video/x-matroska";
    case ".webm":
      return "video/webm";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".ogg":
      return "audio/ogg";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".pdf":
      return "application/pdf";
    case ".zip":
      return "application/zip";
    case ".rar":
      return "application/x-rar-compressed";
    case ".7z":
      return "application/x-7z-compressed";
    case ".tar":
      return "application/x-tar";
    case ".gz":
      return "application/gzip";
    default:
      return "application/octet-stream";
  }
}
function withUploadProgress(input, totalBytes, onProgress) {
  const source = typeof input === "string" ? import_fs3.default.createReadStream(input, { highWaterMark: 64 * 1024 }) : Buffer.isBuffer(input) ? import_stream.Readable.from([input]) : input;
  let loaded = 0;
  const tracker = new import_stream.PassThrough();
  source.on("data", (chunk) => {
    loaded += chunk.length;
    if (onProgress) {
      onProgress(totalBytes > 0 ? Math.min(loaded, totalBytes) : loaded, totalBytes > 0 ? totalBytes : 0);
    }
  });
  source.on("error", (error) => tracker.destroy(error));
  return source.pipe(tracker);
}
async function ensureKnownInputSize(input, suppliedTotal) {
  if (typeof input === "string") return { input, totalBytes: suppliedTotal || import_fs3.default.statSync(input).size };
  if (Buffer.isBuffer(input)) return { input, totalBytes: suppliedTotal || input.length };
  if (suppliedTotal && suppliedTotal > 0) return { input, totalBytes: suppliedTotal };
  const chunks = [];
  for await (const chunk of input) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const buffer = Buffer.concat(chunks);
  return { input: buffer, totalBytes: buffer.length };
}
async function writeChunkedBufferToRequest(req, buffer, onChunkWritten) {
  const CHUNK_SIZE = 64 * 1024;
  for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
    const end = Math.min(offset + CHUNK_SIZE, buffer.length);
    const slice = buffer.subarray(offset, end);
    const canContinue = req.write(slice);
    if (onChunkWritten) onChunkWritten(slice.length);
    if (!canContinue) {
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          req.removeListener("drain", onDrain);
          req.removeListener("error", onError);
          req.removeListener("close", onClose);
        };
        const onDrain = () => {
          cleanup();
          resolve();
        };
        const onError = (err) => {
          cleanup();
          reject(err);
        };
        const onClose = () => {
          cleanup();
          resolve();
        };
        req.once("drain", onDrain);
        req.once("error", onError);
        req.once("close", onClose);
      });
    }
  }
}
async function uploadTelegramBotMultipart(params) {
  const { botToken, chatId, caption, filename, mimeType, input, totalBytes, onProgress } = params;
  const normalized = await ensureKnownInputSize(input, totalBytes);
  const fileByteLength = normalized.totalBytes;
  const boundary = `----PFMBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const safeFilename = filename.replace(/[\r\n"]/g, "_");
  const resolvedMime = mimeType || getContentType(filename);
  const preamble = Buffer.from(
    `--${boundary}\r
Content-Disposition: form-data; name="chat_id"\r
\r
${chatId}\r
--${boundary}\r
Content-Disposition: form-data; name="caption"\r
\r
${caption}\r
--${boundary}\r
Content-Disposition: form-data; name="document"; filename="${safeFilename}"\r
Content-Type: ${resolvedMime}\r
\r
`,
    "utf-8"
  );
  const epilogue = Buffer.from(`\r
--${boundary}--\r
`, "utf-8");
  const totalContentLength = preamble.length + fileByteLength + epilogue.length;
  return new Promise((resolve, reject) => {
    const req = import_https.default.request(
      `https://api.telegram.org/bot${botToken}/sendDocument`,
      {
        method: "POST",
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Content-Length": String(totalContentLength),
          "User-Agent": "PersonalFileManager/2.1.0"
        }
      },
      (res) => {
        const respChunks = [];
        res.on("data", (c) => respChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on("end", () => {
          const raw = Buffer.concat(respChunks).toString("utf-8");
          try {
            const data = JSON.parse(raw);
            if (!data.ok) {
              return reject(new Error(`Telegram Bot API failed: ${data.description || `HTTP ${res.statusCode}`}`));
            }
            if (onProgress && fileByteLength > 0) {
              onProgress(fileByteLength, fileByteLength);
            }
            resolve(data);
          } catch (e) {
            reject(new Error(`Telegram Bot API invalid JSON (HTTP ${res.statusCode}): ${raw.slice(0, 200)}`));
          }
        });
      }
    );
    req.on("error", reject);
    (async () => {
      try {
        req.write(preamble);
        let sentBytes = 0;
        if (onProgress && fileByteLength > 0) {
          onProgress(0, fileByteLength);
        }
        if (Buffer.isBuffer(normalized.input)) {
          await writeChunkedBufferToRequest(req, normalized.input, (delta) => {
            sentBytes += delta;
            if (onProgress && fileByteLength > 0) {
              onProgress(Math.min(sentBytes, fileByteLength), fileByteLength);
            }
          });
        } else {
          const stream = typeof normalized.input === "string" ? import_fs3.default.createReadStream(normalized.input, { highWaterMark: 64 * 1024 }) : normalized.input;
          for await (const chunk of stream) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            await writeChunkedBufferToRequest(req, buf, (delta) => {
              sentBytes += delta;
              if (onProgress && fileByteLength > 0) {
                onProgress(Math.min(sentBytes, fileByteLength), fileByteLength);
              }
            });
          }
        }
        req.end(epilogue);
      } catch (streamErr) {
        req.destroy(streamErr);
        reject(streamErr);
      }
    })();
  });
}
function createHuggingFaceTrackedFetch(totalFileBytes, onProgress) {
  if (!onProgress || totalFileBytes <= 0) {
    return globalThis.fetch.bind(globalThis);
  }
  let uploadedBytes = 0;
  return async (input, init) => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body;
    const isBinaryBlobBody = body && typeof body !== "string" && (typeof body.arrayBuffer === "function" || Buffer.isBuffer(body) || body instanceof Uint8Array);
    const isDataTransferUrl = method === "PUT" || urlStr.includes("/v1/xorbs/") || urlStr.includes("/v1/chunks/") || urlStr.includes("lfs");
    if (!isBinaryBlobBody || !isDataTransferUrl) {
      return globalThis.fetch(input, init);
    }
    const parsedUrl = new URL(urlStr);
    const bodyBuffer = Buffer.isBuffer(body) ? body : body instanceof Uint8Array ? Buffer.from(body.buffer, body.byteOffset, body.byteLength) : Buffer.from(await body.arrayBuffer());
    const headersObj = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((val, key) => {
        headersObj[key] = val;
      });
    }
    if (!headersObj["content-length"] && !headersObj["Content-Length"]) {
      headersObj["Content-Length"] = String(bodyBuffer.length);
    }
    const requester = parsedUrl.protocol === "http:" ? import_http.default : import_https.default;
    return new Promise((resolve, reject) => {
      const req = requester.request(
        parsedUrl,
        {
          method,
          headers: headersObj
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on("end", () => {
            const responseHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (Array.isArray(v)) {
                v.forEach((item) => responseHeaders.append(k, item));
              } else if (v !== void 0) {
                responseHeaders.set(k, v);
              }
            }
            const buf = Buffer.concat(chunks);
            resolve(new Response(buf, {
              status: res.statusCode || 200,
              statusText: res.statusMessage || "",
              headers: responseHeaders
            }));
          });
        }
      );
      if (init?.signal) {
        if (init.signal.aborted) {
          req.destroy(new Error("Aborted"));
          return reject(new Error("Aborted"));
        }
        const onAbort = () => req.destroy(new Error("Aborted"));
        init.signal.addEventListener("abort", onAbort, { once: true });
        req.on("close", () => init.signal?.removeEventListener("abort", onAbort));
      }
      req.on("error", reject);
      writeChunkedBufferToRequest(req, bodyBuffer, (delta) => {
        uploadedBytes = Math.min(totalFileBytes, uploadedBytes + delta);
        onProgress(uploadedBytes, totalFileBytes);
      }).then(() => req.end()).catch((err) => {
        req.destroy(err);
        reject(err);
      });
    });
  };
}
async function uploadWithGitHub(storage2, input, filename, mimeType, totalBytes, onProgress) {
  const { credentials, is_private, id } = storage2;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  const tag = (credentials.releaseTag?.trim() || "storage-v1").trim();
  if (!token || !repo) {
    throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06AF\u06CC\u062A\u200C\u0647\u0627\u0628 \u0628\u0631\u0627\u06CC "${storage2.label}" \u0646\u0627\u0642\u0635 \u0627\u0633\u062A.`);
  }
  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };
  let releaseId = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(tag)}`, { headers });
  if (relRes.ok) {
    const relData = await relRes.json();
    releaseId = relData.id;
  } else {
    console.log(`[GitHub Driver] Release "${tag}" not found in "${cleanRepo}". Auto-creating...`);
    const createRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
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
      throw new Error(`Failed to create release tag "${tag}" (HTTP ${createRes.status}): ${errText}`);
    }
    const createData = await createRes.json();
    releaseId = createData.id;
  }
  const normalized = await ensureKnownInputSize(input, totalBytes);
  const contentLength = normalized.totalBytes;
  const streamBody = withUploadProgress(normalized.input, contentLength, onProgress);
  try {
    const assetsRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/${releaseId}/assets`, { headers });
    if (assetsRes.ok) {
      const assets = await assetsRes.json();
      const existing = assets.find((a) => a.name === filename);
      if (existing) {
        await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${existing.id}`, {
          method: "DELETE",
          headers
        });
      }
    }
  } catch (e) {
  }
  const uploadEndpoint = `https://uploads.github.com/repos/${cleanRepo}/releases/${releaseId}/assets?name=${encodeURIComponent(filename)}`;
  console.log(`[GitHub Driver] Uploading "${filename}" (${contentLength} bytes) to ${cleanRepo} / release ${releaseId}...`);
  const uploadRes = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || getContentType(filename),
      "Content-Length": contentLength.toString(),
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: streamBody,
    duplex: "half"
  });
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`GitHub asset upload failed (HTTP ${uploadRes.status}): ${errText}`);
  }
  const assetData = await uploadRes.json();
  const assetId = assetData.id;
  const directDownloadUrl = assetData.browser_download_url || `https://github.com/${cleanRepo}/releases/download/${tag}/${encodeURIComponent(filename)}`;
  return {
    success: true,
    cloudRef: directDownloadUrl,
    cloudFileId: String(assetId),
    cloudIdentifier: cleanRepo,
    cloudKey: filename,
    storageId: id,
    isPrivate: is_private
  };
}
async function uploadWithHuggingFace(storage2, input, filename, mimeType, totalBytes, onProgress) {
  const { credentials, is_private, id } = storage2;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  if (!token || !repo) {
    throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A Hugging Face \u0628\u0631\u0627\u06CC "${storage2.label}" \u0646\u0627\u0642\u0635 \u0627\u0633\u062A.`);
  }
  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, credentials.repoType);
  let fileContent;
  let contentLength = totalBytes || 0;
  if (typeof input === "string") {
    fileContent = new URL(`file://${import_path3.default.resolve(input)}`);
    contentLength = import_fs3.default.statSync(input).size;
  } else if (Buffer.isBuffer(input)) {
    fileContent = new Blob([new Uint8Array(input)]);
    contentLength = input.length;
  } else {
    const chunks = [];
    for await (const chunk of input) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buf = Buffer.concat(chunks);
    fileContent = new Blob([new Uint8Array(buf)]);
    contentLength = buf.length;
  }
  onProgress?.(0, contentLength);
  console.log(`[Hugging Face Driver] Uploading "${filename}" (${contentLength} bytes) to ${repoType} "${cleanRepo}" via @huggingface/hub...`);
  const trackedFetch = createHuggingFaceTrackedFetch(contentLength, onProgress);
  try {
    await (0, import_hub.uploadFile)({
      repo: {
        type: repoType,
        name: cleanRepo
      },
      accessToken: token,
      file: {
        path: filename,
        content: fileContent
      },
      commitTitle: `Upload ${filename} via Personal File Manager`,
      commitDescription: `Uploaded at ${(/* @__PURE__ */ new Date()).toISOString()}`,
      fetch: trackedFetch
    });
    if (contentLength > 0) {
      onProgress?.(contentLength, contentLength);
    }
  } catch (err) {
    console.error("[Hugging Face Hub Upload Error]", err);
    throw new Error(`Hugging Face upload failed: ${err?.message || String(err)}`);
  }
  let directCdnUrl;
  if (repoType === "model") {
    directCdnUrl = `https://huggingface.co/${cleanRepo}/resolve/main/${encodeURIComponent(filename)}`;
  } else if (repoType === "space") {
    directCdnUrl = `https://huggingface.co/spaces/${cleanRepo}/resolve/main/${encodeURIComponent(filename)}`;
  } else {
    directCdnUrl = `https://huggingface.co/datasets/${cleanRepo}/resolve/main/${encodeURIComponent(filename)}`;
  }
  return {
    success: true,
    cloudRef: directCdnUrl,
    cloudFileId: filename,
    cloudIdentifier: cleanRepo,
    cloudKey: filename,
    storageId: id,
    isPrivate: is_private
  };
}
async function uploadWithKoofr(storage2, input, filename, mimeType, totalBytes, onProgress) {
  const { credentials, id, is_private } = storage2;
  const username = credentials.username?.trim();
  const password = (credentials.appPassword || credentials.password)?.trim();
  const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const subfolder = (credentials.subfolder || credentials.folderPath || "").replace(/^\/+|\/+$/g, "");
  if (!username || !password) {
    throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u0628\u0631\u06CC Koofr (\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 App Password) \u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u0648\u0631\u06CC\u062C "${storage2.label}" \u06A9\u0627\u0645\u0644 \u0646\u06CC\u0633\u062A.`);
  }
  const normalized = await ensureKnownInputSize(input, totalBytes);
  const contentLength = normalized.totalBytes;
  const streamBody = withUploadProgress(normalized.input, contentLength, onProgress);
  const client = (0, import_webdav.createClient)(endpoint, { username, password });
  const targetPath = subfolder ? `/${subfolder}/${filename}` : `/${filename}`;
  console.log(`[Koofr Driver] Uploading "${filename}" (${contentLength} bytes) to ${endpoint}${targetPath}...`);
  try {
    if (subfolder) {
      const exists = await client.exists(`/${subfolder}`);
      if (!exists) {
        await client.createDirectory(`/${subfolder}`, { recursive: true }).catch(() => {
        });
      }
    }
    await client.putFileContents(targetPath, streamBody, { overwrite: true });
  } catch (err) {
    console.error("[Koofr Driver Put Error]", err);
    throw new Error(`Koofr WebDAV upload failed: ${err?.message || String(err)}`);
  }
  const cleanKey = subfolder ? `${subfolder}/${filename}` : filename;
  return {
    success: true,
    cloudRef: `${endpoint}${targetPath}`,
    cloudKey: cleanKey,
    cloudFileId: cleanKey,
    storageId: id,
    isPrivate: is_private !== false
  };
}
var TELEGRAM_MTPROTO_MEMORY_LIMIT = 15 * 1024 * 1024;
function resolveDriverTempBaseDir() {
  try {
    const settings = getSettingsFromDb();
    const configured = settings?.tempDirPath?.trim();
    const candidate = configured || getDefaultTempDir();
    if (candidate) {
      import_fs3.default.mkdirSync(candidate, { recursive: true });
      return candidate;
    }
  } catch {
  }
  return import_os2.default.tmpdir();
}
async function prepareTelegramMtprotoCustomFile(input, filename, knownTotalBytes) {
  const safeDisplayName = filename || "upload.bin";
  if (typeof input === "string") {
    const statSize = import_fs3.default.statSync(input).size;
    const size = knownTotalBytes && knownTotalBytes > 0 ? knownTotalBytes : statSize;
    return {
      customFile: new import_uploads.CustomFile(safeDisplayName, size, input),
      fileSize: size,
      cleanup: async () => {
      }
    };
  }
  if (Buffer.isBuffer(input) && input.length <= TELEGRAM_MTPROTO_MEMORY_LIMIT) {
    return {
      customFile: new import_uploads.CustomFile(safeDisplayName, input.length, "", input),
      fileSize: input.length,
      cleanup: async () => {
      }
    };
  }
  const baseDir = resolveDriverTempBaseDir();
  const tempDir = await import_fs3.default.promises.mkdtemp(import_path3.default.join(baseDir, "tg_mtproto_"));
  const safeLocalName = import_path3.default.basename(safeDisplayName).replace(/[<>:"/\\|?*\x00-\x1F]/g, "_") || "upload.bin";
  const tempFilePath = import_path3.default.join(tempDir, safeLocalName);
  const cleanup = async () => {
    try {
      await import_fs3.default.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
    }
  };
  try {
    if (Buffer.isBuffer(input)) {
      await import_fs3.default.promises.writeFile(tempFilePath, input);
    } else {
      await (0, import_promises.pipeline)(input, import_fs3.default.createWriteStream(tempFilePath));
    }
    const stat = await import_fs3.default.promises.stat(tempFilePath);
    const actualSize = stat.size;
    return {
      customFile: new import_uploads.CustomFile(safeDisplayName, actualSize, tempFilePath),
      fileSize: actualSize,
      cleanup
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
async function uploadWithTelegram(storage2, input, filename, mimeType, totalBytes, customCaption, onProgress) {
  const { credentials, id } = storage2;
  const mode = credentials.mode || (credentials.botToken ? "bot" : "user");
  const captionText = customCaption && customCaption.trim() ? customCaption.trim() : filename;
  if (mode === "bot") {
    const botToken = credentials.botToken?.trim();
    const chatId = credentials.chatId?.trim();
    if (!botToken || !chatId) {
      throw new Error(`\u062A\u0648\u06A9\u0646 \u06CC\u0627 \u0686\u062A\u200C\u0622\u06CC\u062F\u06CC \u062A\u0644\u06AF\u0631\u0627\u0645 \u0628\u0631\u0627\u06CC "${storage2.label}" \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.`);
    }
    const tgData = await uploadTelegramBotMultipart({
      botToken,
      chatId,
      caption: captionText,
      filename,
      mimeType,
      input,
      totalBytes,
      onProgress
    });
    const doc = tgData.result?.document || tgData.result?.video || tgData.result?.audio;
    const fileId = doc?.file_id || String(tgData.result?.message_id);
    return {
      success: true,
      cloudRef: `telegram_${chatId}_${tgData.result.message_id}`,
      cloudFileId: fileId,
      cloudKey: filename,
      cloudIdentifier: chatId,
      storageId: id,
      isPrivate: true
    };
  } else {
    const sessionString = credentials.sessionString?.trim();
    const apiId = parseInt(credentials.apiId || "0", 10);
    const apiHash = credentials.apiHash?.trim();
    const chatId = credentials.chatId?.trim() || "me";
    if (!sessionString || !apiId || !apiHash) {
      throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A MTProto \u062A\u0644\u06AF\u0631\u0627\u0645 \u0628\u0631\u0627\u06CC "${storage2.label}" \u0646\u0627\u0642\u0635 \u0627\u0633\u062A.`);
    }
    const prepared = await prepareTelegramMtprotoCustomFile(input, filename, totalBytes);
    const fileSize = prepared.fileSize;
    const client = new import_telegram2.TelegramClient(new import_sessions2.StringSession(sessionString), apiId, apiHash, {
      connectionRetries: 5
    });
    try {
      await client.connect();
      let targetPeer = chatId;
      if (chatId !== "me") {
        try {
          if (/^-?\d+$/.test(chatId)) {
            const bigNum = BigInt(chatId);
            targetPeer = await client.getInputEntity(bigNum).catch(() => bigNum);
          } else {
            targetPeer = await client.getInputEntity(chatId).catch(() => chatId);
          }
        } catch (e) {
          targetPeer = /^-?\d+$/.test(chatId) ? BigInt(chatId) : chatId;
        }
      }
      const result = await client.sendFile(targetPeer, {
        file: prepared.customFile,
        caption: captionText,
        workers: 4,
        progressCallback: (progress) => {
          if (onProgress && fileSize > 0) {
            onProgress(Math.min(fileSize, Math.round(progress * fileSize)), fileSize);
          }
        }
      });
      if (onProgress && fileSize > 0) {
        onProgress(fileSize, fileSize);
      }
      const msgId = result.id;
      return {
        success: true,
        cloudRef: `telegram_${chatId}_${msgId}`,
        cloudFileId: String(msgId),
        cloudKey: filename,
        cloudIdentifier: chatId,
        storageId: id,
        isPrivate: true
      };
    } finally {
      try {
        await Promise.race([
          client.disconnect(),
          new Promise((resolve) => setTimeout(resolve, 1500))
        ]);
      } catch (dcErr) {
      }
      await prepared.cleanup();
    }
  }
}
async function resolveGoogleDriveFolderId(drive, folderInput) {
  if (!folderInput || !folderInput.trim() || folderInput.trim().toLowerCase() === "root") {
    return "root";
  }
  const input = folderInput.trim();
  try {
    const escapedName = input.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapedName}' and trashed = false`;
    const searchRes = await drive.files.list({
      q: query,
      fields: "files(id, name, mimeType)",
      spaces: "drive"
    });
    if (searchRes.data.files && searchRes.data.files.length > 0) {
      const foundFolder = searchRes.data.files[0];
      return foundFolder.id;
    }
    try {
      const getRes = await drive.files.get({
        fileId: input,
        fields: "id, name, mimeType, trashed"
      });
      if (getRes.data && getRes.data.mimeType === "application/vnd.google-apps.folder" && !getRes.data.trashed) {
        return getRes.data.id;
      }
    } catch (idErr) {
    }
    const createFolderRes = await drive.files.create({
      requestBody: {
        name: input,
        mimeType: "application/vnd.google-apps.folder"
      },
      fields: "id, name"
    });
    return createFolderRes.data.id;
  } catch (err) {
    return input;
  }
}
async function uploadWithGoogleDrive(storage2, input, filename, mimeType, totalBytes, targetFolderId, onProgress) {
  const { credentials, id } = storage2;
  const clientId = credentials.clientId?.trim();
  const clientSecret = credentials.clientSecret?.trim();
  const refreshToken = credentials.refreshToken?.trim();
  const configuredFolderId = credentials.folderId?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06AF\u0648\u06AF\u0644 \u062F\u0631\u0627\u06CC\u0648 \u0628\u0631\u0627\u06CC "${storage2.label}" \u0646\u0627\u0642\u0635 \u0627\u0633\u062A.`);
  }
  const oAuth2Client = new import_googleapis2.google.auth.OAuth2(clientId, clientSecret);
  oAuth2Client.setCredentials({ refresh_token: refreshToken });
  const drive = import_googleapis2.google.drive({ version: "v3", auth: oAuth2Client });
  let streamBody;
  if (typeof input === "string") {
    streamBody = import_fs3.default.createReadStream(input);
  } else if (Buffer.isBuffer(input)) {
    streamBody = import_stream.Readable.from([input]);
  } else {
    streamBody = input;
  }
  let finalDriveFolderId = void 0;
  if (targetFolderId && targetFolderId !== "null" && targetFolderId !== "root") {
    if (targetFolderId.startsWith("gdrive-folder-")) {
      finalDriveFolderId = targetFolderId.replace("gdrive-folder-", "").trim();
    } else if (targetFolderId.startsWith("instance-folder-") || targetFolderId.startsWith("provider-")) {
      if (configuredFolderId && configuredFolderId !== "root") {
        finalDriveFolderId = await resolveGoogleDriveFolderId(drive, configuredFolderId);
      }
    } else {
      try {
        const { getFolderByIdFromDb: getFolderByIdFromDb3 } = await Promise.resolve().then(() => (init_db(), db_exports));
        const dbFolder = getFolderByIdFromDb3(targetFolderId);
        if (dbFolder) {
          if (dbFolder.id.startsWith("gdrive-folder-")) {
            finalDriveFolderId = dbFolder.id.replace("gdrive-folder-", "").trim();
          } else {
            finalDriveFolderId = await resolveGoogleDriveFolderId(drive, dbFolder.name);
          }
        } else {
          finalDriveFolderId = targetFolderId;
        }
      } catch (e) {
        finalDriveFolderId = targetFolderId;
      }
    }
  } else if (configuredFolderId && configuredFolderId !== "root") {
    finalDriveFolderId = await resolveGoogleDriveFolderId(drive, configuredFolderId);
  }
  const fileMetadata = {
    name: filename
  };
  if (finalDriveFolderId && finalDriveFolderId !== "root") {
    fileMetadata.parents = [finalDriveFolderId];
  }
  const progressStream = new import_stream.PassThrough();
  let uploadedBytes = 0;
  streamBody.on("data", (chunk) => {
    uploadedBytes += chunk.length;
    if (onProgress) {
      onProgress(totalBytes && totalBytes > 0 ? Math.min(uploadedBytes, totalBytes) : uploadedBytes, totalBytes || 0);
    }
  });
  streamBody.on("error", (error) => progressStream.destroy(error));
  streamBody.pipe(progressStream);
  const media = {
    mimeType: mimeType || getContentType(filename),
    body: progressStream
  };
  const driveRes = await drive.files.create({
    requestBody: fileMetadata,
    media,
    fields: "id, name, webViewLink, webContentLink, parents"
  });
  if (onProgress && totalBytes && totalBytes > 0) {
    onProgress(totalBytes, totalBytes);
  }
  const fileId = driveRes.data.id;
  return {
    success: true,
    cloudRef: driveRes.data.webContentLink || `https://drive.google.com/uc?id=${fileId}`,
    cloudFileId: fileId,
    cloudKey: filename,
    storageId: id,
    isPrivate: true
  };
}
async function uploadWithBackblaze(storage2, input, filename, mimeType, totalBytes, onProgress) {
  const { credentials, id } = storage2;
  const keyId = credentials.keyId?.trim();
  const appKey = credentials.appKey?.trim();
  const bucketName = credentials.bucketName?.trim();
  let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
  endpoint = endpoint.replace(/^https?:\/\//, "");
  if (!keyId || !appKey || !bucketName) {
    throw new Error(`\u0627\u0637\u0644\u0627\u0639\u0627\u062A Backblaze B2 \u0628\u0631\u0627\u06CC "${storage2.label}" \u0646\u0627\u0642\u0635 \u0627\u0633\u062A.`);
  }
  const s3 = new import_client_s32.S3Client({
    endpoint: `https://${endpoint}`,
    region: "us-west-004",
    credentials: { accessKeyId: keyId, secretAccessKey: appKey },
    forcePathStyle: true
  });
  let streamBody;
  if (typeof input === "string") {
    streamBody = import_fs3.default.createReadStream(input);
  } else if (Buffer.isBuffer(input)) {
    streamBody = input;
  } else {
    streamBody = input;
  }
  const b2Key = `${Date.now()}_${filename}`;
  const uploader = new import_lib_storage.Upload({
    client: s3,
    params: {
      Bucket: bucketName,
      Key: b2Key,
      Body: streamBody,
      ContentType: mimeType || getContentType(filename)
    }
  });
  uploader.on("httpUploadProgress", (progress) => {
    if (onProgress && progress.loaded !== void 0) {
      const effectiveTotal = totalBytes || progress.total || 0;
      onProgress(effectiveTotal > 0 ? Math.min(progress.loaded, effectiveTotal) : progress.loaded, effectiveTotal);
    }
  });
  await uploader.done();
  return {
    success: true,
    cloudRef: `b2_${bucketName}_${b2Key}`,
    cloudKey: b2Key,
    cloudIdentifier: bucketName,
    storageId: id,
    isPrivate: true
  };
}
async function uploadToStorageInstance(storageId, input, filename, mimeType, totalBytes, onProgress, customCaption, targetFolderId) {
  const storage2 = await getStorageById(storageId);
  if (!storage2) {
    throw new Error(`\u0627\u0633\u062A\u0648\u0631\u06CC\u062C \u0628\u0627 \u0634\u0646\u0627\u0633\u0647 "${storageId}" \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.`);
  }
  if (!storage2.is_active) {
    throw new Error(`\u0627\u0633\u062A\u0648\u0631\u06CC\u062C "${storage2.label}" \u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u0627\u0633\u062A.`);
  }
  let resolvedFolderId = targetFolderId;
  if (typeof onProgress === "string") {
    resolvedFolderId = onProgress;
  }
  switch (storage2.provider) {
    case "github":
      return await uploadWithGitHub(storage2, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : void 0);
    case "huggingface":
      return await uploadWithHuggingFace(storage2, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : void 0);
    case "koofr":
      return await uploadWithKoofr(storage2, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : void 0);
    case "telegram":
      return await uploadWithTelegram(storage2, input, filename, mimeType, totalBytes, customCaption, typeof onProgress === "function" ? onProgress : void 0);
    case "gdrive":
      return await uploadWithGoogleDrive(storage2, input, filename, mimeType, totalBytes, resolvedFolderId, typeof onProgress === "function" ? onProgress : void 0);
    case "backblaze":
      return await uploadWithBackblaze(storage2, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : void 0);
    default:
      throw new Error(`\u067E\u0631\u0648\u0648\u0627\u06CC\u062F\u0631 \u0646\u0627\u0634\u0646\u0627\u062E\u062A\u0647: ${storage2.provider}`);
  }
}
async function deleteWithTelegram(storage2, file) {
  const { credentials } = storage2;
  const mode = credentials.mode || (credentials.botToken ? "bot" : "user");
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
  if (!msgId) {
    console.warn(`[Telegram Driver Delete] Could not extract message ID for "${file.name || file.id}". Skipping remote delete.`);
    return { success: true };
  }
  console.log(`[Telegram Driver Delete] Deleting message ${msgId} for storage "${storage2.label}" (${mode} mode)...`);
  if (mode === "bot" && credentials.botToken) {
    const botToken = credentials.botToken.trim();
    const chatId = (file.telegramChatId || file.cloudIdentifier || credentials.chatId || "").trim();
    if (!chatId) {
      console.warn(`[Telegram Driver Delete] No chat ID for Telegram Bot deletion.`);
      return { success: true };
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: msgId
        })
      });
      const data = await res.json();
      console.log(`[Telegram Driver Delete] Bot API response for msg ${msgId}:`, data);
      return { success: true };
    } catch (botErr) {
      console.error(`[Telegram Driver Delete Bot Error]:`, botErr.message);
      return { success: false, error: botErr.message };
    }
  } else if (credentials.sessionString && credentials.apiId && credentials.apiHash) {
    const sessionString = credentials.sessionString.trim();
    const apiId = parseInt(credentials.apiId.trim(), 10);
    const apiHash = credentials.apiHash.trim();
    const peer = (file.telegramChatId || file.cloudIdentifier || credentials.chatId || "me").trim();
    try {
      const session = new import_sessions2.StringSession(sessionString);
      const client = new import_telegram2.TelegramClient(session, apiId, apiHash, { connectionRetries: 3 });
      await client.connect();
      try {
        console.log(`[Telegram Driver Delete] Connected MTProto client. Deleting msg ${msgId} in peer "${peer}"...`);
        await client.deleteMessages(peer, [msgId], { revoke: true });
        console.log(`[Telegram Driver Delete] Successfully deleted message ${msgId} via MTProto.`);
        return { success: true };
      } finally {
        try {
          await Promise.race([
            client.disconnect(),
            new Promise((resolve) => setTimeout(resolve, 1500))
          ]);
        } catch (dcErr) {
        }
      }
    } catch (mtErr) {
      console.error(`[Telegram Driver Delete MTProto Error]:`, mtErr.message || mtErr);
      return { success: false, error: mtErr.message };
    }
  }
  return { success: true };
}
async function deleteWithGitHub(storage2, file) {
  const { credentials } = storage2;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  if (!token || !repo) return { success: true };
  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const assetId = file.cloudFileId || file.assetId;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };
  if (assetId && !isNaN(Number(assetId))) {
    console.log(`[GitHub Driver Delete] Deleting asset ${assetId} from repo ${cleanRepo}...`);
    try {
      await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${assetId}`, {
        method: "DELETE",
        headers
      });
    } catch (e) {
      console.warn(`[GitHub Driver Delete Warning]:`, e.message);
    }
  }
  return { success: true };
}
async function deleteWithHuggingFace(storage2, file) {
  const { credentials } = storage2;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  if (!token || !repo) return { success: true };
  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, credentials.repoType);
  const filePath = file.cloudKey || file.cloudFileId || file.name;
  console.log(`[Hugging Face Driver Delete] Deleting "${filePath}" from ${repoType} "${cleanRepo}"...`);
  try {
    await (0, import_hub.deleteFile)({
      repo: {
        type: repoType,
        name: cleanRepo
      },
      accessToken: token,
      path: filePath,
      commitTitle: `Delete ${filePath} via Personal File Manager`
    });
  } catch (err) {
    console.warn(`[Hugging Face Driver Delete Warning]:`, err.message);
  }
  return { success: true };
}
async function deleteWithKoofr(storage2, file) {
  const { credentials } = storage2;
  const username = credentials.username?.trim();
  const password = (credentials.appPassword || credentials.password)?.trim();
  const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const subfolder = (credentials.subfolder || credentials.folderPath || "").replace(/^\/+|\/+$/g, "");
  if (!username || !password) return { success: true };
  const client = (0, import_webdav.createClient)(endpoint, { username, password });
  const filename = file.cloudKey || file.cloudFileId || file.name;
  const targetPath = filename.startsWith("/") ? filename : subfolder ? `/${subfolder}/${filename}` : `/${filename}`;
  console.log(`[Koofr Driver Delete] Deleting "${targetPath}" from ${endpoint}...`);
  try {
    await client.deleteFile(targetPath);
  } catch (err) {
    console.warn(`[Koofr Driver Delete Warning]:`, err.message);
  }
  return { success: true };
}
async function deleteWithGoogleDrive(storage2, file) {
  const { credentials } = storage2;
  const clientId = credentials.clientId?.trim();
  const clientSecret = credentials.clientSecret?.trim();
  const refreshToken = credentials.refreshToken?.trim();
  const fileId = file.cloudFileId || file.cloudRef;
  if (!clientId || !clientSecret || !refreshToken || !fileId) return { success: true };
  try {
    const oAuth2Client = new import_googleapis2.google.auth.OAuth2(clientId, clientSecret);
    oAuth2Client.setCredentials({ refresh_token: refreshToken });
    const drive = import_googleapis2.google.drive({ version: "v3", auth: oAuth2Client });
    console.log(`[GDrive Driver Delete] Deleting file ${fileId} from Google Drive...`);
    await drive.files.delete({ fileId });
  } catch (err) {
    console.warn(`[GDrive Driver Delete Warning]:`, err.message);
  }
  return { success: true };
}
async function deleteWithBackblaze(storage2, file) {
  const { credentials } = storage2;
  const keyId = credentials.keyId?.trim();
  const appKey = credentials.appKey?.trim();
  const bucketName = credentials.bucketName?.trim();
  let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
  endpoint = endpoint.replace(/^https?:\/\//, "");
  const key = file.cloudKey || file.name;
  if (!keyId || !appKey || !bucketName || !key) return { success: true };
  try {
    const s3 = new import_client_s32.S3Client({
      endpoint: `https://${endpoint}`,
      region: "us-west-004",
      credentials: { accessKeyId: keyId, secretAccessKey: appKey },
      forcePathStyle: true
    });
    console.log(`[Backblaze Driver Delete] Deleting "${key}" in bucket ${bucketName}...`);
    await s3.send(new import_client_s32.DeleteObjectCommand({
      Bucket: bucketName,
      Key: key
    }));
  } catch (err) {
    console.warn(`[Backblaze Driver Delete Warning]:`, err.message);
  }
  return { success: true };
}
async function deleteFromStorageInstance(storageOrId, file) {
  let storage2 = null;
  if (typeof storageOrId === "string") {
    storage2 = await getStorageById(storageOrId);
  } else {
    storage2 = storageOrId;
  }
  if (!storage2) {
    return { success: false, error: "Storage instance not found" };
  }
  switch (storage2.provider) {
    case "telegram":
      return await deleteWithTelegram(storage2, file);
    case "github":
      return await deleteWithGitHub(storage2, file);
    case "huggingface":
      return await deleteWithHuggingFace(storage2, file);
    case "koofr":
      return await deleteWithKoofr(storage2, file);
    case "gdrive":
      return await deleteWithGoogleDrive(storage2, file);
    case "backblaze":
      return await deleteWithBackblaze(storage2, file);
    default:
      return { success: true };
  }
}

// server.ts
init_db();
init_storageRepository();

// server/torrentService.ts
var import_fs4 = __toESM(require("fs"), 1);
var import_path4 = __toESM(require("path"), 1);
function resolveTorrentFileName(file, customFileNames, index) {
  if (index !== void 0 && customFileNames && customFileNames[index]) {
    const trimmed = String(customFileNames[index]).trim();
    if (trimmed) return trimmed;
  }
  if (file.customFileName && file.customFileName.trim()) {
    return file.customFileName.trim();
  }
  return file.name || (file.path ? import_path4.default.basename(file.path) : "file");
}
function calculateTorrentHealth(seeds) {
  if (seeds === 0) return "dead";
  if (seeds < 3) return "low";
  if (seeds <= 9) return "medium";
  return "high";
}
function ensureNodeDatachannelSafe() {
  try {
    const p = import_path4.default.resolve(process.cwd(), "node_modules/node-datachannel/dist/esm/lib/node-datachannel.mjs");
    if (import_fs4.default.existsSync(p)) {
      const content = import_fs4.default.readFileSync(p, "utf8");
      if (content.includes('require("../../../build/Release/node_datachannel.node");') && !content.includes("try {")) {
        const patched = `// -- Shims --
import cjsUrl from 'node:url';
import cjsPath from 'node:path';
import cjsModule from 'node:module';

const __filename = cjsUrl.fileURLToPath(import.meta.url);
const __dirname = cjsPath.dirname(__filename);
const require = cjsModule.createRequire(import.meta.url);

let nodeDataChannel;
try {
  nodeDataChannel = require("../../../build/Release/node_datachannel.node");
} catch (e) {
  const Dummy = class {};
  nodeDataChannel = {
    Audio: Dummy,
    Video: Dummy,
    Track: Dummy,
    DataChannel: Dummy,
    PeerConnection: Dummy,
    IceUdpMuxListener: Dummy,
    RtpPacketizationConfig: Dummy,
    PacingHandler: Dummy,
    RtcpReceivingSession: Dummy,
    RtcpNackResponder: Dummy,
    RtcpSrReporter: Dummy,
    RtpPacketizer: Dummy,
    H264RtpPacketizer: Dummy,
    H265RtpPacketizer: Dummy,
    AV1RtpPacketizer: Dummy,
    WebSocket: Dummy,
    WebSocketServer: Dummy,
    initLogger: () => {},
    cleanup: () => {},
    preload: () => {},
    setSctpSettings: () => {},
    getLibraryVersion: () => '0.0.0'
  };
}

export { nodeDataChannel as default };
`;
        import_fs4.default.writeFileSync(p, patched, "utf8");
      }
    }
  } catch (e) {
  }
}
var defaultTrackers = [
  // HTTP/HTTPS fallback trackers for restrictive networks / blocked UDP
  "http://tracker.bt4g.com:2095/announce",
  "https://tracker.tamersil.com:443/announce",
  "http://tracker.opentrackr.org:1337/announce",
  "http://tracker.openbittorrent.com:80/announce",
  // Primary High-availability UDP BitTorrent trackers
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://tracker.bittorrent.com:80/announce",
  "udp://public.popcorn-tracker.org:6969/announce",
  "udp://tracker.coppersurfer.tk:6969/announce",
  "udp://open.demonii.com:1337/announce",
  "udp://explodie.org:6969/announce",
  "udp://exodus.desync.com:6969/announce",
  // WebSocket WebTorrent trackers
  "wss://tracker.btorrent.xyz",
  "wss://tracker.openwebtorrent.com",
  "wss://tracker.webtorrent.dev"
];
var wtClient = null;
var currentTcpPort = 6950;
var currentUdpPort = 6955;
function configureTorrentPorts(tcpPort, udpPort) {
  const newTcp = Number(tcpPort) || 6950;
  const newUdp = Number(udpPort) || 6955;
  if (wtClient && (newTcp !== currentTcpPort || newUdp !== currentUdpPort)) {
    try {
      wtClient.destroy();
    } catch (e) {
    }
    wtClient = null;
  }
  currentTcpPort = newTcp;
  currentUdpPort = newUdp;
}
async function getWebTorrentClient(config) {
  const tcpPort = Number(config?.torrentTcpPort || currentTcpPort) || 6950;
  const udpPort = Number(config?.torrentUdpPort || currentUdpPort) || 6955;
  if (wtClient && !wtClient.destroyed) return wtClient;
  ensureNodeDatachannelSafe();
  let WebTorrentMod;
  try {
    WebTorrentMod = await import("webtorrent");
  } catch (err) {
    console.error("[WebTorrent] Failed to load webtorrent:", err?.message);
    throw err;
  }
  const WebTorrent = WebTorrentMod.default || WebTorrentMod;
  wtClient = new WebTorrent({
    torrentPort: Number(config?.torrentTcpPort || currentTcpPort) || 6950,
    dhtPort: Number(config?.torrentUdpPort || currentUdpPort) || 6955,
    dht: true,
    webSeeds: true,
    // غیرفعالسازی کامل NAT و پورتهای محلی:
    lsd: false,
    // Disable Local Service Discovery (prevents binding to multicast port 6771)
    natPmp: false,
    // Disable NAT-PMP (prevents @silentbot1/nat-api from binding to CLIENT_PORT 5350)
    natUpnp: false,
    // Disable UPnP SSDP (prevents multicast port 1900 binding)
    utp: false,
    // Disable uTP (prevents utp-native missing binary error on FreeBSD)
    maxConns: 55
  });
  wtClient.on("error", (err) => {
    console.error("[WebTorrent Client Error]:", err?.message);
  });
  if (wtClient.dht) {
    wtClient.dht.on("error", (err) => {
      console.error("[WebTorrent DHT Error]:", err?.message);
    });
  }
  return wtClient;
}
var torrentCache = /* @__PURE__ */ new Map();
async function fetchTorrentMetadata(input) {
  const parseTorrentMod = await import("parse-torrent");
  const parseTorrent = parseTorrentMod.default || parseTorrentMod;
  const client = await getWebTorrentClient();
  const torrentInput = input.buffer || input.magnet?.trim();
  if (!torrentInput) {
    throw new Error("No magnet link or .torrent file provided");
  }
  let preParsed = null;
  try {
    preParsed = await parseTorrent(torrentInput);
  } catch (e) {
  }
  const tempPath = import_path4.default.join("/tmp", "webtorrent_info_" + Date.now().toString(36));
  try {
    if (!import_fs4.default.existsSync(tempPath)) {
      import_fs4.default.mkdirSync(tempPath, { recursive: true });
    }
  } catch (e) {
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (torrent && torrent.infoHash) {
        try {
          client.remove(torrent.infoHash, () => {
          });
        } catch (e) {
        }
      }
      if (preParsed && (preParsed.name || preParsed.files && preParsed.files.length > 0)) {
        const files = (preParsed.files || []).map((f, idx) => ({
          index: idx,
          name: f.name || import_path4.default.basename(f.path || `file_${idx}`),
          path: f.path || f.name || `file_${idx}`,
          length: f.length || 0
        }));
        if (files.length === 0 && preParsed.name) {
          files.push({
            index: 0,
            name: preParsed.name,
            path: preParsed.name,
            length: preParsed.length || 0
          });
        }
        const meta = {
          name: preParsed.name || "Torrent Package",
          infoHash: preParsed.infoHash || "",
          length: preParsed.length || files.reduce((acc, f) => acc + f.length, 0),
          files,
          seeds: 0,
          peers: 0,
          health: "dead",
          magnetURI: preParsed.magnetURI || (typeof torrentInput === "string" ? torrentInput : void 0)
        };
        torrentCache.set(meta.infoHash || "tmp", {
          buffer: input.buffer,
          magnet: input.magnet,
          metadata: meta
        });
        return resolve(meta);
      }
      reject(new Error("Timeout: Could not fetch torrent metadata within 25 seconds. Please check if seeds/peers are active or upload a .torrent file directly."));
    }, 25e3);
    let torrent;
    try {
      torrent = client.add(
        torrentInput,
        {
          path: tempPath,
          deselect: true,
          announce: defaultTrackers,
          // اضافه کردن لیست ترکرها به مگنت
          maxConns: 55
        },
        (t) => {
          let wiresCount = 0;
          let seederCount = 0;
          const scanSwarm = () => {
            const currentPeers = Math.max(
              t.numPeers || 0,
              t.wires ? t.wires.length : 0,
              t._peers ? t._peers.size : 0
            );
            const currentSeeds = t.wires ? t.wires.filter((w) => w.isSeeder).length : 0;
            wiresCount = Math.max(wiresCount, currentPeers);
            seederCount = Math.max(seederCount, currentSeeds);
          };
          t.on("wire", () => scanSwarm());
          t.on("peer", () => scanSwarm());
          const onReady = () => {
            if (settled) return;
            scanSwarm();
            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timeoutTimer);
              scanSwarm();
              const files = (t.files || []).map((f, idx) => ({
                index: idx,
                name: f.name || import_path4.default.basename(f.path || `file_${idx}`),
                path: f.path || f.name || `file_${idx}`,
                length: f.length || 0
              }));
              const finalPeers = Math.max(wiresCount, t.numPeers || 0, t.wires ? t.wires.length : 0);
              let finalSeeds = seederCount;
              if (finalSeeds === 0 && finalPeers > 0) {
                finalSeeds = finalPeers;
              }
              const totalLength = t.length || files.reduce((acc, f) => acc + f.length, 0);
              const metadata = {
                name: t.name || preParsed?.name || "Torrent Package",
                infoHash: t.infoHash,
                length: totalLength,
                files,
                seeds: finalSeeds,
                peers: finalPeers,
                health: calculateTorrentHealth(finalSeeds),
                magnetURI: t.magnetURI || (typeof torrentInput === "string" ? torrentInput : void 0)
              };
              torrentCache.set(t.infoHash, {
                buffer: input.buffer,
                magnet: input.magnet || t.magnetURI,
                metadata
              });
              try {
                client.remove(t.infoHash, () => {
                  try {
                    if (import_fs4.default.existsSync(tempPath)) {
                      import_fs4.default.rmSync(tempPath, { recursive: true, force: true });
                    }
                  } catch (e) {
                  }
                });
              } catch (e) {
              }
              resolve(metadata);
            };
            if (wiresCount > 0 || t.wires && t.wires.length > 0) {
              finish();
            } else {
              const graceTimer = setTimeout(finish, 2500);
              const onFirstWire = () => {
                clearTimeout(graceTimer);
                t.removeListener("wire", onFirstWire);
                setTimeout(finish, 350);
              };
              t.once("wire", onFirstWire);
            }
          };
          if (t.ready) {
            onReady();
          } else if (typeof t.once === "function") {
            t.once("ready", onReady);
          } else {
            onReady();
          }
        }
      );
      if (torrent && typeof torrent.on === "function") {
        torrent.on("error", (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutTimer);
          try {
            if (torrent.infoHash) client.remove(torrent.infoHash, () => {
            });
          } catch (e) {
          }
          reject(new Error(err?.message || "Invalid or unreachable torrent"));
        });
      }
    } catch (err) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      return reject(err);
    }
  });
}
function getCachedTorrent(infoHash) {
  return torrentCache.get(infoHash);
}

// server.ts
process.on("uncaughtException", (err) => {
  console.error("[Node uncaughtException]:", err?.message || err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[Node unhandledRejection]:", reason);
});
var app = (0, import_express.default)();
var PORT = Number(process.env.PORT) || 3e3;
var getProjectRootDir = () => {
  if (typeof __dirname !== "undefined") {
    return import_path5.default.basename(__dirname) === "dist" ? import_path5.default.join(__dirname, "..") : __dirname;
  }
  return process.cwd();
};
var ROOT_DIR2 = getProjectRootDir();
var UPLOADS_DIR2 = import_path5.default.join(ROOT_DIR2, "uploads");
var getPrivateDir = () => {
  const candidateParentPrivate = import_path5.default.resolve(ROOT_DIR2, "..", "private");
  try {
    if (!import_fs5.default.existsSync(candidateParentPrivate)) {
      import_fs5.default.mkdirSync(candidateParentPrivate, { recursive: true });
    }
    import_fs5.default.accessSync(candidateParentPrivate, import_fs5.default.constants.W_OK);
    return candidateParentPrivate;
  } catch (err) {
    const localPrivate = import_path5.default.join(ROOT_DIR2, "private");
    if (!import_fs5.default.existsSync(localPrivate)) {
      import_fs5.default.mkdirSync(localPrivate, { recursive: true });
    }
    return localPrivate;
  }
};
var PRIVATE_DIR = getPrivateDir();
if (!import_fs5.default.existsSync(UPLOADS_DIR2)) {
  import_fs5.default.mkdirSync(UPLOADS_DIR2, { recursive: true });
}
var resolveAppTempDir = (configuredPath) => {
  const target = configuredPath && configuredPath.trim() ? configuredPath.trim() : getDefaultTempDir();
  const absolutePath = import_path5.default.isAbsolute(target) ? target : import_path5.default.resolve(ROOT_DIR2, target);
  try {
    if (!import_fs5.default.existsSync(absolutePath)) {
      import_fs5.default.mkdirSync(absolutePath, { recursive: true });
    }
  } catch (err) {
    console.error(`[TempDir Error] Failed to create ${absolutePath}, falling back:`, err);
    try {
      const fallback = getDefaultTempDir();
      if (!import_fs5.default.existsSync(fallback)) {
        import_fs5.default.mkdirSync(fallback, { recursive: true });
      }
      return fallback;
    } catch (e) {
      return UPLOADS_DIR2;
    }
  }
  return absolutePath;
};
var isPathInsideDirectory = (candidatePath, directoryPath) => {
  if (!candidatePath || /^(?:[a-z]+:\/\/|https?:\/\/)/i.test(candidatePath)) return false;
  const absoluteCandidate = import_path5.default.resolve(candidatePath);
  const absoluteDirectory = import_path5.default.resolve(directoryPath);
  const relative = import_path5.default.relative(absoluteDirectory, absoluteCandidate);
  return relative === "" || relative !== ".." && !relative.startsWith(`..${import_path5.default.sep}`) && !import_path5.default.isAbsolute(relative);
};
try {
  const startupTempDir = resolveAppTempDir();
  console.log(`[Startup] Universal temporary directory ready at: ${startupTempDir}`);
} catch (e) {
  console.error("[Startup] Error initializing default temp directory:", e);
}
var defaultMetadata = {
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
function resolveTargetFolderId(storageTarget, parentId, customTargetFolderId) {
  const target = storageTarget || "local";
  if (target === "local") {
    return parentId === "null" || !parentId ? null : parentId;
  }
  const candidate = customTargetFolderId || parentId;
  if (candidate && candidate !== "null" && candidate !== "root") {
    return candidate;
  }
  if (target.startsWith("storage_")) {
    return `instance-folder-${target}`;
  }
  return null;
}
var sanitizeAndRepairCycles = (parsed) => {
  let changed = false;
  if (!parsed.folders || !Array.isArray(parsed.folders)) return false;
  for (const folder of parsed.folders) {
    const visited = /* @__PURE__ */ new Set();
    let current = folder;
    while (current && current.parentId) {
      if (visited.has(current.id)) {
        console.warn(`[Auto-Repair] Found folder cycle at folder ${current.id}. Setting parentId to null.`);
        current.parentId = null;
        changed = true;
        break;
      }
      visited.add(current.id);
      const nextId = current.parentId;
      current = parsed.folders.find((f) => f.id === nextId);
    }
  }
  return changed;
};
var getMetadata = () => {
  try {
    const data = getDatabaseState();
    let changed = false;
    const legacyFolderIds = ["root-software", "root-musics", "root-videos", "root-docs"];
    const legacyFolderNames = ["music", "musics", "software", "document", "documents", "video", "videos"];
    if (data.folders && Array.isArray(data.folders)) {
      const removedIds = [];
      const remainingFolders = data.folders.filter((f) => {
        const isLegacy = legacyFolderIds.includes(f.id) || f.parentId === null && legacyFolderNames.includes(f.name.toLowerCase().trim());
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
          data.files.forEach((f) => {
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
var saveMetadata = (data) => {
  try {
    saveDatabaseState(data);
  } catch (e) {
    console.error("[SQLite saveMetadata Error]:", e);
  }
};
var storage = import_multer.default.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR2);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  }
});
var upload = (0, import_multer.default)({ storage });
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", req.path.startsWith("/api/") ? "no-store" : "no-cache");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});
app.use(import_express.default.json({ limit: "10mb" }));
app.use((req, res, next) => {
  const apiIdx = req.url.indexOf("/api/");
  if (apiIdx > 0) {
    req.url = req.url.substring(apiIdx);
  }
  next();
});
app.use(import_express.default.urlencoded({ extended: true, limit: "10mb" }));
var SESSION_COOKIE = "fm_session";
var SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var activeSessions = /* @__PURE__ */ new Map();
var loginAttempts = /* @__PURE__ */ new Map();
var LOGIN_ATTEMPT_LIMIT = 8;
var LOGIN_WINDOW_MS = 15 * 60 * 1e3;
var safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && import_crypto.default.timingSafeEqual(left, right);
};
var hashPassword = (password) => {
  const salt = import_crypto.default.randomBytes(16).toString("hex");
  const hash = import_crypto.default.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
};
var verifyPassword = (password, stored) => {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3 || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) {
      return { valid: false, needsUpgrade: false };
    }
    const calculated = import_crypto.default.scryptSync(password, parts[1], 64).toString("hex");
    return { valid: safeEqual(calculated, parts[2]), needsUpgrade: false };
  }
  return { valid: safeEqual(password, stored), needsUpgrade: true };
};
var getCookieValue = (req, name) => {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return void 0;
      }
    }
  }
  return void 0;
};
var setSessionCookie = (req, res, token) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const secure = req.secure || forwardedProto === "https";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1e3)}${secure ? "; Secure" : ""}`);
};
var clearSessionCookie = (req, res) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const secure = req.secure || forwardedProto === "https";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`);
};
var createSession = (req, res) => {
  const now = Date.now();
  for (const [sessionToken, expiresAt] of activeSessions) {
    if (expiresAt <= now) activeSessions.delete(sessionToken);
  }
  const token = import_crypto.default.randomBytes(32).toString("hex");
  activeSessions.set(token, now + SESSION_TTL_MS);
  setSessionCookie(req, res, token);
  return token;
};
var getSessionToken = (req) => {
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
  return void 0;
};
var isAuthenticated = (req) => {
  const token = getSessionToken(req);
  if (!token) return false;
  const expiresAt = activeSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    activeSessions.delete(token);
    return false;
  }
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  return true;
};
var getAttemptKey = (req) => {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) {
    const hops = String(forwarded).split(",").map((value) => value.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket.remoteAddress || "unknown";
};
var isRateLimited = (req) => {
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
var authPublicPaths = /* @__PURE__ */ new Set([
  "/api/health",
  "/api/settings/auth-status",
  "/api/settings/setup-password",
  "/api/settings/verify-password",
  "/api/auth/session",
  "/api/auth/logout"
]);
app.use((req, res, next) => {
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
  if (authPublicPaths.has(req.path)) return next();
  if (!isAuthenticated(req)) return res.status(401).json({ success: false, message: "Authentication required" });
  next();
});
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});
var getClientSafeSettings = (settings) => {
  const { passwordVal: _passwordVal, ...safeSettings } = settings;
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
function resolveFilePath(rawPath, fallback = "../private/youtube-cookies.txt") {
  let p = (rawPath || "").trim();
  if (!p) p = fallback;
  if (!import_path5.default.isAbsolute(p)) {
    p = import_path5.default.resolve(ROOT_DIR2, p);
  }
  return p;
}
function saveCookieToFile(cookiesContent, rawPath) {
  if (!cookiesContent) {
    return { success: true, path: "" };
  }
  const resolvedPath = resolveFilePath(rawPath, "../private/youtube-cookies.txt");
  const parentDir = import_path5.default.dirname(resolvedPath);
  try {
    if (!import_fs5.default.existsSync(parentDir)) {
      import_fs5.default.mkdirSync(parentDir, { recursive: true });
    }
    import_fs5.default.writeFileSync(resolvedPath, cookiesContent, "utf-8");
    console.log(`[YouTube Cookies] Successfully saved cookies to ${resolvedPath}`);
    return {
      success: true,
      path: resolvedPath
    };
  } catch (err) {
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
    message: "\u06A9\u0648\u06A9\u06CC\u200C\u0647\u0627 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0630\u062E\u06CC\u0631\u0647 \u0648 \u0641\u0639\u0627\u0644 \u0634\u062F\u0646\u062F."
  });
});
app.post("/api/settings/paths", (req, res) => {
  const { ytdlpPath, ffmpegPath, cookiesPath, tempDirPath, torrentTcpPort, torrentUdpPort } = req.body;
  const db = getMetadata();
  db.settings.ytdlpPath = (ytdlpPath || getDefaultYtdlpPath()).trim();
  db.settings.ffmpegPath = (ffmpegPath || getDefaultFfmpegPath()).trim();
  db.settings.cookiesPath = (cookiesPath || "../private/youtube-cookies.txt").trim();
  db.settings.tempDirPath = (tempDirPath || getDefaultTempDir()).trim();
  resolveAppTempDir(db.settings.tempDirPath);
  if (torrentTcpPort !== void 0) {
    db.settings.torrentTcpPort = Number(torrentTcpPort) || 6950;
  }
  if (torrentUdpPort !== void 0) {
    db.settings.torrentUdpPort = Number(torrentUdpPort) || 6955;
  }
  saveMetadata(db);
  if (db.settings.youtubeCookies) {
    saveCookieToFile(db.settings.youtubeCookies, db.settings.cookiesPath);
  }
  configureTorrentPorts(db.settings.torrentTcpPort, db.settings.torrentUdpPort);
  res.json({
    success: true,
    message: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0645\u0633\u06CC\u0631\u0647\u0627 \u0648 \u067E\u0648\u0631\u062A\u200C\u0647\u0627\u06CC \u062A\u0648\u0631\u0646\u062A \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F\u0646\u062F.",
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
  if (isRateLimited(req)) return res.status(429).json({ success: false, message: "\u062A\u0639\u062F\u0627\u062F \u062A\u0644\u0627\u0634\u200C\u0647\u0627 \u0632\u06CC\u0627\u062F \u0627\u0633\u062A. \u06F1\u06F5 \u062F\u0642\u06CC\u0642\u0647 \u062F\u06CC\u06AF\u0631 \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
  const newPassword = String(req.body?.newPassword || "");
  const db = getMetadata();
  if (db.settings.passwordVal !== "") {
    return res.status(400).json({ success: false, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0642\u0628\u0644\u0627 \u062A\u0646\u0638\u06CC\u0645 \u0634\u062F\u0647 \u0627\u0633\u062A / Password already configured." });
  }
  if (newPassword.length < 8 || newPassword.length > 1024) {
    return res.status(400).json({ success: false, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F8 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F / Password must be at least 8 characters." });
  }
  db.settings.passwordVal = hashPassword(newPassword);
  saveMetadata(db);
  const token = createSession(req, res);
  res.json({ success: true, token, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u0646\u0638\u06CC\u0645 \u0634\u062F / Password configured successfully." });
});
app.post("/api/settings/change-password", (req, res) => {
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  const db = getMetadata();
  const check = verifyPassword(currentPassword, db.settings.passwordVal || "");
  if (!check.valid) return res.status(400).json({ success: false, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0641\u0639\u0644\u06CC \u0646\u0627\u062F\u0631\u0633\u062A \u0627\u0633\u062A." });
  if (newPassword.length < 8 || newPassword.length > 1024) {
    return res.status(400).json({ success: false, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062C\u062F\u06CC\u062F \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F8 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F." });
  }
  db.settings.passwordVal = hashPassword(newPassword);
  saveMetadata(db);
  activeSessions.clear();
  const token = createSession(req, res);
  res.json({ success: true, token, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0628\u0647 \u0631\u0648\u0632 \u0631\u0633\u0627\u0646\u06CC \u0634\u062F." });
});
app.post("/api/settings/verify-password", (req, res) => {
  if (isRateLimited(req)) return res.status(429).json({ success: false, message: "\u062A\u0639\u062F\u0627\u062F \u062A\u0644\u0627\u0634\u200C\u0647\u0627 \u0632\u06CC\u0627\u062F \u0627\u0633\u062A. \u06F1\u06F5 \u062F\u0642\u06CC\u0642\u0647 \u062F\u06CC\u06AF\u0631 \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
  const password = String(req.body?.password || "");
  const db = getMetadata();
  const storedPassword = db.settings.passwordVal || "";
  if (!storedPassword) {
    return res.status(401).json({ success: false, message: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0627\u0628\u062A\u062F\u0627 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0631\u0627 \u062A\u0646\u0638\u06CC\u0645 \u06A9\u0646\u06CC\u062F." });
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
var EXT_TO_MIME_MAP = {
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
var MIME_TO_EXT_MAP = {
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
function getContentTypeForFile(fileName, fileType) {
  const ext = import_path5.default.extname(fileName).toLowerCase().replace(/^\./, "");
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
function classifyFileType(ext, mime) {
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
function formatBytesServer(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(1) + " " + sizes[i];
}
async function testGoogleDrive(cfg, lang = "en") {
  const isEn = lang === "en";
  if (!cfg.gdriveClientId?.trim() || !cfg.gdriveClientSecret?.trim() || !cfg.gdriveRefreshToken?.trim()) {
    throw new Error(
      isEn ? "Please enter Google Drive Client ID, Client Secret, and Refresh Token." : "\u0644\u0637\u0641\u0627\u064B Client ID\u060C Client Secret \u0648 Refresh Token \u06AF\u0648\u06AF\u0644 \u062F\u0631\u0627\u06CC\u0648 \u0631\u0627 \u0628\u0647 \u0637\u0648\u0631 \u06A9\u0627\u0645\u0644 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
    );
  }
  const oauth2Client = new import_googleapis3.google.auth.OAuth2(
    cfg.gdriveClientId.trim(),
    cfg.gdriveClientSecret.trim(),
    "https://developers.google.com/oauthplayground"
  );
  oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
  const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
        const resolvedFolderId = await resolveGoogleDriveFolderId2(drive, cfg.gdriveFolderId);
        try {
          const listRes = await Promise.race([
            drive.files.list({
              q: `'${resolvedFolderId}' in parents and trashed = false`,
              fields: "files(id, name, size)",
              pageSize: 1e3
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Drive list timeout")), 6e3))
          ]);
          if (listRes.data?.files && Array.isArray(listRes.data.files)) {
            folderFileCount = listRes.data.files.length;
            effectiveUsedBytes = listRes.data.files.reduce((sum, f) => sum + parseInt(f.size || "0", 10), 0);
          }
        } catch (lErr) {
        }
        details = isEn ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"} (${folderFileCount} files in "${cfg.gdriveFolderId.trim()}")` : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "\u0646\u0627\u0645\u062D\u062F\u0648\u062F"} (${folderFileCount} \u0641\u0627\u06CC\u0644 \u062F\u0631 \u067E\u0648\u0634\u0647 "${cfg.gdriveFolderId.trim()}")`;
      } catch (fErr) {
        details = isEn ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"}` : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "\u0646\u0627\u0645\u062D\u062F\u0648\u062F"}`;
      }
    } else {
      details = isEn ? `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "Unlimited"}` : `${formatBytesServer(effectiveUsedBytes)} / ${totalBytes > 0 ? formatBytesServer(totalBytes) : "\u0646\u0627\u0645\u062D\u062F\u0648\u062F"}`;
    }
    return {
      service: "gdrive",
      connected: true,
      isEnabled: true,
      accountName: user?.displayName ? `${user.displayName} (${user.emailAddress})` : user?.emailAddress || "Google Drive Connected",
      usedBytes: effectiveUsedBytes,
      totalBytes: totalBytes || 0,
      unlimited: !totalBytes || totalBytes <= 0,
      details: details || (isEn ? "Successfully connected to Google Drive." : "\u0627\u062A\u0635\u0627\u0644 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0628\u0647 Google Drive \u0628\u0631\u0642\u0631\u0627\u0631 \u0634\u062F.")
    };
  } catch (err) {
    console.error("[Google Drive Test Error]", err);
    if (err.message?.includes("invalid_grant") || err.response?.data?.error === "invalid_grant") {
      throw new Error(
        isEn ? "Error invalid_grant: The Refresh Token has expired or is invalid. Please generate a new Refresh Token via Google OAuth Playground, or ensure your Client ID and Client Secret match the ones used during token generation." : "\u062E\u0637\u0627\u06CC invalid_grant: \u062A\u0648\u06A9\u0646 Refresh Token \u0645\u0646\u0642\u0636\u06CC \u06CC\u0627 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0645\u062C\u062F\u062F\u0627\u064B \u0627\u0632 \u0637\u0631\u06CC\u0642 OAuth Playground \u062A\u0648\u06A9\u0646 \u062A\u0627\u0632\u0647 \u062F\u0631\u06CC\u0627\u0641\u062A \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0645\u0637\u0645\u0626\u0646 \u0634\u0648\u06CC\u062F Client ID \u0648 Client Secret \u062F\u0642\u06CC\u0642\u0627\u064B \u0647\u0645\u0627\u0646 \u0645\u0642\u0627\u062F\u06CC\u0631\u06CC \u0627\u0633\u062A \u06A9\u0647 \u062F\u0631 \u0633\u0627\u062E\u062A \u062A\u0648\u06A9\u0646 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A."
      );
    }
    throw err;
  }
}
async function testBackblaze(cfg, lang = "en") {
  const isEn = lang === "en";
  if (!cfg.backblazeKeyId?.trim() || !cfg.backblazeAppKey?.trim() || !cfg.backblazeBucketName?.trim()) {
    throw new Error(
      isEn ? "Please enter Key ID, Application Key, and Bucket Name." : "\u0644\u0637\u0641\u0627\u064B Key ID (\u06CC\u0627 keyID)\u060C Application Key \u0648 \u0646\u0627\u0645 \u0628\u0627\u06A9\u062A (Bucket Name) \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
    );
  }
  let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
  endpoint = endpoint.replace(/^https?:\/\//, "");
  const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  const region = regionMatch ? regionMatch[1] : "us-west-004";
  const s3 = new import_client_s33.S3Client({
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
  let continuationToken = void 0;
  while (isTruncated) {
    const listRes = await s3.send(new import_client_s33.ListObjectsV2Command({
      Bucket: cfg.backblazeBucketName.trim(),
      MaxKeys: 1e3,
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
  const freeTierBytes = 10 * 1024 * 1024 * 1024;
  const totalBytes = Math.max(freeTierBytes, usedBytes);
  return {
    service: "backblaze",
    connected: true,
    isEnabled: true,
    accountName: `Bucket: ${cfg.backblazeBucketName.trim()}`,
    usedBytes,
    totalBytes: freeTierBytes,
    unlimited: false,
    details: isEn ? `Connected to Backblaze B2 (S3) \u2022 Region: ${region} \u2022 ${fileCount} objects in bucket.` : `\u0627\u062A\u0635\u0627\u0644 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0628\u0647 S3 Backblaze B2 \u0628\u0631\u0642\u0631\u0627\u0631 \u0634\u062F \u2022 \u0645\u0646\u0637\u0642\u0647: ${region} \u2022 \u062A\u0639\u062F\u0627\u062F ${fileCount} \u0641\u0627\u06CC\u0644 \u062F\u0631 \u0628\u0627\u06A9\u062A.`
  };
}
async function testKoofr(cfg, lang = "en") {
  const isEn = lang === "en";
  const username = cfg.koofrUsername?.trim();
  const password = (cfg.koofrAppPassword || cfg.koofrPassword)?.trim();
  const endpoint = (cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  if (!username || !password) {
    throw new Error(
      isEn ? "Please enter your Koofr username and App Password." : "\u0644\u0637\u0641\u0627\u064B \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC (\u0627\u06CC\u0645\u06CC\u0644) \u0648 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u067E\u0644\u06CC\u06A9\u06CC\u0634\u0646 Koofr \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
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
        isEn ? "Invalid Koofr credentials. (HTTP 401 Unauthorized)" : "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A Koofr \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A (\u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F1 \u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632)."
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
  const totalBytes = usedBytes + availableBytes > 0 ? usedBytes + availableBytes : 10 * 1024 * 1024 * 1024;
  const usagePercent = totalBytes > 0 ? Math.min(100, Math.round(usedBytes / totalBytes * 100)) : 0;
  return {
    service: "koofr",
    connected: true,
    isEnabled: true,
    accountName: username,
    usedBytes,
    totalBytes,
    usagePercent,
    unlimited: false,
    details: isEn ? `Connected as ${username} \u2022 Used: ${formatBytesServer(usedBytes)} / ${formatBytesServer(totalBytes)} (${usagePercent}%) \u2022 WebDAV` : `\u0645\u062A\u0635\u0644 \u0628\u0647 \u0639\u0646\u0648\u0627\u0646 ${username} \u2022 \u0645\u0635\u0631\u0641: ${formatBytesServer(usedBytes)} \u0627\u0632 ${formatBytesServer(totalBytes)} (${usagePercent}%) \u2022 \u067E\u0631\u0648\u062A\u06A9\u0644 WebDAV`
  };
}
async function testGitHub(cfg, mode, lang = "en") {
  const isEn = lang === "en";
  const token = (mode === "public" ? cfg.githubPublicToken?.trim() : cfg.githubPrivateToken?.trim()) || cfg.githubToken?.trim();
  const repo = (mode === "public" ? cfg.githubPublicRepo?.trim() : cfg.githubPrivateRepo?.trim()) || cfg.githubRepo?.trim();
  const releaseTag = ((mode === "public" ? cfg.githubPublicReleaseTag?.trim() : cfg.githubPrivateReleaseTag?.trim()) || cfg.githubReleaseTag?.trim() || "storage-v1").trim();
  if (!token || !repo) {
    throw new Error(
      isEn ? `Please enter GitHub ${mode === "public" ? "Public" : "Private"} Personal Access Token (PAT) and Repository (owner/repo).` : `\u0644\u0637\u0641\u0627\u064B Personal Access Token (PAT) \u0648 \u0646\u0627\u0645 \u0645\u062E\u0632\u0646 (owner/repo) \u0631\u0627 \u0628\u0631\u0627\u06CC \u06AF\u06CC\u062A\u200C\u0647\u0627\u0628 ${mode === "public" ? "\u0639\u0645\u0648\u0645\u06CC (Public)" : "\u062E\u0635\u0648\u0635\u06CC (Private)"} \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.`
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
      throw new Error(isEn ? "Invalid GitHub Personal Access Token (HTTP 401)." : "\u062A\u0648\u06A9\u0646 GitHub Personal Access Token \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A (\u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F1).");
    }
    if (repoRes.status === 404) {
      throw new Error(isEn ? `Repository "${cleanRepo}" not found or token has no access.` : `\u0645\u062E\u0632\u0646 "${cleanRepo}" \u06CC\u0627\u0641\u062A \u0646\u0634\u062F \u06CC\u0627 \u062A\u0648\u06A9\u0646 \u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0622\u0646 \u0631\u0627 \u0646\u062F\u0627\u0631\u062F.`);
    }
    throw new Error(`GitHub API Error: HTTP ${repoRes.status}`);
  }
  const repoData = await repoRes.json();
  const isPrivate = !!repoData.private;
  let releaseData = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(releaseTag)}`, { headers });
  if (relRes.ok) {
    releaseData = await relRes.json();
  } else if (relRes.status === 404) {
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
    } catch (e) {
    }
  }
  const assetCount = releaseData?.assets?.length || 0;
  const assetBytes = (releaseData?.assets || []).reduce((acc, a) => acc + (a.size || 0), 0);
  return {
    service: mode === "public" ? "github_public" : "github_private",
    connected: true,
    isEnabled: true,
    accountName: `GitHub: ${cleanRepo} (${isPrivate ? "Private" : "Public"})`,
    usedBytes: assetBytes,
    totalBytes: 0,
    unlimited: true,
    details: isEn ? `Release: "${releaseTag}" \u2022 ${assetCount} assets \u2022 ${isPrivate ? "Private Proxy Stream" : "Public Direct CDN"}` : `\u0631\u06CC\u0644\u06CC\u0632: "${releaseTag}" \u2022 \u062A\u0639\u062F\u0627\u062F ${assetCount} \u0641\u0627\u06CC\u0644 \u2022 ${isPrivate ? "\u0627\u0633\u062A\u0631\u06CC\u0645 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0627\u0645\u0646" : "\u0644\u06CC\u0646\u06A9 \u0645\u0633\u062A\u0642\u06CC\u0645 CDN"}`
  };
}
async function testHuggingFace(cfg, mode, lang = "en") {
  const isEn = lang === "en";
  const token = (mode === "public" ? cfg.huggingfacePublicToken?.trim() : cfg.huggingfacePrivateToken?.trim()) || cfg.huggingfaceToken?.trim();
  const repo = (mode === "public" ? cfg.huggingfacePublicRepo?.trim() : cfg.huggingfacePrivateRepo?.trim()) || cfg.huggingfaceRepo?.trim();
  if (!token || !repo) {
    throw new Error(
      isEn ? `Please enter Hugging Face ${mode === "public" ? "Public" : "Private"} Write Token and Dataset Name (username/dataset).` : `\u0644\u0637\u0641\u0627\u064B Access Token (\u062F\u0627\u0631\u0627\u06CC \u062F\u0633\u062A\u0631\u0633\u06CC Write) \u0648 \u0646\u0627\u0645 \u062F\u06CC\u062A\u0627\u0633\u062A (username/dataset) \u0631\u0627 \u0628\u0631\u0627\u06CC \u0647\u0627\u06AF\u06CC\u0646\u06AF\u200C\u0641\u06CC\u0633 ${mode === "public" ? "\u0639\u0645\u0648\u0645\u06CC (Public)" : "\u062E\u0635\u0648\u0635\u06CC (Private)"} \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.`
    );
  }
  const { repoId: cleanRepo, repoType: initialType } = normalizeHuggingFaceRepo(repo, cfg.huggingfaceRepoType);
  const headers = {
    Authorization: `Bearer ${token}`,
    "User-Agent": "PersonalFileManager/2.1.0"
  };
  const candidateTypes = Array.from(/* @__PURE__ */ new Set([initialType, "dataset", "model", "space"]));
  let hfRes = null;
  for (const rType of candidateTypes) {
    const endpointType = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
    const attempt = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}`, { headers });
    hfRes = attempt;
    if (attempt.ok || attempt.status === 401 || attempt.status === 403) break;
  }
  if (!hfRes || !hfRes.ok) {
    if (hfRes?.status === 401 || hfRes?.status === 403) {
      throw new Error(isEn ? "Invalid Hugging Face Token or unauthorized (HTTP 401/403)." : "\u062A\u0648\u06A9\u0646 Hugging Face \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A \u06CC\u0627 \u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A (\u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F1/\u06F4\u06F0\u06F3).");
    }
    if (hfRes?.status === 404 || !hfRes) {
      throw new Error(isEn ? `Dataset "${cleanRepo}" not found. Please create it at huggingface.co/new-dataset` : `\u062F\u06CC\u062A\u0627\u0633\u062A "${cleanRepo}" \u06CC\u0627\u0641\u062A \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u0627\u0628\u062A\u062F\u0627 \u0622\u0646 \u0631\u0627 \u062F\u0631 huggingface.co/new-dataset \u0628\u0633\u0627\u0632\u06CC\u062F.`);
    }
    throw new Error(`Hugging Face API Error: HTTP ${hfRes.status}`);
  }
  const hfData = await hfRes.json();
  const isPrivate = !!hfData.private;
  const author = hfData.author || cleanRepo.split("/")[0];
  return {
    service: mode === "public" ? "huggingface_public" : "huggingface_private",
    connected: true,
    isEnabled: true,
    accountName: `HF: ${cleanRepo} (${isPrivate ? "Private" : "Public"})`,
    usedBytes: 0,
    totalBytes: 0,
    unlimited: true,
    details: isEn ? `Author: ${author} \u2022 Type: ${isPrivate ? "Private Dataset" : "Public Dataset"} \u2022 High Speed CDN` : `\u0645\u0627\u0644\u06A9: ${author} \u2022 \u0648\u0636\u0639\u06CC\u062A: ${isPrivate ? "\u062F\u06CC\u062A\u0627\u0633\u062A \u0627\u062E\u062A\u0635\u0627\u0635\u06CC" : "\u062F\u06CC\u062A\u0627\u0633\u062A \u0639\u0645\u0648\u0645\u06CC"} \u2022 \u067E\u0647\u0646\u0627\u06CC \u0628\u0627\u0646\u062F \u0628\u0627\u0644\u0627 CDN`
  };
}
async function testTelegram(cfg, lang = "en", currentDb) {
  const isEn = lang === "en";
  const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");
  const db = currentDb || getMetadata();
  const telegramFiles = (db.files || []).filter(
    (f) => f.storageTarget === "telegram" || f.storage_provider === "telegram" || f.telegramMessageId || f.storageId === "telegram_default"
  );
  const telegramUsedBytes = telegramFiles.reduce((acc, f) => acc + (f.size || 0), 0);
  if (mode === "bot") {
    if (!cfg.telegramBotToken?.trim()) {
      throw new Error(isEn ? "Please enter Telegram Bot Token." : "\u0644\u0637\u0641\u0627\u064B \u062A\u0648\u06A9\u0646 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 (Bot Token) \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.");
    }
    const meRes = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/getMe`);
    const meData = await meRes.json();
    if (!meData.ok) {
      throw new Error(meData.description || (isEn ? "Invalid Telegram Bot Token." : "\u062A\u0648\u06A9\u0646 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A."));
    }
    const botUser = meData.result;
    let chatDetails = isEn ? "Bot active" : "\u0631\u0628\u0627\u062A \u0641\u0639\u0627\u0644 \u0627\u0633\u062A";
    if (cfg.telegramChatId?.trim()) {
      try {
        const chatRes = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken.trim()}/getChat?chat_id=${encodeURIComponent(cfg.telegramChatId.trim())}`);
        const chatData = await chatRes.json();
        if (chatData.ok) {
          const chatTitle = chatData.result.title || chatData.result.username || cfg.telegramChatId;
          chatDetails = isEn ? `Destination: "${chatTitle}"` : `\u06A9\u0627\u0646\u0627\u0644/\u06AF\u0631\u0648\u0647 \u0645\u0642\u0635\u062F: "${chatTitle}"`;
        }
      } catch (e) {
      }
    }
    return {
      service: "telegram",
      connected: true,
      isEnabled: true,
      accountName: `@${botUser.username} (${botUser.first_name || "Bot"})`,
      usedBytes: telegramUsedBytes,
      remoteUploadedBytes: telegramUsedBytes,
      totalBytes: 0,
      unlimited: true,
      details: isEn ? `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} files) \u2022 ${chatDetails}` : `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} \u0641\u0627\u06CC\u0644) \u2022 ${chatDetails}`
    };
  } else {
    if (!cfg.telegramSessionString?.trim()) {
      throw new Error(
        isEn ? "Please log in via phone number or enter Session String." : "\u0644\u0637\u0641\u0627\u064B \u0627\u0628\u062A\u062F\u0627 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u062F\u06A9\u0645\u0647 \xAB\u0648\u0631\u0648\u062F \u0628\u0627 \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644\xBB\u060C \u0646\u0634\u0633\u062A \u062E\u0648\u062F \u0631\u0627 \u0645\u062A\u0635\u0644 \u0646\u0645\u0627\u06CC\u06CC\u062F \u06CC\u0627 Session String \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
      );
    }
    return {
      service: "telegram",
      connected: true,
      isEnabled: true,
      accountName: isEn ? `Telegram MTProto (API ID: ${cfg.telegramApiId || "Verified"})` : `\u0627\u06A9\u0627\u0646\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 (API ID: ${cfg.telegramApiId || "\u062A\u0627\u06CC\u06CC\u062F \u0634\u062F\u0647"})`,
      usedBytes: telegramUsedBytes,
      remoteUploadedBytes: telegramUsedBytes,
      totalBytes: 0,
      unlimited: true,
      details: isEn ? `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} files)` : `${formatBytesServer(telegramUsedBytes)} (${telegramFiles.length} \u0641\u0627\u06CC\u0644)`
    };
  }
}
async function calculateAllCloudQuotas(db, lang = "en", force = false) {
  const cfg = db.settings?.cloud || {};
  const currentLang = lang || db.settings?.language || "en";
  const result = {};
  if (cfg.gdriveEnabled && cfg.gdriveClientId?.trim() && cfg.gdriveClientSecret?.trim() && cfg.gdriveRefreshToken?.trim()) {
    try {
      result.gdrive = await testGoogleDrive(cfg, currentLang);
    } catch (err) {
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
  if (cfg.backblazeEnabled && cfg.backblazeKeyId?.trim() && cfg.backblazeAppKey?.trim() && cfg.backblazeBucketName?.trim()) {
    try {
      result.backblaze = await testBackblaze(cfg, currentLang);
    } catch (err) {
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
  const hasTgCreds = cfg.telegramMode === "user" && cfg.telegramSessionString?.trim() || cfg.telegramMode !== "user" && cfg.telegramBotToken?.trim();
  if (cfg.telegramEnabled && hasTgCreds) {
    try {
      result.telegram = await testTelegram(cfg, currentLang, db);
    } catch (err) {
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
  if (cfg.koofrEnabled && cfg.koofrUsername?.trim() && (cfg.koofrAppPassword?.trim() || cfg.koofrPassword?.trim())) {
    try {
      result.koofr = await testKoofr(cfg, currentLang);
    } catch (err) {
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
  const hasGhPub = (cfg.githubPublicToken?.trim() || cfg.githubToken?.trim()) && (cfg.githubPublicRepo?.trim() || cfg.githubRepo?.trim());
  if (cfg.githubPublicEnabled && hasGhPub) {
    try {
      result.github_public = await testGitHub(cfg, "public", currentLang);
    } catch (err) {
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
  const hasGhPriv = cfg.githubPrivateToken?.trim() && cfg.githubPrivateRepo?.trim();
  if (cfg.githubPrivateEnabled && hasGhPriv) {
    try {
      result.github_private = await testGitHub(cfg, "private", currentLang);
    } catch (err) {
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
  const hasHfPub = (cfg.huggingfacePublicToken?.trim() || cfg.huggingfaceToken?.trim()) && (cfg.huggingfacePublicRepo?.trim() || cfg.huggingfaceRepo?.trim());
  if (cfg.huggingfacePublicEnabled && hasHfPub) {
    try {
      result.huggingface_public = await testHuggingFace(cfg, "public", currentLang);
    } catch (err) {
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
  const hasHfPriv = cfg.huggingfacePrivateToken?.trim() && cfg.huggingfacePrivateRepo?.trim();
  if (cfg.huggingfacePrivateEnabled && hasHfPriv) {
    try {
      result.huggingface_private = await testHuggingFace(cfg, "private", currentLang);
    } catch (err) {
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
async function resolveGoogleDriveFolderId2(drive, folderInput) {
  if (!folderInput || !folderInput.trim() || folderInput.trim().toLowerCase() === "root") {
    return "root";
  }
  const input = folderInput.trim();
  try {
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
    }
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
  } catch (err) {
    console.error(`[GDrive Folder Resolver Error] Could not resolve folder "${input}", using root fallback:`, err);
    return "root";
  }
}
async function deleteFromCloudStorage(file, cfg) {
  const target = file.storageTarget || file.storage_provider;
  if (!target || target === "local") {
    if (!file.telegramMessageId && !file.filePath?.startsWith("telegram_") && !file.cloudRef?.startsWith("telegram_") && !file.storageId) {
      return { success: true };
    }
  }
  console.log(`[Cloud Delete Sync] Initiating deletion of "${file.name}" (id: ${file.id}, target: ${target}, storageId: ${file.storageId})...`);
  try {
    const allDbStorages = await getAllStorages();
    let matchedStorage = null;
    if (file.storageId) {
      matchedStorage = allDbStorages.find((s) => s.id === file.storageId) || null;
    }
    if (!matchedStorage && file.storageTarget) {
      matchedStorage = allDbStorages.find((s) => s.id === file.storageTarget) || null;
    }
    if (!matchedStorage && file.storage_provider) {
      matchedStorage = allDbStorages.find((s) => s.id === file.storage_provider) || null;
    }
    if (!matchedStorage && file.parentId && file.parentId.startsWith("instance-folder-")) {
      const instanceId = file.parentId.replace("instance-folder-", "");
      matchedStorage = allDbStorages.find((s) => s.id === instanceId) || null;
    }
    if (matchedStorage) {
      console.log(`[Cloud Delete Sync] Routing delete to storage instance "${matchedStorage.label}" (${matchedStorage.provider})...`);
      const driverRes = await deleteFromStorageInstance(matchedStorage, file);
      if (driverRes.success) {
        console.log(`[Cloud Delete Sync] Successfully deleted from storage instance "${matchedStorage.label}".`);
      }
      return driverRes;
    }
    const isTelegramFile = target === "telegram" || file.telegramMessageId != null || typeof file.filePath === "string" && file.filePath.startsWith("telegram_") || typeof file.cloudRef === "string" && file.cloudRef.startsWith("telegram_") || typeof file.id === "string" && file.id.startsWith("telegram-mtproto-") || false;
    if (isTelegramFile) {
      console.log(`[Telegram Delete Sync] Processing Telegram file deletion for "${file.name}"...`);
      const tgStorages = allDbStorages.filter((s) => s.provider === "telegram" && s.is_active !== false);
      for (const tgStorage of tgStorages) {
        try {
          await deleteWithTelegram(tgStorage, file);
        } catch (tgErr) {
          console.warn(`[Telegram Delete Sync Warning on ${tgStorage.label}]`, tgErr.message);
        }
      }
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
            const data = await res.json();
            console.log(`[Telegram Delete Sync] Bot API delete response:`, data);
          } catch (botErr) {
            console.warn(`[Telegram Delete Sync Bot Warning]`, botErr.message);
          }
        }
        if (cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
          try {
            console.log(`[Telegram Delete Sync] Deleting message ${msgId} via MTProto (legacy)...`);
            const session = new import_sessions3.StringSession(cfg.telegramSessionString.trim());
            const client = new import_telegram3.TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
            await client.connect();
            try {
              const peer = chatId && chatId.trim() ? chatId.trim() : cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
              await client.deleteMessages(peer, [msgId], { revoke: true });
              console.log(`[Telegram Delete Sync] MTProto deletion completed.`);
            } finally {
              await client.disconnect();
            }
          } catch (mtErr) {
            console.error(`[Telegram Delete Sync MTProto Error]`, mtErr.message || mtErr);
          }
        }
      }
      return { success: true };
    }
    if (target === "gdrive") {
      const fileId = file.cloudFileId || file.cloudRef;
      if (fileId && cfg.gdriveClientId && cfg.gdriveClientSecret && cfg.gdriveRefreshToken) {
        const oauth2Client = new import_googleapis3.google.auth.OAuth2(
          cfg.gdriveClientId.trim(),
          cfg.gdriveClientSecret.trim(),
          "https://developers.google.com/oauthplayground"
        );
        oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
        const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
        const s3 = new import_client_s33.S3Client({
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
          const versionsRes = await s3.send(new import_client_s33.ListObjectVersionsCommand({
            Bucket: cfg.backblazeBucketName.trim(),
            Prefix: key
          }));
          const objectsToDelete = [];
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
            await s3.send(new import_client_s33.DeleteObjectsCommand({
              Bucket: cfg.backblazeBucketName.trim(),
              Delete: {
                Objects: objectsToDelete,
                Quiet: true
              }
            }));
            console.log(`[Backblaze Delete Sync] Successfully permanently purged all versions of "${key}".`);
          } else {
            await s3.send(new import_client_s33.DeleteObjectCommand({
              Bucket: cfg.backblazeBucketName.trim(),
              Key: key
            }));
            console.log(`[Backblaze Delete Sync] Deleted single instance of "${key}" from Backblaze B2.`);
          }
        } catch (versionErr) {
          console.warn(`[Backblaze Delete Sync] Version lookup failed, falling back to simple DeleteObject:`, versionErr.message);
          await s3.send(new import_client_s33.DeleteObjectCommand({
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
  } catch (err) {
    console.error(`[Cloud Delete Sync Error on ${target}]:`, err);
    return { success: false, error: err.message };
  }
}
async function renameFileOnCloudStorage(file, newName, cfg) {
  const target = file.storageTarget || file.storage_provider || (file.filePath?.startsWith("telegram://") ? "telegram" : void 0);
  if (!target || target === "local") return { success: true };
  try {
    if (target === "gdrive") {
      const fileId = file.cloudFileId || file.cloudRef;
      if (fileId && cfg.gdriveClientId && cfg.gdriveClientSecret && cfg.gdriveRefreshToken) {
        const oauth2Client = new import_googleapis3.google.auth.OAuth2(
          cfg.gdriveClientId.trim(),
          cfg.gdriveClientSecret.trim(),
          "https://developers.google.com/oauthplayground"
        );
        oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
        const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
        }).catch((e) => console.warn("[Telegram Rename Caption Non-fatal]", e.message));
      }
      if (msgId && cfg.telegramSessionString && cfg.telegramApiId && cfg.telegramApiHash) {
        try {
          console.log(`[Telegram Rename] Updating message caption for msg ${msgId} to "${newName}" via MTProto...`);
          const session = new import_sessions3.StringSession(cfg.telegramSessionString.trim());
          const client = new import_telegram3.TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
          await client.connect();
          try {
            const peer = chatId && chatId.trim() ? chatId.trim() : cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
            await client.editMessage(peer, {
              message: msgId,
              text: `File: ${newName}`
            });
            console.log(`[Telegram Rename] Successfully updated message caption in Telegram via MTProto.`);
          } finally {
            await client.disconnect();
          }
        } catch (mtErr) {
          console.warn(`[Telegram Rename MTProto Warning]`, mtErr.message || mtErr);
        }
      }
    } else if (target === "backblaze") {
      const oldKey = file.cloudKey || file.name;
      const oldDir = import_path5.default.dirname(oldKey);
      const newKey = oldDir && oldDir !== "." ? `${oldDir}/${newName}` : newName;
      if (cfg.backblazeKeyId && cfg.backblazeAppKey && cfg.backblazeBucketName && oldKey !== newKey) {
        let endpoint = (cfg.backblazeEndpoint || "s3.us-west-004.backblazeb2.com").trim();
        if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
          endpoint = `https://${endpoint}`;
        }
        const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
        const region = regionMatch ? regionMatch[1] : "us-west-004";
        const s3 = new import_client_s33.S3Client({
          endpoint,
          region,
          credentials: {
            accessKeyId: cfg.backblazeKeyId.trim(),
            secretAccessKey: cfg.backblazeAppKey.trim()
          },
          forcePathStyle: true
        });
        console.log(`[Backblaze Rename] Copying "${oldKey}" to "${newKey}"...`);
        await s3.send(new import_client_s33.CopyObjectCommand({
          Bucket: cfg.backblazeBucketName.trim(),
          CopySource: `${cfg.backblazeBucketName.trim()}/${encodeURIComponent(oldKey)}`,
          Key: newKey
        }));
        await s3.send(new import_client_s33.DeleteObjectCommand({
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
  } catch (err) {
    console.error(`[Cloud Rename Error on ${target}]:`, err);
    return { success: false, error: err.message };
  }
}
function createTrackedUploadStream(input, totalBytes, onProgress) {
  const source = typeof input === "string" ? import_fs5.default.createReadStream(input, { highWaterMark: 64 * 1024 }) : Buffer.isBuffer(input) ? import_stream2.Readable.from([input]) : input;
  let loaded = 0;
  const tracker = new import_stream2.Transform({
    transform(chunk, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      loaded += buffer.length;
      if (onProgress) {
        onProgress(totalBytes > 0 ? Math.min(loaded, totalBytes) : loaded, totalBytes > 0 ? totalBytes : 0);
      }
      callback(null, buffer);
    }
  });
  source.on("error", (error) => tracker.destroy(error));
  return source.pipe(tracker);
}
async function ensureKnownUploadSize(input, suppliedTotal) {
  if (typeof input === "string") return { input, totalBytes: suppliedTotal || import_fs5.default.statSync(input).size };
  if (Buffer.isBuffer(input)) return { input, totalBytes: suppliedTotal || input.length };
  if (suppliedTotal && suppliedTotal > 0) return { input, totalBytes: suppliedTotal };
  const chunks = [];
  for await (const chunk of input) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const buffer = Buffer.concat(chunks);
  return { input: buffer, totalBytes: buffer.length };
}
async function uploadToKoofr(input, filename, mimeType, cfg, totalBytes, onProgress) {
  const username = cfg.koofrUsername?.trim();
  const password = (cfg.koofrAppPassword || cfg.koofrPassword)?.trim();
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
  const encodedPath = targetPath.split("/").map((seg) => encodeURIComponent(seg)).join("/");
  const uploadUrl = `${endpoint}/${encodedPath}`;
  console.log(`[Koofr Upload] Uploading "${filename}" (${contentLength} bytes) to ${uploadUrl}...`);
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: authHeader,
      "Content-Type": mimeType || getContentTypeForFile(filename) || "application/octet-stream",
      ...contentLength > 0 ? { "Content-Length": contentLength.toString() } : {},
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: bodyStream,
    duplex: "half"
  });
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
async function uploadToGitHub(input, filename, mimeType, cfg, mode, totalBytes, onProgress) {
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
  let releaseId = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(tag)}`, { headers: ghHeaders });
  if (relRes.ok) {
    const relData = await relRes.json();
    releaseId = relData.id;
  } else {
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
    const createData = await createRes.json();
    releaseId = createData.id;
  }
  const normalized = await ensureKnownUploadSize(input, totalBytes);
  const contentLength = normalized.totalBytes;
  try {
    const assetsRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/${releaseId}/assets`, { headers: ghHeaders });
    if (assetsRes.ok) {
      const assets = await assetsRes.json();
      const existing = assets.find((a) => a.name === filename);
      if (existing) {
        console.log(`[GitHub Upload] Deleting older asset with same name: ${existing.id}...`);
        await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${existing.id}`, {
          method: "DELETE",
          headers: ghHeaders
        });
      }
    }
  } catch (e) {
  }
  const uploadEndpoint = `https://uploads.github.com/repos/${cleanRepo}/releases/${releaseId}/assets?name=${encodeURIComponent(filename)}`;
  console.log(`[GitHub Upload] Uploading asset "${filename}" (${contentLength} bytes) to GitHub release ${releaseId}...`);
  const uploadBody = createTrackedUploadStream(normalized.input, contentLength, onProgress);
  const uploadRes = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || getContentTypeForFile(filename) || "application/octet-stream",
      ...contentLength > 0 ? { "Content-Length": contentLength.toString() } : {},
      "User-Agent": "PersonalFileManager/2.1.0"
    },
    body: uploadBody,
    duplex: "half"
  });
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`GitHub asset upload failed (HTTP ${uploadRes.status}): ${errText}`);
  }
  const assetData = await uploadRes.json();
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
async function uploadToHuggingFace(input, filename, mimeType, cfg, mode, totalBytes, onProgress) {
  const token = (mode === "public" ? cfg.huggingfacePublicToken?.trim() : cfg.huggingfacePrivateToken?.trim()) || cfg.huggingfaceToken?.trim();
  const repo = (mode === "public" ? cfg.huggingfacePublicRepo?.trim() : cfg.huggingfacePrivateRepo?.trim()) || cfg.huggingfaceRepo?.trim();
  if (!token || !repo) {
    throw new Error(`Hugging Face ${mode === "public" ? "Public" : "Private"} credentials (Token, Repo) are missing.`);
  }
  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo);
  let bodyBuffer;
  if (typeof input === "string") {
    bodyBuffer = import_fs5.default.readFileSync(input);
  } else if (Buffer.isBuffer(input)) {
    bodyBuffer = input;
  } else {
    const chunks = [];
    for await (const chunk of input) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    bodyBuffer = Buffer.concat(chunks);
  }
  const contentLength = bodyBuffer.length || totalBytes || 0;
  onProgress?.(0, contentLength);
  console.log(`[Hugging Face Upload] Uploading "${filename}" (${contentLength} bytes) to Hugging Face ${repoType} "${cleanRepo}" via @huggingface/hub...`);
  const trackedFetch = createHuggingFaceTrackedFetch(contentLength, onProgress);
  try {
    await (0, import_hub2.uploadFile)({
      repo: {
        type: repoType,
        name: cleanRepo
      },
      accessToken: token,
      file: {
        path: filename,
        content: new Blob([bodyBuffer])
      },
      commitTitle: `Upload ${filename}`,
      commitDescription: `Uploaded via Personal File Manager`,
      fetch: trackedFetch
    });
    if (contentLength > 0) {
      onProgress?.(contentLength, contentLength);
    }
  } catch (err) {
    console.error("[Hugging Face Upload Error]", err);
    throw new Error(`Hugging Face upload failed: ${err?.message || String(err)}`);
  }
  const encodedPath = filename.split("/").map((seg) => encodeURIComponent(seg)).join("/");
  const directCdnUrl = repoType === "model" ? `https://huggingface.co/${cleanRepo}/resolve/main/${encodedPath}` : repoType === "space" ? `https://huggingface.co/spaces/${cleanRepo}/resolve/main/${encodedPath}` : `https://huggingface.co/datasets/${cleanRepo}/resolve/main/${encodedPath}`;
  console.log(`[Hugging Face Upload] Success! CDN URL: ${directCdnUrl}`);
  return {
    success: true,
    cloudRef: directCdnUrl,
    cloudFileId: filename,
    cloudIdentifier: cleanRepo,
    cloudKey: filename
  };
}
async function streamToCloudStorage(inputStream, filename, mimeType, totalBytes, target, cfg, onProgress, customFolderId, customCaption) {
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
      const oauth2Client = new import_googleapis3.google.auth.OAuth2(
        cfg.gdriveClientId.trim(),
        cfg.gdriveClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
      const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
      let targetParentId = "root";
      if (customFolderId && customFolderId.startsWith("gdrive-folder-")) {
        targetParentId = customFolderId.replace("gdrive-folder-", "");
      } else if (customFolderId && customFolderId !== "null" && customFolderId !== "root") {
        targetParentId = customFolderId;
      } else if (cfg.gdriveFolderId?.trim()) {
        targetParentId = await resolveGoogleDriveFolderId2(drive, cfg.gdriveFolderId);
      }
      const fileMetadata = {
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
        cloudRef: res.data.id || void 0,
        cloudFileId: res.data.id || void 0,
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
      const s3 = new import_client_s33.S3Client({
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
      const parallelUpload = new import_lib_storage2.Upload({
        client: s3,
        params: {
          Bucket: cfg.backblazeBucketName.trim(),
          Key: b2Key,
          Body: inputStream,
          ContentType: mimeType || getContentTypeForFile(filename)
        }
      });
      parallelUpload.on("httpUploadProgress", (progress) => {
        if (progress.loaded !== void 0 && onProgress) {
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
    } else if (target === "github_public" || target === "github" && !cfg.githubIsPrivate) {
      return await uploadToGitHub(inputStream, filename, mimeType, cfg, "public", totalBytes, onProgress);
    } else if (target === "github_private" || target === "github" && cfg.githubIsPrivate) {
      return await uploadToGitHub(inputStream, filename, mimeType, cfg, "private", totalBytes, onProgress);
    } else if (target === "huggingface_public" || target === "huggingface" && !cfg.huggingfaceIsPrivate) {
      return await uploadToHuggingFace(inputStream, filename, mimeType, cfg, "public", totalBytes, onProgress);
    } else if (target === "huggingface_private" || target === "huggingface" && cfg.huggingfaceIsPrivate) {
      return await uploadToHuggingFace(inputStream, filename, mimeType, cfg, "private", totalBytes, onProgress);
    } else if (target === "telegram") {
      const mode = cfg.telegramMode || (cfg.telegramBotToken ? "bot" : "user");
      const captionText = customCaption && customCaption.trim() ? customCaption.trim() : filename;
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
        console.log(`[Telegram Stream] Uploading "${filename}" via MTProto user session to peer "${cfg.telegramChatId || "me"}"...`);
        const tempFolder = import_path5.default.join(UPLOADS_DIR2, `tg_stream_${Date.now()}_${Math.round(Math.random() * 1e4)}`);
        if (!import_fs5.default.existsSync(tempFolder)) {
          import_fs5.default.mkdirSync(tempFolder, { recursive: true });
        }
        const tempPath = import_path5.default.join(tempFolder, filename);
        const fileWriteStream = import_fs5.default.createWriteStream(tempPath);
        await new Promise((resolve, reject) => {
          inputStream.pipe(fileWriteStream);
          fileWriteStream.on("finish", () => resolve());
          fileWriteStream.on("error", (err) => reject(err));
          inputStream.on("error", (err) => reject(err));
        });
        const tempFileSize = import_fs5.default.existsSync(tempPath) ? import_fs5.default.statSync(tempPath).size : totalBytes;
        const session = new import_sessions3.StringSession(cfg.telegramSessionString.trim());
        const client = new import_telegram3.TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
        await client.connect();
        let msgId;
        const peer = cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
        try {
          const resultMsg = await client.sendFile(peer, {
            file: tempPath,
            caption: captionText,
            progressCallback: (progress) => {
              if (onProgress && tempFileSize > 0) {
                onProgress(Math.round(progress * tempFileSize), tempFileSize);
              }
            }
          });
          if (onProgress && tempFileSize > 0) {
            onProgress(tempFileSize, tempFileSize);
          }
          msgId = resultMsg?.id;
        } finally {
          try {
            await Promise.race([
              client.disconnect(),
              new Promise((resolve) => setTimeout(resolve, 1500))
            ]);
          } catch (dcErr) {
          }
        }
        if (import_fs5.default.existsSync(tempPath)) {
          try {
            import_fs5.default.unlinkSync(tempPath);
          } catch (e) {
          }
        }
        if (import_fs5.default.existsSync(tempFolder)) {
          try {
            import_fs5.default.rmdirSync(tempFolder);
          } catch (e) {
          }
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
          cfg.telegramMode === "user" ? "Telegram User Account credentials (Session String, API ID, API Hash) are missing." : "Telegram Bot Token or Chat ID is missing."
        );
      }
    }
  } catch (err) {
    console.error(`[Cloud Stream Error to ${target}]:`, err);
    return { success: false, error: err.message || "Cloud stream upload failed" };
  }
  return { success: true };
}
async function forwardToCloudStorage(filePath, filename, mimeType, target, cfg, customFolderId, onProgress, customCaption) {
  if (!target || target === "local") {
    return { success: true, cloudRef: "local" };
  }
  const dbStorage = await getStorageById(target);
  if (dbStorage) {
    const stats = import_fs5.default.existsSync(filePath) ? import_fs5.default.statSync(filePath) : null;
    const totalSize = stats ? stats.size : 0;
    return await uploadToStorageInstance(
      dbStorage.id,
      filePath,
      filename,
      mimeType,
      totalSize,
      onProgress,
      customCaption
    );
  }
  console.log(`[Cloud Forwarder] Starting transfer of "${filename}" to destination: ${target}`);
  const resolvedMime = mimeType && mimeType.includes("/") ? mimeType : getContentTypeForFile(filename);
  const totalFileSize = import_fs5.default.existsSync(filePath) ? import_fs5.default.statSync(filePath).size : 0;
  const captionText = customCaption && customCaption.trim() ? customCaption.trim() : filename;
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
        let cleanTempDir = null;
        if (import_path5.default.basename(filePath) !== filename) {
          cleanTempDir = import_path5.default.join(UPLOADS_DIR2, `tg_up_${Date.now()}_${Math.round(Math.random() * 1e4)}`);
          import_fs5.default.mkdirSync(cleanTempDir, { recursive: true });
          uploadTargetFile = import_path5.default.join(cleanTempDir, filename);
          try {
            import_fs5.default.copyFileSync(filePath, uploadTargetFile);
          } catch (e) {
            uploadTargetFile = filePath;
          }
        }
        const session = new import_sessions3.StringSession(cfg.telegramSessionString.trim());
        const client = new import_telegram3.TelegramClient(session, parseInt(cfg.telegramApiId.trim(), 10), cfg.telegramApiHash.trim(), { connectionRetries: 3 });
        await client.connect();
        let msgId;
        const peer = cfg.telegramChatId ? cfg.telegramChatId.trim() : "me";
        try {
          const resultMsg = await client.sendFile(peer, {
            file: uploadTargetFile,
            caption: captionText,
            progressCallback: (progress) => {
              if (onProgress && totalFileSize > 0) {
                onProgress(Math.round(progress * totalFileSize), totalFileSize);
              }
            }
          });
          if (onProgress && totalFileSize > 0) {
            onProgress(totalFileSize, totalFileSize);
          }
          msgId = resultMsg?.id;
        } finally {
          try {
            await Promise.race([
              client.disconnect(),
              new Promise((resolve) => setTimeout(resolve, 1500))
            ]);
          } catch (dcErr) {
          }
        }
        if (cleanTempDir && import_fs5.default.existsSync(uploadTargetFile)) {
          try {
            import_fs5.default.unlinkSync(uploadTargetFile);
          } catch (e) {
          }
        }
        if (cleanTempDir && import_fs5.default.existsSync(cleanTempDir)) {
          try {
            import_fs5.default.rmdirSync(cleanTempDir);
          } catch (e) {
          }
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
      const oauth2Client = new import_googleapis3.google.auth.OAuth2(
        cfg.gdriveClientId.trim(),
        cfg.gdriveClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
      const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
      let targetParentId = "root";
      if (customFolderId && customFolderId.startsWith("gdrive-folder-")) {
        targetParentId = customFolderId.replace("gdrive-folder-", "");
      } else if (customFolderId && customFolderId !== "null" && customFolderId !== "root") {
        targetParentId = customFolderId;
      } else if (cfg.gdriveFolderId?.trim()) {
        targetParentId = await resolveGoogleDriveFolderId2(drive, cfg.gdriveFolderId);
      }
      const fileMetadata = {
        name: filename,
        parents: [targetParentId]
      };
      let sentBytes = 0;
      const trackedStream = new import_stream2.PassThrough();
      const readStream = import_fs5.default.createReadStream(filePath);
      readStream.on("data", (chunk) => {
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
        media,
        fields: "id, name, parents, webViewLink, size"
      });
      if (onProgress && totalFileSize > 0) {
        onProgress(totalFileSize, totalFileSize);
      }
      console.log(`[GDrive Cloud] Google Drive API response_data:`, JSON.stringify(res.data, null, 2));
      return {
        success: true,
        cloudRef: res.data.id || void 0,
        cloudFileId: res.data.id || void 0,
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
      const s3 = new import_client_s33.S3Client({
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
      const fileStream = import_fs5.default.createReadStream(filePath);
      const parallelUpload = new import_lib_storage2.Upload({
        client: s3,
        params: {
          Bucket: cfg.backblazeBucketName.trim(),
          Key: b2Key,
          Body: fileStream,
          ContentType: resolvedMime || "application/octet-stream"
        }
      });
      parallelUpload.on("httpUploadProgress", (p) => {
        if (p.loaded !== void 0 && onProgress) {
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
    } else if (target === "github_public" || target === "github" && !cfg.githubIsPrivate) {
      return await uploadToGitHub(filePath, filename, resolvedMime, cfg, "public", totalFileSize, onProgress);
    } else if (target === "github_private" || target === "github" && cfg.githubIsPrivate) {
      return await uploadToGitHub(filePath, filename, resolvedMime, cfg, "private", totalFileSize, onProgress);
    } else if (target === "huggingface_public" || target === "huggingface" && !cfg.huggingfaceIsPrivate) {
      return await uploadToHuggingFace(filePath, filename, resolvedMime, cfg, "public", totalFileSize, onProgress);
    } else if (target === "huggingface_private" || target === "huggingface" && cfg.huggingfaceIsPrivate) {
      return await uploadToHuggingFace(filePath, filename, resolvedMime, cfg, "private", totalFileSize, onProgress);
    }
  } catch (err) {
    console.error(`[Cloud Upload Error to ${target}]:`, err);
    return { success: false, error: err.message || "Cloud upload failed" };
  }
  return { success: true };
}
app.get("/api/cloud/quotas", async (req, res) => {
  try {
    const db = getMetadata();
    const shouldRefresh = req.query.refresh === "true" || req.query.refresh === "1";
    const lang = req.query.lang || db.settings?.language || "en";
    if (shouldRefresh || !db.settings.cloudQuotas) {
      const liveQuotas = await calculateAllCloudQuotas(db, lang, true);
      db.settings.cloudQuotas = liveQuotas;
      saveMetadata(db);
      return res.json({ success: true, quotas: liveQuotas });
    }
    res.json({ success: true, quotas: db.settings.cloudQuotas || {} });
  } catch (err) {
    console.error("[Get Cloud Quotas Error]", err);
    res.status(500).json({ success: false, message: err.message || "Failed to fetch cloud quotas" });
  }
});
app.post("/api/settings/cloud", async (req, res) => {
  const db = getMetadata();
  db.settings.cloud = {
    ...db.settings.cloud || {},
    ...req.body
  };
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
  const activeConfig = { ...db.settings.cloud || {}, ...incomingConfig || {} };
  const currentLang = lang || "en";
  console.log(`[Cloud Test] Testing service: ${service} (lang: ${currentLang})`);
  try {
    let quotaResult = null;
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
    db.settings.cloudQuotas = {
      ...db.settings.cloudQuotas || {},
      [service]: quotaResult
    };
    saveMetadata(db);
    res.json({ success: true, quota: quotaResult });
  } catch (err) {
    console.error(`[Cloud Test Error] Service ${service} failed:`, err);
    res.json({
      success: false,
      message: err.message || (currentLang === "en" ? "Failed to connect to cloud service. Please verify your credentials." : "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u0633\u0631\u0648\u06CC\u0633 \u0627\u0628\u0631\u06CC. \u0644\u0637\u0641\u0627\u064B \u0645\u0642\u0627\u062F\u06CC\u0631 \u0648\u0627\u0631\u062F \u0634\u062F\u0647 \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F.")
    });
  }
});
app.get("/api/storages", async (req, res) => {
  try {
    const storages = await getAllStorages();
    res.json({ success: true, storages });
  } catch (err) {
    console.error("[Get Storages Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});
app.get("/api/storages/:id", async (req, res) => {
  try {
    const storage2 = await getStorageById(req.params.id);
    if (!storage2) return res.status(404).json({ success: false, message: "Storage instance not found" });
    res.json({ success: true, storage: storage2 });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.post("/api/storages", async (req, res) => {
  try {
    const { id, provider, label, credentials, is_private, is_active } = req.body;
    if (!provider || !label) {
      return res.status(400).json({ success: false, message: "Provider and label are required" });
    }
    const isActive = is_active !== false;
    const saved = await saveStorage({ id, provider, label, credentials, is_private, is_active: isActive });
    const providerDisplayNames = {
      telegram: "Telegram Cloud",
      gdrive: "Google Drive",
      koofr: "Koofr WebDAV",
      github: "GitHub Releases",
      huggingface: "Hugging Face Datasets",
      backblaze: "Backblaze B2",
      local: "Local Storage"
    };
    const providerColors = {
      telegram: "sky",
      gdrive: "emerald",
      backblaze: "red",
      github: "violet",
      huggingface: "amber",
      koofr: "blue",
      local: "gray"
    };
    const db = getMetadata();
    const providerFolderId = `provider-${saved.provider}`;
    const provIdx = db.folders.findIndex((f) => f.id === providerFolderId);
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
    const existingIdx = db.folders.findIndex((f) => f.id === targetFolderId);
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
      syncCloudFiles(saved.provider, getMetadata()).catch((syncErr) => {
        console.warn(`[Auto Sync after Save Storage (${saved.provider})]`, syncErr?.message || syncErr);
      });
    }
    res.json({ success: true, storage: saved, message: "Storage instance saved successfully." });
  } catch (err) {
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
    const db = getMetadata();
    const targetFolderId = `instance-folder-${req.params.id}`;
    const storageInstance = await getStorageById(req.params.id);
    const existingIdx = db.folders.findIndex((f) => f.id === targetFolderId);
    const providerDisplayNames = {
      telegram: "Telegram Cloud",
      gdrive: "Google Drive",
      koofr: "Koofr WebDAV",
      github: "GitHub Releases",
      huggingface: "Hugging Face Datasets",
      backblaze: "Backblaze B2",
      local: "Local Storage"
    };
    const providerColors = {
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
      const provIdx = db.folders.findIndex((f) => f.id === providerFolderId);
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
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.patch("/api/storages/:id/toggle", async (req, res) => {
  try {
    const { is_active } = req.body;
    await toggleStorageActive(req.params.id, Boolean(is_active));
    res.json({ success: true, message: "Storage active state updated." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.post("/api/storages/disconnect", async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ success: false, message: "Storage ID is required" });
    }
    const storage2 = await getStorageById(id);
    if (!storage2) {
      return res.status(404).json({ success: false, message: "Storage not found" });
    }
    await toggleStorageActive(id, false);
    const metaDb = getMetadata();
    metaDb.folders = (metaDb.folders || []).filter((f) => f.id !== `instance-folder-${id}` && f.storageId !== id);
    const allSt = await getAllStorages();
    const hasOtherActive = allSt.some((s) => s.provider === storage2.provider && s.id !== id && s.is_active === true);
    if (!hasOtherActive) {
      metaDb.folders = metaDb.folders.filter((f) => f.id !== `provider-${storage2.provider}`);
      try {
        const sqlite = await getDb();
        sqlite.run("DELETE FROM folders WHERE id = ?", [`provider-${storage2.provider}`]);
      } catch (e) {
      }
    }
    try {
      const sqlite = await getDb();
      sqlite.run("DELETE FROM folders WHERE id = ? OR storage_id = ?", [`instance-folder-${id}`, id]);
      saveDbToDisk();
    } catch (e) {
    }
    saveMetadata(metaDb);
    res.json({ success: true, message: "Storage disconnected successfully." });
  } catch (err) {
    console.error("[Disconnect Storage Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});
app.delete("/api/storages/:id", async (req, res) => {
  try {
    const id = req.params.id;
    await deleteStorage(id);
    const db = getMetadata();
    db.folders = db.folders.filter((f) => f.id !== `instance-folder-${id}` && f.storageId !== id);
    db.files = db.files.filter((f) => f.storageId !== id);
    saveMetadata(db);
    res.json({ success: true, message: "Storage instance deleted successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.post("/api/storages/:id/test", async (req, res) => {
  try {
    const storage2 = await getStorageById(req.params.id);
    if (!storage2) return res.status(404).json({ success: false, message: "Storage instance not found" });
    const lang = req.query.lang || "fa";
    const quotaResult = await testStorageConnection(storage2, lang);
    res.json({ success: true, result: quotaResult });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.post("/api/storages/test-credentials", async (req, res) => {
  try {
    const { provider, credentials, label, is_private } = req.body;
    const dummyRecord = {
      id: "temp_test",
      provider,
      label: label || "Test Account",
      credentials: credentials || {},
      is_private: Boolean(is_private),
      is_active: true
    };
    const lang = req.query.lang || "fa";
    const result = await testStorageConnection(dummyRecord, lang);
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.get("/api/system/enabled-providers", async (req, res) => {
  try {
    const enabledProviders = await getEnabledProviders();
    res.json({ success: true, enabledProviders });
  } catch (err) {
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
  } catch (err) {
    console.error("[Set Enabled Providers Error]", err);
    res.status(500).json({ success: false, message: err.message });
  }
});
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
    const oauth2Client = new import_googleapis3.google.auth.OAuth2(
      cfg.gdriveClientId.trim(),
      cfg.gdriveClientSecret.trim(),
      "https://developers.google.com/oauthplayground"
    );
    oauth2Client.setCredentials({ refresh_token: cfg.gdriveRefreshToken.trim() });
    const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
    const searchRes = await drive.files.list({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "files(id, name, parents)",
      pageSize: 100,
      orderBy: "name"
    });
    const driveFolders = (searchRes.data.files || []).map((f) => ({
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
  } catch (err) {
    console.error("[GDrive Folders Fetch Error]", err);
    return res.json({
      success: false,
      message: err.message || "Failed to fetch Google Drive folders",
      folders: [{ id: "root", name: "Root Folder" }]
    });
  }
});
var archiveTombstones = [];
function recordArchiveTombstone(identifier, key) {
  archiveTombstones.push({
    identifier: (identifier || "").toLowerCase(),
    key: (key || "").toLowerCase(),
    deletedAt: Date.now()
  });
}
function isArchiveTombstoned(identifier, key) {
  const now = Date.now();
  const TEN_MINUTES = 10 * 60 * 1e3;
  while (archiveTombstones.length > 0 && now - archiveTombstones[0].deletedAt > TEN_MINUTES) {
    archiveTombstones.shift();
  }
  const idLower = (identifier || "").toLowerCase();
  const keyLower = (key || "").toLowerCase();
  return archiveTombstones.some((t) => (t.identifier === idLower || !t.identifier) && t.key === keyLower && now - t.deletedAt <= TEN_MINUTES);
}
async function isCloudConfigured(service, cfg) {
  if (service === "local" || service === "all") return true;
  try {
    const storages = await getAllStorages();
    const activeStorages = storages.filter((s) => s.provider === service && s.is_active !== false);
    if (activeStorages.length > 0) {
      const hasValidAccount = activeStorages.some((s) => {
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
  } catch (e) {
  }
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
    return Boolean(cfg.koofrUsername?.trim() && (cfg.koofrAppPassword?.trim() || cfg.koofrPassword?.trim()));
  }
  return false;
}
async function syncCloudFiles(service, db) {
  const cfg = db.settings?.cloud || {};
  const { getAllStorages: getAllStorages3 } = await Promise.resolve().then(() => (init_storageRepository(), storageRepository_exports));
  const storages = await getAllStorages3();
  if (service === "all") {
    await syncCloudFiles("local", db).catch((err) => console.warn("[Full Sync local]", err));
    const providers = Array.from(new Set(storages.filter((s) => s.is_active !== false).map((s) => s.provider)));
    await Promise.allSettled(
      providers.map((provider) => syncCloudFiles(provider, getMetadata()))
    );
    return getAllFilesFromDb();
  }
  if (service === "local") {
    const { reconcileLocalFilesInDb: reconcileLocalFilesInDb3, getFilesByStorageFromDb: getFilesByStorageFromDb2 } = await Promise.resolve().then(() => (init_db(), db_exports));
    const recRes = reconcileLocalFilesInDb3(UPLOADS_DIR2);
    console.log(`[Local Sync] Reconciled: +${recRes.added} ~${recRes.updated} -${recRes.deleted} (${recRes.total} total)`);
    const tempDir = resolveAppTempDir(db.settings?.tempDirPath);
    return getFilesByStorageFromDb2("local").filter(
      (file) => import_path5.default.resolve(tempDir) === import_path5.default.resolve(UPLOADS_DIR2) || !isPathInsideDirectory(file.filePath, tempDir)
    );
  }
  if (service === "archive") {
    if (!cfg.archiveAccessKey?.trim() || !cfg.archiveSecretKey?.trim()) {
      throw new Error("Archive.org S3 Access Key or Secret Key is missing");
    }
    const rawId = cfg.archiveIdentifier?.trim() || "my-personal-file-manager";
    const identifier = rawId.toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/^-+|-+$/g, "") || "my-personal-file-manager";
    console.log(`[Cloud Sync Archive] Querying Archive.org Metadata API for identifier: ${identifier}...`);
    const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
    if (!metaRes.ok) {
      throw new Error(`Archive.org metadata query failed with HTTP status ${metaRes.status}`);
    }
    const metaData = await metaRes.json();
    const remoteFiles = Array.isArray(metaData?.files) ? metaData.files : [];
    const validFiles = remoteFiles.filter((f) => {
      if (!f.name) return false;
      if (isArchiveTombstoned(identifier, f.name)) {
        return false;
      }
      const fn = f.name.toLowerCase();
      return !fn.endsWith(".xml") && !fn.endsWith("_meta.sqlite") && !fn.endsWith("_meta.txt") && !fn.endsWith("__ia_thumb.jpg") && !fn.endsWith("_files.xml") && !fn.endsWith("_reviews.xml") && f.format !== "Metadata" && f.format !== "Item Tile";
    });
    const syncedItems = validFiles.map((f) => {
      const sanitizedId = "archive-" + identifier + "-" + f.name.replace(/[^a-zA-Z0-9-_.]/g, "_");
      const sizeBytes = parseInt(f.size || "0", 10);
      const ext = import_path5.default.extname(f.name).toLowerCase();
      let fileType = "raw";
      if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext)) fileType = "video";
      else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
      else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext)) fileType = "image";
      else if (ext === ".pdf") fileType = "pdf";
      else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
      else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";
      const directDownload = `https://archive.org/download/${identifier}/${encodeURIComponent(f.name)}`;
      const existingFile = db.files.find((item) => item.id === sanitizedId || item.storageTarget === "archive" && (item.cloudKey === f.name || item.name === f.name));
      let resolvedParentId = null;
      if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
        resolvedParentId = existingFile.parentId;
      }
      return {
        id: existingFile ? existingFile.id : sanitizedId,
        name: existingFile ? existingFile.name : f.name,
        size: sizeBytes || (existingFile ? existingFile.size : 0),
        type: fileType,
        parentId: resolvedParentId,
        createdAt: f.mtime ? new Date(parseInt(f.mtime, 10) * 1e3).toISOString() : existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
    const b2Storages = storages.filter((s) => s.provider === "backblaze" && s.is_active !== false);
    if (b2Storages.length === 0) {
      throw new Error("No active Backblaze B2 accounts configured");
    }
    const allSyncedItems = [];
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
      const s3 = new import_client_s33.S3Client({
        endpoint,
        region,
        credentials: { accessKeyId: keyId, secretAccessKey: appKey },
        forcePathStyle: true
      });
      console.log(`[Cloud Sync B2] Listing objects in bucket ${bucketName}...`);
      let s3Items = [];
      let isTruncated = true;
      let continuationToken = void 0;
      while (isTruncated) {
        const cmd = new import_client_s33.ListObjectsV2Command({
          Bucket: bucketName,
          ContinuationToken: continuationToken
        });
        const resp = await s3.send(cmd);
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
      const syncedItems = s3Items.map((f) => {
        const key = f.Key || "unnamed";
        const sanitizedId = `b2-${bucketName}-${key.replace(/[^a-zA-Z0-9-_]/g, "_")}`;
        const sizeBytes = f.Size || 0;
        const ext = import_path5.default.extname(key).toLowerCase();
        let fileType = "raw";
        if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
        else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
        else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
        else if (ext === ".pdf") fileType = "pdf";
        else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
        else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";
        const existingFile = db.files.find((item) => item.id === sanitizedId || item.storageTarget === "backblaze" && item.cloudIdentifier === bucketName && item.cloudKey === key);
        let resolvedParentId = instanceFolderId;
        if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
          resolvedParentId = existingFile.parentId;
        }
        return {
          id: existingFile ? existingFile.id : sanitizedId,
          name: existingFile ? existingFile.name : key,
          size: sizeBytes || (existingFile ? existingFile.size : 0),
          type: fileType,
          parentId: resolvedParentId,
          createdAt: f.LastModified ? new Date(f.LastModified).toISOString() : existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
    const gdriveStorages = storages.filter((s) => s.provider === "gdrive" && s.is_active !== false);
    if (gdriveStorages.length === 0) {
      throw new Error("No active Google Drive accounts configured");
    }
    const allSyncedItems = [];
    for (const acc of gdriveStorages) {
      const clientId = acc.credentials?.clientId?.trim();
      const clientSecret = acc.credentials?.clientSecret?.trim();
      const refreshToken = acc.credentials?.refreshToken?.trim();
      if (!clientId || !clientSecret || !refreshToken) continue;
      const oauth2Client = new import_googleapis3.google.auth.OAuth2(
        clientId,
        clientSecret,
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
      const allDriveFolderIdsForAcc = /* @__PURE__ */ new Set();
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
      let gdriveFoldersList = [];
      let folderPageToken = void 0;
      do {
        const folderRes = await drive.files.list({
          q: folderQuery,
          fields: "nextPageToken, files(id, name, parents, trashed)",
          pageSize: 1e3,
          pageToken: folderPageToken,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true
        });
        if (folderRes.data.files) {
          gdriveFoldersList = gdriveFoldersList.concat(folderRes.data.files);
        }
        folderPageToken = folderRes.data.nextPageToken;
      } while (folderPageToken);
      const folderMapById = /* @__PURE__ */ new Map();
      gdriveFoldersList.forEach((f) => folderMapById.set(f.id, f));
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
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          color: "emerald",
          isCloudFolder: true,
          cloudService: "gdrive",
          storageId: acc.id
        });
      });
      const existingAccountFolders = getAllFoldersFromDb().filter(
        (f) => f.cloudService === "gdrive" && f.storageId === acc.id && f.id !== instanceFolderId && !f.id.startsWith("instance-folder-")
      );
      for (const ef of existingAccountFolders) {
        if (!allDriveFolderIdsForAcc.has(ef.id)) {
          deleteFolderFromDb(ef.id);
        }
      }
      let filesList = [];
      let filePageToken = void 0;
      do {
        const driveRes = await drive.files.list({
          q: fileQuery,
          fields: "nextPageToken, files(id, name, mimeType, size, createdTime, parents, webViewLink, webContentLink, trashed)",
          pageSize: 1e3,
          pageToken: filePageToken,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true
        });
        if (driveRes.data.files) {
          filesList = filesList.concat(driveRes.data.files);
        }
        filePageToken = driveRes.data.nextPageToken;
      } while (filePageToken);
      const syncedItems = filesList.map((f) => {
        const sanitizedId = `gdrive-${f.id}`;
        const sizeBytes = parseInt(f.size || "0", 10);
        const name = f.name || "unnamed";
        const ext = import_path5.default.extname(name).toLowerCase();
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
        const existingFile = db.files.find((item) => item.id === sanitizedId || item.cloudFileId === f.id || item.cloudRef === f.id);
        return {
          id: existingFile ? existingFile.id : sanitizedId,
          name: existingFile ? existingFile.name : name,
          size: sizeBytes || (existingFile ? existingFile.size : 0),
          type: fileType,
          parentId: resolvedParentId,
          createdAt: f.createdTime || (existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString()),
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
    const tgStorages = storages.filter((s) => s.provider === "telegram" && s.is_active !== false);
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
      const syncedTgItemsForAccount = [];
      const seenMsgIdsForAccount = /* @__PURE__ */ new Set();
      const existingTgFilesForAcc = db.files.filter((f) => f.storageId === acc.id || f.storageTarget === "telegram");
      if (mode === "bot" && acc.credentials?.botToken?.trim()) {
        const botToken = acc.credentials.botToken.trim();
        try {
          const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
          const meData = await meRes.json();
          if (meData.ok) {
            console.log(`[Cloud Sync Telegram] Telegram Bot connected: @${meData.result?.username}`);
          }
          const unverifiedTgFiles = existingTgFilesForAcc.filter((f) => f.storageId === acc.id && f.cloudFileId);
          if (unverifiedTgFiles.length > 0) {
            await Promise.allSettled(
              unverifiedTgFiles.map(async (ef) => {
                if (!ef.cloudFileId) return;
                try {
                  const getFileRes = await fetch(
                    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(ef.cloudFileId)}`,
                    { signal: AbortSignal.timeout(4e3) }
                  );
                  const fileData = await getFileRes.json();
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
                } catch (checkErr) {
                }
              })
            );
          }
        } catch (err) {
        }
      } else if (mode === "user" && acc.credentials?.sessionString && acc.credentials?.apiId && acc.credentials?.apiHash) {
        try {
          console.log(`[Cloud Sync Telegram] Connecting MTProto client for ${acc.label}...`);
          const session = new import_sessions3.StringSession(acc.credentials.sessionString.trim());
          const client = new import_telegram3.TelegramClient(session, parseInt(acc.credentials.apiId.trim(), 10), acc.credentials.apiHash.trim(), { connectionRetries: 2 });
          await Promise.race([
            client.connect(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram client connection timed out")), 7e3))
          ]);
          try {
            try {
              await client.getDialogs({ limit: 100 });
            } catch (dErr) {
              console.warn("[Telegram MTProto] Dialogs warmup error:", dErr);
            }
            const peer = (acc.credentials?.chatId !== void 0 && acc.credentials?.chatId !== "" ? String(acc.credentials.chatId) : acc.credentials?.targetChat || acc.credentials?.peer || "me").trim();
            console.log(`[Cloud Sync Telegram] Scanning messages in peer "${peer}"...`);
            let targetPeer = peer;
            if (peer !== "me") {
              const isNumeric = /^-?\d+$/.test(peer);
              const peerAsId = isNumeric ? BigInt(peer) : peer;
              try {
                targetPeer = await client.getEntity(peerAsId);
              } catch (e1) {
                try {
                  targetPeer = await client.getInputEntity(peerAsId);
                } catch (e2) {
                  if (isNumeric) {
                    let cleanPeer = peer;
                    if (cleanPeer.startsWith("-100")) cleanPeer = cleanPeer.slice(4);
                    else if (cleanPeer.startsWith("-")) cleanPeer = cleanPeer.slice(1);
                    try {
                      targetPeer = await client.getEntity(BigInt(cleanPeer));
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
            for (const msg of messages) {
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
                  const nameAttr = doc.attributes.find((a) => a.fileName || a.className === "DocumentAttributeFilename");
                  if (nameAttr?.fileName) {
                    docName = nameAttr.fileName;
                  } else {
                    const audioAttr = doc.attributes.find((a) => a.className === "DocumentAttributeAudio" || a.title);
                    if (audioAttr?.title) {
                      docName = `${audioAttr.performer ? audioAttr.performer + " - " : ""}${audioAttr.title}.mp3`;
                    } else {
                      const videoAttr = doc.attributes.find((a) => a.className === "DocumentAttributeVideo");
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
                  const nameAttr = doc.attributes?.find((a) => a.fileName);
                  if (nameAttr?.fileName) docName = nameAttr.fileName;
                  else docName = `telegram_web_doc_${msg.id}`;
                }
              }
              if (!hasValidMedia) continue;
              const ext = import_path5.default.extname(docName).toLowerCase();
              let fileType = "raw";
              if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext) || docName.includes("video")) fileType = "video";
              else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
              else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext) || docName.includes("photo")) fileType = "image";
              else if (ext === ".pdf") fileType = "pdf";
              else if ([".txt", ".md", ".doc", ".docx", ".json", ".csv"].includes(ext)) fileType = "document";
              else if ([".zip", ".rar", ".7z", ".tar", ".gz", ".apk", ".exe"].includes(ext)) fileType = "archive";
              const msgId = msg.id;
              const sanitizedId = `telegram-mtproto-${acc.id}-${msgId}`;
              const existingFile = existingTgFilesForAcc.find(
                (item) => item.id === sanitizedId || item.storageId === acc.id && Number(item.telegramMessageId) === msgId
              );
              syncedTgItemsForAccount.push({
                id: existingFile ? existingFile.id : sanitizedId,
                name: existingFile ? existingFile.name : docName,
                size: docSize || (existingFile ? existingFile.size : 0),
                type: fileType,
                parentId: instanceFolderId,
                createdAt: msg.date ? new Date(msg.date * 1e3).toISOString() : existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
            const unverifiedExisting = existingTgFilesForAcc.filter(
              (ef) => ef.storageId === acc.id && ef.telegramMessageId && !seenMsgIdsForAccount.has(Number(ef.telegramMessageId))
            );
            if (unverifiedExisting.length > 0) {
              const idsToCheck = unverifiedExisting.map((ef) => Number(ef.telegramMessageId)).filter((id) => !isNaN(id) && id > 0);
              if (idsToCheck.length > 0) {
                try {
                  const verifiedMsgs = await client.getMessages(targetPeer, { ids: idsToCheck });
                  const msgsArray = Array.isArray(verifiedMsgs) ? verifiedMsgs : [verifiedMsgs];
                  for (let i = 0; i < unverifiedExisting.length; i++) {
                    const ef = unverifiedExisting[i];
                    const vMsg = msgsArray[i];
                    if (vMsg && vMsg.className !== "MessageEmpty" && (vMsg.media || vMsg.document || vMsg.photo || vMsg.video)) {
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
                new Promise((r) => setTimeout(r, 1e3))
              ]);
            } catch (dcErr) {
            }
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
    const ghStorages = storages.filter((s) => s.provider === "github" && s.is_active !== false);
    if (ghStorages.length === 0) {
      throw new Error("No active GitHub accounts configured");
    }
    const allSyncedItems = [];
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
        const releases = await releasesRes.json();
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
        const syncedItemsForAcc = [];
        for (const rel of releases) {
          const assets = Array.isArray(rel.assets) ? rel.assets : [];
          for (const asset of assets) {
            const assetName = asset.name || "unnamed";
            const assetSize = Number(asset.size || 0);
            const assetId = String(asset.id);
            const sanitizedId = `github-${cleanRepo.replace(/[^a-zA-Z0-9-_]/g, "_")}-${assetId}`;
            const ext = import_path5.default.extname(assetName).toLowerCase();
            let fileType = "raw";
            if ([".mp4", ".mkv", ".webm", ".avi", ".mov", ".flv"].includes(ext)) fileType = "video";
            else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a", ".flac"].includes(ext)) fileType = "audio";
            else if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext)) fileType = "image";
            else if (ext === ".pdf") fileType = "pdf";
            else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
            else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";
            const directDownloadUrl = asset.browser_download_url || `https://github.com/${cleanRepo}/releases/download/${rel.tag_name}/${encodeURIComponent(assetName)}`;
            const existingFile = db.files.find((item) => item.id === sanitizedId || item.cloudFileId === assetId || item.storageTarget === "github" && item.name === assetName && item.storageId === acc.id);
            let resolvedParentId = instanceFolderId;
            if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
              resolvedParentId = existingFile.parentId;
            }
            syncedItemsForAcc.push({
              id: existingFile ? existingFile.id : sanitizedId,
              name: existingFile ? existingFile.name : assetName,
              size: assetSize || (existingFile ? existingFile.size : 0),
              type: fileType,
              parentId: resolvedParentId,
              createdAt: asset.created_at || (existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString()),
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
      } catch (err) {
      }
    }
    return getFilesByStorageFromDb("github");
  }
  if (service === "huggingface") {
    const hfStorages = storages.filter((s) => s.provider === "huggingface" && s.is_active !== false);
    if (hfStorages.length === 0) {
      throw new Error("No active Hugging Face accounts configured");
    }
    const allSyncedItems = [];
    let lastSyncError = null;
    let successfulAccounts = 0;
    for (const acc of hfStorages) {
      const token = (acc.credentials?.token || "").replace(/^Bearer\s+/i, "").trim();
      const repo = acc.credentials?.repo?.trim();
      if (!token || !repo) continue;
      const { repoId: cleanRepo, repoType: initialType } = normalizeHuggingFaceRepo(repo, acc.credentials?.repoType);
      const headers = {
        Authorization: `Bearer ${token}`,
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      try {
        const candidateTypes = Array.from(/* @__PURE__ */ new Set([initialType, "dataset", "model", "space"]));
        let resolvedType = initialType;
        let defaultBranch = "main";
        let repoInfoOk = false;
        for (const rType of candidateTypes) {
          const endpointType = rType === "model" ? "models" : rType === "space" ? "spaces" : "datasets";
          const infoRes = await fetch(`https://huggingface.co/api/${endpointType}/${cleanRepo}`, {
            headers,
            signal: AbortSignal.timeout(1e4)
          });
          if (infoRes.ok) {
            const infoJson = await infoRes.json();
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
        const syncedItemsForAcc = [];
        const existingHfFiles = db.files.filter((f) => f.storageId === acc.id || f.storageTarget === "huggingface");
        const rawEntriesByPath = /* @__PURE__ */ new Map();
        try {
          for await (const item of (0, import_hub2.listFiles)({
            repo: { type: resolvedType, name: cleanRepo },
            accessToken: token,
            recursive: true,
            revision: defaultBranch
          })) {
            if (item && item.path) {
              rawEntriesByPath.set(item.path, item);
            }
          }
        } catch (hubListErr) {
          console.warn(`[Cloud Sync HuggingFace ${acc.label}] listFiles SDK fallback triggered:`, hubListErr?.message || hubListErr);
        }
        if (rawEntriesByPath.size === 0) {
          const endpointType = resolvedType === "model" ? "models" : resolvedType === "space" ? "spaces" : "datasets";
          let nextTreeUrl = `https://huggingface.co/api/${endpointType}/${cleanRepo}/tree/${encodeURIComponent(defaultBranch)}?recursive=true`;
          while (nextTreeUrl) {
            const treeRes = await fetch(nextTreeUrl, {
              headers: { ...headers, Accept: "application/json" },
              signal: AbortSignal.timeout(12e3)
            });
            if (!treeRes.ok) {
              if (treeRes.status === 401 || treeRes.status === 403) {
                throw new Error(`Hugging Face authorization failed listing files for "${cleanRepo}" (HTTP ${treeRes.status})`);
              }
              break;
            }
            const treeItems = await treeRes.json();
            if (Array.isArray(treeItems)) {
              for (const item of treeItems) {
                if (item && item.path && !rawEntriesByPath.has(item.path)) {
                  rawEntriesByPath.set(item.path, item);
                }
              }
            }
            const linkHeader = treeRes.headers.get("link") || "";
            const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/i);
            nextTreeUrl = nextMatch ? nextMatch[1] : null;
          }
        }
        for (const item of rawEntriesByPath.values()) {
          if (item.type !== "file") continue;
          if (!item.path || item.path === ".gitattributes" || item.path.startsWith(".git")) continue;
          const fileName = import_path5.default.basename(item.path);
          const pathHash = import_crypto.default.createHash("sha1").update(item.path).digest("hex").slice(0, 10);
          const sanitizedId = `hf-${cleanRepo.replace(/[^a-zA-Z0-9-_]/g, "_")}-${pathHash}-${fileName.replace(/[^a-zA-Z0-9-_.]/g, "_").slice(0, 40)}`;
          const ext = import_path5.default.extname(fileName).toLowerCase();
          let fileType = "raw";
          if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
          else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
          else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
          else if (ext === ".pdf") fileType = "pdf";
          else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
          else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";
          const encodedItemPath = item.path.split("/").map((seg) => encodeURIComponent(seg)).join("/");
          const basePrefix = resolvedType === "model" ? "" : `${resolvedType}s/`;
          const directDownloadUrl = `https://huggingface.co/${basePrefix}${cleanRepo}/resolve/${encodeURIComponent(defaultBranch)}/${encodedItemPath}`;
          const existingFile = existingHfFiles.find(
            (f) => f.id === sanitizedId || f.storageId === acc.id && (f.cloudKey === item.path || f.name === fileName)
          );
          let resolvedParentId = instanceFolderId;
          if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root" && !existingFile.parentId.startsWith("provider-")) {
            resolvedParentId = existingFile.parentId;
          }
          syncedItemsForAcc.push({
            id: existingFile ? existingFile.id : sanitizedId,
            name: existingFile ? existingFile.name : fileName,
            size: Number(item.size || item.lfs?.size || (existingFile ? existingFile.size : 0) || 0),
            type: fileType,
            parentId: resolvedParentId,
            createdAt: existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
      } catch (err) {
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
    const koofrStorages = storages.filter((s) => s.provider === "koofr" && s.is_active !== false);
    if (koofrStorages.length === 0) {
      return getFilesByStorageFromDb("koofr");
    }
    const allSyncedItems = [];
    for (const acc of koofrStorages) {
      const username = acc.credentials?.username?.trim();
      const password = (acc.credentials?.appPassword || acc.credentials?.password)?.trim();
      const endpoint = (acc.credentials?.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
      const subfolder = (acc.credentials?.subfolder || acc.credentials?.folderPath || "").replace(/^\/+|\/+$/g, "");
      if (!username || !password) continue;
      try {
        const client = (0, import_webdav2.createClient)(endpoint, { username, password });
        const listPath = subfolder ? `/${subfolder}` : "/";
        const contents = await client.getDirectoryContents(listPath);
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
          const syncedItemsForAcc = [];
          for (const item of contents) {
            if (item.type !== "file") continue;
            const fileName = item.basename || import_path5.default.basename(item.filename);
            if (!fileName || fileName === "." || fileName === "..") continue;
            const sanitizedId = `koofr-${acc.id}-${encodeURIComponent(fileName).replace(/[^a-zA-Z0-9-_.]/g, "_")}`;
            const ext = import_path5.default.extname(fileName).toLowerCase();
            let fileType = "raw";
            if ([".mp4", ".mkv", ".webm", ".avi", ".mov"].includes(ext)) fileType = "video";
            else if ([".mp3", ".wav", ".ogg", ".aac", ".m4a"].includes(ext)) fileType = "audio";
            else if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)) fileType = "image";
            else if (ext === ".pdf") fileType = "pdf";
            else if ([".txt", ".md", ".doc", ".docx"].includes(ext)) fileType = "document";
            else if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) fileType = "archive";
            const relKey = subfolder ? `${subfolder}/${fileName}` : fileName;
            const existingFile = db.files.find((f) => f.id === sanitizedId || f.storageTarget === "koofr" && f.cloudKey === relKey && f.storageId === acc.id);
            let resolvedParentId = instanceFolderId;
            if (existingFile && existingFile.parentId && existingFile.parentId !== "null" && existingFile.parentId !== "root") {
              resolvedParentId = existingFile.parentId;
            }
            syncedItemsForAcc.push({
              id: existingFile ? existingFile.id : sanitizedId,
              name: existingFile ? existingFile.name : fileName,
              size: item.size || (existingFile ? existingFile.size : 0),
              type: fileType,
              parentId: resolvedParentId,
              createdAt: item.lastmod ? new Date(item.lastmod).toISOString() : existingFile?.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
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
app.all("/api/files/cloud/sync", async (req, res) => {
  const service = req.query.service || req.body.service;
  if (!service) {
    return res.status(400).json({ success: false, isConnected: false, message: "Service parameter is required" });
  }
  const db = getMetadata();
  const cfg = db.settings?.cloud || {};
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
  } catch (err) {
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
}, 60 * 1e3);
var pendingTelegramAuth = {};
var handleTelegramSendCode = async (req, res) => {
  try {
    const { apiId, apiHash, phoneNumber } = req.body;
    if (!apiId || !apiHash || !phoneNumber) {
      return res.status(400).json({ success: false, message: "API ID\u060C API Hash \u0648 \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0627\u0644\u0632\u0627\u0645\u06CC \u0647\u0633\u062A\u0646\u062F." });
    }
    const session = new import_sessions3.StringSession("");
    const client = new import_telegram3.TelegramClient(session, parseInt(apiId, 10), apiHash, { connectionRetries: 2 });
    await Promise.race([
      client.connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Telegram client connection timed out")), 7e3))
    ]);
    try {
      const result = await client.sendCode(
        {
          apiId: parseInt(apiId, 10),
          apiHash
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
    } catch (err) {
      try {
        await Promise.race([client.disconnect(), new Promise((r) => setTimeout(r, 1e3))]);
      } catch (e) {
      }
      throw err;
    }
  } catch (err) {
    console.error("[Telegram Send Code Error]", err);
    res.status(400).json({ success: false, message: err.message || "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0631\u0633\u0627\u0644 \u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u062A\u0644\u06AF\u0631\u0627\u0645" });
  }
};
var handleTelegramVerifyCode = async (req, res) => {
  try {
    const { authKey, phoneCode, password, storageId } = req.body;
    const authData = pendingTelegramAuth[authKey];
    if (!authData) {
      return res.status(400).json({ success: false, message: "\u0646\u0634\u0633\u062A \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A\u060C \u0644\u0637\u0641\u0627\u064B \u0645\u062C\u062F\u062F\u0627\u064B \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0631\u0627 \u0648\u0627\u0631\u062F \u0646\u0645\u0627\u06CC\u06CC\u062F." });
    }
    const { client, phoneNumber, phoneCodeHash, apiId, apiHash } = authData;
    try {
      await client.invoke(
        new import_telegram3.Api.auth.SignIn({
          phoneNumber: String(phoneNumber).trim(),
          phoneCodeHash: String(phoneCodeHash).trim(),
          phoneCode: String(phoneCode).trim()
        })
      );
    } catch (signInErr) {
      if (signInErr.errorMessage === "SESSION_PASSWORD_NEEDED") {
        if (!password || !String(password).trim()) {
          return res.status(400).json({
            success: false,
            message: "SESSION_PASSWORD_NEEDED"
          });
        }
        await (0, import_auth.signInWithPassword)(
          client,
          { apiId, apiHash },
          {
            password: async () => String(password).trim(),
            onError: (err) => {
              throw err;
            }
          }
        );
      } else {
        try {
          await Promise.race([client.disconnect(), new Promise((r) => setTimeout(r, 1e3))]);
        } catch (e) {
        }
        delete pendingTelegramAuth[authKey];
        throw signInErr;
      }
    }
    const sessionString = client.session.save();
    try {
      await Promise.race([client.disconnect(), new Promise((r) => setTimeout(r, 1e3))]);
    } catch (e) {
    }
    delete pendingTelegramAuth[authKey];
    if (storageId) {
      try {
        const { getStorageById: getStorageById2, saveStorage: saveStorage2 } = await Promise.resolve().then(() => (init_storageRepository(), storageRepository_exports));
        const existing = await getStorageById2(storageId);
        if (existing) {
          await saveStorage2({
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
    if (!db.settings) db.settings = {};
    if (!db.settings.cloud) db.settings.cloud = {};
    db.settings.cloud.telegramSessionString = sessionString;
    db.settings.cloud.telegramPhoneNumber = phoneNumber;
    db.settings.cloud.telegramMode = "user";
    saveMetadata(db);
    res.json({ success: true, sessionString });
  } catch (err) {
    console.error("[Telegram Verify Code Error]", err);
    let msg = err.message || "\u06A9\u062F \u0648\u0627\u0631\u062F \u0634\u062F\u0647 \u06CC\u0627 \u0631\u0645\u0632 \u062F\u0648\u0645\u0631\u062D\u0644\u0647\u200C\u0627\u06CC \u0646\u0627\u062F\u0631\u0633\u062A \u0627\u0633\u062A.";
    if (err.errorMessage === "PHONE_CODE_INVALID") {
      msg = "\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u067E\u06CC\u0627\u0645\u06A9/\u062A\u0644\u06AF\u0631\u0627\u0645 \u0648\u0627\u0631\u062F \u0634\u062F\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0646\u0627\u062F\u0631\u0633\u062A \u0627\u0633\u062A.";
    } else if (err.errorMessage === "PHONE_CODE_EXPIRED") {
      msg = "\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0645\u062C\u062F\u062F\u0627\u064B \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0627\u0631\u0633\u0627\u0644 \u06A9\u062F \u062F\u0647\u06CC\u062F.";
    } else if (err.errorMessage === "PASSWORD_HASH_INVALID") {
      msg = "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062A\u0627\u06CC\u06CC\u062F \u062F\u0648\u0645\u0631\u062D\u0644\u0647\u200C\u0627\u06CC (2FA) \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A.";
    }
    try {
      const authKey = req.body.authKey;
      if (authKey && pendingTelegramAuth[authKey]) {
        await pendingTelegramAuth[authKey].client.disconnect();
        delete pendingTelegramAuth[authKey];
      }
    } catch (e) {
    }
    res.status(400).json({ success: false, message: msg });
  }
};
app.post("/api/settings/telegram/send-code", handleTelegramSendCode);
app.post("/api/telegram/send-code", handleTelegramSendCode);
app.post("/api/settings/telegram/verify-code", handleTelegramVerifyCode);
app.post("/api/telegram/verify-code", handleTelegramVerifyCode);
app.get("/api/files", async (req, res) => {
  const db = getMetadata();
  let diskSpace = { total: 2 * 1024 * 1024 * 1024, free: 2 * 1024 * 1024 * 1024 };
  try {
    const stats = import_fs5.default.statfsSync(ROOT_DIR2);
    diskSpace = {
      total: stats.blocks * stats.bsize,
      free: stats.bavail * stats.bsize
    };
  } catch (e) {
  }
  const { getAllStorages: getAllStorages3 } = await Promise.resolve().then(() => (init_storageRepository(), storageRepository_exports));
  const allStorages = await getAllStorages3();
  const folderMap = /* @__PURE__ */ new Map();
  const providerDisplayNames = {
    telegram: "Telegram Cloud",
    gdrive: "Google Drive",
    koofr: "Koofr WebDAV",
    github: "GitHub Releases",
    huggingface: "Hugging Face Datasets",
    backblaze: "Backblaze B2",
    local: "Local Storage"
  };
  const providerColors = {
    telegram: "sky",
    gdrive: "emerald",
    backblaze: "red",
    github: "violet",
    huggingface: "amber",
    koofr: "blue",
    local: "gray"
  };
  const activeStorages = allStorages.filter((s) => s.is_active === true);
  const activeProviders = Array.from(new Set(activeStorages.map((s) => s.provider)));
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
  for (const storage2 of activeStorages) {
    const instanceFolderId = `instance-folder-${storage2.id}`;
    const providerFolderId = `provider-${storage2.provider}`;
    const folderItem = {
      id: instanceFolderId,
      name: storage2.label,
      parentId: providerFolderId,
      color: providerColors[storage2.provider] || "blue",
      isCloudFolder: true,
      cloudService: storage2.provider,
      storageId: storage2.id
    };
    insertOrUpdateFolderInDb(folderItem);
    folderMap.set(instanceFolderId, folderItem);
  }
  for (const f of db.folders) {
    if (f.id.startsWith("provider-")) continue;
    if (f.id.startsWith("instance-folder-")) {
      const storageId = f.id.replace("instance-folder-", "");
      const storage2 = activeStorages.find((s) => s.id === storageId);
      if (!storage2) continue;
      folderMap.set(f.id, {
        ...f,
        name: storage2.label || f.name,
        parentId: `provider-${storage2.provider}`,
        color: providerColors[storage2.provider] || f.color || "blue",
        isCloudFolder: true,
        cloudService: storage2.provider,
        storageId: storage2.id
      });
      continue;
    }
    if (f.storageId && !activeStorages.some((s) => s.id === f.storageId)) {
      continue;
    }
    if (f.parentId && f.parentId.startsWith("instance-folder-")) {
      const pStorageId = f.parentId.replace("instance-folder-", "");
      if (!activeStorages.some((s) => s.id === pStorageId)) {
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
  const appTempDir = resolveAppTempDir(db.settings?.tempDirPath);
  const validFiles = (db.files || []).filter((file) => {
    if (import_path5.default.resolve(appTempDir) !== import_path5.default.resolve(UPLOADS_DIR2) && isPathInsideDirectory(file.filePath, appTempDir)) return false;
    if (file.storageId) {
      const s = activeStorages.find((st) => st.id === file.storageId);
      if (!s) return false;
    }
    return true;
  });
  const enrichedFiles = validFiles.map((file) => {
    let parentId = file.parentId === "null" || file.parentId === "root" || file.parentId === "" ? null : file.parentId;
    if (file.storageId && (!parentId || parentId.startsWith("provider-"))) {
      parentId = `instance-folder-${file.storageId}`;
    }
    const rawTarget = file.storageTarget || file.storage_provider || (file.filePath?.startsWith("telegram://") ? "telegram" : "local");
    const storage2 = file.storageId ? allStorages.find((s) => s.id === file.storageId) : allStorages.find((s) => s.id === rawTarget) || allStorages.find((s) => s.provider === rawTarget);
    const target = storage2?.provider || rawTarget;
    const isPrivate = file.is_private === true || file.storageTarget === "github_private" || file.storageTarget === "huggingface_private" || Boolean(storage2?.is_private);
    let directUrl = `/api/files/download/${file.id}`;
    if ((target === "github" || target === "github_public") && !isPrivate) {
      const repo = storage2?.credentials?.repo || file.cloudIdentifier || "";
      const releaseTag = storage2?.credentials?.releaseTag || "storage-v1";
      const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
      const fileName = file.cloudKey || file.name;
      if (cleanRepo) {
        directUrl = `https://github.com/${cleanRepo}/releases/download/${encodeURIComponent(releaseTag)}/${encodeURIComponent(fileName)}`;
      }
    } else if ((target === "huggingface" || target === "huggingface_public") && !isPrivate) {
      const repo = storage2?.credentials?.repo || file.cloudIdentifier || "";
      const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, storage2?.credentials?.repoType);
      const fileName = file.cloudKey || file.name;
      if (file.cloudRef && file.cloudRef.startsWith("http")) {
        directUrl = `${file.cloudRef}${file.cloudRef.includes("?") ? "&" : "?"}download=true`;
      } else if (cleanRepo) {
        const prefix = repoType === "model" ? "" : `${repoType}s/`;
        const encodedKey = fileName.split("/").map((seg) => encodeURIComponent(seg)).join("/");
        directUrl = `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}?download=true`;
      }
    }
    return {
      ...file,
      storageTarget: target,
      storage_provider: target,
      storageId: file.storageId || (storage2?.id === rawTarget ? storage2.id : void 0),
      is_private: isPrivate,
      parentId,
      direct_url: directUrl,
      directDownloadUrl: directUrl,
      downloadUrl: directUrl
    };
  });
  res.json({ success: true, folders: allFolders, files: enrichedFiles, stats: db.stats, diskSpace });
});
app.post("/api/folders", async (req, res) => {
  const { name, parentId, color } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, message: "Folder name is required" });
  }
  const { insertOrUpdateFolderInDb: insertOrUpdateFolderInDb2 } = await Promise.resolve().then(() => (init_db(), db_exports));
  const { getStorageById: getStorageById2 } = await Promise.resolve().then(() => (init_storageRepository(), storageRepository_exports));
  let isCloudFolder = false;
  let cloudService;
  let targetStorageId;
  let createdFolderId = "folder-" + Date.now() + "-" + Math.round(Math.random() * 1e3);
  if (parentId) {
    if (parentId.startsWith("provider-")) {
      return res.status(400).json({ success: false, message: "Cannot create folders directly in a provider root. Create them inside a connected account folder." });
    }
    if (parentId.startsWith("instance-folder-")) {
      targetStorageId = parentId.replace("instance-folder-", "");
    } else {
      const { getFolderByIdFromDb: getFolderByIdFromDb3 } = await Promise.resolve().then(() => (init_db(), db_exports));
      const pFolder = getFolderByIdFromDb3(parentId);
      if (pFolder && pFolder.storageId) {
        targetStorageId = pFolder.storageId;
      }
    }
  }
  if (targetStorageId) {
    const storage2 = await getStorageById2(targetStorageId);
    if (storage2) {
      isCloudFolder = true;
      cloudService = storage2.provider;
      if (cloudService === "gdrive") createdFolderId = `gdrive-folder-${createdFolderId}`;
      if (cloudService === "backblaze") createdFolderId = `b2-folder-${createdFolderId}`;
      if (cloudService === "telegram") createdFolderId = `tg-folder-${createdFolderId}`;
    }
  }
  const newFolder = {
    id: createdFolderId,
    name,
    parentId: parentId || null,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    color: color || (cloudService === "gdrive" ? "emerald" : cloudService === "backblaze" ? "red" : cloudService === "archive" ? "amber" : cloudService === "telegram" ? "blue" : "gray"),
    isCloudFolder,
    cloudService,
    storageId: targetStorageId
  };
  insertOrUpdateFolderInDb2(newFolder);
  res.json({ success: true, folder: newFolder });
});
app.post("/api/folders/reorder", (req, res) => {
  const { folderIds } = req.body;
  if (!Array.isArray(folderIds)) {
    return res.status(400).json({ success: false, message: "Invalid data" });
  }
  const db = getMetadata();
  const currentFolders = [...db.folders];
  const reordered = [];
  folderIds.forEach((id) => {
    const f = currentFolders.find((x) => x.id === id);
    if (f) reordered.push(f);
  });
  currentFolders.forEach((f) => {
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
    if (req.file) import_fs5.default.unlinkSync(req.file.path);
    return res.status(400).json({ success: false, message: "Cannot upload directly to a provider root. Select an account folder first." });
  }
  if (!req.file) {
    return res.status(400).json({ success: false, message: "No file uploaded" });
  }
  try {
    let storageTarget = req.body.storageTarget || "local";
    const rawParentId = req.body.parentId;
    let parentId = resolveTargetFolderId(storageTarget, rawParentId, req.body.targetFolderId);
    const db = getMetadata();
    const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e3);
    const ext = import_path5.default.extname(req.file.originalname).toLowerCase().replace(".", "");
    let type = "raw";
    if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) type = "image";
    else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) type = "video";
    else if (["mp3", "wav", "ogg", "aac", "flac"].includes(ext)) type = "audio";
    else if (["pdf"].includes(ext)) type = "pdf";
    else if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext)) type = "document";
    else if (["txt", "md", "csv"].includes(ext)) type = "text";
    else if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) type = "archive";
    let targetStorageId = req.body.storageId;
    if (!targetStorageId && rawParentId) {
      if (rawParentId.startsWith("instance-folder-")) {
        targetStorageId = rawParentId.replace("instance-folder-", "");
      } else if (false) {
        storageTarget = null;
      }
    }
    const { getAllStorages: getAllStorages3, getStorageById: getStorageById2 } = await Promise.resolve().then(() => (init_storageRepository(), storageRepository_exports));
    let dbStorage = null;
    if (targetStorageId) {
      dbStorage = await getStorageById2(targetStorageId);
    } else if (storageTarget && storageTarget !== "local") {
      const allSt = await getAllStorages3();
      dbStorage = allSt.find((s) => s.provider === storageTarget && s.is_active) || allSt.find((s) => s.provider === storageTarget);
    }
    let cloudRef;
    let cloudFileId;
    let cloudKey;
    let cloudIdentifier;
    let isPrivate;
    let directUrl;
    let finalStorageTarget = storageTarget;
    let finalStorageId;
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
          void 0,
          void 0,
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
          if (import_fs5.default.existsSync(req.file.path)) {
            try {
              import_fs5.default.unlinkSync(req.file.path);
            } catch (e) {
            }
          }
        }
      } catch (err) {
        console.error(`[Upload to Storage Instance ${dbStorage.id} Error]`, err);
        return res.status(500).json({ success: false, message: `Upload to storage failed: ${err.message}` });
      }
    } else if (storageTarget && storageTarget !== "local") {
      forwardToCloudStorage(req.file.path, req.file.originalname, req.file.mimetype, storageTarget, db.settings.cloud || {}).then((cRes) => {
        if (cRes && cRes.success) {
          const curDb = getMetadata();
          const targetItem = curDb.files.find((f) => f.id === fileId);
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
      }).catch((err) => {
        console.error("[Background Cloud Forward Error]", err);
      });
    }
    const newFile = {
      id: fileId,
      name: req.file.originalname,
      size: req.file.size,
      type,
      parentId,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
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
  } catch (outerErr) {
    console.error("[Upload Error]", outerErr);
    res.status(500).json({ success: false, message: outerErr.message });
  }
});
var DOWNLOADS_DIR = import_path5.default.join(ROOT_DIR2, "downloads");
if (!import_fs5.default.existsSync(DOWNLOADS_DIR)) {
  try {
    import_fs5.default.mkdirSync(DOWNLOADS_DIR, { recursive: true });
  } catch (e) {
  }
}
var activeTransfers = {};
function sanitizeTransfer(t) {
  const sanitized = {};
  for (const key in t) {
    if (Object.prototype.hasOwnProperty.call(t, key) && !key.startsWith("_")) {
      sanitized[key] = t[key];
    }
  }
  return sanitized;
}
var sseClients = [];
var broadcastTransfers = () => {
  if (sseClients.length === 0) return;
  const sanitizedTransfers = Object.values(activeTransfers).map(sanitizeTransfer);
  const payload = JSON.stringify(sanitizedTransfers);
  for (let i = sseClients.length - 1; i >= 0; i--) {
    try {
      sseClients[i].write(`data: ${payload}

`);
    } catch (e) {
      sseClients.splice(i, 1);
    }
  }
};
setInterval(() => {
  const now = Date.now();
  let hasOngoing = false;
  for (const key in activeTransfers) {
    const t = activeTransfers[key];
    const isOngoing = t.status !== "completed" && t.status !== "failed" && t.status !== "paused";
    if (isOngoing) {
      hasOngoing = true;
      if (t._lastTime && t._lastLoaded !== void 0) {
        const timeDiff = (now - t._lastTime) / 1e3;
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
async function fetchRemoteSource(rawUrl, signal) {
  let urlObj;
  try {
    urlObj = new URL(rawUrl);
  } catch (e) {
    throw new Error(`Invalid URL provided: ${rawUrl}`);
  }
  const origin = urlObj.origin;
  const hostnameParts = urlObj.hostname.split(".");
  const mainDomain = hostnameParts.length >= 2 ? hostnameParts.slice(-2).join(".") : urlObj.hostname;
  const rootReferer = `${urlObj.protocol}//${mainDomain}/`;
  const attempts = [
    { url: rawUrl, headers: { "Referer": rootReferer, "Origin": rootReferer } },
    { url: rawUrl, headers: { "Referer": origin + "/", "Origin": origin } },
    { url: rawUrl, headers: {} }
  ];
  if (urlObj.search && urlObj.search.length > 1) {
    const strippedUrl = `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
    attempts.push({ url: strippedUrl, headers: { "Referer": rootReferer } });
    attempts.push({ url: strippedUrl, headers: {} });
  }
  const baseHeaders = {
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
  let lastError = null;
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
            try {
              extractedName = decodeURIComponent(utf8Match[1]);
            } catch (e) {
            }
          } else if (standardMatch && standardMatch[1]) {
            extractedName = standardMatch[1].trim();
          }
        }
        if (!extractedName) {
          const pathname = new URL(attempt.url).pathname;
          const base = import_path5.default.basename(pathname);
          if (base && base.trim() && base !== "/") {
            extractedName = decodeURIComponent(base.split("?")[0].split("#")[0]);
          }
        }
        return { response: res, finalUrl: attempt.url, originFilename: extractedName || "remote_file" };
      }
      lastStatus = res.status;
      lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
      console.warn(`[Remote Fetch] Attempt ${i + 1} returned status ${res.status}.`);
    } catch (err) {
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
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => abortController.abort(), 35e3);
  try {
    const { response, originFilename, finalUrl } = await fetchRemoteSource(url.trim(), abortController.signal);
    clearTimeout(timeoutId);
    let filename = originFilename || "remote_file";
    const rawContentType = response.headers.get("content-type") || "";
    const parsedMime = rawContentType.split(";")[0].trim().toLowerCase();
    const existingExt = import_path5.default.extname(filename).toLowerCase().replace(/^\./, "");
    if ((!existingExt || existingExt === "bin" || existingExt === "file") && parsedMime) {
      const inferredExt = MIME_TO_EXT_MAP[parsedMime];
      if (inferredExt) {
        if (!existingExt) {
          filename = `${filename}.${inferredExt}`;
        } else {
          filename = `${import_path5.default.basename(filename, import_path5.default.extname(filename))}.${inferredExt}`;
        }
      }
    }
    const contentLength = response.headers.get("content-length");
    const totalBytes = contentLength ? parseInt(contentLength, 10) : null;
    if (response.body) {
      try {
        if (typeof response.body.cancel === "function") {
          response.body.cancel();
        }
      } catch (e) {
      }
    }
    return res.json({
      success: true,
      filename,
      size: totalBytes,
      contentType: parsedMime || getContentTypeForFile(filename),
      finalUrl
    });
  } catch (err) {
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
  const destStorage = storageTarget || "local";
  const destParentId = resolveTargetFolderId(destStorage, parentId, targetFolderId);
  const gdriveFolder = destParentId;
  let filename = customFilename ? customFilename.trim() : "remote_file";
  if (!customFilename || !customFilename.trim()) {
    try {
      const parsedUrl = new URL(url);
      const pathname = parsedUrl.pathname;
      const base = import_path5.default.basename(pathname);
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
    storageTarget: destStorage
  };
  (async () => {
    try {
      const abortController = new AbortController();
      activeTransfers[transferId]._abortController = abortController;
      const { response, originFilename } = await fetchRemoteSource(url, abortController.signal);
      if (customFilename && customFilename.trim()) {
        filename = customFilename.trim();
        const userExt = import_path5.default.extname(filename);
        const origExt = originFilename ? import_path5.default.extname(originFilename) : "";
        if (!userExt && origExt) {
          filename = filename + origExt;
        }
      } else if (originFilename && originFilename !== "remote_file") {
        filename = originFilename;
      }
      const rawContentType = response.headers.get("content-type") || "";
      const parsedMime = rawContentType.split(";")[0].trim().toLowerCase();
      const existingExt = import_path5.default.extname(filename).toLowerCase().replace(/^\./, "");
      if ((!existingExt || existingExt === "bin" || existingExt === "file") && parsedMime) {
        const inferredExt = MIME_TO_EXT_MAP[parsedMime];
        if (inferredExt) {
          if (!existingExt) {
            filename = `${filename}.${inferredExt}`;
          } else {
            filename = `${import_path5.default.basename(filename, import_path5.default.extname(filename))}.${inferredExt}`;
          }
        }
      }
      activeTransfers[transferId].name = filename;
      const contentLength = response.headers.get("content-length");
      const parsedContentLength = contentLength ? Number.parseInt(contentLength, 10) : 0;
      const contentEncoding = (response.headers.get("content-encoding") || "identity").toLowerCase();
      const totalBytes = Number.isFinite(parsedContentLength) && parsedContentLength > 0 && contentEncoding === "identity" ? parsedContentLength : 0;
      const mimeType = parsedMime || getContentTypeForFile(filename);
      activeTransfers[transferId].total = totalBytes;
      if (!response.body) {
        throw new Error("Remote response body stream is null.");
      }
      const fileExt = import_path5.default.extname(filename);
      const type = classifyFileType(fileExt, mimeType);
      const db = getMetadata();
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e3);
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
        const trackingStream = new import_stream2.Transform({
          transform(chunk, encoding, callback) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            loadedBytes += buf.length;
            const transfer = activeTransfers[transferId];
            if (transfer && transfer.status === "downloading") {
              transfer.loaded = totalBytes > 0 ? Math.min(loadedBytes, totalBytes) : loadedBytes;
              if (totalBytes > 0) {
                transfer.total = totalBytes;
                const nextPct = Math.min(49, Math.round(transfer.loaded / totalBytes * 50));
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
        const nodeStream = import_stream2.Readable.fromWeb(response.body);
        activeTransfers[transferId]._stream = nodeStream;
        nodeStream.pipe(trackingStream);
        nodeStream.on("error", (err) => trackingStream.destroy(err));
        let lastCloudBroadcast = 0;
        const onCloudUploadProgress = (uploaded, uploadedTotal = 0) => {
          const transfer = activeTransfers[transferId];
          if (!transfer) return;
          if (transfer.status !== "streaming_to_cloud") {
            transfer.status = "streaming_to_cloud";
            transfer._lastLoaded = 0;
            transfer._lastTime = Date.now();
            if (isBufferedTwoStage) {
              transfer.progress = Math.max(transfer.progress || 0, 50);
            }
            broadcastTransfers();
          }
          const effectiveTotal = uploadedTotal > 0 ? uploadedTotal : totalBytes > 0 ? totalBytes : loadedBytes > 0 ? loadedBytes : 0;
          transfer.total = effectiveTotal;
          transfer.loaded = effectiveTotal > 0 ? Math.min(uploaded, effectiveTotal) : uploaded;
          if (effectiveTotal > 0) {
            const pct = transfer.loaded / effectiveTotal;
            const nextPct = isBufferedTwoStage ? Math.min(99, 50 + Math.round(pct * 50)) : Math.min(99, Math.round(pct * 100));
            transfer.progress = Math.max(transfer.progress || 0, nextPct);
          }
          const now = Date.now();
          if (now - lastCloudBroadcast >= 250) {
            lastCloudBroadcast = now;
            broadcastTransfers();
          }
        };
        let cloudRes;
        let finalProvider = destStorage;
        let isPrivate = false;
        let storageInstanceId = void 0;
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
            telegramCaption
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
            destStorage === "gdrive" ? gdriveFolder : void 0,
            telegramCaption
          );
        }
        if (!cloudRes.success) {
          throw new Error(cloudRes.error || "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0633\u062A\u0631\u06CC\u0645 \u0628\u0647 \u0633\u0631\u0648\u06CC\u0633 \u06A9\u0644\u0648\u062F.");
        }
        const newFile = {
          id: fileId,
          name: filename,
          size: loadedBytes,
          type,
          parentId: destParentId,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          downloadUrl: `/api/files/download/${fileId}`,
          filePath: `cloud://${finalProvider}/${filename}`,
          sourceUrl: url,
          storageTarget: finalProvider,
          storage_provider: finalProvider,
          storageId: storageInstanceId,
          is_private: isPrivate,
          isRemoteUpload: true,
          is_remote_upload: true,
          cloudRef: cloudRes.cloudRef,
          cloudFileId: cloudRes.cloudFileId,
          cloudKey: cloudRes.cloudKey,
          cloudIdentifier: cloudRes.cloudIdentifier,
          identifier_or_folder: finalProvider === "archive" ? cloudRes.cloudIdentifier || db.settings?.cloud?.archiveIdentifier : finalProvider === "telegram" ? cloudRes.telegramChatId || db.settings?.cloud?.telegramChatId : void 0,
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
        activeTransfers[transferId].status = "downloading";
        broadcastTransfers();
        const fileSavePath = import_path5.default.join(UPLOADS_DIR2, `${Date.now()}-${filename}`);
        activeTransfers[transferId]._targetPath = fileSavePath;
        const writeStream = import_fs5.default.createWriteStream(fileSavePath);
        activeTransfers[transferId]._stream = writeStream;
        let writeStreamError = null;
        writeStream.on("error", (err) => {
          writeStreamError = err;
        });
        let loadedBytes = 0;
        let lastLocalBroadcast = 0;
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (writeStreamError) throw writeStreamError;
          const chunk = Buffer.from(value);
          if (!writeStream.write(chunk)) {
            await new Promise((resolve, reject) => {
              const onDrain = () => {
                cleanup();
                resolve();
              };
              const onError = (err) => {
                cleanup();
                reject(err);
              };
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
            const nextPct = Math.min(99, Math.round(loadedBytes / totalBytes * 100));
            activeTransfers[transferId].progress = Math.max(activeTransfers[transferId].progress || 0, nextPct);
          }
          const now = Date.now();
          if (now - lastLocalBroadcast >= 250) {
            lastLocalBroadcast = now;
            broadcastTransfers();
          }
        }
        await new Promise((resolve, reject) => {
          if (writeStreamError) return reject(writeStreamError);
          writeStream.once("finish", resolve);
          writeStream.once("error", reject);
          writeStream.end();
        });
        delete activeTransfers[transferId]._stream;
        const newFile = {
          id: fileId,
          name: filename,
          size: loadedBytes,
          type,
          parentId: destParentId,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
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
    } catch (err) {
      console.error("Remote upload failed for:", url, err);
      try {
        activeTransfers[transferId]._stream?.destroy();
      } catch (cleanupError) {
      }
      delete activeTransfers[transferId]._stream;
      const partialPath = activeTransfers[transferId]._targetPath;
      if (partialPath && import_fs5.default.existsSync(partialPath)) {
        try {
          import_fs5.default.unlinkSync(partialPath);
        } catch (cleanupError) {
        }
      }
      activeTransfers[transferId].status = "failed";
      activeTransfers[transferId].errorMessage = err.message || "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0627\u0646\u0644\u0648\u062F \u06CC\u0627 \u0627\u0633\u062A\u0631\u06CC\u0645 \u0641\u0627\u06CC\u0644";
      triggerBackgroundQuotaRecalculate();
    }
  })();
  res.json({ success: true, transferId, filename });
});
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
  const isYtDlpPresent = ytDlpExe === "yt-dlp" || ytDlpExe.includes("python") || import_fs5.default.existsSync(ytDlpExe);
  if (isYtDlpPresent) {
    const args = [
      ...ytDlpBaseArgs,
      "--ffmpeg-location",
      ffmpegPath.trim(),
      "-j",
      "--no-playlist",
      "--no-check-certificate"
    ];
    const fullCookiesPath = import_path5.default.isAbsolute(cookiesPath) ? cookiesPath : import_path5.default.resolve(process.cwd(), cookiesPath);
    if (import_fs5.default.existsSync(fullCookiesPath)) {
      args.push("--cookies", fullCookiesPath);
    }
    args.push("--", url);
    const child = (0, import_child_process.spawn)(ytDlpExe, args, { shell: false });
    let stdout = "";
    let fallbackStarted = false;
    const runFallbackOnce = () => {
      if (fallbackStarted || res.headersSent) return;
      fallbackStarted = true;
      return runFallback();
    };
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      console.error("[yt-dlp metadata stderr]:", chunk.toString());
    });
    child.on("error", () => {
      runFallbackOnce();
    });
    child.on("close", (code) => {
      if (code === 0 && stdout.trim()) {
        try {
          const data = JSON.parse(stdout);
          if (data && data.title) {
            const rawFormats = data.formats || [];
            const formatsList = [];
            const duration = data.duration || 0;
            formatsList.push({
              formatId: "mp3",
              ext: "mp3",
              quality: "Audio (MP3)",
              size: duration ? duration * 16e3 : null,
              note: "\u0641\u0642\u0637 \u0635\u062F\u0627 (\u0635\u0648\u062A\u06CC)"
            });
            const qualityMap = {
              "1080p": "1080p (Full HD)",
              "720p": "720p (HD)",
              "480p": "480p (Medium)",
              "360p": "360p (SD)",
              "240p": "240p (Low)"
            };
            const seenQualities = /* @__PURE__ */ new Set();
            for (const f of rawFormats) {
              const height = f.height;
              if (!height) continue;
              const qKey = height + "p";
              if (qualityMap[qKey] && !seenQualities.has(qKey)) {
                seenQualities.add(qKey);
                const duration2 = data.duration || 0;
                const estimatedAudioSize = 128 * 128 * duration2;
                let size = f.filesize || f.filesize_approx;
                if (!size && f.tbr && duration2) {
                  size = f.tbr * 128 * duration2;
                }
                if (!size && f.vbr && duration2) {
                  size = f.vbr * 128 * duration2 + estimatedAudioSize;
                }
                formatsList.push({
                  formatId: qKey,
                  ext: "mp4",
                  quality: qualityMap[qKey],
                  size: size || null,
                  note: f.fps ? `${f.fps}fps, ${f.vcodec || ""}` : ""
                });
              }
            }
            formatsList.sort((a, b) => {
              if (a.formatId === "mp3") return 1;
              if (b.formatId === "mp3") return -1;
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
    let thumbnail = null;
    let videoId = null;
    try {
      const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
      videoId = match ? match[1] : null;
      if (videoId) {
        thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      }
    } catch (e) {
    }
    if (videoId) {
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
      } catch (e) {
      }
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
        } catch (e) {
        }
      }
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
        } catch (e) {
        }
      }
    }
    return res.json({
      success: true,
      title: videoTitle,
      thumbnail,
      duration: 210,
      formats: [
        {
          formatId: "1080p",
          ext: "mp4",
          quality: "1080p (Full HD)",
          size: 48e6,
          note: "\u06A9\u06CC\u0641\u06CC\u062A \u0641\u0648\u0644 \u0627\u0686\u200C\u062F\u06CC"
        },
        {
          formatId: "720p",
          ext: "mp4",
          quality: "720p (HD)",
          size: 24e6,
          note: "\u06A9\u06CC\u0641\u06CC\u062A \u0627\u0686\u200C\u062F\u06CC"
        },
        {
          formatId: "480p",
          ext: "mp4",
          quality: "480p (Medium)",
          size: 12e6,
          note: "\u06A9\u06CC\u0641\u06CC\u062A \u0645\u062A\u0648\u0633\u0637"
        },
        {
          formatId: "360p",
          ext: "mp4",
          quality: "360p (SD)",
          size: 75e5,
          note: "\u06A9\u06CC\u0641\u06CC\u062A \u0645\u0639\u0645\u0648\u0644\u06CC"
        },
        {
          formatId: "mp3",
          ext: "mp3",
          quality: "Audio (MP3)",
          size: 45e5,
          note: "\u0635\u062F\u0627 \u0628\u0627 \u06A9\u06CC\u0641\u06CC\u062A \u0628\u0627\u0644\u0627"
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
  const destStorage = storageTarget || "local";
  const selectedStorage = destStorage !== "local" ? await getStorageById(destStorage) : null;
  const destStorageProvider = selectedStorage?.provider || (destStorage.startsWith("huggingface") ? "huggingface" : destStorage.startsWith("github") ? "github" : destStorage);
  const destParentId = resolveTargetFolderId(destStorage, parentId, targetFolderId);
  const gdriveFolder = destParentId;
  const hasCookieError = !cookies || cookies.trim().toLowerCase().includes("expired") || cookies.trim().toLowerCase().includes("error");
  const transferId = "youtube-" + Date.now();
  const isAudioOnly = format === "mp3";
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
    storageTarget: destStorage,
    url,
    format,
    parentId: destParentId
  };
  const ytDlpParts = ytdlpPath.trim().split(" ");
  const ytDlpExe = ytDlpParts[0];
  const ytDlpBaseArgs = ytDlpParts.slice(1);
  const isYtDlpPresent = ytDlpExe === "yt-dlp" || ytDlpExe.includes("python") || import_fs5.default.existsSync(ytDlpExe);
  if (isYtDlpPresent) {
    try {
      console.log(`[YouTube Downloader] Attempting real yt-dlp download from path: ${ytdlpPath}`);
      const baseTempDir = resolveAppTempDir(db.settings?.tempDirPath);
      const downloadDir = destStorage === "local" ? UPLOADS_DIR2 : baseTempDir;
      import_fs5.default.mkdirSync(downloadDir, { recursive: true });
      const filePrefix = `${Date.now()}-`;
      const outPath = import_path5.default.join(downloadDir, filePrefix + targetBaseTitle.replace(/[\\/:*?"<>|]/g, "_") + ".%(ext)s");
      activeTransfers[transferId]._targetPrefix = filePrefix;
      const args = [
        ...ytDlpBaseArgs,
        "--ffmpeg-location",
        ffmpegPath.trim(),
        "-o",
        outPath,
        "--newline",
        "--progress",
        "--no-colors",
        "--progress-template",
        "download:__ND_PROGRESS__%(progress.filename)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.fragment_index)s|%(progress.fragment_count)s",
        "--no-playlist",
        "--no-check-certificate"
      ];
      const fullCookiesPath = import_path5.default.isAbsolute(cookiesPath) ? cookiesPath : import_path5.default.resolve(process.cwd(), cookiesPath);
      if (import_fs5.default.existsSync(fullCookiesPath)) {
        args.push("--cookies", fullCookiesPath);
        console.log(`[YouTube Downloader] Using cookies file at: ${fullCookiesPath}`);
      } else if (cookies) {
        try {
          const parentDir = import_path5.default.dirname(fullCookiesPath);
          if (!import_fs5.default.existsSync(parentDir)) {
            import_fs5.default.mkdirSync(parentDir, { recursive: true });
          }
          import_fs5.default.writeFileSync(fullCookiesPath, cookies, "utf-8");
          args.push("--cookies", fullCookiesPath);
          console.log(`[YouTube Downloader] Dynamically created and used cookies file at: ${fullCookiesPath}`);
        } catch (cookieErr) {
          console.error("[YouTube Downloader] Failed to write cookies file:", cookieErr);
        }
      }
      if (isAudioOnly) {
        args.push("-x", "--audio-format", "mp3");
      } else {
        if (format === "1080p") args.push("-f", "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best");
        else if (format === "720p") args.push("-f", "bestvideo[height<=720]+bestaudio/best[height<=720]/best");
        else if (format === "480p") args.push("-f", "bestvideo[height<=480]+bestaudio/best[height<=480]/best");
        else if (format === "360p") args.push("-f", "bestvideo[height<=360]+bestaudio/best[height<=360]/best");
        args.push("--merge-output-format", "mp4");
      }
      args.push("--", url);
      const child = (0, import_child_process.spawn)(ytDlpExe, args, { shell: false });
      activeTransfers[transferId]._childProcess = child;
      activeTransfers[transferId].status = "fetching_metadata";
      broadcastTransfers();
      const ytDlpFileProgress = {};
      const streamOrder = [];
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
      const applyMonotonicDownloadPercent = (transfer, downloadPercent) => {
        const clampedRaw = Math.max(0, Math.min(100, downloadPercent));
        const mapped = destStorage && destStorage !== "local" ? Math.min(49, Math.round(clampedRaw / 100 * 49)) : Math.min(98, Math.round(clampedRaw / 100 * 98));
        highestStageProgress = Math.max(highestStageProgress, mapped);
        transfer.progress = Math.max(transfer.progress || 0, highestStageProgress);
      };
      const parseYtDlpProgressLine = (rawLine) => {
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
          const total = Number.isFinite(exactTotal) && exactTotal > 0 ? exactTotal : Number.isFinite(estimatedTotal) && estimatedTotal > 0 ? estimatedTotal : 0;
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
              fragIndex: Number.isFinite(fragIndex) && fragIndex > 0 ? fragIndex : void 0,
              fragCount: Number.isFinite(fragCount) && fragCount > 0 ? fragCount : void 0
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
              const fragItems = items.filter((i) => i.fragCount && i.fragCount > 0 && i.fragIndex);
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
              const multiplier = unit === "kib" || unit === "kb" ? 1024 : unit === "gib" || unit === "gb" ? 1024 * 1024 * 1024 : unit === "b" ? 1 : 1024 * 1024;
              const fallbackTotal = Math.round(sizeVal * multiplier);
              transfer.total = Math.max(transfer.total || 0, fallbackTotal);
              transfer.loaded = Math.max(transfer.loaded || 0, Math.round(percent / 100 * fallbackTotal));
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
      const outputBuffers = { stdout: "", stderr: "" };
      const consumeYtDlpOutput = (streamName, chunk) => {
        const combined = outputBuffers[streamName] + chunk.toString();
        const parts = combined.split(/\r\n|\n|\r/);
        outputBuffers[streamName] = parts.pop() || "";
        for (const line of parts) parseYtDlpProgressLine(line);
      };
      child.stdout.on("data", (data) => consumeYtDlpOutput("stdout", data));
      child.stderr.on("data", (data) => consumeYtDlpOutput("stderr", data));
      child.on("close", async (code) => {
        try {
          for (const streamName of ["stdout", "stderr"]) {
            if (outputBuffers[streamName]) parseYtDlpProgressLine(outputBuffers[streamName]);
          }
          console.log(`[yt-dlp] process finished with exit code ${code}`);
          if (code === 0) {
            activeTransfers[transferId].status = "merging_muxing";
            activeTransfers[transferId].progress = destStorage === "local" ? Math.max(activeTransfers[transferId].progress || 0, 99) : Math.max(activeTransfers[transferId].progress || 0, 49);
            broadcastTransfers();
            let finalFilePath = outPath;
            let finalFilename = targetFilename;
            const outputCandidates = import_fs5.default.existsSync(downloadDir) ? import_fs5.default.readdirSync(downloadDir).filter((name) => name.startsWith(filePrefix)).filter((name) => !/\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(name)).filter((name) => !/\.f\d+\.[^.]+$/i.test(name)).filter((name) => {
              try {
                return import_fs5.default.statSync(import_path5.default.join(downloadDir, name)).isFile();
              } catch {
                return false;
              }
            }) : [];
            if (!import_fs5.default.existsSync(finalFilePath) && outputCandidates.length > 0) {
              const expectedExtension = isAudioOnly ? ".mp3" : ".mp4";
              const chosen = outputCandidates.find((name) => name.toLowerCase().endsWith(expectedExtension)) || outputCandidates.sort((a, b) => import_fs5.default.statSync(import_path5.default.join(downloadDir, b)).size - import_fs5.default.statSync(import_path5.default.join(downloadDir, a)).size)[0];
              finalFilePath = import_path5.default.join(downloadDir, chosen);
              finalFilename = chosen.substring(filePrefix.length);
            }
            if (import_fs5.default.existsSync(finalFilePath) && import_fs5.default.statSync(finalFilePath).isFile() && import_fs5.default.statSync(finalFilePath).size > 0) {
              const stats = import_fs5.default.statSync(finalFilePath);
              const currentDb = getMetadata();
              const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e3);
              const ext = import_path5.default.extname(finalFilePath).toLowerCase().replace(".", "");
              let finalType = isAudioOnly ? "audio" : "video";
              let finalMime = isAudioOnly ? "audio/mpeg" : "video/mp4";
              if (["mp3", "wav", "ogg", "aac", "m4a", "opus"].includes(ext)) {
                finalType = "audio";
                finalMime = `audio/${ext === "mp3" ? "mpeg" : ext}`;
              } else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) {
                finalType = "video";
                finalMime = `video/${ext === "mkv" ? "x-matroska" : ext}`;
              }
              if (!isAudioOnly && !finalFilename.includes(`.${format}`)) {
                const fileExt = import_path5.default.extname(finalFilename);
                const fileBase = import_path5.default.basename(finalFilename, fileExt);
                finalFilename = `${fileBase}.${format}${fileExt}`;
              }
              let cloudRes = null;
              if (destStorage && destStorage !== "local") {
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
                  destStorage === "gdrive" ? gdriveFolder : void 0,
                  (loaded, total) => {
                    const transfer = activeTransfers[transferId];
                    if (!transfer) return;
                    const effectiveTotal = total > 0 ? total : stats.size;
                    const now = Date.now();
                    const elapsedMs = now - lastCloudUploadSample.time;
                    if (elapsedMs > 0 && loaded > lastCloudUploadSample.loaded) {
                      transfer.speed = Math.round((loaded - lastCloudUploadSample.loaded) * 1e3 / elapsedMs);
                      lastCloudUploadSample = { time: now, loaded };
                    }
                    transfer.loaded = effectiveTotal > 0 ? Math.min(loaded, effectiveTotal) : loaded;
                    transfer.total = effectiveTotal;
                    const nextCloudPct = effectiveTotal > 0 ? Math.min(99, 50 + Math.round(transfer.loaded / effectiveTotal * 50)) : 50;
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
                  activeTransfers[transferId].errorMessage = cloudRes.error || "\u062E\u0637\u0627 \u062F\u0631 \u0622\u067E\u0644\u0648\u062F \u0628\u0647 \u0641\u0636\u0627\u06CC \u0627\u0628\u0631\u06CC.";
                  activeTransfers[transferId].speed = 0;
                  broadcastTransfers();
                  return;
                }
                try {
                  for (const name of import_fs5.default.readdirSync(downloadDir)) {
                    if (name.startsWith(filePrefix)) import_fs5.default.rmSync(import_path5.default.join(downloadDir, name), { recursive: true, force: true });
                  }
                } catch (cleanupError) {
                  console.warn("[yt-dlp] Failed to clean temporary cloud-upload artifacts:", cleanupError);
                }
              }
              const newFile = {
                id: fileId,
                name: finalFilename,
                size: stats.size,
                type: finalType,
                parentId: destParentId,
                createdAt: (/* @__PURE__ */ new Date()).toISOString(),
                downloadUrl: `/api/files/download/${fileId}`,
                filePath: destStorage && destStorage !== "local" ? `cloud://${destStorageProvider}/${finalFilename}` : finalFilePath,
                sourceUrl: url,
                storageTarget: destStorageProvider,
                storage_provider: destStorageProvider,
                storageId: selectedStorage?.id || cloudRes?.storageId,
                is_private: selectedStorage?.is_private ?? cloudRes?.isPrivate ?? destStorage.endsWith("_private"),
                isRemoteUpload: true,
                is_remote_upload: true,
                cloudRef: cloudRes?.cloudRef,
                cloudFileId: cloudRes?.cloudFileId,
                cloudKey: cloudRes?.cloudKey,
                cloudIdentifier: cloudRes?.cloudIdentifier,
                identifier_or_folder: destStorageProvider === "archive" ? cloudRes?.cloudIdentifier || currentDb.settings?.cloud?.archiveIdentifier : destStorageProvider === "telegram" ? cloudRes?.telegramChatId || currentDb.settings?.cloud?.telegramChatId : void 0,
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
                for (const name of import_fs5.default.readdirSync(downloadDir)) {
                  if (name.startsWith(filePrefix)) import_fs5.default.rmSync(import_path5.default.join(downloadDir, name), { recursive: true, force: true });
                }
              } catch (cleanupError) {
                console.warn("[yt-dlp] Failed to clean missing-output artifacts:", cleanupError);
              }
              activeTransfers[transferId].status = "failed";
              activeTransfers[transferId].errorMessage = "\u0641\u0627\u06CC\u0644 \u0646\u0647\u0627\u06CC\u06CC \u067E\u0633 \u0627\u0632 \u067E\u0627\u06CC\u0627\u0646 \u062F\u0627\u0646\u0644\u0648\u062F \u0648 \u0627\u062F\u063A\u0627\u0645 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F\u061B \u0641\u0627\u06CC\u0644 \u0646\u0627\u0642\u0635 \u062B\u0628\u062A \u0646\u0634\u062F.";
              activeTransfers[transferId].speed = 0;
              broadcastTransfers();
            }
          } else {
            try {
              for (const name of import_fs5.default.readdirSync(downloadDir)) {
                if (name.startsWith(filePrefix)) import_fs5.default.rmSync(import_path5.default.join(downloadDir, name), { recursive: true, force: true });
              }
            } catch (cleanupError) {
              console.warn("[yt-dlp] Failed to clean incomplete output:", cleanupError);
            }
            activeTransfers[transferId].status = "failed";
            activeTransfers[transferId].speed = 0;
            if (!activeTransfers[transferId].errorMessage) {
              activeTransfers[transferId].errorMessage = `\u062E\u0637\u0627 \u062F\u0631 \u0627\u062C\u0631\u0627\u06CC \u0641\u0631\u0622\u06CC\u0646\u062F yt-dlp (\u06A9\u062F \u062E\u0631\u0648\u062C\u06CC: ${code}). \u0644\u0637\u0641\u0627\u064B \u06A9\u0648\u06A9\u06CC\u200C\u0647\u0627 \u06CC\u0627 \u0644\u06CC\u0646\u06A9 \u06CC\u0648\u062A\u06CC\u0648\u0628 \u062E\u0648\u062F \u0631\u0627 \u0645\u062C\u062F\u062F\u0627\u064B \u0686\u06A9 \u0646\u0645\u0627\u06CC\u06CC\u062F.`;
            }
            broadcastTransfers();
          }
        } catch (closeErr) {
          console.error("[yt-dlp] Post-download handler exception:", closeErr);
          if (activeTransfers[transferId]) {
            activeTransfers[transferId].status = "failed";
            activeTransfers[transferId].speed = 0;
            activeTransfers[transferId].errorMessage = closeErr?.message || "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0631\u062F\u0627\u0632\u0634 \u06CC\u0627 \u0622\u067E\u0644\u0648\u062F \u0641\u0627\u06CC\u0644 \u062F\u0627\u0646\u0644\u0648\u062F \u0634\u062F\u0647.";
            broadcastTransfers();
          }
        }
      });
      child.on("error", (err) => {
        console.error("[yt-dlp] Child process failed with spawning error:", err);
        try {
          for (const name of import_fs5.default.readdirSync(downloadDir)) {
            if (name.startsWith(filePrefix)) import_fs5.default.rmSync(import_path5.default.join(downloadDir, name), { recursive: true, force: true });
          }
        } catch (cleanupError) {
          console.warn("[yt-dlp] Failed to clean spawn-error output:", cleanupError);
        }
        activeTransfers[transferId].status = "failed";
        activeTransfers[transferId].speed = 0;
        activeTransfers[transferId].errorMessage = `\u0627\u062C\u0631\u0627\u06CC yt-dlp \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F: ${err.message || err}`;
        broadcastTransfers();
      });
    } catch (e) {
      console.error("[yt-dlp] Spawn handler exception:", e);
      activeTransfers[transferId].status = "failed";
      activeTransfers[transferId].speed = 0;
      activeTransfers[transferId].errorMessage = `\u0627\u062C\u0631\u0627\u06CC yt-dlp \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F: ${e?.message || e}`;
      broadcastTransfers();
    }
  } else {
    activeTransfers[transferId].status = "failed";
    activeTransfers[transferId].errorMessage = `\u0641\u0627\u06CC\u0644 \u0627\u062C\u0631\u0627\u06CC\u06CC yt-dlp \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F: ${ytDlpExe}`;
    broadcastTransfers();
  }
  broadcastTransfers();
  res.json({ success: true, transferId, name: targetFilename });
});
app.get("/api/transfers/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.setHeader("Content-Encoding", "none");
  res.flushHeaders();
  const sanitizedTransfers = Object.values(activeTransfers).map(sanitizeTransfer);
  res.write(`data: ${JSON.stringify(sanitizedTransfers)}

`);
  sseClients.push(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(`: keepalive

`);
    } catch (e) {
      clearInterval(heartbeat);
    }
  }, 15e3);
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
app.post("/api/torrent/info", upload.single("torrentFile"), async (req, res) => {
  try {
    let buffer;
    if (req.file) {
      if (req.file.buffer) {
        buffer = req.file.buffer;
      } else if (req.file.path && import_fs5.default.existsSync(req.file.path)) {
        buffer = import_fs5.default.readFileSync(req.file.path);
        try {
          import_fs5.default.unlinkSync(req.file.path);
        } catch (e) {
        }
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
      metadata
    });
  } catch (err) {
    console.error("[Torrent Info Error]:", err?.message);
    return res.status(500).json({ success: false, message: err?.message || "Failed to inspect torrent metadata" });
  }
});
async function runTorrentDownload(transferId, params) {
  const {
    magnet,
    infoHash,
    selectedIndices = [],
    customFileNames = {},
    destStorage = "local",
    destParentId = null,
    telegramCaption = "",
    customName,
    zipFiles = false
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
    const tempDir = transfer._tempDir || import_path5.default.join(baseTempDir, "wt_" + transferId);
    if (!import_fs5.default.existsSync(tempDir)) {
      import_fs5.default.mkdirSync(tempDir, { recursive: true });
    }
    let torrent = infoHash ? await client.get(infoHash) : null;
    if (!torrent) {
      torrent = client.add(torrentSource, {
        path: tempDir,
        announce: defaultTrackers,
        maxConns: 55
      });
    }
    transfer._torrent = torrent;
    const updateTorrentSwarmStats = () => {
      const peerCount = Math.max(
        torrent.numPeers || 0,
        torrent.wires ? torrent.wires.length : 0,
        torrent._peers ? torrent._peers.size : 0
      );
      const seederWires = torrent.wires ? torrent.wires.filter((w) => w.isSeeder).length : 0;
      transfer.peers = peerCount;
      transfer.seeds = seederWires > 0 ? seederWires : peerCount;
    };
    torrent.on("wire", updateTorrentSwarmStats);
    torrent.on("peer", updateTorrentSwarmStats);
    await new Promise((resolve, reject) => {
      let isResolved = false;
      const onErr = (err) => {
        console.error(`[Torrent ${transferId}] background error:`, err?.message);
        if (!isResolved) {
          isResolved = true;
          reject(err);
        }
      };
      torrent.on("error", onErr);
      const onReady = () => {
        if (!isResolved) {
          isResolved = true;
          resolve();
        }
      };
      if (torrent.ready || torrent.files && torrent.files.length > 0) {
        onReady();
      } else {
        torrent.once("ready", onReady);
      }
    });
    if (!transfer.name || transfer.name === "Torrent Download") {
      transfer.name = customName || torrent.name;
    }
    const chosenFiles = [];
    torrent.files.forEach((file, idx) => {
      file._index = idx;
      if (selectedIndices.length === 0 || selectedIndices.includes(idx)) {
        file.select();
        chosenFiles.push(file);
      } else {
        file.deselect();
      }
    });
    const totalSelectedBytes = chosenFiles.reduce((acc, f) => acc + (f.length || 0), 0);
    transfer.total = totalSelectedBytes;
    transfer.status = "downloading";
    broadcastTransfers();
    torrent.on("download", () => {
      if (transfer.status === "paused") return;
      let loaded = 0;
      for (const f of chosenFiles) {
        loaded += f.downloaded || 0;
      }
      transfer.loaded = loaded;
      const rawProgress = totalSelectedBytes > 0 ? loaded / totalSelectedBytes : torrent.progress;
      if (destStorage !== "local") {
        transfer.progress = Math.min(50, Math.round(rawProgress * 50));
      } else {
        transfer.progress = Math.min(99, Math.round(rawProgress * 100));
      }
      transfer.speed = torrent.downloadSpeed || 0;
      updateTorrentSwarmStats();
    });
    await new Promise((resolve, reject) => {
      const checkDone = () => {
        const allDone = chosenFiles.length > 0 && chosenFiles.every((f) => f.progress === 1);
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
      torrent.once("error", (err) => {
        torrent.removeListener("download", onDownloadTick);
        torrent.removeListener("done", onDone);
        reject(err);
      });
    });
    transfer.status = destStorage === "local" ? "finalizing_local" : "streaming_to_cloud";
    transfer.progress = destStorage === "local" ? 99 : 50;
    broadcastTransfers();
    const storageInstance = destStorage !== "local" ? await getStorageById(destStorage) : null;
    const finalProvider = storageInstance ? storageInstance.provider : destStorage;
    let previousFilesCloudLoaded = 0;
    let lastCloudSpeedSample = { time: Date.now(), loaded: 0 };
    transfer.speed = 0;
    if (zipFiles && chosenFiles.length > 0) {
      const zipFileName = (customName || torrent.name || "Torrent_Archive").replace(/[\\/:"*?<>|]+/g, "_") + ".zip";
      const zipFilePath = import_path5.default.join(import_path5.default.dirname(tempDir), `${transferId}.zip`);
      transfer.status = "finalizing_local";
      transfer.progress = 50;
      broadcastTransfers();
      const output = import_fs5.default.createWriteStream(zipFilePath);
      const archive = new import_archiver.ZipArchive({ zlib: { level: 0 } });
      const zipPromise = new Promise((resolve, reject) => {
        output.on("close", () => resolve(true));
        archive.on("error", reject);
      });
      archive.pipe(output);
      for (const file of chosenFiles) {
        const filePath = import_path5.default.join(tempDir, file.path);
        if (import_fs5.default.existsSync(filePath)) {
          const effectiveFileName = resolveTorrentFileName(file, customFileNames, file._index);
          archive.file(filePath, { name: effectiveFileName });
        }
      }
      await archive.finalize();
      await zipPromise;
      const fileSize = import_fs5.default.statSync(zipFilePath).size;
      const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e4);
      transfer.total = fileSize;
      transfer.loaded = 0;
      if (destStorage === "local") {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const savePath = import_path5.default.join(UPLOADS_DIR2, `${uniqueSuffix}-${zipFileName}`);
        import_fs5.default.copyFileSync(zipFilePath, savePath);
        const newFile = {
          id: fileId,
          name: zipFileName,
          size: fileSize,
          type: "archive",
          parentId: destParentId === "null" ? null : destParentId,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          downloadUrl: `/api/files/download/${fileId}`,
          filePath: savePath,
          sourceUrl: magnet || `torrent:${infoHash}`,
          storageTarget: "local",
          storage_provider: "local",
          is_private: false,
          isRemoteUpload: true,
          is_remote_upload: true
        };
        db.files.push(newFile);
        db.stats.totalUploadedBytes += fileSize;
        transfer.loaded = fileSize;
        transfer.total = fileSize;
      } else {
        transfer.status = "streaming_to_cloud";
        transfer.progress = 50;
        broadcastTransfers();
        const onCloudProgress = (fileLoaded, reportedTotal) => {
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
            transfer.speed = Math.round((fileLoaded - lastCloudSpeedSample.loaded) * 1e3 / elapsedMs);
          }
          lastCloudSpeedSample = { time: now, loaded: fileLoaded };
          transfer.loaded = fileLoaded;
          transfer.total = reportedTotal || fileSize;
          transfer.progress = transfer.total > 0 ? 50 + Math.min(50, Math.round(fileLoaded / transfer.total * 50)) : 50;
        };
        let cloudRes;
        if (storageInstance) {
          cloudRes = await uploadToStorageInstance(
            storageInstance.id,
            zipFilePath,
            zipFileName,
            "application/zip",
            fileSize,
            onCloudProgress,
            telegramCaption
          );
        } else {
          const readStream = import_fs5.default.createReadStream(zipFilePath, { highWaterMark: 64 * 1024 });
          cloudRes = await streamToCloudStorage(
            readStream,
            zipFileName,
            "application/zip",
            fileSize,
            destStorage,
            db.settings.cloud || {},
            onCloudProgress,
            destStorage === "gdrive" ? destParentId || "root" : void 0,
            telegramCaption
          );
        }
        if (cloudRes && cloudRes.success) {
          transfer.loaded = fileSize;
          transfer.total = fileSize;
          const newFile = {
            id: fileId,
            name: zipFileName,
            size: fileSize,
            type: "archive",
            parentId: destParentId === "null" ? null : destParentId,
            createdAt: (/* @__PURE__ */ new Date()).toISOString(),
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
            telegramMessageId: cloudRes.messageId
          };
          db.files.push(newFile);
          db.stats.totalUploadedBytes += fileSize;
        } else {
          throw new Error(cloudRes?.error || "Cloud upload of the torrent ZIP failed.");
        }
      }
      try {
        import_fs5.default.unlinkSync(zipFilePath);
      } catch (e) {
      }
    } else {
      const totalUploadBytes = chosenFiles.reduce((sum, file) => {
        const selectedPath = import_path5.default.join(tempDir, file.path);
        return sum + (import_fs5.default.existsSync(selectedPath) ? import_fs5.default.statSync(selectedPath).size : 0);
      }, 0);
      transfer.total = totalUploadBytes;
      transfer.loaded = 0;
      for (const file of chosenFiles) {
        const filePath = import_path5.default.join(tempDir, file.path);
        if (!import_fs5.default.existsSync(filePath)) continue;
        const effectiveFileName = resolveTorrentFileName(file, customFileNames, file._index);
        const fileSize = import_fs5.default.statSync(filePath).size;
        const ext = import_path5.default.extname(effectiveFileName).toLowerCase().replace(".", "");
        let type = "raw";
        if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) type = "image";
        else if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) type = "video";
        else if (["mp3", "wav", "ogg", "aac", "flac"].includes(ext)) type = "audio";
        else if (["pdf"].includes(ext)) type = "pdf";
        else if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext)) type = "document";
        else if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso"].includes(ext)) type = "archive";
        const mimeType = getContentTypeForFile(effectiveFileName);
        const fileId = "file-" + Date.now() + "-" + Math.round(Math.random() * 1e4);
        if (destStorage === "local") {
          const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
          const savePath = import_path5.default.join(UPLOADS_DIR2, `${uniqueSuffix}-${effectiveFileName}`);
          import_fs5.default.copyFileSync(filePath, savePath);
          const newFile = {
            id: fileId,
            name: effectiveFileName,
            size: fileSize,
            type,
            parentId: destParentId === "null" ? null : destParentId,
            createdAt: (/* @__PURE__ */ new Date()).toISOString(),
            downloadUrl: `/api/files/download/${fileId}`,
            filePath: savePath,
            sourceUrl: magnet || `torrent:${infoHash}`,
            storageTarget: "local",
            storage_provider: "local",
            is_private: false,
            isRemoteUpload: true,
            is_remote_upload: true
          };
          db.files.push(newFile);
          db.stats.totalUploadedBytes += fileSize;
        } else {
          let cloudRes;
          const onCloudProgress = (fileLoaded, reportedTotal) => {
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
              transfer.speed = Math.round((totalCloudLoaded - lastCloudSpeedSample.loaded) * 1e3 / elapsedMs);
            }
            lastCloudSpeedSample = { time: now, loaded: totalCloudLoaded };
            transfer.loaded = totalCloudLoaded;
            transfer.total = totalUploadBytes;
            transfer.progress = totalUploadBytes > 0 ? 50 + Math.min(50, Math.round(totalCloudLoaded / totalUploadBytes * 50)) : 50;
          };
          if (storageInstance) {
            cloudRes = await uploadToStorageInstance(
              storageInstance.id,
              filePath,
              effectiveFileName,
              mimeType,
              fileSize,
              onCloudProgress,
              telegramCaption
            );
          } else {
            const readStream = import_fs5.default.createReadStream(filePath, { highWaterMark: 64 * 1024 });
            cloudRes = await streamToCloudStorage(
              readStream,
              effectiveFileName,
              mimeType,
              fileSize,
              destStorage,
              db.settings.cloud || {},
              onCloudProgress,
              destStorage === "gdrive" ? destParentId || "root" : void 0,
              telegramCaption
            );
          }
          if (!cloudRes || !cloudRes.success) {
            throw new Error(cloudRes?.error || `Cloud upload failed for ${effectiveFileName}.`);
          }
          previousFilesCloudLoaded += fileSize;
          if (cloudRes && cloudRes.success) {
            const newFile = {
              id: fileId,
              name: effectiveFileName,
              size: fileSize,
              type,
              parentId: destParentId === "null" ? null : destParentId,
              createdAt: (/* @__PURE__ */ new Date()).toISOString(),
              downloadUrl: cloudRes.directDownloadUrl || `/api/files/download/${fileId}`,
              filePath: `cloud://${finalProvider}/${effectiveFileName}`,
              sourceUrl: magnet || `torrent:${infoHash}`,
              storageTarget: finalProvider,
              storage_provider: finalProvider,
              storageId: storageInstance?.id,
              is_private: false,
              isRemoteUpload: true,
              is_remote_upload: true,
              cloudRef: cloudRes.cloudRef,
              cloudFileId: cloudRes.cloudFileId,
              cloudKey: cloudRes.cloudKey,
              cloudIdentifier: cloudRes.cloudIdentifier,
              identifier_or_folder: finalProvider === "archive" ? cloudRes.cloudIdentifier || db.settings?.cloud?.archiveIdentifier : finalProvider === "telegram" ? cloudRes.telegramChatId || db.settings?.cloud?.telegramChatId : void 0,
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
      const finalUploadTotal = zipFiles ? transfer.total || 0 : previousFilesCloudLoaded || transfer.total || 0;
      transfer.total = finalUploadTotal;
      transfer.loaded = finalUploadTotal;
    } else {
      transfer.loaded = transfer.total;
    }
    try {
      torrent.destroy();
    } catch (e) {
    }
    try {
      import_fs5.default.rmSync(tempDir, { recursive: true, force: true });
    } catch (e) {
    }
    transfer.status = "completed";
    transfer.progress = 100;
    transfer.loaded = transfer.total;
    transfer.speed = 0;
    broadcastTransfers();
  } catch (err) {
    console.error(`[Torrent] Transfer ${transferId} failed:`, err?.message);
    transfer.status = "failed";
    transfer.errorMessage = err?.message || "Torrent download failed";
    transfer.speed = 0;
    try {
      if (transfer._torrent) transfer._torrent.destroy();
      const failedTempDir = transfer._tempDir;
      if (failedTempDir) {
        const failedZipPath = import_path5.default.join(import_path5.default.dirname(failedTempDir), `${transferId}.zip`);
        if (import_fs5.default.existsSync(failedZipPath)) import_fs5.default.unlinkSync(failedZipPath);
        if (import_fs5.default.existsSync(failedTempDir)) import_fs5.default.rmSync(failedTempDir, { recursive: true, force: true });
      }
    } catch (cleanupError) {
      console.warn(`[Torrent] Cleanup after failure was incomplete:`, cleanupError);
    }
    broadcastTransfers();
  }
}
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
      zipFiles = false
    } = req.body;
    if (!magnet && !infoHash) {
      return res.status(400).json({ success: false, message: "Missing magnet URI or torrent infoHash" });
    }
    const effectiveSelectedIndices = Array.isArray(selectedIndices) ? [...selectedIndices] : [];
    const effectiveCustomFileNames = { ...customFileNames || {} };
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
    const tempDir = import_path5.default.join(baseTempDir, "wt_" + transferId);
    activeTransfers[transferId] = {
      id: transferId,
      name: customName || "Torrent Download",
      progress: 0,
      status: "connecting",
      total: 0,
      loaded: 0,
      type: "torrent",
      storageTarget: destStorage,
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
      _zipFiles: zipFiles
    };
    broadcastTransfers();
    runTorrentDownload(transferId, {
      magnet,
      infoHash,
      selectedIndices: effectiveSelectedIndices,
      customFileNames: effectiveCustomFileNames,
      destStorage,
      destParentId,
      telegramCaption,
      customName,
      zipFiles
    });
    return res.json({ success: true, transferId, name: activeTransfers[transferId].name });
  } catch (err) {
    console.error("[Torrent Download Error]:", err?.message);
    return res.status(500).json({ success: false, message: err?.message || "Failed to start torrent download" });
  }
});
app.post("/api/transfers/:id/pause", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (!transfer) return res.status(404).json({ success: false, message: "Transfer not found" });
  transfer._prevStatus = transfer.status;
  if (transfer._torrent) {
    try {
      transfer._torrent.pause();
    } catch (e) {
    }
  }
  if (transfer._childProcess) {
    try {
      transfer._childProcess.kill("SIGSTOP");
    } catch (e) {
    }
  }
  if (transfer._stream) {
    try {
      transfer._stream.pause();
    } catch (e) {
    }
  }
  transfer.status = "paused";
  transfer.speed = 0;
  broadcastTransfers();
  res.json({ success: true, status: "paused" });
});
app.post("/api/transfers/:id/resume", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (!transfer) return res.status(404).json({ success: false, message: "Transfer not found" });
  if (transfer._torrent) {
    try {
      transfer._torrent.resume();
    } catch (e) {
    }
  }
  if (transfer._childProcess) {
    try {
      transfer._childProcess.kill("SIGCONT");
    } catch (e) {
    }
  }
  if (transfer._stream) {
    try {
      transfer._stream.resume();
    } catch (e) {
    }
  }
  transfer.status = transfer._prevStatus || (transfer.type === "torrent" ? "downloading" : "streaming_to_cloud");
  broadcastTransfers();
  res.json({ success: true, status: transfer.status });
});
app.post("/api/torrent/retry/:id", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (transfer && transfer.type === "torrent") {
    transfer.status = "connecting";
    transfer.errorMessage = void 0;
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
      zipFiles: transfer._zipFiles
    });
    return res.json({ success: true, status: "restarted" });
  }
  return res.status(404).json({ success: false, message: "Torrent transfer not found" });
});
app.delete("/api/transfers/:id", (req, res) => {
  const transfer = activeTransfers[req.params.id];
  if (transfer) {
    if (transfer.status === "completed") {
      delete activeTransfers[req.params.id];
      broadcastTransfers();
      return res.json({ success: true });
    }
    if (transfer._abortController) {
      try {
        transfer._abortController.abort();
      } catch (e) {
      }
    }
    if (transfer._childProcess) {
      try {
        transfer._childProcess.kill("SIGKILL");
      } catch (e) {
      }
    }
    if (transfer._torrent) {
      try {
        transfer._torrent.destroy();
      } catch (e) {
      }
    }
    if (transfer._tempDir && import_fs5.default.existsSync(transfer._tempDir)) {
      try {
        import_fs5.default.rmSync(transfer._tempDir, { recursive: true, force: true });
      } catch (e) {
      }
    }
    const currentMeta = getMetadata();
    const isSavedUserFile = (filePathToCheck) => {
      if (!filePathToCheck) return false;
      return (currentMeta.files || []).some((f) => f.filePath === filePathToCheck);
    };
    if (transfer._targetPath && import_fs5.default.existsSync(transfer._targetPath) && !isSavedUserFile(transfer._targetPath)) {
      try {
        import_fs5.default.unlinkSync(transfer._targetPath);
      } catch (e) {
      }
    }
    if (transfer._targetPrefix) {
      try {
        const baseTempDir = resolveAppTempDir(currentMeta.settings?.tempDirPath);
        if (import_fs5.default.existsSync(baseTempDir)) {
          import_fs5.default.readdirSync(baseTempDir).forEach((file) => {
            if (file.startsWith(transfer._targetPrefix)) {
              const fullP = import_path5.default.join(baseTempDir, file);
              if (!isSavedUserFile(fullP)) {
                try {
                  import_fs5.default.unlinkSync(fullP);
                } catch (e) {
                }
              }
            }
          });
        }
        if (import_fs5.default.existsSync(UPLOADS_DIR2)) {
          import_fs5.default.readdirSync(UPLOADS_DIR2).forEach((file) => {
            if (file.startsWith(transfer._targetPrefix)) {
              const fullP = import_path5.default.join(UPLOADS_DIR2, file);
              const isIncompleteTemp = /\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(file);
              if (isIncompleteTemp && !isSavedUserFile(fullP)) {
                try {
                  import_fs5.default.unlinkSync(fullP);
                } catch (e) {
                }
              }
            }
          });
        }
      } catch (e) {
      }
    }
    delete activeTransfers[req.params.id];
    broadcastTransfers();
  }
  res.json({ success: true });
});
app.delete("/api/transfers", (req, res) => {
  const currentMeta = getMetadata();
  const baseTempDir = resolveAppTempDir(currentMeta.settings?.tempDirPath);
  const isSavedUserFile = (filePathToCheck) => {
    if (!filePathToCheck) return false;
    return (currentMeta.files || []).some((f) => f.filePath === filePathToCheck);
  };
  Object.keys(activeTransfers).forEach((key) => {
    const transfer = activeTransfers[key];
    if (transfer.status === "completed") {
      delete activeTransfers[key];
      return;
    }
    if (transfer._abortController) {
      try {
        transfer._abortController.abort();
      } catch (e) {
      }
    }
    if (transfer._childProcess) {
      try {
        transfer._childProcess.kill("SIGKILL");
      } catch (e) {
      }
    }
    if (transfer._torrent) {
      try {
        transfer._torrent.destroy();
      } catch (e) {
      }
    }
    if (transfer._tempDir && import_fs5.default.existsSync(transfer._tempDir)) {
      try {
        import_fs5.default.rmSync(transfer._tempDir, { recursive: true, force: true });
      } catch (e) {
      }
    }
    if (transfer._targetPath && import_fs5.default.existsSync(transfer._targetPath) && !isSavedUserFile(transfer._targetPath)) {
      try {
        import_fs5.default.unlinkSync(transfer._targetPath);
      } catch (e) {
      }
    }
    if (transfer._targetPrefix) {
      try {
        if (import_fs5.default.existsSync(baseTempDir)) {
          import_fs5.default.readdirSync(baseTempDir).forEach((file) => {
            if (file.startsWith(transfer._targetPrefix)) {
              const fullP = import_path5.default.join(baseTempDir, file);
              if (!isSavedUserFile(fullP)) {
                try {
                  import_fs5.default.unlinkSync(fullP);
                } catch (e) {
                }
              }
            }
          });
        }
        if (import_fs5.default.existsSync(UPLOADS_DIR2)) {
          import_fs5.default.readdirSync(UPLOADS_DIR2).forEach((file) => {
            if (file.startsWith(transfer._targetPrefix)) {
              const fullP = import_path5.default.join(UPLOADS_DIR2, file);
              const isIncompleteTemp = /\.part(?:[-.]|$)|\.ytdl(?:[-.]|$)|\.temp(?:[-.]|$)/i.test(file);
              if (isIncompleteTemp && !isSavedUserFile(fullP)) {
                try {
                  import_fs5.default.unlinkSync(fullP);
                } catch (e) {
                }
              }
            }
          });
        }
      } catch (e) {
      }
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
app.post("/api/files/move", (req, res) => {
  const { itemIds, type, targetFolderId } = req.body;
  if (!itemIds || !Array.isArray(itemIds)) {
    return res.status(400).json({ success: false, message: "itemIds array is required" });
  }
  const db = getMetadata();
  const folderId = targetFolderId === "null" || !targetFolderId || targetFolderId === "root" ? null : targetFolderId;
  const isVirtualCloudFolder = folderId && (folderId.startsWith("gdrive-folder-") || folderId.startsWith("b2-folder-"));
  if (folderId !== null && !isVirtualCloudFolder) {
    const targetFolder = db.folders.find((f) => f.id === folderId);
    if (!targetFolder) {
      return res.status(404).json({ success: false, message: "Target folder does not exist" });
    }
  }
  let movedCount = 0;
  if (type === "folder") {
    const isDescendant = (parent, child, visited = /* @__PURE__ */ new Set()) => {
      if (parent === null) return false;
      if (parent === child) return true;
      if (visited.has(parent)) return false;
      visited.add(parent);
      const parentFolder = db.folders.find((f) => f.id === parent);
      if (!parentFolder) return false;
      return isDescendant(parentFolder.parentId, child, visited);
    };
    db.folders = db.folders.map((f) => {
      if (itemIds.includes(f.id)) {
        if (f.id === folderId || isDescendant(folderId, f.id)) {
          return f;
        }
        movedCount++;
        return { ...f, parentId: folderId };
      }
      return f;
    });
  } else {
    let cloudTarget = null;
    db.files = db.files.map((f) => {
      if (itemIds.includes(f.id)) {
        movedCount++;
        const prevTarget = f.storageTarget;
        const updatedFile = { ...f, parentId: folderId };
        if (cloudTarget) {
          updatedFile.storageTarget = cloudTarget;
          updatedFile.storage_provider = cloudTarget;
          if ((!prevTarget || prevTarget === "local") && import_fs5.default.existsSync(f.filePath)) {
            console.log(`[Move To Cloud] Forwarding moved local file "${f.name}" to ${cloudTarget}...`);
            forwardToCloudStorage(f.filePath, f.name, f.type || "file", cloudTarget, db.settings.cloud || {}).then((res2) => {
              if (res2.success) {
                const currDb = getMetadata();
                const targetIdx = currDb.files.findIndex((item) => item.id === f.id);
                if (targetIdx !== -1) {
                  if (res2.cloudRef) currDb.files[targetIdx].cloudRef = res2.cloudRef;
                  if (res2.cloudIdentifier) currDb.files[targetIdx].cloudIdentifier = res2.cloudIdentifier;
                  if (res2.cloudKey) currDb.files[targetIdx].cloudKey = res2.cloudKey;
                  if (res2.cloudFileId) currDb.files[targetIdx].cloudFileId = res2.cloudFileId;
                  saveMetadata(currDb);
                }
              }
            }).catch((err) => console.error("[Move To Cloud Forwarding Error]", err));
          }
        }
        return updatedFile;
      }
      return f;
    });
  }
  saveMetadata(db);
  res.json({ success: true, movedCount, message: `Successfully moved ${movedCount} items.` });
});
app.post("/api/files/rename", async (req, res) => {
  const { id, type, newName } = req.body;
  if (!id || !newName) {
    return res.status(400).json({ success: false, message: "ID and new name are required" });
  }
  const db = getMetadata();
  if (type === "folder") {
    const folder = db.folders.find((f) => f.id === id);
    if (!folder) return res.status(404).json({ success: false, message: "Folder not found" });
    folder.name = newName;
    saveMetadata(db);
  } else {
    const file = db.files.find((f) => f.id === id);
    if (!file) return res.status(404).json({ success: false, message: "File not found" });
    const oldExt = import_path5.default.extname(file.name);
    const newExt = import_path5.default.extname(newName);
    const finalNewName = oldExt && !newExt ? newName + oldExt : newName;
    const isCloudFile = file.storageTarget && file.storageTarget !== "local" || file.storage_provider && file.storage_provider !== "local" || file.telegramMessageId || file.filePath?.startsWith("telegram://") || file.filePath?.startsWith("cloud://");
    if (isCloudFile) {
      renameFileOnCloudStorage(file, finalNewName, db.settings.cloud || {}).catch((err) => {
        console.error("[Cloud Rename Async Error]", err);
      });
    }
    file.name = finalNewName;
    saveMetadata(db);
  }
  res.json({ success: true, message: "Successfully renamed." });
});
app.post("/api/files/delete", async (req, res) => {
  const { id, type } = req.body;
  if (!id) {
    return res.status(400).json({ success: false, message: "ID is required" });
  }
  const db = getMetadata();
  if (type === "folder") {
    const getFolderDescendantIds = (folderId) => {
      let ids = [folderId];
      const children = db.folders.filter((f) => f.parentId === folderId);
      for (const child of children) {
        ids = [...ids, ...getFolderDescendantIds(child.id)];
      }
      return ids;
    };
    const targetFolderIds = getFolderDescendantIds(id);
    deleteMultipleFoldersFromDb(targetFolderIds);
    db.folders = db.folders.filter((f) => !targetFolderIds.includes(f.id));
    const filesToDelete = db.files.filter((f) => f.parentId && targetFolderIds.includes(f.parentId));
    for (const f of filesToDelete) {
      const isCloud = f.storageTarget && f.storageTarget !== "local" || f.storage_provider && f.storage_provider !== "local" || f.storageId || f.telegramMessageId != null || typeof f.filePath === "string" && f.filePath.startsWith("telegram_") || typeof f.filePath === "string" && f.filePath.startsWith("telegram://") || typeof f.filePath === "string" && f.filePath.startsWith("cloud://");
      if (isCloud) {
        try {
          await deleteFromCloudStorage(f, db.settings?.cloud || {});
        } catch (err) {
          console.error("[Cloud Delete Sync Error on Folder Delete]", err);
        }
      }
      if (import_fs5.default.existsSync(f.filePath)) {
        try {
          import_fs5.default.unlinkSync(f.filePath);
        } catch (e) {
          console.error("Error deleting physical file:", e);
        }
      }
      deleteFileFromDb(f.id);
    }
    db.files = db.files.filter((f) => !(f.parentId && targetFolderIds.includes(f.parentId)));
  } else {
    const fileIndex = db.files.findIndex((f) => f.id === id);
    if (fileIndex !== -1) {
      const file = db.files[fileIndex];
      const isCloud = file.storageTarget && file.storageTarget !== "local" || file.storage_provider && file.storage_provider !== "local" || file.storageId || file.telegramMessageId != null || typeof file.filePath === "string" && file.filePath.startsWith("telegram_") || typeof file.filePath === "string" && file.filePath.startsWith("telegram://") || typeof file.filePath === "string" && file.filePath.startsWith("cloud://");
      if (isCloud) {
        try {
          await deleteFromCloudStorage(file, db.settings?.cloud || {});
        } catch (err) {
          console.error("[Cloud Delete Sync Error on Single File Delete]", err);
        }
      }
      if (import_fs5.default.existsSync(file.filePath)) {
        try {
          import_fs5.default.unlinkSync(file.filePath);
        } catch (e) {
          console.error("Error deleting physical file:", e);
        }
      }
      deleteFileFromDb(file.id);
      db.files.splice(fileIndex, 1);
    }
  }
  saveMetadata(db);
  triggerBackgroundQuotaRecalculate();
  res.json({ success: true, message: "Successfully deleted." });
});
function handleResumableFileTransfer(req, res, filePath, fileName, isAttachment, defaultMime) {
  if (!import_fs5.default.existsSync(filePath)) {
    return res.status(404).send("File not found on server");
  }
  const stat = import_fs5.default.statSync(filePath);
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
  if (req.method === "HEAD") {
    res.setHeader("Content-Length", fileSize);
    return res.status(200).end();
  }
  const range = req.headers.range;
  if (!range) {
    res.setHeader("Content-Length", fileSize);
    res.status(200);
    const fileStream2 = import_fs5.default.createReadStream(filePath);
    fileStream2.on("error", (err) => {
      console.error("[Download Stream Error]", err);
      if (!res.headersSent) res.status(500).send("Error reading file stream");
    });
    return fileStream2.pipe(res);
  }
  const match = range.match(/bytes=\s*(\d*)-(\d*)/i);
  if (!match) {
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.status(416).send("Requested Range Not Satisfiable");
  }
  const [, startStr, endStr] = match;
  let start;
  let end;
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
  const fileStream = import_fs5.default.createReadStream(filePath, { start, end });
  fileStream.on("error", (err) => {
    console.error("[Partial Stream Error]", err);
    if (!res.headersSent) res.status(500).send("Error reading range file stream");
  });
  fileStream.pipe(res);
}
app.all("/api/files/download/:id", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }
  const db = getMetadata();
  const rawId = req.params.id;
  let file = db.files.find((f) => f.id === rawId);
  const cfg = db.settings?.cloud || {};
  const isDirectGDrive = rawId.startsWith("gdrive-");
  const gdriveFileId = file?.cloudFileId || file?.cloudRef || (isDirectGDrive ? rawId.replace(/^gdrive-/, "") : null);
  if (!file && !isDirectGDrive) {
    return res.status(404).send("File not found");
  }
  if (file && req.method === "GET" && !req.headers.range) {
    db.stats.totalDownloadedBytes += file.size || 0;
    saveMetadata(db);
  }
  let storageInst = null;
  const legacyStorageId = file?.storageTarget?.startsWith("storage_") ? file.storageTarget : void 0;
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
  const gdClientId = creds.clientId || cfg.gdriveClientId;
  const gdClientSecret = creds.clientSecret || cfg.gdriveClientSecret;
  const gdRefreshToken = creds.refreshToken || cfg.gdriveRefreshToken;
  if ((resolvedStorageTarget === "gdrive" || isDirectGDrive) && gdriveFileId && gdClientId && gdClientSecret && gdRefreshToken) {
    try {
      const oauth2Client = new import_googleapis3.google.auth.OAuth2(
        gdClientId.trim(),
        gdClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: gdRefreshToken.trim() });
      await oauth2Client.getAccessToken().catch(() => {
      });
      const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
      const reqHeaders = {};
      if (req.headers.range) {
        reqHeaders["Range"] = req.headers.range;
      }
      const driveStream = await drive.files.get(
        { fileId: gdriveFileId, alt: "media" },
        { responseType: "stream", headers: reqHeaders }
      );
      const status = driveStream.status === 206 || req.headers.range ? 206 : driveStream.status || 200;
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
      return driveStream.data.pipe(res);
    } catch (gdErr) {
      console.error("[GDrive Download Stream Error]", gdErr);
    }
  }
  if (!file) {
    return res.status(404).send("File not found");
  }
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
      const s3 = new import_client_s33.S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: b2KeyId.trim(),
          secretAccessKey: b2AppKey.trim()
        },
        forcePathStyle: true
      });
      const key = file.cloudKey || file.name;
      const s3Res = await s3.send(new import_client_s33.GetObjectCommand({
        Bucket: b2Bucket.trim(),
        Key: key,
        Range: req.headers.range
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
        s3Res.Body.pipe(res);
        return;
      }
    } catch (b2Err) {
      console.error("[Backblaze Download Stream Error]", b2Err);
    }
  }
  const koofrUser = creds.username || cfg.koofrUsername;
  const koofrPass = creds.appPassword || creds.password || cfg.koofrAppPassword || cfg.koofrPassword;
  const koofrEndpoint = (creds.endpoint || cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const koofrSubfolder = (creds.subfolder || creds.folderPath || cfg.koofrFolderPath || "").replace(/^\/+|\/+$/g, "");
  if (resolvedStorageTarget === "koofr" && koofrUser && koofrPass) {
    try {
      const client = (0, import_webdav2.createClient)(koofrEndpoint, { username: koofrUser.trim(), password: koofrPass.trim() });
      const relPath = file.cloudKey || file.cloudFileId || file.name;
      const targetPath = koofrSubfolder && !relPath.startsWith(koofrSubfolder) ? `/${koofrSubfolder}/${relPath}` : relPath.startsWith("/") ? relPath : `/${relPath}`;
      const streamOptions = {};
      let isRange = false;
      if (req.headers.range) {
        const parts = req.headers.range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : void 0;
        if (!isNaN(start)) {
          streamOptions.range = { start, end };
          isRange = true;
        }
      }
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
      try {
        const stat = await client.stat(targetPath);
        if (stat) {
          const totalSize = stat.size || file.size || 0;
          if (isRange && streamOptions.range) {
            const rStart = streamOptions.range.start || 0;
            const rEnd = streamOptions.range.end !== void 0 ? streamOptions.range.end : totalSize > 0 ? totalSize - 1 : 0;
            const chunkLength = rEnd - rStart + 1;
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
  if ((resolvedStorageTarget === "github" || resolvedStorageTarget === "github_public" || resolvedStorageTarget === "github_private") && (file.cloudFileId || file.sourceUrl || file.cloudRef)) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "github_private" || cfg.githubPrivateEnabled || cfg.githubIsPrivate);
    const token = creds.token || (isPrivate ? cfg.githubPrivateToken : cfg.githubPublicToken) || cfg.githubToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.githubPrivateRepo : cfg.githubPublicRepo) || cfg.githubRepo || "";
    const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
    try {
      const ghHeaders = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) ghHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) ghHeaders["Range"] = req.headers.range;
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
            const s3Headers = {
              "User-Agent": "PersonalFileManager/2.1.0"
            };
            if (req.headers.range) s3Headers["Range"] = req.headers.range;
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
              import_stream2.Readable.fromWeb(s3Res.body).pipe(res);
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
            import_stream2.Readable.fromWeb(initialRes.body).pipe(res);
            return;
          }
        }
      }
    } catch (ghErr) {
      console.error("[GitHub Download Error]", ghErr);
    }
  }
  if (resolvedStorageTarget === "huggingface" || resolvedStorageTarget === "huggingface_public" || resolvedStorageTarget === "huggingface_private") {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "huggingface_private" || cfg.huggingfacePrivateEnabled || cfg.huggingfaceIsPrivate);
    const token = creds.token || (isPrivate ? cfg.huggingfacePrivateToken : cfg.huggingfacePublicToken) || cfg.huggingfaceToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.huggingfacePrivateRepo : cfg.huggingfacePublicRepo) || cfg.huggingfaceRepo || "";
    const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, creds.repoType);
    try {
      const hfHeaders = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) hfHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) hfHeaders["Range"] = req.headers.range;
      const prefix = repoType === "model" ? "" : `${repoType}s/`;
      const encodedKey = (file.cloudKey || file.name).split("/").map((seg) => encodeURIComponent(seg)).join("/");
      const fetchUrl = file.cloudRef || `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}`;
      const initialHf = await fetch(fetchUrl, {
        headers: hfHeaders,
        redirect: "manual"
      });
      if (initialHf.status === 302 || initialHf.status === 307 || initialHf.status === 301) {
        const cdnLocation = initialHf.headers.get("location");
        if (cdnLocation) {
          const cdnHeaders = {
            "User-Agent": "PersonalFileManager/2.1.0"
          };
          if (req.headers.range) cdnHeaders["Range"] = req.headers.range;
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
            import_stream2.Readable.fromWeb(cdnRes.body).pipe(res);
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
          import_stream2.Readable.fromWeb(initialHf.body).pipe(res);
          return;
        }
      }
    } catch (hfErr) {
      console.error("[HuggingFace Download Error]", hfErr);
    }
  }
  const resolvedLocalPath = (() => {
    if (file.filePath && import_fs5.default.existsSync(file.filePath) && import_fs5.default.statSync(file.filePath).isFile()) {
      return file.filePath;
    }
    if (resolvedStorageTarget === "local" && file.filePath) {
      const candidate = import_path5.default.join(UPLOADS_DIR2, import_path5.default.basename(file.filePath));
      if (import_fs5.default.existsSync(candidate) && import_fs5.default.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  })();
  if (!resolvedLocalPath && (resolvedStorageTarget === "archive" || resolvedStorageTarget === "remote" && file.sourceUrl && file.sourceUrl.startsWith("http"))) {
    const archiveUrl = file.sourceUrl || `https://archive.org/download/${file.cloudIdentifier || cfg.archiveIdentifier || "my-personal-file-manager"}/${encodeURIComponent(file.cloudKey || file.name)}`;
    try {
      const fetchHeaders = {};
      if (req.headers.range) fetchHeaders["Range"] = req.headers.range;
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
        import_stream2.Readable.fromWeb(remoteRes.body).pipe(res);
        return;
      }
    } catch (err) {
      console.error("[Archive/URL Download Proxy Error]", err);
    }
  }
  const tgToken = creds.botToken || cfg.telegramBotToken;
  if (resolvedStorageTarget === "telegram" && tgToken && file.cloudFileId) {
    try {
      const getFileRes = await fetch(`https://api.telegram.org/bot${tgToken.trim()}/getFile?file_id=${file.cloudFileId}`);
      const getFileData = await getFileRes.json();
      if (getFileData.ok && getFileData.result?.file_path) {
        const dlUrl = `https://api.telegram.org/file/bot${tgToken.trim()}/${getFileData.result.file_path}`;
        const tgHeaders = {};
        if (req.headers.range) tgHeaders["Range"] = req.headers.range;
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
          return import_stream2.Readable.fromWeb(tgFileRes.body).pipe(res);
        }
      }
    } catch (tgErr) {
      console.error("[Telegram Download Error]", tgErr);
    }
  }
  if (!resolvedLocalPath) {
    console.error(`[Download] Local file is missing for record ${file?.id || rawId}: ${file?.filePath || "(empty path)"}`);
    return res.status(404).json({ success: false, message: "\u0641\u0627\u06CC\u0644 \u0645\u062D\u0644\u06CC \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F\u061B \u0631\u06A9\u0648\u0631\u062F \u0641\u0627\u06CC\u0644 \u0645\u0645\u06A9\u0646 \u0627\u0633\u062A \u0642\u062F\u06CC\u0645\u06CC \u06CC\u0627 \u0646\u0627\u0642\u0635 \u0628\u0627\u0634\u062F." });
  }
  handleResumableFileTransfer(req, res, resolvedLocalPath, file.name, true, mimeType);
});
app.all("/api/files/preview/:id", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }
  const db = getMetadata();
  const rawId = req.params.id;
  let file = db.files.find((f) => f.id === rawId);
  const cfg = db.settings?.cloud || {};
  const isDirectGDrive = rawId.startsWith("gdrive-");
  const gdriveFileId = file?.cloudFileId || file?.cloudRef || (isDirectGDrive ? rawId.replace(/^gdrive-/, "") : null);
  if (!file && !isDirectGDrive) {
    return res.status(404).send("File not found");
  }
  let storageInst = null;
  const legacyStorageId = file?.storageTarget?.startsWith("storage_") ? file.storageTarget : void 0;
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
  const gdClientId = creds.clientId || cfg.gdriveClientId;
  const gdClientSecret = creds.clientSecret || cfg.gdriveClientSecret;
  const gdRefreshToken = creds.refreshToken || cfg.gdriveRefreshToken;
  if ((resolvedStorageTarget === "gdrive" || isDirectGDrive) && gdriveFileId && gdClientId && gdClientSecret && gdRefreshToken) {
    try {
      const oauth2Client = new import_googleapis3.google.auth.OAuth2(
        gdClientId.trim(),
        gdClientSecret.trim(),
        "https://developers.google.com/oauthplayground"
      );
      oauth2Client.setCredentials({ refresh_token: gdRefreshToken.trim() });
      await oauth2Client.getAccessToken().catch(() => {
      });
      const drive = import_googleapis3.google.drive({ version: "v3", auth: oauth2Client });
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
      const reqHeaders = {};
      if (req.headers.range) {
        reqHeaders["Range"] = req.headers.range;
      }
      const driveStream = await drive.files.get(
        { fileId: gdriveFileId, alt: "media" },
        { responseType: "stream", headers: reqHeaders }
      );
      const status = driveStream.status === 206 || req.headers.range ? 206 : driveStream.status || 200;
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
      return driveStream.data.pipe(res);
    } catch (gdErr) {
      console.error("[GDrive Preview Stream Error]", gdErr);
    }
  }
  if (!file) {
    return res.status(404).send("File not found");
  }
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
      const s3 = new import_client_s33.S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: b2KeyId.trim(),
          secretAccessKey: b2AppKey.trim()
        },
        forcePathStyle: true
      });
      const key = file.cloudKey || file.name;
      const s3Res = await s3.send(new import_client_s33.GetObjectCommand({
        Bucket: b2Bucket.trim(),
        Key: key,
        Range: req.headers.range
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
        s3Res.Body.pipe(res);
        return;
      }
    } catch (b2Err) {
      console.error("[Backblaze Preview Stream Error]", b2Err);
    }
  }
  const koofrUser = creds.username || cfg.koofrUsername;
  const koofrPass = creds.appPassword || creds.password || cfg.koofrAppPassword || cfg.koofrPassword;
  const koofrEndpoint = (creds.endpoint || cfg.koofrEndpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const koofrSubfolder = (creds.subfolder || creds.folderPath || cfg.koofrFolderPath || "").replace(/^\/+|\/+$/g, "");
  if (resolvedStorageTarget === "koofr" && koofrUser && koofrPass) {
    try {
      const client = (0, import_webdav2.createClient)(koofrEndpoint, { username: koofrUser.trim(), password: koofrPass.trim() });
      const relPath = file.cloudKey || file.cloudFileId || file.name;
      const targetPath = koofrSubfolder && !relPath.startsWith(koofrSubfolder) ? `/${koofrSubfolder}/${relPath}` : relPath.startsWith("/") ? relPath : `/${relPath}`;
      const streamOptions = {};
      let isRange = false;
      if (req.headers.range) {
        const parts = req.headers.range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : void 0;
        if (!isNaN(start)) {
          streamOptions.range = { start, end };
          isRange = true;
        }
      }
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
      try {
        const stat = await client.stat(targetPath);
        if (stat) {
          const totalSize = stat.size || file.size || 0;
          if (isRange && streamOptions.range) {
            const rStart = streamOptions.range.start || 0;
            const rEnd = streamOptions.range.end !== void 0 ? streamOptions.range.end : totalSize > 0 ? totalSize - 1 : 0;
            const chunkLength = rEnd - rStart + 1;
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
  if ((resolvedStorageTarget === "github" || resolvedStorageTarget === "github_public" || resolvedStorageTarget === "github_private") && (file.cloudFileId || file.sourceUrl || file.cloudRef)) {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "github_private" || cfg.githubPrivateEnabled || cfg.githubIsPrivate);
    const token = creds.token || (isPrivate ? cfg.githubPrivateToken : cfg.githubPublicToken) || cfg.githubToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.githubPrivateRepo : cfg.githubPublicRepo) || cfg.githubRepo || "";
    const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
    try {
      const ghHeaders = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) ghHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) ghHeaders["Range"] = req.headers.range;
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
            const s3Headers = {
              "User-Agent": "PersonalFileManager/2.1.0"
            };
            if (req.headers.range) s3Headers["Range"] = req.headers.range;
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
              import_stream2.Readable.fromWeb(s3Res.body).pipe(res);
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
            import_stream2.Readable.fromWeb(initialRes.body).pipe(res);
            return;
          }
        }
      }
    } catch (ghErr) {
      console.error("[GitHub Preview Error]", ghErr);
    }
  }
  if (resolvedStorageTarget === "huggingface" || resolvedStorageTarget === "huggingface_public" || resolvedStorageTarget === "huggingface_private") {
    const isPrivate = Boolean(file.is_private || storageInst?.is_private || resolvedStorageTarget === "huggingface_private" || cfg.huggingfacePrivateEnabled || cfg.huggingfaceIsPrivate);
    const token = creds.token || (isPrivate ? cfg.huggingfacePrivateToken : cfg.huggingfacePublicToken) || cfg.huggingfaceToken;
    const repo = file.cloudIdentifier || creds.repo || (isPrivate ? cfg.huggingfacePrivateRepo : cfg.huggingfacePublicRepo) || cfg.huggingfaceRepo || "";
    const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, creds.repoType);
    try {
      const hfHeaders = {
        "User-Agent": "PersonalFileManager/2.1.0"
      };
      if (token) hfHeaders["Authorization"] = `Bearer ${token.trim()}`;
      if (req.headers.range) hfHeaders["Range"] = req.headers.range;
      const prefix = repoType === "model" ? "" : `${repoType}s/`;
      const encodedKey = (file.cloudKey || file.name).split("/").map((seg) => encodeURIComponent(seg)).join("/");
      const fetchUrl = file.cloudRef || `https://huggingface.co/${prefix}${cleanRepo}/resolve/main/${encodedKey}`;
      const initialHf = await fetch(fetchUrl, {
        headers: hfHeaders,
        redirect: "manual"
      });
      if (initialHf.status === 302 || initialHf.status === 307 || initialHf.status === 301) {
        const cdnLocation = initialHf.headers.get("location");
        if (cdnLocation) {
          const cdnHeaders = {
            "User-Agent": "PersonalFileManager/2.1.0"
          };
          if (req.headers.range) cdnHeaders["Range"] = req.headers.range;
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
            import_stream2.Readable.fromWeb(cdnRes.body).pipe(res);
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
          import_stream2.Readable.fromWeb(initialHf.body).pipe(res);
          return;
        }
      }
    } catch (hfErr) {
      console.error("[HuggingFace Preview Error]", hfErr);
    }
  }
  const resolvedPreviewLocalPath = (() => {
    if (file.filePath && import_fs5.default.existsSync(file.filePath) && import_fs5.default.statSync(file.filePath).isFile()) {
      return file.filePath;
    }
    if (resolvedStorageTarget === "local" && file.filePath) {
      const candidate = import_path5.default.join(UPLOADS_DIR2, import_path5.default.basename(file.filePath));
      if (import_fs5.default.existsSync(candidate) && import_fs5.default.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  })();
  if (!resolvedPreviewLocalPath && (resolvedStorageTarget === "archive" || resolvedStorageTarget === "remote" && file.sourceUrl && file.sourceUrl.startsWith("http"))) {
    const archiveUrl = file.sourceUrl || `https://archive.org/download/${file.cloudIdentifier || cfg.archiveIdentifier || "my-personal-file-manager"}/${encodeURIComponent(file.cloudKey || file.name)}`;
    try {
      const fetchHeaders = {};
      if (req.headers.range) fetchHeaders["Range"] = req.headers.range;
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
        import_stream2.Readable.fromWeb(remoteRes.body).pipe(res);
        return;
      }
    } catch (err) {
      console.error("[Preview Proxy Error]", err);
    }
  }
  const tgToken = creds.botToken || cfg.telegramBotToken;
  if (resolvedStorageTarget === "telegram" && tgToken && file.cloudFileId) {
    try {
      const getFileRes = await fetch(`https://api.telegram.org/bot${tgToken.trim()}/getFile?file_id=${file.cloudFileId}`);
      const getFileData = await getFileRes.json();
      if (getFileData.ok && getFileData.result?.file_path) {
        const dlUrl = `https://api.telegram.org/file/bot${tgToken.trim()}/${getFileData.result.file_path}`;
        const tgHeaders = {};
        if (req.headers.range) tgHeaders["Range"] = req.headers.range;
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
          return import_stream2.Readable.fromWeb(tgFileRes.body).pipe(res);
        }
      }
    } catch (tgErr) {
      console.error("[Telegram Preview Error]", tgErr);
    }
  }
  if (!resolvedPreviewLocalPath) {
    return res.status(404).json({ success: false, message: "\u0641\u0627\u06CC\u0644 \u0645\u062D\u0644\u06CC \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
  }
  handleResumableFileTransfer(req, res, resolvedPreviewLocalPath, file.name, false, mimeType);
});
async function startServer() {
  try {
    await getDb(UPLOADS_DIR2);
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
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path5.default.basename(__dirname) === "dist" ? __dirname : import_path5.default.join(ROOT_DIR2, "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(import_path5.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}
startServer();
//# sourceMappingURL=server.cjs.map
