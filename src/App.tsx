import React, { useState, useEffect, useCallback } from "react";
import Sidebar from "./components/Sidebar";
import FileManager from "./components/FileManager";
import StorageStats from "./components/StorageStats";
import RemoteUploader from "./components/RemoteUploader";
import YoutubeDownloader from "./components/YoutubeDownloader";
import TorrentDownloader from "./components/TorrentDownloader";
import SettingsPanel from "./components/SettingsPanel";
import AboutPanel from "./components/AboutPanel";
import MoveModal from "./components/MoveModal";
import Login from "./components/Login";
import MobileDrawer from "./components/MobileDrawer";
import MobileBottomNav from "./components/MobileBottomNav";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FolderItem, FileItem, StorageStats as IStorageStats, ViewTab } from "./types";
import { Folder, Link, Youtube, Settings, Star, BarChart3, Menu, Globe, Moon, Sun, LogOut, Magnet, Info } from "lucide-react";
import { translations } from "./translations";
import { clearSessionToken, apiFetch } from "./utils/authSession";

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState<ViewTab>("files");
  const [folders, setFolders] = useState<FolderItem[]>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_folders");
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return [];
  });
  const [files, setFiles] = useState<FileItem[]>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_files");
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return [];
  });
  const [stats, setStats] = useState<IStorageStats>({ totalUploadedBytes: 0, totalDownloadedBytes: 0 });
  const [diskSpace, setDiskSpace] = useState<{ total: number, free: number }>({ total: 2 * 1024 * 1024 * 1024, free: 2 * 1024 * 1024 * 1024 });
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  
  // Mobile Sidebar Toggle
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // System Settings States
  const [lang, setLang] = useState<"fa" | "en">("en");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [cloudSettings, setCloudSettings] = useState<any>(null);

  // Move Modal State
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [itemsToMove, setItemsToMove] = useState<string[]>([]);
  const [moveItemType, setMoveItemType] = useState<"file" | "folder">("file");

  // Fetch all file manager items and settings with graceful retry
  const fetchItems = useCallback(async (retries = 2) => {
    try {
      const response = await apiFetch(`/api/files?t=${Date.now()}`);
      if (!response.ok) return;
      const data = await response.json();
      if (data.success) {
        // Only update state if data is present to prevent sudden disappearing
        if (Array.isArray(data.folders)) {
          setFolders(data.folders);
          localStorage.setItem("fm_cached_folders", JSON.stringify(data.folders));
          setCurrentFolderId(prevId => {
            if (prevId && !data.folders.some((f: any) => f.id === prevId)) {
              return null;
            }
            return prevId;
          });
        }
        if (Array.isArray(data.files)) {
          setFiles(data.files);
          localStorage.setItem("fm_cached_files", JSON.stringify(data.files));
        }
        localStorage.setItem("fm_cached_folders", JSON.stringify(data.folders || []));
        localStorage.setItem("fm_cached_files", JSON.stringify(data.files || []));
        setStats(data.stats || { totalUploadedBytes: 0, totalDownloadedBytes: 0 });
        if (data.diskSpace) setDiskSpace(data.diskSpace);
      }
    } catch (e) {
      if (retries > 0) {
        setTimeout(() => fetchItems(retries - 1), 1000);
      } else {
        console.warn("Retrying items fetch in background...");
      }
    }
  }, []);

  const fetchGlobalStoragesAndProviders = async (retries = 2, emitEvent = true) => {
    try {
      const [pRes, sRes] = await Promise.all([
        apiFetch("/api/system/enabled-providers"),
        apiFetch("/api/storages")
      ]);
      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData.success && Array.isArray(pData.enabledProviders)) {
          localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(pData.enabledProviders));
          (window as any).appConfig = { ...(window as any).appConfig, enabledProviders: pData.enabledProviders };
          if (emitEvent) {
            window.dispatchEvent(new CustomEvent("providers-updated", { detail: { enabledProviders: pData.enabledProviders } }));
          }
        }
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.success && Array.isArray(sData.storages)) {
          localStorage.setItem("fm_cached_storages", JSON.stringify(sData.storages));
          (window as any).appConfig = { ...(window as any).appConfig, activeStorages: sData.storages };
          if (emitEvent) {
            window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: sData.storages, internalSync: true } }));
          }
        }
      }
    } catch (e) {
      if (retries > 0) {
        setTimeout(() => fetchGlobalStoragesAndProviders(retries - 1), 1200);
      } else {
        console.warn("Retrying storages preload...");
      }
    }
  };

  const fetchSettings = async (retries = 2) => {
    try {
      const response = await apiFetch("/api/settings");
      if (!response.ok) return;
      const data = await response.json();
      if (data.success && data.settings) {
        setLang(data.settings.language || "en");
        setTheme(data.settings.theme || "dark");
        if (data.settings.cloud) {
          setCloudSettings(data.settings.cloud);
        }
      }
    } catch (e) {
      if (retries > 0) {
        setTimeout(() => fetchSettings(retries - 1), 1000);
      } else {
        console.warn("Retrying settings fetch in background...");
      }
    }
  };

  useEffect(() => {
    // Authentication is verified by the server-side HttpOnly session cookie.
    // Never trust a client-side localStorage flag for access control.
    apiFetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
      .then((res) => res.ok ? res.json() : Promise.reject(new Error("Session check failed")))
      .then((data) => {
        if (data.authenticated) {
          setIsAuthenticated(true);
          fetchItems();
          fetchSettings();
          fetchGlobalStoragesAndProviders();
        }
      })
      .catch(() => {
        // Fail closed: an unavailable auth endpoint must never grant access.
        setIsAuthenticated(false);
      });

    // Global listeners so editing or saving storage accounts instantly updates file & folder lists
    const handleGlobalRefresh = (e?: Event) => {
      const detail = (e as CustomEvent | undefined)?.detail;
      if (detail?.internalSync) return;
      fetchItems();
      fetchGlobalStoragesAndProviders(2, false);
    };
    window.addEventListener("refresh-folders", handleGlobalRefresh);
    window.addEventListener("storages-updated", handleGlobalRefresh);

    const handleAuthExpired = () => {
      setIsAuthenticated(false);
    };
    window.addEventListener("auth-expired", handleAuthExpired);

    return () => {
      window.removeEventListener("refresh-folders", handleGlobalRefresh);
      window.removeEventListener("storages-updated", handleGlobalRefresh);
      window.removeEventListener("auth-expired", handleAuthExpired);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      clearSessionToken();
      setIsAuthenticated(false);
      setFiles([]);
      setFolders([]);
      setCloudSettings(null);
      localStorage.removeItem("fm_cached_files");
      localStorage.removeItem("fm_cached_folders");
      localStorage.removeItem("fm_cached_storages");
      localStorage.removeItem("fm_cached_enabled_providers");
    }
  };

  // Update backend settings when changed locally
  const handleSetLang = async (newLang: "fa" | "en") => {
    setLang(newLang);
    try {
      await apiFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: newLang }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleSetTheme = async (newTheme: "dark" | "light") => {
    setTheme(newTheme);
    try {
      await apiFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: newTheme }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  // Format bytes helper for sidebar (ONLY local files calculate towards local used storage!)
  const localFiles = files.filter(f => !f.storageTarget || f.storageTarget === "local");
  const localTotalBytes = localFiles.reduce((acc, curr) => acc + curr.size, 0);

  const getUsedStorageText = () => {
    if (localTotalBytes === 0) return "0 MB";
    if (localTotalBytes < 1024 * 1024) {
      return (localTotalBytes / 1024).toFixed(1) + " KB";
    }
    return (localTotalBytes / (1024 * 1024)).toFixed(1) + " MB";
  };
  
  const totalDiskCapacity = diskSpace?.total || (2 * 1024 * 1024 * 1024);
  const storagePct = Math.min(100, (localTotalBytes / totalDiskCapacity) * 100);

  const handleOpenMoveModal = (ids: string[], type: "file" | "folder") => {
    setItemsToMove(ids);
    setMoveItemType(type);
    setMoveModalOpen(true);
  };

  const handleMoveSuccess = () => {
    fetchItems();
  };

  const isFa = lang === "fa";
  const t = translations[lang];
  const isLight = theme === "light";

  return (
    <div 
      className={`min-h-screen flex flex-col md:flex-row relative isolate overflow-hidden transition-colors duration-300 ${
        isLight ? "bg-slate-50 text-black" : "bg-[#0b0f19] text-slate-100"
      }`}
      style={{ direction: isFa ? "rtl" : "ltr" }}
    >
      {/* Blurred custom background image: place bg.jpg in the project public root. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[-1] pointer-events-none bg-center bg-cover bg-no-repeat opacity-20 blur-[12px] scale-105"
        style={{ backgroundImage: "url('/bg.jpg')" }}
      />
      {/* Background Decorative Glow Circles (Hidden or softer in light theme) */}
      {!isLight && (
        <>
          <div className="absolute top-[-10%] left-[-10%] w-[40vw] h-[40vw] rounded-full bg-blue-600/5 blur-[120px] pointer-events-none"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[35vw] h-[35vw] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none"></div>
          <div className="absolute top-[40%] right-[15%] w-[30vw] h-[30vw] rounded-full bg-purple-600/5 blur-[120px] pointer-events-none"></div>
        </>
      )}

      {!isAuthenticated ? (
        <>
          <div className={`absolute top-4 ${isFa ? "left-4" : "right-4"} flex items-center gap-2 z-50`}>
            <button
              onClick={() => handleSetLang(isFa ? "en" : "fa")}
              className={`flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                isLight 
                  ? "bg-white border-slate-400 hover:bg-slate-50 shadow-sm" 
                  : "bg-slate-900/60 border-slate-800 hover:bg-slate-800"
              }`}
              title={isFa ? "Change Language" : "تغییر زبان"}
            >
              <Globe className="w-4 h-4 text-blue-500" />
            </button>
            <button
              onClick={() => handleSetTheme(isLight ? "dark" : "light")}
              className={`flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                isLight 
                  ? "bg-white border-slate-400 hover:bg-slate-50 shadow-sm" 
                  : "bg-slate-900/60 border-slate-800 hover:bg-slate-800"
              }`}
              title={isFa ? "Dark Theme" : "Light Theme"}
            >
              {isLight ? <Moon className="w-4 h-4 text-yellow-500 fill-yellow-500/20" /> : <Sun className="w-4 h-4 text-yellow-500 fill-yellow-500/20" />}
            </button>
          </div>
          <Login onLogin={() => {
            setIsAuthenticated(true);
            fetchItems();
            fetchSettings();
            fetchGlobalStoragesAndProviders();
          }} currentLang={lang} currentTheme={theme} />
        </>
      ) : (
        <>
          {/* Mobile Top Header Banner */}
          <header className={`md:hidden px-3.5 py-2.5 flex items-center justify-between z-30 sticky top-0 border-b transition-colors duration-300 ${
            isLight ? "bg-white/95 backdrop-blur-md border-slate-400 shadow-xs text-black" : "bg-slate-950/95 backdrop-blur-md border-slate-800 text-slate-100"
          }`}>
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setIsMobileMenuOpen(true)}
                className="p-1 rounded-lg hover:bg-slate-500/10 cursor-pointer"
                title={isFa ? "منو" : "Menu"}
              >
                <Menu className="w-5 h-5 text-current" />
              </button>
              <img src="/favicon.svg" alt="App Logo" className="w-5 h-5 object-contain" />
              <span className="font-bold text-sm tracking-tight">{t.title}</span>
            </div>

            {/* Mobile Header Action Buttons (Language, Theme, Logout) */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleSetLang(isFa ? "en" : "fa")}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 transition cursor-pointer"
                title={isFa ? "تغییر زبان" : "Change Language"}
              >
                <Globe className="w-4 h-4 text-blue-500" />
              </button>
              <button
                onClick={() => handleSetTheme(isLight ? "dark" : "light")}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 transition cursor-pointer"
                title={isFa ? "تغییر تم" : "Toggle Theme"}
              >
                {isLight ? <Moon className="w-4 h-4 text-yellow-500" /> : <Sun className="w-4 h-4 text-yellow-500" />}
              </button>
              <div className={`w-px h-4 mx-0.5 ${isLight ? "bg-slate-200" : "bg-slate-800"}`}></div>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                title={isFa ? "خروج" : "Logout"}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Mobile Drawer */}
          <MobileDrawer
            isOpen={isMobileMenuOpen}
            onClose={() => setIsMobileMenuOpen(false)}
            activeTab={activeTab}
            setActiveTab={(tab) => {
              setActiveTab(tab);
              setIsMobileMenuOpen(false);
              if (tab === "files") {
                fetchItems();
                fetchGlobalStoragesAndProviders();
              }
            }}
            currentLang={lang}
            currentTheme={theme}
          />

          {/* Desktop Sidebar */}
          <div className="hidden md:block shrink-0">
            <Sidebar
              activeTab={activeTab}
              setActiveTab={(tab) => {
                setActiveTab(tab);
                if (tab === "files") {
                  fetchItems();
                  fetchGlobalStoragesAndProviders();
                }
              }}
              storageUsedText={getUsedStorageText()}
              storagePct={storagePct}
              diskSpace={diskSpace}
              currentLang={lang}
              currentTheme={theme}
            />
          </div>

          {/* Main Responsive Area */}
          <main className="flex-1 p-3 md:p-6 lg:p-8 overflow-y-auto z-10 space-y-4 pb-24 md:pb-8">
            
            {/* Top Bar: Tab Title Banner & Desktop Action Buttons */}
            <div className="flex items-center gap-4 justify-between">
              {/* Top Banner */}
              {(() => {
                const getTabInfo = () => {
                  switch (activeTab) {
                    case "files":
                      return { isFavicon: true, icon: Folder, color: "text-blue-500", bgLight: "bg-blue-50 border-blue-200", bgDark: "bg-blue-500/20 border-blue-500/30", title: t.myFiles };
                    case "remote":
                      return { icon: Link, color: "text-emerald-500", bgLight: "bg-emerald-50 border-emerald-200", bgDark: "bg-emerald-500/20 border-emerald-500/30", title: t.remoteUploadTitle };
                    case "youtube":
                      return { icon: Youtube, color: "text-red-500", bgLight: "bg-red-50 border-red-200", bgDark: "bg-red-500/20 border-red-500/30", title: t.youtubeDownloaderTitle };
                    case "settings":
                      return { icon: Settings, color: "text-blue-400", bgLight: "bg-blue-50 border-blue-200", bgDark: "bg-blue-500/20 border-blue-500/30", title: t.settings };
                    case "favorites":
                      return { icon: Star, color: "text-amber-500", bgLight: "bg-amber-50 border-amber-200", bgDark: "bg-amber-500/20 border-amber-500/30", title: isFa ? "علاقه‌مندی‌ها" : "Favorites" };
                    case "stats":
                      return { icon: BarChart3, color: "text-violet-500", bgLight: "bg-violet-50 border-violet-200", bgDark: "bg-violet-500/20 border-violet-500/30", title: t.statsTitle };
                    case "torrent":
                      return { icon: Magnet, color: "text-purple-500", bgLight: "bg-purple-50 border-purple-200", bgDark: "bg-purple-500/20 border-purple-500/30", title: t.torrentDownloaderTitle || (isFa ? "دانلود از تورنت" : "Torrent Downloader") };
                    case "about":
                      return { icon: Info, color: "text-sky-500", bgLight: "bg-sky-50 border-sky-200", bgDark: "bg-sky-500/20 border-sky-500/30", title: isFa ? "درباره پنل و راهنمای جامع" : "About Panel & Guide" };
                    default:
                      return { isFavicon: true, icon: Folder, color: "text-blue-500", bgLight: "bg-blue-50 border-blue-200", bgDark: "bg-blue-500/20 border-blue-500/30", title: t.myFiles };
                  }
                };
                const tabInfo = getTabInfo();
                const TabIcon = tabInfo.icon;

                const isMobileSpecialTab = activeTab === "files" || activeTab === "favorites";

                return (
                  <div className={`${isMobileSpecialTab ? "hidden md:flex" : "flex"} flex-1 border px-4 h-[52px] rounded-xl items-center gap-3 shadow-xs transition-all ${
                    isLight 
                      ? "bg-white border-slate-400 shadow-slate-200/40" 
                      : "bg-gradient-to-r from-blue-600/10 to-emerald-500/5 border-slate-800/80"
                  }`}>
                    <div className={`flex items-center justify-center p-1.5 rounded-lg shrink-0 border transition-all ${isLight ? tabInfo.bgLight : tabInfo.bgDark}`}>
                      {tabInfo.isFavicon ? (
                        <img src="/favicon.svg" alt="App Icon" className="w-4 h-4 object-contain" />
                      ) : (
                        <TabIcon className={`w-4 h-4 ${tabInfo.color}`} />
                      )}
                    </div>
                    <div className={`flex-1 ${isFa ? "text-right" : "text-left"}`}>
                      <h3 className="text-sm font-bold text-current">
                        {tabInfo.title}
                      </h3>
                    </div>
                  </div>
                );
              })()}
              
              {/* Desktop-Only Action Buttons Box */}
              <div className={`hidden md:flex items-center gap-1.5 px-2 h-[52px] rounded-xl border shadow-xs transition-all shrink-0 ${
                isLight ? "bg-white border-slate-400" : "bg-slate-900/60 border-slate-800/80"
              }`}>
                <button
                  onClick={() => handleSetLang(isFa ? "en" : "fa")}
                  className={`flex items-center justify-center p-2 rounded-lg transition cursor-pointer ${
                    isLight 
                      ? "hover:bg-slate-100" 
                      : "hover:bg-slate-800"
                  }`}
                  title={isFa ? "تغییر زبان" : "Change Language"}
                >
                  <Globe className="w-4 h-4 text-blue-500" />
                </button>
                <button
                  onClick={() => handleSetTheme(isLight ? "dark" : "light")}
                  className={`flex items-center justify-center p-2 rounded-lg transition cursor-pointer ${
                    isLight 
                      ? "hover:bg-slate-100" 
                      : "hover:bg-slate-800"
                  }`}
                  title={isFa ? "تغییر تم" : "Toggle Theme"}
                >
                  {isLight ? <Moon className="w-4 h-4 text-yellow-500 fill-yellow-500/20" /> : <Sun className="w-4 h-4 text-yellow-500 fill-yellow-500/20" />}
                </button>
                <div className={`w-px h-6 mx-1 ${isLight ? "bg-slate-200" : "bg-slate-700"}`}></div>
                <button
                  onClick={handleLogout}
                  className={`flex items-center justify-center p-2 rounded-lg transition cursor-pointer ${
                    isLight 
                      ? "text-red-600 hover:bg-red-50" 
                      : "text-red-400 hover:bg-red-500/10"
                  }`}
                  title={isFa ? "خروج" : "Logout"}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>

        {/* Dynamic Panel Renderer */}
        <div className="transition-all duration-300">
          {activeTab === "files" && (
            <ErrorBoundary name="FileManager (Files)">
              <FileManager
                files={files}
                folders={folders}
                currentFolderId={currentFolderId}
                setCurrentFolderId={setCurrentFolderId}
                onRefresh={fetchItems}
                onOpenMoveModal={handleOpenMoveModal}
                currentLang={lang}
                currentTheme={theme}
              />
            </ErrorBoundary>
          )}

          {activeTab === "favorites" && (
            <ErrorBoundary name="FileManager (Favorites)">
              <FileManager
                files={files}
                folders={folders}
                currentFolderId={currentFolderId}
                setCurrentFolderId={setCurrentFolderId}
                onRefresh={fetchItems}
                onOpenMoveModal={handleOpenMoveModal}
                favoritesOnly={true}
                currentLang={lang}
                currentTheme={theme}
              />
            </ErrorBoundary>
          )}

          <div className="block">
            <RemoteUploader
              currentFolderId={currentFolderId}
              folders={folders}
              onUploadSuccess={fetchItems}
              currentLang={lang}
              currentTheme={theme}
              cloudSettings={cloudSettings}
              showForm={activeTab === "remote"}
            />
          </div>

          <div className={activeTab === "youtube" ? "block" : "hidden"}>
            <YoutubeDownloader
              currentFolderId={currentFolderId}
              folders={folders}
              onDownloadSuccess={fetchItems}
              currentLang={lang}
              currentTheme={theme}
              cloudSettings={cloudSettings}
            />
          </div>

          <div className={activeTab === "torrent" ? "block" : "hidden"}>
            <ErrorBoundary
              name="TorrentDownloader"
              fallback={
                <div className={`p-8 rounded-2xl border text-center max-w-xl mx-auto my-12 shadow-sm ${
                  theme === "light" ? "bg-white border-red-200 text-slate-800" : "bg-slate-900 border-red-500/30 text-slate-200"
                }`}>
                  <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mx-auto mb-4 border border-red-500/20">
                    <Magnet className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold mb-2 text-red-500">
                    {lang === "fa" ? "خطا در بارگذاری تب تورنت" : "Failed to load Torrent tab"}
                  </h3>
                  <p className="text-xs mb-6 opacity-80">
                    {lang === "fa"
                      ? "در اجرای کامپوننت تورنت خطایی رخ داده است. لطفاً دکمه تلاش مجدد را بزنید."
                      : "An error occurred while loading the Torrent component. Please try reloading."}
                  </p>
                  <button
                    onClick={() => window.location.reload()}
                    className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-xl transition cursor-pointer shadow-sm"
                  >
                    {lang === "fa" ? "تلاش مجدد (بارگذاری مجدد)" : "Retry (Reload Page)"}
                  </button>
                </div>
              }
            >
              <TorrentDownloader
                currentFolderId={currentFolderId}
                folders={folders}
                onDownloadSuccess={fetchItems}
                currentLang={lang}
                currentTheme={theme}
                cloudSettings={cloudSettings}
              />
            </ErrorBoundary>
          </div>

          <div className={activeTab === "settings" ? "block" : "hidden"}>
            <SettingsPanel
              currentLang={lang}
              setLang={handleSetLang}
              currentTheme={theme}
              setTheme={handleSetTheme}
              onRefresh={fetchItems}
              cloudSettings={cloudSettings}
              onCloudSettingsChange={(newCloud) => setCloudSettings(newCloud)}
            />
          </div>

          {activeTab === "stats" && (
            <StorageStats
              files={files}
              folders={folders}
              stats={stats}
              diskSpace={diskSpace}
              currentLang={lang}
              currentTheme={theme}
            />
          )}

          {activeTab === "about" && (
            <ErrorBoundary name="AboutPanel">
              <AboutPanel
                currentLang={lang}
                currentTheme={theme}
                setActiveTab={setActiveTab}
              />
            </ErrorBoundary>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentLang={lang}
        currentTheme={theme}
      />
      </>
      )}

      {/* Persistent Move Dialog */}
      <ErrorBoundary name="MoveModal">
        <MoveModal
          isOpen={moveModalOpen}
          onClose={() => setMoveModalOpen(false)}
          folders={folders}
          itemIdsToMove={itemsToMove}
          itemType={moveItemType}
          onMoveSuccess={handleMoveSuccess}
          currentLang={lang}
          currentTheme={theme}
        />
      </ErrorBoundary>
    </div>
  );
}
