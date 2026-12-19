import React, { useState, useEffect } from "react";
import { Link, CloudLightning, RefreshCw, CheckCircle2, AlertCircle, Play, Sparkles, Trash2, HardDrive, Folder, Flame, Archive, Send, Edit3, Info, X, FileSearch, MessageSquare, ClipboardPaste, Pause, Minimize2, Maximize2 } from "lucide-react";
import { ActiveTransfer, FolderItem, StorageTarget, StorageInstance, CloudStorageSettings as CloudSettingsType } from "../types";
import { translations, translateErrorMessage } from "../translations";
import DestinationStoragePicker from "./DestinationStoragePicker";
import { apiFetch, getSessionToken } from "../utils/authSession";

interface RemoteUploaderProps {
  currentFolderId: string | null;
  folders: FolderItem[];
  onUploadSuccess: () => void;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
  cloudSettings?: CloudSettingsType | null;
  showForm?: boolean;
}

export default function RemoteUploader({
  currentFolderId,
  folders,
  onUploadSuccess,
  currentLang = "fa",
  currentTheme = "dark",
  cloudSettings: propCloudSettings,
  showForm = true
}: RemoteUploaderProps) {
  const [url, setUrl] = useState("");
  const [storageTarget, setStorageTarget] = useState<StorageTarget | string>("local");
  const [targetFolder, setTargetFolder] = useState<string>(currentFolderId || "null");
  const [cloudSettings, setCloudSettings] = useState<CloudSettingsType | null>(propCloudSettings || null);
  const [storages, setStorages] = useState<StorageInstance[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [transfers, setTransfers] = useState<ActiveTransfer[]>([]);
  const [isTransferPanelMinimized, setIsTransferPanelMinimized] = useState(false);
  
  // Rename & Pre-check States
  const [isRenameEnabled, setIsRenameEnabled] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [fileInfo, setFileInfo] = useState<{
    filename: string;
    size: number | null;
    contentType: string;
    finalUrl?: string;
  } | null>(null);
  const [customFilename, setCustomFilename] = useState("");
  const [telegramCaption, setTelegramCaption] = useState("");

  const initializedTransfersRef = React.useRef(false);
  const completedNotifiedRef = React.useRef<Set<string>>(new Set());
  const onUploadSuccessRef = React.useRef(onUploadSuccess);
  useEffect(() => {
    onUploadSuccessRef.current = onUploadSuccess;
  }, [onUploadSuccess]);

  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";
  const hasUrl = Boolean(url && url.trim().length > 0);

  // Check if current target is telegram (provider or id)
  const isTelegramTarget = (() => {
    if (storageTarget === "telegram") return true;
    const match = storages.find(s => s.id === storageTarget);
    return match?.provider === "telegram";
  })();

  // Sync propCloudSettings whenever it updates
  useEffect(() => {
    if (propCloudSettings) {
      setCloudSettings(propCloudSettings);
    }
  }, [propCloudSettings]);

  // Fetch active cloud settings as well
  useEffect(() => {
    apiFetch("/api/settings")
      .then(res => res.json())
      .then(data => {
        if (data.success && data.settings?.cloud) {
          setCloudSettings(data.settings.cloud);
        }
      })
      .catch(console.error);

    apiFetch("/api/storages")
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.storages)) {
          setStorages(data.storages);
        }
      })
      .catch(console.error);

    const handleStoragesUpdated = (e: any) => {
      if (e.detail?.storages && Array.isArray(e.detail.storages)) {
        setStorages(e.detail.storages);
      }
    };
    window.addEventListener("storages-updated", handleStoragesUpdated);
    return () => window.removeEventListener("storages-updated", handleStoragesUpdated);
  }, []);

  // SSE and Polling for Transfers
  useEffect(() => {
    let sse: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isMounted = true;
    let latestUpdateTs = 0;

    const mergeMonotonic = (prevList: ActiveTransfer[], incomingList: ActiveTransfer[]): ActiveTransfer[] => {
      const prevMap = new Map<string, ActiveTransfer>(prevList.map(p => [p.id, p]));
      return incomingList.map(next => {
        const prev = prevMap.get(next.id);
        if (!prev) return next;
        if (next.status === "completed" || next.status === "failed") return next;
        if (prev.status === "completed" || prev.status === "failed") return prev;
        const nextStage2 = next.status === "streaming_to_cloud";
        const prevStage2 = prev.status === "streaming_to_cloud";
        if (nextStage2 && !prevStage2) return next;
        const safeProgress = Math.max(prev.progress || 0, next.progress || 0);
        const safeTotal = Math.max(prev.total || 0, next.total || 0);
        const safeLoaded = nextStage2 === prevStage2 ? Math.max(prev.loaded || 0, next.loaded || 0) : (next.loaded || 0);
        return {
          ...next,
          progress: safeProgress,
          total: safeTotal,
          loaded: safeLoaded
        };
      });
    };

    const applyRemoteTransfers = (rawList: any[], reqStartedAt?: number) => {
      if (!isMounted || !Array.isArray(rawList)) return;
      if (reqStartedAt !== undefined && reqStartedAt < latestUpdateTs) return;
      latestUpdateTs = Math.max(latestUpdateTs, Date.now());
      const remoteTransfers = rawList.filter((item: any) => item && (item.type === "remote" || item.type === "move")).reverse();
      if (!initializedTransfersRef.current) {
        initializedTransfersRef.current = true;
        remoteTransfers.forEach((item: any) => {
          if (item.status === "completed") {
            completedNotifiedRef.current.add(item.id);
          }
        });
      }
      setTransfers(prev => mergeMonotonic(prev, remoteTransfers));
    };

    // Initial fetch
    const initTs = Date.now();
    apiFetch("/api/transfers?t=" + initTs, { headers: { "Cache-Control": "no-cache" } })
      .then(res => res.json())
      .then(data => {
        if (data?.success && Array.isArray(data.transfers)) {
          applyRemoteTransfers(data.transfers, initTs);
        }
      })
      .catch(console.error);

    const connectSse = () => {
      if (!isMounted || typeof window === "undefined" || !("EventSource" in window)) return;
      try {
        const token = getSessionToken();
        const sseUrl = token
          ? `/api/transfers/events?token=${encodeURIComponent(token)}`
          : "/api/transfers/events";
        sse = new EventSource(sseUrl);
        sse.onmessage = (event) => {
          if (!isMounted) return;
          try {
            if (event?.data) {
              const list = JSON.parse(event.data);
              if (Array.isArray(list)) {
                latestUpdateTs = Date.now();
                applyRemoteTransfers(list);
              }
            }
          } catch (e) {}
        };
        sse.onerror = () => {
          if (sse) {
            try {
              sse.close();
            } catch (e) {}
            sse = null;
          }
          if (isMounted && !reconnectTimer) {
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              connectSse();
            }, 3000);
          }
        };
      } catch (e) {
        console.warn("SSE init error:", e);
      }
    };

    connectSse();

    const pollInterval = setInterval(async () => {
      if (!isMounted) return;
      const reqStartedAt = Date.now();
      try {
        const res = await apiFetch("/api/transfers?t=" + reqStartedAt, {
          headers: { "Cache-Control": "no-cache" }
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.success && Array.isArray(data.transfers)) {
            applyRemoteTransfers(data.transfers, reqStartedAt);
          }
        }
      } catch (e) {}
    }, 1000);

    return () => {
      isMounted = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (sse) {
        try {
          sse.close();
        } catch (e) {}
      }
      clearInterval(pollInterval);
    };
  }, []);

  // Trigger file list refresh whenever a remote transfer transitions to completed
  useEffect(() => {
    if (!initializedTransfersRef.current) return;
    let newlyCompleted = false;
    for (const item of transfers) {
      if (item.status === "completed" && !completedNotifiedRef.current.has(item.id)) {
        completedNotifiedRef.current.add(item.id);
        newlyCompleted = true;
      }
    }
    if (newlyCompleted) {
      onUploadSuccessRef.current();
    }
  }, [transfers]);

  // Handle Get Info Inspection
  const handleGetInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError("");
    setInspecting(true);
    setFileInfo(null);

    try {
      const response = await apiFetch("/api/files/remote-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });

      const data = await response.json();
      if (data.success) {
        setFileInfo({
          filename: data.filename,
          size: data.size,
          contentType: data.contentType,
          finalUrl: data.finalUrl
        });
        setCustomFilename(data.filename || "");
      } else {
        setError(data.message || (isFa ? "خطا در دریافت مشخصات فایل" : "Error inspecting remote file"));
      }
    } catch (err) {
      setError(isFa ? "اتصال به سرور جهت دریافت مشخصات فایل برقرار نشد." : "Failed to connect to server for file info.");
    } finally {
      setInspecting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError("");
    setLoading(true);

    try {
      const response = await apiFetch("/api/files/remote-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          parentId: storageTarget === "local" ? (targetFolder === "null" ? null : targetFolder) : null,
          targetFolderId: storageTarget !== "local" ? (targetFolder === "null" ? null : targetFolder) : undefined,
          storageTarget: storageTarget,
          customFilename: isRenameEnabled && customFilename.trim() ? customFilename.trim() : undefined,
          telegramCaption: isTelegramTarget && telegramCaption.trim() ? telegramCaption.trim() : undefined,
        }),
      });

      const data = await response.json();
      if (data.success) {
        setUrl("");
        setFileInfo(null);
        setCustomFilename("");
        setTelegramCaption("");
        const initialTransfer: ActiveTransfer = {
          id: data.transferId,
          name: data.filename || data.name || (isRenameEnabled && customFilename.trim() ? customFilename.trim() : "Remote File"),
          progress: 0,
          status: "connecting",
          total: 0,
          loaded: 0,
          type: "remote",
          storageTarget: storageTarget as any
        };
        setTransfers((prev) => [initialTransfer, ...prev]);
      } else {
        setError(data.message || (isFa ? "خطا در شروع آپلود ریموت" : "Error starting remote upload"));
      }
    } catch (err) {
      setError(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "connecting":
        return t.statusConnecting;
      case "downloading":
        return t.statusDownloading;
      case "streaming_to_cloud":
        return t.statusStreamingToCloud;
      case "completed":
        return t.statusCompleted;
      case "failed":
        return t.statusFailed;
      default:
        return status;
    }
  };

  const formatBytes = (bytes: number | null) => {
    if (bytes === null || bytes === undefined || bytes === 0) return bytes === 0 ? "0 B" : (t.unknownSize || "Unknown");
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className="flex flex-col gap-6 w-full">
        {/* Form Card */}
        {showForm && (
        <div className={`w-full border p-6 rounded-2xl shadow-xl space-y-6 transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <form onSubmit={isRenameEnabled && !fileInfo ? handleGetInfo : handleSubmit} className="space-y-4">
            <div className="flex flex-col md:flex-row gap-3 md:gap-4 items-stretch md:items-end">
              {/* Direct Link Input */}
              <div className="flex-1 w-full">
                <label className={`text-xs font-semibold block mb-2 px-1 text-start ${isLight ? "text-black" : "text-slate-300"}`}>
                  {t.directFileLink}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="url"
                    placeholder="https://example.com/movie.mp4"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      if (fileInfo) setFileInfo(null);
                    }}
                    dir="ltr"
                    className={`w-full border rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-1 transition-all duration-300 text-left ${
                      isLight
                        ? "bg-slate-50 border-slate-400 text-black focus:border-emerald-500 focus:ring-emerald-500/20"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-emerald-500/50 focus:ring-emerald-500/20"
                    }`}
                    required
                  />
                  <Link className="absolute left-3.5 top-3.5 w-4 h-4 text-emerald-500 shrink-0 pointer-events-none" />
                </div>
              </div>

              {/* Rename Button & Destination Storage Selector - Horizontally Adjacent */}
              <div className="flex items-end gap-2.5 w-full md:w-auto">
                <div className="shrink-0 flex flex-col justify-end w-40 md:w-44">
                  <button
                    type="button"
                    id="remote-rename-toggle-btn"
                    disabled={!hasUrl}
                    onClick={() => {
                      if (!hasUrl) return;
                      setIsRenameEnabled(prev => {
                        const next = !prev;
                        if (!next) {
                          setFileInfo(null);
                          setCustomFilename("");
                        }
                        return next;
                      });
                    }}
                    className={`h-[46px] w-full px-3.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      !hasUrl
                        ? "opacity-30 cursor-not-allowed border-slate-700/30 text-slate-500 bg-slate-800/10 pointer-events-none select-none"
                        : isRenameEnabled
                        ? isLight
                          ? "bg-amber-500/15 border-amber-500/80 text-amber-700 shadow-sm ring-1 ring-amber-500/30 font-bold"
                          : "bg-amber-500/20 border-amber-500 text-amber-400 shadow-sm ring-1 ring-amber-500/30 font-bold"
                        : isLight
                        ? "bg-slate-100 hover:bg-slate-200/80 border-slate-400 text-slate-950 opacity-70 hover:opacity-100"
                        : "bg-slate-850 hover:bg-slate-800 border-slate-700/80 text-slate-400 opacity-65 hover:opacity-100"
                    }`}
                    title={!hasUrl ? (isFa ? "ابتدا لینک فایل را وارد کنید" : "Enter file link first") : (isRenameEnabled ? (isFa ? "تغییر نام فعال است" : "Rename Active") : (isFa ? "تغییر نام فایل" : "Rename File"))}
                  >
                    <Edit3 className={`w-4 h-4 transition-transform shrink-0 ${isRenameEnabled ? "scale-110 text-amber-500" : "text-slate-400"}`} />
                    <span className="whitespace-nowrap">{t.renameOption}</span>
                  </button>
                </div>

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

            {/* Action Buttons Row when info is not expanded */}
            {(!isRenameEnabled || !fileInfo) && (
              <div className="flex justify-center mt-4">
                {isRenameEnabled ? (
                  <button
                    type="submit"
                    id="remote-get-info-btn"
                    disabled={inspecting || !hasUrl}
                    className="flex items-center justify-center gap-2.5 py-3 px-8 min-w-[230px] bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl text-base transition shadow-md hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {inspecting ? (
                      <div className="flex items-center justify-center gap-2.5">
                        <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                        <span className="text-base font-bold tracking-wide">Fetching File INFO</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2.5">
                        <FileSearch className="w-4 h-4 text-amber-200 shrink-0" />
                        <span className="text-base font-bold tracking-wide">Get File INFO</span>
                      </div>
                    )}
                  </button>
                ) : (
                  <button
                    type="submit"
                    id="remote-start-upload-btn"
                    disabled={loading || !hasUrl}
                    className="neon-orbit-btn neon-orbit-btn--green flex items-center justify-center gap-2.5 py-3 px-8 min-w-[230px] font-bold rounded-xl text-base transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin ml-1" />
                        <span className="text-base font-bold tracking-wide">{t.processing}</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2">
                        <Play className="w-4 h-4 ml-1 shrink-0 neon-orbit-btn__icon" />
                        <span className="text-base font-bold tracking-wide neon-orbit-btn__label">{t.startRemoteUpload}</span>
                      </div>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Pre-upload File Info & Rename Card (Displayed when Rename is enabled and Info is retrieved) */}
            {isRenameEnabled && fileInfo && (
              <div className={`mt-4 p-5 rounded-2xl border transition-all duration-300 space-y-4 ${
                isLight 
                  ? "bg-amber-50/50 border-amber-200/80 text-black shadow-sm" 
                  : "bg-amber-950/20 border-amber-500/30 text-slate-200"
              }`}>
                <div className="flex items-center justify-between border-b pb-3 border-amber-500/20">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                      {t.fileInfoTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFileInfo(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1 rounded-md hover:bg-black/5 cursor-pointer"
                    title={t.cancel}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Details Row: Custom File Name for Storage on left/primary, File Size on right in one row */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs items-end">
                  {/* Custom File Name for Storage */}
                  <div className="sm:col-span-8 space-y-1.5">
                    <label className="text-xs font-bold flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t.customFileNameLabel}</span>
                    </label>
                    <input
                      type="text"
                      value={customFilename}
                      onChange={(e) => setCustomFilename(e.target.value)}
                      placeholder={fileInfo.filename || "custom_filename.ext"}
                      dir="ltr"
                      className={`w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 transition-all ${
                        isLight
                          ? "bg-white border-amber-300 text-black focus:border-amber-500 focus:ring-amber-500/20"
                          : "bg-slate-950 border-amber-500/50 text-white focus:border-amber-400 focus:ring-amber-400/20"
                      }`}
                    />
                  </div>

                  {/* File Size */}
                  <div className={`sm:col-span-4 p-3 rounded-xl border flex flex-col justify-center h-[44px] ${
                    isLight ? "bg-white/80 border-slate-400" : "bg-slate-900/60 border-slate-800"
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 whitespace-nowrap">{t.fileSize}:</span>
                      <span className="font-mono font-bold text-blue-500 dark:text-blue-400 text-sm">
                        {formatBytes(fileInfo.size)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Telegram Caption Input (when Telegram destination is selected) */}
                {isTelegramTarget && (
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-bold flex items-center gap-1.5 text-sky-500 dark:text-sky-400">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{t.telegramCaption || (isFa ? "کپشن تلگرام (Telegram Caption):" : "Telegram Caption:")}</span>
                    </label>
                    <input
                      type="text"
                      value={telegramCaption}
                      onChange={(e) => setTelegramCaption(e.target.value)}
                      placeholder={t.telegramCaptionPlaceholder || (isFa ? "کپشن دلخواه برای ارسال به تلگرام (اختیاری)..." : "Custom Telegram caption (optional)...")}
                      dir="auto"
                      className={`w-full border rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 transition-all ${
                        isLight
                          ? "bg-white border-sky-300 text-black focus:border-sky-500 focus:ring-sky-500/20"
                          : "bg-slate-950 border-sky-500/50 text-white focus:border-sky-400 focus:ring-sky-400/20"
                      }`}
                    />
                  </div>
                )}

                {/* Start Upload Button Under Info Box (Default Blue) */}
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    id="remote-submit-custom-btn"
                    disabled={loading || !hasUrl}
                    onClick={handleSubmit}
                    className="flex items-center justify-center gap-2.5 py-2.5 px-8 min-w-[220px] bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-sm transition shadow-md hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin ml-1" />
                        <span>{t.processing}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 ml-1 shrink-0" />
                        <span>{t.startRemoteUpload}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>

          {error && (
            <div className="p-3.5 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        )}
        {/* Transfers Status Column: embedded on Remote tab, floating on other tabs */}
        {transfers.length > 0 && !isTransferPanelMinimized && (
          <div className={`${showForm ? "w-full" : "fixed bottom-4 right-4 z-[60] w-[min(420px,calc(100vw-2rem))] max-h-[65vh] overflow-y-auto"} border p-4 sm:p-6 rounded-2xl shadow-2xl flex flex-col transition-colors ${
            isLight ? "bg-white border-slate-400 text-black" : "bg-slate-900 border-slate-800/80 text-white"
          }`}>
            <h3 className={`text-sm font-semibold border-b pb-3 mb-4 flex justify-between items-center ${isLight ? "border-slate-400" : "border-slate-800"}`}>
              <span>{t.remoteDownloadsStatus}</span>
              <div className="flex items-center gap-2">
              {!showForm && <button onClick={() => setIsTransferPanelMinimized(true)} className="text-slate-500 hover:text-blue-500 p-1 rounded" title={isFa ? "کمینه کردن" : "Minimize"}><Minimize2 className="w-4 h-4" /></button>}
              <button 
                onClick={async () => {
                  try {
                    await apiFetch("/api/transfers", { method: "DELETE" });
                    setTransfers([]);
                  } catch(e) {}
                }}
                className="text-red-500 hover:text-red-600 transition-colors bg-red-500/10 p-1.5 rounded-lg"
                title={isFa ? "پاکسازی لیست" : "Clear list"}
              >
                <Trash2 className="w-4 h-4" />
              </button>
              </div>
            </h3>

            <div className="flex-1 space-y-4">
              {transfers.map((item) => {
                const targetKey = item.storageTarget || "local";
                return (
                <div key={item.id} className={`border p-4 rounded-xl space-y-3 ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/40 border-slate-900"
                }`}>
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <span className={`text-sm font-bold font-mono line-clamp-1 block text-left select-all ${
                        isLight ? "text-black" : "text-white"
                      }`} title={item.name} style={{ direction: "ltr" }}>
                        {item.name}
                      </span>
                      <div className="mt-1 flex items-center gap-2">
                        {(() => {
                          const tk = String(targetKey).toLowerCase();
                          const matchedStorage = storages.find(s => s.id === targetKey);
                          const prov = matchedStorage ? matchedStorage.provider : (
                            tk.includes("gdrive") ? "gdrive" :
                            (tk.includes("backblaze") || tk.includes("b2")) ? "backblaze" :
                            tk.includes("koofr") ? "koofr" :
                            (tk.includes("huggingface") || tk.includes("hf")) ? "huggingface" :
                            tk.includes("github") ? "github" :
                            tk.includes("telegram") ? "telegram" :
                            tk === "local" ? "local" : "local"
                          );
                          const displayName = matchedStorage ? (matchedStorage.label || matchedStorage.provider) : (
                            prov === "gdrive" ? "Google Drive" :
                            prov === "backblaze" ? "Backblaze B2" :
                            prov === "koofr" ? "Koofr" :
                            prov === "huggingface" ? "Hugging Face" :
                            prov === "github" ? "GitHub Release" :
                            prov === "telegram" ? "Telegram" :
                            (isFa ? "حافظه محلی" : "Local Storage")
                          );

                          if (prov === "gdrive") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                                <Folder className="w-3 h-3" />
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          if (prov === "backblaze") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-red-500/10 text-red-500 border border-red-500/20">
                                <Flame className="w-3 h-3" />
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          if (prov === "koofr") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          if (prov === "huggingface") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          if (prov === "github") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-500/10 text-slate-300 border border-slate-500/20">
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          if (prov === "telegram") {
                            return (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-500/10 text-sky-500 border border-sky-500/20">
                                <Send className="w-3 h-3" />
                                <span>{displayName}</span>
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20">
                              <HardDrive className="w-3 h-3" />
                              <span>{displayName}</span>
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                      {item.status === "completed" && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                      {item.status === "failed" && <AlertCircle className="w-5 h-5 text-red-500" />}
                      {item.status !== "completed" && item.status !== "failed" && item.type !== "move" && (
                         <button
                           onClick={async () => {
                             const action = item.status === "paused" ? "resume" : "pause";
                             await apiFetch(`/api/transfers/${item.id}/${action}`, { method: "POST" });
                           }}
                           className={`flex items-center gap-1.5 px-2 py-1 rounded border transition cursor-pointer text-xs font-semibold ${
                             isLight
                               ? "bg-white hover:bg-slate-100 border-slate-300 text-slate-700"
                               : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                           }`}
                           title={item.status === "paused" ? (isFa ? "ادامه" : "Resume") : (isFa ? "توقف" : "Pause")}
                         >
                           {item.status === "paused" ? <Play className="w-3.5 h-3.5 text-amber-500" /> : <Pause className="w-3.5 h-3.5 text-amber-500" />}
                           
                         </button>
                      )}
                      <button
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/transfers/${item.id}`, { method: "DELETE" });
                          } catch (e) {}
                          setTransfers(prev => prev.filter(t => t.id !== item.id));
                        }}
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

                  {(() => {
                    const hasKnownProgress =
                      item.status === "completed" ||
                      item.total > 0 ||
                      (typeof item.progress === "number" && item.progress > 0);
                    const pct = item.status === "completed" ? 100 : Math.min(100, Math.max(0, item.progress || 0));
                    return (
                      <div className="space-y-2">
                        <div className="flex justify-between items-center text-sm font-medium">
                          <span className={isLight ? "text-slate-950" : "text-slate-400"}>
                            {item.status === "failed" && item.errorMessage ? translateErrorMessage(item.errorMessage, isFa) : getStatusText(item.status)}
                          </span>
                          <span className={`font-mono font-bold ${isLight ? "text-black" : "text-white"}`}>
                            {hasKnownProgress ? `${pct}%` : "—"}
                          </span>
                        </div>
                        <div className={`w-full h-2 rounded-full overflow-hidden ${isLight ? "bg-slate-200" : "bg-slate-800"}`}>
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.status === "completed"
                                ? "bg-emerald-500"
                                : item.status === "failed"
                                ? "bg-red-500"
                                : "bg-blue-500"
                            } ${!hasKnownProgress && item.status !== "failed" ? "animate-progress-indeterminate" : ""}`}
                            style={{ width: hasKnownProgress ? `${pct}%` : "28%" }}
                          ></div>
                        </div>
                        
                        <div className="flex justify-between items-center text-xs font-mono font-medium pt-1" style={{ direction: "ltr" }}>
                          <span className={isLight ? "text-slate-950" : "text-slate-400"}>
                            {item.total > 0 ? `${formatBytes(item.loaded)} / ${formatBytes(item.total)}` : formatBytes(item.loaded)}
                          </span>
                          {item.status !== "completed" && item.status !== "failed" && (
                            <span className="flex items-center gap-1 font-bold text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/20 px-2 py-0.5 rounded">
                              <CloudLightning className="w-3 h-3 animate-pulse" />
                              <span>{(item as any).speed && (item as any).speed > 0 ? `${formatBytes((item as any).speed)}/s` : (item.loaded > 0 ? "Transferring..." : "Connecting...")}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
                );
              })}
            </div>
          </div>
        )}
        {transfers.length > 0 && !showForm && isTransferPanelMinimized && (
          <button onClick={() => setIsTransferPanelMinimized(false)} className="fixed bottom-4 right-4 z-[60] w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-2xl flex items-center justify-center" title={isFa ? "نمایش روند انتقال" : "Show transfer progress"}>
            <Maximize2 className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Hide instructions when inspect info is shown, or an operation/transfer has started */}
      {showForm && !fileInfo && !inspecting && !loading && transfers.length === 0 && (
        <div className={`mt-8 p-6 border rounded-2xl text-sm space-y-3 ${
          isLight ? "bg-slate-50 border-slate-400 text-black" : "bg-slate-900/60 border-slate-800 text-slate-300"
        }`}>
          <div className="flex items-center gap-2 font-bold mb-2">
            <Sparkles className="w-5 h-5 text-emerald-500" />
            <span className="text-base">{t.whyRemoteTitle}</span>
          </div>
          <p className="leading-relaxed">{t.whyRemotePoint1}</p>
          <p className="leading-relaxed">{t.whyRemotePoint2}</p>
          <p className="leading-relaxed">{t.whyRemotePoint3}</p>
        </div>
      )}
    </div>
  );
}
