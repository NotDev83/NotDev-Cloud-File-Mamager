import React from "react";
import { Send, LogOut, RefreshCw, CheckCircle2, Info, ChevronUp, ChevronDown, AlertCircle, ExternalLink, Smartphone, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { CloudStorageSettings as CloudSettingsType, CloudStorageQuota, StorageTarget } from "../types";
import { TelegramIcon } from "./DestinationStorageSelector";

interface TelegramCloudCardProps {
  config: CloudSettingsType;
  setConfig: React.Dispatch<React.SetStateAction<CloudSettingsType>>;
  quotas: Record<string, CloudStorageQuota | null>;
  setQuotas: React.Dispatch<React.SetStateAction<Record<string, CloudStorageQuota | null>>>;
  isLight: boolean;
  isFa: boolean;
  showSecrets: Record<string, boolean>;
  toggleSecret: (field: string) => void;
  handleDisconnectService: (service: StorageTarget) => void;
  handleTestService: (service: StorageTarget, customCfg?: CloudSettingsType, silent?: boolean) => void;
  testLoading: Record<string, boolean>;
  expandedGuide: string | null;
  setExpandedGuide: (guide: string | null) => void;
  setShowTgModal: (show: boolean) => void;
  handleRefreshService?: (service: StorageTarget) => void;
  refreshingService?: boolean;
  handleSaveService?: (service: StorageTarget) => void;
  savingService?: boolean;
}

export const TelegramCloudCard: React.FC<TelegramCloudCardProps> = ({
  config,
  setConfig,
  quotas,
  setQuotas,
  isLight,
  isFa,
  showSecrets,
  toggleSecret,
  handleDisconnectService,
  handleTestService,
  testLoading,
  expandedGuide,
  setExpandedGuide,
  setShowTgModal,
  handleRefreshService,
  refreshingService = false,
  handleSaveService,
  savingService = false,
}) => {
  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const isConnectedStrict = !!(
    
    ((config.telegramMode === "user" && (config.telegramSessionString?.trim() || quotas.telegram?.connected)) ||
      (config.telegramMode !== "user" && config.telegramBotToken?.trim())) &&
    quotas.telegram?.connected
  );

  const remoteUsedBytes = quotas.telegram?.remoteUploadedBytes ?? quotas.telegram?.usedBytes ?? 0;

  return (
    <div
      className={`p-6 rounded-2xl border transition-all ${
        isLight ? "bg-white border-slate-400 shadow-sm" : "bg-slate-900/60 border-slate-800 shadow-xl"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 mb-5 border-slate-400 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 flex items-center justify-center shrink-0 border border-sky-500/20 shadow-xs">
            <TelegramIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold">{isFa ? "تلگرام ابری (Telegram Cloud)" : "Telegram Cloud"}</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-500 font-semibold border border-blue-500/20">
                {isFa ? "نامحدود / بدون تحریم" : "Unlimited Storage"}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFa
                ? "ارسال و ذخیره‌سازی مستقیم فایل‌ها در تلگرام با ربات بات‌فادر یا سشن کاربری"
                : "Direct stream upload to Telegram via Bot API or MTProto user session"}
            </p>
          </div>
        </div>

        {/* Dedicated Refresh & Toggle Switch */}
        <div className="flex items-center gap-3">
          {handleRefreshService && (
            <button
              type="button"
              onClick={() => handleRefreshService("telegram")}
              disabled={refreshingService}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                isLight
                  ? "bg-slate-100 hover:bg-slate-200 border-slate-400 text-black"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
              }`}
              title={isFa ? "بروزرسانی وضعیت تلگرام" : "Refresh Telegram status"}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingService ? "animate-spin text-sky-400" : ""}`} />
              <span className="hidden sm:inline">{isFa ? "رفرش" : "Refresh"}</span>
            </button>
          )}

        </div>
      </div>

      {/* Mode Selector: Bot API vs MTProto */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-400 dark:border-slate-800 w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setConfig((prev) => ({ ...prev, telegramMode: "bot" }))}
            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              (config.telegramMode || "bot") === "bot"
                ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            {isFa ? "ربات تلگرام (Bot API - بدون تحریم)" : "Telegram Bot API (Recommended)"}
          </button>

          <button
            type="button"
            onClick={() => setConfig((prev) => ({ ...prev, telegramMode: "user" }))}
            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              config.telegramMode === "user"
                ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            {isFa ? "اکانت شخصی (MTProto Userbot)" : "User Account (MTProto)"}
          </button>
        </div>

        {/* Mode A: Telegram Bot API Fields */}
        {(config.telegramMode || "bot") === "bot" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Telegram Bot Token <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showSecrets["tgBotToken"] ? "text" : "password"}
                    dir="ltr"
                    value={config.telegramBotToken || ""}
                    onChange={(e) => setConfig((prev) => ({ ...prev, telegramBotToken: e.target.value }))}
                    placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
                    className={`w-full pl-3.5 pr-10 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                      isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => toggleSecret("tgBotToken")}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showSecrets["tgBotToken"] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Chat ID / Channel ID <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.telegramChatId || ""}
                  onChange={(e) => setConfig((prev) => ({ ...prev, telegramChatId: e.target.value }))}
                  placeholder={isFa ? "-100xxxxxxxxxx یا آیدی کانال @mychannel یا آیدی عددی شما" : "-100xxxxxxxxxx or @channelname"}
                  className={`w-full px-3.5 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                    isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                  }`}
                />
              </div>
            </div>

            {/* Test Connection / Disconnect for Bot */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {isConnectedStrict ? (
                <button
                  type="button"
                  onClick={() => handleDisconnectService("telegram")}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-red-600/20 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isFa ? "Disconnect From Telegram" : "Disconnect From Telegram"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTestService("telegram")}
                  disabled={testLoading.telegram}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-50"
                >
                  {testLoading.telegram ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{isFa ? "تست توکن و اتصال به ربات" : "Test Bot Connection"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpandedGuide(expandedGuide === "telegram_bot" ? null : "telegram_bot")}
                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-sky-500 transition-colors"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{isFa ? "راهنمای ساخت ربات و دریافت Chat ID" : "How to create Bot & get Chat ID"}</span>
                {expandedGuide === "telegram_bot" ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Quota/Profile Display for Telegram Bot */}
            {quotas.telegram && (
              <div
                className={`p-4 rounded-xl border mt-3 space-y-2 transition-all ${
                  isConnectedStrict
                    ? isLight
                      ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                      : "bg-emerald-950/30 border-emerald-800/60 text-emerald-200"
                    : isLight
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-red-950/40 border-red-800/50 text-red-300"
                }`}
              >
                {isConnectedStrict ? (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-semibold">
                      <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>Connected</span>
                        <span className="opacity-90 font-normal">({quotas.telegram.accountName})</span>
                      </span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                        {isFa ? "حجم آپلودهای ریموت: " : "Remote Uploaded: "}
                        {formatBytes(remoteUsedBytes)} / {isFa ? "نامحدود" : "Unlimited"}
                      </span>
                    </div>

                    {/* Visual Progress / Activity Indicator */}
                    <div className="w-full bg-slate-200 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-sky-500 h-full rounded-full transition-all duration-500 w-full opacity-80" />
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-300/80">
                      <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-400 font-mono text-[10px] font-bold shrink-0">
                        Telegram Bot Active
                      </span>
                      <span className="truncate">{quotas.telegram.details}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                    <span className="font-medium">{quotas.telegram.error || (isFa ? "سرویس غیرفعال یا متصل نشده است" : "Service disabled or not connected")}</span>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Step-by-Step Guide for Bot */}
            {expandedGuide === "telegram_bot" && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950 border-slate-800"
                }`}
              >
                <div className="font-bold text-sky-500 flex items-center gap-2">
                  <ExternalLink className="w-4 h-4" />
                  <span>{isFa ? "مراحل ساخت ربات در تلگرام بدون نیاز به شماره و تحریم:" : "Steps to setup Telegram Bot:"}</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>
                    {isFa ? "در تلگرام به ربات " : "Open "}
                    <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-sky-500 font-bold underline">
                      @BotFather
                    </a>
                    {isFa ? " پیام دهید و دستور /newbot را بفرستید." : " in Telegram and send /newbot."}
                  </li>
                  <li>
                    {isFa ? "نام و یوزرنیم ربات را تعیین کرده و توکن دریافتی (Bot Token) را در فیلد بالا کپی کنید." : "Choose name and username, then copy your token into the field above."}
                  </li>
                  <li>
                    {isFa
                      ? "ربات را در کانال یا گروه مقصد ادمین کنید یا ربات را استارت بزنید و Chat ID آن را وارد کنید."
                      : "Add the bot as admin to your target channel/group or start the bot and enter its Chat ID."}
                  </li>
                </ol>
              </div>
            )}
          </div>
        ) : (
          /* Mode B: Telegram MTProto Userbot Fields */
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Telegram API ID <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.telegramApiId || ""}
                  onChange={(e) => setConfig((prev) => ({ ...prev, telegramApiId: e.target.value }))}
                  placeholder="12345678"
                  className={`w-full px-3.5 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                    isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Telegram API HASH <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showSecrets["tgApiHash"] ? "text" : "password"}
                    dir="ltr"
                    value={config.telegramApiHash || ""}
                    onChange={(e) => setConfig((prev) => ({ ...prev, telegramApiHash: e.target.value }))}
                    placeholder="0123456789abcdef0123456789abcdef"
                    className={`w-full pl-3.5 pr-10 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                      isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => toggleSecret("tgApiHash")}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showSecrets["tgApiHash"] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Session String ({isFa ? "رشته سشن احراز هویت شده" : "Authenticated Session String"})
                </label>
                <div className="relative">
                  <input
                    type={showSecrets["tgSession"] ? "text" : "password"}
                    dir="ltr"
                    value={config.telegramSessionString || ""}
                    onChange={(e) => setConfig((prev) => ({ ...prev, telegramSessionString: e.target.value }))}
                    placeholder={isFa ? "با دکمه ورود زیر خودکار تولید می‌شود..." : "Auto-generated after logging in below..."}
                    className={`w-full pl-3.5 pr-10 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                      isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => toggleSecret("tgSession")}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showSecrets["tgSession"] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isFa ? "شناسه چت / کانال مقصد (Target Chat / Channel ID)" : "Target Chat / Channel ID"}
                  </label>
                  <span className="text-[10px] text-sky-500 font-mono">
                    {isFa ? "پیش‌فرض: me" : "Default: me"}
                  </span>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={config.telegramChatId || ""}
                  onChange={(e) => setConfig((prev) => ({ ...prev, telegramChatId: e.target.value }))}
                  placeholder={isFa ? "me یا شناسه عددی مانند 1001234567890- یا @channel" : "me or -1001234567890 or @channel"}
                  className={`w-full px-3.5 py-2 rounded-xl text-xs border outline-none font-mono text-left transition-colors ${
                    isLight ? "bg-slate-50 border-slate-400 focus:border-sky-500" : "bg-slate-950/60 border-slate-700 focus:border-sky-500 text-white"
                  }`}
                />
              </div>
            </div>

            {/* MTProto Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTgModal(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{isFa ? "ورود با شماره و تولید سشن" : "Login & Auto-Generate Session"}</span>
                </button>

                {isConnectedStrict ? (
                  <button
                    type="button"
                    onClick={() => handleDisconnectService("telegram")}
                    className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-red-600/20 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isFa ? "Disconnect" : "Disconnect"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleTestService("telegram")}
                    disabled={testLoading.telegram}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-50"
                  >
                    {testLoading.telegram ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{isFa ? "تست سشن" : "Test Session"}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setExpandedGuide(expandedGuide === "telegram_user" ? null : "telegram_user")}
                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-sky-500 transition-colors"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{isFa ? "راهنمای دریافت API ID و Hash" : "How to get Telegram API ID & Hash"}</span>
                {expandedGuide === "telegram_user" ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Quota/Profile Display for MTProto */}
            {quotas.telegram && (
              <div
                className={`p-4 rounded-xl border mt-3 space-y-2 transition-all ${
                  isConnectedStrict
                    ? isLight
                      ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                      : "bg-emerald-950/30 border-emerald-800/60 text-emerald-200"
                    : isLight
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-red-950/40 border-red-800/50 text-red-300"
                }`}
              >
                {isConnectedStrict ? (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-semibold">
                      <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>Connected</span>
                        <span className="opacity-90 font-normal">({quotas.telegram.accountName})</span>
                      </span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                        {isFa ? "حجم آپلودهای ریموت: " : "Remote Uploaded: "}
                        {formatBytes(remoteUsedBytes)} / {isFa ? "نامحدود" : "Unlimited"}
                      </span>
                    </div>

                    <div className="w-full bg-slate-200 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-sky-500 h-full rounded-full transition-all duration-500 w-full opacity-80" />
                    </div>

                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300/80">{quotas.telegram.details}</p>
                  </>
                ) : (
                  <div className="text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                    <span className="font-medium">{quotas.telegram.error || (isFa ? "سرویس غیرفعال یا متصل نشده است" : "Service disabled or not connected")}</span>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Step-by-Step Guide for User */}
            {expandedGuide === "telegram_user" && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                  isLight ? "bg-white border-slate-400 shadow-sm shadow-slate-200/50" : "bg-slate-950 border-slate-800"
                }`}
              >
                <div className="font-bold text-sky-500 flex items-center gap-2">
                  <ExternalLink className="w-4 h-4" />
                  <span>{isFa ? "مراحل دریافت API ID و Hash تلگرام:" : "Steps to get Telegram API ID & Hash:"}</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>
                    {isFa ? "به سایت رسمی " : "Visit "}
                    <a href="https://my.telegram.org" target="_blank" rel="noreferrer" className="text-sky-500 underline">
                      my.telegram.org
                    </a>
                    {isFa ? " بروید و با شماره همراه خود لاگین کنید." : " and log in with your phone number."}
                  </li>
                  <li>
                    {isFa ? "به بخش API development tools رفته و یک اپ بسازید تا api_id و api_hash را دریافت کنید." : "Go to API development tools and create an app to obtain api_id & api_hash."}
                  </li>
                  <li>
                    {isFa ? "سپس با زدن دکمه «ورود با شماره و تولید خودکار سشن» کد ورود را در پنل وارد کنید تا سشن دائمی ساخته شود." : "Then use the 'Login & Auto-Generate Session' button to verify and store your session."}
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Save Telegram Credentials Button */}
        {handleSaveService && (
          <div className="pt-4 mt-5 border-t border-slate-200/50 dark:border-slate-800 flex items-center justify-between gap-4">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isFa ? "کلیدها و اطلاعات فرم تلگرام پس از ذخیره اعمال می‌شوند." : "Telegram credentials will be saved."}
            </p>
            <button
              type="button"
              onClick={() => handleSaveService("telegram")}
              disabled={savingService}
              className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-50"
            >
              {savingService ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{isFa ? "ذخیره اطلاعات (Save Credentials)" : "Save Credentials"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
