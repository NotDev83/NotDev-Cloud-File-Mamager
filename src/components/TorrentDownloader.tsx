import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Magnet,
  Upload,
  Folder,
  Trash2,
  Pause,
  Play,
  RotateCw,
  X,
  Check,
  Edit3,
  FileCheck,
  CheckSquare,
  Square,
  HardDrive,
  FileText,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Gauge,
  Users,
  Sprout,
  ShieldCheck,
  DownloadCloud,
  Sparkles
} from "lucide-react";
import { FolderItem, ActiveTransfer, StorageTarget, CloudStorageSettings as CloudSettingsType, StorageInstance } from "../types";
import { translations } from "../translations";
import DestinationStoragePicker from "./DestinationStoragePicker";
import { apiFetch } from "../utils/authSession";

interface TorrentDownloaderProps {
  currentFolderId: string | null;
  folders: FolderItem[];
  onDownloadSuccess: () => void;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
  cloudSettings?: CloudSettingsType | null;
}

interface TorrentFileInfo {
  index: number;
  name: string;
  path: string;
  length: number;
  customFileName?: string;
}

interface TorrentMetadata {
  name: string;
  infoHash: string;
  length: number;
  files: TorrentFileInfo[];
  seeds: number;
  peers: number;
  health: "dead" | "low" | "medium" | "high";
  magnetURI?: string;
}

