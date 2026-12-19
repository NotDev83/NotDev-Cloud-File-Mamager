import { motion } from "motion/react";
import React, { useState, useRef } from "react";
import { apiFetch } from "../utils/authSession";
import {
  Folder,
  File,
  Search,
  Grid,
  List,
  Star,
  Trash2,
  Edit,
  Download,
  FolderPlus,
  ChevronRight,
  ChevronDown, ChevronUp,
  Scissors,
  UploadCloud,
  FileText,
  Video,
  Music,
  Image,
  RefreshCw,
  Archive,
  MoreVertical,
  HelpCircle,
  Clock,
  Eye,
  XCircle,
  CheckCircle2,
  AlertCircle,
  X,
  Cloud,
  Database,
  Send,
  HardDrive,
  Link
} from "lucide-react";
import { FileItem, FolderItem, ViewLayout, StorageTarget } from "../types";
import { translations } from "../translations";
import { GoogleDriveIcon, TelegramIcon, BackblazeB2Icon, KoofrIcon, HuggingFaceIcon, GitHubIcon, LocalServerIcon } from "./DestinationStorageSelector";
import PreviewModal from "./PreviewModal";

interface FileManagerProps {
  files: FileItem[];
  folders: FolderItem[];
  currentFolderId: string | null;
  setCurrentFolderId: (id: string | null) => void;
  onRefresh: () => void;
  onOpenMoveModal: (ids: string[], type: "file" | "folder") => void;
  favoritesOnly?: boolean;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
}

