import React, { useEffect, useMemo, useState } from "react";
import { Folder, X, Move, ArrowLeft, ArrowRight, RefreshCw, ChevronRight, HardDrive } from "lucide-react";
import { FolderItem, StorageInstance } from "../types";
import { translations } from "../translations";
import { getProviderIcon } from "./DestinationStorageSelector";
import { apiFetch } from "../utils/authSession";

interface MoveModalProps {
  isOpen: boolean;
  onClose: () => void;
  folders: FolderItem[];
  itemIdsToMove: string[];
  itemType: "file" | "folder";
  onMoveSuccess: (targetFolderId: string | null) => void;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
  mode?: "move" | "select";
  onSelectDestination?: (selection: { folderId: string | null; storageId?: string }) => void;
}

type MovePage =
  | { kind: "providers" }
  | { kind: "accounts"; provider: string }
  | { kind: "folders"; scope: "local" | "cloud"; parentFolderId: string | null; storageId?: string; title: string };

type MoveSelection = { folderId: string | null; storageId?: string; rowKey: string };

const PROVIDER_ORDER = ["gdrive", "telegram", "huggingface", "backblaze", "koofr", "github"];
const PROVIDER_LABELS: Record<string, { en: string; fa: string }> = {
  gdrive: { en: "Google Drive", fa: "گوگل درایو" },
  telegram: { en: "Telegram", fa: "تلگرام" },
  huggingface: { en: "Hugging Face", fa: "هاگینگ فیس" },
  backblaze: { en: "Backblaze B2", fa: "بک‌بلیز B2" },
  koofr: { en: "Koofr", fa: "کوفر" },
  github: { en: "GitHub", fa: "گیت‌هاب" }
};
const accountFolderId = (id: string) => `instance-folder-${id}`;