function formatBytes(bytes?: number | null, decimals = 2) {
  if (bytes === undefined || bytes === null || isNaN(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const clampedIndex = Math.max(0, Math.min(i, sizes.length - 1));
  return parseFloat((bytes / Math.pow(k, clampedIndex)).toFixed(dm)) + " " + sizes[clampedIndex];
}

function getFileExtensionBadge(filename?: string) {
  if (!filename || typeof filename !== "string") return "FILE";
  const parts = filename.split(".");
  if (parts.length <= 1) return "FILE";
  const ext = parts.pop()?.toUpperCase() || "FILE";
  return ext.length > 5 ? ext.substring(0, 4) : ext;
}

export default function TorrentDownloader({
  currentFolderId,
  folders,
  onDownloadSuccess,
  currentLang = "fa",
  currentTheme = "dark",
  cloudSettings: propCloudSettings
}: TorrentDownloaderProps) {
  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";
  const t = translations[currentLang];

  // Inputs
  const [magnetUrl, setMagnetUrl] = useState("");
  const [torrentFile, setTorrentFile] = useState<File | null>(null);
  const [targetFolder, setTargetFolder] = useState<string>(currentFolderId || "null");
  const [storageTarget, setStorageTarget] = useState<StorageTarget | string>("local");
  const [cloudSettings, setCloudSettings] = useState<CloudSettingsType | null>(propCloudSettings || null);
  const [storages, setStorages] = useState<StorageInstance[]>([]);
  const [gdriveFolders, setGdriveFolders] = useState<{ id: string; name: string }[]>([{ id: "root", name: "Root Folder" }]);
  const [telegramCaption, setTelegramCaption] = useState("");

  // Inspecting State
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState("");
  const [metadata, setMetadata] = useState<TorrentMetadata | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [zipFiles, setZipFiles] = useState(false);

  // Custom File Renaming State
  const [customFileNames, setCustomFileNames] = useState<Record<number, string>>({});
  const [editingFileIndex, setEditingFileIndex] = useState<number | null>(null);
  const [tempFileName, setTempFileName] = useState("");

  const startEditingFileName = (index: number, currentName: string) => {
    setEditingFileIndex(index);
    setTempFileName(currentName);
  };

  const saveCustomFileName = (index: number) => {
    const trimmed = tempFileName.trim();
    if (trimmed) {
      setCustomFileNames((prev) => ({
        ...prev,
        [index]: trimmed,
      }));
    } else {
      setCustomFileNames((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
    }
    setEditingFileIndex(null);
  };

  const cancelEditingFileName = () => {
    setEditingFileIndex(null);
    setTempFileName("");
  };

  // Starting Download State
  const [isStartingDownload, setIsStartingDownload] = useState(false);
  const [transfers, setTransfers] = useState<ActiveTransfer[]>([]);
  const [completedTransfers, setCompletedTransfers] = useState<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync propCloudSettings
  useEffect(() => {
    if (propCloudSettings) {
      setCloudSettings(propCloudSettings);
    }
  }, [propCloudSettings]);

  // Track completed transfers to notify parent
  useEffect(() => {
    const torrentTransfers = transfers.filter(t => t && t.type === "torrent");
    const newlyCompleted = torrentTransfers.filter(t => t.status === "completed" && !completedTransfers.has(t.id));
    
    if (newlyCompleted.length > 0) {
      setCompletedTransfers(prev => {
        const next = new Set(prev);
        newlyCompleted.forEach(t => next.add(t.id));
        return next;
      });
      onDownloadSuccess();
    }
  }, [transfers, completedTransfers, onDownloadSuccess]);

  // Fetch storages
  const fetchStorages = async () => {
    try {
      const res = await apiFetch("/api/storages");
      const data = await res.json();
      if (data.success && Array.isArray(data.storages)) {
        setStorages(data.storages);
      }
    } catch (e) {
      console.error("Failed to fetch storages:", e);
    }
  };

  // Fetch GDrive folders if GDrive is selected
  useEffect(() => {
    fetchStorages();
    const isGdrive = storageTarget === "gdrive" || storages.some(s => s.id === storageTarget && s.provider === "gdrive");
    if (isGdrive) {
      apiFetch("/api/files/gdrive-folders")
        .then(res => res.json())
        .then(data => {
          if (data.success && data.folders) {
            setGdriveFolders(data.folders);
          }
        })
        .catch(() => {});
    }
  }, [storageTarget]);

  // SSE and Polling for Transfers
  useEffect(() => {
    let sse: EventSource | null = null;
    let isMounted = true;

    try {
      if (typeof window !== "undefined" && "EventSource" in window) {
        sse = new EventSource("/api/transfers/events");
        sse.onmessage = (event) => {
          if (!isMounted) return;
          try {
            if (event && event.data) {
              const list = JSON.parse(event.data);
              if (Array.isArray(list)) {
                setTransfers(list);
              }
            }
          } catch (e) {}
        };
        sse.onerror = () => {
          // Gracefully close on error and let polling handle updates
          if (sse) {
            try {
              sse.close();
            } catch (e) {}
            sse = null;
          }
        };
      }
    } catch (e) {
      console.warn("SSE init error:", e);
    }

    // Polling fallback every 1500ms
    const pollInterval = setInterval(async () => {
      if (!isMounted) return;
      try {
        const res = await apiFetch("/api/transfers?t=" + Date.now(), {
          headers: { "Cache-Control": "no-cache" }
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data?.success && Array.isArray(data.transfers)) {
            setTransfers(data.transfers);
          }
        }
      } catch (e) {}
    }, 1500);

    return () => {
      isMounted = false;
      if (sse) {
        try {
          sse.close();
        } catch (e) {}
      }
      clearInterval(pollInterval);
    };
  }, []);

  // Filter torrent transfers safely
  const torrentTransfers = useMemo(() => {
    if (!Array.isArray(transfers)) return [];
    return transfers.filter(t => t && t.type === "torrent");
  }, [transfers]);

  // Handle Inspect Torrent
  const handleInspectTorrent = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!magnetUrl.trim() && !torrentFile) return;

    setInspecting(true);
    setInspectError("");
    setMetadata(null);
    setCustomFileNames({});
    setEditingFileIndex(null);

    try {
      let res: Response;
      if (torrentFile) {
        const formData = new FormData();
        formData.append("torrentFile", torrentFile);
        if (magnetUrl.trim()) formData.append("magnet", magnetUrl.trim());
        res = await apiFetch("/api/torrent/info", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await apiFetch("/api/torrent/info", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ magnet: magnetUrl.trim() }),
        });
      }

      const data = await res.json();
      if (!res.ok || !data.success || (!data.metadata && !data.name)) {
        throw new Error(data.message || (isFa ? "خطا در دریافت مشخصات تورنت" : "Failed to fetch torrent metadata"));
      }

      const meta: TorrentMetadata = data.metadata || {
        name: data.name,
        infoHash: data.infoHash || "",
        length: data.totalLength || 0,
        files: data.files || [],
        seeds: data.seeds || 0,
        peers: data.peers || 0,
        health: data.seeds > 9 ? "high" : data.seeds > 2 ? "medium" : data.seeds > 0 ? "low" : "dead",
      };
      setMetadata(meta);
      // Select all files by default
      const allIndices = new Set<number>((meta.files || []).map((f) => f.index));
      setSelectedIndices(allIndices);
    } catch (err: any) {
      console.error("[Torrent Inspect Error]:", err);
      setInspectError(err?.message || (isFa ? "خطا در تحلیل تورنت. لطفاً لینک یا فایل دیگری را امتحان کنید." : "Failed to inspect torrent. Please try another link or file."));
    } finally {
      setInspecting(false);
    }
  };

  // Toggle file selection
  const toggleFileSelection = (index: number) => {
    setSelectedIndices(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  // Select all / Deselect all
  const selectAllFiles = () => {
    if (!metadata || !Array.isArray(metadata.files)) return;
    setSelectedIndices(new Set(metadata.files.map(f => f?.index).filter((idx): idx is number => typeof idx === "number")));
  };

  const deselectAllFiles = () => {
    setSelectedIndices(new Set());
  };

  // Calculate selected total size
  const selectedCount = selectedIndices?.size || 0;
  const selectedBytes = useMemo(() => {
    if (!metadata || !Array.isArray(metadata.files)) return 0;
    return metadata.files
      .filter(f => f && selectedIndices?.has(f.index))
      .reduce((sum, f) => sum + (f?.length || 0), 0);
  }, [metadata, selectedIndices]);

  // Handle Start Selected Download
  const handleStartDownload = async () => {
    if (!metadata || selectedCount === 0) return;

    setIsStartingDownload(true);
    try {
      const selectedFiles = Array.from(selectedIndices).map((idx) => {
        const fileObj = metadata.files.find((f) => f && f.index === idx);
        const customFileName = customFileNames[idx] && customFileNames[idx].trim() ? customFileNames[idx].trim() : undefined;
        return {
          index: idx,
          name: fileObj?.name,
          customFileName,
        };
      });

      const res = await apiFetch("/api/torrent/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          magnet: metadata.magnetURI || magnetUrl.trim(),
          infoHash: metadata.infoHash,
          selectedIndices: Array.from(selectedIndices),
          selectedFiles,
          customFileNames,
          destStorage: storageTarget,
          destParentId: targetFolder === "null" ? null : targetFolder,
          telegramCaption: telegramCaption.trim() || undefined,
          customName: metadata.name,
          zipFiles
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || (isFa ? "خطا در شروع دانلود تورنت" : "Failed to start torrent download"));
      }

      // Reset form on start
      setMetadata(null);
      setCustomFileNames({});
      setEditingFileIndex(null);
      setMagnetUrl("");
      setTorrentFile(null);
      setTelegramCaption("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      // DO NOT call onDownloadSuccess here, it should only be called when transfer completes
    } catch (err: any) {
      alert(err?.message || (isFa ? "خطا در شروع دانلود تورنت" : "Failed to start torrent download"));
    } finally {
      setIsStartingDownload(false);
    }
  };

  // Actions on active transfer: pause, resume, retry, delete
  const handlePauseTransfer = async (id: string) => {
    try {
      await apiFetch(`/api/transfers/${id}/pause`, { method: "POST" });
    } catch (e) {}
  };

  const handleResumeTransfer = async (id: string) => {
    try {
      await apiFetch(`/api/transfers/${id}/resume`, { method: "POST" });
    } catch (e) {}
  };

  const handleRetryTransfer = async (id: string) => {
    try {
      await apiFetch(`/api/torrent/retry/${id}`, { method: "POST" });
    } catch (e) {}
  };

  const handleDeleteTransfer = async (id: string) => {
    try {
      await apiFetch(`/api/transfers/${id}`, { method: "DELETE" });
      setTransfers(prev => prev.filter(t => t.id !== id));
    } catch (e) {}
  };

  const handleClearAllTorrentTransfers = async () => {
    for (const t of torrentTransfers) {
      handleDeleteTransfer(t.id);
    }
  };

  // Storage display resolution
  const selectedStorageInstance = storages.find(s => s.id === storageTarget);
  const effectiveProvider = selectedStorageInstance ? selectedStorageInstance.provider : (
    typeof storageTarget === "string" && storageTarget.startsWith("storage_")
      ? storageTarget.split("_")[1]
      : storageTarget
  );
  const storageDisplayName = selectedStorageInstance 
    ? (selectedStorageInstance.label || selectedStorageInstance.provider)
    : (
      storageTarget === "gdrive" ? "Google Drive" :
      storageTarget === "telegram" ? "Telegram" :
      storageTarget === "backblaze" ? "Backblaze B2" :
      storageTarget === "koofr" ? "Koofr" :
      storageTarget === "huggingface" ? "Hugging Face" :
      storageTarget === "github" ? "GitHub Releases" :
      (isFa ? "حافظه محلی" : "Local Storage")
    );

  const isTelegramTarget = effectiveProvider === "telegram";
  const hasInput = Boolean(magnetUrl.trim().length > 0 || torrentFile);

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className="flex flex-col gap-6 w-full">
        {/* 1. Top Card: Torrent Downloader Input Form */}
        <div className={`w-full border p-6 rounded-2xl shadow-xl space-y-6 transition-colors ${
          isLight
            ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50"
            : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <form onSubmit={handleInspectTorrent} className="space-y-4">
            {/* Row: Magnet URI + Upload .torrent File + Destination Storage all in one row */}
            <div className="flex flex-col md:flex-row gap-3 md:gap-4 items-stretch md:items-end">
              {/* 1. Torrent Magnet URI */}
              <div className="flex-1 w-full">
                <label className={`text-xs font-semibold block mb-2 px-1 text-start ${isLight ? "text-black" : "text-slate-300"}`}>
                  {isFa ? "لینک مگنت تورنت (Torrent Magnet URI):" : "Torrent Magnet URI:"}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={magnetUrl}
                    onChange={(e) => setMagnetUrl(e.target.value)}
                    placeholder={t.magnetUrlPlaceholder || "magnet:?xt=urn:btih:..."}
                    dir="ltr"
                    disabled={inspecting}
                    className={`w-full border rounded-xl pl-10 pr-4 py-3 text-sm font-mono focus:outline-none focus:ring-1 transition-all duration-300 text-left ${
                      isLight
                        ? "bg-slate-50 border-slate-400 focus:border-purple-500 focus:bg-white text-slate-950 placeholder-slate-400"
                        : "bg-slate-950/60 border-slate-800 focus:border-purple-500/60 focus:bg-slate-950 text-white placeholder-slate-500"
                    }`}
                  />
                  <Magnet className="absolute left-3.5 top-3.5 w-4 h-4 text-purple-500 shrink-0 pointer-events-none" />
                  {magnetUrl && (
                    <button
                      type="button"
                      onClick={() => setMagnetUrl("")}
                      className="absolute right-3 p-1 rounded-md text-slate-400 hover:text-red-500 transition cursor-pointer"
                      title={isFa ? "پاک کردن" : "Clear"}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Upload .torrent File & Destination Storage */}
              <div className="flex items-end gap-2.5 w-full md:w-auto">
                {/* 2. Upload .torrent File (compact without label above) */}
                <div className="shrink-0 flex flex-col justify-end w-40 md:w-44">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".torrent"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setTorrentFile(file);
                    }}
                    className="hidden"
                  />
                  {torrentFile ? (
                    <div className={`h-[46px] w-full px-2.5 rounded-xl border flex items-center justify-between gap-1.5 text-xs transition ${
                      isLight ? "bg-purple-50 border-purple-300 text-purple-900" : "bg-purple-950/30 border-purple-800 text-purple-200"
                    }`}>
                      <div className="flex items-center gap-1.5 truncate">
                        <FileCheck className="w-4 h-4 text-purple-500 shrink-0" />
                        <span className="font-semibold truncate text-[11px]" title={torrentFile.name}>{torrentFile.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTorrentFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="p-1 rounded-md hover:bg-purple-500/20 text-purple-500 transition cursor-pointer shrink-0"
                        title={isFa ? "حذف فایل" : "Remove file"}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`h-[46px] w-full px-2.5 rounded-xl border border-dashed flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        isLight
                          ? "bg-slate-50 hover:bg-purple-50 border-slate-400 hover:border-purple-400 text-slate-700 hover:text-purple-700"
                          : "bg-slate-950/40 hover:bg-purple-950/20 border-slate-700 hover:border-purple-500/50 text-slate-300 hover:text-purple-300"
                      }`}
                      title={isFa ? "آپلود فایل .torrent" : "Upload .torrent File"}
                    >
                      <Upload className="w-4 h-4 text-purple-500 shrink-0" />
                      <span className="whitespace-nowrap truncate">{isFa ? "آپلود .torrent" : "Upload .torrent"}</span>
                    </button>
                  )}
                </div>

                {/* 3. Destination Storage */}
                <div className="flex-1 md:w-56">
                  <label className={`text-xs font-semibold block mb-2 px-1 text-start ${isLight ? "text-black" : "text-slate-300"}`}>
                    {t.destinationStorage || (isFa ? "مقصد ذخیره‌سازی" : "Destination Storage")}
                  </label>
                  <DestinationStoragePicker
                    value={{ storageId: storageTarget === "local" ? null : String(storageTarget), folderId: targetFolder === "null" ? null : targetFolder }}
                    onChange={(selection) => {
                      setStorageTarget(selection.storageId || "local");
                      setTargetFolder(selection.folderId || "null");
                    }}
                    folders={folders}
                    currentLang={currentLang}
                    currentTheme={currentTheme}
                  />
                </div>
              </div>
            </div>

            {/* Telegram Caption input if Telegram selected and a torrent input or metadata is active */}
            {isTelegramTarget && (hasInput || Boolean(metadata)) && (
              <div className="space-y-1.5 pt-1">
                <label className={`text-xs font-semibold px-1 block text-start ${isLight ? "text-slate-800" : "text-slate-300"}`}>
                  {isFa ? "کپشن تلگرام (اختیاری):" : "Telegram Caption (Optional):"}
                </label>
                <input
                  type="text"
                  value={telegramCaption}
                  onChange={(e) => setTelegramCaption(e.target.value)}
                  placeholder={isFa ? "متن کپشن پیام ارسالی در تلگرام..." : "Caption for Telegram file upload..."}
                  className={`w-full h-11 px-4 rounded-xl border text-xs transition outline-hidden ${
                    isLight
                      ? "bg-slate-50 border-slate-400 text-slate-950"
                      : "bg-slate-950/60 border-slate-800 text-white"
                  }`}
                />
              </div>
            )}

            {/* Error Message */}
            {inspectError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-500 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{inspectError}</span>
              </div>
            )}

            {/* Action Button: Get Torrent INFO */}
            <div className="flex justify-center mt-4">
              <button
                type="submit"
                id="torrent-get-info-btn"
                disabled={inspecting || !hasInput}
                className="neon-orbit-btn neon-orbit-btn--purple flex items-center justify-center gap-2.5 py-3 px-8 min-w-[230px] active:scale-98 font-bold rounded-xl text-base transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {inspecting ? (
                  <div className="flex items-center justify-center gap-2.5">
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span className="font-bold tracking-wide">{t.fetchingTorrentInfo || "Fetching torrent INFO..."}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2.5">
                    <Magnet className="w-4 h-4 shrink-0 neon-orbit-btn__icon" />
                    <span className="font-bold tracking-wide neon-orbit-btn__label">{t.getTorrentInfo || "Get Torrent INFO"}</span>
                  </div>
                )}
              </button>
            </div>
          </form>
        </div>

      {/* 2. Metadata Preview & File Selection Card (Appears after Get Torrent INFO) */}
      {metadata && Array.isArray(metadata.files) && metadata.files.length > 0 && (
        <div className={`p-5 md:p-7 rounded-2xl border transition-all duration-300 shadow-md ${
          isLight
            ? "bg-white border-slate-400 shadow-slate-200/50 text-slate-950"
            : "bg-slate-900/80 border-purple-500/30 text-white shadow-black/30"
        }`}>
          {/* Card Header */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3 mb-4 flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2 text-purple-500">
              <FileText className="w-4 h-4" />
              <span>{t.torrentDetailsTitle || "Torrent Details & File Selection"}</span>
            </h3>
            <button
              onClick={() => setMetadata(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Torrent Info Details */}
          <div className="space-y-2 mb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2 min-w-0 flex-1">
                <span className={`text-xs font-bold ${isLight ? "text-slate-600" : "text-slate-400"} shrink-0`}>Title:</span>
                <span className="text-sm md:text-base font-bold truncate max-w-xl" title={metadata.name}>
                  {metadata.name}
                </span>
              </div>

              {/* Zip Files Before Upload Checkbox */}
              <label className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all cursor-pointer shrink-0 select-none ${
                zipFiles
                  ? isLight
                    ? "bg-purple-50 border-purple-300 text-purple-900"
                    : "bg-purple-950/40 border-purple-600/60 text-purple-200"
                  : isLight
                  ? "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                  : "bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-900"
              }`}>
                <input
                  type="checkbox"
                  checked={zipFiles}
                  onChange={(e) => setZipFiles(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 cursor-pointer accent-purple-600"
                />
                <span className="text-xs font-semibold whitespace-nowrap">
                  {isFa ? "فشرده‌سازی ZIP قبل از آپلود" : "Zip Files Before Upload"}
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs md:text-sm font-medium">
              <span className="font-semibold">
                Total Size: <span className="font-mono font-bold text-purple-500">{formatBytes(metadata.length)}</span>
              </span>
              <span className="text-slate-400">•</span>
              <span className="inline-flex items-center gap-1.5 font-mono px-2 py-0.5 rounded-md bg-slate-500/10 border border-slate-500/20">
                <span title="Seeders">🌱 {metadata.seeds} Seeds</span>
                <span className="text-slate-400">|</span>
                <span title="Peers">👥 {metadata.peers} Peers</span>
              </span>
              <span className="text-slate-400">•</span>
              <span className="inline-flex items-center gap-1">
                <span className={`text-xs ${isLight ? "text-slate-600" : "text-slate-400"}`}>Health:</span>
                {metadata.health === "dead" && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-red-500/15 text-red-500 border border-red-500/30">
                    Dead
                  </span>
                )}
                {metadata.health === "low" && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-orange-500/15 text-orange-500 border border-orange-500/30">
                    Low
                  </span>
                )}
                {metadata.health === "medium" && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border border-yellow-500/30">
                    Medium
                  </span>
                )}
                {metadata.health === "high" && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    High
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Select Files to Download Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold ${isLight ? "text-slate-800" : "text-slate-300"}`}>
                {t.selectFilesToDownload || "Select Files to Download:"}
              </span>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={selectAllFiles}
                  className="text-purple-500 hover:text-purple-400 font-semibold cursor-pointer"
                >
                  {isFa ? "انتخاب همه" : "Select All"}
                </button>
                <span className="text-slate-400">|</span>
                <button
                  type="button"
                  onClick={deselectAllFiles}
                  className="text-slate-400 hover:text-red-400 font-semibold cursor-pointer"
                >
                  {isFa ? "عدم انتخاب همه" : "Deselect All"}
                </button>
              </div>
            </div>

            {/* Scroll Box max-h-60 */}
            <div className={`max-h-60 overflow-y-auto rounded-xl border p-2 space-y-1 ${
              isLight ? "bg-slate-50 border-slate-300" : "bg-slate-950/70 border-slate-800"
            }`}>
              {metadata?.files?.map((file) => {
                if (!file) return null;
                const isChecked = selectedIndices?.has(file.index) ?? false;
                const isEditing = editingFileIndex === file.index;
                const customName = customFileNames[file.index];
                const displayName = customName || file.name;
                const isRenamed = Boolean(customName && customName.trim() && customName.trim() !== file.name);
                const extBadge = getFileExtensionBadge(displayName);

                return (
                  <div
                    key={file.index}
                    onClick={() => {
                      if (!isEditing) {
                        toggleFileSelection(file.index);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border transition-all duration-150 text-xs select-none ${
                      isEditing
                        ? isLight
                          ? "bg-emerald-50/70 border-emerald-400 text-slate-900 cursor-default"
                          : "bg-emerald-950/20 border-emerald-600/60 text-slate-100 cursor-default"
                        : isChecked
                        ? isLight
                          ? "bg-purple-100/70 border-purple-300 text-purple-950 cursor-pointer"
                          : "bg-purple-950/30 border-purple-700/50 text-purple-100 cursor-pointer"
                        : isLight
                        ? "bg-white border-transparent hover:bg-slate-100/80 text-slate-700 cursor-pointer"
                        : "bg-slate-900/30 border-transparent hover:bg-slate-800/60 text-slate-400 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFileSelection(file.index);
                        }}
                        className="cursor-pointer shrink-0"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-purple-500" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </div>

                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border border-purple-500/30 bg-purple-500/10 text-purple-400 shrink-0">
                        [{extBadge}]
                      </span>

                      {isEditing ? (
                        <div
                          className="flex items-center gap-1.5 flex-1 min-w-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={tempFileName}
                            onChange={(e) => setTempFileName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                saveCustomFileName(file.index);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                cancelEditingFileName();
                              }
                            }}
                            className={`w-full max-w-sm px-2.5 py-1 rounded-lg text-xs font-medium border focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                              isLight
                                ? "bg-white border-emerald-500 shadow-sm text-emerald-950"
                                : "bg-slate-900 border-emerald-500 text-slate-100"
                            }`}
                            placeholder={file.name}
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              saveCustomFileName(file.index);
                            }}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer transition-colors shrink-0 shadow-sm"
                            title={isFa ? "تایید نام جدید" : "Save file name"}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              cancelEditingFileName();
                            }}
                            className="p-1.5 rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600 cursor-pointer transition-colors shrink-0"
                            title={isFa ? "انصراف" : "Cancel"}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`truncate font-medium text-xs ${
                              isRenamed ? "text-emerald-600 dark:text-emerald-400 font-semibold" : ""
                            }`}
                            title={displayName}
                          >
                            {displayName}
                          </span>
                          {isRenamed && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 shrink-0">
                              {isFa ? "تغییر یافته" : "renamed"}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditingFileName(file.index, customName || file.name);
                            }}
                            className="p-1 rounded-md text-slate-400 hover:text-emerald-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 opacity-80 hover:opacity-100"
                            title={isFa ? "ویرایش نام فایل" : "Edit File Name"}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <span className="font-mono text-xs font-semibold shrink-0 opacity-85 ml-2">
                      {formatBytes(file.length)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Live selected counter */}
            <div className="flex items-center justify-between text-xs font-semibold px-1 pt-1">
              <span className={isLight ? "text-slate-800" : "text-slate-300"}>
                Selected: <span className="font-mono text-purple-500 font-bold">{selectedCount} Files</span> ({formatBytes(selectedBytes)})
              </span>
              <span className={`text-[11px] ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                Destination: <span className="font-semibold">{storageDisplayName}</span>
              </span>
            </div>
          </div>

          {/* Action Button: Start Selected Download */}
          <div className="flex justify-center pt-4">
            <button
              type="button"
              id="start-selected-torrent-download-btn"
              onClick={handleStartDownload}
              disabled={isStartingDownload || selectedCount === 0}
              className="flex items-center justify-center gap-2.5 py-3 px-8 min-w-[260px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-sm md:text-base transition shadow-md hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isStartingDownload ? (
                <div className="flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                  <span>{isFa ? "در حال ارسال به صف دانلود..." : "Initializing Torrent..."}</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <DownloadCloud className="w-5 h-5 shrink-0" />
                  <span>{t.startSelectedDownload || "Start Selected Download"}</span>
                </div>
              )}
            </button>
          </div>
        </div>
      )}

      {/* 3. Torrent Downloads Status Card (Live Transfers) */}
      {Array.isArray(torrentTransfers) && torrentTransfers.length > 0 && (
        <div className={`p-5 md:p-6 rounded-2xl border transition-all duration-300 shadow-sm ${
          isLight
            ? "bg-white border-slate-400 shadow-slate-200/40 text-slate-950"
            : "bg-slate-900/70 border-slate-800/90 text-white shadow-black/20"
        }`}>
          {/* Card Header */}
          <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-500">
                <Magnet className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold">
                {t.torrentDownloadsStatus || "Torrent Downloads Status"}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-purple-500/15 text-purple-500 border border-purple-500/20">
                {torrentTransfers.length}
              </span>
            </div>

            <button
              onClick={handleClearAllTorrentTransfers}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-red-500 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition cursor-pointer"
              title={isFa ? "پاک کردن همه دانلودها" : "Clear All Transfers"}
            >
              <Trash2 className="w-3.5 h-3.5" />
              
            </button>
          </div>

          {/* Transfers List */}
          <div className="space-y-4">
            {torrentTransfers.map((item) => {
              if (!item || !item.id) return null;
              const isPaused = item.status === "paused";
              const isDone = item.status === "completed";
              const isFailed = item.status === "failed";
              const isStreamingCloud = item.status === "streaming_to_cloud" || item.status === "finalizing_local";

              // Storage Badge Display
              const targetInstance = storages.find(s => s.id === item.storageTarget);
              const targetDisplayName = targetInstance ? (targetInstance.label || targetInstance.provider) : (
                item.storageTarget === "gdrive" ? "Google Drive" :
                item.storageTarget === "telegram" ? "Telegram" :
                item.storageTarget === "backblaze" ? "Backblaze B2" :
                item.storageTarget === "koofr" ? "Koofr" :
                item.storageTarget === "huggingface" ? "Hugging Face" :
                item.storageTarget === "github" ? "GitHub Releases" :
                (isFa ? "حافظه محلی" : "Local Storage")
              );

              // Status Text
              let statusText = "Downloading selected torrent files...";
              if (isPaused) statusText = isFa ? "متوقف شده (Paused)" : "Paused";
              else if (isDone) statusText = isFa ? "تکمیل شده و ذخیره شد" : "Download Completed & Saved";
              else if (isFailed) statusText = isFa ? "خطا در دانلود تورنت" : "Download Failed";
              else if (isStreamingCloud) statusText = isFa ? "در حال انتقال به کلود..." : "Streaming to destination cloud storage...";
              else if (item.status === "connecting") statusText = isFa ? "در حال اتصال به شبکه تورنت..." : "Connecting to swarm peers...";

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-xl border transition-all duration-200 ${
                    isDone
                      ? isLight ? "bg-emerald-50/50 border-emerald-300" : "bg-emerald-950/20 border-emerald-800/40"
                      : isFailed
                      ? isLight ? "bg-red-50/50 border-red-300" : "bg-red-950/20 border-red-800/40"
                      : isLight ? "bg-slate-50 border-slate-300" : "bg-slate-950/50 border-slate-800/80"
                  }`}
                >
                  {/* Row 1: Title and Actions */}
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold truncate" title={item.name}>
                        {item.name}
                      </h4>
                      {/* Destination Storage Badge */}
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                          isLight
                            ? "bg-slate-200/70 border-slate-300 text-slate-800"
                            : "bg-slate-800 border-slate-700 text-slate-300"
                        }`}>
                          <HardDrive className="w-3 h-3 text-purple-400" />
                          <span>{targetDisplayName}</span>
                        </span>

                        {isStreamingCloud && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20 animate-pulse">
                            <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                            <span>{isFa ? "مرحله ۲: انتقال کلود" : "Stage 2: Cloud Sync"}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action buttons on top right */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Pause / Resume Button */}
                      {!isDone && !isFailed && (
                        <button
                          type="button"
                          onClick={() => isPaused ? handleResumeTransfer(item.id) : handlePauseTransfer(item.id)}
                          className={`flex items-center gap-1.5 px-2 py-1 rounded border transition cursor-pointer text-xs font-semibold ${
                            isLight
                              ? "bg-white hover:bg-slate-100 border-slate-300 text-slate-700"
                              : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                          }`}
                          title={isPaused ? (isFa ? "ادامه دانلود" : "Resume") : (isFa ? "توقف موقت" : "Pause")}
                        >
                          {isPaused ? <Play className="w-3.5 h-3.5 text-amber-500" /> : <Pause className="w-3.5 h-3.5 text-amber-500" />}
                          
                        </button>
                      )}

                      {/* Retry Button */}
                      {isFailed && (
                        <button
                          type="button"
                          onClick={() => handleRetryTransfer(item.id)}
                          className={`p-1.5 rounded-lg border transition cursor-pointer ${
                            isLight
                              ? "bg-white hover:bg-slate-100 border-slate-300 text-blue-600"
                              : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-blue-400"
                          }`}
                          title={isFa ? "تلاش مجدد" : "Retry"}
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* Close / Dismiss Button */}
                      <button
                        type="button"
                        onClick={() => handleDeleteTransfer(item.id)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded border transition cursor-pointer text-xs font-semibold shrink-0 ${
                          isLight
                            ? "bg-white hover:bg-red-50 border-slate-300 text-slate-700 hover:text-red-600"
                            : "bg-slate-800 hover:bg-red-950/40 border-slate-700 text-slate-300 hover:text-red-400"
                        }`}
                        title={isFa ? "بستن / حذف از لیست" : "Close / Dismiss"}
                      >
                        <X className="w-3.5 h-3.5" />
                        
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Status Text and Percentage */}
                  <div className="flex justify-between items-center text-xs font-medium mb-1.5">
                    <span className={isLight ? "text-slate-700" : "text-slate-300"}>
                      {statusText}
                    </span>
                    <span className="font-mono font-bold text-xs">
                      {item.total > 0 ? `${item.progress}%` : "—"}
                    </span>
                  </div>

                  {/* Row 3: Progress Bar */}
                  <div className={`w-full h-2.5 rounded-full overflow-hidden ${
                    isLight ? "bg-slate-200" : "bg-slate-800"
                  }`}>
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isDone
                          ? "bg-emerald-500"
                          : isFailed
                          ? "bg-red-500"
                          : isPaused
                          ? "bg-amber-500"
                          : isStreamingCloud
                          ? "bg-purple-500"
                          : "bg-purple-600"
                      } ${item.total <= 0 && !isDone && !isFailed ? (isStreamingCloud ? "animate-upload-stage-indeterminate" : "animate-progress-indeterminate") : ""}`}
                      style={{
                        width: item.total > 0 ? `${item.progress}%` : (isDone ? "100%" : (isStreamingCloud ? "20%" : "28%")),
                        marginLeft: item.total <= 0 && isStreamingCloud ? "50%" : undefined
                      }}
                    />
                  </div>

                  {/* Row 4: Bottom details: Loaded/Total • Seeds/Peers, and Speed */}
                  <div className="flex flex-wrap justify-between items-center text-xs font-mono font-medium pt-2" dir="ltr">
                    <div className="flex items-center gap-2">
                      <span className={isLight ? "text-slate-900" : "text-slate-300"}>
                        {item.total > 0 ? `${formatBytes(item.loaded)} / ${formatBytes(item.total)}` : formatBytes(item.loaded)}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-500/10 border border-slate-500/20 text-[11px]">
                        <span>🌱 {item.seeds ?? 0} Seeds</span>
                        <span className="text-slate-400">|</span>
                        <span>👥 {item.peers ?? 0} Peers</span>
                      </span>
                    </div>

                    {!isDone && !isFailed && !isPaused && (
                      <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-purple-400 bg-purple-500/10 border border-purple-500/20">
                        <Gauge className="w-3 h-3 text-purple-400 animate-pulse" />
                        <span>{item.speed && item.speed > 0 ? `${formatBytes(item.speed)}/s` : "0 B/s"}</span>
                      </div>
                    )}
                  </div>

                  {/* Failure Error Message */}
                  {isFailed && item.errorMessage && (
                    <div className="mt-2.5 p-2 bg-red-500/10 border border-red-500/20 text-red-500 rounded-lg text-xs">
                      {item.errorMessage}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>

      {/* 4. Feature Highlights / Instructions Box (Hides after Get Info, downloading, or transfers present) */}
      {!metadata && !inspecting && !isStartingDownload && torrentTransfers.length === 0 && (
        <div className={`mt-8 p-6 border rounded-2xl text-sm space-y-3 ${
          isLight ? "bg-slate-50 border-slate-400 text-black" : "bg-slate-900/60 border-slate-800 text-slate-300"
        }`}>
          <div className="flex items-center gap-2 font-bold mb-2">
            <Sparkles className="w-5 h-5 text-purple-500" />
            <span className="text-base">{t.whyTorrentTitle}</span>
          </div>
          <p className="leading-relaxed">{t.whyTorrentPoint1}</p>
          <p className="leading-relaxed">{t.whyTorrentPoint2}</p>
          <p className="leading-relaxed">{t.whyTorrentPoint3}</p>
        </div>
      )}
    </div>
  );
}
