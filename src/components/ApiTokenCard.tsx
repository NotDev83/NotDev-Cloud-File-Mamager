import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Copy, ShieldCheck, RefreshCw, Trash2, AlertTriangle, ChevronDown } from "lucide-react";
import { apiFetch } from "../utils/authSession";

type Scope = "read" | "write" | "delete" | "backup";
interface Props { currentLang: "fa" | "en"; currentTheme: "dark" | "light"; }

export default function ApiTokenCard({ currentLang, currentTheme }: Props) {
  const isFa = currentLang === "fa";
  const light = currentTheme === "light";
  const [configured, setConfigured] = useState(false);
  const [activeScopes, setActiveScopes] = useState<Scope[]>([]);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [selected, setSelected] = useState<Scope[]>(["read"]);
  const [revealedToken, setRevealedToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch("/api/developer-token/status");
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to load API token status.");
      setConfigured(Boolean(data.configured));
      setActiveScopes(Array.isArray(data.scopes) ? data.scopes : []);
      if (data.configured && Array.isArray(data.scopes)) setSelected(data.scopes);
      setCreatedAt(data.createdAt || null);
    } catch (e) {
      setError(true);
      setNotice(e instanceof Error ? e.message : "Request failed.");
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const toggleScope = (scope: Scope) => {
    setSelected(current => current.includes(scope) ? current.filter(item => item !== scope) : [...current, scope]);
  };

  const generate = async () => {
    if (!selected.length) {
      setError(true);
      setNotice(isFa ? "حداقل یک مجوز را انتخاب کنید." : "Select at least one permission.");
      return;
    }
    setBusy(true); setNotice(""); setError(false); setRevealedToken("");
    try {
      const response = await apiFetch("/api/developer-token/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scopes: selected })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Token generation failed.");
      setRevealedToken(data.token);
      setConfigured(true);
      setActiveScopes(data.scopes || selected);
      setCreatedAt(new Date().toISOString());
      setNotice(isFa ? "توکن ساخته شد. همین حالا آن را کپی و در محل امن نگهداری کنید؛ بعداً قابل نمایش نیست." : "Token created. Copy it now and store it securely; it cannot be displayed again.");
    } catch (e) {
      setError(true); setNotice(e instanceof Error ? e.message : "Request failed.");
    } finally { setBusy(false); }
  };

  const revoke = async () => {
    if (!window.confirm(isFa ? "توکن فعلی فوراً باطل شود؟ برنامه‌هایی که از آن استفاده می‌کنند دیگر دسترسی نخواهند داشت." : "Revoke the current token now? Any integration using it will lose access.")) return;
    setBusy(true); setNotice(""); setError(false);
    try {
      const response = await apiFetch("/api/developer-token/revoke", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Token revocation failed.");
      setConfigured(false); setActiveScopes([]); setCreatedAt(null); setRevealedToken("");
      setNotice(isFa ? "توکن باطل شد." : "API token revoked.");
    } catch (e) {
      setError(true); setNotice(e instanceof Error ? e.message : "Request failed.");
    } finally { setBusy(false); }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(revealedToken);
      setNotice(isFa ? "توکن کپی شد." : "Token copied to clipboard.");
      setError(false);
    } catch {
      setError(true);
      setNotice(isFa ? "کپی خودکار انجام نشد؛ توکن را دستی کپی کنید." : "Clipboard access failed; copy the token manually.");
    }
  };

  const card = light ? "bg-white border-slate-400 text-slate-950" : "bg-slate-900/40 border-slate-800/80 text-white";
  const field = light ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-slate-950/60 border-slate-700 text-white";
  const muted = light ? "text-slate-600" : "text-slate-400";
  const labels: Record<Scope, [string, string]> = {
    read: ["مشاهده و خواندن فایل‌ها", "List and read files"],
    write: ["ایجاد، ویرایش و تغییر نام", "Create, edit and rename"],
    delete: ["حذف فایل‌ها و پوشه‌ها", "Delete files and folders"],
    backup: ["دریافت نسخه پشتیبان", "Download backup"]
  };

  return (
    <section className={`md:col-span-2 border p-6 rounded-2xl backdrop-blur-md shadow-xl transition-colors duration-300 ${card}`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-xs font-bold tracking-wider uppercase opacity-80 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-500" />
            <span>{isFa ? "دسترسی API و مدیریت فایل‌ها" : "API Access & File Management"}</span>
          </h3>
          <p className={`text-[11px] mt-2 max-w-3xl ${muted}`}>
            {isFa
              ? "یک توکن مستقل از نشست ورود پنل بسازید تا از طریق API به فایل‌های پروژه دسترسی داشته باشید. مقدار اصلی توکن فقط یک‌بار نمایش داده می‌شود و فقط هش آن در دیتابیس ذخیره خواهد شد."
              : "Create an API token independent from the panel login session. The raw token is shown only once; only its SHA-256 hash is stored in the database."}
          </p>
        </div>
        <span className={`shrink-0 text-[10px] px-2.5 py-1 rounded-full border font-bold ${configured ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30" : "bg-slate-500/10 text-slate-500 border-slate-500/30"}`}>
          {configured ? (isFa ? "توکن فعال" : "TOKEN ACTIVE") : (isFa ? "بدون توکن" : "NO TOKEN")}
        </span>
      </div>

      {configured && (
        <div className={`rounded-xl border p-3 mb-4 ${field}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold">{isFa ? "مجوزهای توکن فعلی" : "Current token permissions"}</span>
            <span className={`text-[10px] ${muted}`}>{createdAt ? new Date(createdAt).toLocaleString(isFa ? "fa-IR" : "en-US") : ""}</span>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {activeScopes.map(scope => <span key={scope} className="text-[10px] px-2 py-1 rounded-lg bg-blue-500/10 text-blue-500 border border-blue-500/20">{scope}</span>)}
          </div>
        </div>
      )}

      <div className="space-y-2 mb-4">
        <p className="text-[11px] font-bold">{isFa ? "مجوزهای توکن جدید" : "Permissions for the new token"}</p>
        <div className="flex flex-row gap-2">
          {(["read", "write", "delete", "backup"] as Scope[]).map(scope => (
            <label key={scope} className={`flex flex-1 min-w-0 items-center justify-center sm:justify-start gap-1.5 px-2 py-3 rounded-xl border cursor-pointer ${field}`}>
              <input type="checkbox" checked={selected.includes(scope)} onChange={() => toggleScope(scope)} className="accent-blue-600 shrink-0" />
              <span className="text-[10px] sm:text-[11px] text-center sm:text-left leading-tight break-words">{labels[scope][isFa ? 0 : 1]}</span>
            </label>
          ))}
        </div>
      </div>

      {revealedToken && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 mb-4">
          <div className="flex items-center gap-2 text-amber-500 text-[11px] font-bold mb-2">
            <AlertTriangle className="w-4 h-4" />
            {isFa ? "این توکن فقط همین یک‌بار نمایش داده می‌شود" : "This token is shown only once"}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <code dir="ltr" className={`flex-1 min-w-0 break-all text-[11px] p-3 rounded-lg border ${field}`}>{revealedToken}</code>
            <button type="button" onClick={copyToken} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">
              <Copy className="w-3.5 h-3.5" />{isFa ? "کپی توکن" : "Copy token"}
            </button>
          </div>
        </div>
      )}

      {notice && <p className={`text-[11px] mb-3 ${error ? "text-red-500" : "text-emerald-500"}`}>{notice}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={generate} disabled={busy || selected.length === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold">
          {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
          {configured ? (isFa ? "جایگزینی و تولید توکن جدید" : "Rotate API token") : (isFa ? "تولید توکن API" : "Generate API token")}
        </button>
        {configured && <button type="button" onClick={revoke} disabled={busy} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/40 text-red-500 hover:bg-red-500/10 disabled:opacity-50 text-xs font-semibold"><Trash2 className="w-3.5 h-3.5" />{isFa ? "لغو توکن" : "Revoke token"}</button>}
        <button type="button" onClick={refresh} disabled={busy} className={`inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold ${light ? "border-slate-300 hover:bg-slate-100" : "border-slate-700 hover:bg-slate-800"}`}><RefreshCw className="w-3.5 h-3.5" />{isFa ? "بروزرسانی وضعیت" : "Refresh status"}</button>
      </div>

      <div className={`mt-5 pt-4 border-t ${light ? "border-slate-200" : "border-slate-800"}`}>
        <details className={`group rounded-xl border ${light ? "border-slate-200 bg-slate-50/70" : "border-slate-800 bg-slate-950/30"}`}>
          <summary className="list-none cursor-pointer flex items-center justify-between gap-3 px-3 py-3 text-[11px] font-bold select-none [&::-webkit-details-marker]:hidden">
            <span>{isFa ? "مسیرهای API" : "API endpoints"}</span>
            <ChevronDown className="w-4 h-4 shrink-0 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className={`border-t px-3 py-3 ${light ? "border-slate-200" : "border-slate-800"}`}>
            <div className={`text-[10px] leading-6 font-mono ${muted}`} dir="ltr">
              <div>GET /api/v1/files?path=</div>
              <div>GET /api/v1/files/content?path=</div>
              <div>PUT /api/v1/files/content</div>
              <div>POST /api/v1/files</div>
              <div>PATCH /api/v1/files/rename</div>
              <div>DELETE /api/v1/files?path=</div>
              <div>GET /api/v1/backup</div>
            </div>
            <p className={`text-[10px] mt-2 ${muted}`}>
              {isFa
                ? "تمام درخواست‌ها باید هدر Authorization: Bearer TOKEN داشته باشند. دسترسی فقط به پوشه پروژه است؛ مسیرهای خصوصی، فایل‌های محیطی، دیتابیس، اسرار و لینک‌های نمادین مسدود هستند. فایل متنی حداکثر ۲ مگابایت و بکاپ حداکثر ۲۰ مگابایت است."
                : "Send Authorization: Bearer TOKEN with every request. Access is limited to the project directory; private paths, environment files, databases, secrets and symbolic links are blocked. Text files are limited to 2 MB and backups to 20 MB."}
            </p>
          </div>
        </details>
      </div>
    </section>
  );
}
