import React from "react";
import { HardDrive, ArrowUp, ArrowDown, FileText, Video, Music, Image, File } from "lucide-react";
import { FolderItem, FileItem, StorageStats as IStorageStats } from "../types";
import { translations } from "../translations";

interface StorageStatsProps {
  files: FileItem[];
  folders: FolderItem[];
  stats: IStorageStats;
  diskSpace?: { total: number, free: number };
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
}

export default function StorageStats({
  files,
  folders,
  stats,
  diskSpace = { total: 2 * 1024 * 1024 * 1024, free: 2 * 1024 * 1024 * 1024 },
  currentLang = "fa",
  currentTheme = "dark"
}: StorageStatsProps) {
  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";

  // Format bytes
  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  // Group files by types (ONLY local files calculate towards local used storage!)
  const fileStats = React.useMemo(() => {
    let docSize = 0, docCount = 0;
    let videoSize = 0, videoCount = 0;
    let audioSize = 0, audioCount = 0;
    let imgSize = 0, imgCount = 0;
    let otherSize = 0, otherCount = 0;
    let localUsed = 0;

    const localFiles = files?.filter((f) => !f.storageTarget || f.storageTarget === "local");

    localFiles.forEach((f) => {
      localUsed += f.size;
      if (f.type === "pdf" || f.type === "document" || f.type === "text") {
        docSize += f.size;
        docCount++;
      } else if (f.type === "video") {
        videoSize += f.size;
        videoCount++;
      } else if (f.type === "audio") {
        audioSize += f.size;
        audioCount++;
      } else if (f.type === "image") {
        imgSize += f.size;
        imgCount++;
      } else {
        otherSize += f.size;
        otherCount++;
      }
    });

    const totalCapacity = diskSpace.total || (2 * 1024 * 1024 * 1024);

    return {
      localUsed,
      totalCapacity,
      groups: [
        { name: isFa ? "ویدیوها و فیلم‌ها" : "Videos & Movies", count: videoCount, size: videoSize, color: "bg-red-500", textColor: "text-red-500", icon: Video, pct: totalCapacity ? (videoSize / totalCapacity) * 100 : 0 },
        { name: isFa ? "اسناد و فایل‌های متنی" : "Documents & Text Files", count: docCount, size: docSize, color: "bg-blue-500", textColor: "text-blue-500", icon: FileText, pct: totalCapacity ? (docSize / totalCapacity) * 100 : 0 },
        { name: isFa ? "فایل‌های صوتی و موزیک" : "Audio & Music Files", count: audioCount, size: audioSize, color: "bg-amber-500", textColor: "text-amber-500", icon: Music, pct: totalCapacity ? (audioSize / totalCapacity) * 100 : 0 },
        { name: isFa ? "تصاویر و عکس‌ها" : "Images & Photos", count: imgCount, size: imgSize, color: "bg-emerald-500", textColor: "text-emerald-500", icon: Image, pct: totalCapacity ? (imgSize / totalCapacity) * 100 : 0 },
        { name: isFa ? "سایر فایل‌ها" : "Other Files", count: otherCount, size: otherSize, color: "bg-slate-500", textColor: "text-slate-500", icon: File, pct: totalCapacity ? (otherSize / totalCapacity) * 100 : 0 }
      ]
    };
  }, [files, diskSpace, isFa]);

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      {/* Bento Grid Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className={`border p-5 rounded-2xl flex items-center justify-between shadow-lg transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <div className={isFa ? "text-right" : "text-left"}>
            <span className={`text-xs block mb-1 ${isLight ? "text-black" : "text-slate-400"}`}>{t.usedStorage}</span>
            <span className="text-xl font-bold font-mono text-blue-500">{formatBytes(fileStats.localUsed)}</span>
            <span className="text-[10px] text-slate-400 block mt-1">{isFa ? `از کل ظرفیت ${formatBytes(diskSpace.total)} (فقط لوکال)` : `Of ${formatBytes(diskSpace.total)} capacity (Local only)`}</span>
          </div>
          <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-2xl shrink-0">
            <HardDrive className="w-6 h-6 text-blue-500 animate-pulse" />
          </div>
        </div>

        <div className={`border p-5 rounded-2xl flex items-center justify-between shadow-lg transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <div className={isFa ? "text-right" : "text-left"}>
            <span className={`text-xs block mb-1 ${isLight ? "text-black" : "text-slate-400"}`}>{t.uploadedBandwidth}</span>
            <span className="text-xl font-bold font-mono text-emerald-500">{formatBytes(stats.totalUploadedBytes)}</span>
            <span className="text-[10px] text-slate-400 block mt-1">{isFa ? "ترافیک مصرفی دریافت فایل‌ها" : "Uploaded ingress bandwidth"}</span>
          </div>
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl shrink-0">
            <ArrowUp className="w-6 h-6 text-emerald-500" />
          </div>
        </div>

        <div className={`border p-5 rounded-2xl flex items-center justify-between shadow-lg transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <div className={isFa ? "text-right" : "text-left"}>
            <span className={`text-xs block mb-1 ${isLight ? "text-black" : "text-slate-400"}`}>{t.downloadedBandwidth}</span>
            <span className="text-xl font-bold font-mono text-violet-500">{formatBytes(stats.totalDownloadedBytes)}</span>
            <span className="text-[10px] text-slate-400 block mt-1">{isFa ? "ترافیک مصرفی ارسال فایل‌ها" : "Downloaded egress bandwidth"}</span>
          </div>
          <div className="p-3 bg-violet-500/10 border border-violet-500/20 rounded-2xl shrink-0">
            <ArrowDown className="w-6 h-6 text-violet-500" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* File types breakdown */}
        <div className={`border p-6 rounded-2xl shadow-lg transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <h3 className={`text-sm font-bold mb-4 ${isLight ? "text-slate-950" : "text-white"}`}>{t.filesBreakdown}</h3>
          <div className="space-y-4">
            {fileStats.groups.map((group, idx) => {
              const Icon = group.icon;
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <div className="flex items-center gap-2">
                      <div className={`p-1.5 rounded-lg ${group.textColor} ${isLight ? "bg-slate-100" : "bg-slate-800"}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className={`font-semibold ${isLight ? "text-black" : "text-slate-300"}`}>{group.name}</span>
                    </div>
                    <div className={isFa ? "text-left font-mono" : "text-right font-mono"}>
                      <span className="text-slate-400 text-[11px] ml-2">({group.count} {isFa ? "فایل" : "files"})</span>
                      <span className={`font-bold ${isLight ? "text-slate-950" : "text-white"}`}>{formatBytes(group.size)}</span>
                    </div>
                  </div>
                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? "bg-slate-100" : "bg-slate-800"}`}>
                    <div className={`h-full ${group.color} rounded-full`} style={{ width: `${group.pct}%` }}></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Directory breakdown stats */}
        <div className={`border p-6 rounded-2xl shadow-lg flex flex-col justify-between transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800/80"
        }`}>
          <div>
            <h3 className={`text-sm font-bold mb-4 ${isLight ? "text-slate-950" : "text-white"}`}>{t.systemSummary}</h3>
            <div className="grid grid-cols-2 gap-4 text-center">
              <div className={`border p-4 rounded-xl ${isLight ? "bg-slate-50 border-slate-150" : "bg-slate-800/20 border-slate-800"}`}>
                <span className={`text-[11px] block mb-1 ${isLight ? "text-black" : "text-slate-400"}`}>{t.foldersCount}</span>
                <span className="text-2xl font-bold font-mono text-blue-500">{(folders?.length || 0)}</span>
              </div>
              <div className={`border p-4 rounded-xl ${isLight ? "bg-slate-50 border-slate-150" : "bg-slate-800/20 border-slate-800"}`}>
                <span className={`text-[11px] block mb-1 ${isLight ? "text-black" : "text-slate-400"}`}>{t.filesCount}</span>
                <span className="text-2xl font-bold font-mono text-emerald-500">{(files?.length || 0)}</span>
              </div>
            </div>
          </div>

          <div className={`border-t pt-4 mt-4 text-xs space-y-2 ${isLight ? "border-slate-400 text-slate-950" : "border-slate-800 text-slate-400"}`}>
            <div className="flex justify-between">
              <span>{isFa ? "وضعیت سرور:" : "Server Status:"}</span>
              <span className="text-emerald-500 font-semibold">{isFa ? "پایدار (Online)" : "Stable (Online)"}</span>
            </div>
            <div className="flex justify-between">
              <span>{isFa ? "سیستم مدیریت حافظه:" : "Storage Engine:"}</span>
              <span className={isLight ? "text-black" : "text-slate-300"}>{isFa ? "پویا و هوشمند" : "Dynamic & Intelligent"}</span>
            </div>
            <div className="flex justify-between">
              <span>{isFa ? "آخرین به‌روزرسانی:" : "Last Update:"}</span>
              <span className={`font-mono ${isLight ? "text-black" : "text-slate-300"}`}>{isFa ? "هم‌اکنون" : "Just now"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
