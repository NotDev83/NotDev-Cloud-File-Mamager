import React from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  title?: string;
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  isFa: boolean;
  isLight: boolean;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  isFa,
  isLight
}) => {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed z-[9999] flex flex-col gap-2.5 w-max max-w-[calc(100vw-2.5rem)] sm:max-w-[50vw] pointer-events-none p-0 bottom-5 right-5 items-end transition-all duration-300"
      style={{ direction: isFa ? "rtl" : "ltr" }}
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === "success";
        const isError = toast.type === "error";

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto w-max max-w-full flex items-start gap-3 p-3.5 rounded-2xl border shadow-2xl backdrop-blur-md transition-all transform animate-in slide-in-from-bottom-5 duration-300 ${
              isLight
                ? "bg-white/95 border-slate-400 text-black shadow-slate-300/50"
                : "bg-slate-900/95 border-slate-800 text-white shadow-black/60"
            }`}
          >
            {/* Windows 11 style accent badge */}
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
              isSuccess
                ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                : isError
                ? "bg-red-500/15 text-red-500 border border-red-500/30"
                : "bg-blue-500/15 text-blue-500 border border-blue-500/30"
            }`}>
              {isSuccess ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : isError ? (
                <AlertCircle className="w-4 h-4" />
              ) : (
                <Info className="w-4 h-4" />
              )}
            </div>

            <div className="flex-1 min-w-0 pr-1">
              {toast.title && (
                <p className="text-xs font-bold leading-tight mb-0.5">
                  {toast.title}
                </p>
              )}
              <p className={`text-xs font-medium leading-relaxed whitespace-nowrap overflow-hidden text-ellipsis ${
                isLight ? "text-slate-950" : "text-slate-300"
              }`}>
                {toast.message}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
