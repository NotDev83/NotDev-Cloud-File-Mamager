import type { Express, Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";

type Scope = "read" | "write" | "delete" | "backup";
type TokenSettings = {
  apiTokenHash?: string;
  apiTokenScopes?: Scope[];
  apiTokenCreatedAt?: string;
};

const ALLOWED_SCOPES: Scope[] = ["read", "write", "delete", "backup"];
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
const MAX_BACKUP_FILES = 1000;

const blockedSegment = (segment: string): boolean => {
  const name = segment.toLowerCase();
  return name === ".git" || name === "node_modules" || name === "private" ||
    name === ".ssh" || name === ".config" || name === ".npmrc" || name === ".netrc" || name === "metadata.json" || name === "uploads" ||
    name.startsWith(".env") || name.endsWith(".sqlite") ||
    name.endsWith(".sqlite3") || name.endsWith(".db") ||
    name.includes("secret") || name.includes("password") ||
    name.includes("credential") || name === "session" || name === "sessions" || name.endsWith(".session") ||
    /^(?:youtube-)?cookies?\.(?:txt|json|db|sqlite|sqlite3)$/i.test(name) || name.endsWith(".pem") ||
    name.endsWith(".key") || name.endsWith(".p12") || name.endsWith(".pfx") ||
    name === "id_rsa" || name === "id_ed25519" || name === ".htpasswd";
};

const tokenDigest = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const constantTimeHexEqual = (a: string, b: string) => {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
};

export function registerFileApi(
  app: Express,
  projectRoot: string,
  getSettings: () => TokenSettings,
  saveSettings: (next: TokenSettings) => void
) {
  const root = fs.realpathSync(projectRoot);

  // Session-authenticated token administration endpoints.
  app.get("/api/developer-token/status", (_req, res) => {
    const settings = getSettings();
    res.json({
      success: true,
      configured: Boolean(settings.apiTokenHash),
      scopes: settings.apiTokenScopes || [],
      createdAt: settings.apiTokenCreatedAt || null
    });
  });

  app.post("/api/developer-token/generate", (req, res) => {
    const requested = Array.isArray(req.body?.scopes) ? req.body.scopes : ["read"];
    const validScopes = requested.filter((s: unknown): s is Scope =>
      typeof s === "string" && ALLOWED_SCOPES.includes(s as Scope)
    );
    const scopes: Scope[] = Array.from(new Set<Scope>(validScopes));
    if (!scopes.length) return res.status(400).json({ success: false, message: "Select at least one permission." });

    const token = "ndfm_" + crypto.randomBytes(32).toString("base64url");
    saveSettings({
      apiTokenHash: tokenDigest(token),
      apiTokenScopes: scopes,
      apiTokenCreatedAt: new Date().toISOString()
    });
    res.json({ success: true, token, scopes, message: "Copy this token now. It will not be shown again." });
  });

  app.post("/api/developer-token/revoke", (_req, res) => {
    saveSettings({ apiTokenHash: "", apiTokenScopes: [], apiTokenCreatedAt: "" });
    res.json({ success: true });
  });

  const authenticateApiToken = (required: Scope) =>
    (req: Request, res: Response, next: NextFunction) => {
      const header = req.headers.authorization || "";
      const match = /^Bearer\s+(ndfm_[A-Za-z0-9_-]+)$/i.exec(header);
      if (!match) return res.status(401).json({ success: false, message: "A valid API Bearer token is required." });
      const settings = getSettings();
      const stored = settings.apiTokenHash || "";
      if (!stored || !constantTimeHexEqual(tokenDigest(match[1]), stored)) {
        return res.status(401).json({ success: false, message: "Invalid API token." });
      }
      const scopes = settings.apiTokenScopes || [];
      if (!scopes.includes(required)) {
        return res.status(403).json({ success: false, message: "Token does not have the required permission." });
      }
      next();
    };

  const resolveSafePath = (raw: unknown, allowMissing = false): string => {
    if (typeof raw !== "string" || raw.length > 2048) throw new Error("Invalid path.");
    const normalized = raw.replace(/\\/g, "/").replace(/^\/+/, "");
    const segments = normalized.split("/").filter(Boolean);
    if (segments.some(s => s === "." || s === ".." || blockedSegment(s) || s.includes("\0"))) {
      throw new Error("Path is not allowed.");
    }
    const candidate = path.resolve(root, ...segments);
    const relative = path.relative(root, candidate);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
      throw new Error("Path is outside the project directory.");
    }

    let current = root;
    for (const segment of segments) {
      current = path.join(current, segment);
      try {
        const stat = fs.lstatSync(current);
        if (stat.isSymbolicLink()) throw new Error("Symbolic links are not allowed.");
      } catch (error: any) {
        if (error.code === "ENOENT" && allowMissing) break;
        if (error.code === "ENOENT") throw new Error("Path not found.");
        throw error;
      }
    }

    if (!allowMissing || fs.existsSync(candidate)) {
      const real = fs.realpathSync(candidate);
      const realRelative = path.relative(root, real);
      if (realRelative === ".." || realRelative.startsWith(".." + path.sep) || path.isAbsolute(realRelative)) {
        throw new Error("Path is outside the project directory.");
      }
    } else {
      const parent = path.dirname(candidate);
      const realParent = fs.realpathSync(parent);
      const parentRelative = path.relative(root, realParent);
      if (parentRelative === ".." || parentRelative.startsWith(".." + path.sep) || path.isAbsolute(parentRelative)) {
        throw new Error("Parent directory is outside the project directory.");
      }
    }
    return candidate;
  };

  const fail = (res: Response, error: unknown) =>
    res.status(400).json({ success: false, message: error instanceof Error ? error.message : "Invalid request." });

  // Browse directory entries. Paths are relative to the application project root.
  app.get("/api/v1/files", authenticateApiToken("read"), (req, res) => {
    try {
      const target = resolveSafePath(req.query.path || "");
      if (!fs.statSync(target).isDirectory()) return res.status(400).json({ success: false, message: "Path is not a directory." });
      const entries = fs.readdirSync(target, { withFileTypes: true })
        .filter(entry => !blockedSegment(entry.name) && !entry.isSymbolicLink())
        .map(entry => {
          const full = path.join(target, entry.name);
          const stat = fs.statSync(full);
          return {
            name: entry.name,
            path: path.relative(root, full).split(path.sep).join("/"),
            type: entry.isDirectory() ? "directory" : "file",
            size: entry.isFile() ? stat.size : null,
            modifiedAt: stat.mtime.toISOString()
          };
        });
      res.json({ success: true, root: "project", path: path.relative(root, target).split(path.sep).join("/"), entries });
    } catch (error) { fail(res, error); }
  });

  // Read UTF-8 text files only; binary and large files are deliberately refused.
  app.get("/api/v1/files/content", authenticateApiToken("read"), (req, res) => {
    try {
      const target = resolveSafePath(req.query.path);
      const stat = fs.statSync(target);
      if (!stat.isFile()) return res.status(400).json({ success: false, message: "Path is not a file." });
      if (stat.size > MAX_TEXT_FILE_BYTES) return res.status(413).json({ success: false, message: "Text files are limited to 2 MB." });
      let fd: number | undefined;
      try {
        fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        const opened = fs.fstatSync(fd);
        if (!opened.isFile() || opened.size > MAX_TEXT_FILE_BYTES) {
          return res.status(413).json({ success: false, message: "Only regular text files up to 2 MB can be read." });
        }
        const data = fs.readFileSync(fd);
        if (data.includes(0)) return res.status(415).json({ success: false, message: "Binary files cannot be read as text." });
        res.json({ success: true, path: path.relative(root, target).split(path.sep).join("/"), content: data.toString("utf8") });
      } finally {
        if (fd !== undefined) fs.closeSync(fd);
      }
    } catch (error) { fail(res, error); }
  });

  app.put("/api/v1/files/content", authenticateApiToken("write"), (req, res) => {
    try {
      const target = resolveSafePath(req.body?.path);
      if (!fs.statSync(target).isFile()) return res.status(400).json({ success: false, message: "Path is not a file." });
      if (typeof req.body?.content !== "string") return res.status(400).json({ success: false, message: "Text content is required." });
      if (Buffer.byteLength(req.body.content, "utf8") > MAX_TEXT_FILE_BYTES) return res.status(413).json({ success: false, message: "Text files are limited to 2 MB." });
      const existing = fs.lstatSync(target);
      if (existing.isSymbolicLink() || !existing.isFile()) return res.status(400).json({ success: false, message: "Only regular files can be edited." });
      const temporary = path.join(path.dirname(target), ".notdev-write-" + crypto.randomBytes(12).toString("hex"));
      let fd: number | undefined;
      try {
        fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, existing.mode & 0o777);
        fs.writeFileSync(fd, req.body.content, { encoding: "utf8" });
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        fd = undefined;
        fs.renameSync(temporary, target);
      } catch (error) {
        if (fd !== undefined) fs.closeSync(fd);
        try { fs.unlinkSync(temporary); } catch {}
        throw error;
      }
      res.json({ success: true, path: path.relative(root, target).split(path.sep).join("/") });
    } catch (error) { fail(res, error); }
  });

  app.post("/api/v1/files", authenticateApiToken("write"), (req, res) => {
    try {
      const target = resolveSafePath(req.body?.path, true);
      if (fs.existsSync(target)) return res.status(409).json({ success: false, message: "Path already exists." });
      const parent = path.dirname(target);
      if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) return res.status(400).json({ success: false, message: "Parent directory does not exist." });
      if (req.body?.type === "directory") fs.mkdirSync(target);
      else if (req.body?.type === "file") {
        const content = typeof req.body?.content === "string" ? req.body.content : "";
        if (Buffer.byteLength(content, "utf8") > MAX_TEXT_FILE_BYTES) return res.status(413).json({ success: false, message: "Text files are limited to 2 MB." });
        fs.writeFileSync(target, content, { encoding: "utf8", flag: "wx" });
      } else return res.status(400).json({ success: false, message: "type must be file or directory." });
      res.status(201).json({ success: true, path: path.relative(root, target).split(path.sep).join("/") });
    } catch (error) { fail(res, error); }
  });

  app.patch("/api/v1/files/rename", authenticateApiToken("write"), (req, res) => {
    try {
      const source = resolveSafePath(req.body?.path);
      const newName = String(req.body?.newName || "");
      if (!newName || newName.length > 255 || newName.includes("/") || newName.includes("\\") || newName === "." || newName === ".." || blockedSegment(newName)) {
        return res.status(400).json({ success: false, message: "Invalid new name." });
      }
      const target = path.join(path.dirname(source), newName);
      resolveSafePath(path.relative(root, target).split(path.sep).join("/"), true);
      if (fs.existsSync(target)) return res.status(409).json({ success: false, message: "Destination already exists." });
      fs.renameSync(source, target);
      res.json({ success: true, path: path.relative(root, target).split(path.sep).join("/") });
    } catch (error) { fail(res, error); }
  });

  app.delete("/api/v1/files", authenticateApiToken("delete"), (req, res) => {
    try {
      const target = resolveSafePath(req.query.path);
      if (target === root) return res.status(400).json({ success: false, message: "Project root cannot be deleted." });
      const verifyTree = (directory: string) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          if (blockedSegment(entry.name) || entry.isSymbolicLink()) {
            throw new Error("Folder contains a protected path or symbolic link and cannot be deleted recursively.");
          }
          const child = path.join(directory, entry.name);
          const stat = fs.lstatSync(child);
          if (stat.isSymbolicLink()) throw new Error("Symbolic links are not allowed.");
          if (stat.isDirectory()) verifyTree(child);
        }
      };
      const targetStat = fs.lstatSync(target);
      if (targetStat.isDirectory()) verifyTree(target);
      fs.rmSync(target, { recursive: true, force: false });
      res.json({ success: true });
    } catch (error) { fail(res, error); }
  });

  // Export a portable JSON backup of readable project files. Sensitive paths and symlinks are excluded.
  app.get("/api/v1/backup", authenticateApiToken("backup"), (req, res) => {
    try {
      const files: Array<{ path: string; size: number; contentBase64: string }> = [];
      let totalBytes = 0;
      const walk = (directory: string) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          if (entry.isSymbolicLink() || blockedSegment(entry.name)) continue;
          const full = path.join(directory, entry.name);
          const stat = fs.lstatSync(full);
          if (stat.isDirectory()) walk(full);
          else if (stat.isFile()) {
            if (files.length >= MAX_BACKUP_FILES || totalBytes + stat.size > MAX_BACKUP_BYTES) {
              throw new Error("Backup limit reached (1,000 files / 20 MB).");
            }
            let fd: number | undefined;
            let bytes: Buffer;
            try {
              fd = fs.openSync(full, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
              const opened = fs.fstatSync(fd);
              if (!opened.isFile()) continue;
              if (files.length >= MAX_BACKUP_FILES || totalBytes + opened.size > MAX_BACKUP_BYTES) {
                throw new Error("Backup limit reached (1,000 files / 20 MB).");
              }
              bytes = fs.readFileSync(fd);
            } finally {
              if (fd !== undefined) fs.closeSync(fd);
            }
            if (files.length >= MAX_BACKUP_FILES || totalBytes + bytes.length > MAX_BACKUP_BYTES) {
              throw new Error("Backup limit reached (1,000 files / 20 MB).");
            }
            files.push({ path: path.relative(root, full).split(path.sep).join("/"), size: bytes.length, contentBase64: bytes.toString("base64") });
            totalBytes += bytes.length;
          }
        }
      };
      walk(root);
      const payload = JSON.stringify({ format: "notdev-file-manager-backup", version: 1, createdAt: new Date().toISOString(), files });
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="notdev-project-backup.json"');
      res.send(payload);
    } catch (error) { fail(res, error); }
  });
}
