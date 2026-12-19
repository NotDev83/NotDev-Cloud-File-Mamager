import { S3Client, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { google } from "googleapis";
import { Readable, PassThrough } from "stream";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { CustomFile } from "telegram/client/uploads.js";
import { prepareTelegramMtprotoCustomFile } from "./storageDriver";

export interface CloudConfig {
  // Archive.org
  archiveEnabled?: boolean;
  archiveAccessKey?: string;
  archiveSecretKey?: string;
  archiveIdentifier?: string;

  // Backblaze B2
  backblazeEnabled?: boolean;
  backblazeKeyId?: string;
  backblazeAppKey?: string;
  backblazeBucketName?: string;
  backblazeEndpoint?: string;

  // Google Drive
  gdriveEnabled?: boolean;
  gdriveClientId?: string;
  gdriveClientSecret?: string;
  gdriveRefreshToken?: string;
  gdriveFolderId?: string;

  // Telegram Cloud (MTProto / Bot API)
  telegramEnabled?: boolean;
  telegramMode?: "bot" | "user"; // "bot" for Bot API (Token), "user" for MTProto (API ID/Hash)
  telegramBotToken?: string;
  telegramApiId?: string;
  telegramApiHash?: string;
  telegramPhoneNumber?: string;
  telegramSessionString?: string;
  telegramChatId?: string;
}

// Temporary in-memory cache for ongoing Telegram interactive login sessions
const pendingTelegramAuths: Record<string, { client: TelegramClient; phoneCodeHash: string; phoneNumber: string }> = {};

/**
 * 1. Test Connection: Internet Archive (Archive.org S3)
 */
export async function testArchiveConnection(config: CloudConfig) {
  const accessKey = config.archiveAccessKey?.trim();
  const secretKey = config.archiveSecretKey?.trim();
  const identifier = config.archiveIdentifier?.trim() || "test-item";

  if (!accessKey || !secretKey) {
    throw new Error("Access Key و Secret Key اینترنت آرشیو الزامی است.");
  }

  const s3 = new S3Client({
    endpoint: "https://s3.us.archive.org",
    region: "us-east-1",
    credentials: {
      accessKeyId: accessKey,
      secretAccessKey: secretKey,
    },
    forcePathStyle: true,
  });

  try {
    // Check access by testing S3 endpoint
    await s3.send(new HeadBucketCommand({ Bucket: identifier }));
  } catch (err: any) {
    // In archive.org, 404 means keys are valid but item doesn't exist yet (which is normal and will be created on first upload)
    const status = err?.$metadata?.httpStatusCode;
    if (status !== 404 && status !== 200 && status !== 301) {
      if (status === 403) {
        throw new Error("کلیدهای دسترسی اینترنت آرشیو نامعتبر هستند (403 Forbidden).");
      }
      // If error is not authorization error, assume credentials syntax is fine
      console.warn("[Archive.org Test Warn]", err.message);
    }
  }

  return {
    service: "archive",
    connected: true,
    accountName: identifier ? `Archive.org Collection (${identifier})` : "Internet Archive S3 Account",
    unlimited: true,
    details: "فضای نامحدود دائمی و عمومی اینترنت آرشیو",
  };
}

/**
 * 2. Test Connection: Backblaze B2 (S3 API)
 */
export async function testBackblazeConnection(config: CloudConfig) {
  const keyId = config.backblazeKeyId?.trim();
  const appKey = config.backblazeAppKey?.trim();
  const bucketName = config.backblazeBucketName?.trim();
  let endpoint = config.backblazeEndpoint?.trim() || "s3.us-west-004.backblazeb2.com";
  endpoint = endpoint.replace(/^https?:\/\//, "");

  if (!keyId || !appKey || !bucketName) {
    throw new Error("Key ID، Application Key و نام باکت بک‌بلیز الزامی است.");
  }

  const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2/i);
  const region = regionMatch ? regionMatch[1] : "us-west-004";

  const s3 = new S3Client({
    endpoint: `https://${endpoint}`,
    region,
    credentials: {
      accessKeyId: keyId,
      secretAccessKey: appKey,
    },
    forcePathStyle: true,
  });

  // Verify bucket and fetch approximate used storage
  let usedBytes = 0;
  let objectCount = 0;
  try {
    const listRes = await s3.send(new ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 50 }));
    if (listRes.Contents) {
      for (const obj of listRes.Contents) {
        usedBytes += obj.Size || 0;
        objectCount++;
      }
    }
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 403) {
      throw new Error("کلیدهای دسترسی یا مجوز باکت بک‌بلیز نامعتبر است (403 Forbidden).");
    } else if (status === 404) {
      throw new Error(`باکت با نام "${bucketName}" یافت نشد (404 Not Found).`);
    }
    throw new Error(err.message || "خطا در برقراری ارتباط با Backblaze B2");
  }

  const freeTierLimit = 10 * 1024 * 1024 * 1024; // 10 GB Free Tier
  return {
    service: "backblaze",
    connected: true,
    accountName: `Backblaze Bucket: ${bucketName}`,
    usedBytes,
    totalBytes: freeTierLimit,
    details: `${objectCount} فایل در باکت ثبت شده است (سقف رایگان: ۱۰ گیگابایت)`,
  };
}

