import React, { useEffect, useState } from "react";
import {
  Info,
  BookOpen,
  Globe,
  Youtube,
  Link,
  Magnet,
  Cloud,
  Settings,
  Send,
  Github,
  HardDrive,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  Cpu,
  Server,
  Zap,
  Sparkles,
  FileCode2,
  FolderTree,
  Terminal,
  Database,
  ArrowRight,
  ArrowLeft,
  FileText,
  Trash2,
  RefreshCw
} from "lucide-react";

interface AboutPanelProps {
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
  setActiveTab?: (tab: any) => void;
}

export default function AboutPanel({
  currentLang,
  currentTheme,
  setActiveTab
}: AboutPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<"about" | "howToUse" | "logs">("about");
  const [transferLogs, setTransferLogs] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [openAboutAccordion, setOpenAboutAccordion] = useState<string | null>("remote");
  const [openGuideAccordion, setOpenGuideAccordion] = useState<string | null>("telegram");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showDeleteLogsConfirm, setShowDeleteLogsConfirm] = useState(false);

  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(current => current === id ? null : current), 1800);
    } catch (error: any) {
      setLogsError(error?.message || (isFa ? "کپی انجام نشد." : "Copy failed."));
    }
  };

  const loadTransferLogs = async () => {
    setLogsLoading(true);
    setLogsError(null);
    try {
      const response = await fetch("/api/transfer-logs", { credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || `HTTP ${response.status}`);
      setTransferLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (error: any) {
      setLogsError(error?.message || (isFa ? "دریافت گزارش‌ها ناموفق بود." : "Could not load logs."));
    } finally {
      setLogsLoading(false);
    }
  };

  const copyAllTransferLogs = () => handleCopy(`Transfer Logs\n${JSON.stringify(transferLogs, null, 2)}`, "all-transfer-logs");
  const copyOneTransferLog = (entry: any) => handleCopy(`${entry.event}\n${JSON.stringify(entry, null, 2)}`, entry.id);
  const deleteOneTransferLog = async (id: string) => {
    try {
      const response = await fetch(`/api/transfer-logs/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || `HTTP ${response.status}`);
      setTransferLogs(current => current.filter(entry => entry.id !== id));
    } catch (error: any) {
      setLogsError(error?.message || "Delete failed.");
    }
  };
  const clearTransferLogs = async () => {
    try {
      const response = await fetch("/api/transfer-logs", { method: "DELETE", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || `HTTP ${response.status}`);
      setTransferLogs([]);
      setShowDeleteLogsConfirm(false);
    } catch (error: any) {
      setLogsError(error?.message || "Delete failed.");
    }
  };

  useEffect(() => {
    if (activeSubTab === "logs") loadTransferLogs();
  }, [activeSubTab]);

  return (
    <div
      className="space-y-6 w-full max-w-6xl mx-auto transition-all duration-300"
      style={{ direction: isFa ? "rtl" : "ltr" }}
    >
      {/* Top Header Bar: Sub-tabs */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800/80 mb-6">
        {/* Navigation Sub-Tabs */}
        <div className={`flex items-center p-1.5 rounded-2xl border ${
          isLight ? "bg-slate-100 border-slate-200" : "bg-slate-950/70 border-slate-800"
        }`}>
          {/* Sub-tab 1: About Panel */}
          <button
            id="subtab-about-panel"
            onClick={() => setActiveSubTab("about")}
            className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 cursor-pointer ${
              activeSubTab === "about"
                ? isLight
                  ? "bg-white text-blue-600 shadow-sm border border-slate-200"
                  : "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                : isLight
                ? "text-slate-600 hover:text-slate-900"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>{isFa ? "درباره پنل (معماری فنی)" : "About Panel"}</span>
          </button>

          {/* Sub-tab 2: How to Use */}
          <button
            id="subtab-how-to-use"
            onClick={() => setActiveSubTab("howToUse")}
            className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 cursor-pointer ${
              activeSubTab === "howToUse"
                ? isLight
                  ? "bg-white text-blue-600 shadow-sm border border-slate-200"
                  : "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                : isLight
                ? "text-slate-600 hover:text-slate-900"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>{isFa ? "راهنمای استفاده و راه‌اندازی" : "How to Use"}</span>
          </button>

          {/* Sub-tab 3: Transfer Logs */}
          <button
            id="subtab-transfer-logs"
            onClick={() => setActiveSubTab("logs")}
            className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 cursor-pointer ${
              activeSubTab === "logs"
                ? isLight ? "bg-white text-blue-600 shadow-sm border border-slate-200" : "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                : isLight ? "text-slate-600 hover:text-slate-900" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>{isFa ? "گزارش‌ها" : "Logs"}</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* SUB-TAB 1: ABOUT PANEL (TECHNICAL OVERVIEW & ARCHITECTURE) */}
      {/* ======================================================== */}
      {activeSubTab === "about" && (
        <div className="space-y-8 animate-fadeIn">
          {/* Hero Section */}
          <div className={`relative overflow-hidden p-6 sm:p-8 rounded-3xl border ${
            isLight
              ? "bg-gradient-to-br from-blue-50/80 via-white to-indigo-50/50 border-blue-200/80"
              : "bg-gradient-to-br from-blue-950/30 via-slate-900/60 to-purple-950/20 border-blue-500/20 shadow-inner"
          }`}>
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className={`p-2.5 rounded-2xl shadow-lg border flex items-center justify-center ${
                    isLight
                      ? "bg-blue-600 text-white border-blue-500 shadow-blue-500/20"
                      : "bg-blue-600/30 text-blue-400 border-blue-500/40 shadow-blue-500/10"
                  }`}>
                    <img src="/favicon.svg" alt="App Logo" className="w-8 h-8 object-contain" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight">
                      NotDev Cloud Manager
                    </h1>
                    <p className={`text-xs font-mono font-medium ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                      All-in-One Cloud Management & Streaming Downloader
                    </p>
                  </div>
                </div>

                <p className={`text-xs sm:text-sm leading-relaxed max-w-3xl ${
                  isLight ? "text-slate-700" : "text-slate-300"
                }`}>
                  {isFa
                    ? "پنل مدیریت فایل و فضای ذخیره‌سازی ابری کاملاً مستقل (Self-Hosted) که به شما امکان می‌دهد چندین ارائه‌دهنده ابری نامحدود و رایگان (نظیر تلگرام، گوگل درایو، هاگینگ فیس، گیت‌هاب و بک‌بلیز) را در یک داشبورد مدرن یکپارچه مدیریت کنید، بدون اینکه نیازی به خرید سرورها یا هاست‌های ذخیره‌سازی گران‌قیمت داشته باشید."
                    : "A powerful, self-hosted multi-cloud management dashboard and high-performance streaming downloader. Seamlessly aggregate unlimited free and robust storages (Telegram, Google Drive, Hugging Face, GitHub, and Backblaze) into one unified hub without expensive hosting costs."}
                </p>

                {/* Tech Badges */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold border ${
                    isLight ? "bg-blue-100 text-blue-800 border-blue-300" : "bg-blue-950/70 text-blue-300 border-blue-700/50"
                  }`}>
                    <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                    v2.1.8
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    isLight ? "bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-800/80 text-slate-300 border-slate-700"
                  }`}>
                    <Cpu className="w-3.5 h-3.5 text-emerald-500" />
                    Node.js & Express + React 19
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    isLight ? "bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-800/80 text-slate-300 border-slate-700"
                  }`}>
                    <ShieldCheck className="w-3.5 h-3.5 text-violet-500" />
                    100% Private & Self-Hosted
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    isLight ? "bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-800/80 text-slate-300 border-slate-700"
                  }`}>
                    <FileCode2 className="w-3.5 h-3.5 text-amber-500" />
                    MIT License
                  </span>
                </div>
              </div>

              {/* Quick Links to Dev */}
              <div className="flex md:flex-col gap-2 shrink-0 w-full md:w-auto">
                <a
                  href="https://t.me/NottDev"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                    isLight
                      ? "bg-white hover:bg-blue-50 border-blue-300 text-blue-700 shadow-sm"
                      : "bg-blue-600/20 hover:bg-blue-600/30 border-blue-500/40 text-blue-300"
                  }`}
                >
                  <Send className="w-4 h-4 text-blue-500" />
                  <span>Telegram: @NottDev</span>
                </a>
                <a
                  href="https://github.com/NottDevv/NotDev-Cloud-Manager"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                    isLight
                      ? "bg-white hover:bg-slate-100 border-slate-300 text-slate-800 shadow-sm"
                      : "bg-slate-800/60 hover:bg-slate-800 border-slate-700 text-slate-200"
                  }`}
                >
                  <Github className="w-4 h-4 text-slate-400" />
                  <span>GitHub Repository</span>
                </a>
              </div>
            </div>
          </div>

          {/* Key Architectural Highlights Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className={`p-4 rounded-2xl border ${
              isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/60 border-slate-800"
            }`}>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                  <Zap className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold">{isFa ? "استریم بدون مصرف رم بالا" : "Zero-RAM Streaming"}</h2>
              </div>
              <p className={`text-xs leading-relaxed ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                {isFa
                  ? "انتقال فایل‌ها با استریمینگ پایپلاینی چانک به چانک مستقیم به کلود بدون نگهداری چند گیگابایت در حافظه RAM سرور."
                  : "Streams direct web downloads chunk-by-chunk straight to cloud destinations without loading huge multi-gigabyte files into RAM."}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border ${
              isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/60 border-slate-800"
            }`}>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500 border border-purple-500/20">
                  <Magnet className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold">{isFa ? "کلاینت تورنت P2P اختصاصی" : "Selective P2P Torrent"}</h2>
              </div>
              <p className={`text-xs leading-relaxed ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                {isFa
                  ? "دریافت متادیتا و درخت فایل‌های تورنت، امکان تیک زدن فایل‌های انتخابی و فشرده‌سازی در قالب فایل ZIP قبل از انتقال به کلود."
                  : "Inspects torrent file trees, lets you selectively pick files, and optionally creates a consolidated ZIP archive before uploading."}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border ${
              isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/60 border-slate-800"
            }`}>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  <Database className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold">{isFa ? "ناوگان ذخیره‌سازی ابری" : "Multi-Cloud Fleet"}</h2>
              </div>
              <p className={`text-xs leading-relaxed ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                {isFa
                  ? "پشتیبانی همزمان از تلگرام (Bot & MTProto)، گوگل درایو (OAuth2)، هاگینگ فیس، گیت‌هاب ریلیز، بک‌بلیز B2 و کوفر WebDAV."
                  : "Full integration with Telegram (Bot & MTProto), Google Drive, Hugging Face, GitHub Releases, Backblaze B2, and Koofr."}
              </p>
            </div>
          </div>

          {/* ======================================================== */}
          {/* SECTION: TECHNICAL ARCHITECTURE & MODULES EXPLANATION    */}
          {/* ======================================================== */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-blue-500" />
              <h2 className="text-base sm:text-lg font-bold">
                {isFa ? "معماری فنی و نحوه عملکرد اجزای پنل" : "Technical Architecture & Operational Workflow"}
              </h2>
            </div>
            <p className={`text-xs leading-relaxed ${isLight ? "text-slate-600" : "text-slate-400"}`}>
              {isFa
                ? "برای درک عمیق از عملکرد هر بخش و فیلدهای مربوطه، روی هر آیتم کلیک کنید:"
                : "Click on any operational module below to inspect its architecture, parameters, and inner mechanics:"}
            </p>

            {/* Accordion 1: Remote Upload */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenAboutAccordion(openAboutAccordion === "remote" ? null : "remote")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <Link className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "🔄 معماری دانلود از راه دور (Remote Upload)" : "🔄 Remote Upload: Streaming Pipeline & Architecture"}</span>
                </div>
                {openAboutAccordion === "remote" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openAboutAccordion === "remote" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <p>
                    {isFa
                      ? "در سیستم Remote Upload، فایل بدون دانلود شدن روی کامپیوتر یا موبایل شما، مستقیماً توسط سرور از طریق لینک مستقیم دریافت می‌شود. برای بهینه‌سازی حداکثری و جلوگیری از کرش سرور:"
                      : "The Remote Upload system handles direct file ingestion without using your client bandwidth or RAM. Key architectural points:"}
                  </p>
                  <ul className="list-disc list-inside space-y-1.5 ps-2">
                    <li>
                      <strong className="text-emerald-500">{isFa ? "استریمینگ پیوسته (Chunked Pipeline):" : "Chunked Stream Pipeline:"}</strong>{" "}
                      {isFa
                        ? "داده‌ها به صورت بایت به بایت از سرور مبدا خوانده شده و همزمان از طریق پروتکل آپلود قابل ادامه (Resumable Upload) به کلود مقصد هدایت می‌شوند؛ بنابراین مصرف رم همواره زیر ۵۰ مگابایت می‌ماند."
                        : "Data is streamed chunk-by-chunk from source to destination via Node.js stream pipelines, ensuring memory stays strictly minimal regardless of file size."}
                    </li>
                    <li>
                      <strong className="text-emerald-500">{isFa ? "فیلد Rename Before Upload:" : "Rename Before Upload Field:"}</strong>{" "}
                      {isFa
                        ? "امکان تغییر نام فایل قبل از ذخیره‌سازی، اصلاح فرمت و حذف کاراکترهای مخرب از نام فایل به طور خودکار."
                        : "Allows sanitizing file names, renaming extensions, and specifying exact custom identifiers prior to cloud ingestion."}
                    </li>
                    <li>
                      <strong className="text-emerald-500">{isFa ? "انتخاب Destination Storage:" : "Destination Storage Field:"}</strong>{" "}
                      {isFa
                        ? "مشخص‌کننده کلود مقصد (لوکال، تلگرام، گوگل درایو، هاگینگ فیس و...). استریم مستقیماً بر اساس آداپتور همان کلود تطبیق داده می‌شود."
                        : "Directs stream chunks to the exact cloud adapter (Telegram, Google Drive, Hugging Face, etc.) with custom authentication headers."}
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Accordion 2: YouTube Downloader */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenAboutAccordion(openAboutAccordion === "youtube" ? null : "youtube")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20">
                    <Youtube className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "🎬 دانلودر یوتیوب: موتور yt-dlp و ادغام FFmpeg" : "🎬 YouTube Downloader: yt-dlp Core & FFmpeg Muxing"}</span>
                </div>
                {openAboutAccordion === "youtube" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openAboutAccordion === "youtube" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <p>
                    {isFa
                      ? "یوتیوب ویدیوهای باکیفیت بالا (1080p، 2K، 4K) را به صورت دو ترک مجزا (ترک تصویر و ترک صدا) ارائه می‌دهد. معماری دانلودر یوتیوب پنل شامل مراحل زیر است:"
                      : "YouTube delivers high-resolution streams as split audio and video tracks. Our downloader orchestrates:"}
                  </p>
                  <ul className="list-disc list-inside space-y-1.5 ps-2">
                    <li>
                      <strong className="text-red-500">{isFa ? "استخراج فرمت‌ها با yt-dlp:" : "yt-dlp Format Extraction:"}</strong>{" "}
                      {isFa
                        ? "بررسی متادیتای ویدیو، لیست کردن رزولوشن‌های موجود (۴K، ۱۰۸۰p، ۷۲۰p و...) و فرمت‌های صوتی (MP3/M4A) به همراه حجم تخمینی."
                        : "Probes video metadata, extracts stream manifests, lists all available video/audio formats with approximate sizes."}
                    </li>
                    <li>
                      <strong className="text-red-500">{isFa ? "ادغام و کدگذاری با FFmpeg:" : "FFmpeg Remuxing Engine:"}</strong>{" "}
                      {isFa
                        ? "هنگامی که کیفیت‌های بالای ۱۰۸۰p انتخاب شوند، سرور ترک ویدیویی بدون صدا و ترک صوتی مجزا را دانلود کرده و با سرعت بسیار بالا از طریق FFmpeg در قالب یک فایل استاندارد MP4 ادغام (Mux) می‌کند."
                        : "Downloads separate audio and video streams and muxes them into a unified, high-compatibility MP4 container without quality loss."}
                    </li>
                    <li>
                      <strong className="text-red-500">{isFa ? "انتقال خودکار به کلود:" : "Automated Cloud Forwarding:"}</strong>{" "}
                      {isFa
                        ? "پس از ادغام، فایل بدون معطلی به کلود انتخابی ارسال شده و فایل‌های موقت در دایرکتوری `app_tmp` پاکسازی می‌شوند."
                        : "Upon mux completion, the file is pushed directly to your cloud storage and transient files are purged from `app_tmp`."}
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Accordion 3: Torrent Downloader */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenAboutAccordion(openAboutAccordion === "torrent" ? null : "torrent")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500 border border-purple-500/20">
                    <Magnet className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "⚡ کلاینت تورنت و مپینگ فایل‌ها به کلود" : "⚡ Torrent Downloader: P2P Swarm & Cloud Mapping"}</span>
                </div>
                {openAboutAccordion === "torrent" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openAboutAccordion === "torrent" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <p>
                    {isFa
                      ? "دانلودر تورنت پنل از موتور همتا به همتا (P2P) مبتنی بر وب‌تورنت برای دریافت لینک‌های مگنت و فایل‌های .torrent استفاده می‌کند:"
                      : "The Torrent engine provides complete BitTorrent swarm ingestion directly to your cloud storage:"}
                  </p>
                  <ul className="list-disc list-inside space-y-1.5 ps-2">
                    <li>
                      <strong className="text-purple-500">{isFa ? "مرحله Get Torrent INFO:" : "Metadata Inspection (Get INFO):"}</strong>{" "}
                      {isFa
                        ? "شناسایی سریع همتایان (Peers) و سیدرها (Seeds)، خواندن Bencode متادیتا و نمایش کامل لیست فایل‌ها با حجم دقیق."
                        : "Connects to DHT and trackers, decodes the torrent manifest, and displays the exact file hierarchy."}
                    </li>
                    <li>
                      <strong className="text-purple-500">{isFa ? "دانلود انتخابی (Selective Download):" : "Selective Ingestion:"}</strong>{" "}
                      {isFa
                        ? "امکان انتخاب هوشمند فقط فایل‌های مورد نظر (مثلاً یک فیلم درون یک پکیج ۵۰ گیگابایتی) بدون هدر رفت زمان و ترافیک سرور."
                        : "Deselect unwanted sample files, trailers, or text files to save storage and server bandwidth."}
                    </li>
                    <li>
                      <strong className="text-purple-500">{isFa ? "گزینه فشرده‌سازی ZIP قبل از آپلود:" : "Zip Files Before Upload Option:"}</strong>{" "}
                      {isFa
                        ? "در صورت انتخاب، تمام فایل‌های دانلود شده به صورت فشرده در قالب یک فایل ZIP بسته‌بندی شده و سپس در کلود ذخیره می‌شوند."
                        : "Packages all downloaded files into a single, organized ZIP file before transmitting to your remote cloud storage."}
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Accordion 4: Cloud Storage Manager */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenAboutAccordion(openAboutAccordion === "cloud" ? null : "cloud")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                    <Cloud className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "☁️ معماری مدیریت فضاهای ابری (Cloud Storages)" : "☁️ Cloud Storage Adapters & Multi-Provider Architecture"}</span>
                </div>
                {openAboutAccordion === "cloud" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openAboutAccordion === "cloud" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <p>
                    {isFa
                      ? "پنل برای برقراری ارتباط با هر ارائه‌دهنده ابری از یک آداپتور اختصاصی استفاده می‌کند:"
                      : "The panel employs modular storage adapters for each cloud provider:"}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className={`p-3 rounded-xl border ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/40 border-slate-800"}`}>
                      <span className="font-bold text-blue-500">✈️ Telegram (Bot & MTProto)</span>
                      <p className="text-[11px] mt-1 opacity-80">
                        {isFa
                          ? "استفاده از سرورهای تلگرام به عنوان استوریج نامحدود. حالت Bot API برای فایل‌های سبک و حالت MTProto با اتصال به سشن تلگرام برای آپلود فایل‌های تا سقف ۲ گیگابایت."
                          : "Unlimited storage utilizing Telegram servers. Dual mode: Bot API for lightweight documents, MTProto for large files up to 2GB."}
                      </p>
                    </div>

                    <div className={`p-3 rounded-xl border ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/40 border-slate-800"}`}>
                      <span className="font-bold text-amber-500">🔺 Google Drive</span>
                      <p className="text-[11px] mt-1 opacity-80">
                        {isFa
                          ? "اتصال استاندارد OAuth 2.0 با Refresh Token و ارسال چانک‌ها از طریق پروتکل Resumable Upload گوگل درایو در پوشه انتخابی."
                          : "Standard OAuth 2.0 with Refresh Token, streaming files directly to custom folders via Google Drive Resumable Upload API."}
                      </p>
                    </div>

                    <div className={`p-3 rounded-xl border ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/40 border-slate-800"}`}>
                      <span className="font-bold text-yellow-500">🤗 Hugging Face Datasets</span>
                      <p className="text-[11px] mt-1 opacity-80">
                        {isFa
                          ? "ذخیره‌سازی فایل‌ها درون مخازن دیتاسِت هاگینگ فیس با دسترسی مستقیم و ترافیک نامحدود با توکن Write."
                          : "File commits directly into Hugging Face Dataset repositories with unlimited bandwidth using Write access tokens."}
                      </p>
                    </div>

                    <div className={`p-3 rounded-xl border ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/40 border-slate-800"}`}>
                      <span className="font-bold text-slate-400">🐙 GitHub Releases</span>
                      <p className="text-[11px] mt-1 opacity-80">
                        {isFa
                          ? "آپلود فایل‌ها در قالب دارایی‌های Release ریپازیتوری‌های گیت‌هاب تا سقف ۲ گیگابایت برای هر فایل با CDN فوق‌العاده سریع مایکروسافت."
                          : "Uploads files as release assets up to 2GB per asset, backed by Microsoft GitHub high-speed CDN."}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 5: Settings & Temporary Folder */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenAboutAccordion(openAboutAccordion === "settings" ? null : "settings")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                    <Settings className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "⚙️ تنظیمات سیستم، متغیرها و دایرکتوری موقت (app_tmp)" : "⚙️ System Configuration, yt-dlp, FFmpeg & Staging Directory"}</span>
                </div>
                {openAboutAccordion === "settings" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openAboutAccordion === "settings" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <p>
                    {isFa
                      ? "در تب تنظیمات (Settings Panel)، پارامترهای زیرساختی کنترل می‌شوند:"
                      : "The Settings Panel configures system paths and runtime properties:"}
                  </p>
                  <ul className="list-disc list-inside space-y-1.5 ps-2">
                    <li>
                      <strong className="text-blue-500">{isFa ? "مسیر باینری yt-dlp:" : "yt-dlp Binary Path:"}</strong>{" "}
                      {isFa
                        ? "مسیر اجرایی برنامه yt-dlp روی سرور (مثلاً `/usr/local/bin/yt-dlp`). پنل وضعیت و نسخه آن را به صورت زنده اعتبارسنجی می‌کند."
                        : "The executable path of yt-dlp on the host. Validated dynamically by the server."}
                    </li>
                    <li>
                      <strong className="text-blue-500">{isFa ? "مسیر FFmpeg:" : "FFmpeg Path:"}</strong>{" "}
                      {isFa
                        ? "برای ادغام ویدیو و صدا و تغییر کانتینر فایل‌ها ضروری است."
                        : "Essential for remuxing video and audio streams seamlessly."}
                    </li>
                    <li>
                      <strong className="text-blue-500">{isFa ? "دایرکتوری موقت (app_tmp):" : "Staging Directory (app_tmp):"}</strong>{" "}
                      {isFa
                        ? "پوشه‌ای که قطعات موقت دانلود، پردازش و ادغام در آن قرار می‌گیرند و بلافاصله پس از اتمام استریم به کلود، پاکسازی می‌شوند تا فضای دیسک هاست پر نشود."
                        : "Temporary directory where files are staged and remuxed before cloud streaming, then automatically purged."}
                    </li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SUB-TAB 2: HOW TO USE & STEP-BY-STEP CREDENTIALS GUIDE   */}
      {/* ======================================================== */}
      {activeSubTab === "howToUse" && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header Banner */}
          <div className={`p-5 sm:p-6 rounded-2xl border ${
            isLight
              ? "bg-blue-50/70 border-blue-200 text-blue-950"
              : "bg-blue-950/30 border-blue-800/60 text-blue-200"
          }`}>
            <div className="flex items-center gap-3 mb-2">
              <BookOpen className="w-5 h-5 text-blue-500" />
              <h2 className="text-base sm:text-lg font-bold">
                {isFa ? "راهنمای جامع راه‌اندازی و دریافت توکن‌ها" : "Step-by-Step Setup & API Credentials Guide"}
              </h2>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed opacity-90">
              {isFa
                ? "برای فعال‌سازی هر سرویس ابری، راهنمای گام‌به‌گام زیر را دنبال کنید تا توکن‌ها و کلیدهای دسترسی (API Keys) را بدون نیاز به دانش برنامه‌نویسی دریافت و در بخش تنظیمات وارد نمایید."
                : "Follow the practical step-by-step instructions below to obtain access keys and tokens for all supported cloud providers and operational downloaders."}
            </p>
          </div>

          <div className="space-y-3.5">
            {/* Guide 1: Telegram */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "telegram" ? null : "telegram")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                    <Send className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "✈️ راهنمای اتصال به تلگرام (Bot و MTProto)" : "✈️ Telegram Setup Guide (Bot & MTProto)"}</span>
                </div>
                {openGuideAccordion === "telegram" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "telegram" && (
                <div className={`p-5 pt-0 border-t space-y-4 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <div>
                    <h3 className="font-bold text-sm text-blue-500 mb-2">
                      {isFa ? "روش اول: ساخت ربات تلگرام (Bot API)" : "Method 1: Telegram Bot API"}
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 ps-1">
                      <li>
                        {isFa ? "در تلگرام وارد ربات رسمی " : "Open official "}
                        <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-blue-500 underline font-bold">@BotFather</a>
                        {isFa ? " شوید و دکمه Start را بزنید." : " on Telegram and tap Start."}
                      </li>
                      <li>
                        {isFa ? "دستور " : "Send command "}
                        <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">/newbot</code>
                        {isFa ? " را ارسال کنید و یک نام و یک نام کاربری (که به bot ختم شود) تعیین کنید." : " and choose a name and username ending in 'bot'."}
                      </li>
                      <li>
                        {isFa ? "رشته‌ای با عنوان HTTP API Token به شما داده می‌شود (مثلاً " : "Copy the generated HTTP API Token (e.g. "}
                        <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">123456:ABC-DEF...</code>
                        {isFa ? ")؛ آن را کپی کنید." : ")."}
                      </li>
                      <li>
                        {isFa ? "برای دریافت Chat ID، به ربات " : "To get your numeric Chat ID, start "}
                        <a href="https://t.me/userinfobot" target="_blank" rel="noreferrer" className="text-blue-500 underline font-bold">@userinfobot</a>
                        {isFa ? " پیام دهید و عدد شناسه خود را کپی کنید." : " and copy your numeric ID."}
                      </li>
                      <li>
                        {isFa
                          ? "در پنل، به منوی Settings > Cloud Storages > Telegram بروید و Bot Token و Chat ID را وارد کنید."
                          : "Paste both values in Panel > Settings > Cloud Storages > Telegram."}
                      </li>
                    </ol>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-bold text-sm text-blue-500 mb-2">
                      {isFa ? "روش دوم: پروتکل MTProto (آپلود تا سقف ۲ گیگابایت)" : "Method 2: MTProto (Up to 2GB per File)"}
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 ps-1">
                      <li>
                        {isFa ? "در مرورگر به آدرس " : "Visit "}
                        <a href="https://my.telegram.org" target="_blank" rel="noreferrer" className="text-blue-500 underline font-bold">my.telegram.org</a>
                        {isFa ? " بروید و با شماره موبایل تلگرام خود وارد شوید." : " and log in with your phone number."}
                      </li>
                      <li>
                        {isFa ? "روی گزینه " : "Select "}
                        <strong className="text-blue-500">{isFa ? "API development tools" : "API development tools"}</strong>
                        {isFa ? " کلیک کنید." : "."}
                      </li>
                      <li>
                        {isFa ? "دو فیلد App title و Short name را با نام دلخواه پر کنید و تایید نمایید." : "Fill App title and Short name with any custom title."}
                      </li>
                      <li>
                        {isFa ? "دو مقدار " : "Copy "}
                        <strong className="font-mono">api_id</strong>
                        {isFa ? " و " : " and "}
                        <strong className="font-mono">api_hash</strong>
                        {isFa ? " را کپی کرده و در پنل ثبت کنید." : " into the panel settings."}
                      </li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            {/* Guide 2: Google Drive */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "gdrive" ? null : "gdrive")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "🔺 راهنمای گوگل درایو (Google Drive OAuth 2.0)" : "🔺 Google Drive OAuth 2.0 Setup Guide"}</span>
                </div>
                {openGuideAccordion === "gdrive" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "gdrive" && (
                <div className={`p-5 pt-0 border-t space-y-4 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <div>
                    <h3 className="font-bold text-sm text-amber-500 mb-2">
                      {isFa ? "مرحله اول: ساخت پروژه در Google Cloud Console" : "Step 1: Create Project in Google Cloud"}
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 ps-1">
                      <li>
                        {isFa ? "وارد سایت " : "Go to "}
                        <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="text-amber-500 underline font-bold">Google Cloud Console</a>
                        {isFa ? " شوید و یک پروژه جدید (New Project) بسازید." : " and create a New Project."}
                      </li>
                      <li>
                        {isFa ? "از منو به " : "Navigate to "}
                        <strong>APIs & Services &gt; Library</strong>
                        {isFa ? " بروید، عبارت " : ", search for "}
                        <code className="px-1 bg-slate-200 dark:bg-slate-800 font-mono">Google Drive API</code>
                        {isFa ? " را جستجو و Enable کنید." : " and click Enable."}
                      </li>
                      <li>
                        {isFa ? "به بخش " : "Open "}
                        <strong>OAuth consent screen</strong>
                        {isFa ? " رفته، گزینه External را انتخاب کرده و مراحل فرم را ذخیره کنید." : ", select External, and complete the form."}
                      </li>
                      <li>
                        {isFa ? "به بخش Credentials رفته، روی " : "In Credentials, click "}
                        <strong>Create Credentials &gt; OAuth client ID</strong>
                        {isFa ? " بزنید و نوع آن را Web application بگذارید." : " and choose Web application."}
                      </li>
                      <li>
                        {isFa ? "در بخش Authorized redirect URIs این آدرس را اضافه کنید:" : "Add this URL under Authorized redirect URIs:"}
                        <div className="flex items-center gap-2 mt-1 p-2 rounded bg-slate-100 dark:bg-slate-950 font-mono text-xs">
                          <span className="flex-1 truncate">https://developers.google.com/oauthplayground</span>
                          <button
                            onClick={() => handleCopy("https://developers.google.com/oauthplayground", "oauth-uri")}
                            className="p-1 hover:text-blue-500 cursor-pointer"
                          >
                            {copiedKey === "oauth-uri" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </li>
                      <li>
                        {isFa ? "شناسه Client ID و Client Secret را ذخیره کنید." : "Copy your Client ID and Client Secret."}
                      </li>
                    </ol>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-bold text-sm text-amber-500 mb-2">
                      {isFa ? "مرحله دوم: دریافت Refresh Token از OAuth Playground" : "Step 2: Obtain Refresh Token"}
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 ps-1">
                      <li>
                        {isFa ? "وارد " : "Open "}
                        <a href="https://developers.google.com/oauthplayground/" target="_blank" rel="noreferrer" className="text-amber-500 underline font-bold">Google OAuth Playground</a>
                        {isFa ? " شوید." : "."}
                      </li>
                      <li>
                        {isFa ? "روی آیکون چرخ‌دنده (بالا راست) کلیک کنید، تیک Use your own OAuth credentials را بزنید و Client ID و Secret خود را وارد کنید." : "Click gear icon (top right), check 'Use your own OAuth credentials', and enter your Client ID & Secret."}
                      </li>
                      <li>
                        {isFa ? "در ستون چپ، Drive API v3 را باز کرده و تیک دسترسی " : "In Step 1 on the left, check "}
                        <code className="px-1 bg-slate-200 dark:bg-slate-800 font-mono text-[11px]">https://www.googleapis.com/auth/drive</code>
                        {isFa ? " را فعال کنید و روی Authorize APIs بزنید." : " and click Authorize APIs."}
                      </li>
                      <li>
                        {isFa ? "در مرحله ۲، دکمه Exchange authorization code for tokens را بزنید و مقدار " : "In Step 2, click Exchange authorization code for tokens and copy "}
                        <strong className="text-amber-500 font-mono">Refresh token</strong>
                        {isFa ? " را کپی نمایید." : "."}
                      </li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            {/* Guide 3: Hugging Face */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "huggingface" ? null : "huggingface")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-yellow-500/10 text-yellow-500 border border-yellow-500/20">
                    <span className="text-base">🤗</span>
                  </div>
                  <span>{isFa ? "🤗 راهنمای هاگینگ فیس (Hugging Face Datasets)" : "🤗 Hugging Face Datasets Setup Guide"}</span>
                </div>
                {openGuideAccordion === "huggingface" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "huggingface" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <ol className="list-decimal list-inside space-y-1.5 ps-1">
                    <li>
                      {isFa ? "در سایت " : "Create an account on "}
                      <a href="https://huggingface.co/" target="_blank" rel="noreferrer" className="text-yellow-500 underline font-bold">Hugging Face</a>
                      {isFa ? " ثبت‌نام کنید یا وارد اکانت خود شوید." : "."}
                    </li>
                    <li>
                      {isFa ? "روی عکس پروفایل (بالا راست) کلیک کرده و " : "Click profile icon and select "}
                      <strong>New Dataset</strong>
                      {isFa ? " را بزنید." : "."}
                    </li>
                    <li>
                      {isFa ? "یک نام برای دیتاست خود انتخاب کنید (مثلاً " : "Choose a dataset name (e.g. "}
                      <code className="px-1 bg-slate-200 dark:bg-slate-800 font-mono">FM-Storage</code>
                      {isFa ? ") و آن را ایجاد کنید." : ") and create it."}
                    </li>
                    <li>
                      {isFa ? "به منوی " : "Navigate to "}
                      <strong>Settings &gt; Access Tokens</strong>
                      {isFa ? " بروید و روی " : " and click "}
                      <strong>Create new token</strong>
                      {isFa ? " کلیک کنید." : "."}
                    </li>
                    <li>
                      <strong className="text-yellow-600 dark:text-yellow-400">
                        {isFa ? "بسیار مهم: " : "Crucial: "}
                      </strong>
                      {isFa ? "نقش توکن (Token Type) را حتماً روی " : "Set token role to "}
                      <code className="px-1 bg-slate-200 dark:bg-slate-800 font-mono font-bold">Write</code>
                      {isFa ? " تنظیم کنید تا امکان آپلود فایل فراهم باشد." : " to enable write/upload permissions."}
                    </li>
                    <li>
                      {isFa ? "توکن ساخته شده را به همراه نام کاربری و نام دیتاست در تنظیمات پنل وارد نمایید." : "Copy the generated token and fill in your Username, Dataset Name, and Token in the panel."}
                    </li>
                  </ol>
                </div>
              )}
            </div>

            {/* Guide 4: GitHub Releases */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "github" ? null : "github")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-slate-500/10 text-slate-400 border border-slate-500/20">
                    <Github className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "🐙 راهنمای گیت‌هاب ریلیز (GitHub Releases)" : "🐙 GitHub Releases Storage Setup Guide"}</span>
                </div>
                {openGuideAccordion === "github" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "github" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <ol className="list-decimal list-inside space-y-1.5 ps-1">
                    <li>
                      {isFa ? "در سایت " : "Log into "}
                      <a href="https://github.com/" target="_blank" rel="noreferrer" className="text-blue-500 underline font-bold">GitHub</a>
                      {isFa ? " یک ریپازیتوری جدید (Public یا Private) بسازید." : " and create a new Repository (Public or Private)."}
                    </li>
                    <li>
                      {isFa ? "از منوی پروفایل به " : "Go to Profile "}
                      <strong>Settings &gt; Developer settings &gt; Personal access tokens &gt; Tokens (classic)</strong>
                      {isFa ? " بروید." : "."}
                    </li>
                    <li>
                      {isFa ? "روی " : "Click "}
                      <strong>Generate new token (classic)</strong>
                      {isFa ? " بزنید." : "."}
                    </li>
                    <li>
                      {isFa ? "در بخش Scopes، تیک دسترسی کامل " : "Under Scopes, check the "}
                      <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono font-bold text-blue-500">repo</code>
                      {isFa ? " را فعال کنید." : " box (full repository access)."}
                    </li>
                    <li>
                      {isFa ? "توکن تولید شده را کپی کرده و به همراه نام کاربری و نام ریپازیتوری در تنظیمات پنل وارد نمایید." : "Copy the token and save your Username, Repo Name, and Token in the panel."}
                    </li>
                  </ol>
                </div>
              )}
            </div>

            {/* Guide 5: Backblaze B2 */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "backblaze" ? null : "backblaze")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20">
                    <Cloud className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "☁️ راهنمای بک‌بلیز (Backblaze B2 - ۱۰ گیگ رایگان)" : "☁️ Backblaze B2 Setup Guide (10GB Free)"}</span>
                </div>
                {openGuideAccordion === "backblaze" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "backblaze" && (
                <div className={`p-5 pt-0 border-t space-y-3 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <ol className="list-decimal list-inside space-y-1.5 ps-1">
                    <li>
                      {isFa ? "در سایت " : "Sign up at "}
                      <a href="https://www.backblaze.com/b2/cloud-storage.html" target="_blank" rel="noreferrer" className="text-red-500 underline font-bold">Backblaze B2</a>
                      {isFa ? " ثبت‌نام کنید." : "."}
                    </li>
                    <li>
                      {isFa ? "از منوی سمت چپ به " : "From the left menu, select "}
                      <strong>Buckets &gt; Create a Bucket</strong>
                      {isFa ? " بروید و نام باکت و Endpoint آن را یادداشت نمایید." : " and note the Bucket Name & Endpoint."}
                    </li>
                    <li>
                      {isFa ? "به بخش " : "Navigate to "}
                      <strong>Application Keys</strong>
                      {isFa ? " رفته و روی " : " and click "}
                      <strong>Add a New Application Key</strong>
                      {isFa ? " کلیک کنید." : "."}
                    </li>
                    <li>
                      {isFa ? "دو مقدار " : "Immediately copy both "}
                      <strong className="font-mono">keyID</strong>
                      {isFa ? " و " : " and "}
                      <strong className="font-mono">applicationKey</strong>
                      {isFa ? " را یادداشت و در پنل ثبت نمایید (applicationKey فقط یک‌بار نمایش داده می‌شود)." : " into the panel (applicationKey is shown only once)."}
                    </li>
                  </ol>
                </div>
              )}
            </div>

            {/* Guide 6: How to use Downloaders */}
            <div className={`rounded-2xl border transition-all ${
              isLight ? "border-slate-300 bg-white" : "border-slate-800 bg-slate-900/50"
            }`}>
              <button
                onClick={() => setOpenGuideAccordion(openGuideAccordion === "downloaders" ? null : "downloaders")}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-right font-bold text-sm sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <Zap className="w-4 h-4" />
                  </div>
                  <span>{isFa ? "📥 راهنمای استفاده از دانلودرها (یوتیوب، تورنت و ریموت)" : "📥 Using the Downloaders (YouTube, Torrent & Remote)"}</span>
                </div>
                {openGuideAccordion === "downloaders" ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </button>

              {openGuideAccordion === "downloaders" && (
                <div className={`p-5 pt-0 border-t space-y-4 text-xs sm:text-sm leading-relaxed ${
                  isLight ? "border-slate-200 text-slate-700" : "border-slate-800/80 text-slate-300"
                }`}>
                  <div className="space-y-1.5">
                    <strong className="text-red-500 font-bold block">{isFa ? "۱. دانلود از یوتیوب:" : "1. YouTube Downloader:"}</strong>
                    <p className="ps-2">
                      {isFa
                        ? "کافیست وارد تب YouTube شوید، لینک ویدیو را پیست کرده و دکمه دریافت اطلاعات را بزنید. سپس کیفیت ویدیویی یا صوتی را به همراه استوریج مقصد انتخاب کرده و دکمه دانلود را بزنید."
                        : "Open the YouTube tab, paste any video URL, and fetch formats. Pick your desired resolution/audio quality, select destination cloud, and start downloading."}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <strong className="text-purple-500 font-bold block">{isFa ? "۲. دانلود مستقیم از تورنت:" : "2. Torrent Downloader:"}</strong>
                    <p className="ps-2">
                      {isFa
                        ? "لینک مگنت یا فایل .torrent را وارد کرده و دکمه Get Torrent INFO را بزنید. فایل‌های مورد نظر را تیک بزنید، در صورت تمایل گزینه Zip Files Before Upload را فعال کنید، کلود مقصد را مشخص کرده و شروع دانلود را بزنید."
                        : "Paste a Magnet URI or upload a .torrent file, then click Get Torrent INFO. Check/uncheck files, optionally enable Zip Files Before Upload, choose destination cloud, and start downloading."}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <strong className="text-emerald-500 font-bold block">{isFa ? "۳. آپلود از راه دور (Remote Upload):" : "3. Remote Upload:"}</strong>
                    <p className="ps-2">
                      {isFa
                        ? "لینک مستقیم هر فایلی در اینترنت را وارد کنید، در صورت نیاز نام آن را تغییر دهید و با انتخاب کلود مقصد، فایل را با سرعت فوق‌العاده سرور دانلود و ذخیره کنید."
                        : "Paste any direct HTTP/HTTPS file download URL, optionally override the file name, select destination storage, and stream it at maximum server speed."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeSubTab === "logs" && (
        <div className="space-y-5 animate-fadeIn">
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 rounded-2xl border ${
            isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/60 border-slate-800"
          }`}>
            <div>
              <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-500" />
                {isFa ? "گزارش انتقال فایل‌ها" : "Transfer Logs"}
              </h2>
              <p className={`text-xs mt-1 ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                {isFa ? "گزارش مراحل دانلود از مبدأ، پاسخ HTTP، آپلود مقصد و خطاها." : "Source downloads, HTTP responses, destination uploads, durations, and errors."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={loadTransferLogs} disabled={logsLoading} className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all duration-150 active:scale-95 disabled:opacity-40 ${isLight ? "border-slate-300 bg-white hover:bg-slate-100" : "border-slate-700 bg-slate-800 hover:bg-slate-700"}`}>
                <RefreshCw className={`w-4 h-4 ${logsLoading ? "animate-spin" : ""}`} />
                {isFa ? "بروزرسانی" : "Refresh"}
              </button>
              <button onClick={copyAllTransferLogs} disabled={!transferLogs.length} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all duration-150 cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed">
                {copiedKey === "all-transfer-logs" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedKey === "all-transfer-logs" ? (isFa ? "کپی شد" : "Copied") : (isFa ? "کپی همه" : "Copy all")}
              </button>
              <button onClick={() => setShowDeleteLogsConfirm(true)} disabled={!transferLogs.length} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-bold transition-all duration-150 cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed">
                <Trash2 className="w-4 h-4" /> {isFa ? "حذف همه" : "Delete all"}
              </button>
            </div>
          </div>
          {logsError && <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs">{logsError}</div>}
          {logsLoading && !transferLogs.length && <div className="text-center py-10 text-sm text-slate-500">{isFa ? "در حال دریافت گزارش‌ها..." : "Loading logs..."}</div>}
          {!logsLoading && !transferLogs.length && !logsError && (
            <div className={`text-center py-14 rounded-2xl border border-dashed ${isLight ? "border-slate-300 text-slate-500" : "border-slate-700 text-slate-500"}`}>
              <FileText className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-semibold">{isFa ? "هنوز گزارشی ثبت نشده است." : "No transfer logs yet."}</p>
              <p className="text-xs mt-1">{isFa ? "پس از اجرای انتقال، گزارش مراحل در اینجا نمایش داده می‌شود." : "Run a transfer to see its diagnostic events here."}</p>
            </div>
          )}
          <div className="space-y-2">
            {transferLogs.map((entry) => (
              <details key={entry.id} className={`group rounded-xl border overflow-hidden ${isLight ? "bg-white border-slate-200" : "bg-slate-950/60 border-slate-800"}`}>
                <summary className="flex items-center gap-3 p-3 sm:p-4 cursor-pointer list-none select-none hover:bg-slate-500/5">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${entry.level === "error" ? "bg-red-500" : entry.level === "success" ? "bg-emerald-500" : "bg-blue-500"}`} />
                  <span className="text-xs font-bold break-all flex-1">{entry.event}</span>
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">{new Date(entry.timestamp).toLocaleString(isFa ? "fa-IR" : "en-US")}</span>
                  <ChevronDown className="w-4 h-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                </summary>
                <div className={`border-t p-3 sm:p-4 ${isLight ? "border-slate-200" : "border-slate-800"}`}>
                  <div className="flex items-start gap-3">
                    <pre className={`min-w-0 flex-1 text-[11px] leading-relaxed whitespace-pre-wrap break-words overflow-x-auto ${isLight ? "text-slate-600" : "text-slate-400"}`}>{JSON.stringify(entry, null, 2)}</pre>
                    <div className="flex gap-1 shrink-0">
                      <button title={isFa ? "کپی عنوان و گزارش" : "Copy title and log"} onClick={() => copyOneTransferLog(entry)} className={`p-2 rounded-lg transition-all duration-150 cursor-pointer active:scale-90 ${copiedKey === entry.id ? "text-emerald-500 bg-emerald-500/10" : "text-slate-500 hover:text-blue-500 hover:bg-blue-500/10"}`}>
                        {copiedKey === entry.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                      <button title={isFa ? "حذف گزارش" : "Delete log"} onClick={() => deleteOneTransferLog(entry.id)} className="p-2 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10 transition-all duration-150 cursor-pointer active:scale-90"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                </div>
              </details>
            ))}
          </div>
          {showDeleteLogsConfirm && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDeleteLogsConfirm(false); }}>
              <div role="dialog" aria-modal="true" aria-labelledby="delete-logs-title" className={`w-full max-w-md rounded-2xl border shadow-2xl p-5 sm:p-6 ${isLight ? "bg-white border-slate-200" : "bg-slate-900 border-slate-700"}`}>
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 id="delete-logs-title" className="text-base font-bold">{isFa ? "حذف همه گزارش‌های انتقال؟" : "Delete all transfer logs?"}</h3>
                    <p className={`mt-2 text-sm leading-6 ${isLight ? "text-slate-600" : "text-slate-400"}`}>{isFa ? "تمام گزارش‌های ثبت‌شده برای انتقال فایل‌ها به‌طور دائمی حذف خواهند شد. این کار قابل بازگشت نیست." : "All saved file-transfer logs will be permanently deleted. This action cannot be undone."}</p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-6">
                  <button type="button" onClick={() => setShowDeleteLogsConfirm(false)} className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${isLight ? "bg-slate-100 hover:bg-slate-200 text-slate-700" : "bg-slate-800 hover:bg-slate-700 text-slate-200"}`}>{isFa ? "انصراف" : "Cancel"}</button>
                  <button type="button" onClick={clearTransferLogs} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-all active:scale-95 cursor-pointer"><Trash2 className="w-4 h-4" />{isFa ? "حذف همه" : "Delete all"}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