export default function FileManager({
  files,
  folders,
  currentFolderId,
  setCurrentFolderId,
  onRefresh,
  onOpenMoveModal,
  favoritesOnly = false,
  currentLang = "fa",
  currentTheme = "dark"
}: FileManagerProps) {
  const [layout, setLayout] = useState<ViewLayout>("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [isFoldersOpen, setIsFoldersOpen] = useState(true);
  const [isFilesOpen, setIsFilesOpen] = useState(true);
  
  const [sortField, setSortField] = useState<"name" | "date" | "size">("name");
  const [sortAsc, setSortAsc] = useState(true);
  
  // Folder Creation States
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderColor, setNewFolderColor] = useState("blue");

  // Rename States
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localFolders, setLocalFolders] = useState<FolderItem[]>(folders);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  
  React.useEffect(() => {
    setLocalFolders(folders);
  }, [folders]);

  const [editingType, setEditingType] = useState<"file" | "folder">("file");
  const [editingName, setEditingName] = useState("");
  const [infoModalMessage, setInfoModalMessage] = useState<string | null>(null);

  // Upload States
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState("");
  const [uploadStatus, setUploadStatus] = useState<"uploading" | "completed" | "error" | "aborted" | null>(null);
  const [uploadStats, setUploadStats] = useState<{ loaded: number, total: number, speed: number } | null>(null);
  const uploadStartTimeRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Active Menu State (Dropdown list)
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  React.useEffect(() => {
    const closeMenu = () => setActiveMenuId(null);
    document.addEventListener("pointerdown", closeMenu);
    return () => document.removeEventListener("pointerdown", closeMenu);
  }, []);

  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{isOpen: boolean, id: string, type: "file" | "folder"} | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";

  // Format Bytes
  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  const getStorageBadge = (target?: StorageTarget) => {
    const t = target || "local";
    switch (t) {
      case "telegram":
        return {
          label: isFa ? "تلگرام" : "Telegram",
          short: "Telegram",
          icon: <TelegramIcon className="w-3.5 h-3.5" />
        };
      case "gdrive":
        return {
          label: isFa ? "گوگل درایو" : "Google Drive",
          short: "Google Drive",
          icon: <GoogleDriveIcon className="w-3.5 h-3.5" />
        };
      case "backblaze":
        return {
          label: isFa ? "بک‌بلیز" : "Backblaze B2",
          short: "Backblaze B2",
          icon: <BackblazeB2Icon className="w-3.5 h-3.5" />
        };
      case "koofr":
        return {
          label: isFa ? "کوفر" : "Koofr",
          short: "Koofr",
          icon: <KoofrIcon className="w-3.5 h-3.5" />
        };
      case "huggingface":
        return {
          label: isFa ? "هاگینگ فیس" : "Hugging Face",
          short: "Hugging Face",
          icon: <HuggingFaceIcon className="w-3.5 h-3.5" />
        };
      case "github":
        return {
          label: isFa ? "گیت‌هاب ریلیز" : "GitHub Release",
          short: "GitHub",
          icon: <GitHubIcon className="w-3.5 h-3.5" />
        };
      case "local":
      default:
        return {
          label: isFa ? "حافظه محلی" : "Local Storage",
          short: "Local",
          icon: <LocalServerIcon className="w-3.5 h-3.5" />
        };
    }
  };

  // Enabled Providers State for Virtual Folders (Synchronously initialized from cache)
  const [enabledProviders, setEnabledProviders] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_enabled_providers");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    if (typeof window !== "undefined" && (window as any).appConfig?.enabledProviders) {
      return (window as any).appConfig.enabledProviders;
    }
    return ["gdrive", "telegram", "huggingface"];
  });

  const [configuredProviders, setConfiguredProviders] = useState<string[] | null>(() => {
    try {
      const cached = localStorage.getItem("fm_cached_storage_providers");
      const parsed = cached ? JSON.parse(cached) : null;
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });

  const [copiedFileId, setCopiedFileId] = useState<string | null>(null);

  const isPublicFile = (file: FileItem): boolean => {
    if (file.is_private === true || (file as any).isPrivate === true) return false;
    const prov = (file.storage_provider || file.storageTarget || "").toLowerCase();
    if (["gdrive", "telegram", "local", "backblaze"].includes(prov)) return false;
    const link = file.direct_url || file.directDownloadUrl || file.downloadUrl;
    return Boolean(link && link.startsWith("https://"));
  };

  const handleCopyDirectLink = async (e: React.MouseEvent, file: FileItem) => {
    e.stopPropagation();
    let link = file.direct_url || file.directDownloadUrl || file.downloadUrl;
    if (!link.startsWith("http://") && !link.startsWith("https://")) {
      link = `${window.location.origin}${link}`;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopiedFileId(file.id);
      setTimeout(() => setCopiedFileId(null), 2000);
      setInfoModalMessage(isFa ? "لینک مستقیم دانلود کپی شد!" : "Direct download link copied to clipboard!");
    } catch (err) {
      console.error("Clipboard copy error:", err);
    }
  };

  React.useEffect(() => {
    apiFetch("/api/system/enabled-providers")
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.enabledProviders)) {
          setEnabledProviders(data.enabledProviders);
          localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(data.enabledProviders));
          (window as any).appConfig = { ...(window as any).appConfig, enabledProviders: data.enabledProviders };
        }
      })
      .catch(console.error);

    const handleProvidersUpdated = (e: any) => {
      if (e.detail?.enabledProviders && Array.isArray(e.detail.enabledProviders)) {
        setEnabledProviders(e.detail.enabledProviders);
        localStorage.setItem("fm_cached_enabled_providers", JSON.stringify(e.detail.enabledProviders));
      }
    };
    window.addEventListener("providers-updated", handleProvidersUpdated);
    return () => window.removeEventListener("providers-updated", handleProvidersUpdated);
  }, []);

  // Only show provider shortcuts when an account exists in Settings.
  React.useEffect(() => {
    const refreshConfiguredProviders = async () => {
      try {
        const response = await apiFetch("/api/storages");
        const data = await response.json();
        if (response.ok && data.success && Array.isArray(data.storages)) {
          const providers: string[] = Array.from(new Set<string>(
            data.storages
              .filter((storage: any) => storage && typeof storage.provider === "string")
              .map((storage: any) => storage.provider as string)
          ));
          setConfiguredProviders(providers);
          localStorage.setItem("fm_cached_storage_providers", JSON.stringify(providers));
        }
      } catch (error) {
        console.error("Failed to load configured storage providers:", error);
        setConfiguredProviders(previous => previous ?? []);
      }
    };

    refreshConfiguredProviders();
    window.addEventListener("refresh-folders", refreshConfiguredProviders);
    return () => window.removeEventListener("refresh-folders", refreshConfiguredProviders);
  }, []);

  // Local Sync State
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [localSyncStatusMsg, setLocalSyncStatusMsg] = useState<string | null>(null);

  const handleSyncLocal = async () => {
    setIsSyncingLocal(true);
    setLocalSyncStatusMsg(isFa ? "در حال همگام‌سازی فایل‌های لوکال و فضای ابری..." : "Syncing local & cloud files...");
    try {
      await apiFetch("/api/files/cloud/sync?service=all", { method: "POST" });
      await onRefresh();
      setLocalSyncStatusMsg(isFa ? "همگام‌سازی لوکال و کلادها انجام شد." : "Local & cloud sync completed.");
    } catch (err) {
      console.error("Local sync error:", err);
      setLocalSyncStatusMsg(isFa ? "خطا در همگام‌سازی" : "Sync failed");
    } finally {
      setIsSyncingLocal(false);
      setTimeout(() => {
        setLocalSyncStatusMsg(null);
      }, 3500);
    }
  };

  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);
  const [syncStatusType, setSyncStatusType] = useState<"success" | "error" | "not_connected" | null>(null);
  const lastAutoSyncedFolderRef = React.useRef<string | null>(null);

  const triggerLiveSync = async (service: string) => {
    setIsSyncingCloud(true);
    setSyncStatusType(null);
    setSyncStatusMsg(isFa ? "در حال بررسی اتصال و سینک زنده..." : "Checking connection & syncing...");
    try {
      const res = await apiFetch(`/api/files/cloud/sync?service=${service}`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setSyncStatusType("success");
        setSyncStatusMsg(isFa ? "سینک زنده با موفقیت انجام شد." : "Live sync completed successfully.");
        await onRefresh();
      } else {
        if (data.errorType === "not_connected" || data.isConnected === false) {
          setSyncStatusType("not_connected");
          setSyncStatusMsg(isFa ? "سرویس ابری متصل نیست (Storage is not Connected)" : "Storage is not Connected");
        } else {
          setSyncStatusType("error");
          const errorDetail = data.message || (isFa ? "خطا در دریافت اطلاعات" : "Error fetching remote data");
          setSyncStatusMsg(errorDetail.startsWith("Sync Failed") ? errorDetail : `Sync Failed: ${errorDetail}`);
        }
      }
    } catch (err: any) {
      console.error("Live sync failed:", err);
      setSyncStatusType("error");
      setSyncStatusMsg(`Sync Failed: ${err?.message || (isFa ? "خطا در ارتباط با سرور" : "Network error")}`);
    } finally {
      setIsSyncingCloud(false);
      setTimeout(() => {
        setSyncStatusMsg(null);
        setSyncStatusType(null);
      }, 5000);
    }
  };

  // Trigger live sync on entering a virtual cloud folder (once per entry, even if folders hydrate after mount)
  React.useEffect(() => {
    if (!currentFolderId) {
      lastAutoSyncedFolderRef.current = null;
      setSyncStatusMsg(null);
      setSyncStatusType(null);
      return;
    }
    const currentVirtual = folders?.find((v) => v.id === currentFolderId);
    if (currentVirtual && currentVirtual.cloudService) {
      if (lastAutoSyncedFolderRef.current !== currentFolderId) {
        lastAutoSyncedFolderRef.current = currentFolderId;
        triggerLiveSync(currentVirtual.cloudService);
      }
    } else if (folders && folders.length > 0) {
      lastAutoSyncedFolderRef.current = null;
      setSyncStatusMsg(null);
      setSyncStatusType(null);
    }
  }, [currentFolderId, folders]);

  // Get current active items
  const currentFolders = React.useMemo(() => {
    if (favoritesOnly) {
      return []; // Favorites list does not render folders directly
    }
    let list: FolderItem[] = [];
    if (currentFolderId === null) {
      // In Root folder: Show the virtual cloud folders first, then any custom user-created root folders
      const rootFolders = folders?.filter((f) => !f.parentId || f.parentId === "null" || f.parentId === "root" || f.parentId === "") || [];
      list = rootFolders.filter((folder) => {
        if (!folder.id.startsWith("provider-")) return true;
        return Boolean(folder.cloudService && configuredProviders?.includes(folder.cloudService));
      });
    } else {
      // Inside a subfolder or cloud virtual folder
      list = folders?.filter((f) => {
        
        return f.parentId === currentFolderId;
      });
    }

    // De-duplicate any folders sharing the same ID in the current view
    const seenIds = new Set<string>();
    const deduplicated: FolderItem[] = [];
    for (const f of list) {
      if (!seenIds.has(f.id)) {
        seenIds.add(f.id);
        deduplicated.push(f);
      }
    }
    list = deduplicated;

    if (searchQuery.trim()) {
      list = list.filter((f) => f.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }
    list.sort((a, b) => {
      // Fixed left-to-right order for cloud shortcuts on the home screen.
      if (currentFolderId === null) {
        const providerOrder = ["gdrive", "telegram", "huggingface", "backblaze", "koofr", "github"];
        const aIsProvider = a.id.startsWith("provider-");
        const bIsProvider = b.id.startsWith("provider-");
        if (aIsProvider !== bIsProvider) return aIsProvider ? -1 : 1;
        if (aIsProvider && bIsProvider) {
          const aIndex = providerOrder.indexOf(a.cloudService || "");
          const bIndex = providerOrder.indexOf(b.cloudService || "");
          return (aIndex < 0 ? providerOrder.length : aIndex) - (bIndex < 0 ? providerOrder.length : bIndex);
        }
      }

      let cmp = 0;
      if (sortField === "name") {
        cmp = (a.name || "").localeCompare(b.name || "");
      } else if (sortField === "date") {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      } else if (sortField === "size") {
        cmp = 0; // Folders don't have size
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [folders, currentFolderId, searchQuery, favoritesOnly, sortField, sortAsc, configuredProviders]);

  const currentFiles = React.useMemo(() => {
    let list = files || [];
    if (favoritesOnly) {
      const starredIds = JSON.parse(localStorage.getItem("starred_files") || "[]") as string[];
      list = files?.filter((f) => f.isFavorite || starredIds.includes(f.id));
    } else if (currentFolderId === null) {
      // In Root folder: Show local files placed at root level
      list = files?.filter((f) => {
        if (f.parentId && f.parentId !== "null" && f.parentId !== "root") return false;
        const prov = (f.storage_provider || f.storageTarget || "").toLowerCase();
        const fp = (f.filePath || "").toLowerCase();
        const isCloud = (
          prov.includes("github") || prov.includes("gdrive") || prov.includes("telegram") ||
          prov.includes("backblaze") || prov.includes("koofr") || prov.includes("huggingface") ||
          fp.startsWith("cloud://") || fp.startsWith("gdrive://") || fp.startsWith("telegram://") ||
          fp.startsWith("b2://") || fp.startsWith("koofr://") || fp.includes("github.com") || fp.includes("huggingface.co") || fp.includes("koofr.net")
        );
        return !isCloud;
      });
    } else {
      list = files?.filter((f) => f.parentId === currentFolderId);
    }
    if (searchQuery.trim()) {
      list = list.filter((f) => f.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") {
        cmp = (a.name || "").localeCompare(b.name || "");
      } else if (sortField === "date") {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      } else if (sortField === "size") {
        cmp = (a.size || 0) - (b.size || 0);
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [files, currentFolderId, searchQuery, favoritesOnly, sortField, sortAsc]);

  // Folder breadcrumb trail with full recursive hierarchy
  const breadcrumbs = React.useMemo(() => {
    if (!currentFolderId) return [];
    
    // Combine virtual cloud folders with database folders so parents like "cloud-folder-gdrive" are resolvable!
    const allKnownFolders = folders || [];
    
    const trail: FolderItem[] = [];
    let current = allKnownFolders.find((f) => f.id === currentFolderId);
    const visited = new Set<string>();
    
    while (current) {
      if (visited.has(current.id)) {
        console.warn("[Breadcrumbs] Loop detected in folder hierarchy for id:", current.id);
        break;
      }
      visited.add(current.id);
      trail.unshift(current);
      
      const parentIdToFind = current.parentId;
      if (!parentIdToFind || parentIdToFind === "null") {
        break;
      }
      current = allKnownFolders.find((f) => f.id === parentIdToFind);
    }
    return trail;
  }, [folders, currentFolderId]);

  // Handle local file upload
  const handleFileUpload = async (file: File) => {
    setUploadingName(file.name);
    setUploadProgress(0);
    setUploadStatus("uploading");
    setUploadStats({ loaded: 0, total: file.size, speed: 0 });
    uploadStartTimeRef.current = Date.now();
    const formData = new FormData();
    formData.append("file", file);
    formData.append("parentId", currentFolderId || "null");

    // Context-aware target storage id detection
    if (currentFolderId) {
      const activeFolder = folders?.find(f => f.id === currentFolderId);
      if (activeFolder && (activeFolder as any).storageId) {
        formData.append("storageId", (activeFolder as any).storageId);
      } else if (currentFolderId.startsWith("instance-folder-")) {
        formData.append("storageId", currentFolderId.replace("instance-folder-", ""));
      } else if (currentFolderId.startsWith("storage_")) {
        formData.append("storageId", currentFolderId);
      }
    }

    try {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open("POST", "/api/files/upload", true);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          setUploadProgress(pct);
          const timeElapsed = (Date.now() - uploadStartTimeRef.current) / 1000;
          const speed = timeElapsed > 0 ? e.loaded / timeElapsed : 0;
          setUploadStats({ loaded: e.loaded, total: e.total, speed });
        }
      };

      xhr.onload = () => {
        if (xhr.status === 200) {
          onRefresh();
          setUploadStatus("completed");
          setUploadProgress(100);
        } else {
          setUploadStatus("error");
          alert(isFa ? "خطا در آپلود فایل" : "Error uploading file");
        }
        xhrRef.current = null;
      };

      xhr.onerror = () => {
        setUploadStatus("error");
        alert(isFa ? "آپلود با خطا مواجه شد." : "Upload failed.");
        xhrRef.current = null;
      };
      
      xhr.onabort = () => {
        setUploadStatus("aborted");
        xhrRef.current = null;
      }

      xhr.send(formData);
    } catch (e) {
      console.error(e);
      setUploadStatus("error");
      xhrRef.current = null;
    }
  };

  const abortLocalUpload = () => {
    if (xhrRef.current) {
      xhrRef.current.abort();
    } else {
      setUploadProgress(null);
      setUploadStatus(null);
      setUploadingName("");
    }
  };


  const onFileSelectChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
    }
  };

  // Drag and Drop Handles
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) {
      setIsDragOver(true);
    }
  };

  const onDragLeave = () => {
    setIsDragOver(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  // File Drag to Folder Handles
    const handleFolderDragEnter = (e: React.DragEvent, targetId: string) => {
    if (!draggedFolderId || draggedFolderId === targetId) return;
    
    setLocalFolders(prev => {
      const copy = [...prev];
      const draggedIndex = copy.findIndex(f => f.id === draggedFolderId);
      const targetIndex = copy.findIndex(f => f.id === targetId);
      
      if (draggedIndex === -1 || targetIndex === -1) return prev;
      
      // Swap or move? Move is better for order
      const item = copy.splice(draggedIndex, 1)[0];
      copy.splice(targetIndex, 0, item);
      return copy;
    });
  };
  
  const handleFolderReorderDrop = async () => {
    if (!draggedFolderId) return;
    setDraggedFolderId(null);
    try {
      const folderIds = localFolders.map(f => f.id);
      const res = await apiFetch("/api/folders/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderIds }),
      });
      const data = await res.json();
      if (data.success) {
        onRefresh();
      }
    } catch (err) {}
  };

  const handleItemDragStart = (e: React.DragEvent, id: string, type: "file" | "folder") => {
    e.dataTransfer.setData("application/x-file-id", id);
    e.dataTransfer.setData("application/x-file-type", type);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleFolderDragOver = (e: any, targetId: string) => {
    e.preventDefault();
    e.stopPropagation(); 
    e.dataTransfer.dropEffect = "move"; // Removes the '+' icon

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    // Define a center drop zone (e.g., middle 60% of the box)
    const isCenter = x > rect.width * 0.2 && x < rect.width * 0.8 && y > rect.height * 0.2 && y < rect.height * 0.8;
    
    if (isCenter) {
      // Highlight for "drop into"
      e.currentTarget.classList.add("ring-2", "ring-blue-500", "scale-105");
    } else {
      // Remove highlight, trigger reorder
      e.currentTarget.classList.remove("ring-2", "ring-blue-500", "scale-105");
      
      if (draggedFolderId && draggedFolderId !== targetId) {
        setLocalFolders(prev => {
          const copy = [...prev];
          const draggedIndex = copy.findIndex(f => f.id === draggedFolderId);
          const targetIndex = copy.findIndex(f => f.id === targetId);
          if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) return prev;
          
          const item = copy.splice(draggedIndex, 1)[0];
          copy.splice(targetIndex, 0, item);
          return copy;
        });
      }
    }
  };

  const handleFolderDragLeave = (e: React.DragEvent) => {
    e.currentTarget.classList.remove("ring-2", "ring-blue-500", "scale-105");
  };

  const handleFolderDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.remove("ring-2", "ring-blue-500", "scale-105");
    
    const itemId = e.dataTransfer.getData("application/x-file-id");
    const itemType = e.dataTransfer.getData("application/x-file-type");
    
    if (itemId && itemType) {
      if (itemId === targetFolderId) return;
      try {
        const res = await apiFetch("/api/files/move", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemIds: [itemId], targetFolderId: targetFolderId, type: itemType }),
        });
        const data = await res.json();
        if (data.success) {
          onRefresh();
        } else {
          alert(data.message || "Failed to move");
        }
      } catch (err) {
        console.error(err);
      }
    } else if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      // Local file drop onto a folder
      // Not implemented for specific folder upload yet, but can be added.
      // For now just pass it up or ignore
    }
  };

  // Create folder API
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;

    try {
      const response = await apiFetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFolderName.trim(),
          parentId: currentFolderId,
          color: newFolderColor
        })
      });
      const data = await response.json();
      if (data.success) {
        setNewFolderName("");
        setIsCreatingFolder(false);
        onRefresh();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Delete Action
  const requestDelete = (id: string, type: "file" | "folder") => {
    setDeleteConfirm({ isOpen: true, id, type });
    setActiveMenuId(null);
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    const { id, type } = deleteConfirm;
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const response = await apiFetch("/api/files/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, type })
      });
      const data = await response.json();
      if (data.success) {
        onRefresh();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsDeleting(false);
      setDeleteConfirm(null);
    }
  };

  // Start renaming
  const startRename = (id: string, currentName: string, type: "file" | "folder") => {
    setEditingId(id);
    setEditingType(type);
    setEditingName(currentName);
    setActiveMenuId(null);
  };

  // Save renamed item
  const saveRename = async () => {
    if (!editingName.trim() || !editingId) return;
    try {
      const response = await apiFetch("/api/files/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          type: editingType,
          newName: editingName.trim()
        })
      });
      const data = await response.json();
      if (data.success) {
        setEditingId(null);
        onRefresh();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Toggle favorite file item
  const toggleFavorite = async (file: FileItem) => {
    try {
      const starredIds = JSON.parse(localStorage.getItem("starred_files") || "[]") as string[];
      if (starredIds.includes(file.id)) {
        const index = starredIds.indexOf(file.id);
        starredIds.splice(index, 1);
      } else {
        starredIds.push(file.id);
      }
      localStorage.setItem("starred_files", JSON.stringify(starredIds));
      onRefresh();
    } catch (e) {
      console.error(e);
    }
  };

  const isStarred = (fileId: string) => {
    const starredIds = JSON.parse(localStorage.getItem("starred_files") || "[]") as string[];
    return starredIds.includes(fileId);
  };

  const processedFiles = React.useMemo(() => {
    return currentFiles.map(f => ({
      ...f,
      isFavorite: f.isFavorite || isStarred(f.id)
    }));
  }, [currentFiles]);

  const getFileIcon = (type: string) => {
    switch (type) {
      case "pdf":
        return <FileText className="w-5 h-5 text-red-500" />;
      case "document":
        return <FileText className="w-5 h-5 text-blue-600" />;
      case "text":
        return <FileText className="w-5 h-5 text-slate-600" />;
      case "video":
        return <Video className="w-5 h-5 text-indigo-500" />;
      case "audio":
        return <Music className="w-5 h-5 text-amber-500" />;
      case "image":
        return <Image className="w-5 h-5 text-emerald-500" />;
      case "archive":
        return <Archive className="w-5 h-5 text-orange-500" />;
      default:
        return <File className="w-5 h-5 text-slate-500" />;
    }
  };

  const getFolderColorClass = (color?: string) => {
    switch (color) {
      case "blue": return "text-blue-500 bg-blue-50 border-blue-100";
      case "red": return "text-red-500 bg-red-50 border-red-100";
      case "emerald": return "text-emerald-500 bg-emerald-50 border-emerald-100";
      case "amber": return "text-amber-500 bg-amber-50 border-amber-100";
      case "violet": return "text-violet-500 bg-violet-50 border-violet-100";
      default: return "text-slate-500 bg-slate-50 border-slate-100";
    }
  };

  const getDisplayType = (file: FileItem) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext) return ext.toUpperCase();
    return file.type.toUpperCase();
  };

  return (
    <div className="space-y-6" style={{ direction: isFa ? "rtl" : "ltr" }}>
      {/* MOBILE-ONLY HEADER FOR FAVORITES & MY FILES */}
      <div className="block md:hidden space-y-3">
        {favoritesOnly ? (
          /* Favorites Mobile Header: Title with Search box beside it */
          <div className={`border p-3 rounded-2xl flex items-center gap-2.5 shadow-sm transition-colors ${
            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800"
          }`}>
            <div className="flex items-center gap-2 shrink-0">
              <div className={`p-1.5 rounded-lg border ${
                isLight ? "bg-amber-50 border-amber-200 text-amber-500" : "bg-amber-500/20 border-amber-500/30 text-amber-400"
              }`}>
                <Star className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold whitespace-nowrap">
                {isFa ? "علاقه‌مندی‌ها" : "Favorites"}
              </span>
            </div>

            {/* Search Input inline beside title */}
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                dir="auto"
                className={`w-full border rounded-xl py-1.5 text-[11px] text-start focus:outline-none transition-all ${
                  isFa ? "pl-2.5 pr-7" : "pr-2.5 pl-7"
                } ${
                  isLight
                    ? "bg-slate-50 border-slate-400 text-black placeholder-slate-400 focus:border-blue-500"
                    : "bg-slate-950/60 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500/50"
                }`}
              />
              <Search className={`absolute top-2 w-3.5 h-3.5 text-slate-400 ${isFa ? "right-2" : "left-2"}`} />
            </div>

            {/* Sort Options */}
            <div className={`flex items-center border p-0.5 rounded-lg shrink-0 overflow-x-auto ${
              isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/60 border-slate-800"
            }`}>
              {(["name", "date", "size"] as const).map(field => (
                <button
                  key={field}
                  onClick={() => {
                    if (sortField === field) setSortAsc(!sortAsc);
                    else { setSortField(field); setSortAsc(true); }
                  }}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium transition cursor-pointer whitespace-nowrap ${
                    sortField === field
                      ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                      : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  {field === "name" ? (isFa ? "نام" : "Name") : field === "date" ? (isFa ? "تاریخ" : "Date") : (isFa ? "حجم" : "Size")}
                  {sortField === field && (
                    <ChevronDown className={`w-3 h-3 transition-transform ${sortAsc ? "rotate-180" : ""}`} />
                  )}
                </button>
              ))}
            </div>

            {/* Grid/List toggles */}
            <div className={`flex items-center border p-0.5 rounded-lg shrink-0 ${
              isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/60 border-slate-800"
            }`}>
              <button
                onClick={() => setLayout("grid")}
                className={`p-1 rounded-md transition cursor-pointer ${
                  layout === "grid"
                    ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setLayout("list")}
                className={`p-1 rounded-md transition cursor-pointer ${
                  layout === "list"
                    ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          /* My Files Mobile Header: Inside My Files Card with Search at Top and Grid/List beside New Folder */
          <div className={`border p-3 rounded-2xl shadow-sm space-y-3 transition-colors ${
            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-900/40 border-slate-800"
          }`}>
            {/* Top Row: My Files Title + Search Input inline */}
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-2 shrink-0">
                <div className={`p-1.5 rounded-lg border ${
                  isLight ? "bg-blue-50 border-blue-200 text-blue-500" : "bg-blue-500/20 border-blue-500/30 text-blue-400"
                }`}>
                  <Folder className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold whitespace-nowrap">
                  {t.myFiles}
                </span>
              </div>

              {/* Search Input inline beside title */}
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  placeholder={t.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  dir="auto"
                  className={`w-full border rounded-xl py-1.5 text-[11px] text-start focus:outline-none transition-all ${
                    isFa ? "pl-2.5 pr-7" : "pr-2.5 pl-7"
                  } ${
                    isLight
                      ? "bg-slate-50 border-slate-400 text-black placeholder-slate-400 focus:border-blue-500"
                      : "bg-slate-950/60 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500/50"
                  }`}
                />
                <Search className={`absolute top-2 w-3.5 h-3.5 text-slate-400 ${isFa ? "right-2" : "left-2"}`} />
              </div>
            </div>

            {/* Bottom Row: Upload File + New Folder + View Switcher (Grid/List) */}
            <div className="flex items-center gap-2 pt-0.5">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-md shadow-blue-500/20 cursor-pointer whitespace-nowrap"
              >
                <UploadCloud className="w-4 h-4 shrink-0" />
                <span>{t.uploadFile}</span>
              </button>

              <button
                onClick={() => setIsCreatingFolder(!isCreatingFolder)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 border rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  isLight
                    ? "border-slate-400 hover:bg-slate-100 text-black bg-white"
                    : "border-slate-800 hover:border-slate-700 bg-slate-900/50 text-slate-300 hover:text-white"
                }`}
              >
                <FolderPlus className="w-4 h-4 text-blue-500 shrink-0" />
                <span>{t.newFolder}</span>
              </button>

              {/* Grid/List View Switcher to the right of New Folder */}
              <div className={`flex items-center border p-0.5 rounded-xl shrink-0 ${
                isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/60 border-slate-800"
              }`}>
                <button
                  onClick={() => setLayout("grid")}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    layout === "grid"
                      ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                      : "text-slate-500"
                  }`}
                  title={isFa ? "نمای شبکه‌ای" : "Grid View"}
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setLayout("list")}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    layout === "list"
                      ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                      : "text-slate-500"
                  }`}
                  title={isFa ? "نمای لیستی" : "List View"}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* DESKTOP-ONLY SEARCH AND ACTION BAR */}
      <div className={`hidden md:flex flex-row gap-4 justify-between items-center border p-4 rounded-2xl backdrop-blur-md transition-colors ${
        isLight 
          ? "bg-white border-slate-400 shadow-sm text-black" 
          : "bg-slate-900/30 border-slate-800/60 text-white"
      }`}>
        {/* Search */}
        <div className="relative w-full md:w-80">
          <input
            type="text"
            placeholder={t.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            dir="auto"
            className={`w-full border rounded-xl py-2.5 text-xs text-start focus:outline-none transition-all ${
              isFa ? "pl-3 pr-10" : "pr-3 pl-10"
            } ${
              isLight
                ? "bg-slate-50 border-slate-400 text-black placeholder-slate-400 focus:border-blue-500"
                : "bg-slate-950/60 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500/50"
            }`}
          />
          <Search className={`absolute top-3.5 w-4 h-4 text-slate-400 ${isFa ? "right-3.5" : "left-3.5"}`} />
        </div>

        {/* Create and Upload Options */}
        <div className="flex items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <div className="flex items-center gap-2">
            {/* Upload File Button (Swapped to be first) */}
            {!favoritesOnly && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 py-2 sm:py-2.5 px-3 sm:px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[11px] sm:text-xs font-semibold transition shadow-md shadow-blue-500/20 cursor-pointer shrink-0"
              >
                <UploadCloud className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{t.uploadFile}</span>
              </button>
            )}

            {/* Create Folder Button (Swapped to be second) */}
            {!favoritesOnly && (
              <button
                onClick={() => setIsCreatingFolder(!isCreatingFolder)}
                className={`flex items-center gap-1.5 py-2 sm:py-2.5 px-3 sm:px-4 border rounded-xl text-[11px] sm:text-xs font-semibold transition cursor-pointer shrink-0 ${
                  isLight
                    ? "border-slate-400 hover:bg-slate-100 text-black bg-white"
                    : "border-slate-800 hover:border-slate-700 bg-slate-900/50 text-slate-300 hover:text-white"
                }`}
              >
                <FolderPlus className="w-4 h-4 text-blue-500 shrink-0" />
                <span className="whitespace-nowrap">{t.newFolder}</span>
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            onChange={onFileSelectChange}
            className="hidden"
          />

          {/* Grid/List toggles */}
          <div className={`flex items-center border p-1 rounded-xl shrink-0 ${
            isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/40 border-slate-800"
          }`}>
            <button
              onClick={() => setLayout("grid")}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                layout === "grid"
                  ? isLight ? "bg-white text-blue-600 shadow" : "bg-slate-800 text-blue-400 shadow"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setLayout("list")}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                layout === "list"
                  ? isLight ? "bg-white text-blue-600 shadow" : "bg-slate-800 text-blue-400 shadow"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Create Folder Form */}
      {isCreatingFolder && (
        <form
          onSubmit={handleCreateFolder}
          className={`border p-5 rounded-2xl flex flex-col md:flex-row gap-4 items-end animate-fade-in transition-colors ${
            isLight
              ? "bg-white border-slate-400 text-slate-950"
              : "bg-slate-900/40 border-slate-800/80 text-white"
          }`}
        >
          <div className="flex-1 space-y-2">
            <label className="text-[10px] font-bold opacity-75">{t.newFolderPlaceholder}</label>
            <input
              type="text"
              placeholder={isFa ? "مثال: فیلم‌ها، تصاویر و..." : "e.g. Movies, Projects..."}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className={`w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-1 ${
                isLight
                  ? "bg-slate-50 border-slate-400 text-black focus:border-blue-500"
                  : "bg-slate-950/60 border-slate-800 text-white focus:border-blue-500/50"
              }`}
              required
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-bold opacity-75 block">{t.folderIndicator}</label>
            <div className={`flex items-center gap-2 p-2 border rounded-xl ${
              isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/40 border-slate-800"
            }`}>
              {["blue", "red", "emerald", "amber", "violet"].map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewFolderColor(color)}
                  className={`w-5 h-5 rounded-full border-2 transition cursor-pointer ${
                    newFolderColor === color ? "border-white scale-110 shadow-lg" : "border-transparent"
                  }`}
                  style={{
                    backgroundColor:
                      color === "blue"
                        ? "#3b82f6"
                        : color === "red"
                        ? "#ef4444"
                        : color === "emerald"
                        ? "#10b981"
                        : color === "amber"
                        ? "#f59e0b"
                        : "#8b5cf6",
                  }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCreatingFolder(false)}
              className={`py-2.5 px-4 border rounded-xl text-xs font-semibold transition cursor-pointer ${
                isLight ? "border-slate-400 text-black hover:bg-slate-50" : "border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-lg shadow-blue-500/15 cursor-pointer"
            >
              {t.createFolder}
            </button>
          </div>
        </form>
      )}

      {/* Active Uploading Status Bar (Floating Toast) */}
      {uploadStatus !== null && (
        <div className={`fixed bottom-4 ${isFa ? "left-4" : "right-4"} z-[999] w-[calc(100%-32px)] sm:w-full max-w-sm border p-4 rounded-2xl flex flex-col gap-3 transition-all transform animate-in slide-in-from-bottom-5 shadow-2xl ${
          uploadStatus === 'error' || uploadStatus === 'aborted' ? (isLight ? "bg-red-50 border-red-200" : "bg-red-900/20 border-red-900/50") :
          uploadStatus === 'completed' ? (isLight ? "bg-emerald-50 border-emerald-200" : "bg-emerald-900/20 border-emerald-900/50") :
          isLight ? "bg-white border-blue-200" : "bg-slate-900/50 border-blue-500/20"
        }`}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${
                uploadStatus === 'error' || uploadStatus === 'aborted' ? "bg-red-500/10" :
                uploadStatus === 'completed' ? "bg-emerald-500/10" :
                "bg-blue-500/10"
              }`}>
                {uploadStatus === 'completed' ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> :
                 uploadStatus === 'error' || uploadStatus === 'aborted' ? <AlertCircle className="w-5 h-5 text-red-500" /> :
                 <UploadCloud className="w-5 h-5 text-blue-500 animate-pulse" />}
              </div>
              <div>
                <span className="text-xs font-bold block mb-0.5">
                  {uploadStatus === 'completed' ? (isFa ? "آپلود با موفقیت انجام شد" : "Upload Completed") :
                   uploadStatus === 'aborted' ? (isFa ? "آپلود متوقف شد" : "Upload Aborted") :
                   uploadStatus === 'error' ? (isFa ? "خطا در آپلود" : "Upload Error") :
                   t.uploading}
                </span>
                <span className="text-[10px] text-slate-400 font-mono block max-w-xs truncate" style={{ direction: "ltr" }}>{uploadingName}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <span className={`text-sm font-bold font-mono ${
                uploadStatus === 'error' || uploadStatus === 'aborted' ? "text-red-500" :
                uploadStatus === 'completed' ? "text-emerald-500" :
                "text-blue-600"
              }`}>{uploadProgress || 0}%</span>
              <button 
                onClick={abortLocalUpload}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-800 transition"
                title={uploadStatus === 'uploading' ? (isFa ? "لغو آپلود" : "Cancel upload") : (isFa ? "بستن" : "Close")}
              >
                 {uploadStatus === 'uploading' ? <XCircle className="w-5 h-5" /> : <X className="w-5 h-5" />}
              </button>
            </div>
          </div>
          <div className="w-full">
            <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? "bg-slate-100" : "bg-slate-800"}`}>
              <div 
                className={`h-full rounded-full transition-all duration-300 ${
                  uploadStatus === 'error' || uploadStatus === 'aborted' ? "bg-red-500" :
                  uploadStatus === 'completed' ? "bg-emerald-500" :
                  "bg-blue-600"
                }`} 
                style={{ width: `${uploadProgress || 0}%` }}
              ></div>
            </div>
            {uploadStats && uploadStatus === 'uploading' && (
               <div className="flex justify-between items-center text-[10px] font-mono font-medium pt-1.5 px-0.5" style={{ direction: "ltr" }}>
                 <span className="text-slate-500">
                   {formatBytes(uploadStats.loaded)} / {formatBytes(uploadStats.total)}
                 </span>
                 {uploadStats.speed > 0 && (
                   <span className="text-blue-500">
                     {formatBytes(uploadStats.speed)}/s
                   </span>
                 )}
               </div>
            )}
          </div>
        </div>
      )}

      {/* Breadcrumb Navigation Trail & Unified Inline Sync Status */}
      {!favoritesOnly && (
        <div className={`rounded-xl border p-2.5 sm:px-4 ${
          isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50 text-black" : "bg-slate-950/20 border-slate-900 text-slate-400"
        }`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs select-none min-w-0 flex-1 overflow-x-auto scrollbar-none py-0.5">
              <button
                onClick={() => setCurrentFolderId(null)}
                className="hover:text-blue-600 font-semibold transition cursor-pointer shrink-0"
              >
                {t.rootFolder}
              </button>

              {breadcrumbs.map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    onClick={() => setCurrentFolderId(crumb.id)}
                    className="hover:text-blue-600 font-semibold transition cursor-pointer shrink-0 flex items-center gap-1.5"
                  >
                    {crumb.cloudService === "gdrive" && <GoogleDriveIcon className="w-3.5 h-3.5 inline" />}
                    {crumb.cloudService === "telegram" && <TelegramIcon className="w-3.5 h-3.5 inline" />}
                    {crumb.cloudService === "backblaze" && <BackblazeB2Icon className="w-3.5 h-3.5 inline" />}
                    {crumb.cloudService === "koofr" && <KoofrIcon className="w-3.5 h-3.5 inline" />}
                    {crumb.cloudService === "huggingface" && <HuggingFaceIcon className="w-3.5 h-3.5 inline" />}
                    {crumb.cloudService === "github" && <GitHubIcon className="w-3.5 h-3.5 inline" />}
                    <span>{crumb.name}</span>
                  </button>
                </React.Fragment>
              ))}

              {/* Desktop Cloud Sync Status Msg */}
              {syncStatusMsg && (
                <span className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold animate-fadeIn shrink-0 ml-1.5 transition-all ${
                  isSyncingCloud
                    ? isLight ? "bg-amber-100 text-amber-800 border border-amber-200" : "bg-amber-950/70 text-amber-300 border border-amber-800/50"
                    : syncStatusType === "error" || syncStatusType === "not_connected"
                    ? isLight ? "bg-red-100 text-red-700 border border-red-200" : "bg-red-950/80 text-red-400 border border-red-800/60"
                    : isLight ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-emerald-950/70 text-emerald-300 border border-emerald-800/50"
                }`}>
                  {isSyncingCloud ? (
                    <RefreshCw className="w-3 h-3 animate-spin shrink-0 text-amber-400" />
                  ) : syncStatusType === "error" || syncStatusType === "not_connected" ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-400" />
                  )}
                  <span className="truncate max-w-[320px]">{syncStatusMsg}</span>
                </span>
              )}

              {/* Desktop Local Sync Status Msg */}
              {localSyncStatusMsg && (
                <span className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold animate-fadeIn shrink-0 ml-1.5 ${
                  isSyncingLocal
                    ? isLight ? "bg-blue-100 text-blue-800 border border-blue-200" : "bg-blue-950/70 text-blue-300 border border-blue-800/50"
                    : isLight ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-emerald-950/70 text-emerald-300 border border-emerald-800/50"
                }`}>
                  {isSyncingLocal ? <RefreshCw className="w-3 h-3 animate-spin shrink-0" /> : <CheckCircle2 className="w-3 h-3 shrink-0" />}
                  <span className="truncate max-w-[280px]">{localSyncStatusMsg}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Sort Options */}
              <div className={`hidden md:flex items-center border p-0.5 rounded-lg shrink-0 ${
                isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/60 border-slate-800"
              }`}>
                {(["name", "date", "size"] as const).map(field => (
                  <button
                    key={field}
                    onClick={() => {
                      if (sortField === field) setSortAsc(!sortAsc);
                      else { setSortField(field); setSortAsc(true); }
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                      sortField === field
                        ? isLight ? "bg-white text-blue-600 shadow-xs" : "bg-slate-800 text-blue-400 shadow-xs"
                        : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                    }`}
                  >
                    {field === "name" ? (isFa ? "نام" : "Name") : field === "date" ? (isFa ? "تاریخ" : "Date") : (isFa ? "حجم" : "Size")}
                    {sortField === field && (
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${sortAsc ? "rotate-180" : ""}`} />
                    )}
                  </button>
                ))}
              </div>

              {(() => {
                const activeCloud = breadcrumbs?.find(b => b.isCloudFolder)?.cloudService || folders?.find((v) => v.id === currentFolderId)?.cloudService;
                if (activeCloud) {
                  return (
                    <button
                      type="button"
                      onClick={() => triggerLiveSync(activeCloud)}
                      disabled={isSyncingCloud}
                      className={`flex items-center justify-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        isLight
                          ? "bg-blue-50 border-blue-200 text-blue-600 hover:bg-blue-100"
                          : "bg-blue-900/30 border-blue-700/50 text-blue-300 hover:bg-blue-800/40"
                      }`}
                      title={isFa ? "سینک با فضای ابری" : "Sync with Cloud Provider"}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? "animate-spin text-blue-500" : ""}`} />
                      <span className="hidden md:inline">{isFa ? "سینک" : "Sync"}</span>
                    </button>
                  );
                }
                return (
                  <button
                    type="button"
                    onClick={handleSyncLocal}
                    disabled={isSyncingLocal}
                    className={`flex items-center justify-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      isLight
                        ? "bg-slate-100 border-slate-400 text-black hover:bg-slate-200 hover:text-blue-600"
                        : "bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white"
                    }`}
                    title={isFa ? "سینک و رفرش فایل‌های لوکال" : "Sync Local Files"}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingLocal ? "animate-spin text-blue-500" : ""}`} />
                    <span className="hidden md:inline">{isFa ? "سینک لوکال" : "Sync Local"}</span>
                  </button>
                );
              })()}
            </div>
          </div>

          {/* Mobile Sync Status Msg Displayed Underneath Breadcrumbs Trail */}
          {(syncStatusMsg || localSyncStatusMsg) && (
            <div className="md:hidden mt-2 pt-2 border-t border-slate-200/50 dark:border-slate-800/50 flex items-center">
              {syncStatusMsg && (
                <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold w-full transition-all ${
                  isSyncingCloud
                    ? isLight ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-amber-950/70 text-amber-300 border border-amber-800/50"
                    : syncStatusType === "error" || syncStatusType === "not_connected"
                    ? isLight ? "bg-red-50 text-red-700 border border-red-200" : "bg-red-950/80 text-red-400 border border-red-800/60"
                    : isLight ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-emerald-950/70 text-emerald-300 border border-emerald-800/50"
                }`}>
                  {isSyncingCloud ? (
                    <RefreshCw className="w-3 h-3 animate-spin shrink-0 text-amber-400" />
                  ) : syncStatusType === "error" || syncStatusType === "not_connected" ? (
                    <AlertCircle className="w-3 h-3 shrink-0 text-red-500" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-400" />
                  )}
                  <span className="truncate flex-1">{syncStatusMsg}</span>
                </span>
              )}

              {localSyncStatusMsg && (
                <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold w-full ${
                  isSyncingLocal
                    ? isLight ? "bg-blue-50 text-blue-800 border border-blue-200" : "bg-blue-950/70 text-blue-300 border border-blue-800/50"
                    : isLight ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-emerald-950/70 text-emerald-300 border border-emerald-800/50"
                }`}>
                  {isSyncingLocal ? <RefreshCw className="w-3 h-3 animate-spin shrink-0" /> : <CheckCircle2 className="w-3 h-3 shrink-0" />}
                  <span className="truncate flex-1">{localSyncStatusMsg}</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Drag & Drop Area */}
      <div
        onDragOver={favoritesOnly ? undefined : onDragOver}
        onDragLeave={favoritesOnly ? undefined : onDragLeave}
        onDrop={favoritesOnly ? undefined : onDrop}
        className={`relative transition-all duration-300 min-h-[300px] ${
          isDragOver && !favoritesOnly
            ? isLight
              ? "border-2 border-dashed border-blue-500 bg-blue-50/10 rounded-3xl"
              : "border-2 border-dashed border-blue-500 bg-blue-900/10 rounded-3xl"
            : ""
        }`}
      >

        {/* Empty Folders & Files Indicator */}
        {currentFolders.length === 0 && processedFiles.length === 0 ? (
          <div className={`py-20 flex flex-col items-center justify-center gap-3 text-center border-2 border-dashed rounded-3xl ${isLight ? "border-slate-400 bg-slate-50 text-slate-700" : "border-slate-800/80 bg-slate-900/10 text-slate-400"}`}>
            {favoritesOnly ? (
              <>
                <Star className="w-12 h-12 text-amber-500 animate-pulse fill-amber-500/20" />
                <p className={`text-sm font-semibold ${isLight ? "text-black" : "text-slate-300"}`}>
                  {isFa ? "لیست علاقه‌مندی‌های شما خالی است." : "Your favorites list is empty."}
                </p>
                <p className={`text-xs ${isLight ? "text-slate-700 font-medium" : "text-slate-500"}`}>
                  {isFa ? "فایل‌های مورد نظر خود را با زدن دکمه ستاره به این بخش اضافه کنید." : "Add files to favorites by clicking the star icon on any file."}
                </p>
              </>
            ) : (
              <>
                <Folder className={`w-12 h-12 animate-pulse ${isLight ? "text-slate-700" : "text-slate-600"}`} />
                <p className={`text-sm font-semibold ${isLight ? "text-black" : "text-slate-300"}`}>{t.emptyFolder}</p>
                <p className={`text-xs ${isLight ? "text-slate-700 font-medium" : "text-slate-500"}`}>{t.dragDropText}</p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* 1. Folders Section (Collapsible Accordion) */}
            {currentFolders.length > 0 && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setIsFoldersOpen(!isFoldersOpen)}
                  className={`flex items-center justify-between w-full text-xs font-semibold transition cursor-pointer select-none py-1 ${isLight ? "text-slate-800 hover:text-black" : "text-slate-400 hover:text-slate-200"}`}
                >
                  <div className="flex items-center gap-1.5">
                    <Folder className={`w-4 h-4 ${isLight ? "text-slate-700" : "text-slate-400"}`} />
                    <span>{t.folders} ({currentFolders.length})</span>
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFoldersOpen ? "rotate-180" : ""}`} />
                </button>

                {isFoldersOpen && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3 w-full" style={{ direction: "ltr" }}>
                    {currentFolders.map((folder) => {
                      const isEditing = editingId === folder.id;
                      const isMenuOpen = activeMenuId === folder.id;
                      const isVirtual = !!folder.isCloudFolder;
                      const displayFolderName = folder.id === "provider-huggingface"
                        ? (isFa ? "هاگینگ فیس" : "Hugging Face")
                        : folder.name.replace(/^cloud\s+/i, "");

                      const renderFolderIcon = () => {
                        if (folder.cloudService === "gdrive") return <GoogleDriveIcon className="w-4.5 h-4.5" />;
                        if (folder.cloudService === "telegram") return <TelegramIcon className="w-4.5 h-4.5" />;
                        if (folder.cloudService === "backblaze") return <BackblazeB2Icon className="w-4.5 h-4.5" />;
                        if (folder.cloudService === "koofr") return <KoofrIcon className="w-4.5 h-4.5" />;
                        if (folder.cloudService === "huggingface") return <HuggingFaceIcon className="w-4.5 h-4.5" />;
                        if (folder.cloudService === "github") return <GitHubIcon className="w-4.5 h-4.5" />;
                        return <Folder className="w-4.5 h-4.5" />;
                      };

                      return (
                        <motion.div layout key={folder.id} draggable={!isVirtual}
                          onDragStart={(e: any) => { if (!isVirtual) { handleItemDragStart(e, folder.id, "folder"); setDraggedFolderId(folder.id); } }}
                          onDragOver={(e) => handleFolderDragOver(e, folder.id)}
                          onDragLeave={handleFolderDragLeave}
                          onDrop={(e) => { handleFolderDrop(e, folder.id); if (!isVirtual) handleFolderReorderDrop(); }}
                          onDragEnter={(e) => handleFolderDragEnter(e, folder.id)}
                          onDragEnd={() => setDraggedFolderId(null)}
                          onClick={() => setCurrentFolderId(folder.id)}
                          style={{ direction: "ltr" }}
                          className={`group relative flex items-center justify-between p-2.5 sm:p-3.5 rounded-2xl border transition-all duration-300 select-none cursor-pointer ${isMenuOpen ? "z-50" : "z-10"} ${
                            isLight
                              ? isMenuOpen ? "border-blue-200 bg-blue-50/50" : "bg-slate-50 border-slate-150 hover:bg-slate-100 hover:border-slate-300 shadow-xs"
                              : isMenuOpen ? "border-slate-700 bg-slate-800/40" : "border-slate-800/60 bg-slate-900/40 hover:bg-slate-800/40 hover:border-slate-700 shadow-xs"
                          }`}
                        >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                            isVirtual 
                              ? folder.cloudService === "gdrive" ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                              : folder.cloudService === "telegram" ? "bg-sky-500/10 text-sky-500 border-sky-500/20"
                              : folder.cloudService === "backblaze" ? "bg-red-500/10 text-red-500 border-red-500/20"
                              : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                              : getFolderColorClass(folder.color)
                          }`}>
                            {renderFolderIcon()}
                          </div>

                          <div className="min-w-0 flex-1 text-left">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && saveRename()}
                                onBlur={saveRename}
                                className={`w-full border rounded-lg px-2 py-0.5 text-xs focus:outline-none text-left ${
                                  isLight ? "bg-white border-slate-400 text-slate-950" : "bg-slate-950 border-slate-700 text-white"
                                }`}
                                autoFocus
                              />
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <h4 className={`text-xs sm:text-[13px] font-bold whitespace-nowrap overflow-hidden text-ellipsis ${isLight ? "text-slate-950" : "text-white"}`} title={displayFolderName}>
                                  {displayFolderName}
                                </h4>

                              </div>
                            )}
                          </div>
                        </div>
                        {/* Dropdown Menu Toggle (Only for user-created custom folders) */}
                        {!isVirtual && (
                          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(isMenuOpen ? null : folder.id);
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              className={`p-1.5 rounded-lg transition ${
                                isMenuOpen 
                                  ? (isLight ? "bg-slate-200 text-slate-950" : "bg-slate-800 text-white")
                                  : (isLight ? "text-black hover:text-slate-950 hover:bg-slate-200" : "text-slate-400 hover:text-white hover:bg-slate-800")
                              }`}
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {isMenuOpen && !isVirtual && (
                          <div onPointerDown={(e) => e.stopPropagation()}
                          className={`absolute top-[calc(100%+8px)] right-0 w-40 border p-1.5 rounded-xl shadow-2xl z-50 space-y-0.5 animate-fade-in text-right ${
                            isLight ? "bg-white border-slate-400 text-slate-950" : "bg-slate-950 border-slate-800 text-white"
                          }`}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(folder.id, folder.name, "folder");
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white hover:bg-slate-900"
                              }`}
                            >
                              <Edit className="w-3.5 h-3.5 text-blue-500" />
                              <span>{t.rename}</span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                onOpenMoveModal([folder.id], "folder");
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white hover:bg-slate-900"
                              }`}
                            >
                              <Scissors className="w-3.5 h-3.5 text-violet-500" />
                              <span>{t.move}</span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                requestDelete(folder.id, "folder");
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-2 text-[11px] text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.delete}</span>
                            </button>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. Files Section */}
            {processedFiles.length > 0 && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setIsFilesOpen(!isFilesOpen)}
                  className={`flex items-center justify-between w-full text-xs font-semibold transition cursor-pointer select-none py-1 ${isLight ? "text-slate-800 hover:text-black" : "text-slate-400 hover:text-slate-200"}`}
                >
                  <div className="flex items-center gap-1.5">
                    <File className={`w-4 h-4 ${isLight ? "text-slate-700" : "text-slate-400"}`} />
                    <span>{t.files} ({processedFiles.length})</span>
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFilesOpen ? "rotate-180" : ""}`} />
                </button>

                {isFilesOpen && (
                  <div className={layout === 'grid' ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4" : "space-y-2"}>
                  {processedFiles.map((file) => {
                    const isEditing = editingId === file.id;
                    const isMenuOpen = activeMenuId === file.id;
                    const storageBadge = getStorageBadge(file.storageTarget);

                    return (
                      <motion.div layout key={file.id} draggable={!favoritesOnly}
                        onDragStart={(e: any) => !favoritesOnly && handleItemDragStart(e, file.id, "file")}
                        onDoubleClick={() => setPreviewFile(file)}
                        style={{ direction: "ltr" }}
                        className={`group relative flex transition-all duration-300 border ${
                          layout === 'grid' ? "flex-col p-4 items-start gap-4" : "flex-row p-3 items-center"
                        } rounded-2xl cursor-pointer ${isMenuOpen ? "z-50" : "z-10"} ${
                          isLight 
                            ? "bg-slate-50 border-slate-150 hover:bg-slate-100/70" 
                            : "bg-slate-900/40 border-slate-800/60 hover:bg-slate-800/40"
                        }`}
                      >
                        {/* File details wrapper */}
                        <div className={`flex items-center gap-3 min-w-0 ${layout === 'grid' ? 'w-full' : 'flex-1'}`}>
                          <div className={`p-2.5 border rounded-xl shrink-0 relative ${
                            isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/80 border-slate-800/60"
                          }`}>
                            {getFileIcon(file.type)}
                            {/* Storage badge icon overlay at top-left corner */}
                            <div 
                              className="absolute -top-1 -left-1 p-0.5 rounded-md border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 shadow-xs flex items-center justify-center"
                              title={storageBadge.label}
                            >
                              <div className="scale-75 origin-center">
                                {storageBadge.icon}
                              </div>
                            </div>
                          </div>

                          <div className={`min-w-0 flex-1 text-left`}>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && saveRename()}
                                onBlur={saveRename}
                                className={`w-full border rounded-lg px-2 py-1 text-xs focus:outline-none ${
                                  isLight ? "bg-white border-slate-400 text-slate-950" : "bg-slate-950 border-slate-700 text-white"
                                }`}
                                autoFocus
                              />
                            ) : (
                              <>
                                <h4 className={`text-xs font-semibold truncate ${isLight ? "text-slate-950" : "text-white"}`} title={file.name}>
                                  {file.name}
                                </h4>
                                <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1 flex-wrap justify-start">
                                  <div className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-slate-400" />
                                    <span>{new Date(file.createdAt).toLocaleDateString(isFa ? "fa-IR" : "en-US")}</span>
                                  </div>
                                  {/* Storage badge with text on desktop */}
                                  <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    isLight 
                                      ? "bg-emerald-50 border-emerald-300 text-emerald-700 shadow-xs" 
                                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                                  }`}>
                                    {storageBadge.icon}
                                    <span>{storageBadge.label}</span>
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Metadata details */}
                        <div className={layout === 'grid' ? "flex items-center justify-between w-full text-[10px] font-bold text-slate-500 shrink-0 font-mono" : "hidden sm:flex items-center gap-4 text-[11px] font-bold text-slate-500 px-6 shrink-0 font-mono"}>
                          <span className={layout === 'grid' ? "" : "w-20 text-center"}>{formatBytes(file.size)}</span>
                          <span className={layout === 'grid' ? "" : "w-20 text-center"}>{getDisplayType(file)}</span>
                        </div>

                        {/* File Action Controls */}
                        <div className={`flex items-center gap-1 shrink-0 ${layout === 'grid' ? 'w-full justify-between' : 'justify-end'}`}>
                          <div className="flex items-center gap-1">
                            {/* Favorite trigger */}
                            <button title={isFa ? "علاقه‌مندی" : "Favorite"} onClick={(e) => { e.stopPropagation(); toggleFavorite(file); }} className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  file.isFavorite ? "text-amber-500 bg-amber-500/10" : "text-slate-400 hover:text-slate-900"
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${file.isFavorite ? "fill-amber-500" : ""}`} />
                            </button>

                            {/* Direct download trigger */}
                            <a
                              title={isFa ? "دانلود مستقیم" : "Direct Download"}
                              href={file.direct_url || file.directDownloadUrl || file.downloadUrl}
                              download={file.name}
                              target={(file.direct_url || file.directDownloadUrl || file.downloadUrl).startsWith("http") ? "_blank" : undefined}
                              rel={(file.direct_url || file.directDownloadUrl || file.downloadUrl).startsWith("http") ? "noopener noreferrer" : undefined}
                              onClick={(e) => e.stopPropagation()}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:text-black hover:bg-slate-200" : "text-slate-500 hover:text-white"
                              }`}
                            >
                              <Download className="w-3.5 h-3.5 text-blue-500" />
                            </a>
                          </div>

                          {/* Desktop Actions */}
                          <div className={`flex items-center gap-1 flex-wrap shrink-0`}>
                            {isPublicFile(file) && (
                              <button
                                title={isFa ? "کپی لینک مستقیم دانلود" : "Copy Direct Download Link"}
                                onClick={(e) => handleCopyDirectLink(e, file)}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  copiedFileId === file.id
                                    ? "text-emerald-500 bg-emerald-500/10"
                                    : isLight ? "text-black hover:text-sky-600 hover:bg-sky-50" : "text-slate-500 hover:text-sky-400 hover:bg-slate-800"
                                }`}
                              >
                                {copiedFileId === file.id ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Link className="w-4 h-4" />}
                              </button>
                            )}
                            <button title={isFa ? "پیش‌نمایش" : "Preview"} onClick={(e) => { e.stopPropagation(); setPreviewFile(file); }} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-emerald-600 hover:bg-emerald-50" : "text-slate-500 hover:text-emerald-400 hover:bg-slate-800"}`}>
                              <Eye className="w-4 h-4" />
                            </button>
                            <button title={isFa ? "تغییر نام" : "Rename"} onClick={(e) => { e.stopPropagation(); startRename(file.id, file.name, "file"); }} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-blue-600 hover:bg-blue-50" : "text-slate-500 hover:text-blue-400 hover:bg-slate-800"}`}>
                              <Edit className="w-4 h-4" />
                            </button>
                            <button title={isFa ? "انتقال" : "Move"} onClick={(e) => { e.stopPropagation(); onOpenMoveModal([file.id], "file"); }} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-violet-600 hover:bg-violet-50" : "text-slate-500 hover:text-violet-400 hover:bg-slate-800"}`}>
                              <Scissors className="w-4 h-4" />
                            </button>
                            {file.sourceUrl ? (
                              <a title={isFa ? "لینک مبدأ" : "Source Link"} href={file.sourceUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-emerald-600 hover:bg-emerald-50" : "text-slate-500 hover:text-emerald-400 hover:bg-slate-800"}`}>
                                <HelpCircle className="w-4 h-4" />
                              </a>
                            ) : (
                              <button title={isFa ? "منبع" : "Source"} onClick={(e) => { e.stopPropagation(); setInfoModalMessage(isFa ? "این فایل بصورت لوکال آپلود شده است." : "This file was uploaded locally."); }} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-emerald-600 hover:bg-emerald-50" : "text-slate-500 hover:text-emerald-400 hover:bg-slate-800"}`}>
                                <HelpCircle className="w-4 h-4" />
                              </button>
                            )}
                            <button title={isFa ? "حذف" : "Delete"} onClick={(e) => { e.stopPropagation(); requestDelete(file.id, "file"); }} className={`p-1.5 rounded-lg transition ${isLight ? "text-black hover:text-red-600 hover:bg-red-50" : "text-slate-500 hover:text-red-400 hover:bg-slate-800"}`}>
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Action Dropdown Menu (Mobile Only) */}
                          <div className={`relative hidden`}>
                            <button
                              onClick={() => setActiveMenuId(isMenuOpen ? null : file.id)}
                              className={`p-1.5 rounded-lg transition ${
                                isLight ? "text-black hover:text-black hover:bg-slate-200" : "text-slate-400 hover:text-white hover:bg-slate-800"
                              }`}
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isMenuOpen && (
                          <div onPointerDown={(e) => e.stopPropagation()}
                          className={`absolute top-[calc(100%+8px)] right-0 md:hidden w-44 border p-1.5 rounded-xl shadow-2xl z-50 space-y-0.5 animate-fade-in text-right ${
                            isLight ? "bg-white border-slate-400 text-slate-950" : "bg-slate-950 border-slate-800 text-white"
                          }`}>
                            {isPublicFile(file) && (
                              <button
                                onClick={(e) => {
                                  handleCopyDirectLink(e, file);
                                  setActiveMenuId(null);
                                }}
                                className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                  isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                                }`}
                              >
                                <Link className="w-3.5 h-3.5 text-sky-500" />
                                <span>{isFa ? "کپی لینک مستقیم" : "Copy Link"}</span>
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                setPreviewFile(file);
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-500" />
                              <span>{t.preview}</span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(file.id, file.name, "file");
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                              }`}
                            >
                              <Edit className="w-3.5 h-3.5 text-blue-500" />
                              <span>{t.rename}</span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                onOpenMoveModal([file.id], "file");
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition cursor-pointer ${
                                isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                              }`}
                            >
                              <Scissors className="w-3.5 h-3.5 text-violet-500" />
                              <span>{t.move}</span>
                            </button>
                            {file.sourceUrl ? (
                              <a
                                href={file.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition text-right ${
                                  isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                                }`}
                              >
                                <HelpCircle className="w-3.5 h-3.5 text-emerald-500" />
                                <span>{t.sourceLink}</span>
                              </a>
                            ) : (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInfoModalMessage(isFa ? "این فایل بصورت لوکال آپلود شده است." : "This file was uploaded locally.");
                                }}
                                className={`w-full flex items-center gap-2 px-2.5 py-2 text-[11px] rounded-lg transition text-right cursor-pointer ${
                                  isLight ? "text-black hover:bg-slate-50" : "text-slate-300 hover:text-white"
                                }`}
                              >
                                <HelpCircle className="w-3.5 h-3.5 text-emerald-500" />
                                <span>{isFa ? "آپلود لوکال" : "Local Upload"}</span>
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(null);
                                requestDelete(file.id, "file");
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-2 text-[11px] text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer animate-fade-in"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.delete}</span>
                            </button>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm?.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className={`w-full max-w-sm rounded-3xl p-6 shadow-2xl animate-scale-in ${isLight ? 'bg-white' : 'bg-slate-900 border border-slate-800'}`}>
            <h3 className={`text-lg font-bold mb-4 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {t.confirmDelete || (isFa ? "آیا از حذف مطمئن هستید؟" : "Are you sure you want to delete?")}
            </h3>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => !isDeleting && setDeleteConfirm(null)}
                disabled={isDeleting}
                className={`px-5 py-2.5 rounded-xl text-sm font-medium transition disabled:opacity-50 ${isLight ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              >
                {isFa ? "لغو" : "Cancel"}
              </button>
              <button
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-5 py-2.5 rounded-xl text-sm font-bold bg-red-500 text-white hover:bg-red-600 transition shadow-lg shadow-red-500/20 disabled:opacity-80 flex items-center gap-2"
              >
                {isDeleting && <RefreshCw className="w-4 h-4 animate-spin" />}
                {isDeleting ? (isFa ? "در حال حذف..." : "Deleting...") : (isFa ? "حذف" : "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info Modal */}
      {infoModalMessage && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onClick={() => setInfoModalMessage(null)}>
          <div className={`p-6 rounded-2xl shadow-2xl max-w-sm w-full ${isLight ? 'bg-white' : 'bg-slate-900 border border-slate-800'}`} onClick={e => e.stopPropagation()}>
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="w-12 h-12 rounded-full bg-blue-500/10 flex items-center justify-center">
                <HelpCircle className="w-6 h-6 text-blue-500" />
              </div>
              <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{isFa ? "اطلاعات فایل" : "File Information"}</h3>
              <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {infoModalMessage}
              </p>
              <button
                onClick={() => setInfoModalMessage(null)}
                className={`mt-2 px-6 py-2.5 rounded-xl text-sm font-bold transition w-full ${isLight ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-slate-800 text-white hover:bg-slate-700'}`}
              >
                {isFa ? "بستن" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live File Preview Modal Popup */}
      <PreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        currentLang={currentLang}
        currentTheme={currentTheme}
      />
    </div>
  );
}
