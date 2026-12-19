import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  RefreshCw,
  Eye,
  EyeOff,
  Info,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Plus,
  Edit3,
  Check,
  X,
  Trash2,
  Lock,
  Globe,
  Save,
  HardDrive,
  Sliders,
  Shield,
  Layers,
  KeyRound,
  Send
} from "lucide-react";
import { StorageInstance, StorageProviderType, CloudStorageQuota, CloudStorageSettings as CloudSettingsType } from "../types";
import { useStorage } from "../context/StorageContext";
import {
  GoogleDriveIcon,
  TelegramIcon,
  BackblazeB2Icon,
  KoofrIcon,
  HuggingFaceIcon,
  GitHubIcon
} from "./DestinationStorageSelector";
import { ToastContainer, ToastMessage } from "./ToastNotification";
import { ManagedServicesIcon } from "./ManagedServicesIcon";
import { apiFetch } from "../utils/authSession";

function formatBytes(bytes: number = 0, decimals = 2) {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

interface CloudStorageProps {
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
  initialSettings?: CloudSettingsType | null;
  onSettingsSaved?: (savedConfig: any) => void;
}

export default function CloudStorageSettings({
  currentLang,
  currentTheme,
  initialSettings,
  onSettingsSaved
}: CloudStorageProps) {
  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";

  // Floating Toasts State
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

  // Multi-Instance Storage Accounts & Session State (managed via persistent StorageContext)
  const {
    storages,
    setStorages,
    enabledProviders: contextEnabledProviders,
    setEnabledProviders: setContextEnabledProviders,
    isLoading: loadingStorages,
    refreshStorages: loadStoragesFromDb,
    tgAuthModalOpen,
    setTgAuthModalOpen,
    tgAuthStep,
    setTgAuthStep,
    tgAuthData,
    setTgAuthData
  } = useStorage();

  const enabledProviders = contextEnabledProviders as StorageProviderType[];
  const setEnabledProviders = setContextEnabledProviders as any;

  const [activeTab, setActiveTab] = useState<StorageProviderType>(() => {
    try {
      const saved = localStorage.getItem("fm_settings_provider_tab") as StorageProviderType;
      if (saved && saved !== "github") return saved;
    } catch (e) {}
    return "gdrive";
  });

  const handleSetActiveTab = (tab: StorageProviderType) => {
    setActiveTab(tab);
    try {
      localStorage.setItem("fm_settings_provider_tab", tab);
    } catch (e) {}
  };

  const [isProvidersModalOpen, setIsProvidersModalOpen] = useState<boolean>(false);
  const [storageToDelete, setStorageToDelete] = useState<{ id: string; label: string } | null>(null);
  const [isDeletingStorage, setIsDeletingStorage] = useState<boolean>(false);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const toggleSecret = (id: string) => setShowSecrets(prev => ({ ...prev, [id]: !prev[id] }));
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [tempLabel, setTempLabel] = useState<string>("");
  const [testingId, setTestingId] = useState<string | null>(null);

  const [tgAuthLoading, setTgAuthLoading] = useState(false);

  const handleTgAuthSendCode = async () => {
    if (!tgAuthData.phone) {
      showToast(isFa ? "لطفاً شماره موبایل را وارد کنید" : "Please enter phone number", "error");
      return;
    }
    const storage = storages.find(s => s.id === tgAuthData.storageId);
    if (!storage || !storage.credentials.apiId || !storage.credentials.apiHash) {
      showToast(isFa ? "شناسه API و Hash وجود ندارد" : "API ID and Hash missing", "error");
      return;
    }
    setTgAuthLoading(true);
    try {
      const res = await apiFetch("/api/settings/telegram/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiId: storage.credentials.apiId,
          apiHash: storage.credentials.apiHash,
          phoneNumber: tgAuthData.phone
        })
      });
      const data = await res.json();
      if (data.success) {
        setTgAuthData(prev => ({ ...prev, authKey: data.authKey }));
        setTgAuthStep("code");
        showToast(isFa ? "کد ارسال شد" : "Code sent successfully", "success");
      } else {
        showToast(data.message || "Failed to send code", "error");
      }
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setTgAuthLoading(false);
    }
  };

  const handleTgAuthVerifyCode = async () => {
    if (!tgAuthData.code) {
      showToast(isFa ? "لطفاً کد را وارد کنید" : "Please enter the code", "error");
      return;
    }
    setTgAuthLoading(true);
    try {
      const res = await apiFetch("/api/settings/telegram/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authKey: tgAuthData.authKey,
          phoneCode: tgAuthData.code,
          password: tgAuthData.password
        })
      });
      const data = await res.json();
      if (data.success) {
        handleCredentialChange(tgAuthData.storageId, "sessionString", data.sessionString);
        setTgAuthModalOpen(false);
        showToast(isFa ? "سشن با موفقیت دریافت و ذخیره شد" : "Session generated and saved successfully", "success");
      } else if (data.message === "SESSION_PASSWORD_NEEDED") {
        setTgAuthStep("password");
        showToast(isFa ? "رمز عبور دو مرحله‌ای (2FA) نیاز است" : "Two-step verification password needed", "info");
      } else {
        showToast(data.message || "Verification failed", "error");
      }
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setTgAuthLoading(false);
    }
  };

  const [savingId, setSavingId] = useState<string | null>(null);
  const [quotas, setQuotas] = useState<Record<string, CloudStorageQuota>>({});

  // Fetch enabled providers list from SQLite
  const fetchEnabledProviders = useCallback(async () => {
    try {
      const res = await apiFetch("/api/system/enabled-providers");
      const data = await res.json();
      if (data.success && Array.isArray(data.enabledProviders) && data.enabledProviders.length > 0) {
        setEnabledProviders(data.enabledProviders);
        localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(data.enabledProviders));
        (window as any).appConfig = { ...(window as any).appConfig, enabledProviders: data.enabledProviders };
        if (!data.enabledProviders.includes(activeTab)) {
          setActiveTab(data.enabledProviders[0]);
        }
      }
    } catch (err) {
      console.error("Failed to fetch enabled providers:", err);
    }
  }, [activeTab]);

  // Fetch all storages from SQLite database
  const fetchStorages = useCallback(async () => {
    try {
      await loadStoragesFromDb();
    } catch (err) {
      console.error("Failed to fetch storages:", err);
      showToast(isFa ? "خطا در دریافت لیست استوریج‌ها از دیتابیس" : "Failed to load storages from database", "error");
    }
  }, [isFa, showToast, loadStoragesFromDb]);

  useEffect(() => {
    fetchStorages();
    fetchEnabledProviders();
  }, [fetchStorages, fetchEnabledProviders]);

  // Toggle a provider ON/OFF in Manage Providers modal
  const handleToggleProvider = async (providerId: StorageProviderType) => {
    let nextList: StorageProviderType[];
    if (enabledProviders.includes(providerId)) {
      if (enabledProviders.length <= 1) {
        showToast(isFa ? "حداقل یک سرویس باید فعال باقی بماند." : "At least one provider must remain active.", "error");
        return;
      }
      nextList = enabledProviders.filter(p => p !== providerId);
    } else {
      nextList = [...enabledProviders, providerId];
    }
    setEnabledProviders(nextList);
    localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(nextList));
    (window as any).appConfig = { ...(window as any).appConfig, enabledProviders: nextList };
    window.dispatchEvent(new CustomEvent("providers-updated", { detail: { enabledProviders: nextList } }));

    if (!nextList.includes(activeTab)) {
      setActiveTab(nextList[0]);
    }

    try {
      const res = await apiFetch("/api/system/enabled-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledProviders: nextList })
      });
      const data = await res.json();
      if (data.success) {
        showToast(isFa ? "لیست سرویس‌های فعال ذخیره شد." : "Active providers list updated.", "success");
      }
    } catch (err) {
      console.error("Failed to save enabled providers:", err);
    }
  };

  // Update local storage field
  const handleCredentialChange = (id: string, key: string, value: any) => {
    setStorages(prev => prev.map(s => {
      if (s.id === id) {
        return {
          ...s,
          credentials: {
            ...s.credentials,
            [key]: value
          }
        };
      }
      return s;
    }));
  };

  // Toggle privacy (is_private)
  const handleTogglePrivacy = (id: string, isPrivate: boolean) => {
    setStorages(prev => prev.map(s => {
      if (s.id === id) {
        return { ...s, is_private: isPrivate };
      }
      return s;
    }));
  };

  // Toggle active status
  const handleToggleActive = async (id: string, currentActive: boolean) => {
    const nextActive = !currentActive;
    const updated = storages.map(s => s.id === id ? { ...s, is_active: nextActive } : s);
    setStorages(updated);
    
    // Dispatch event immediately so selectors hide/show the storage
    localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
    (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updated };
    window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updated } }));
    window.dispatchEvent(new CustomEvent("refresh-folders"));
    
    try {
      await apiFetch(`/api/storages/${id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive })
      });
      showToast(isFa ? "وضعیت فعال‌سازی به‌روزرسانی شد" : "Storage active state updated", "success");
    } catch (err) {
      console.error(err);
    }
  };

  // Inline Label Edit Start
  const startEditingLabel = (storage: StorageInstance) => {
    setEditingLabelId(storage.id);
    setTempLabel(storage.label);
  };

  // Inline Label Save (PATCH to backend)
  const saveStorageLabel = async (id: string) => {
    if (!tempLabel.trim()) return;
    const finalLabel = tempLabel.trim();
    const updated = storages.map(s => s.id === id ? { ...s, label: finalLabel, is_active: true } : s);
    setStorages(updated);
    setEditingLabelId(null);
    localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
    (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updated };
    window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updated } }));
    window.dispatchEvent(new CustomEvent("refresh-folders"));

    try {
      const res = await apiFetch(`/api/storages/${id}/label`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: finalLabel })
      });
      const data = await res.json();
      if (data.success) {
        showToast(isFa ? "نام استوریج با موفقیت تغییر کرد" : "Storage label updated successfully", "success");
      } else {
        showToast(data.message || "Failed to update label", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Error updating label", "error");
    }
  };

  // Add New Account for a Provider
  // Add New Account for a Provider
  const handleAddAccount = (provider: StorageProviderType) => {
    const providerCounts = storages.filter(s => s.provider === provider).length + 1;
    let defaultLabel = "";
    let defaultCreds: Record<string, any> = {};
    let isPrivate = true; // All new accounts default to Private

    switch (provider) {
      case "github":
        defaultLabel = `🐙 GitHub Release #${providerCounts}`;
        defaultCreds = { token: "", repo: "", releaseTag: "storage-v1" };
        isPrivate = true;
        break;
      case "huggingface":
        defaultLabel = `🤗 Hugging Face Dataset #${providerCounts}`;
        defaultCreds = { token: "", repo: "" };
        isPrivate = true;
        break;
      case "telegram":
        defaultLabel = `✈️ Telegram Cloud #${providerCounts}`;
        defaultCreds = { mode: "bot", botToken: "", chatId: "" };
        isPrivate = true;
        break;
      case "koofr":
        defaultLabel = `☁️ Koofr WebDAV #${providerCounts}`;
        defaultCreds = { username: "", appPassword: "", endpoint: "https://app.koofr.net/dav/Koofr", subfolder: "" };
        isPrivate = true;
        break;
      case "gdrive":
        defaultLabel = `📁 Google Drive #${providerCounts}`;
        defaultCreds = { clientId: "", clientSecret: "", refreshToken: "", folderId: "" };
        isPrivate = true;
        break;
      case "backblaze":
        defaultLabel = `🔥 Backblaze B2 #${providerCounts}`;
        defaultCreds = { keyId: "", appKey: "", bucketName: "", endpoint: "s3.us-west-004.backblazeb2.com" };
        isPrivate = true;
        break;
    }

    const newId = `storage_${provider}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newInstance: StorageInstance = {
      id: newId,
      provider,
      label: defaultLabel,
      credentials: defaultCreds,
      is_private: isPrivate,
      is_active: true,
      created_at: new Date().toISOString()
    };

    setStorages(prev => [...prev, newInstance]);
    setActiveTab(provider);
    showToast(isFa ? `اکانت جدید برای ${provider} اضافه شد. لطفاً اطلاعات آن را ذخیره کنید.` : `New ${provider} instance added. Please configure and save.`, "info");
  };

  // Save Storage Instance (Upsert)
  const handleSaveStorage = async (storage: StorageInstance) => {
    setSavingId(storage.id);
    const activeStorage = { ...storage, is_active: true };
    try {
      const res = await apiFetch("/api/storages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeStorage.id,
          provider: activeStorage.provider,
          label: activeStorage.label,
          credentials: activeStorage.credentials,
          is_private: activeStorage.is_private,
          is_active: true
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(isFa ? `تنظیمات "${activeStorage.label}" با موفقیت ذخیره شد` : `Saved "${activeStorage.label}" successfully`, "success");
        if (onSettingsSaved) onSettingsSaved(activeStorage);
        
        // Ensure other components know about the update
        const updatedList = storages.map(s => s.id === activeStorage.id ? activeStorage : s);
        if (!updatedList.find(s => s.id === activeStorage.id)) updatedList.push(activeStorage);
        setStorages(updatedList);
        localStorage.setItem("fm_cached_storages", JSON.stringify(updatedList));
        (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updatedList };
        window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updatedList } }));
        window.dispatchEvent(new CustomEvent("refresh-folders"));
      } else {
        showToast(data.message || "Failed to save", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Save error", "error");
    } finally {
      setSavingId(null);
    }
  };

  // Disconnect Storage Instance
  const handleDisconnectStorage = async (storage: StorageInstance) => {
    setTestingId(storage.id);
    try {
      const res = await apiFetch("/api/storages/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: storage.id })
      });
      const data = await res.json();
      if (data.success) {
        const updated = storages.map(s => s.id === storage.id ? { ...s, is_active: false, isConnected: false } : s);
        setStorages(updated);
        setQuotas(prev => {
          const next = { ...prev };
          delete next[storage.id];
          return next;
        });
        localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
        (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updated };
        window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updated } }));
        window.dispatchEvent(new CustomEvent("refresh-folders"));
        showToast(
          isFa ? `اتصال "${storage.label}" قطع شد.` : `"${storage.label}" disconnected.`,
          "info",
          isFa ? "قطع اتصال استوریج" : "Storage Disconnected"
        );
      } else {
        showToast(data.message || "Failed to disconnect", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Disconnect error", "error");
    } finally {
      setTestingId(null);
    }
  };

  // Delete Storage Instance with confirmation modal
  const handleDeleteStorage = (id: string, label: string) => {
    setStorageToDelete({ id, label });
  };

  const confirmDeleteStorage = async () => {
    if (!storageToDelete) return;
    const { id, label } = storageToDelete;
    setIsDeletingStorage(true);
    try {
      const res = await apiFetch(`/api/storages/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        const updated = storages.filter(s => s.id !== id);
        setStorages(updated);
        setQuotas(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
        (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updated };
        window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updated } }));
        window.dispatchEvent(new CustomEvent("refresh-folders"));
        showToast(isFa ? `استوریج "${label}" با موفقیت حذف شد` : `Deleted "${label}" successfully`, "info");
      } else {
        showToast(data.message || "Delete failed", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Delete error", "error");
    } finally {
      setIsDeletingStorage(false);
      setStorageToDelete(null);
    }
  };

  // Test Storage Connection
  const handleTestStorage = async (storage: StorageInstance) => {
    setTestingId(storage.id);
    try {
      const res = await apiFetch(`/api/storages/test-credentials?lang=${isFa ? "fa" : "en"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: storage.provider,
          label: storage.label,
          credentials: storage.credentials,
          is_private: storage.is_private
        })
      });
      const data = await res.json();
      if (data.success && data.result) {
        const q = data.result;
        setQuotas(prev => ({ ...prev, [storage.id]: q }));
        if (q.connected) {
          const updated = storages.map(s => s.id === storage.id ? { ...s, is_active: true, isConnected: true } : s);
          setStorages(updated);
          localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
          (window as any).appConfig = { ...(window as any).appConfig, activeStorages: updated };
          window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: updated } }));
          window.dispatchEvent(new CustomEvent("refresh-folders"));

          showToast(
            isFa
              ? `اتصال به "${storage.label}" با موفقیت برقرار شد! (${q.accountName || "متصل"})`
              : `Successfully connected to "${storage.label}"!`,
            "success",
            isFa ? "تست موفق اتصال" : "Connection Verified"
          );
        } else {
          showToast(
            q.error || (isFa ? "خطا در برقراری ارتباط با سرور مقصد" : "Connection failed"),
            "error",
            isFa ? "خطای اتصال" : "Connection Error"
          );
        }
      } else {
        showToast(data.message || "Test error", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Test failed", "error");
    } finally {
      setTestingId(null);
    }
  };

  const providersList: { id: StorageProviderType; label: string; icon: React.ReactNode; description: string }[] = [
    {
      id: "gdrive",
      label: "Google Drive",
      icon: <GoogleDriveIcon className="w-4 h-4" />,
      description: isFa ? "ذخیره‌سازی فایل‌ها روی Google Drive با احراز هویت OAuth 2.0" : "Personal or Workspace storage with OAuth 2.0 token"
    },
    {
      id: "telegram",
      label: "Telegram Cloud",
      icon: <TelegramIcon className="w-4 h-4" />,
      description: isFa ? "میزبانی نامحدود و رایگان از طریق ربات و کلاینت تلگرام" : "Unlimited free storage using Telegram Bot & MTProto Sessions"
    },
    {
      id: "huggingface",
      label: "Hugging Face",
      icon: <HuggingFaceIcon className="w-4 h-4" />,
      description: isFa ? "ذخیره‌سازی حجیم روی دیتاست‌های عمومی یا اختصاصی Hugging Face" : "Large dataset file hosting with git lfs support"
    },
    {
      id: "github",
      label: "GitHub Releases",
      icon: <GitHubIcon className="w-4 h-4" />,
      description: isFa ? "میزبانی فایل تا سقف ۲ گیگابایت برای هر فایل با CDN پرسرعت" : "Store release assets up to 2GB each with fast CDN streaming"
    },
    {
      id: "koofr",
      label: "Koofr (WebDAV)",
      icon: <KoofrIcon className="w-4 h-4" />,
      description: isFa ? "ذخیره‌سازی ابری امن بر بستر پروتکل WebDAV با رمز عبور اپلیکیشن" : "Secure cloud storage via standard WebDAV with App Password"
    },
    {
      id: "backblaze",
      label: "Backblaze B2",
      icon: <BackblazeB2Icon className="w-4 h-4" />,
      description: isFa ? "ذخیره‌سازی ابری سازگار با استاندارد Amazon S3 و Cloudflare CDN" : "S3-compatible scalable cloud bucket storage"
    }
  ];

  const visibleTabs = providersList.filter(p => enabledProviders.includes(p.id));
  const currentTabStorages = storages.filter(s => s.provider === activeTab);

  return (
    <div className="w-full space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} isFa={isFa} isLight={isLight} />

      {/* Header & Architecture Status */}
      <div className={`p-4 rounded-2xl border transition-all ${
        isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-900/90 border-slate-800 text-slate-100"
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">
                  {isFa ? "موتور چنداکانتی ذخیره‌سازی ابری (Multi-Instance Engine)" : "Multi-Instance Cloud Storage Engine"}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
                  SQLite DB
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {isFa
                  ? "اتصال چند اکانت به ازای هر ارائه‌دهنده با برچسب‌های سفارشی و پایپینگ مستقیم استریم."
                  : "Multi-account connection per provider with custom labels and direct stream piping."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-nowrap shrink-0">
            <button
              type="button"
              onClick={() => setIsProvidersModalOpen(true)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap ${
                isLight
                  ? "bg-slate-100 border-slate-400 hover:bg-slate-200 text-black"
                  : "bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200"
              }`}
              title={isFa ? "مدیریت سرویس‌های فعال" : "Manage Providers"}
            >
              <ManagedServicesIcon className="w-4 h-4 shrink-0" />
              <span>{isFa ? "مدیریت سرویس‌ها (Manage Providers)" : "Manage Providers"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleAddAccount(activeTab)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md hover:shadow-emerald-500/20 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{isFa ? "افزودن اکانت جدید" : "Add Account"}</span>
            </button>

            <button
              type="button"
              onClick={fetchStorages}
              disabled={loadingStorages}
              className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                isLight ? "bg-white border-slate-400 hover:bg-slate-50 text-black shadow-sm" : "bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-300"
              }`}
              title={isFa ? "تازه‌سازی لیست" : "Refresh List"}
            >
              <RefreshCw className={`w-4 h-4 ${loadingStorages ? "animate-spin text-emerald-600" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Provider Selector Tabs (Only Enabled Providers) */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-1 scrollbar-thin w-full">
        {visibleTabs.map(tab => {
          const isSelected = activeTab === tab.id;
          const count = storages.filter(s => s.provider === tab.id).length;

          return (
            <button
              key={tab.id}
              onClick={() => handleSetActiveTab(tab.id)}
              className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isSelected
                  ? isLight
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-emerald-600/20 border-emerald-500/50 text-emerald-300 shadow-lg shadow-emerald-950/40"
                  : isLight
                  ? "bg-white border-slate-400 text-slate-900 hover:bg-slate-50"
                  : "bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <span className="w-4 h-4 shrink-0">{tab.icon}</span>
              <span className="truncate">{tab.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold shrink-0 ${
                isSelected
                  ? "bg-emerald-500/30 text-emerald-300"
                  : isLight ? "bg-slate-200 text-slate-950" : "bg-slate-800 text-slate-300"
              }`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Accounts List for Active Provider */}
      <div className="space-y-4">
        {currentTabStorages.length === 0 ? (
          <div className={`p-8 rounded-2xl border text-center space-y-3 ${
            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-900/40 border-slate-800 text-slate-600"
          }`}>
            <div className="w-12 h-12 rounded-2xl bg-slate-800/50 mx-auto flex items-center justify-center text-slate-600">
              <HardDrive className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold">
              {isFa
                ? `هیچ اکانتی برای این سرویس تعریف نشده است.`
                : `No storage instances configured for this provider.`}
            </p>
            <button
              onClick={() => handleAddAccount(activeTab)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isFa ? "افزودن اولین اکانت" : "Add First Account"}</span>
            </button>
          </div>
        ) : (
          currentTabStorages.map((storage) => {
            const quota = quotas[storage.id];
            const isEditingLabel = editingLabelId === storage.id;
            const isTesting = testingId === storage.id;
            const isSaving = savingId === storage.id;

            return (
              <div
                key={storage.id}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                  isLight
                    ? "bg-white border-slate-400 shadow-sm hover:border-slate-400"
                    : "bg-slate-900/80 border-slate-800/90 shadow-lg hover:border-slate-700/80"
                }`}
              >
                {/* Storage Card Header (Custom Name + Pencil + Status) */}
                <div className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b ${
                  isLight ? "border-slate-400 bg-slate-50" : "border-slate-800/60 bg-slate-950/40"
                }`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 shadow-inner">
                      {providersList.find(p => p.id === storage.provider)?.icon}
                    </div>

                    {/* Inline Label Editing */}
                    <div className="flex items-center gap-2 min-w-0">
                      {isEditingLabel ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={tempLabel}
                            onChange={(e) => setTempLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveStorageLabel(storage.id);
                              if (e.key === "Escape") setEditingLabelId(null);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                              isLight ? "bg-emerald-50 border-emerald-500 shadow-sm text-emerald-900" : "bg-slate-900 border-emerald-500 text-slate-100"
                            }`}
                          />
                          <button
                            onClick={() => saveStorageLabel(storage.id)}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                            title={isFa ? "ذخیره نام" : "Save Label"}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingLabelId(null)}
                            className="p-1.5 rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600 cursor-pointer"
                            title={isFa ? "انصراف" : "Cancel"}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                            {storage.label}
                          </span>
                          <button
                            onClick={() => startEditingLabel(storage)}
                            className="p-1 rounded-md text-slate-600 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title={isFa ? "ویرایش نام دلخواه استوریج" : "Edit Storage Label"}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Connection Status Badge */}
                      {(storage.isConnected || quotas[storage.id]?.connected) ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-mono flex items-center gap-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          {isFa ? "متصل" : "Connected"}
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-mono flex items-center gap-1 bg-slate-500/10 text-slate-600 border border-slate-500/20">
                          <AlertCircle className="w-3 h-3 text-slate-600" />
                          {isFa ? "آماده پیکربندی" : "Ready"}
                        </span>
                      )}

                      {/* Mode Badge (Private Proxy vs Public CDN) */}
                      {storage.provider === "github" || storage.provider === "huggingface" ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded-md font-mono flex items-center gap-1 ${
                          storage.is_private
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        }`}>
                          {storage.is_private ? (
                            <><Shield className="w-3 h-3" /> {isFa ? "پروکسی استریم امن" : "Secure Proxy"}</>
                          ) : (
                            <><Globe className="w-3 h-3" /> {isFa ? "لینک مستقیم CDN" : "Public CDN"}</>
                          )}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Actions (Delete Account) */}
                  <div className="flex items-center gap-2">
                    {(quota?.connected || storage.isConnected) && (() => {
                      const effectiveUsedBytes = quota?.usedBytes !== undefined ? quota.usedBytes : (storage.usedBytes ?? 0);
                      const effectiveTotalBytes = quota?.totalBytes;
                      const hasTotal = Boolean(effectiveTotalBytes && effectiveTotalBytes > 0 && !isNaN(effectiveTotalBytes) && !quota?.unlimited);

                      return (
                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <div
                            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border font-mono text-xs font-bold transition-all shadow-xs whitespace-nowrap ${
                              isLight
                                ? "bg-emerald-50 border-emerald-300/80 text-emerald-800 shadow-emerald-100/50"
                                : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300 shadow-black/20"
                            }`}
                          >
                            <HardDrive className={`w-3.5 h-3.5 shrink-0 ${isLight ? "text-emerald-700" : "text-emerald-400"}`} />
                            <span>
                              {hasTotal
                                ? `${formatBytes(effectiveUsedBytes)} / ${formatBytes(effectiveTotalBytes)}`
                                : formatBytes(effectiveUsedBytes)}
                            </span>
                          </div>
                          {hasTotal && quota?.usagePercent !== undefined && !isNaN(quota.usagePercent) ? (
                            <span
                              className={`px-2 py-1 rounded-xl border font-mono text-xs font-bold whitespace-nowrap ${
                                isLight
                                  ? "bg-emerald-100/70 border-emerald-300 text-emerald-800"
                                  : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                              }`}
                            >
                              {quota.usagePercent}% {isFa ? "مصرف شده" : "used"}
                            </span>
                          ) : null}
                        </div>
                      );
                    })()}
                    <button
                      onClick={() => handleDeleteStorage(storage.id, storage.label)}
                      className="p-1.5 rounded-xl text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors cursor-pointer border border-transparent hover:border-rose-500/20"
                      title={isFa ? "حذف این اکانت" : "Delete Account"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Storage Configuration Fields */}
                <div className="p-5 space-y-4">
                  {/* 1. GITHUB FORM */}
                  {storage.provider === "github" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between min-h-[20px]">
                            <span>{isFa ? "نام مخزن" : "Repository (Owner/Repo)"}</span>
                            <span className="text-[10px] text-slate-500 font-mono">owner/repo</span>
                          </label>
                          <input
                            type="text"
                            value={storage.credentials.repo || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "repo", e.target.value)}
                            placeholder="username/my-storage-repo"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between min-h-[20px]">
                            <span>{isFa ? "تگ ریلیز (Release Tag)" : "Release Tag"}</span>
                            <span className="text-[10px] text-emerald-500">{isFa ? "پیش‌فرض: storage-v1" : "Default: storage-v1"}</span>
                          </label>
                          <input
                            type="text"
                            value={storage.credentials.releaseTag || "storage-v1"}
                            onChange={(e) => handleCredentialChange(storage.id, "releaseTag", e.target.value)}
                            placeholder="storage-v1"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between min-h-[20px]">
                            <span>{isFa ? "توکن شخصی (PAT Token)" : "PAT Token"}</span>
                            <a
                              href="https://github.com/settings/tokens/new?scopes=repo"
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <span>{isFa ? "دریافت توکن" : "Get Token"}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </label>
                          <div className="relative">
                            <input
                              type={showSecrets[storage.id + "_token"] ? "text" : "password"}
                              value={storage.credentials.token || ""}
                              onChange={(e) => handleCredentialChange(storage.id, "token", e.target.value)}
                              placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxx"
                              className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecrets(p => ({ ...p, [storage.id + "_token"]: !p[storage.id + "_token"] }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              {showSecrets[storage.id + "_token"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Private / Public Switch */}
                      <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        !storage.is_private ? "bg-emerald-500/5 border-emerald-500/20" : "bg-amber-500/5 border-amber-500/20"
                      }`}>
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                            {!storage.is_private ? <Globe className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
                            <span>{!storage.is_private ? (isFa ? "مخزن عمومی (Public Repository)" : "Public Repository") : (isFa ? "مخزن اختصاصی (Private Repository)" : "Private Repository")}</span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {!storage.is_private
                              ? (isFa ? "لینک مستقیم CDN فعال است؛ دانلودها بدون مصرف رم و پهنای باند سرور پنل انجام می‌شوند." : "Direct CDN link is active; downloads bypass panel server bandwidth.")
                              : (isFa ? "فایل‌ها از طریق پروکسی استریم داخلی پنل با احراز هویت توکن دانلود می‌شوند." : "Files are streamed via panel internal proxy with token authentication.")}
                          </p>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <span className="text-xs font-bold text-slate-300">
                            {isFa ? "مخزن عمومی" : "Public Repository"}
                          </span>
                          <input
                            type="checkbox"
                            checked={!storage.is_private}
                            onChange={(e) => handleTogglePrivacy(storage.id, !e.target.checked)}
                            className="w-4 h-4 text-emerald-600 rounded border-slate-700 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* 2. HUGGING FACE FORM */}
                  {storage.provider === "huggingface" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between min-h-[20px]">
                            <span>{isFa ? "نام دیتاست (Dataset Name: username/dataset)" : "Dataset Name (username/dataset)"}</span>
                            <span className="text-[10px] text-slate-500 font-mono">username/dataset</span>
                          </label>
                          <input
                            type="text"
                            value={storage.credentials.repo || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "repo", e.target.value)}
                            placeholder="username/dataset-storage"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between min-h-[20px]">
                            <span>{isFa ? "توکن دسترسی Hugging Face (با دسترسی Write)" : "Hugging Face Access Token (Write Role)"}</span>
                            <a
                              href="https://huggingface.co/settings/tokens"
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <span>{isFa ? "دریافت توکن" : "Get Token"}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </label>
                          <div className="relative">
                            <input
                              type={showSecrets[storage.id + "_token"] ? "text" : "password"}
                              value={storage.credentials.token || ""}
                              onChange={(e) => handleCredentialChange(storage.id, "token", e.target.value)}
                              placeholder="hf_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                              className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecrets(p => ({ ...p, [storage.id + "_token"]: !p[storage.id + "_token"] }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              {showSecrets[storage.id + "_token"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Private / Public Switch */}
                      <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        !storage.is_private ? "bg-emerald-500/5 border-emerald-500/20" : "bg-amber-500/5 border-amber-500/20"
                      }`}>
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                            {!storage.is_private ? <Globe className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
                            <span>{!storage.is_private ? (isFa ? "دیتاست عمومی (Public Dataset)" : "Public Dataset") : (isFa ? "دیتاست اختصاصی (Private Dataset)" : "Private Dataset")}</span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {!storage.is_private
                              ? (isFa ? "دانلود مستقیم فوق‌سریع از طریق شبکه ابری Hugging Face CDN فعال است." : "Direct high-bandwidth CDN downloads from Hugging Face are active.")
                              : (isFa ? "استریم ایمن با ارسال هدرهای توکن از طریق سرور پنل." : "Secure proxy stream authenticated with user token.")}
                          </p>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <span className="text-xs font-bold text-slate-300">
                            {isFa ? "دیتاست عمومی" : "Public Dataset"}
                          </span>
                          <input
                            type="checkbox"
                            checked={!storage.is_private}
                            onChange={(e) => handleTogglePrivacy(storage.id, !e.target.checked)}
                            className="w-4 h-4 text-emerald-600 rounded border-slate-700 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* 3. TELEGRAM FORM */}
                  {storage.provider === "telegram" && (
                    <div className="space-y-4">
                      {/* Mode Selector */}
                      <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-400 dark:border-slate-800 w-full sm:w-fit">
                        <button
                          type="button"
                          onClick={() => handleCredentialChange(storage.id, "mode", "bot")}
                          className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            (storage.credentials.mode || "bot") === "bot"
                              ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                              : "text-slate-600 hover:text-slate-300"
                          }`}
                        >
                          {isFa ? "ربات تلگرام (Bot API)" : "Telegram Bot API"}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCredentialChange(storage.id, "mode", "user")}
                          className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            storage.credentials.mode === "user"
                              ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                              : "text-slate-600 hover:text-slate-300"
                          }`}
                        >
                          {isFa ? "اکانت شخصی (MTProto)" : "User Account (MTProto)"}
                        </button>
                      </div>

                      {(storage.credentials.mode || "bot") === "bot" ? (
                        <div className="space-y-4">
                          <p className="text-[10px] sm:text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2 sm:p-2.5 rounded-lg border border-amber-200 dark:border-amber-900 leading-relaxed font-medium">
                            {isFa 
                              ? "توجه: ربات‌های تلگرام به دلیل محدودیت‌های API امکان خواندن فایل‌های گذشته کانال یا گروه را ندارند. فقط فایل‌هایی که از طریق همین پنل آپلود شوند در لیست نمایش داده می‌شوند." 
                              : "Note: Telegram Bots cannot read chat history. Only files uploaded via this panel will be visible in your storage."}
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-300">
                                {isFa ? "توکن ربات تلگرام (Bot Token)" : "Telegram Bot Token"}
                              </label>
                            <input
                              type="text"
                              value={storage.credentials.botToken || ""}
                              onChange={(e) => handleCredentialChange(storage.id, "botToken", e.target.value)}
                              placeholder="123456789:ABCdefGhIJKlmNoPQRstuvWxyz"
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                              }`}
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-300">
                              {isFa ? "شناسه چت مقصد (Chat ID / Channel ID)" : "Chat ID / Channel ID"}
                            </label>
                            <input
                              type="text"
                              value={storage.credentials.chatId || ""}
                              onChange={(e) => handleCredentialChange(storage.id, "chatId", e.target.value)}
                              placeholder="-1001234567890"
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                              }`}
                            />
                          </div>
                        </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-300">
                                Telegram API ID <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                value={storage.credentials.apiId || ""}
                                onChange={(e) => handleCredentialChange(storage.id, "apiId", e.target.value)}
                                placeholder="12345678"
                                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                  isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                                }`}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-300">
                                Telegram API HASH <span className="text-red-500">*</span>
                              </label>
                              <div className="relative">
                                <input
                                  type={showSecrets["tgApiHash"] ? "text" : "password"}
                                  value={storage.credentials.apiHash || ""}
                                  onChange={(e) => handleCredentialChange(storage.id, "apiHash", e.target.value)}
                                  placeholder="0123456789abcdef0123456789abcdef"
                                  className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                    isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => toggleSecret("tgApiHash")}
                                  className="absolute right-3 top-3 text-slate-600 hover:text-slate-200 cursor-pointer"
                                >
                                  {showSecrets["tgApiHash"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>
                          </div>
                          
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-300">
                                Session String ({isFa ? "رشته سشن احراز هویت شده" : "Authenticated Session String"})
                              </label>
                              <div className="relative">
                                <input
                                  type={showSecrets["tgSession"] ? "text" : "password"}
                                  value={storage.credentials.sessionString || ""}
                                  onChange={(e) => handleCredentialChange(storage.id, "sessionString", e.target.value)}
                                  placeholder={isFa ? "با دکمه ورود زیر خودکار تولید می‌شود..." : "Auto-generated after logging in below..."}
                                  className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                    isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => toggleSecret("tgSession")}
                                  className="absolute right-3 top-3 text-slate-600 hover:text-slate-200 cursor-pointer"
                                >
                                  {showSecrets["tgSession"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <label className="text-xs font-bold text-slate-300">
                                  {isFa ? "شناسه چت / کانال مقصد (Target Chat / Channel ID)" : "Target Chat / Channel ID"}
                                </label>
                                <span className="text-[10px] text-sky-400 font-mono">
                                  {isFa ? "پیش‌فرض: me" : "Default: me"}
                                </span>
                              </div>
                              <input
                                type="text"
                                dir="ltr"
                                value={storage.credentials.chatId !== undefined ? storage.credentials.chatId : (storage.credentials.targetChat || "me")}
                                onChange={(e) => handleCredentialChange(storage.id, "chatId", e.target.value)}
                                placeholder={isFa ? "me یا شناسه عددی مانند 1001234567890- یا @channel" : "me or -1001234567890 or @channel"}
                                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                  isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                                }`}
                              />
                              <p className="text-[10px] text-slate-500 leading-relaxed">
                                {isFa
                                  ? "در صورت خالی بودن یا 'me'، در پیام‌های ذخیره‌شده آپلود می‌شود. برای کانال، آی‌دی عددی (مثلاً 1001234567890-) یا نام کاربری (@channel) را وارد کنید."
                                  : "Leave empty or set to 'me' for Saved Messages. For channels, enter numeric ID (e.g. -1001234567890) or @username."}
                              </p>
                            </div>
                          </div>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!storage.credentials.apiId || !storage.credentials.apiHash) {
                                  showToast(isFa ? "لطفاً ابتدا Telegram API ID و API HASH را در فیلدهای بالا وارد کنید." : "Please enter Telegram API ID and API HASH first.", "error");
                                  return;
                                }
                                setTgAuthData({
                                  phone: storage.credentials.phoneNumber || "",
                                  code: "",
                                  password: "",
                                  authKey: "",
                                  storageId: storage.id
                                });
                                setTgAuthStep("phone");
                                setTgAuthModalOpen(true);
                              }}
                              className="flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-sky-600/20 cursor-pointer"
                            >
                              <Smartphone className="w-4 h-4" />
                              <span>{isFa ? "ورود با شماره و تولید سشن" : "Login & Auto-Generate Session"}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. KOOFR (WEBDAV) FORM */}
                  {storage.provider === "koofr" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                            <span>{isFa ? "نام کاربری / ایمیل اکانت Koofr" : "Koofr Username (Email)"}</span>
                          </label>
                          <input
                            type="email"
                            dir="ltr"
                            value={storage.credentials.username || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "username", e.target.value)}
                            placeholder="you@example.com"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                            <span>{isFa ? "رمز عبور اپلیکیشن (App Password)" : "Koofr App Password"}</span>
                            <a
                              href="https://app.koofr.net/app/admin/account/passwords"
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <span>{isFa ? "دریافت رمز اپلیکیشن" : "Get App Password"}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </label>
                          <div className="relative">
                            <input
                              type={showSecrets[storage.id + "_koofr_pwd"] ? "text" : "password"}
                              dir="ltr"
                              value={storage.credentials.appPassword || storage.credentials.password || ""}
                              onChange={(e) => {
                                handleCredentialChange(storage.id, "appPassword", e.target.value);
                                handleCredentialChange(storage.id, "password", e.target.value);
                              }}
                              placeholder="xxxx-xxxx-xxxx-xxxx"
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                                isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecrets(p => ({ ...p, [storage.id + "_koofr_pwd"]: !p[storage.id + "_koofr_pwd"] }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-200"
                            >
                              {showSecrets[storage.id + "_koofr_pwd"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                            <span>{isFa ? "آدرس سرور WebDAV" : "WebDAV Endpoint URL"}</span>
                            <span className="text-[10px] text-slate-600 font-mono">Default: https://app.koofr.net/dav/Koofr</span>
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={storage.credentials.endpoint || "https://app.koofr.net/dav/Koofr"}
                            onChange={(e) => handleCredentialChange(storage.id, "endpoint", e.target.value)}
                            placeholder="https://app.koofr.net/dav/Koofr"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">
                            {isFa ? "مسیر پوشه در کوفر (اختیاری)" : "Target Folder Path (Optional)"}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={storage.credentials.subfolder || storage.credentials.folderPath || ""}
                            onChange={(e) => {
                              handleCredentialChange(storage.id, "subfolder", e.target.value);
                              handleCredentialChange(storage.id, "folderPath", e.target.value);
                            }}
                            placeholder="/Uploads"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 5. GOOGLE DRIVE FORM */}
                  {storage.provider === "gdrive" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Client ID</label>
                          <input
                            type="text"
                            value={storage.credentials.clientId || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "clientId", e.target.value)}
                            placeholder="xxxx.apps.googleusercontent.com"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Client Secret</label>
                          <input
                            type="password"
                            value={storage.credentials.clientSecret || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "clientSecret", e.target.value)}
                            placeholder="GOCSPX-xxxx"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Refresh Token</label>
                          <input
                            type="password"
                            value={storage.credentials.refreshToken || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "refreshToken", e.target.value)}
                            placeholder="1//04xxxx"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">
                            Folder ID <span className="text-[10px] text-slate-600 font-normal">({isFa ? "اختیاری - شناسه پوشه مقصد" : "Optional"})</span>
                          </label>
                          <input
                            type="text"
                            value={storage.credentials.folderId || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "folderId", e.target.value)}
                            placeholder="1AbCdEfGhIjKlMnOpQrStUv"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 6. BACKBLAZE B2 FORM */}
                  {storage.provider === "backblaze" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Key ID (applicationKeyId)</label>
                          <input
                            type="text"
                            value={storage.credentials.keyId || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "keyId", e.target.value)}
                            placeholder="004xxxx"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Application Key (secret)</label>
                          <input
                            type="password"
                            value={storage.credentials.appKey || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "appKey", e.target.value)}
                            placeholder="K004xxxx"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">Bucket Name</label>
                          <input
                            type="text"
                            value={storage.credentials.bucketName || ""}
                            onChange={(e) => handleCredentialChange(storage.id, "bucketName", e.target.value)}
                            placeholder="my-b2-bucket"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-300">S3 Endpoint</label>
                          <input
                            type="text"
                            value={storage.credentials.endpoint || "s3.us-west-004.backblazeb2.com"}
                            onChange={(e) => handleCredentialChange(storage.id, "endpoint", e.target.value)}
                            placeholder="s3.us-west-004.backblazeb2.com"
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                              isLight ? "bg-white border-slate-400 shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-blue-500"
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bottom Action Buttons (Disconnect / Connect & Save) */}
                  <div className="flex items-center justify-end gap-3 pt-2">
                    {(storage.isConnected || quota?.connected) ? (
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => handleDisconnectStorage(storage)}
                        className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 text-xs font-bold transition-all cursor-pointer shadow-sm hover:shadow-rose-500/10"
                        title={isFa ? "قطع اتصال این استوریج بدون حذف پیکربندی" : "Disconnect storage without deleting configuration"}
                      >
                        <X className="w-3.5 h-3.5 text-rose-400" />
                        <span>{isTesting ? (isFa ? "در حال قطع..." : "Disconnecting...") : (isFa ? "قطع اتصال استوریج" : "Disconnect Storage")}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => handleTestStorage(storage)}
                        className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          isLight
                            ? "bg-slate-100 border-slate-400 hover:bg-slate-200 text-black"
                            : "bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200"
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? "animate-spin text-emerald-400" : ""}`} />
                        <span>{isTesting ? (isFa ? "در حال تست..." : "Testing...") : (isFa ? "اتصال و تست" : "Connect & Test")}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSaveStorage(storage)}
                      className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md hover:shadow-emerald-500/20 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? (isFa ? "در حال ذخیره..." : "Saving...") : (isFa ? "ذخیره تغییرات" : "Save Changes")}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Manage Providers Modal */}
      {isProvidersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div
            className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden transition-all ${
              isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-900 border-slate-800 text-slate-100"
            }`}
            style={{ direction: isFa ? "rtl" : "ltr" }}
          >
            {/* Modal Header */}
            <div className={`p-4 border-b flex items-center justify-between ${
              isLight ? "border-slate-400 bg-slate-50" : "border-slate-800 bg-slate-950/60"
            }`}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">
                    {isFa ? "مدیریت سرویس‌های ابری (Manage Providers)" : "Manage Cloud Providers"}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {isFa ? "سرویس‌های مورد نیاز را فعال کنید تا تب و پوشه آن‌ها در پنل نمایش داده شود." : "Enable providers to show their tabs and folders in the panel."}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsProvidersModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-600 hover:text-slate-200 hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Providers List with Toggles */}
            <div className="p-4 space-y-2.5 max-h-[60vh] overflow-y-auto">
              {providersList.map(prov => {
                const isEnabled = enabledProviders.includes(prov.id);
                const isDefault = prov.id === "gdrive" || prov.id === "telegram" || prov.id === "huggingface";

                return (
                  <div
                    key={prov.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                      isEnabled
                        ? isLight
                          ? "bg-emerald-50/50 border-emerald-200"
                          : "bg-emerald-950/20 border-emerald-500/30"
                        : isLight
                        ? "bg-slate-50 border-slate-400 opacity-60"
                        : "bg-slate-950/40 border-slate-800 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 shadow-inner">
                        {prov.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {prov.label}
                          </span>
                          {isDefault && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-600">
                              {isFa ? "پیش‌فرض" : "Default"}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-600 truncate">
                          {prov.description}
                        </p>
                      </div>
                    </div>

                    {/* iOS Style Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggleProvider(prov.id)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        isEnabled ? "bg-emerald-500" : "bg-slate-700"
                      }`}
                      role="switch"
                      aria-checked={isEnabled}
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isEnabled ? (isFa ? "-translate-x-5" : "translate-x-5") : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex items-center justify-end ${
              isLight ? "border-slate-400 bg-slate-50" : "border-slate-800 bg-slate-950/60"
            }`}>
              <button
                onClick={() => setIsProvidersModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                {isFa ? "بستن و اعمال تغییرات" : "Done"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Telegram MTProto Interactive Auth Modal */}
      {tgAuthModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden transition-all ${
            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-900 border-slate-800 text-slate-100"
          }`}>
            {/* Modal Header */}
            <div className={`p-4 border-b flex items-center justify-between ${
              isLight ? "border-slate-400 bg-slate-50" : "border-slate-800/80 bg-slate-950/40"
            }`}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400">
                  <TelegramIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    {isFa ? "احراز هویت تعاملی تلگرام (MTProto Login)" : "Telegram MTProto Login"}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {tgAuthStep === "phone"
                      ? (isFa ? "مرحله ۱: ارسال کد تایید به حساب کاربری" : "Step 1: Send verification code")
                      : tgAuthStep === "code"
                      ? (isFa ? "مرحله ۲: ورود کد دریافتی" : "Step 2: Enter Telegram code")
                      : (isFa ? "مرحله ۳: رمز عبور دو مرحله‌ای (2FA)" : "Step 3: Two-Step Verification Password")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTgAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-600 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 space-y-4">
              {tgAuthStep === "phone" && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isFa
                      ? "شماره موبایل حساب تلگرام خود را با پیش‌شماره کشور (مثلاً 989123456789+) وارد کنید تا کد ورود تلگرام ارسال شود."
                      : "Enter your Telegram phone number with international country code (e.g. +1234567890) to receive an official login code."}
                  </p>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300">
                      {isFa ? "شماره موبایل تلگرام" : "Phone Number"}
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
                      <input
                        type="tel"
                        dir="ltr"
                        value={tgAuthData.phone}
                        onChange={(e) => setTgAuthData(prev => ({ ...prev, phone: e.target.value }))}
                        placeholder="+989123456789"
                        className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                          isLight ? "bg-white border-slate-400 shadow-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-sky-500"
                        }`}
                      />
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setTgAuthModalOpen(false)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        isLight ? "bg-white border-slate-400 shadow-sm hover:bg-slate-50 text-black" : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                      }`}
                    >
                      {isFa ? "انصراف" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      disabled={tgAuthLoading || !tgAuthData.phone}
                      onClick={handleTgAuthSendCode}
                      className="flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all shadow-md shadow-sky-600/20 cursor-pointer disabled:opacity-50"
                    >
                      {tgAuthLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>{isFa ? "در حال ارسال کد..." : "Sending Code..."}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>{isFa ? "ارسال کد ورود" : "Send Login Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {(tgAuthStep === "code" || tgAuthStep === "password") && (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-sky-300">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>{isFa ? `کد به شماره ${tgAuthData.phone} ارسال شد` : `Code sent to ${tgAuthData.phone}`}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTgAuthStep("phone")}
                      className="text-[11px] text-sky-400 hover:underline font-semibold cursor-pointer"
                    >
                      {isFa ? "تغییر شماره" : "Change"}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300">
                      {isFa ? "کد تایید ۵ رقمی تلگرام" : "Verification Code"}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={tgAuthData.code}
                      onChange={(e) => setTgAuthData(prev => ({ ...prev, code: e.target.value }))}
                      placeholder="12345"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-center font-mono text-base tracking-widest transition-all ${
                        isLight ? "bg-white border-slate-400 shadow-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-sky-500"
                      }`}
                    />
                  </div>

                  {tgAuthStep === "password" && (
                    <div className="space-y-1.5 pt-1 animate-fade-in">
                      <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{isFa ? "رمز عبور تایید دومرحله‌ای تلگرام (2FA Password)" : "2FA Password (Two-Step Verification)"}</span>
                      </label>
                      <input
                        type="password"
                        value={tgAuthData.password}
                        onChange={(e) => setTgAuthData(prev => ({ ...prev, password: e.target.value }))}
                        placeholder="••••••••"
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono transition-all ${
                          isLight ? "bg-white border-slate-400 shadow-sm focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 text-black" : "bg-slate-950/60 border-slate-800 text-slate-100 focus:border-amber-500"
                        }`}
                      />
                    </div>
                  )}

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setTgAuthModalOpen(false)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        isLight ? "bg-white border-slate-400 shadow-sm hover:bg-slate-50 text-black" : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                      }`}
                    >
                      {isFa ? "انصراف" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      disabled={tgAuthLoading || !tgAuthData.code}
                      onClick={handleTgAuthVerifyCode}
                      className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
                    >
                      {tgAuthLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>{isFa ? "در حال اعتبارسنجی..." : "Verifying..."}</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{isFa ? "تایید و تولید سشن" : "Verify & Save Session"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Delete Storage Confirmation Modal */}
      {storageToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in" style={{ direction: isFa ? "rtl" : "ltr" }}>
          <div className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl transition-all ${
            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-900 border-slate-800 text-slate-100"
          }`}>
            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold">
                  {isFa ? "حذف اکانت ذخیره‌سازی ابری" : "Delete Storage Instance"}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isFa ? "آیا از حذف این حساب اطمینان دارید؟" : "Are you sure you want to remove this storage?"}
                </p>
              </div>
            </div>

            <div className={`p-3.5 rounded-xl border mb-5 ${
              isLight ? "bg-slate-50 border-slate-400 text-black" : "bg-slate-950/60 border-slate-800 text-slate-300"
            }`}>
              <div className="text-xs font-semibold">
                <span className="text-slate-600">{isFa ? "عنوان اکانت: " : "Storage Label: "}</span>
                <span className="font-mono text-emerald-400 font-bold">{storageToDelete.label}</span>
              </div>
              <p className="text-[11px] text-rose-400/90 mt-1.5 leading-relaxed">
                {isFa
                  ? "توجه: این عمل اطلاعات اتصال را از دیتابیس لوکال SQLite پاک می‌کند (فایل‌های آپلود شده روی سرور ابری باقی می‌مانند)."
                  : "Note: This deletes credentials from the local SQLite database. Uploaded files remain on the cloud."}
              </p>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeletingStorage}
                onClick={() => setStorageToDelete(null)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  isLight ? "bg-white border-slate-400 shadow-sm hover:bg-slate-50 text-black" : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                }`}
              >
                {isFa ? "انصراف" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={isDeletingStorage}
                onClick={confirmDeleteStorage}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50"
              >
                {isDeletingStorage ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{isFa ? "در حال حذف..." : "Deleting..."}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isFa ? "حذف دائم اکانت" : "Confirm Delete"}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
