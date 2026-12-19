import React, { useEffect, useState } from "react";
import { HardDrive } from "lucide-react";
import { FolderItem, StorageInstance } from "../types";
import { getProviderIcon } from "./DestinationStorageSelector";
import { apiFetch } from "../utils/authSession";
import MoveModal from "./MoveModal";

interface DestinationStoragePickerProps {
  value: { storageId: string | null; folderId: string | null };
  onChange: (selection: { storageId: string | null; folderId: string | null }) => void;
  folders: FolderItem[];
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
  className?: string;
}

export default function DestinationStoragePicker({
  value, onChange, folders, currentLang = "fa", currentTheme = "dark", className = ""
}: DestinationStoragePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [storages, setStorages] = useState<StorageInstance[]>([]);
  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";
  const selectedStorage = storages.find(storage => storage.id === value.storageId && storage.is_active);
  const label = value.storageId
    ? (selectedStorage?.label || (isFa ? "اکانت انتخاب‌شده" : "Selected account"))
    : (isFa ? "حافظه محلی" : "Local");

  useEffect(() => {
    apiFetch("/api/storages")
      .then(response => response.json())
      .then(data => {
        if (data.success && Array.isArray(data.storages)) {
          setStorages(data.storages.filter((storage: StorageInstance) => storage.is_active));
        }
      })
      .catch(console.error);
  }, []);

  const handleSelect = (selection: { folderId: string | null; storageId?: string }) => {
    onChange({ storageId: selection.storageId || null, folderId: selection.folderId });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`destination-storage-button w-full h-11 flex items-center gap-2.5 px-3.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer shadow-sm ${className} ${
          isLight
            ? "bg-slate-200/75 border-slate-300 text-slate-950 shadow-slate-300/30"
            : "bg-slate-800/65 border-slate-600/70 text-slate-100 shadow-black/30"
        }` }
        title={label}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="destination-storage-button__icon w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
            {selectedStorage ? getProviderIcon(selectedStorage.provider, "w-4 h-4") : <HardDrive className="w-4 h-4 text-emerald-500" />}
          </span>
          <span className="truncate text-xs font-bold tracking-tight">{label}</span>
        </span>
      </button>
      <MoveModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        folders={folders}
        itemIdsToMove={[]}
        itemType="file"
        onMoveSuccess={() => {}}
        currentLang={currentLang}
        currentTheme={currentTheme}
        mode="select"
        onSelectDestination={handleSelect}
      />
    </>
  );
}
