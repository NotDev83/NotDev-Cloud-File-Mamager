import React from "react";
import { Folder, Youtube, Link, BarChart3, Star, Settings, Send, Github, Magnet, Info } from "lucide-react";
import { ViewTab } from "../types";
import { translations } from "../translations";

interface SidebarProps {
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  storageUsedText?: string;
  storagePct?: number;
  diskSpace?: { total: number, free: number };
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
}

export default function Sidebar({
  activeTab,
  setActiveTab,
  currentLang,
  currentTheme
}: SidebarProps) {
  const isFa = currentLang === "fa";
  const t = translations[currentLang];

  const menuItems = [
    { id: "files" as ViewTab, label: t.myFiles, icon: Folder, color: "text-blue-500" },
    { id: "remote" as ViewTab, label: t.remoteUpload, icon: Link, color: "text-emerald-500" },
    { id: "youtube" as ViewTab, label: t.youtubeDownloader, icon: Youtube, color: "text-red-500" },
    { id: "torrent" as ViewTab, label: t.torrentDownloader, icon: Magnet, color: "text-purple-500" },
    { id: "settings" as ViewTab, label: t.settings, icon: Settings, color: "text-blue-400" },
    { id: "favorites" as ViewTab, label: t.favorites, icon: Star, color: "text-amber-500" },
    { id: "stats" as ViewTab, label: t.stats, icon: BarChart3, color: "text-violet-500" },
    { id: "about" as ViewTab, label: t.about || (isFa ? "درباره و راهنما" : "About & Guide"), icon: Info, color: "text-sky-500" },
  ];

  const isLight = currentTheme === "light";

  return (
    <aside className={`w-full md:w-64 border-b md:border-b-0 md:border-r p-6 flex flex-col justify-between h-auto md:h-screen sticky top-0 z-30 transition-all duration-300 ${
      isLight 
        ? "bg-white border-slate-400 shadow-xl shadow-slate-200/50 text-slate-950" 
        : "bg-slate-900/60 backdrop-blur-xl border-slate-800/80 text-white"
    }`}
    style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className="flex flex-col gap-8">
        {/* App Title */}
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl shadow-lg border flex items-center justify-center transition-all ${
            isLight
              ? "bg-blue-50 border-blue-200 shadow-blue-100"
              : "bg-blue-600/20 border-blue-500/40 shadow-blue-500/10"
          }`}>
            <img src="/favicon.svg" alt="App Logo" className="w-6 h-6 object-contain" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">{t.title}</h1>
            <p className={`text-[9px] font-mono ${isLight ? "text-black" : "text-slate-400"}`}>{isFa ? "مدیریت فایل و دانلود ریموت" : "File Manager & Remote"}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-x-visible pb-2 md:pb-0 scrollbar-none">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 shrink-0 text-right w-full font-semibold text-sm group cursor-pointer ${
                  isActive
                    ? isLight
                      ? "bg-blue-100/80 text-blue-900 border-2 border-blue-400 shadow-md shadow-blue-500/10"
                      : "bg-slate-800/80 border border-slate-700/80 text-white shadow-md shadow-black/10"
                    : isLight
                    ? "text-slate-950 hover:text-blue-600 hover:bg-slate-50 border border-transparent"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/30 border border-transparent"
                }`}
              >
                <Icon className={`w-4 h-4 ${isLight ? item.color.replace("500", "600").replace("400", "600") : item.color} group-hover:scale-110 transition-transform duration-300 shrink-0`} />
                <span className={`flex-1 ${isFa ? "text-right" : "text-left"}`}>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-3 hidden md:flex">
        {/* Social / Developer Links */}
        <div className="flex items-center gap-2">
          <a
            id="sidebar-telegram-link"
            href="https://t.me/NottDev"
            target="_blank"
            rel="noopener noreferrer"
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all duration-200 group ${
              isLight
                ? "bg-slate-50 hover:bg-blue-50 border-slate-400 hover:border-blue-300 text-black hover:text-blue-600 shadow-sm"
                : "bg-slate-800/40 hover:bg-blue-600/20 border-slate-800/80 hover:border-blue-500/40 text-slate-300 hover:text-white"
            }`}
            title="Telegram: @NottDev"
          >
            <Send className="w-4 h-4 text-blue-500 group-hover:scale-110 transition-transform" />
            <span className="font-sans text-[11px]">Telegram</span>
          </a>

          <a
            id="sidebar-github-link"
            href="https://github.com/NottDevv/NotDev-Cloud-Manager"
            target="_blank"
            rel="noopener noreferrer"
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all duration-200 group ${
              isLight
                ? "bg-slate-50 hover:bg-slate-100 border-slate-400 hover:border-slate-400 text-black hover:text-black shadow-sm"
                : "bg-slate-800/40 hover:bg-slate-700/50 border-slate-800/80 hover:border-slate-600 text-slate-300 hover:text-white"
            }`}
            title="GitHub: NotDev-Cloud-Manager"
          >
            <Github className="w-4 h-4 text-slate-400 group-hover:text-white group-hover:scale-110 transition-transform" />
            <span className="font-sans text-[11px]">GitHub</span>
          </a>
        </div>
      </div>
    </aside>
  );
}
