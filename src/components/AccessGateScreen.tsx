import React, { useState } from 'react';
import { Lock, Eye, EyeOff, KeyRound, ShieldCheck, AlertCircle, LogIn } from 'lucide-react';
import {
  AccessGateConfig,
  verifyAndUnlockPasscode,
} from '../utils/accessGate.ts';
import {
  ADMIN_EMAIL,
  isVerifiedAdminUser,
  signInWithGoogleAdmin,
  signOutAdmin,
} from '../firebase.ts';
import { BrandLogo } from './BrandLogo.tsx';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';

interface AccessGateScreenProps {
  gateConfig: AccessGateConfig;
  onUnlocked: () => void;
}

export const AccessGateScreen: React.FC<AccessGateScreenProps> = ({
  gateConfig,
  onUnlocked,
}) => {
  const [codeInput, setCodeInput] = useState<string>('');
  const [showCode, setShowCode] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) {
      setErrorMsg('يرجى إدخال رمز الدخول أولاً.');
      return;
    }

    setChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifyAndUnlockPasscode(codeInput, gateConfig);
      if (ok) {
        onUnlocked();
      } else {
        setErrorMsg('رمز الدخول غير صحيح. تأكد من الرمز وحاول مرة أخرى.');
      }
    } catch {
      setErrorMsg('تعذر التحقق من الرمز في هذا المتصفح.');
    } finally {
      setChecking(false);
    }
  };

  const handleOwnerLogin = async () => {
    setAdminLoading(true);
    setErrorMsg(null);
    try {
      const user = await signInWithGoogleAdmin();
      if (isVerifiedAdminUser(user)) {
        onUnlocked();
      } else {
        await signOutAdmin();
        setErrorMsg(`الدخول التلقائي مخصص لبريد المالك فقط (${ADMIN_EMAIL}). يرجى إدخال رمز الدعوة.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen text-white flex items-center justify-center p-4 relative overflow-hidden"
      style={{
        background:
          'linear-gradient(145deg, #1b4692 0%, #2764be 28%, #3b84dc 58%, #4f9df0 82%, #265db2 100%)',
      }}
      dir="rtl"
    >
      {/* Ambient Sky Backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <img
          src={animeSkyBg}
          alt=""
          className="w-full h-full object-cover scale-105 blur-[2px] opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1e4c9c]/40 via-[#3278d2]/28 to-[#1a438d]/52" />
      </div>

      <div className="relative w-full max-w-md glass-modal-panel rounded-[28px] p-6 sm:p-8 space-y-6">
        {/* Brand & Lock Emblem */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl glass-azure-panel flex items-center justify-center text-white">
              <Lock className="w-8 h-8" />
            </div>
            <div className="absolute -bottom-2 -left-2">
              <BrandLogo size="xs" />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full glass-pill text-white whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-100" />
              <span>دخول خاص بالمدعوين فقط</span>
            </span>

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight pt-1">
              منصة AniVerse الخاصة
            </h1>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
              هذا الموقع محمي برمز دخول خاص. أدخل الكود الذي حصلت عليه من المشرف لفتح المكتبة.
            </p>
          </div>
        </div>

        {/* Passcode Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-sky-100" />
              <span>رمز الدخول (كود الدعوة):</span>
            </label>

            <div className="relative">
              <input
                type={showCode ? 'text' : 'password'}
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="أدخل رمز الدخول..."
                autoFocus
                autoComplete="off"
                dir="ltr"
                className="glass-pill w-full rounded-full py-3 px-11 text-center text-lg font-mono tracking-[0.25em] text-white placeholder:text-white/60 placeholder:tracking-normal placeholder:text-xs focus:outline-none focus:border-white/75 transition-colors"
              />

              <button
                type="button"
                onClick={() => setShowCode((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-white/75 hover:text-white transition-colors cursor-pointer"
                title={showCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-white/15 border border-white/40 text-white text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-sky-100" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={checking}
            className="w-full py-3 px-4 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>{checking ? 'جاري التحقق من الرمز...' : 'فتح الدخول للموقع'}</span>
          </button>
        </form>

        {/* Owner Direct Sign-In */}
        <div className="pt-4 border-t border-white/25 flex flex-col items-center gap-2 text-center">
          <button
            type="button"
            onClick={handleOwnerLogin}
            disabled={adminLoading}
            className="text-xs font-bold text-white/85 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{adminLoading ? 'جاري فتح نافذة Google...' : 'دخول مالك الموقع مباشرة (Google)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
