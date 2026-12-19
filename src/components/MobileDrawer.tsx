import React from "react";
import { Settings, Star, BarChart3, Send, Github, X, Info } from "lucide-react";
import { ViewTab } from "../types";
import { translations } from "../translations";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
}

export default function MobileDrawer({
  isOpen,
  onClose,
  activeTab,
  setActiveTab,
  currentLang,
  currentTheme
}: MobileDrawerProps) {
  if (!isOpen) return null;

  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";

  const drawerMenuItems = [
    {
      id: "settings" as ViewTab,
      label: t.settings,
      icon: Settings,
      color: "text-blue-400"
    },
    {
      id: "favorites" as ViewTab,
      label: isFa ? "علاقه‌مندی‌ها" : "Favorites",
      icon: Star,
      color: "text-amber-500"
    },
    {
      id: "stats" as ViewTab,
      label: isFa ? "گزارش مصرف" : (t.stats || "Usage Report"),
      icon: BarChart3,
      color: "text-violet-500"
    },
    {
      id: "about" as ViewTab,
      label: isFa ? "درباره و راهنما" : "About & Guide",
      icon: Info,
      color: "text-sky-500"
    }
  ];

  return (
    <div className="fixed inset-0 z-50 md:hidden flex justify-start">
      {/* Backdrop overlay */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Drawer Container */}
      <div
        className={`w-72 max-w-[85vw] h-full p-5 relative z-10 border-r flex flex-col justify-between overflow-y-auto transition-colors ${
          isLight ? "bg-white border-slate-400 shadow-2xl shadow-slate-200/50 text-black" : "bg-slate-950 border-slate-800 text-white"
        }`}
        style={{ direction: isFa ? "rtl" : "ltr" }}
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between border-b pb-4 border-slate-200/60 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-xl border ${
                isLight ? "bg-blue-50 border-blue-200 shadow-xs" : "bg-blue-600/20 border-blue-500/40"
              }`}>
                <img src="/favicon.svg" alt="App Logo" className="w-5 h-5 object-contain" />
              </div>
              <div>
                <h2 className="text-sm font-bold">{t.title}</h2>
                <p className={`text-[10px] ${isLight ? "text-black" : "text-slate-400"}`}>
                  {isFa ? "منوی جانبی و ابزارها" : "Tools & Settings"}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                isLight ? "text-black hover:bg-slate-100" : "text-slate-400 hover:text-white hover:bg-slate-900"
              }`}
              title={isFa ? "بستن" : "Close"}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Nav Items (Settings, Favorites, Usage Report) */}
          <nav className="flex flex-col gap-2">
            {drawerMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    onClose();
                  }}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 w-full font-semibold text-xs cursor-pointer ${
                    isActive
                      ? isLight
                        ? "bg-blue-100/80 text-blue-900 border-2 border-blue-400 shadow-md shadow-blue-500/10"
                        : "bg-slate-800/80 border border-slate-700/80 text-white shadow-md"
                      : isLight
                      ? "text-slate-950 hover:text-blue-600 hover:bg-slate-50 border border-transparent"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/30 border border-transparent"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isLight ? item.color.replace("500", "600").replace("400", "600") : item.color} shrink-0`} />
                  <span className={`flex-1 ${isFa ? "text-right" : "text-left"}`}>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer info: Telegram & Github */}
        <div className="flex flex-col gap-3 pt-4 border-t border-slate-200/60 dark:border-slate-800/80 mt-6 shrink-0">
          {/* Social / Developer Links */}
          <div className="flex items-center gap-2">
            <a
              id="mobile-drawer-telegram-link"
              href="https://t.me/NottDev"
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition-all duration-200 ${
                isLight
                  ? "bg-slate-50 hover:bg-blue-50 border-slate-400 text-black hover:text-blue-600 shadow-xs"
                  : "bg-slate-900/60 hover:bg-blue-600/20 border-slate-800/80 text-slate-300 hover:text-white"
              }`}
              title="Telegram: @NottDev"
            >
              <Send className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span className="text-[11px]">Telegram</span>
            </a>

            <a
              id="mobile-drawer-github-link"
              href="https://github.com/NottDevv/NotDev-Cloud-Manager"
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition-all duration-200 ${
                isLight
                  ? "bg-slate-50 hover:bg-slate-100 border-slate-400 text-black hover:text-black shadow-xs"
                  : "bg-slate-900/60 hover:bg-slate-800 border-slate-800/80 text-slate-300 hover:text-white"
              }`}
              title="GitHub: NotDev-Cloud-Manager"
            >
              <Github className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-[11px]">GitHub</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
