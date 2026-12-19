import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import https from "https";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { google } from "googleapis";
import { Readable, PassThrough } from "stream";
import { pipeline } from "stream/promises";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { CustomFile } from "telegram/client/uploads.js";
import { uploadFile, deleteFile } from "@huggingface/hub";
import { createClient as createWebDAVClient } from "webdav";
import { StorageRecord, getStorageById, getAllStorages } from "./storageRepository";
import { getSettingsFromDb, getDefaultTempDir } from "./db";

export interface UploadResult {
  success: boolean;
  cloudRef?: string;
  cloudFileId?: string;
  cloudKey?: string;
  cloudIdentifier?: string;
  storageId?: string;
  isPrivate?: boolean;
  error?: string;
}

export function normalizeHuggingFaceRepo(
  rawRepo: string,
  explicitType?: string
): { repoId: string; repoType: "dataset" | "model" | "space" } {
  const trimmed = (rawRepo || "").trim();
  let detectedType: "dataset" | "model" | "space" =
    explicitType === "model" || explicitType === "space" || explicitType === "dataset"
      ? explicitType
      : "dataset";

  let cleaned = trimmed.replace(/^https?:\/\/(?:www\.)?huggingface\.co\//i, "").replace(/^\/+/, "");
  const prefixMatch = cleaned.match(/^(datasets|models|spaces)\//i);
  if (prefixMatch) {
    const prefix = prefixMatch[1].toLowerCase();
    detectedType = prefix === "spaces" ? "space" : prefix === "models" ? "model" : "dataset";
    cleaned = cleaned.slice(prefixMatch[0].length);
  }

  const stripped = cleaned
    .replace(/\/(tree|blob|resolve)\/.*$/i, "")
    .replace(/^\/+|\/+$/g, "")
    .trim();

  const parts = stripped.split("/").filter(Boolean);
  const repoId = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : stripped;
  return { repoId, repoType: detectedType };
}

function getContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".mp4": return "video/mp4";
    case ".mkv": return "video/x-matroska";
    case ".webm": return "video/webm";
    case ".mp3": return "audio/mpeg";
    case ".wav": return "audio/wav";
    case ".ogg": return "audio/ogg";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".png": return "image/png";
    case ".gif": return "image/gif";
    case ".webp": return "image/webp";
    case ".pdf": return "application/pdf";
    case ".zip": return "application/zip";
    case ".rar": return "application/x-rar-compressed";
    case ".7z": return "application/x-7z-compressed";
    case ".tar": return "application/x-tar";
    case ".gz": return "application/gzip";
    default: return "application/octet-stream";
  }
}

function withUploadProgress(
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
  const tracker = new PassThrough();
  source.on("data", (chunk: Buffer) => {
    loaded += chunk.length;
    if (onProgress) {
      onProgress(totalBytes > 0 ? Math.min(loaded, totalBytes) : loaded, totalBytes > 0 ? totalBytes : 0);
    }
  });
  source.on("error", error => tracker.destroy(error));
  return source.pipe(tracker);
}

async function ensureKnownInputSize(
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

async function writeChunkedBufferToRequest(
  req: http.ClientRequest,
  buffer: Buffer,
  onChunkWritten?: (bytesDelta: number) => void
): Promise<void> {
  const CHUNK_SIZE = 64 * 1024;
  for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
    const end = Math.min(offset + CHUNK_SIZE, buffer.length);
    const slice = buffer.subarray(offset, end);
    const canContinue = req.write(slice);
    if (onChunkWritten) onChunkWritten(slice.length);
    if (!canContinue) {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          req.removeListener("drain", onDrain);
          req.removeListener("error", onError);
          req.removeListener("close", onClose);
        };
        const onDrain = () => { cleanup(); resolve(); };
        const onError = (err: Error) => { cleanup(); reject(err); };
        const onClose = () => { cleanup(); resolve(); };
        req.once("drain", onDrain);
        req.once("error", onError);
        req.once("close", onClose);
      });
    }
  }
}