/**
 * 3. Test Connection: Google Drive (OAuth2)
 */
export async function testGoogleDriveConnection(config: CloudConfig) {
  const clientId = config.gdriveClientId?.trim();
  const clientSecret = config.gdriveClientSecret?.trim();
  const refreshToken = config.gdriveRefreshToken?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Client ID، Client Secret و Refresh Token گوگل درایو الزامی است.");
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const drive = google.drive({ version: "v3", auth: oauth2Client });

  try {
    const res = await drive.about.get({
      fields: "user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive)",
    });

    const user = res.data.user || {};
    const quota = res.data.storageQuota || {};

    const limit = quota.limit ? parseInt(quota.limit, 10) : 15 * 1024 * 1024 * 1024;
    const usage = quota.usage ? parseInt(quota.usage, 10) : 0;

    return {
      service: "gdrive",
      connected: true,
      accountName: `${user.displayName || "Google User"} (${user.emailAddress || "Google Drive"})`,
      usedBytes: usage,
      totalBytes: limit,
      details: "دسترسی مستقیم و پایپ به درایو شخصی فعال است",
    };
  } catch (err: any) {
    console.error("[Google Drive Test Error]", err);
    if (err.response?.data?.error_description) {
      throw new Error(`خطای گوگل درایو: ${err.response.data.error_description}`);
    }
    throw new Error(err.message || "خطا در اتصال به Google Drive. لطفا توکن‌ها را بررسی کنید.");
  }
}

/**
 * 4. Test Connection: Telegram Cloud (Bot API or MTProto)
 */
export async function testTelegramConnection(config: CloudConfig) {
  const mode = config.telegramMode || (config.telegramBotToken ? "bot" : "user");

  // Mode A: Bot API (Token from @BotFather)
  if (mode === "bot") {
    const botToken = config.telegramBotToken?.trim();
    if (!botToken) {
      throw new Error("توکن ربات تلگرام (Bot Token) الزامی است.");
    }

    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = await res.json();

    if (!data.ok) {
      throw new Error(data.description || "توکن ربات تلگرام نامعتبر است.");
    }

    const bot = data.result || {};
    return {
      service: "telegram",
      connected: true,
      accountName: `${bot.first_name || "Bot"} (@${bot.username || "bot"})`,
      unlimited: true,
      details: "متصل از طریق Telegram Bot API (فایل‌های تا ۵۰ مگابایت با سرور کلود استاندارد یا تا ۲ گیگابایت با Local Bot Server)",
    };
  }

  // Mode B: MTProto / GramJS
  const apiId = parseInt(config.telegramApiId?.trim() || "0", 10);
  const apiHash = config.telegramApiHash?.trim();
  const sessionString = config.telegramSessionString?.trim();

  if (!apiId || !apiHash || !sessionString) {
    throw new Error("API ID، API Hash و Session String تلگرام الزامی است (یا حالت ربات تلگرام را انتخاب کنید).");
  }

  const stringSession = new StringSession(sessionString);
  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 3,
  });

  await client.connect();

  try {
    const me: any = await client.getMe();
    if (!me) {
      throw new Error("سشن تلگرام منقضی شده یا نامعتبر است.");
    }

    const fullName = `${me.firstName || ""} ${me.lastName || ""}`.trim() || me.username || "Telegram User";
    const isPremium = me.premium || false;

    return {
      service: "telegram",
      connected: true,
      accountName: `${fullName} (@${me.username || "me"})`,
      unlimited: true,
      details: isPremium
        ? "اکانت پریمیوم تلگرام (حداکثر سقف ۴ گیگابایت برای هر فایل)"
        : "اکانت عادی تلگرام (حداکثر سقف ۲ گیگابایت برای هر فایل)",
    };
  } finally {
    try {
      await client.disconnect();
    } catch (e) {}
  }
}

