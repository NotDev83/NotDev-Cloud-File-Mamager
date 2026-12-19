import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { StorageInstance } from "../types";
import { apiFetch } from "../utils/authSession";

export interface TgAuthData {
  phone: string;
  code: string;
  password: string;
  authKey: string;
  storageId: string;
}

interface StorageContextType {
  storages: StorageInstance[];
  setStorages: React.Dispatch<React.SetStateAction<StorageInstance[]>>;
  enabledProviders: string[];
  setEnabledProviders: React.Dispatch<React.SetStateAction<string[]>>;
  isLoading: boolean;
  refreshStorages: () => Promise<void>;
  updateStorageLocal: (id: string, updates: Partial<StorageInstance>) => void;
  // MTProto authentication state persistence across tabs
  tgAuthModalOpen: boolean;
  setTgAuthModalOpen: (open: boolean) => void;
  tgAuthStep: "phone" | "code" | "password";
  setTgAuthStep: (step: "phone" | "code" | "password") => void;
  tgAuthData: TgAuthData;
  setTgAuthData: React.Dispatch<React.SetStateAction<TgAuthData>>;
  // Settings tab persistence
  settingsActiveTab: "general" | "host" | "cloud";
  setSettingsActiveTab: (tab: "general" | "host" | "cloud") => void;
}

const StorageContext = createContext<StorageContextType | undefined>(undefined);

export const StorageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [storages, setStorages] = useState<StorageInstance[]>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_storages");
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return [];
  });

  const [enabledProviders, setEnabledProviders] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_enabled_providers");
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return ["gdrive", "telegram", "huggingface"];
  });

  const [isLoading, setIsLoading] = useState(false);

  // Settings active tab persistence
  const [settingsActiveTab, setSettingsActiveTabState] = useState<"general" | "host" | "cloud">(() => {
    try {
      const saved = localStorage.getItem("settings_active_tab");
      if (saved === "general" || saved === "host" || saved === "cloud") return saved;
    } catch (e) {}
    return "general";
  });

  const setSettingsActiveTab = useCallback((tab: "general" | "host" | "cloud") => {
    setSettingsActiveTabState(tab);
    try {
      localStorage.setItem("settings_active_tab", tab);
    } catch (e) {}
  }, []);

  // MTProto session auth persistence across tabs
  const [tgAuthModalOpen, setTgAuthModalOpenState] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("tgAuthModalOpen") === "true";
    } catch (e) {}
    return false;
  });

  const setTgAuthModalOpen = useCallback((open: boolean) => {
    setTgAuthModalOpenState(open);
    try {
      sessionStorage.setItem("tgAuthModalOpen", String(open));
    } catch (e) {}
  }, []);

  const [tgAuthStep, setTgAuthStepState] = useState<"phone" | "code" | "password">(() => {
    try {
      const saved = sessionStorage.getItem("tgAuthStep");
      if (saved === "phone" || saved === "code" || saved === "password") return saved;
    } catch (e) {}
    return "phone";
  });

  const setTgAuthStep = useCallback((step: "phone" | "code" | "password") => {
    setTgAuthStepState(step);
    try {
      sessionStorage.setItem("tgAuthStep", step);
    } catch (e) {}
  }, []);

  const [tgAuthData, setTgAuthDataState] = useState<TgAuthData>(() => {
    try {
      const saved = sessionStorage.getItem("tgAuthData");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return { phone: "", code: "", password: "", authKey: "", storageId: "" };
  });

  const setTgAuthData: React.Dispatch<React.SetStateAction<TgAuthData>> = useCallback((action) => {
    setTgAuthDataState((prev) => {
      const next = typeof action === "function" ? action(prev) : action;
      try {
        sessionStorage.setItem("tgAuthData", JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  }, []);

  // Sync storages from backend
  const refreshStorages = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sRes, pRes] = await Promise.all([
        apiFetch("/api/storages"),
        apiFetch("/api/system/enabled-providers")
      ]);

      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.success && Array.isArray(sData.storages)) {
          setStorages(sData.storages);
          localStorage.setItem("fm_cached_storages", JSON.stringify(sData.storages));
          (window as any).appConfig = { ...(window as any).appConfig, activeStorages: sData.storages };
          window.dispatchEvent(new CustomEvent("storages-updated", { detail: { storages: sData.storages } }));
        }
      }

      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData.success && Array.isArray(pData.enabledProviders)) {
          setEnabledProviders(pData.enabledProviders);
          localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(pData.enabledProviders));
          (window as any).appConfig = { ...(window as any).appConfig, enabledProviders: pData.enabledProviders };
          window.dispatchEvent(new CustomEvent("providers-updated", { detail: { enabledProviders: pData.enabledProviders } }));
        }
      }
    } catch (err) {
      console.error("[StorageContext] Failed to sync storages:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Update a single storage in local state immediately (optimistic update)
  const updateStorageLocal = useCallback((id: string, updates: Partial<StorageInstance>) => {
    setStorages((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, ...updates } : s));
      localStorage.setItem("fm_cached_storages", JSON.stringify(updated));
      return updated;
    });
  }, []);

  useEffect(() => {
    refreshStorages();
  }, [refreshStorages]);

  return (
    <StorageContext.Provider
      value={{
        storages,
        setStorages,
        enabledProviders,
        setEnabledProviders,
        isLoading,
        refreshStorages,
        updateStorageLocal,
        tgAuthModalOpen,
        setTgAuthModalOpen,
        tgAuthStep,
        setTgAuthStep,
        tgAuthData,
        setTgAuthData,
        settingsActiveTab,
        setSettingsActiveTab
      }}
    >
      {children}
    </StorageContext.Provider>
  );
};

export const useStorage = () => {
  const context = useContext(StorageContext);
  if (!context) {
    throw new Error("useStorage must be used within a StorageProvider");
  }
  return context;
};
