import React, { useState, useEffect } from "react";
import { Youtube, RefreshCw, CheckCircle2, AlertCircle, Sparkles, Download, Film, Music, Trash2, Clock, Folder, CloudLightning, Flame, Archive, Send, HardDrive, RotateCw, XCircle, Edit3, FileSearch, MessageSquare, ClipboardPaste , X , Pause, Play } from "lucide-react";
import { ActiveTransfer, FolderItem, StorageTarget, StorageInstance, CloudStorageSettings as CloudSettingsType } from "../types";
import { translations, translateErrorMessage } from "../translations";
import DestinationStoragePicker from "./DestinationStoragePicker";
import { getProviderIcon } from "./DestinationStorageSelector";
import { apiFetch, getSessionToken } from "../utils/authSession";

const isRTLText = (text: string) => /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text || "");

interface YoutubeDownloaderProps {
  currentFolderId: string | null;
  folders: FolderItem[];
  onDownloadSuccess: () => void;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
  cloudSettings?: CloudSettingsType | null;
}

export default function YoutubeDownloader({
  currentFolderId,
  folders,
  onDownloadSuccess,
  currentLang = "fa",
  currentTheme = "dark",
  cloudSettings: propCloudSettings
}: YoutubeDownloaderProps) {
  const [url, setUrl] = useState("");
  const [targetFolder, setTargetFolder] = useState<string>(currentFolderId || "null");
  const [storageTarget, setStorageTarget] = useState<StorageTarget | string>("local");
  const [cloudSettings, setCloudSettings] = useState<CloudSettingsType | null>(propCloudSettings || null);
  const [storages, setStorages] = useState<StorageInstance[]>([]);
  const [gdriveFolders, setGdriveFolders] = useState<{ id: string; name: string }[]>([{ id: "root", name: "Root Folder" }]);
  const [loadingGdriveFolders, setLoadingGdriveFolders] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [videoInfo, setVideoInfo] = useState<{
    title: string;
    thumbnail: string | null;
    duration: number;
    formats: Array<{
      formatId: string;
      ext: string;
      quality: string;
      size: number | null;
      note: string;
    }>;
  } | null>(null);
  
  // Rename & Title Customization States
  const [isRenameEnabled, setIsRenameEnabled] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [telegramCaption, setTelegramCaption] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [transfers, setTransfers] = useState<ActiveTransfer[]>([]);
  const initializedTransfersRef = React.useRef(false);
  const completedNotifiedRef = React.useRef<Set<string>>(new Set());
  const onDownloadSuccessRef = React.useRef(onDownloadSuccess);
  useEffect(() => {
    onDownloadSuccessRef.current = onDownloadSuccess;
  }, [onDownloadSuccess]);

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

  // Dynamic Storage and Provider Resolution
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

  // Sync propCloudSettings whenever it updates
  useEffect(() => {
    if (propCloudSettings) {
      setCloudSettings(propCloudSettings);
    }
  }, [propCloudSettings]);

  // Fetch active cloud settings and storages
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

  // Fetch Google Drive dynamic folders when GDrive is selected
  useEffect(() => {
    if (storageTarget === "gdrive") {
      setLoadingGdriveFolders(true);
      apiFetch("/api/cloud/gdrive/folders")
        .then(res => res.json())
        .then(data => {
          if (data.success && data.folders && data.folders.length > 0) {
            setGdriveFolders(data.folders);
          }
        })
        .catch(console.error)
        .finally(() => setLoadingGdriveFolders(false));
      setTargetFolder("root");
    } else if (storageTarget === "local") {
      setTargetFolder(currentFolderId || "null");
    }
  }, [storageTarget, currentFolderId]);

  // Update target folder if current folder changes
  useEffect(() => {
    if (storageTarget === "local") {
      setTargetFolder(currentFolderId || "null");
    }
  }, [currentFolderId, storageTarget]);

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

    const applyYoutubeTransfers = (rawList: any[], reqStartedAt?: number) => {
      if (!isMounted || !Array.isArray(rawList)) return;
      if (reqStartedAt !== undefined && reqStartedAt < latestUpdateTs) return;
      latestUpdateTs = Math.max(latestUpdateTs, Date.now());
      const ytTransfers = rawList.filter((item: any) => item && item.type === "youtube").reverse();
      if (!initializedTransfersRef.current) {
        initializedTransfersRef.current = true;
        ytTransfers.forEach((item: any) => {
          if (item.status === "completed") {
            completedNotifiedRef.current.add(item.id);
          }
        });
      }
      setTransfers(prev => mergeMonotonic(prev, ytTransfers));
    };

    // Initial fetch to resume state
    const initTs = Date.now();
    apiFetch("/api/transfers?t=" + initTs, { headers: { "Cache-Control": "no-cache" } })
      .then(res => res.json())
      .then(data => {
        if (data?.success && Array.isArray(data.transfers)) {
          applyYoutubeTransfers(data.transfers, initTs);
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
                applyYoutubeTransfers(list);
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
            applyYoutubeTransfers(data.transfers, reqStartedAt);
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

  // Refresh file list whenever a YouTube transfer transitions to completed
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
      onDownloadSuccessRef.current();
    }
  }, [transfers]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError("");
    setAnalyzing(true);
    setVideoInfo(null);

    try {
      const response = await apiFetch("/api/files/youtube-formats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });

      const data = await response.json();
      if (data.success) {
        setVideoInfo({
          title: data.title,
          thumbnail: data.thumbnail,
          duration: data.duration,
          formats: data.formats,
        });
        setCustomTitle(data.title || "");
      } else {
        setError(data.message || (isFa ? "خطا در بررسی لینک ویدیو" : "Error analyzing video link"));
      }
    } catch (err) {
      setError(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStartDownload = async (formatId: string, formatQualityName: string) => {
    if (!url.trim() || !videoInfo) return;
    setError("");
    setLoading(true);

    const chosenTitle = isRenameEnabled && customTitle.trim() ? customTitle.trim() : videoInfo.title;

    try {
      const response = await apiFetch("/api/files/youtube-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          parentId: storageTarget === "local" ? (targetFolder === "null" ? null : targetFolder) : null,
          targetFolderId: storageTarget !== "local" ? (targetFolder === "null" ? null : targetFolder) : undefined,
          format: formatId,
          title: chosenTitle,
          storageTarget: storageTarget,
          telegramCaption: isTelegramTarget && telegramCaption.trim() ? telegramCaption.trim() : undefined,
        }),
      });

      const data = await response.json();
      if (data.success) {
        setTelegramCaption("");
        const initialTransfer: ActiveTransfer = {
          id: data.transferId,
          name: `${chosenTitle} (${formatQualityName})`,
          progress: 0,
          status: "fetching_metadata",
          total: 0,
          loaded: 0,
          type: "youtube",
          storageTarget: storageTarget as StorageTarget
        };
        setTransfers((prev) => [initialTransfer, ...prev]);
      } else {
        setError(data.message || (isFa ? "خطا در شروع دانلود از یوتیوب" : "Error starting YouTube download"));
      }
    } catch (err) {
      setError(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const getStepColor = (currentStatus: string, stepStatus: string) => {
    const order = ["fetching_metadata", "parsing_formats", "downloading_video", "downloading_audio", "merging_muxing", "completed"];
    const currentIndex = order.indexOf(currentStatus);
    const stepIndex = order.indexOf(stepStatus);

    if (currentStatus === "failed") {
      return isLight ? "text-red-600 border-red-100 bg-red-50" : "text-red-400 border-red-500/20 bg-red-500/5";
    }
    if (stepIndex < currentIndex || currentStatus === "completed") {
      return isLight ? "text-emerald-600 border-emerald-100 bg-emerald-50" : "text-emerald-400 border-emerald-500/20 bg-emerald-500/5";
    }
    if (stepIndex === currentIndex) {
      return isLight ? "text-blue-600 border-blue-200 bg-blue-50" : "text-blue-400 border-blue-500/30 bg-blue-500/5 pulse-glow";
    }
    return isLight ? "text-black border-slate-400 bg-slate-50" : "text-slate-500 border-slate-900 bg-slate-950/20";
  };

  const getStepStatusText = (status: string) => {
    switch (status) {
      case "fetching_metadata":
        return t.statusFetching;
      case "parsing_formats":
        return t.statusParsing;
      case "downloading_video":
        return t.statusVideoDownload;
      case "downloading_audio":
        return t.statusAudioDownload;
      case "merging_muxing":
        return t.statusMuxing;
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
    if (bytes === null || bytes === undefined) return isFa ? "نامشخص" : "Unknown";
    if (bytes === 0) return "0 MB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const formatDuration = (seconds: number) => {
    if (!seconds) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className="flex flex-col gap-6 w-full">
        {/* Input Form & Format List Column */}
        <div className={`w-full border p-6 rounded-2xl shadow-xl space-y-6 transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          
          {error && (
            <div className={`flex items-center gap-2 p-3.5 rounded-xl text-xs font-semibold ${
              isLight ? "bg-red-50 text-red-600 border border-red-100" : "bg-red-500/10 text-red-400 border border-red-500/20"
            }`}>
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Persistent URL Analysis Form */}
          <form onSubmit={handleAnalyze} className="space-y-4">
            <div className="flex flex-col md:flex-row gap-3 md:gap-4 items-stretch md:items-end">
              {/* Video Link */}
              <div className="flex-1 w-full">
                <label className={`text-xs font-semibold block mb-2 ${isLight ? "text-black" : "text-slate-300"}`}>
                  {t.youtubeVideoLink}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    dir="ltr"
                    className={`w-full border rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-1 transition-all duration-300 text-left ${
                      isLight
                        ? "bg-slate-50 border-slate-400 text-black focus:border-red-500 focus:ring-red-500/20"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-red-500/50 focus:ring-red-500/20"
                    }`}
                    required
                  />
                  <Youtube className="absolute left-3.5 top-3.5 w-4 h-4 text-red-500 shrink-0 pointer-events-none" />
                </div>
              </div>

              {/* Rename Button & Destination Storage Selector - Horizontally Adjacent */}
              <div className="flex items-end gap-2.5 w-full md:w-auto">
                <div className="shrink-0 flex flex-col justify-end w-40 md:w-44">
                  <button
                    type="button"
                    id="yt-rename-toggle-btn"
                    disabled={!hasUrl}
                    onClick={() => {
                      if (!hasUrl) return;
                      setIsRenameEnabled(prev => !prev);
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
                    title={!hasUrl ? (isFa ? "ابتدا لینک ویدیو را وارد کنید" : "Enter video link first") : (isRenameEnabled ? t.renameActive : t.renameBeforeUpload)}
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

            <div className="flex justify-center mt-4">
              <button
                type="submit"
                disabled={analyzing || !url}
                className="neon-orbit-btn neon-orbit-btn--red flex items-center justify-center gap-2.5 py-3 px-8 min-w-[230px] font-bold rounded-xl text-base transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {analyzing ? (
                  <div className="flex items-center justify-center gap-2.5">
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span className="text-base font-bold tracking-wide">Fetching Video INFO</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2.5">
                    <FileSearch className="w-4 h-4 shrink-0 neon-orbit-btn__icon" />
                    <span className="text-base font-bold tracking-wide neon-orbit-btn__label">Get Video INFO</span>
                  </div>
                )}
              </button>
            </div>
          </form>

          {videoInfo && (
            <div className={`space-y-6 pt-5 border-t ${isLight ? "border-slate-300" : "border-slate-800/80"}`}>
              {/* Video Info Header Card (dir="ltr" places destination badge and clear button in top-right corner) */}
              <div 
                dir="ltr"
                className={`p-4 rounded-xl border flex flex-col md:flex-row gap-4 items-center md:items-start transition-colors ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/60 border-slate-800"
                }`}
              >
                {videoInfo.thumbnail && (
                  <div className="relative shrink-0 w-full md:w-44 aspect-video rounded-lg overflow-hidden border border-slate-700 bg-slate-900">
                    <img 
                      src={videoInfo.thumbnail} 
                      alt={videoInfo.title} 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
                        const videoId = match ? match[1] : null;
                        if (videoId && !target.src.includes(`vi/${videoId}/hqdefault.jpg`)) {
                          target.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
                        }
                      }}
                    />
                    <div className="absolute bottom-2 left-2 bg-black/80 text-[10px] text-white px-1.5 py-0.5 rounded font-mono flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(videoInfo.duration)}
                    </div>
                  </div>
                )}
                
                <div className="flex-1 min-w-0 space-y-2.5 w-full">
                  {/* Top Header Row: Title + Top-Right Destination Storage Badge */}
                  <div className="flex items-start justify-between gap-3">
                    <h3 
                      dir={isRTLText(videoInfo.title) ? "rtl" : "ltr"}
                      className={`font-bold text-sm leading-snug line-clamp-2 flex-1 min-w-0 ${isRTLText(videoInfo.title) ? "text-right" : "text-left"} ${isLight ? "text-black" : "text-white"}`}
                    >
                      {videoInfo.title}
                    </h3>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-2">
                        {/* Destination Storage Badge */}
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border shadow-sm transition-all ${
                          effectiveProvider === "telegram"
                            ? "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30 ring-1 ring-sky-500/10"
                            : effectiveProvider === "gdrive"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 ring-1 ring-emerald-500/10"
                            : effectiveProvider === "backblaze"
                            ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30 ring-1 ring-red-500/10"
                            : effectiveProvider === "koofr"
                            ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 ring-1 ring-blue-500/10"
                            : effectiveProvider === "huggingface"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 ring-1 ring-amber-500/10"
                            : effectiveProvider === "github"
                            ? "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30 ring-1 ring-slate-500/10"
                            : isLight
                            ? "bg-slate-100 text-black border-slate-400"
                            : "bg-slate-800 text-slate-300 border-slate-700"
                        }`}>
                          {getProviderIcon(effectiveProvider, "w-3.5 h-3.5 shrink-0")}
                          <span>{storageDisplayName}</span>
                        </div>

                        {/* Dedicated Clear Button placed right next to Storage Badge inside card */}
                        <button
                          type="button"
                          id="yt-clear-info-btn"
                          onClick={() => {
                            setUrl("");
                            setVideoInfo(null);
                            setCustomTitle("");
                            setIsRenameEnabled(false);
                            setTelegramCaption("");
                            setError("");
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            isLight
                              ? "bg-red-50 hover:bg-red-100 text-red-600 border-red-200"
                              : "bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/30"
                          }`}
                          title={isFa ? "پاک کردن لینک و اطلاعات ویدیو" : "Clear link and video info"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isFa ? "پاک کردن" : "Clear"}</span>
                        </button>
                      </div>

                      {/* Folder Badge only for Google Drive (Local Root Folder badge removed per design) */}
                      {effectiveProvider === "gdrive" && (
                        <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                          isLight ? "bg-slate-100/80 border-slate-400 text-slate-950" : "bg-slate-800/60 border-slate-700/60 text-slate-400"
                        }`}>
                          <Folder className="w-3 h-3 text-blue-400 shrink-0" />
                          <span>
                            {gdriveFolders.find(f => f.id === targetFolder)?.name || (isFa ? "پوشه اصلی گوگل درایو" : "Google Drive Root")}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* If Rename is enabled, show custom title input inside card */}
                  {isRenameEnabled && (
                    <div className="space-y-1 pt-1" dir={isFa ? "rtl" : "ltr"}>
                      <label className="text-[11px] font-bold flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <Edit3 className="w-3 h-3" />
                        <span>{t.customVideoTitle || (isFa ? "نام / عنوان دلخواه برای ذخیره:" : "Custom Title / Filename:")}</span>
                      </label>
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder={videoInfo.title}
                        dir="auto"
                        className={`w-full border rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 transition-all ${
                          isLight
                            ? "bg-white border-amber-300 text-black focus:border-amber-500 focus:ring-amber-500/20"
                            : "bg-slate-900 border-amber-500/50 text-white focus:border-amber-400 focus:ring-amber-400/20"
                        }`}
                      />
                    </div>
                  )}

                  {/* Telegram Caption Input (when Telegram destination is selected) */}
                  {isTelegramTarget && (
                    <div className="space-y-1 pt-1" dir={isFa ? "rtl" : "ltr"}>
                      <label className="text-[11px] font-bold flex items-center gap-1 text-sky-500 dark:text-sky-400">
                        <MessageSquare className="w-3 h-3" />
                        <span>{t.telegramCaption || (isFa ? "کپشن تلگرام (Telegram Caption):" : "Telegram Caption:")}</span>
                      </label>
                      <input
                        type="text"
                        value={telegramCaption}
                        onChange={(e) => setTelegramCaption(e.target.value)}
                        placeholder={t.telegramCaptionPlaceholder || (isFa ? "کپشن دلخواه برای ارسال به تلگرام (اختیاری)..." : "Custom Telegram caption (optional)...")}
                        dir="auto"
                        className={`w-full border rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 transition-all ${
                          isLight
                            ? "bg-white border-sky-300 text-black focus:border-sky-500 focus:ring-sky-500/20"
                            : "bg-slate-900 border-sky-500/50 text-white focus:border-sky-400 focus:ring-sky-400/20"
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Qualities Grid */}
              <div className="space-y-3">
                <h4 className={`text-xs font-bold ${isLight ? "text-black" : "text-slate-300"}`}>
                  {isFa ? "کیفیت‌های قابل دانلود:" : "Available Formats for Download:"}
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5" dir="ltr">
                  {videoInfo.formats.map((f) => {
                    const isAudio = f.formatId === "mp3" || f.ext === "mp3";
                    
                    // Translate or format the note beautifully
                    let displayNote = f.note || "";
                    if (!displayNote) {
                      displayNote = isAudio 
                        ? (isFa ? "فقط صدا (کیفیت عالی)" : "Audio Only (High Quality)") 
                        : (isFa ? "فیلم با صدا" : "Video with Audio");
                    } else {
                      const hasPersian = /[\u0600-\u06FF]/.test(displayNote);
                      if (hasPersian && !isFa) {
                        if (f.formatId === "mp3") displayNote = "High Quality Audio (MP3)";
                        else if (f.formatId === "1080p") displayNote = "Full HD Video";
                        else if (f.formatId === "720p") displayNote = "HD Video";
                        else if (f.formatId === "480p") displayNote = "Medium Quality Video";
                        else if (f.formatId === "360p") displayNote = "Standard Video";
                        else displayNote = "Video Track";
                      } else if (!hasPersian && isFa) {
                        if (displayNote.includes("fps")) {
                          displayNote = displayNote.replace("fps", " فریم");
                        }
                      }
                    }

                    return (
                      <div 
                        key={f.formatId}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition-all duration-300 ${
                          isAudio ? "md:col-start-2 lg:col-start-3" : ""
                        } ${
                          isLight 
                            ? "bg-white border-slate-400 hover:border-blue-500/50 hover:shadow-md hover:shadow-slate-100" 
                            : "bg-slate-900/40 border-slate-800/80 hover:border-red-500/30 hover:shadow-lg hover:shadow-red-500/5"
                        }`}
                      >
                        {/* Top row: Icon + Quality inline with Size */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className={`p-1.5 rounded-lg shrink-0 ${
                              isAudio 
                                ? "bg-amber-500/10 text-amber-500" 
                                : "bg-red-500/10 text-red-500"
                            }`}>
                              {isAudio ? <Music className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                            </div>
                            <span className={`text-xs font-bold tracking-tight truncate ${isLight ? "text-black" : "text-white"}`}>
                              {f.quality}
                            </span>
                          </div>
                          <span className="text-xs font-bold font-mono text-slate-400 shrink-0">
                            {formatBytes(f.size)}
                          </span>
                        </div>

                        {/* Bottom row: Format & Codec note inline with compact Download button */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-slate-500 font-mono truncate min-w-0">
                            {f.ext.toUpperCase()} • {displayNote}
                          </span>
                          <button
                            onClick={() => handleStartDownload(f.formatId, f.quality)}
                            disabled={loading}
                            className="flex items-center justify-center gap-1 py-1 px-2.5 bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-[11px] font-semibold rounded-md transition-all active:scale-95 cursor-pointer shrink-0"
                          >
                            <Download className="w-3 h-3" />
                            <span>{isFa ? "دانلود" : "Download"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Live Step Progression Dashboard - only show when there is an active/completed download */}
        {transfers.length > 0 && (
          <div className={`w-full border p-6 rounded-2xl shadow-xl flex flex-col transition-colors ${
            isLight ? "bg-white border-slate-400 text-black" : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <h3 className={`text-sm font-semibold border-b pb-3 mb-4 flex justify-between items-center ${isLight ? "border-slate-400" : "border-slate-800"}`}>
              <span className="font-sans">{t.videoDownloadStatus}</span>
              <button 
                onClick={async () => {
                  try {
                    await apiFetch("/api/transfers", { method: "DELETE" });
                    setTransfers([]);
                  } catch(e) {}
                }}
                className="text-red-500 hover:text-red-600 transition-colors bg-red-500/10 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                title={isFa ? "پاکسازی لیست" : "Clear list"}
              >
                <span>{isFa ? "پاکسازی لیست" : "Clear List"}</span>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </h3>

            <div className="flex-1 space-y-4">
              {transfers.map((item) => {
                const targetKey = item.storageTarget || "local";
                const isTitleRTL = isRTLText(item.name);
                const isStage2 = item.status === "streaming_to_cloud";
                return (
                <div key={item.id} className={`border p-4 rounded-xl space-y-4 ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/40 border-slate-900"
                }`}>
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <span 
                        className={`text-sm font-bold font-mono line-clamp-1 block select-all ${
                          isLight ? "text-black" : "text-white"
                        } ${isTitleRTL ? "text-right" : "text-left"}`} 
                        title={item.name} 
                        style={{ direction: isTitleRTL ? "rtl" : "ltr" }}
                      >
                        {item.name}
                      </span>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {(() => {
                          const tk = String(targetKey).toLowerCase();
                          // First check if targetKey matches a database storage instance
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
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-500/10 text-slate-400 border border-slate-500/20">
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

                        {targetKey !== "local" && (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                            isStage2 
                              ? "bg-purple-500/10 text-purple-400 border-purple-500/20" 
                              : item.status === "completed"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                              : "bg-blue-500/10 text-blue-400 border-blue-500/20"
                          }`}>
                            <span>
                              {item.status === "completed"
                                ? (isFa ? "تکمیل شده (هر دو مرحله)" : "Completed (Both Stages)")
                                : isStage2 
                                ? (isFa ? "مرحله ۲ از ۲: آپلود به فضای ابری" : "Stage 2/2: Cloud Upload") 
                                : (isFa ? "مرحله ۱ از ۲: دانلود به سرور" : "Stage 1/2: Download to Server")}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                      {item.status === "completed" && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                      {item.status === "failed" && <AlertCircle className="w-5 h-5 text-red-500" />}
                      {item.status !== "completed" && item.status !== "failed" && (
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
                        className={`flex items-center gap-1.5 px-2 py-1 rounded border transition cursor-pointer text-xs font-semibold ${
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
                  {/* Clean Simple Progress Bar UI */}
                  {(() => {
                    const hasKnownProgress =
                      item.status === "completed" ||
                      item.total > 0 ||
                      (typeof item.progress === "number" && item.progress > 0);
                    const pct = item.status === "completed" ? 100 : Math.min(100, Math.max(0, item.progress || 0));
                    return (
                      <div className="space-y-2 mt-4 font-sans">
                        <div className="flex justify-between items-center text-sm font-medium">
                          <span className={isLight ? "text-black" : "text-slate-300"}>
                            {getStepStatusText(item.status)}
                          </span>
                          <span className={`font-mono font-bold ${isLight ? "text-black" : "text-white"}`}>
                            {hasKnownProgress ? `${pct}%` : "—"}
                          </span>
                        </div>
                        <div className={`w-full h-2.5 rounded-full overflow-hidden ${isLight ? "bg-slate-200" : "bg-slate-800"}`}>
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.status === "completed"
                                ? "bg-emerald-500"
                                : item.status === "failed"
                                ? "bg-red-500"
                                : isStage2
                                ? "bg-purple-500"
                                : "bg-blue-500"
                            } ${!hasKnownProgress && item.status !== "failed" ? (isStage2 ? "animate-upload-stage-indeterminate" : "animate-progress-indeterminate") : ""}`}
                            style={{
                              width: hasKnownProgress ? `${pct}%` : (isStage2 ? "20%" : "28%"),
                              marginLeft: !hasKnownProgress && isStage2 ? "50%" : undefined
                            }}
                          ></div>
                        </div>
                        
                        <div className="flex justify-between items-center text-xs font-mono font-medium pt-1" style={{ direction: "ltr" }}>
                          <span className={isLight ? "text-slate-950" : "text-slate-400"}>
                            {item.total > 0 ? `${formatBytes(item.loaded)} / ${formatBytes(item.total)}` : formatBytes(item.loaded)}
                          </span>
                          {item.status !== "completed" && item.status !== "failed" && (
                            <span className="flex items-center gap-1 font-bold text-blue-500 bg-blue-500/10 dark:bg-blue-500/20 px-2 py-0.5 rounded">
                              <CloudLightning className="w-3 h-3 animate-pulse" />
                              <span>{(item as any).speed && (item as any).speed > 0 ? `${formatBytes((item as any).speed)}/s` : (item.loaded > 0 ? "Transferring..." : "Processing...")}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {item.status === "failed" && (
                    <div className="pt-2">
                      <div className="p-2.5 bg-red-500/10 border border-red-500/20 text-red-500 rounded-lg text-[11px] leading-relaxed mb-3">
                        {translateErrorMessage(item.errorMessage, isFa)}
                      </div>
                      <div className="flex justify-end gap-2 font-sans">
                        <button 
                          onClick={async () => {
                            try {
                              if (item.url) {
                                // Trigger retry
                                await apiFetch("/api/files/youtube-download", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    url: item.url,
                                    parentId: item.parentId,
                                    format: item.format || "mp4",
                                    storageTarget: item.storageTarget,
                                  })
                                });
                                // Remove old transfer
                                await apiFetch(`/api/transfers/${item.id}`, { method: "DELETE" });
                              }
                            } catch(e) {}
                          }}
                          className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>{isFa ? "تلاش مجدد" : "Retry"}</span>
                        </button>
                        <button 
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/transfers/${item.id}`, { method: "DELETE" });
                              setTransfers(prev => prev.filter(t => t.id !== item.id));
                            } catch(e) {}
                          }}
                          className="px-3.5 py-1.5 bg-red-600/90 hover:bg-red-600 text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{isFa ? "حذف" : "Delete"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Hide instructions when video info is shown, fetching info, or transfers exist */}
      {!videoInfo && !analyzing && !loading && transfers.length === 0 && (
        <div className={`mt-8 p-6 border rounded-2xl text-sm space-y-3 ${
          isLight ? "bg-slate-50 border-slate-400 text-black" : "bg-slate-900/60 border-slate-800 text-slate-300"
        }`}>
          <div className="flex items-center gap-2 font-bold mb-2">
            <Sparkles className="w-5 h-5 text-red-500" />
            <span className="text-base">{t.whyYoutubeTitle}</span>
          </div>
          <p className="leading-relaxed">{t.whyYoutubePoint1}</p>
          <p className="leading-relaxed">{t.whyYoutubePoint2}</p>
          <p className="leading-relaxed">{t.whyYoutubePoint3}</p>
        </div>
      )}
    </div>
  );
}
