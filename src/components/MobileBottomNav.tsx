import React from "react";
import { Folder, Link, Youtube, Magnet } from "lucide-react";
import { ViewTab } from "../types";
import { translations } from "../translations";

interface MobileBottomNavProps {
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
}

export default function MobileBottomNav({
  activeTab,
  setActiveTab,
  currentLang,
  currentTheme
}: MobileBottomNavProps) {
  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";

  const bottomNavItems = [
    {
      id: "files" as ViewTab,
      label: t.myFiles,
      icon: Folder,
      activeColor: "text-blue-500",
      activeBg: isLight ? "bg-blue-100 text-blue-800" : "bg-blue-600/15 text-blue-400",
    },
    {
      id: "remote" as ViewTab,
      label: t.remoteUpload,
      icon: Link,
      activeColor: "text-emerald-500",
      activeBg: isLight ? "bg-emerald-100 text-emerald-800" : "bg-emerald-500/15 text-emerald-400",
    },
    {
      id: "youtube" as ViewTab,
      label: t.youtubeDownloader,
      icon: Youtube,
      activeColor: "text-red-500",
      activeBg: isLight ? "bg-red-100 text-red-800" : "bg-red-500/15 text-red-400",
    },
    {
      id: "torrent" as ViewTab,
      label: t.torrentDownloader,
      icon: Magnet,
      activeColor: "text-purple-500",
      activeBg: isLight ? "bg-purple-100 text-purple-800" : "bg-purple-500/15 text-purple-400",
    }
  ];

  return (
    <nav
      id="mobile-bottom-navbar"
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-xl transition-all duration-300 px-3 py-1.5 pb-safe ${
        isLight
          ? "bg-white/95 border-slate-400 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] text-black"
          : "bg-slate-950/95 border-slate-800/90 shadow-[0_-4px_25px_rgba(0,0,0,0.4)] text-slate-300"
      }`}
      style={{ direction: isFa ? "rtl" : "ltr" }}
    >
      <div className="flex items-center justify-around max-w-lg mx-auto">
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1.5 px-2 rounded-xl transition-all duration-200 cursor-pointer ${
                isActive
                  ? item.activeBg + " font-bold scale-102"
                  : isLight
                  ? "text-black hover:text-black"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon
                className={`w-5 h-5 transition-transform duration-200 ${
                  isActive ? item.activeColor + " scale-110" : "text-slate-400"
                }`}
              />
              <span className="text-[11px] mt-1 whitespace-nowrap tracking-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
