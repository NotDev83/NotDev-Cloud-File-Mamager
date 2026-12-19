import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Check, HardDrive, Shield, Globe } from "lucide-react";
import { StorageTarget, StorageInstance, CloudStorageSettings as CloudSettingsType } from "../types";
import { apiFetch } from "../utils/authSession";

export interface DestinationStorageSelectorProps {
  value: StorageTarget | string;
  onChange: (target: StorageTarget | string) => void;
  cloudSettings?: CloudSettingsType | null;
  storages?: StorageInstance[];
  isLight?: boolean;
  isFa?: boolean;
  className?: string;
}

// Brand SVG Icons with crisp geometry and pixel-perfect centering
export const GoogleDriveIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
    <path d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L.7 48.7c-.8 1.4-1.2 2.95-1.2 4.5h27.5z" fill="#00ac47"/>
    <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 10.1z" fill="#ea4335"/>
    <path d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.95 0H34.35c-1.55 0-3.1.4-4.45 1.2z" fill="#00832d"/>
    <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.45 1.2h50.9c1.55 0 3.1-.4 4.45-1.2z" fill="#2684fc"/>
    <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25l16.15 28h27.5c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
  </svg>
);

export const TelegramIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <circle cx="12" cy="12" r="11" fill="#229ED9"/>
    <path d="M5.5 11.7c3.4-1.5 5.7-2.5 6.9-3 3.3-1.4 4-1.6 4.4-1.6.1 0 .3 0 .5.1.1.1.2.2.2.3 0 .1 0 .3 0 .5-.3 2.6-1.3 9-1.9 11.9-.1.4-.2.6-.4.6-.3 0-.6-.2-.9-.4-.5-.3-2.5-1.6-3.4-2.2-.3-.2-.5-.3-.2-.6.5-.8 2.3-3.5 2.3-3.7 0 0 0-.1-.1-.2-.1 0-.2 0-.3 0-.1 0-1.7 1.1-4.9 3.2-.5.3-.9.5-1.3.5-.4 0-1.2-.2-1.8-.4-.7-.2-1.3-.4-1.3-.8 0-.2.3-.4.9-.6z" fill="#ffffff"/>
  </svg>
);

export const BackblazeB2Icon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <path d="M12 2C12 2 7.5 8.5 7.5 13.1C7.5 15.6 9.5 17.6 12 17.6C14.5 17.6 16.5 15.6 16.5 13.1C16.5 8.5 12 2 12 2Z" fill="#EE2724"/>
    <path d="M12 7.5C12 7.5 9.2 11.8 9.2 14.8C9.2 16.4 10.5 17.7 12 17.7C13.5 17.7 14.8 16.4 14.8 14.8C14.8 11.8 12 7.5 12 7.5Z" fill="#FF5252"/>
    <path d="M7 11.5C3.9 11.5 2 14.1 2 17.2C2 21.5 6.4 22 12 22C17.6 22 22 21.5 22 17.2C22 14.1 20.1 11.5 17 11.5C16.1 11.5 15.3 11.8 14.6 12.2C15.7 13.5 16.4 15.1 16.4 16.9C16.4 19.3 14.4 21.3 12 21.3C9.6 21.3 7.6 19.3 7.6 16.9C7.6 15.1 8.3 13.5 9.4 12.2C8.7 11.8 7.9 11.5 7 11.5Z" fill="#EE2724"/>
  </svg>
);

export const KoofrIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <rect width="24" height="24" rx="5" fill="#1B81E7" />
    <path d="M7 6V18M7 12L14 6M10.5 10.5L17 18" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export const HuggingFaceIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <circle cx="12" cy="12" r="11" fill="#FFD21E" />
    <ellipse cx="8.5" cy="9.5" rx="1.5" ry="2" fill="#202020" />
    <ellipse cx="15.5" cy="9.5" rx="1.5" ry="2" fill="#202020" />
    <circle cx="6" cy="12.5" r="1.5" fill="#FF8340" opacity="0.6" />
    <circle cx="18" cy="12.5" r="1.5" fill="#FF8340" opacity="0.6" />
    <path d="M8 13.5C9 16 15 16 16 13.5" stroke="#202020" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M3.5 10C2 12 2 15 3.8 16.5C4.8 17.3 6 16.5 6 15.2C6 13.5 5 11 3.5 10Z" fill="#FFA500" />
    <path d="M20.5 10C22 12 22 15 20.2 16.5C19.2 17.3 18 16.5 18 15.2C18 13.5 19 11 20.5 10Z" fill="#FFA500" />
  </svg>
);