export async function uploadTelegramBotMultipart(params: {
  botToken: string;
  chatId: string;
  caption: string;
  filename: string;
  mimeType?: string;
  input: string | NodeJS.ReadableStream | Buffer;
  totalBytes?: number;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<any> {
  const { botToken, chatId, caption, filename, mimeType, input, totalBytes, onProgress } = params;
  const normalized = await ensureKnownInputSize(input, totalBytes);
  const fileByteLength = normalized.totalBytes;

  const boundary = `----PFMBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const safeFilename = filename.replace(/[\r\n"]/g, "_");
  const resolvedMime = mimeType || getContentType(filename);

  const preamble = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="chat_id"\r\n\r\n${chatId}\r\n` +
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="caption"\r\n\r\n${caption}\r\n` +
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="document"; filename="${safeFilename}"\r\n` +
    `Content-Type: ${resolvedMime}\r\n\r\n`,
    "utf-8"
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`, "utf-8");
  const totalContentLength = preamble.length + fileByteLength + epilogue.length;

  return new Promise((resolve, reject) => {
    const req = https.request(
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
        const respChunks: Buffer[] = [];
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
          } catch (e: any) {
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
          const stream: Readable = typeof normalized.input === "string"
            ? fs.createReadStream(normalized.input, { highWaterMark: 64 * 1024 })
            : normalized.input as Readable;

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
        req.destroy(streamErr as Error);
        reject(streamErr);
      }
    })();
  });
}

export function createHuggingFaceTrackedFetch(
  totalFileBytes: number,
  onProgress?: (loaded: number, total: number) => void
): typeof fetch {
  if (!onProgress || totalFileBytes <= 0) {
    return globalThis.fetch.bind(globalThis);
  }

  let uploadedBytes = 0;

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body as any;

    const isBinaryBlobBody =
      body &&
      typeof body !== "string" &&
      (typeof body.arrayBuffer === "function" || Buffer.isBuffer(body) || body instanceof Uint8Array);

    const isDataTransferUrl =
      method === "PUT" ||
      urlStr.includes("/v1/xorbs/") ||
      urlStr.includes("/v1/chunks/") ||
      urlStr.includes("lfs");

    if (!isBinaryBlobBody || !isDataTransferUrl) {
      return globalThis.fetch(input, init);
    }

    const parsedUrl = new URL(urlStr);
    const bodyBuffer = Buffer.isBuffer(body)
      ? body
      : body instanceof Uint8Array
        ? Buffer.from(body.buffer, body.byteOffset, body.byteLength)
        : Buffer.from(await body.arrayBuffer());

    const headersObj: Record<string, string> = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((val, key) => {
        headersObj[key] = val;
      });
    }
    if (!headersObj["content-length"] && !headersObj["Content-Length"]) {
      headersObj["Content-Length"] = String(bodyBuffer.length);
    }

    const requester = parsedUrl.protocol === "http:" ? http : https;

    return new Promise<Response>((resolve, reject) => {
      const req = requester.request(
        parsedUrl,
        {
          method,
          headers: headersObj
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on("end", () => {
            const responseHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (Array.isArray(v)) {
                v.forEach(item => responseHeaders.append(k, item));
              } else if (v !== undefined) {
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
      })
        .then(() => req.end())
        .catch((err) => {
          req.destroy(err);
          reject(err);
        });
    });
  };
}

// 1. GitHub Driver
export async function uploadWithGitHub(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, is_private, id } = storage;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  const tag = (credentials.releaseTag?.trim() || "storage-v1").trim();

  if (!token || !repo) {
    throw new Error(`اطلاعات گیت‌هاب برای "${storage.label}" ناقص است.`);
  }

  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };

  // Get or create release
  let releaseId: number | null = null;
  const relRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/tags/${encodeURIComponent(tag)}`, { headers });
  if (relRes.ok) {
    const relData = (await relRes.json()) as any;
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
    const createData = (await createRes.json()) as any;
    releaseId = createData.id;
  }

  const normalized = await ensureKnownInputSize(input, totalBytes);
  const contentLength = normalized.totalBytes;
  const streamBody = withUploadProgress(normalized.input, contentLength, onProgress);

  // Delete duplicate asset if exists
  try {
    const assetsRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/${releaseId}/assets`, { headers });
    if (assetsRes.ok) {
      const assets = (await assetsRes.json()) as any[];
      const existing = assets.find((a: any) => a.name === filename);
      if (existing) {
        await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${existing.id}`, {
          method: "DELETE",
          headers
        });
      }
    }
  } catch (e) {}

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
    body: streamBody as any,
    duplex: 'half'
  } as any);

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`GitHub asset upload failed (HTTP ${uploadRes.status}): ${errText}`);
  }

  const assetData = (await uploadRes.json()) as any;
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

