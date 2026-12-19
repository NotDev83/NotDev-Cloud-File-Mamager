import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Settings,
  Globe,
  Sun,
  Moon,
  Key,
  Cookie,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  Sparkles,
  Server,
  Cloud,
  Layers,
  ShieldCheck,
  Trash2
} from "lucide-react";
import CloudStorageSettings from "./CloudStorageSettings";
import ApiTokenCard from "./ApiTokenCard";
import { FolderItem } from "../types";
import { useStorage } from "../context/StorageContext";
import { ToastContainer, ToastMessage } from "./ToastNotification";
import { setSessionToken, apiFetch } from "../utils/authSession";

interface SettingsPanelProps {
  currentLang: "fa" | "en";
  setLang: (lang: "fa" | "en") => void;
  currentTheme: "dark" | "light";
  setTheme: (theme: "dark" | "light") => void;
  onRefresh: () => void;
  cloudSettings?: any;
  onCloudSettingsChange?: (newSettings: any) => void;
}

export default function SettingsPanel({
  currentLang,
  setLang,
  currentTheme,
  setTheme,
  onRefresh,
  cloudSettings,
  onCloudSettingsChange
}: SettingsPanelProps) {
  const { settingsActiveTab: activeTab, setSettingsActiveTab: setActiveTab } = useStorage();

  // Password form states
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [passLoading, setPassLoading] = useState(false);

  // YouTube Cookie states
  const [youtubeCookies, setYoutubeCookies] = useState("");
  const [cookieStatus, setCookieStatus] = useState<"empty" | "active" | "expired">("empty");
  const [cookieLoading, setCookieLoading] = useState(false);

  // Host Path Settings (serv00 support)
  const [ytdlpPath, setYtdlpPath] = useState("");
  const [ffmpegPath, setFfmpegPath] = useState("/usr/local/bin/ffmpeg");
  const [cookiesPath, setCookiesPath] = useState("../private/youtube-cookies.txt");
  const [tempDirPath, setTempDirPath] = useState("");
  const [torrentTcpPort, setTorrentTcpPort] = useState<number>(6950);
  const [torrentUdpPort, setTorrentUdpPort] = useState<number>(6955);
  const [pathsLoading, setPathsLoading] = useState(false);

  // Bottom-right Toast Notifications State (5-second auto-hide)
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timeoutsRef = useRef<Record<string, NodeJS.Timeout>>({});

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "success", title?: string) => {
    const id = "toast-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7);
    const newToast: ToastMessage = { id, type, title, message };
    setToasts((prev) => [...prev, newToast]);

    const timeout = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      delete timeoutsRef.current[id];
    }, 5000);

    timeoutsRef.current[id] = timeout;
  }, []);

  const dismissToast = useCallback((id: string) => {
    if (timeoutsRef.current[id]) {
      clearTimeout(timeoutsRef.current[id]);
      delete timeoutsRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const isFa = currentLang === "fa";

  // Load cookies and theme on mount
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const response = await apiFetch("/api/settings");
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.settings) {
            setYoutubeCookies(data.settings.youtubeCookies || "");
            const loadedYtdlp = data.settings.ytdlpPath;
            setYtdlpPath(!loadedYtdlp || loadedYtdlp === "/tmp/yt-dlp" ? "" : loadedYtdlp);
            setFfmpegPath(data.settings.ffmpegPath || "/usr/local/bin/ffmpeg");
            setCookiesPath(data.settings.cookiesPath || "../private/youtube-cookies.txt");
            setTempDirPath(data.settings.tempDirPath || "");
            setTorrentTcpPort(data.settings.torrentTcpPort !== undefined ? Number(data.settings.torrentTcpPort) : 6950);
            setTorrentUdpPort(data.settings.torrentUdpPort !== undefined ? Number(data.settings.torrentUdpPort) : 6955);
            if (data.settings.youtubeCookies) {
              setCookieStatus("active");
            } else {
              setCookieStatus("empty");
            }
          }
        }
      } catch (e) {
        console.error("Error fetching settings:", e);
      }
    };
    fetchSettings();
  }, [currentLang]);

  // Handle Save Host Paths
  const handleSavePaths = async (e: React.FormEvent) => {
    e.preventDefault();
    setPathsLoading(true);

    try {
      const response = await apiFetch("/api/settings/paths", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ytdlpPath, ffmpegPath, cookiesPath, tempDirPath, torrentTcpPort, torrentUdpPort }),
      });
      const data = await response.json();
      if (data.success) {
        showToast(
          isFa ? "تنظیمات مسیرها و پورت‌های تورنت با موفقیت بروزرسانی شد." : "Host paths and torrent ports successfully updated.",
          "success",
          isFa ? "تنظیمات مسیر و پورت" : "Settings Saved"
        );
      } else {
        showToast(data.message || (isFa ? "خطا در بروزرسانی تنظیمات" : "Error updating settings"), "error");
      }
    } catch (err) {
      showToast(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.", "error");
    } finally {
      setPathsLoading(false);
    }
  };

  // Handle Save Cookies
  const handleSaveCookies = async (e: React.FormEvent) => {
    e.preventDefault();
    setCookieLoading(true);

    try {
      const response = await apiFetch("/api/settings/youtube-cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookies: youtubeCookies }),
      });
      const data = await response.json();
      if (data.success) {
        setCookieStatus(youtubeCookies ? "active" : "empty");
        showToast(
          youtubeCookies
            ? isFa
              ? "کوکی یوتیوب با موفقیت ثبت و ذخیره شد."
              : "YouTube cookies registered and saved successfully."
            : isFa
            ? "کوکی پاکسازی شد."
            : "Cookies cleared.",
          "success",
          isFa ? "کوکی یوتیوب" : "YouTube Cookies"
        );
      } else {
        setCookieStatus("expired");
        showToast(data.message || (isFa ? "خطا در ثبت کوکی" : "Error saving cookies"), "error");
      }
    } catch (err) {
      setCookieStatus("expired");
      showToast(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.", "error");
    } finally {
      setCookieLoading(false);
    }
  };

  const handleClearCookies = async () => {
    setYoutubeCookies("");
    setCookieLoading(true);
    try {
      const response = await apiFetch("/api/settings/youtube-cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookies: "" }),
      });
      const data = await response.json();
      if (data.success) {
        setCookieStatus("empty");
        showToast(
          isFa ? "محتوای کوکی با موفقیت پاکسازی شد." : "Cookie payload cleared successfully.",
          "success",
          isFa ? "کوکی یوتیوب" : "YouTube Cookies"
        );
      } else {
        showToast(isFa ? "خطا در پاکسازی کوکی روی سرور." : "Failed to clear cookies on server.", "error");
      }
    } catch (err) {
      showToast(isFa ? "خطا در پاکسازی کوکی روی سرور." : "Failed to clear cookies on server.", "error");
    } finally {
      setCookieLoading(false);
    }
  };

  // Handle Password Change
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword || !newPassword || !confirmPassword) {
      showToast(isFa ? "لطفا تمامی فیلدها را پر کنید." : "Please fill in all fields.", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showToast(isFa ? "رمز عبور جدید و تکرار آن همخوانی ندارند." : "New password and confirmation do not match.", "error");
      return;
    }

    setPassLoading(true);

    try {
      const response = await apiFetch("/api/settings/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json();
      if (data.success) {
        if (data.token) setSessionToken(data.token);
        showToast(
          isFa ? "رمز عبور شما با موفقیت به روز رسانی شد." : "Password updated successfully.",
          "success",
          isFa ? "تغییر رمز عبور" : "Password Changed"
        );
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        const errorMessage = data.message === "رمز عبور فعلی نادرست است."
          ? (isFa ? "رمز عبور فعلی نادرست است." : "The current password is incorrect.")
          : (data.message || (isFa ? "خطا در تغییر رمز عبور" : "Error changing password"));
        showToast(errorMessage, "error");
      }
    } catch (err) {
      showToast(isFa ? "خطا در اتصال به سرور" : "Server connection error", "error");
    } finally {
      setPassLoading(false);
    }
  };

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      {/* Top Settings Tab Navigation */}
      <div className="w-full">
        {/* Desktop Tab Subtitle (Hidden on mobile) */}
        {/* 3 Tab Navigation Pills - 3 Horizontal Tabs */}
        <div className={`grid grid-cols-3 gap-1.5 sm:gap-2 p-1.5 rounded-2xl border w-full ${
          currentTheme === "light" ? "bg-slate-50 border-slate-400" : "bg-slate-900 border-slate-800"
        }`}>
          <button
            onClick={(e) => { e.preventDefault(); setActiveTab("general"); }}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
              activeTab === "general"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                : currentTheme === "light"
                ? "bg-white border border-slate-400 text-black shadow-xs hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40"
                : "bg-slate-800/90 border border-slate-700/80 text-slate-200 shadow-xs hover:bg-slate-800 hover:text-white hover:border-slate-600"
            }`}
          >
            <Key className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors ${activeTab === "general" ? "text-sky-300" : (currentTheme === "light" ? "text-blue-600" : "text-blue-600")}`} />
            <span className="whitespace-nowrap hidden sm:inline">{isFa ? "عمومی و امنیت" : "General & Security"}</span>
            <span className="whitespace-nowrap sm:hidden">{isFa ? "عمومی" : "General"}</span>
          </button>

          <button
            onClick={(e) => { e.preventDefault(); setActiveTab("host"); }}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
              activeTab === "host"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                : currentTheme === "light"
                ? "bg-white border border-slate-400 text-black shadow-xs hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40"
                : "bg-slate-800/90 border border-slate-700/80 text-slate-200 shadow-xs hover:bg-slate-800 hover:text-white hover:border-slate-600"
            }`}
          >
            <Server className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors ${activeTab === "host" ? "text-emerald-300" : (currentTheme === "light" ? "text-emerald-600" : "text-emerald-600")}`} />
            <span className="whitespace-nowrap hidden sm:inline">{isFa ? "هاست و موتورها" : "Host & Engines"}</span>
            <span className="whitespace-nowrap sm:hidden">{isFa ? "هاست" : "Host"}</span>
          </button>

          <button
            onClick={(e) => { e.preventDefault(); setActiveTab("cloud"); }}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
              activeTab === "cloud"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                : currentTheme === "light"
                ? "bg-white border border-slate-400 text-black shadow-xs hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40"
                : "bg-slate-800/90 border border-slate-700/80 text-slate-200 shadow-xs hover:bg-slate-800 hover:text-white hover:border-slate-600"
            }`}
          >
            <Cloud className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors ${activeTab === "cloud" ? "text-amber-300" : "text-amber-600"}`} />
            <span className="whitespace-nowrap">{isFa ? "فضاهای ابری" : "Cloud Storages"}</span>
            <span className={`hidden md:inline-flex text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase border ${
              activeTab === "cloud"
                ? "bg-emerald-400/20 text-emerald-200 border-emerald-300/40"
                : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
            }`}>
              4 SERVICES
            </span>
          </button>
        </div>
      </div>

      <div className="min-h-[600px] flex flex-col">
      {/* TAB 1: General & Security Settings */}
      {activeTab === "general" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fadeIn">
          {/* Change Password Card */}
          <div className={`md:col-span-2 border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${
            currentTheme === "light" 
              ? "bg-white border-slate-400 text-slate-950" 
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2 mb-2">
              <Key className="w-4 h-4 text-violet-500" />
              <span>{isFa ? "تغییر رمز عبور امن پنل" : "Modify Panel Security Password"}</span>
            </h3>
            <p className={`text-[11px] ${currentTheme === "light" ? "text-black" : "text-slate-400"} mb-5`}>
              {isFa
                ? "برای امنیت بیشتر فایل‌های خود، رمز عبور ورود به پنل خود را مرتباً به‌روزرسانی کنید. رمز عبور باید حداقل ۸ کاراکتر و ترکیبی از حروف کوچک، بزرگ و علامت‌ها باشد."
                : "Update your system panel password regularly to keep your files secure. Password must be at least 8 characters and a combination of uppercase, lowercase letters, and symbols."}
            </p>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">{isFa ? "رمز عبور فعلی" : "Current Password"}</label>
                  <input
                    type={showPass ? "text" : "password"}
                    placeholder="••••••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={`w-full text-xs px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">{isFa ? "رمز عبور جدید" : "New Password"}</label>
                  <input
                    type={showPass ? "text" : "password"}
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={`w-full text-xs px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">{isFa ? "تکرار رمز عبور جدید" : "Confirm Password"}</label>
                  <input
                    type={showPass ? "text" : "password"}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`w-full text-xs px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className={`text-[10px] font-semibold hover:underline flex items-center gap-1.5 ${
                    currentTheme === "light" ? "text-black" : "text-slate-400"
                  }`}
                >
                  {showPass ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{isFa ? "مخفی کردن کاراکترها" : "Hide Characters"}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isFa ? "نمایش کاراکترهای رمز" : "Show Characters"}</span>
                    </>
                  )}
                </button>

                <button
                  type="submit"
                  disabled={passLoading}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-md cursor-pointer"
                >
                  {passLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>{isFa ? "بروزرسانی رمز" : "Save Password"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Theme Configuration */}
          <div className={`space-y-6 border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${
            currentTheme === "light" 
              ? "bg-white border-slate-400 text-slate-950" 
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <div className="space-y-3.5">
              <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-600 animate-spin-slow" />
                <span>{isFa ? "پوسته و رنگ نمایشی (Theme)" : "Visual Theme Selector"}</span>
              </h3>
              <p className={`text-[11px] ${currentTheme === "light" ? "text-black" : "text-slate-400"}`}>
                {isFa ? "تم روشن یا تاریک مورد پسند خود را انتخاب کنید." : "Choose your preferred layout color scheme."}
              </p>
              <div className={`flex items-center gap-2 p-1 border rounded-xl w-fit ${
                currentTheme === "light" ? "bg-slate-100 border-slate-400" : "bg-slate-950/50 border-slate-800"
              }`}>
                <button
                  onClick={() => setTheme("light")}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    currentTheme === "light"
                      ? "bg-white text-blue-600 shadow-md"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/50"
                  }`}
                >
                  <Sun className="w-4 h-4 text-amber-600" />
                  <span>{isFa ? "تم روشن" : "Light Mode"}</span>
                </button>
                <button
                  onClick={() => setTheme("dark")}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    currentTheme === "dark"
                      ? "bg-slate-800/95 text-blue-400 shadow-md"
                      : (currentTheme === "light" ? "text-slate-600 bg-slate-200/50 hover:bg-slate-200 hover:text-slate-900" : "text-slate-500 hover:text-white hover:bg-slate-800/50")
                  }`}
                >
                  <Moon className="w-4 h-4 text-blue-400" />
                  <span>{isFa ? "تم تاریک" : "Dark Mode"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Language Configuration */}
          <div className={`space-y-6 border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${
            currentTheme === "light" 
              ? "bg-white border-slate-400 text-slate-950" 
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <div className="space-y-3.5">
              <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-600" />
                <span>{isFa ? "زبان سیستم (Language)" : "System Language"}</span>
              </h3>
              <p className={`text-[11px] ${currentTheme === "light" ? "text-black" : "text-slate-400"}`}>
                {isFa ? "زبان پیش‌فرض پنل مدیریت را تغییر دهید." : "Toggle default system localization language."}
              </p>
              <div className={`flex items-center gap-2 p-1 border rounded-xl w-fit ${
                currentTheme === "light" ? "bg-slate-100 border-slate-400" : "bg-slate-950/50 border-slate-800"
              }`}>
                <button
                  onClick={() => setLang("fa")}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    currentLang === "fa"
                      ? "bg-blue-600 text-white shadow-md"
                      : currentTheme === "light" ? "bg-slate-200/60 text-slate-700 hover:bg-slate-200 hover:text-black" : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
                  }`}
                >
                  فارسی (Persian)
                </button>
                <button
                  onClick={() => setLang("en")}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    currentLang === "en"
                      ? "bg-blue-600 text-white shadow-md"
                      : currentTheme === "light" ? "bg-slate-200/60 text-slate-700 hover:bg-slate-200 hover:text-black" : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </div>
          <ApiTokenCard currentLang={currentLang} currentTheme={currentTheme} />
        </div>
      )}

      {/* TAB 2: Host & Engines Settings */}
      {activeTab === "host" && (
        <div className="space-y-6 animate-fadeIn">
          {/* Host Paths Settings Card (for Serv00 Shared Hosting) */}
          <div className={`border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${
            currentTheme === "light" 
              ? "bg-white border-slate-400 text-slate-950" 
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 mb-4 border-b ${
              currentTheme === "light" ? "border-slate-400" : "border-slate-800/60"
            }`}>
              <div>
                <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-400" />
                  <span>{isFa ? "تنظیمات اختصاصی هاست اشتراکی (Host Paths)" : "Shared Hosting Path Configuration"}</span>
                </h3>
                <p className={`text-[11px] ${currentTheme === "light" ? "text-black" : "text-slate-400"} mt-1`}>
                  {isFa
                    ? "جهت سازگاری کامل با محدودیت‌های هاست serv00، مسیر فایل‌های اجرایی و فایل‌های امنیتی خارج از ریشه وب را از اینجا تنظیم کنید."
                    : "Configure custom paths for binaries and private folders to comply with serv00 hosting restrictions."}
                </p>
              </div>
            </div>

            <form onSubmit={handleSavePaths} className="space-y-4">
              {/* Row 1: yt-dlp Path and FFmpeg Path */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "مسیر yt-dlp (yt-dlp Path)" : "yt-dlp Path"}
                  </label>
                  <input
                    type="text"
                    placeholder="~/bin/yt-dlp"
                    value={ytdlpPath}
                    onChange={(e) => setYtdlpPath(e.target.value)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "پیش‌فرض: خودکار در پوشه خانه کاربر (~/bin/yt-dlp)"
                      : "Default: Auto-detected in user home (~/bin/yt-dlp)"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "مسیر FFmpeg (FFmpeg Path)" : "FFmpeg Path"}
                  </label>
                  <input
                    type="text"
                    placeholder="/usr/local/bin/ffmpeg"
                    value={ffmpegPath}
                    onChange={(e) => setFfmpegPath(e.target.value)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "پیش‌فرض: /usr/local/bin/ffmpeg"
                      : "Default: /usr/local/bin/ffmpeg"}
                  </p>
                </div>
              </div>

              {/* Row 2: Cookies Path and Temp Directory Path */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "مسیر کوکی‌ها (Cookies Path)" : "Cookies Path"}
                  </label>
                  <input
                    type="text"
                    placeholder="../private/youtube-cookies.txt"
                    value={cookiesPath}
                    onChange={(e) => setCookiesPath(e.target.value)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "جهت حفظ امنیت: ../private/youtube-cookies.txt"
                      : "Recommended for security: ../private/youtube-cookies.txt"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "مسیر پوشه موقت (Temp Directory Path)" : "Temp Directory Path"}
                  </label>
                  <input
                    type="text"
                    placeholder="~/app_tmp"
                    value={tempDirPath}
                    onChange={(e) => setTempDirPath(e.target.value)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "پیش‌فرض: ایجاد خودکار پوشه app_tmp در دایرکتوری خانه (os.homedir)"
                      : "Default: Auto-created app_tmp in home directory (~/app_tmp)"}
                  </p>
                </div>
              </div>

              {/* BitTorrent Network Ports (Serv00 TCP/UDP) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-700/20">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "پورت TCP تورنت (انتقال داده)" : "Torrent TCP Port (Data Transfer)"}
                  </label>
                  <input
                    type="number"
                    name="torrentTcpPort"
                    placeholder="6950"
                    value={torrentTcpPort}
                    onChange={(e) => setTorrentTcpPort(Number(e.target.value) || 0)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "پورت اصلی TCP برای دانلود فایل‌های بیت‌تورنت و تبادل دیتای Peerها (پورت باز TCP در Serv00)."
                      : "Primary TCP port for BitTorrent file downloads and peer data exchange (Open TCP port in Serv00)."}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold opacity-75">
                    {isFa ? "پورت UDP تورنت (DHT و ترکرها)" : "Torrent UDP Port (DHT & Trackers)"}
                  </label>
                  <input
                    type="number"
                    name="torrentUdpPort"
                    placeholder="6955"
                    value={torrentUdpPort}
                    onChange={(e) => setTorrentUdpPort(Number(e.target.value) || 0)}
                    dir="ltr"
                    className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                      currentTheme === "light"
                        ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                        : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">
                    {isFa
                      ? "پورت UDP برای کشف همتایان DHT بیت‌تورنت و اعلان ترکرها (پورت باز UDP در Serv00)."
                      : "UDP port for BitTorrent DHT peer discovery and tracker announcements (Open UDP port in Serv00)."}
                  </p>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={pathsLoading}
                  className="flex items-center justify-center gap-1.5 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-md shadow-blue-600/20 cursor-pointer"
                >
                  {pathsLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>{isFa ? "ذخیره تنظیمات" : "Save Settings"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* YouTube Cookies Card */}
          <div className={`border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${
            currentTheme === "light" 
              ? "bg-white border-slate-400 text-slate-950" 
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}>
            <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 mb-4 border-b ${
              currentTheme === "light" ? "border-slate-400" : "border-slate-800/60"
            }`}>
              <div>
                <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2">
                  <Cookie className="w-4 h-4 text-amber-600" />
                  <span>{isFa ? "پیکربندی کوکی‌های یوتیوب (YouTube Netscape Cookies)" : "YOUTUBE COOKIES CONFIGURATION"}</span>
                </h3>
                <p className={`text-[11px] ${currentTheme === "light" ? "text-black" : "text-slate-400"} mt-1`}>
                  {isFa
                    ? "برای جلوگیری از خطای ۴۰۳ و رفع چالش ورود به حساب یوتیوب، محتوای کوکی Netscape را در کادر زیر قرار دهید."
                    : "Paste your exported Netscape cookies below to bypass 403 Forbidden and bot verification challenges."}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase ${
                  cookieStatus === "active"
                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                    : cookieStatus === "expired"
                    ? "bg-red-500/20 text-red-400 border border-red-500/30"
                    : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                }`}>
                  {cookieStatus === "active"
                    ? isFa ? "کوکی فعال" : "Active"
                    : cookieStatus === "expired"
                    ? isFa ? "منقضی / نامعتبر" : "Expired"
                    : isFa ? "کوکی تنظیم نشده" : "NO COOKIE"}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveCookies} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold opacity-75">
                  {isFa ? "متن کوکی در قالب فرمت Netscape (cookies.txt):" : "Netscape Format Cookie Payload (cookies.txt):"}
                </label>
                <textarea
                  rows={4}
                  placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	1750000000	SID	xxxxxx..."
                  value={youtubeCookies}
                  onChange={(e) => setYoutubeCookies(e.target.value)}
                  dir="ltr"
                  className={`w-full text-xs font-mono px-3.5 py-2.5 rounded-xl border focus:outline-none transition-colors text-left ${
                    currentTheme === "light"
                      ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500/70"
                      : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
                  }`}
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClearCookies}
                  disabled={cookieLoading}
                  className="flex items-center justify-center gap-1.5 px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isFa ? "پاکسازی محتوای کوکی" : "Clear Cookie Payload"}</span>
                </button>

                <button
                  type="submit"
                  disabled={cookieLoading}
                  className="flex items-center justify-center gap-1.5 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-md shadow-blue-600/20 cursor-pointer whitespace-nowrap"
                >
                  {cookieLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>{isFa ? "ذخیره و فعال‌سازی" : "Save & Activate"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Cloud Storage Integrations */}
      {activeTab === "cloud" && (
        <div className="animate-fadeIn">
          <CloudStorageSettings
            currentLang={currentLang}
            currentTheme={currentTheme}
            initialSettings={cloudSettings}
            onSettingsSaved={(saved) => {
              if (onCloudSettingsChange) onCloudSettingsChange(saved);
              onRefresh();
            }}
          />
        </div>
      )}
      </div>

      {/* Floating Bottom-Right Toast Notifications (5s auto-hide) */}
      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        isFa={isFa}
        isLight={currentTheme === "light"}
      />
    </div>
  );
}