export const GitHubIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={`${className} shrink-0`} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }}>
    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
  </svg>
);

export const LocalServerIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <div className="relative flex items-center justify-center">
    <HardDrive className={`${className} text-emerald-500`} />
    <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
  </div>
);

export function getProviderIcon(provider: string, className = "w-4 h-4") {
  switch (provider) {
    case "gdrive": return <GoogleDriveIcon className={className} />;
    case "telegram": return <TelegramIcon className={className} />;
    case "backblaze": return <BackblazeB2Icon className={className} />;
    case "koofr": return <KoofrIcon className={className} />;
    case "huggingface": return <HuggingFaceIcon className={className} />;
    case "github": return <GitHubIcon className={className} />;
    default: return <LocalServerIcon className={className} />;
  }
}

export default function DestinationStorageSelector({
  value,
  onChange,
  cloudSettings,
  storages: propStorages,
  isLight = false,
  isFa = true,
  className = ""
}: DestinationStorageSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [dbStorages, setDbStorages] = useState<StorageInstance[]>(propStorages || []);
  const [enabledProviders, setEnabledProviders] = useState<string[]>(["gdrive", "telegram", "huggingface"]);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchEnabledProviders = () => {
    apiFetch("/api/system/enabled-providers")
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.enabledProviders)) {
          setEnabledProviders(data.enabledProviders);
        }
      })
      .catch(console.error);
  };

  const fetchStorages = () => {
    apiFetch("/api/storages")
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.storages)) {
          setDbStorages(data.storages);
        }
      })
      .catch(console.error);
  };

  // Initial load
  useEffect(() => {
    fetchEnabledProviders();
    if (propStorages && propStorages.length > 0) {
      setDbStorages(propStorages);
    } else {
      fetchStorages();
    }
  }, [propStorages]);

  // Listen to live system events for storage updates and provider toggles
  useEffect(() => {
    const handleStoragesUpdated = (e: any) => {
      if (e.detail?.storages && Array.isArray(e.detail.storages)) {
        setDbStorages(e.detail.storages);
      } else {
        fetchStorages();
      }
    };

    const handleProvidersUpdated = (e: any) => {
      if (e.detail?.enabledProviders && Array.isArray(e.detail.enabledProviders)) {
        setEnabledProviders(e.detail.enabledProviders);
      } else {
        fetchEnabledProviders();
      }
    };

    window.addEventListener("storages-updated", handleStoragesUpdated);
    window.addEventListener("providers-updated", handleProvidersUpdated);

    return () => {
      window.removeEventListener("storages-updated", handleStoragesUpdated);
      window.removeEventListener("providers-updated", handleProvidersUpdated);
    };
  }, []);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Build Dynamic Options List: Always starts with Local Host, followed by active cloud storage instances
  const options: {
    id: string;
    label: string;
    icon: React.ReactNode;
    provider: string;
    isPrivate?: boolean;
  }[] = [
    {
      id: "local",
      label: isFa ? "سرور محلی (Local Host)" : "Local Host",
      icon: <LocalServerIcon className="w-4 h-4" />,
      provider: "local"
    }
  ];

  // Add all active storages from SQLite database filtered by enabledProviders
  if (dbStorages.length > 0) {
    dbStorages
      .filter(s => enabledProviders.includes(s.provider) && s.is_active !== false)
      .forEach(s => {
        options.push({
          id: s.id,
          label: s.label,
          icon: getProviderIcon(s.provider, "w-4 h-4"),
          provider: s.provider,
          isPrivate: s.is_private
        });
      });
  } else if (cloudSettings) {
    // Fallback if no database records yet
    if (cloudSettings.gdriveEnabled && enabledProviders.includes("gdrive")) {
      options.push({ id: "gdrive", label: "Google Drive", icon: <GoogleDriveIcon className="w-4 h-4" />, provider: "gdrive", isPrivate: true });
    }
    if (cloudSettings.telegramEnabled && enabledProviders.includes("telegram")) {
      options.push({ id: "telegram", label: "Telegram Cloud", icon: <TelegramIcon className="w-4 h-4" />, provider: "telegram", isPrivate: true });
    }
    if (cloudSettings.backblazeEnabled && enabledProviders.includes("backblaze")) {
      options.push({ id: "backblaze", label: "Backblaze B2", icon: <BackblazeB2Icon className="w-4 h-4" />, provider: "backblaze", isPrivate: true });
    }
    if (cloudSettings.koofrEnabled && enabledProviders.includes("koofr")) {
      options.push({ id: "koofr", label: "Koofr (WebDAV)", icon: <KoofrIcon className="w-4 h-4" />, provider: "koofr", isPrivate: true });
    }
    if (cloudSettings.githubPublicEnabled && enabledProviders.includes("github")) {
      options.push({ id: "github_public", label: "🐙 GitHub - Public Releases", icon: <GitHubIcon className="w-4 h-4" />, provider: "github", isPrivate: false });
    }
    if (cloudSettings.githubPrivateEnabled && enabledProviders.includes("github")) {
      options.push({ id: "github_private", label: "🔒 GitHub - Private Releases", icon: <GitHubIcon className="w-4 h-4" />, provider: "github", isPrivate: true });
    }
    if (cloudSettings.huggingfacePublicEnabled && enabledProviders.includes("huggingface")) {
      options.push({ id: "huggingface_public", label: "🤗 Hugging Face - Public Dataset", icon: <HuggingFaceIcon className="w-4 h-4" />, provider: "huggingface", isPrivate: false });
    }
    if (cloudSettings.huggingfacePrivateEnabled && enabledProviders.includes("huggingface")) {
      options.push({ id: "huggingface_private", label: "🔒 Hugging Face - Private Dataset", icon: <HuggingFaceIcon className="w-4 h-4" />, provider: "huggingface", isPrivate: true });
    }
  }

  const selectedOption = options.find(opt => opt.id === value) ||
    options.find(opt => opt.provider === value) ||
    options[0];

  return (
    <div className={`relative ${className}`} ref={containerRef} style={{ direction: isFa ? "rtl" : "ltr" }}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full h-11 flex items-center justify-between gap-2.5 px-3.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer shadow-sm ${
          isLight
            ? "bg-white border-slate-400 text-black hover:border-emerald-500 focus:border-emerald-500 shadow-slate-100"
            : "bg-slate-950/70 border-slate-800 text-slate-100 hover:border-emerald-500/50 focus:border-emerald-500/50"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center shrink-0 shadow-inner">
            {selectedOption.icon}
          </div>
          <span className="truncate text-xs font-bold tracking-tight">
            {selectedOption.label}
          </span>
          {selectedOption.id !== "local" && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono shrink-0 ${
              selectedOption.isPrivate
                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
            }`}>
              {selectedOption.isPrivate ? (isFa ? "خصوصی" : "Private") : (isFa ? "عمومی" : "Public")}
            </span>
          )}
        </div>

        <div className="flex items-center shrink-0 gap-1.5">
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-emerald-500" : ""}`} />
        </div>
      </button>

      {/* Popover Dropdown Menu */}
      {isOpen && (
        <div className={`absolute z-50 mt-1.5 w-full min-w-[240px] max-h-72 overflow-y-auto rounded-xl border shadow-2xl p-1.5 space-y-1 transition-all backdrop-blur-md ${
          isLight
            ? "bg-white/95 border-slate-400 text-black shadow-slate-300/50"
            : "bg-slate-900/95 border-slate-800 text-slate-100 shadow-black/70"
        }`}>
          <div className="px-2.5 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between border-b border-slate-400 dark:border-slate-800/80 mb-1">
            <span>{isFa ? "مقاصد فعال ذخیره‌سازی" : "Destination Storages"}</span>
            <span className="text-[9px] font-mono text-emerald-500">{options.length} {isFa ? "مقصد" : "Available"}</span>
          </div>

          {options.map((opt) => {
            const isSelected = opt.id === value || (value === opt.provider && opt.id !== "local");
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChange(opt.id);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2.5 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                  isSelected
                    ? isLight
                      ? "bg-emerald-50 text-emerald-950 font-bold border border-emerald-200"
                      : "bg-emerald-950/40 text-emerald-300 font-bold border border-emerald-800/60"
                    : isLight
                    ? "hover:bg-slate-100 text-black"
                    : "hover:bg-slate-800/70 text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-5 h-5 flex items-center justify-center shrink-0">
                    {opt.icon}
                  </div>
                  <div className="flex flex-col items-start min-w-0">
                    <span className="text-xs font-semibold truncate leading-tight">{opt.label}</span>
                    {opt.id !== "local" && (
                      <span className="text-[9px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                        {opt.isPrivate ? (
                          <span className="text-amber-500 flex items-center gap-0.5"><Shield className="w-2.5 h-2.5 inline" /> {isFa ? "پروکسی استریم" : "Stream Proxy"}</span>
                        ) : (
                          <span className="text-emerald-400 flex items-center gap-0.5"><Globe className="w-2.5 h-2.5 inline" /> {isFa ? "لینک مستقیم CDN" : "Direct CDN"}</span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {isSelected && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
