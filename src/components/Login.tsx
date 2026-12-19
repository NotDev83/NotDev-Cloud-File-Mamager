import React, { useState, useEffect } from "react";
import { Lock, LogIn, ShieldCheck, AlertCircle, Eye, EyeOff, Save } from "lucide-react";
import { setSessionToken, apiFetch } from "../utils/authSession";

interface LoginProps {
  onLogin: () => void;
  currentLang: "fa" | "en";
  currentTheme: "dark" | "light";
}

export default function Login({ onLogin, currentLang, currentTheme }: LoginProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);

  const isFa = currentLang === "fa";
  const isLight = currentTheme === "light";

  useEffect(() => {
    apiFetch("/api/settings/auth-status")
      .then(res => res.json())
      .then(data => {
        setIsConfigured(data.isConfigured);
      })
      .catch(err => {
        setIsConfigured(true); // default to login if failed to check
      });
  }, []);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError(isFa ? "رمز عبور باید حداقل ۸ کاراکتر باشد" : "Password must be at least 8 characters");
      return;
    }
    if (password !== confirmPassword) {
      setError(isFa ? "رمز عبور با تکرار آن تطابق ندارد" : "Passwords do not match");
      return;
    }
    setLoading(true);
    
    try {
      const res = await apiFetch("/api/settings/setup-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ newPassword: password })
      });
      const data = await res.json();
      
      if (data.success) {
        if (data.token) setSessionToken(data.token);
        setIsConfigured(true);
        onLogin();
      } else {
        setError(data.message || (isFa ? "خطا در تنظیم رمز عبور" : "Error setting password"));
      }
    } catch (err) {
      setError(isFa ? "خطا در ارتباط با سرور" : "Server connection error");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!password) {
      setError(isFa ? "لطفا رمز عبور را وارد کنید" : "Please enter a password");
      return;
    }
    setLoading(true);
    
    try {
      const res = await apiFetch("/api/settings/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      
      if (data.success) {
        if (data.token) setSessionToken(data.token);
        onLogin();
      } else {
        setError(data.message || (isFa ? "رمز عبور اشتباه است" : "Invalid password"));
      }
    } catch (err) {
      setError(isFa ? "خطا در ارتباط با سرور" : "Server connection error");
    } finally {
      setLoading(false);
    }
  };

  if (isConfigured === null) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 w-full h-screen">
        <span className="w-8 h-8 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin"></span>
      </div>
    );
  }

  if (isConfigured === false) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 w-full h-screen relative z-10" style={{ direction: isFa ? "rtl" : "ltr" }}>
        <div className={`w-full max-w-md p-8 rounded-3xl border shadow-2xl backdrop-blur-xl ${
          isLight ? "bg-white/80 border-slate-400" : "bg-slate-900/60 border-slate-800/80"
        }`}>
          <div className="flex justify-center mb-6">
            <div className={`p-4 rounded-2xl ${isLight ? "bg-emerald-50 text-emerald-600" : "bg-emerald-500/20 text-emerald-400"}`}>
              <ShieldCheck className="w-10 h-10" />
            </div>
          </div>
          
          <h2 className="text-2xl font-bold text-center mb-2">
            {isFa ? "تنظیم رمز عبور مدیر" : "Set Admin Password"}
          </h2>
          <p className={`text-center text-sm mb-8 ${isLight ? "text-black" : "text-slate-400"}`}>
            {isFa ? "برای اولین ورود، یک رمز عبور جدید تنظیم کنید" : "For your first login, please set a new password"}
          </p>

          <form onSubmit={handleSetup} className="space-y-5">
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder={isFa ? "رمز عبور..." : "Password..."}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`w-full border rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                  isFa ? "pl-4 pr-12 text-right" : "pr-12 pl-12 text-left"
                } ${
                  isLight
                    ? "bg-slate-50 border-slate-400 text-black"
                    : "bg-slate-950/60 border-slate-800 text-white"
                }`}
              />
              <Lock className={`absolute top-3.5 w-5 h-5 text-slate-400 ${isFa ? "right-4" : "left-4"}`} />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className={`absolute top-3.5 w-5 h-5 text-slate-400 hover:text-slate-500 transition-colors cursor-pointer ${isFa ? "left-4" : "right-4"}`}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>

            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder={isFa ? "تکرار رمز عبور..." : "Confirm Password..."}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full border rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                  isFa ? "pl-4 pr-12 text-right" : "pr-12 pl-12 text-left"
                } ${
                  isLight
                    ? "bg-slate-50 border-slate-400 text-black"
                    : "bg-slate-950/60 border-slate-800 text-white"
                }`}
              />
              <Lock className={`absolute top-3.5 w-5 h-5 text-slate-400 ${isFa ? "right-4" : "left-4"}`} />
            </div>

            {error && (
              <div className={`flex items-center gap-2 p-3 rounded-xl text-xs font-semibold ${
                isLight ? "bg-red-50 text-red-600" : "bg-red-500/10 text-red-400"
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-sm transition shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              {loading ? (
                <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  <span>{isFa ? "ذخیره و ورود" : "Save and Login"}</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4 w-full h-screen relative z-10" style={{ direction: isFa ? "rtl" : "ltr" }}>
      <div className={`w-full max-w-md p-8 rounded-3xl border shadow-2xl backdrop-blur-xl ${
        isLight ? "bg-white/80 border-slate-400" : "bg-slate-900/60 border-slate-800/80"
      }`}>
        <div className="flex justify-center mb-6">
          <div className={`p-4 rounded-2xl ${isLight ? "bg-blue-50 text-blue-600" : "bg-blue-500/20 text-blue-400"}`}>
            <ShieldCheck className="w-10 h-10" />
          </div>
        </div>
        
        <h2 className="text-2xl font-bold text-center mb-2">
          {isFa ? "ورود به سیستم" : "System Login"}
        </h2>
        <p className={`text-center text-sm mb-8 ${isLight ? "text-black" : "text-slate-400"}`}>
          {isFa ? "برای دسترسی به فایل‌ها رمز عبور خود را وارد کنید" : "Enter your password to access files"}
        </p>

        <form onSubmit={handleLogin} className="space-y-5">
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder={isFa ? "رمز عبور..." : "Password..."}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full border rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-all ${
                isFa ? "pl-4 pr-12 text-right" : "pr-12 pl-12 text-left"
              } ${
                isLight
                  ? "bg-slate-50 border-slate-400 text-black"
                  : "bg-slate-950/60 border-slate-800 text-white"
              }`}
            />
            <Lock className={`absolute top-3.5 w-5 h-5 text-slate-400 ${isFa ? "right-4" : "left-4"}`} />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className={`absolute top-3.5 w-5 h-5 text-slate-400 hover:text-slate-500 transition-colors cursor-pointer ${isFa ? "left-4" : "right-4"}`}
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          {error && (
            <div className={`flex items-center gap-2 p-3 rounded-xl text-xs font-semibold ${
              isLight ? "bg-red-50 text-red-600" : "bg-red-500/10 text-red-400"
            }`}>
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-sm transition shadow-lg shadow-blue-500/20 disabled:opacity-50"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
            ) : (
              <>
                <LogIn className="w-5 h-5" />
                <span>{isFa ? "ورود" : "Login"}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
