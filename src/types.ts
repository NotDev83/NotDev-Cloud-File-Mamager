export interface FileItem {
  id: string;
  name: string;
  size: number;
  type: string; // "image" | "video" | "audio" | "pdf" | "raw" | "document" | "archive"
  parentId: string | null;
  createdAt: string;
  downloadUrl: string;
  direct_url?: string;
  directDownloadUrl?: string;
  filePath: string;
  sourceUrl?: string;
  isFavorite?: boolean;
  storageTarget?: StorageTarget | string;
  storage_provider?: StorageTarget | string;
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
  color?: string; // e.g. "blue" | "red" | "emerald" | "amber" | "violet" | "gray"
  isCloudFolder?: boolean;
  cloudService?: StorageTarget | string;
  storageId?: string;
}

export interface StorageStats {
  totalUploadedBytes: number;
  totalDownloadedBytes: number;
}

export interface ActiveTransfer {
  id: string;
  name: string;
  progress: number;
  status: string; // "connecting" | "downloading" | "paused" | "completed" | "failed" | "fetching_metadata" | "parsing_formats" | "downloading_video" | "downloading_audio" | "merging_muxing" | "streaming_to_cloud" | "finalizing_local"
  total: number;
  loaded: number;
  errorMessage?: string;
  type?: "remote" | "youtube" | "torrent" | "move";
  storageTarget?: StorageTarget | string;
  storageId?: string;
  speed?: number;
  url?: string;
  format?: string;
  parentId?: string | null;
  seeds?: number;
  peers?: number;
}

export interface TorrentFileInfo {
  index: number;
  name: string;
  path: string;
  length: number;
}

export interface TorrentMetadata {
  name: string;
  infoHash: string;
  length: number;
  files: TorrentFileInfo[];
  seeds: number;
  peers: number;
  health: "dead" | "low" | "medium" | "high";
  magnetURI?: string;
}

export type ViewTab = "files" | "favorites" | "remote" | "youtube" | "torrent" | "settings" | "stats" | "about";

export type ViewLayout = "grid" | "list";

export type StorageProviderType = "github" | "huggingface" | "telegram" | "koofr" | "gdrive" | "backblaze";

export interface StorageInstance {
  id: string;
  provider: StorageProviderType;
  label: string;
  credentials: Record<string, any>;
  is_private: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  quota?: CloudStorageQuota;
  isConnected?: boolean;
  usedBytes?: number;
  fileCount?: number;
}

export type StorageTarget =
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
  | string;

export interface CloudStorageSettings {
  // Google Drive (OAuth2)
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

  // Backblaze B2 (S3)
  backblazeEnabled?: boolean;
  backblazeKeyId?: string;
  backblazeAppKey?: string;
  backblazeBucketName?: string;
  backblazeEndpoint?: string;

  // Koofr (WebDAV - https://app.koofr.net/dav/Koofr)
  koofrEnabled?: boolean;
  koofrUsername?: string;
  koofrAppPassword?: string;
  koofrEndpoint?: string;

  // GitHub Public Releases (Free Direct CDN)
  githubPublicEnabled?: boolean;
  githubPublicToken?: string;
  githubPublicRepo?: string; // format: "username/public-repo"
  githubPublicReleaseTag?: string; // e.g. "storage-v1"

  // GitHub Private Releases (Secure Proxy Stream)
  githubPrivateEnabled?: boolean;
  githubPrivateToken?: string;
  githubPrivateRepo?: string; // format: "username/private-repo"
  githubPrivateReleaseTag?: string; // e.g. "storage-v1"

  // Hugging Face Public Datasets (High Bandwidth CDN)
  huggingfacePublicEnabled?: boolean;
  huggingfacePublicToken?: string;
  huggingfacePublicRepo?: string; // format: "username/dataset-public"

  // Hugging Face Private Datasets (Secure Datasets)
  huggingfacePrivateEnabled?: boolean;
  huggingfacePrivateToken?: string;
  huggingfacePrivateRepo?: string; // format: "username/dataset-private"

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

export interface CloudStorageQuota {
  service: StorageTarget;
  connected: boolean;
  accountName?: string;
  usedBytes?: number;
  totalBytes?: number;
  usagePercent?: number;
  unlimited?: boolean;
  details?: string;
  error?: string;
  lastChecked?: string;
  isEnabled?: boolean;
  remoteUploadedBytes?: number;
}