// 2. Hugging Face Driver
export async function uploadWithHuggingFace(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, is_private, id } = storage;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();

  if (!token || !repo) {
    throw new Error(`اطلاعات Hugging Face برای "${storage.label}" ناقص است.`);
  }

  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, credentials.repoType as string);

  let fileContent: any;
  let contentLength = totalBytes || 0;
  if (typeof input === "string") {
    fileContent = new URL(`file://${path.resolve(input)}`);
    contentLength = fs.statSync(input).size;
  } else if (Buffer.isBuffer(input)) {
    fileContent = new Blob([new Uint8Array(input)]);
    contentLength = input.length;
  } else {
    const chunks: Buffer[] = [];
    for await (const chunk of input as any) {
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
    await uploadFile({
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
      commitDescription: `Uploaded at ${new Date().toISOString()}`,
      fetch: trackedFetch
    });
    if (contentLength > 0) {
      onProgress?.(contentLength, contentLength);
    }
  } catch (err: any) {
    console.error("[Hugging Face Hub Upload Error]", err);
    throw new Error(`Hugging Face upload failed: ${err?.message || String(err)}`);
  }

  let directCdnUrl: string;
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

// 3. Koofr Driver (WebDAV)
export async function uploadWithKoofr(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, id, is_private } = storage;
  const username = credentials.username?.trim();
  const password = (credentials.appPassword || credentials.password)?.trim();
  const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const subfolder = (credentials.subfolder || credentials.folderPath || "").replace(/^\/+|\/+$/g, "");

  if (!username || !password) {
    throw new Error(`اطلاعات کاربری Koofr (نام کاربری یا App Password) برای استوریج "${storage.label}" کامل نیست.`);
  }

  const normalized = await ensureKnownInputSize(input, totalBytes);
  const contentLength = normalized.totalBytes;
  const streamBody = withUploadProgress(normalized.input, contentLength, onProgress);

  const client = createWebDAVClient(endpoint, { username, password });
  const targetPath = subfolder ? `/${subfolder}/${filename}` : `/${filename}`;

  console.log(`[Koofr Driver] Uploading "${filename}" (${contentLength} bytes) to ${endpoint}${targetPath}...`);

  try {
    if (subfolder) {
      const exists = await client.exists(`/${subfolder}`);
      if (!exists) {
        await client.createDirectory(`/${subfolder}`, { recursive: true }).catch(() => {});
      }
    }
    await client.putFileContents(targetPath, streamBody, { overwrite: true });
  } catch (err: any) {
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

const TELEGRAM_MTPROTO_MEMORY_LIMIT = 15 * 1024 * 1024; // Must stay below GramJS BUFFER_SIZE_20MB (~20 MB)

function resolveDriverTempBaseDir(): string {
  try {
    const settings = getSettingsFromDb();
    const configured = settings?.tempDirPath?.trim();
    const candidate = configured || getDefaultTempDir();
    if (candidate) {
      fs.mkdirSync(candidate, { recursive: true });
      return candidate;
    }
  } catch {}
  return os.tmpdir();
}

export async function prepareTelegramMtprotoCustomFile(
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  knownTotalBytes?: number
): Promise<{ customFile: CustomFile; fileSize: number; cleanup: () => Promise<void> }> {
  const safeDisplayName = filename || "upload.bin";

  if (typeof input === "string") {
    const statSize = fs.statSync(input).size;
    const size = knownTotalBytes && knownTotalBytes > 0 ? knownTotalBytes : statSize;
    return {
      customFile: new CustomFile(safeDisplayName, size, input),
      fileSize: size,
      cleanup: async () => {}
    };
  }

  if (Buffer.isBuffer(input) && input.length <= TELEGRAM_MTPROTO_MEMORY_LIMIT) {
    return {
      customFile: new CustomFile(safeDisplayName, input.length, "", input),
      fileSize: input.length,
      cleanup: async () => {}
    };
  }

  const baseDir = resolveDriverTempBaseDir();
  const tempDir = await fs.promises.mkdtemp(path.join(baseDir, "tg_mtproto_"));
  const safeLocalName = path.basename(safeDisplayName).replace(/[<>:"/\\|?*\x00-\x1F]/g, "_") || "upload.bin";
  const tempFilePath = path.join(tempDir, safeLocalName);

  const cleanup = async () => {
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {}
  };

  try {
    if (Buffer.isBuffer(input)) {
      await fs.promises.writeFile(tempFilePath, input);
    } else {
      await pipeline(input as Readable, fs.createWriteStream(tempFilePath));
    }
    const stat = await fs.promises.stat(tempFilePath);
    const actualSize = stat.size;
    return {
      customFile: new CustomFile(safeDisplayName, actualSize, tempFilePath),
      fileSize: actualSize,
      cleanup
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

// 4. Telegram Driver
export async function uploadWithTelegram(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  customCaption?: string,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, id } = storage;
  const mode = credentials.mode || (credentials.botToken ? "bot" : "user");
  const captionText = (customCaption && customCaption.trim()) ? customCaption.trim() : filename;

  if (mode === "bot") {
    const botToken = credentials.botToken?.trim();
    const chatId = credentials.chatId?.trim();
    if (!botToken || !chatId) {
      throw new Error(`توکن یا چت‌آیدی تلگرام برای "${storage.label}" الزامی است.`);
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
    // MTProto User Client
    const sessionString = credentials.sessionString?.trim();
    const apiId = parseInt(credentials.apiId || "0", 10);
    const apiHash = credentials.apiHash?.trim();
    const chatId = credentials.chatId?.trim() || "me";

    if (!sessionString || !apiId || !apiHash) {
      throw new Error(`اطلاعات MTProto تلگرام برای "${storage.label}" ناقص است.`);
    }

    const prepared = await prepareTelegramMtprotoCustomFile(input, filename, totalBytes);
    const fileSize = prepared.fileSize;

    const client = new TelegramClient(new StringSession(sessionString), apiId, apiHash, {
      connectionRetries: 5
    });

    try {
      await client.connect();
      let targetPeer: any = chatId;
      if (chatId !== "me") {
        try {
          if (/^-?\d+$/.test(chatId)) {
            const bigNum = BigInt(chatId);
            targetPeer = await client.getInputEntity(bigNum as any).catch(() => bigNum);
          } else {
            targetPeer = await client.getInputEntity(chatId).catch(() => chatId);
          }
        } catch (e) {
          targetPeer = /^-?\d+$/.test(chatId) ? BigInt(chatId) : chatId;
        }
      }

      const result: any = await client.sendFile(targetPeer, {
        file: prepared.customFile,
        caption: captionText,
        workers: 4,
        progressCallback: (progress: number) => {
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
          new Promise(resolve => setTimeout(resolve, 1500))
        ]);
      } catch (dcErr) {}
      await prepared.cleanup();
    }
  }
}

// Helper to resolve or create Google Drive folder by name or ID
export async function resolveGoogleDriveFolderId(drive: any, folderInput?: string): Promise<string> {
  if (!folderInput || !folderInput.trim() || folderInput.trim().toLowerCase() === "root") {
    return "root";
  }
  const input = folderInput.trim();

  try {
    // 1. Search for existing folder by name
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

    // 2. Check if already a valid folder ID
    try {
      const getRes = await drive.files.get({
        fileId: input,
        fields: "id, name, mimeType, trashed"
      });
      if (getRes.data && getRes.data.mimeType === "application/vnd.google-apps.folder" && !getRes.data.trashed) {
        return getRes.data.id;
      }
    } catch (idErr) {
      // Not a valid folder ID, create new folder
    }

    // 3. Create folder
    const createFolderRes = await drive.files.create({
      requestBody: {
        name: input,
        mimeType: "application/vnd.google-apps.folder"
      },
      fields: "id, name"
    });
    return createFolderRes.data.id!;
  } catch (err) {
    return input;
  }
}

// 5. Google Drive Driver
export async function uploadWithGoogleDrive(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  targetFolderId?: string | null,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, id } = storage;
  const clientId = credentials.clientId?.trim();
  const clientSecret = credentials.clientSecret?.trim();
  const refreshToken = credentials.refreshToken?.trim();
  const configuredFolderId = credentials.folderId?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(`اطلاعات گوگل درایو برای "${storage.label}" ناقص است.`);
  }

  const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oAuth2Client.setCredentials({ refresh_token: refreshToken });
  const drive = google.drive({ version: "v3", auth: oAuth2Client });

  let streamBody: Readable;
  if (typeof input === "string") {
    streamBody = fs.createReadStream(input);
  } else if (Buffer.isBuffer(input)) {
    streamBody = Readable.from([input]);
  } else {
    streamBody = input as Readable;
  }

  // Resolve target folder hierarchy dynamically
  let finalDriveFolderId: string | undefined = undefined;

  if (targetFolderId && targetFolderId !== "null" && targetFolderId !== "root") {
    if (targetFolderId.startsWith("gdrive-folder-")) {
      // Direct Google Drive subfolder ID
      finalDriveFolderId = targetFolderId.replace("gdrive-folder-", "").trim();
    } else if (targetFolderId.startsWith("instance-folder-") || targetFolderId.startsWith("provider-")) {
      // In the root of the Google Drive account instance:
      // Use configuredFolderId if specified in settings, otherwise upload to root
      if (configuredFolderId && configuredFolderId !== "root") {
        finalDriveFolderId = await resolveGoogleDriveFolderId(drive, configuredFolderId);
      }
    } else {
      // Check database for subfolder
      try {
        const { getFolderByIdFromDb } = await import("./db");
        const dbFolder = getFolderByIdFromDb(targetFolderId);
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
    // Fallback to configured folder ID (e.g., for remote upload/YouTube downloader without folder selection)
    finalDriveFolderId = await resolveGoogleDriveFolderId(drive, configuredFolderId);
  }

  const fileMetadata: any = {
    name: filename
  };
  if (finalDriveFolderId && finalDriveFolderId !== "root") {
    fileMetadata.parents = [finalDriveFolderId];
  }

  const progressStream = new PassThrough();
  let uploadedBytes = 0;
  streamBody.on("data", (chunk: Buffer) => {
    uploadedBytes += chunk.length;
    if (onProgress) {
      onProgress(totalBytes && totalBytes > 0 ? Math.min(uploadedBytes, totalBytes) : uploadedBytes, totalBytes || 0);
    }
  });
  streamBody.on("error", error => progressStream.destroy(error));
  streamBody.pipe(progressStream);
  const media = {
    mimeType: mimeType || getContentType(filename),
    body: progressStream
  };

  const driveRes = await drive.files.create({
    requestBody: fileMetadata,
    media: media,
    fields: "id, name, webViewLink, webContentLink, parents"
  });
  if (onProgress && totalBytes && totalBytes > 0) {
    onProgress(totalBytes, totalBytes);
  }

  const fileId = driveRes.data.id!;
  return {
    success: true,
    cloudRef: driveRes.data.webContentLink || `https://drive.google.com/uc?id=${fileId}`,
    cloudFileId: fileId,
    cloudKey: filename,
    storageId: id,
    isPrivate: true
  };
}

// 6. Backblaze Driver
export async function uploadWithBackblaze(
  storage: StorageRecord,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<UploadResult> {
  const { credentials, id } = storage;
  const keyId = credentials.keyId?.trim();
  const appKey = credentials.appKey?.trim();
  const bucketName = credentials.bucketName?.trim();
  let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
  endpoint = endpoint.replace(/^https?:\/\//, "");

  if (!keyId || !appKey || !bucketName) {
    throw new Error(`اطلاعات Backblaze B2 برای "${storage.label}" ناقص است.`);
  }

  const s3 = new S3Client({
    endpoint: `https://${endpoint}`,
    region: "us-west-004",
    credentials: { accessKeyId: keyId, secretAccessKey: appKey },
    forcePathStyle: true
  });

  let streamBody: Readable | Buffer;
  if (typeof input === "string") {
    streamBody = fs.createReadStream(input);
  } else if (Buffer.isBuffer(input)) {
    streamBody = input;
  } else {
    streamBody = input as Readable;
  }

  const b2Key = `${Date.now()}_${filename}`;
  const uploader = new Upload({
    client: s3,
    params: {
      Bucket: bucketName,
      Key: b2Key,
      Body: streamBody,
      ContentType: mimeType || getContentType(filename)
    }
  });

  uploader.on("httpUploadProgress", progress => {
    if (onProgress && progress.loaded !== undefined) {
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

// Master Storage Upload Dispatcher (Factory)
export async function uploadToStorageInstance(
  storageId: string,
  input: string | NodeJS.ReadableStream | Buffer,
  filename: string,
  mimeType: string,
  totalBytes?: number,
  onProgress?: ((loaded: number, total: number) => void) | string | null,
  customCaption?: string,
  targetFolderId?: string | null
): Promise<UploadResult> {
  const storage = await getStorageById(storageId);
  if (!storage) {
    throw new Error(`استوریج با شناسه "${storageId}" یافت نشد.`);
  }

  if (!storage.is_active) {
    throw new Error(`استوریج "${storage.label}" غیرفعال است.`);
  }

  let resolvedFolderId = targetFolderId;
  if (typeof onProgress === "string") {
    resolvedFolderId = onProgress;
  }

  switch (storage.provider) {
    case "github":
      return await uploadWithGitHub(storage, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : undefined);
    case "huggingface":
      return await uploadWithHuggingFace(storage, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : undefined);
    case "koofr":
      return await uploadWithKoofr(storage, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : undefined);
    case "telegram":
      return await uploadWithTelegram(storage, input, filename, mimeType, totalBytes, customCaption, typeof onProgress === "function" ? onProgress : undefined);
    case "gdrive":
      return await uploadWithGoogleDrive(storage, input, filename, mimeType, totalBytes, resolvedFolderId, typeof onProgress === "function" ? onProgress : undefined);
    case "backblaze":
      return await uploadWithBackblaze(storage, input, filename, mimeType, totalBytes, typeof onProgress === "function" ? onProgress : undefined);
    default:
      throw new Error(`پرووایدر ناشناخته: ${(storage as any).provider}`);
  }
}

// --------------------------------------------------------------------------
// DELETION DRIVERS (Actual file purge from remote storage services)
// --------------------------------------------------------------------------

export async function deleteWithTelegram(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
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
    return { success: false, error: "Telegram message ID could not be identified; source was not deleted." };
  }

  console.log(`[Telegram Driver Delete] Deleting message ${msgId} for storage "${storage.label}" (${mode} mode)...`);

  if (mode === "bot" && credentials.botToken) {
    const botToken = credentials.botToken.trim();
    const chatId = (file.telegramChatId || file.cloudIdentifier || credentials.chatId || "").trim();
    if (!chatId) {
      console.warn(`[Telegram Driver Delete] No chat ID for Telegram Bot deletion.`);
      return { success: false, error: "Telegram chat ID is missing; source was not deleted." };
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
      const data = (await res.json()) as any;
      console.log(`[Telegram Driver Delete] Bot API response for msg ${msgId}:`, data);
      return data?.ok
        ? { success: true }
        : { success: false, error: data?.description || "Telegram did not confirm message deletion." };
    } catch (botErr: any) {
      console.error(`[Telegram Driver Delete Bot Error]:`, botErr.message);
      return { success: false, error: botErr.message };
    }
  } else if (credentials.sessionString && credentials.apiId && credentials.apiHash) {
    const sessionString = credentials.sessionString.trim();
    const apiId = parseInt(credentials.apiId.trim(), 10);
    const apiHash = credentials.apiHash.trim();
    const peer = (file.telegramChatId || file.cloudIdentifier || credentials.chatId || "me").trim();

    try {
      const session = new StringSession(sessionString);
      const client = new TelegramClient(session, apiId, apiHash, { connectionRetries: 3 });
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
            new Promise(resolve => setTimeout(resolve, 1500))
          ]);
        } catch (dcErr) {}
      }
    } catch (mtErr: any) {
      console.error(`[Telegram Driver Delete MTProto Error]:`, mtErr.message || mtErr);
      return { success: false, error: mtErr.message };
    }
  }

  return { success: false, error: "Telegram deletion could not be verified with the configured account." };
}

export async function deleteWithGitHub(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  if (!token || !repo) return { success: false, error: "GitHub credentials are missing; source was not deleted." };

  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").trim();
  const assetId = file.cloudFileId || file.assetId;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "PersonalFileManager/2.1.0"
  };

  if (!assetId || isNaN(Number(assetId))) {
    return { success: false, error: "GitHub asset ID is missing; source was not deleted." };
  }
  if (assetId && !isNaN(Number(assetId))) {
    console.log(`[GitHub Driver Delete] Deleting asset ${assetId} from repo ${cleanRepo}...`);
    try {
      const response = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/assets/${assetId}`, {
        method: "DELETE",
        headers
      });
      if (!response.ok) {
        return { success: false, error: `GitHub asset deletion failed (HTTP ${response.status}).` };
      }
    } catch (e: any) {
      console.warn(`[GitHub Driver Delete Warning]:`, e.message);
      return { success: false, error: e?.message || "GitHub deletion was not confirmed." };
    }
  }
  return { success: true };
}

export async function deleteWithHuggingFace(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
  const token = credentials.token?.trim();
  const repo = credentials.repo?.trim();
  if (!token || !repo) return { success: false, error: "Hugging Face credentials are missing; source was not deleted." };

  const { repoId: cleanRepo, repoType } = normalizeHuggingFaceRepo(repo, credentials.repoType as string);
  const filePath = file.cloudKey || file.cloudFileId || file.name;

  console.log(`[Hugging Face Driver Delete] Deleting "${filePath}" from ${repoType} "${cleanRepo}"...`);
  try {
    await deleteFile({
      repo: {
        type: repoType,
        name: cleanRepo
      },
      accessToken: token,
      path: filePath,
      commitTitle: `Delete ${filePath} via Personal File Manager`
    });
  } catch (err: any) {
    console.warn(`[Hugging Face Driver Delete Warning]:`, err.message);
    return { success: false, error: err?.message || "Hugging Face deletion was not confirmed." };
  }
  return { success: true };
}

export async function deleteWithKoofr(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
  const username = credentials.username?.trim();
  const password = (credentials.appPassword || credentials.password)?.trim();
  const endpoint = (credentials.endpoint || "https://app.koofr.net/dav/Koofr").replace(/\/+$/, "");
  const subfolder = (credentials.subfolder || credentials.folderPath || "").replace(/^\/+|\/+$/g, "");
  if (!username || !password) return { success: false, error: "Koofr credentials are missing; source was not deleted." };

  const client = createWebDAVClient(endpoint, { username, password });
  const filename = file.cloudKey || file.cloudFileId || file.name;
  const targetPath = filename.startsWith("/") ? filename : (subfolder ? `/${subfolder}/${filename}` : `/${filename}`);

  console.log(`[Koofr Driver Delete] Deleting "${targetPath}" from ${endpoint}...`);
  try {
    await client.deleteFile(targetPath);
  } catch (err: any) {
    console.warn(`[Koofr Driver Delete Warning]:`, err.message);
    return { success: false, error: err?.message || "Koofr deletion was not confirmed." };
  }
  return { success: true };
}

export async function deleteWithGoogleDrive(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
  const clientId = credentials.clientId?.trim();
  const clientSecret = credentials.clientSecret?.trim();
  const refreshToken = credentials.refreshToken?.trim();
  const fileId = file.cloudFileId || file.cloudRef;
  if (!clientId || !clientSecret || !refreshToken || !fileId) return { success: false, error: "Google Drive credentials or file ID are missing; source was not deleted." };

  try {
    const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret);
    oAuth2Client.setCredentials({ refresh_token: refreshToken });
    const drive = google.drive({ version: "v3", auth: oAuth2Client });
    console.log(`[GDrive Driver Delete] Deleting file ${fileId} from Google Drive...`);
    await drive.files.delete({ fileId });
  } catch (err: any) {
    console.warn(`[GDrive Driver Delete Warning]:`, err.message);
    return { success: false, error: err?.message || "Google Drive deletion was not confirmed." };
  }
  return { success: true };
}

export async function deleteWithBackblaze(
  storage: StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  const { credentials } = storage;
  const keyId = credentials.keyId?.trim();
  const appKey = credentials.appKey?.trim();
  const bucketName = credentials.bucketName?.trim();
  let endpoint = credentials.endpoint?.trim() || "s3.us-west-004.backblazeb2.com";
  endpoint = endpoint.replace(/^https?:\/\//, "");
  const key = file.cloudKey || file.name;
  if (!keyId || !appKey || !bucketName || !key) return { success: false, error: "Backblaze credentials or object key are missing; source was not deleted." };

  try {
    const s3 = new S3Client({
      endpoint: `https://${endpoint}`,
      region: "us-west-004",
      credentials: { accessKeyId: keyId, secretAccessKey: appKey },
      forcePathStyle: true
    });

    console.log(`[Backblaze Driver Delete] Deleting "${key}" in bucket ${bucketName}...`);
    await s3.send(new DeleteObjectCommand({
      Bucket: bucketName,
      Key: key
    }));
  } catch (err: any) {
    console.warn(`[Backblaze Driver Delete Warning]:`, err.message);
    return { success: false, error: err?.message || "Backblaze deletion was not confirmed." };
  }
  return { success: true };
}

// Master Storage Delete Dispatcher (Factory)
export async function deleteFromStorageInstance(
  storageOrId: string | StorageRecord,
  file: any
): Promise<{ success: boolean; error?: string }> {
  let storage: StorageRecord | null = null;
  if (typeof storageOrId === "string") {
    storage = await getStorageById(storageOrId);
  } else {
    storage = storageOrId;
  }

  if (!storage) {
    return { success: false, error: "Storage instance not found" };
  }

  switch (storage.provider) {
    case "telegram":
      return await deleteWithTelegram(storage, file);
    case "github":
      return await deleteWithGitHub(storage, file);
    case "huggingface":
      return await deleteWithHuggingFace(storage, file);
    case "koofr":
      return await deleteWithKoofr(storage, file);
    case "gdrive":
      return await deleteWithGoogleDrive(storage, file);
    case "backblaze":
      return await deleteWithBackblaze(storage, file);
    default:
      return { success: true };
  }
}