/**
 * Telegram Auth: Send Phone Code
 */
export async function sendTelegramPhoneCode(apiId: number, apiHash: string, phoneNumber: string) {
  const stringSession = new StringSession("");
  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 3,
  });

  await client.connect();

  const res = await client.sendCode(
    {
      apiId,
      apiHash,
    },
    phoneNumber
  );

  const authKey = `${phoneNumber}_${Date.now()}`;
  pendingTelegramAuths[authKey] = {
    client,
    phoneCodeHash: res.phoneCodeHash,
    phoneNumber,
  };

  return { authKey, phoneCodeHash: res.phoneCodeHash };
}

/**
 * Telegram Auth: Verify Code & Generate StringSession
 */
export async function verifyTelegramPhoneCode(
  authKey: string,
  apiId: number,
  apiHash: string,
  phoneCode: string,
  password?: string
) {
  const pending = pendingTelegramAuths[authKey];
  if (!pending) {
    throw new Error("نشست احراز هویت منقضی شده است. لطفا مجددا درخواست کد ارسال کنید.");
  }

  const { client, phoneCodeHash, phoneNumber } = pending;

  try {
    await (client as any).signInUser(
      {
        apiId,
        apiHash,
      },
      {
        phoneNumber,
        phoneCodeHash,
        phoneCode: async () => phoneCode,
        password: async () => password || "",
        onError: (err: any) => console.error("[Telegram Auth Error]", err),
      }
    );

    const sessionString = (client.session as StringSession).save();
    delete pendingTelegramAuths[authKey];

    const me: any = await client.getMe();
    const fullName = `${me?.firstName || ""} ${me?.lastName || ""}`.trim() || me?.username || "Telegram User";

    return {
      sessionString,
      user: {
        id: me?.id?.toString(),
        name: fullName,
        username: me?.username,
      },
    };
  } catch (err: any) {
    console.error("[Telegram Verify Error]", err);
    throw new Error(err.message || "کد تایید یا رمز دومرحله‌ای نادرست است.");
  } finally {
    try {
      await client.disconnect();
    } catch (e) {}
  }
}

/**
 * 5. Universal Direct Stream Piping Engine (pipeToDestination)
 */
