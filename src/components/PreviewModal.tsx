import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { X, Download, FileText, Video, Music, Image, File, Copy, Check, Link } from "lucide-react";
import { FileItem } from "../types";
import { translations } from "../translations";
import { apiFetch } from "../utils/authSession";

interface PreviewModalProps {
  file: FileItem | null;
  onClose: () => void;
  currentLang?: "fa" | "en";
  currentTheme?: "dark" | "light";
}

export default function PreviewModal({
  file,
  onClose,
  currentLang = "fa",
  currentTheme = "dark"
}: PreviewModalProps) {
  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";
  const t = translations[currentLang];

  const [textContent, setTextContent] = useState<string>("");
  const [loadingText, setLoadingText] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Determine file suffix
  const getExtension = (name: string) => {
    const parts = name.split(".");
    return parts.length > 1 ? `.${parts.pop()?.toLowerCase()}` : "";
  };

  const ext = file ? getExtension(file.name) : "";
  const isTextFile = file && (
    file.type === "pdf" || // some converted logs
    ext === ".txt" ||
    ext === ".json" ||
    ext === ".js" ||
    ext === ".ts" ||
    ext === ".html" ||
    ext === ".css" ||
    ext === ".sh" ||
    ext === ".env"
  ) && ext !== ".pdf"; // PDF is handled natively inside iframe or download

  const previewUrl = file ? `/api/files/preview/${file.id}` : "";
  const directDownloadLink = file ? (file.direct_url || file.directDownloadUrl || file.downloadUrl) : "";

  const isPublicFile = Boolean(
    file &&
    !file.is_private &&
    !(file as any).isPrivate &&
    (file.direct_url || file.directDownloadUrl) &&
    !["gdrive", "telegram", "local", "backblaze"].includes((file.storage_provider || file.storageTarget || "").toLowerCase())
  );

  // Fetch text contents if it's a text file
  useEffect(() => {
    if (file && isTextFile) {
      setLoadingText(true);
      setTextContent("");
      apiFetch(previewUrl)
        .then((res) => res.text())
        .then((text) => {
          setTextContent(text);
          setLoadingText(false);
        })
        .catch((err) => {
          console.error("Error loading text file preview:", err);
          setTextContent(isFa ? "خطا در بارگذاری محتوای فایل متنی." : "Error loading text file contents.");
          setLoadingText(false);
        });
    }
  }, [file, isTextFile, previewUrl, isFa]);

  const handleCopyText = () => {
    if (textContent) {
      navigator.clipboard.writeText(textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyLink = () => {
    if (directDownloadLink) {
      let finalLink = directDownloadLink;
      if (!finalLink.startsWith("http://") && !finalLink.startsWith("https://")) {
        finalLink = `${window.location.origin}${finalLink}`;
      }
      navigator.clipboard.writeText(finalLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case "pdf":
        return <FileText className="w-5 h-5 text-blue-500" />;
      case "video":
        return <Video className="w-5 h-5 text-red-500" />;
      case "audio":
        return <Music className="w-5 h-5 text-amber-500" />;
      case "image":
        return <Image className="w-5 h-5 text-emerald-500" />;
      default:
        return <File className="w-5 h-5 text-slate-500" />;
    }
  };

  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  return createPortal(
    <AnimatePresence>
      {file && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: "spring", duration: 0.4 }}
            className={`relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden z-10 transition-colors ${
              isLight
                ? "bg-white border-slate-400 text-black"
                : "bg-slate-900/95 border-slate-800/80 text-white"
            }`}
            style={{ direction: isFa ? "rtl" : "ltr" }}
          >
            {/* Header */}
            <div className={`flex items-center justify-between p-4 border-b shrink-0 ${
              isLight ? "border-slate-400" : "border-slate-850"
            }`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-2 border rounded-xl ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950/50 border-slate-800"
                }`}>
                  {getFileIcon(file.type)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold truncate pr-2" title={file.name}>
                    {file.name}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {formatBytes(file.size)} • {file.type.toUpperCase()}
                  </p>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2">
                {isPublicFile && (
                  <button
                    onClick={handleCopyLink}
                    title={isFa ? "کپی لینک مستقیم" : "Copy Direct Link"}
                    className={`p-2 border rounded-xl transition cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                      copiedLink
                        ? "border-emerald-500 bg-emerald-500/10 text-emerald-500"
                        : isLight 
                          ? "border-slate-400 hover:bg-slate-50 text-black" 
                          : "border-slate-800 hover:bg-slate-800 text-slate-300"
                    }`}
                  >
                    {copiedLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Link className="w-4 h-4 text-sky-500" />}
                  </button>
                )}

                <a
                  href={directDownloadLink}
                  download={file.name}
                  target={directDownloadLink.startsWith("http") ? "_blank" : undefined}
                  rel={directDownloadLink.startsWith("http") ? "noopener noreferrer" : undefined}
                  title={isFa ? "دانلود مستقیم" : "Direct Download"}
                  className={`p-2 border rounded-xl transition ${
                    isLight 
                      ? "border-slate-400 hover:bg-slate-50 text-black" 
                      : "border-slate-800 hover:bg-slate-800 text-slate-300"
                  }`}
                >
                  <Download className="w-4 h-4 text-blue-500" />
                </a>

                <button
                  onClick={onClose}
                  className={`p-2 border rounded-xl transition cursor-pointer ${
                    isLight 
                      ? "border-slate-400 hover:bg-slate-50 text-black" 
                      : "border-slate-800 hover:bg-slate-800 text-slate-300"
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Media Player / Body */}
            <div className={`p-6 overflow-y-auto flex-1 flex flex-col justify-center min-h-[300px] ${
              isLight ? "bg-slate-50/50" : "bg-slate-950/20"
            }`}>
              {/* Image Preview */}
              {file.type === "image" && (
                <div className="flex justify-center items-center">
                  <img
                    src={previewUrl}
                    alt={file.name}
                    className="max-h-[60vh] rounded-2xl object-contain shadow-2xl border border-slate-800/20"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80";
                    }}
                  />
                </div>
              )}

              {/* Video Player */}
              {file.type === "video" && (
                <div className="flex justify-center items-center w-full max-w-3xl mx-auto">
                  <video
                    src={previewUrl}
                    controls
                    autoPlay
                    className="w-full max-h-[60vh] bg-black rounded-2xl shadow-2xl border border-slate-800/30"
                  />
                </div>
              )}

              {/* Audio Player */}
              {file.type === "audio" && (
                <div className={`max-w-md w-full mx-auto p-6 rounded-2xl border text-center space-y-4 shadow-xl ${
                  isLight 
                    ? "bg-white border-slate-400" 
                    : "bg-slate-900 border-slate-800/80"
                }`}>
                  <div className="mx-auto w-16 h-16 bg-amber-500/10 rounded-full flex items-center justify-center border border-amber-500/20">
                    <Music className="w-8 h-8 text-amber-500 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold truncate px-4">{file.name}</h4>
                    <p className="text-[10px] text-slate-400 font-mono mt-1">{formatBytes(file.size)}</p>
                  </div>
                  <audio
                    src={previewUrl}
                    controls
                    autoPlay
                    className="w-full mt-2"
                  />
                </div>
              )}

              {/* PDF Preview inside iframe */}
              {file.type === "pdf" && ext === ".pdf" && (
                <div className="w-full h-[60vh] rounded-2xl overflow-hidden border border-slate-800/20 bg-white">
                  <iframe
                    src={previewUrl}
                    className="w-full h-full"
                    title={file.name}
                  />
                </div>
              )}

              {/* Text File Preview */}
              {isTextFile && (
                <div className="flex-1 flex flex-col min-h-[350px]">
                  {loadingText ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400 flex-1">
                      <div className="w-8 h-8 rounded-full border-2 border-t-blue-500 border-slate-200 animate-spin" />
                      <span className="text-xs">{t.loadingText}</span>
                    </div>
                  ) : (
                    <div className="flex flex-col flex-1 space-y-3">
                      <div className="flex justify-end shrink-0">
                        <button
                          onClick={handleCopyText}
                          className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-[10px] font-semibold transition cursor-pointer ${
                            isLight
                              ? "border-slate-400 hover:bg-slate-100 text-black bg-white"
                              : "border-slate-800 hover:bg-slate-800 text-slate-300 bg-slate-950/50"
                          }`}
                        >
                          {copied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>{isFa ? "کپی شد" : "Copied"}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{isFa ? "کپی کردن کد" : "Copy Code"}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className={`flex-1 overflow-auto rounded-2xl border p-4 text-left font-mono text-xs select-text whitespace-pre-wrap ${
                        isLight
                          ? "bg-slate-950 text-slate-200 border-slate-400"
                          : "bg-slate-950 text-slate-200 border-slate-850"
                      }`}>
                        {textContent || (isFa ? "(فایل متنی خالی است)" : "(Empty text file)")}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Fallback Screen for non-previewable files */}
              {!isTextFile && file.type !== "image" && file.type !== "video" && file.type !== "audio" && (ext !== ".pdf" || file.type !== "pdf") && (
                <div className="text-center py-12 space-y-4 max-w-sm mx-auto">
                  <div className={`w-14 h-14 rounded-2xl border mx-auto flex items-center justify-center ${
                    isLight ? "bg-slate-100 border-slate-400" : "bg-slate-950/40 border-slate-800"
                  }`}>
                    <File className="w-7 h-7 text-slate-400" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold">{isFa ? "عدم پشتیبانی از پیش‌نمایش" : "Preview Unavailable"}</h4>
                    <p className="text-[10px] text-slate-400">
                      {t.previewError}
                    </p>
                  </div>
                  <div className="pt-2 flex justify-center gap-2">
                    <a
                      href={directDownloadLink}
                      download={file.name}
                      target={directDownloadLink.startsWith("http") ? "_blank" : undefined}
                      rel={directDownloadLink.startsWith("http") ? "noopener noreferrer" : undefined}
                      className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition shadow-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isFa ? "دانلود مستقیم فایل" : "Download File"}</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