export default function MoveModal({
  isOpen, onClose, folders, itemIdsToMove, itemType, onMoveSuccess,
  currentLang = "fa", currentTheme = "dark", mode = "move", onSelectDestination
}: MoveModalProps) {
  const [selected, setSelected] = useState<MoveSelection | null>(null);
  const [highlightedProvider, setHighlightedProvider] = useState<string | null>(null);
  const [page, setPage] = useState<MovePage>({ kind: "providers" });
  const [pageStack, setPageStack] = useState<MovePage[]>([]);
  const [storages, setStorages] = useState<StorageInstance[]>([]);
  const [storagesLoading, setStoragesLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isFa = currentLang === "fa";
  const t = translations[currentLang];
  const isLight = currentTheme === "light";

  useEffect(() => {
    if (!isOpen) return;
    setSelected(null);
    setHighlightedProvider(null);
    setPage({ kind: "providers" });
    setPageStack([]);
    setError("");
    setStoragesLoading(true);
    apiFetch("/api/storages")
      .then(res => res.json())
      .then(data => setStorages(data.success && Array.isArray(data.storages)
        ? data.storages.filter((s: StorageInstance) => s.is_active)
        : []))
      .catch(() => setError(isFa ? "دریافت فهرست اکانت‌ها ناموفق بود." : "Could not load storage accounts."))
      .finally(() => setStoragesLoading(false));
  }, [isOpen, itemIdsToMove.join(","), isFa]);

  const availableFolders = useMemo(() => {
    const all = folders || [];
    if (itemType === "file") return all;
    const isDescendant = (parentId: string | null | undefined, targetId: string, visited = new Set<string>()): boolean => {
      if (!parentId || parentId === "null") return false;
      if (parentId === targetId) return true;
      if (visited.has(parentId)) return false;
      visited.add(parentId);
      const parent = all.find(f => f.id === parentId);
      return parent ? isDescendant(parent.parentId, targetId, visited) : false;
    };
    return all.filter(f => !itemIdsToMove.includes(f.id) &&
      !itemIdsToMove.some(id => isDescendant(f.parentId, id, new Set<string>())));
  }, [folders, itemIdsToMove, itemType]);

  const activeProviders = useMemo(() => {
    const configured = new Set(storages.filter(s => s.is_active).map(s => s.provider));
    return PROVIDER_ORDER.filter(provider => configured.has(provider as StorageInstance["provider"]));
  }, [storages]);

  const localFolders = useMemo(
    () => availableFolders.filter(f => !f.isCloudFolder && !f.storageId),
    [availableFolders]
  );
  const cloudFoldersForAccount = (storageId: string) =>
    availableFolders.filter(f => !f.isCloudFolder && f.storageId === storageId);

  const currentFolderRows = page.kind === "folders"
    ? (page.scope === "local" ? localFolders : (page.storageId ? cloudFoldersForAccount(page.storageId) : []))
        .filter(f => (f.parentId || null) === page.parentFolderId)
    : [];

  const pushPage = (next: MovePage) => {
    setPageStack(stack => [...stack, page]);
    setPage(next);
  };
  const goBack = () => {
    if (!pageStack.length) { setPage({ kind: "providers" }); return; }
    setPage(pageStack[pageStack.length - 1]);
    setPageStack(stack => stack.slice(0, -1));
  };

  const selectLocalRoot = () => {
    setHighlightedProvider(null);
    setSelected({ folderId: null, rowKey: "local-root" });
  };
  const enterLocal = () => {
    const hasFolders = localFolders.some(f => (f.parentId || null) === null);
    if (!hasFolders) { selectLocalRoot(); return; }
    pushPage({ kind: "folders", scope: "local", parentFolderId: null, title: "Local" });
  };

  const selectProvider = (provider: string) => {
    setHighlightedProvider(provider);
    setSelected(null);
  };
  const enterProvider = (provider: string) => {
    if (storages.some(s => s.is_active && s.provider === provider)) {
      setHighlightedProvider(provider);
      pushPage({ kind: "accounts", provider });
    }
  };

  const selectAccount = (storage: StorageInstance) => {
    setSelected({ folderId: accountFolderId(storage.id), storageId: storage.id, rowKey: `account-${storage.id}` });
    setError("");
  };
  const enterAccount = (storage: StorageInstance) => {
    const rootId = accountFolderId(storage.id);
    const hasFolders = cloudFoldersForAccount(storage.id).some(f => f.parentId === rootId);
    if (!hasFolders) { selectAccount(storage); return; }
    pushPage({ kind: "folders", scope: "cloud", parentFolderId: rootId, storageId: storage.id, title: storage.label });
  };

  const selectFolder = (folder: FolderItem, storageId?: string) => {
    setSelected({ folderId: folder.id, storageId, rowKey: `folder-${folder.id}` });
    setError("");
  };
  const enterFolder = (folder: FolderItem, storageId?: string) => {
    const children = (storageId ? cloudFoldersForAccount(storageId) : localFolders)
      .filter(f => f.parentId === folder.id);
    if (!children.length) { selectFolder(folder, storageId); return; }
    pushPage({
      kind: "folders", scope: storageId ? "cloud" : "local",
      parentFolderId: folder.id, storageId, title: folder.name
    });
  };

  const handleSelect = () => {
    if (!selected || loading) return;
    onSelectDestination?.({ folderId: selected.folderId, ...(selected.storageId ? { storageId: selected.storageId } : {}) });
    onClose();
  };

  const handleMove = async () => {
    if (!selected || loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/files/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemIds: itemIdsToMove,
          type: itemType,
          targetFolderId: selected.folderId,
          ...(selected.storageId ? { targetStorageId: selected.storageId } : {})
        })
      });
      const data = await response.json();
      if (data.success) {
        onMoveSuccess(selected.folderId);
        onClose();
      } else setError(data.message || (isFa ? "خطا در جابجایی فایل‌ها" : "Error moving files"));
    } catch {
      setError(isFa ? "اتصال به سرور برقرار نشد." : "Failed to connect to server.");
    } finally { setLoading(false); }
  };

  if (!isOpen) return null;

  const panelClass = isLight ? "bg-white border-slate-300 text-slate-900" : "bg-slate-900 border-slate-800 text-white";
  const muted = isLight ? "text-slate-500" : "text-slate-400";
  const rowBase = "w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-xs font-semibold text-start transition-all cursor-pointer";
  const rowIdle = isLight ? "border-transparent text-slate-800 hover:bg-slate-100" : "border-transparent text-slate-300 hover:bg-slate-800/70";
  const rowSelected = isLight ? "bg-blue-50 border-blue-300 text-blue-700" : "bg-blue-600/20 border-blue-500/50 text-white";
  const isSelected = (key: string) => selected?.rowKey === key;
  const providerName = (provider: string) => PROVIDER_LABELS[provider]?.[currentLang] || provider;

  const renderRow = (
    key: string, name: string, icon: React.ReactNode, onClick: () => void,
    onDoubleClick: () => void, active: boolean, hint?: string
  ) => (
    <button key={key} type="button" onClick={onClick} onDoubleClick={onDoubleClick}
      className={`${rowBase} ${active ? rowSelected : rowIdle}`}
      aria-pressed={active}
      title={isFa ? "یک‌بار کلیک: انتخاب؛ دبل‌کلیک: ورود" : "Single click: select; double-click: open"}>
      <span className="flex min-w-0 items-center gap-3">{icon}<span className="truncate">{name}</span></span>
      <span className="flex shrink-0 items-center gap-2">
        {hint && <span className={`text-[10px] font-normal ${muted}`}>{hint}</span>}
        {active && <span className="text-[10px] text-blue-500 font-bold">{t.selected}</span>}
        <ChevronRight className={`w-3.5 h-3.5 ${muted}`} />
      </span>
    </button>
  );

  const title = page.kind === "providers" ? (isFa ? "انتخاب محل مقصد" : "Choose destination")
    : page.kind === "accounts" ? providerName(page.provider) : page.title;
  const description = page.kind === "providers"
    ? (isFa ? "برای انتخاب Local یک‌بار کلیک کنید؛ برای دیدن پوشه‌ها دبل‌کلیک کنید. برای کلادها دبل‌کلیک کنید تا اکانت‌ها نمایش داده شوند." : "Click Local to select it or double-click to browse folders. Double-click a cloud to view its accounts.")
    : page.kind === "accounts"
      ? (isFa ? "یک‌بار کلیک روی اکانت برای انتخاب؛ دبل‌کلیک برای مشاهده ساب‌فولدرها." : "Click an account to select it; double-click to browse its subfolders.")
      : (isFa ? "یک‌بار کلیک برای انتخاب؛ دبل‌کلیک برای ورود به ساب‌فولدرها." : "Click to select; double-click to open subfolders.");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className={`w-full max-w-md h-[440px] max-h-[85vh] border rounded-2xl shadow-2xl overflow-hidden flex flex-col ${panelClass}`}>
        <div className={`flex items-center justify-between px-6 py-4 border-b shrink-0 ${isLight ? "border-slate-200" : "border-slate-800"}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Move className={`w-4 h-4 shrink-0 ${isLight ? "text-blue-600" : "text-blue-400"}`} />
            <h3 className="text-sm font-bold">{mode === "select" ? (isFa ? "انتخاب مقصد ذخیره‌سازی" : "Choose storage destination") : t.moveTitle}</h3>
          </div>
          <button onClick={onClose} className={`p-1.5 rounded-lg transition ${isLight ? "text-slate-500 hover:text-slate-900 hover:bg-slate-100" : "text-slate-400 hover:text-white hover:bg-slate-800"}`}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3 flex-1 min-h-0">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-semibold">{title}</p>
              <p className={`text-[10px] mt-1 leading-5 ${muted}`}>{description}</p>
            </div>
            {page.kind !== "providers" && (
              <button type="button" onClick={goBack}
                className={`shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] border ${isLight ? "border-slate-200 hover:bg-slate-100" : "border-slate-700 hover:bg-slate-800"}`}>
                {isFa ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                {isFa ? "بازگشت" : "Back"}
              </button>
            )}
          </div>

          <div className={`flex-1 min-h-0 overflow-y-auto space-y-1.5 border p-2.5 rounded-xl scrollbar-thin ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/40 border-slate-800"}`}>
            {storagesLoading && page.kind !== "folders" && (
              <div className={`flex items-center justify-center gap-2 py-8 text-xs ${muted}`}>
                <RefreshCw className="w-4 h-4 animate-spin" />{isFa ? "در حال دریافت اکانت‌ها..." : "Loading accounts..."}
              </div>
            )}

            {!storagesLoading && page.kind === "providers" && (
              <>
                {renderRow("local-root", "Local", <HardDrive className="w-4 h-4 shrink-0 text-emerald-500" />,
                  selectLocalRoot, enterLocal, isSelected("local-root"), isFa ? "ذخیره‌سازی محلی" : "Server storage")}
                {activeProviders.map(provider => renderRow(
                  `provider-${provider}`, providerName(provider), getProviderIcon(provider, "w-4 h-4"),
                  () => selectProvider(provider), () => enterProvider(provider),
                  highlightedProvider === provider,
                  `${storages.filter(s => s.provider === provider && s.is_active).length}${isFa ? " اکانت" : " account(s)"}`
                ))}
                {!activeProviders.length && <p className={`text-center text-xs py-5 ${muted}`}>{isFa ? "هیچ کلاد فعالی اضافه نشده است." : "No active cloud accounts have been added."}</p>}
              </>
            )}

            {!storagesLoading && page.kind === "accounts" && (
              <>
                {storages.filter(s => s.is_active && s.provider === page.provider).map(storage => renderRow(
                  `account-${storage.id}`, storage.label, getProviderIcon(storage.provider, "w-4 h-4"),
                  () => selectAccount(storage), () => enterAccount(storage),
                  isSelected(`account-${storage.id}`), isFa ? "اکانت" : "Account"
                ))}
                {!storages.some(s => s.is_active && s.provider === page.provider) &&
                  <p className={`text-center text-xs py-5 ${muted}`}>{isFa ? "اکانتی برای این کلاد پیدا نشد." : "No accounts found for this cloud."}</p>}
              </>
            )}

            {page.kind === "folders" && (
              <>
                {currentFolderRows.map(folder => renderRow(
                  `folder-${folder.id}`, folder.name, <Folder className="w-4 h-4 shrink-0 text-amber-500" />,
                  () => selectFolder(folder, page.storageId),
                  () => enterFolder(folder, page.storageId),
                  isSelected(`folder-${folder.id}`)
                ))}
                {!currentFolderRows.length && <p className={`text-center text-xs py-8 ${muted}`}>{isFa ? "ساب‌فولدری وجود ندارد." : "No subfolders here."}</p>}
              </>
            )}
          </div>

          {selected && <p className="text-[10px] text-emerald-500 shrink-0">{isFa ? "مقصد انتخاب شده است." : "Destination selected."}</p>}
          {error && <p className="text-xs text-red-500 bg-red-500/10 border border-red-500/20 p-2.5 rounded-lg shrink-0">{error}</p>}
        </div>

        <div className={`flex items-center justify-between gap-2 px-6 py-4 border-t shrink-0 ${isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/60 border-slate-800"}`}>
          <button onClick={onClose}
            className={`px-4 py-2 border rounded-xl text-xs font-semibold transition ${isLight ? "border-slate-300 text-slate-700 hover:bg-slate-100 bg-white" : "border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800"}`}>
            {t.cancel}
          </button>
          <button onClick={mode === "select" ? handleSelect : handleMove} disabled={!selected || loading || storagesLoading}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold transition shadow-lg shadow-blue-500/15">
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <>
              <span>{mode === "select" ? (isFa ? "انتخاب این مقصد" : "Select destination") : t.moveToThisFolder}</span>
              {isFa ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
            </>}
          </button>
        </div>
      </div>
    </div>
  );
}
