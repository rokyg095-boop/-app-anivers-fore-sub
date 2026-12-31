import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  User as UserIcon,
  UserPlus,
  WifiOff,
  Lock,
} from 'lucide-react';
import {
  AccessGateConfig,
  verifyAndUnlockPasscode,
} from '../utils/accessGate.ts';
import { useGlobalWallpaperBrightness } from '../utils/wallpaperBrightness.ts';
import {
  resolveSiteBackgroundImageUrl,
  useSiteBackground,
} from '../utils/siteBackground.ts';
import {
  classifyFirebaseAuthError,
  AuthErrorKind,
  registerWithEmailAccount,
  resolveGoogleRedirectResult,
  signInWithEmailAccount,
  signInWithGoogleWithRedirectFallback,
} from '../firebase.ts';
import { BrandLogo } from './BrandLogo.tsx';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';

interface AccessGateScreenProps {
  gateConfig: AccessGateConfig;
  onUnlocked: () => void;
}

type AuthMode = 'signin' | 'signup';

export const AccessGateScreen: React.FC<AccessGateScreenProps> = ({
  gateConfig,
  onUnlocked,
}) => {
  useGlobalWallpaperBrightness();
  const [siteBgConfig] = useSiteBackground();
  const activeGateWallpaper = resolveSiteBackgroundImageUrl(siteBgConfig) || animeSkyBg;
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [redirectStatusNote, setRedirectStatusNote] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<AuthErrorKind | null>(null);

  // Backup invite code state (disabled by default; strictly optional fallback)
  const [showBackupCode, setShowBackupCode] = useState<boolean>(false);
  const [codeInput, setCodeInput] = useState<string>('');
  const [showCode, setShowCode] = useState<boolean>(false);
  const [checkingCode, setCheckingCode] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    void resolveGoogleRedirectResult().then((res) => {
      if (!active) return;
      if (res.user) {
        onUnlocked();
      } else if (res.error && res.error.kind !== 'cancelled') {
        setErrorKind(res.error.kind);
        setErrorMsg(res.error.messageAr);
      }
    });
    return () => {
      active = false;
    };
  }, [onUnlocked]);

  const clearError = () => {
    if (errorMsg) {
      setErrorMsg(null);
      setErrorKind(null);
    }
    if (redirectStatusNote) {
      setRedirectStatusNote(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorKind('credentials');
      setErrorMsg('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorKind('credentials');
      setErrorMsg('يرجى إدخال كلمة مرور مكوّنة من 6 أحرف أو أرقام على الأقل.');
      return;
    }

    setSubmitting(true);
    clearError();
    try {
      if (mode === 'signup') {
        await registerWithEmailAccount(trimmedEmail, password, displayName);
      } else {
        await signInWithEmailAccount(trimmedEmail, password);
      }
      onUnlocked();
    } catch (err) {
      const classified = classifyFirebaseAuthError(err);
      setErrorKind(classified.kind);
      setErrorMsg(classified.messageAr);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    clearError();
    try {
      const result = await signInWithGoogleWithRedirectFallback();
      if (result.redirected) {
        setRedirectStatusNote('تم حظر النافذة المنبثقة — جاري تحويلك مباشرة لصفحة تسجيل دخول Google...');
        return;
      }
      if (result.user) {
        onUnlocked();
      }
    } catch (err) {
      const classified = classifyFirebaseAuthError(err);
      setErrorKind(classified.kind);
      setErrorMsg(classified.messageAr);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleBackupCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) {
      setErrorKind('credentials');
      setErrorMsg('يرجى إدخال رمز الدعوة الاحتياطي أولاً.');
      return;
    }

    setCheckingCode(true);
    clearError();
    try {
      const ok = await verifyAndUnlockPasscode(codeInput, gateConfig);
      if (ok) {
        onUnlocked();
      } else {
        setErrorKind('credentials');
        setErrorMsg('رمز الدعوة غير صحيح. يمكنك الدخول بالبريد الإلكتروني أو حساب Google مباشرة.');
      }
    } catch {
      setErrorKind('network');
      setErrorMsg('تعذر التحقق من رمز الدعوة في هذا المتصفح حالياً.');
    } finally {
      setCheckingCode(false);
    }
  };

  const isBusy = submitting || googleLoading || checkingCode;

  return (
    <div
      className="min-h-screen text-white flex items-center justify-center p-4 relative overflow-x-hidden overflow-y-auto"
      style={{
        background:
          'linear-gradient(145deg, #1b4692 0%, #2764be 28%, #3b84dc 58%, #4f9df0 82%, #265db2 100%)',
      }}
      dir="rtl"
    >
      {/* Sharp Unblurred Sky / Global Admin Wallpaper */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <img
          src={activeGateWallpaper}
          alt=""
          referrerPolicy="no-referrer"
          style={{
            imageRendering: 'auto',
            filter: 'var(--aniverse-bg-filter)',
          }}
          className="aniverse-global-bg-layer w-full h-full object-cover opacity-100"
        />
        <div className="aniverse-global-bg-dimmer absolute inset-0 transition-[background-color] duration-200" />
      </div>

      <div className="relative w-full max-w-md glass-modal-panel rounded-[28px] p-6 sm:p-8 space-y-5 my-4">
        {/* Brand & Header */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl glass-azure-panel flex items-center justify-center text-white shadow-md">
              <BrandLogo size="md" />
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-sm">
              مرحباً بك في AniVerse
            </h1>
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-xs mx-auto">
              سجّل دخولك بالبريد الإلكتروني أو حساب Google للوصول الفوري وحفظ جلستك تلقائياً.
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full glass-pill">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setMode('signin');
              clearError();
            }}
            className={`py-2 px-3 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
              mode === 'signin'
                ? 'bg-white text-[#1b3268] shadow-sm'
                : 'text-white/90 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>تسجيل الدخول</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setMode('signup');
              clearError();
            }}
            className={`py-2 px-3 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
              mode === 'signup'
                ? 'bg-white text-[#1b3268] shadow-sm'
                : 'text-white/90 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>إنشاء حساب جديد</span>
          </button>
        </div>

        {/* Google Sign-In Primary Option */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isBusy}
          className="w-full py-3 px-4 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-black text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          <span>{googleLoading ? 'جاري فتح نافذة Google...' : 'المتابعة بحساب Google'}</span>
        </button>

        {/* Divider */}
        <div className="flex items-center gap-3 text-[11px] font-bold text-white/80">
          <div className="flex-1 h-px bg-white/25" />
          <span className="whitespace-nowrap shrink-0">أو عبر البريد الإلكتروني</span>
          <div className="flex-1 h-px bg-white/25" />
        </div>

        {/* Email / Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
                <UserIcon className="w-3.5 h-3.5 text-sky-100 shrink-0" />
                <span>الاسم (اختياري):</span>
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  clearError();
                }}
                placeholder="مثال: أحمد"
                maxLength={60}
                autoComplete="name"
                className="glass-pill w-full rounded-full py-2.5 px-4 text-sm text-white placeholder:text-white/60 focus:outline-none focus:border-white/75 transition-colors"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-sky-100 shrink-0" />
              <span>البريد الإلكتروني:</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearError();
              }}
              placeholder="name@example.com"
              autoComplete="email"
              dir="ltr"
              required
              className="glass-pill w-full rounded-full py-2.5 px-4 text-sm text-white placeholder:text-white/60 focus:outline-none focus:border-white/75 transition-colors text-left"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-sky-100 shrink-0" />
              <span>كلمة المرور:</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError();
                }}
                placeholder="6 أحرف أو أرقام على الأقل"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                dir="ltr"
                minLength={6}
                required
                className="glass-pill w-full rounded-full py-2.5 pr-4 pl-11 text-sm text-white placeholder:text-white/60 focus:outline-none focus:border-white/75 transition-colors text-left"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/75 hover:text-white transition-colors cursor-pointer"
                title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {redirectStatusNote && (
            <div className="p-3 rounded-2xl border bg-sky-950/40 border-sky-200/50 text-sky-50 text-xs font-bold text-center">
              {redirectStatusNote}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className={`p-3 rounded-2xl border text-xs font-bold flex items-start gap-2.5 leading-relaxed ${
                errorKind === 'network'
                  ? 'bg-sky-950/45 border-sky-200/50 text-sky-50'
                  : errorKind === 'credentials'
                  ? 'bg-rose-950/45 border-rose-200/50 text-rose-50'
                  : 'bg-amber-950/45 border-amber-200/55 text-amber-50'
              }`}
            >
              {errorKind === 'network' ? (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-sky-200" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-200" />
              )}
              <div className="space-y-0.5">
                <div className="text-[11px] opacity-90 font-black">
                  {errorKind === 'network'
                    ? 'مشكلة اتصال مؤقتة'
                    : errorKind === 'credentials'
                    ? 'بيانات الدخول غير صحيحة'
                    : errorKind === 'config'
                    ? 'إعداد مطلوب في لوحة Firebase'
                    : 'تعذّر تسجيل الدخول'}
                </div>
                <div>{errorMsg}</div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-full glass-indigo-panel hover:border-white text-white font-black text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {mode === 'signup' ? (
              <UserPlus className="w-4 h-4 shrink-0" />
            ) : (
              <LogIn className="w-4 h-4 shrink-0" />
            )}
            <span>
              {submitting
                ? mode === 'signup'
                  ? 'جاري إنشاء الحساب...'
                  : 'جاري تسجيل الدخول...'
                : mode === 'signup'
                ? 'إنشاء الحساب والدخول'
                : 'تسجيل الدخول'}
            </span>
          </button>
        </form>

        {/* Optional Backup Invite Code (disabled by default; strictly secondary) */}
        {gateConfig.enabled && (
          <div className="pt-3 border-t border-white/25 space-y-3">
            <button
              type="button"
              onClick={() => {
                setShowBackupCode((prev) => !prev);
                clearError();
              }}
              className="w-full text-center text-xs font-bold text-white/80 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>{showBackupCode ? 'إخفاء رمز الدعوة الاحتياطي' : 'هل لديك رمز دعوة احتياطي؟'}</span>
            </button>

            {showBackupCode && (
              <form onSubmit={handleBackupCodeSubmit} className="space-y-2.5">
                <div className="relative">
                  <input
                    type={showCode ? 'text' : 'password'}
                    value={codeInput}
                    onChange={(e) => {
                      setCodeInput(e.target.value);
                      clearError();
                    }}
                    placeholder="رمز الدعوة الاحتياطي"
                    autoComplete="off"
                    dir="ltr"
                    className="glass-pill w-full rounded-full py-2.5 px-10 text-center text-sm font-mono tracking-widest text-white placeholder:text-white/60 placeholder:tracking-normal focus:outline-none focus:border-white/75"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode((prev) => !prev)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-white/75 hover:text-white cursor-pointer"
                  >
                    {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2 px-4 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {checkingCode ? 'جاري التحقق...' : 'الدخول بالرمز الاحتياطي'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