export async function pipeToDestination({
  serviceType,
  inputStream,
  fileName,
  fileSize,
  mimeType = "application/octet-stream",
  config,
  onProgress,
}: {
  serviceType: "archive" | "backblaze" | "gdrive" | "telegram";
  inputStream: Readable;
  fileName: string;
  fileSize?: number;
  mimeType?: string;
  config: CloudConfig;
  onProgress?: (loaded: number, total: number) => void;
}) {
  console.log(`[Pipe Engine] Starting streaming upload to ${serviceType.toUpperCase()} for: ${fileName}`);

  // 1. Internet Archive (Archive.org)
  if (serviceType === "archive") {
    const accessKey = config.archiveAccessKey?.trim();
    const secretKey = config.archiveSecretKey?.trim();
    const identifier = config.archiveIdentifier?.trim() || "my-archive-collection";

    if (!accessKey || !secretKey) {
      throw new Error("کلیدهای اینترنت آرشیو تنظیم نشده‌اند.");
    }

    const s3 = new S3Client({
      endpoint: "https://s3.us.archive.org",
      region: "us-east-1",
      credentials: {
        accessKeyId: accessKey,
        secretAccessKey: secretKey,
      },
      forcePathStyle: true,
    });

    const isVideo = /\.(mp4|mkv|webm|avi|mov)$/i.test(fileName);
    const isAudio = /\.(mp3|wav|ogg|m4a|flac)$/i.test(fileName);
    const mediaType = isVideo ? "movies" : isAudio ? "audio" : "data";

    const upload = new Upload({
      client: s3,
      params: {
        Bucket: identifier,
        Key: fileName,
        Body: inputStream,
        ContentType: mimeType,
        Metadata: {
          "x-archive-meta-mediatype": mediaType,
          "x-archive-meta-title": fileName,
          "x-archive-auto-make-bucket": "1",
        },
      },
      queueSize: 1, // Archive.org single-queue stability
      partSize: 10 * 1024 * 1024,
    });

    upload.on("httpUploadProgress", (progress) => {
      if (onProgress && progress.loaded) {
        onProgress(progress.loaded, progress.total || fileSize || 0);
      }
    });

    await upload.done();

    const directDownloadUrl = `https://archive.org/download/${identifier}/${encodeURIComponent(fileName)}`;
    return {
      success: true,
      service: "archive",
      directDownloadUrl,
      publicUrl: `https://archive.org/details/${identifier}`,
      fileName,
    };
  }

  // 2. Backblaze B2 (S3 API)
  if (serviceType === "backblaze") {
    const keyId = config.backblazeKeyId?.trim();
    const appKey = config.backblazeAppKey?.trim();
    const bucketName = config.backblazeBucketName?.trim();
    let endpoint = config.backblazeEndpoint?.trim() || "s3.us-west-004.backblazeb2.com";
    endpoint = endpoint.replace(/^https?:\/\//, "");

    if (!keyId || !appKey || !bucketName) {
      throw new Error("مشخصات باکت Backblaze B2 ناقص است.");
    }

    const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2/i);
    const region = regionMatch ? regionMatch[1] : "us-west-004";

    const s3 = new S3Client({
      endpoint: `https://${endpoint}`,
      region,
      credentials: {
        accessKeyId: keyId,
        secretAccessKey: appKey,
      },
      forcePathStyle: true,
    });

    const upload = new Upload({
      client: s3,
      params: {
        Bucket: bucketName,
        Key: fileName,
        Body: inputStream,
        ContentType: mimeType,
      },
      queueSize: 4,
      partSize: 8 * 1024 * 1024,
    });

    upload.on("httpUploadProgress", (progress) => {
      if (onProgress && progress.loaded) {
        onProgress(progress.loaded, progress.total || fileSize || 0);
      }
    });

    await upload.done();

    const directDownloadUrl = `https://${bucketName}.s3.${region}.backblazeb2.com/${encodeURIComponent(fileName)}`;
    return {
      success: true,
      service: "backblaze",
      directDownloadUrl,
      fileName,
    };
  }

  // 3. Google Drive (OAuth2)
  if (serviceType === "gdrive") {
    const clientId = config.gdriveClientId?.trim();
    const clientSecret = config.gdriveClientSecret?.trim();
    const refreshToken = config.gdriveRefreshToken?.trim();
    const folderId = config.gdriveFolderId?.trim();

    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error("مشخصات OAuth2 گوگل درایو تنظیم نشده است.");
    }

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    const drive = google.drive({ version: "v3", auth: oauth2Client });

    // Stream upload directly to Root or specific Folder
    const res = await drive.files.create({
      requestBody: {
        name: fileName,
        parents: folderId ? [folderId] : undefined,
      },
      media: {
        mimeType,
        body: inputStream,
      },
      fields: "id,name,webViewLink,webContentLink,size",
    });

    const fileId = res.data.id;
    if (!fileId) {
      throw new Error("فایل در گوگل درایو ایجاد نشد.");
    }

    // Make public for direct download access
    try {
      await drive.permissions.create({
        fileId,
        requestBody: {
          role: "reader",
          type: "anyone",
        },
      });
    } catch (permErr) {
      console.warn("[GDrive Permission Warn]", permErr);
    }

    const directDownloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
    const webViewUrl = res.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;

    return {
      success: true,
      service: "gdrive",
      fileId,
      directDownloadUrl,
      publicUrl: webViewUrl,
      fileName,
    };
  }

  // 4. Telegram Cloud (Bot API or MTProto)
  if (serviceType === "telegram") {
    const mode = config.telegramMode || (config.telegramBotToken ? "bot" : "user");
    const chatId = config.telegramChatId?.trim() || "me";

    // Mode A: Telegram Bot API
    if (mode === "bot") {
      const botToken = config.telegramBotToken?.trim();
      if (!botToken) {
        throw new Error("توکن ربات تلگرام تنظیم نشده است.");
      }

      if (!chatId || chatId === "me") {
        throw new Error("برای ربات تلگرام باید شناسه چت، کانال یا گروه (Chat ID / Channel ID مثل 123456789 یا @mychannel) وارد شود چون ربات دسترسی به Saved Messages شخصی شما ندارد مگر اینکه در پیوی ربات /start زده باشید و Chat ID عددی خود را وارد کنید.");
      }

      // Convert stream to Buffer or Blob for FormData upload
      const chunks: Buffer[] = [];
      let loaded = 0;
      const total = fileSize || 0;

      for await (const chunk of inputStream as any) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        chunks.push(buf);
        loaded += buf.length;
        if (onProgress && total > 0) {
          onProgress(loaded, total);
        }
      }

      const fileBuffer = Buffer.concat(chunks);
      const formData = new FormData();
      const fileBlob = new Blob([fileBuffer], { type: mimeType });
      formData.append("chat_id", chatId);
      formData.append("document", fileBlob, fileName);
      formData.append("caption", `📥 Uploaded via File Manager:\n📁 ${fileName}`);

      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
        method: "POST",
        body: formData,
      });

      const tgData = await tgRes.json();
      if (!tgData.ok) {
        throw new Error(tgData.description || "خطا در ارسال فایل توسط ربات تلگرام.");
      }

      const doc = tgData.result?.document || {};
      const fileId = doc.file_id;
      const messageId = tgData.result?.message_id;

      return {
        success: true,
        service: "telegram",
        fileId,
        messageId,
        directDownloadUrl: `https://api.telegram.org/file/bot${botToken}/${fileId || ""}`,
        details: `فایل با موفقیت از طریق ربات به چت ${chatId} ارسال شد (Message ID: ${messageId || "OK"})`,
        fileName,
      };
    }

    // Mode B: MTProto / GramJS
    const apiId = parseInt(config.telegramApiId?.trim() || "0", 10);
    const apiHash = config.telegramApiHash?.trim();
    const sessionString = config.telegramSessionString?.trim();

    if (!apiId || !apiHash || !sessionString) {
      throw new Error("سشن یا کلیدهای تلگرام تنظیم نشده است.");
    }

    const prepared = await prepareTelegramMtprotoCustomFile(inputStream, fileName, fileSize);
    const calcSize = prepared.fileSize || fileSize || 1024 * 1024;

    const stringSession = new StringSession(sessionString);
    const client = new TelegramClient(stringSession, apiId, apiHash, {
      connectionRetries: 5,
    });

    try {
      await client.connect();

      const result: any = await client.sendFile(chatId, {
        file: prepared.customFile,
        caption: `📥 Uploaded via File Manager:\n📁 ${fileName}`,
        workers: 1,
        progressCallback: (progress: number) => {
          if (onProgress) {
            onProgress(Math.round(progress * calcSize), calcSize);
          }
        },
      });

      const messageId = result?.id;
      return {
        success: true,
        service: "telegram",
        messageId,
        directDownloadUrl: `https://t.me/c/${chatId}/${messageId || ""}`,
        details: `فایل با موفقیت به Saved Messages تلگرام ارسال شد (ID: ${messageId || "OK"})`,
        fileName,
      };
    } finally {
      try {
        await client.disconnect();
      } catch (e) {}
      await prepared.cleanup();
    }
  }

  throw new Error(`سرویس ${serviceType} پشتیبانی نمی‌شود.`);
}
