import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Palette,
  RotateCcw,
  Upload,
  User as UserIcon,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AccessGateConfig,
  verifyAndUnlockPasscode,
} from '../utils/accessGate.ts';
import { useGlobalWallpaperBrightness } from '../utils/wallpaperBrightness.ts';
import { SITE_STYLES, useSiteStyle } from '../utils/siteStyle.ts';
import {
  AUTH_WALLPAPER_PRESETS,
  isValidAuthWallpaperUrl,
  readAuthWallpaperFileAsDataUrl,
  saveGlobalAuthWallpaper,
  useAuthWallpaper,
} from '../utils/authWallpaper.ts';
import {
  auth,
  classifyFirebaseAuthError,
  AuthErrorKind,
  isCapacitorNativePlatform,
  isVerifiedAdminUser,
  registerWithEmailAccount,
  resolveGoogleRedirectResult,
  signInWithEmailAccount,
  signInWithGoogleWithRedirectFallback,
} from '../firebase.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { TiltedPosterWall } from './TiltedPosterWall.tsx';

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
  const [siteStyleId, setSiteStyleId, siteStyleMeta] = useSiteStyle();
  const {
    config: authWallpaper,
    visuals: authWallpaperVisuals,
    selectPresetLocal,
    clearLocalOverride,
    hasLocalOverride,
  } = useAuthWallpaper();

  const isAppleTv = siteStyleId === 'apple-tv-glass';
  const isNeutralGlass = !siteStyleMeta.isLight && siteStyleId !== 'cinema-aura';
  const isAdminSession = isVerifiedAdminUser(auth.currentUser);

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

  // Compact login-screen style & wallpaper popover
  const [isStylePanelOpen, setIsStylePanelOpen] = useState<boolean>(false);
  const [adminUrlInput, setAdminUrlInput] = useState<string>('');
  const [adminBusy, setAdminBusy] = useState<boolean>(false);
  const [panelNotice, setPanelNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [brokenImageUrl, setBrokenImageUrl] = useState<string | null>(null);
  const [brokenVideoUrl, setBrokenVideoUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBrokenVideoUrl(null);
  }, [authWallpaperVisuals.videoUrl]);

  const isTiltedPosterWall = authWallpaperVisuals.splashBgType === 'poster-wall';

  const effectiveAuthImageUrl =
    authWallpaperVisuals.imageUrl && authWallpaperVisuals.imageUrl !== brokenImageUrl
      ? authWallpaperVisuals.imageUrl
      : null;

  const effectiveAuthVideoUrl =
    authWallpaperVisuals.splashBgType === 'video' &&
    authWallpaperVisuals.videoUrl &&
    isValidAuthWallpaperUrl(authWallpaperVisuals.videoUrl) &&
    authWallpaperVisuals.videoUrl !== brokenVideoUrl
      ? authWallpaperVisuals.videoUrl
      : null;

  // Backup invite code state (disabled by default; strictly optional fallback)
  const [showBackupCode, setShowBackupCode] = useState<boolean>(false);
  const [codeInput, setCodeInput] = useState<string>('');
  const [showCode, setShowCode] = useState<boolean>(false);
  const [checkingCode, setCheckingCode] = useState<boolean>(false);

  useEffect(() => {
    if (isCapacitorNativePlatform()) return;
    let active = true;
    void resolveGoogleRedirectResult().then((res) => {
      if (!active) return;
      if (res.user) {
        setRedirectStatusNote(null);
        onUnlocked();
      } else if (res.error) {
        setRedirectStatusNote(null);
        if (res.error.kind !== 'cancelled') {
          setErrorKind(res.error.kind);
          setErrorMsg(res.error.messageAr);
        }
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
    const isNativeApp = isCapacitorNativePlatform();
    const trimmedEmail = isNativeApp ? email.trim().toLowerCase() : email.trim();
    const isEmailValid = isNativeApp
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
      : Boolean(trimmedEmail && trimmedEmail.includes('@'));
    if (!isEmailValid) {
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
    if (isCapacitorNativePlatform()) {
      clearError();
      setErrorKind('credentials');
      setErrorMsg('داخل تطبيق Android يرجى تسجيل الدخول باستخدام البريد الإلكتروني وكلمة المرور مباشرة.');
      return;
    }
    setGoogleLoading(true);
    clearError();
    try {
      const result = await signInWithGoogleWithRedirectFallback();
      if (result.redirected) {
        const noteByReason: Record<string, string> = {
          mobile: 'جاري تحويلك مباشرة لصفحة تسجيل دخول Google المناسبة للهاتف...',
          iframe: 'جاري تحويلك لصفحة تسجيل دخول Google بدلاً من النافذة المنبثقة...',
          'popup-closed': 'تم إغلاق النافذة المنبثقة — جاري التحويل المباشر لصفحة تسجيل دخول Google...',
          'popup-blocked': 'تم حظر النافذة المنبثقة — جاري تحويلك مباشرة لصفحة تسجيل دخول Google...',
          unsupported: 'المتصفح الحالي لا يدعم النوافذ المنبثقة — جاري التحويل المباشر إلى Google...',
        };
        setRedirectStatusNote(
          (result.reason && noteByReason[result.reason]) ||
            'جاري تحويلك مباشرة لصفحة تسجيل دخول Google...'
        );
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

  const handleAdminUrlSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminSession) return;
    const trimmed = adminUrlInput.trim();
    if (!isValidAuthWallpaperUrl(trimmed)) {
      setPanelNotice({ type: 'error', text: 'يرجى إدخال رابط صورة مباشر وصحيح.' });
      return;
    }
    setAdminBusy(true);
    setPanelNotice(null);
    try {
      const res = await saveGlobalAuthWallpaper({
        mode: 'url',
        presetId: authWallpaper.presetId,
        wallpaperUrl: trimmed,
        clarityBoost: authWallpaper.clarityBoost,
      });
      setPanelNotice({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) setAdminUrlInput('');
    } catch (err) {
      setPanelNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر حفظ رابط خلفية الدخول.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isAdminSession) return;
    setAdminBusy(true);
    setPanelNotice(null);
    try {
      const readRes = await readAuthWallpaperFileAsDataUrl(file);
      if (readRes.ok === false) {
        setPanelNotice({ type: 'error', text: readRes.error });
        return;
      }
      const res = await saveGlobalAuthWallpaper({
        mode: 'upload',
        presetId: authWallpaper.presetId,
        dataUrl: readRes.dataUrl,
        clarityBoost: authWallpaper.clarityBoost,
      });
      setPanelNotice({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setPanelNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر رفع خلفية الدخول.',
      });
    } finally {
      setAdminBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const isBusy = submitting || googleLoading || checkingCode;

  return (
    <div
      data-site-style={siteStyleId}
      className={`min-h-screen flex items-center justify-center p-4 relative overflow-x-hidden overflow-y-auto ${
        siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white'
      }`}
      style={{
        background: authWallpaperVisuals.gradient,
        backgroundColor: '#07070a',
      }}
      dir="rtl"
    >
      {/* Isolated Auth Wallpaper Layer (completely separate from App Wallpaper) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {isTiltedPosterWall ? (
          <TiltedPosterWall />
        ) : effectiveAuthVideoUrl ? (
          <video
            key={effectiveAuthVideoUrl}
            src={effectiveAuthVideoUrl}
            poster={effectiveAuthImageUrl || undefined}
            autoPlay
            loop
            muted
            playsInline
            onError={() => setBrokenVideoUrl(effectiveAuthVideoUrl)}
            style={{
              filter: authWallpaperVisuals.filter,
            }}
            className="w-full h-full object-cover opacity-100 transition-opacity duration-300"
          />
        ) : (
          effectiveAuthImageUrl && (
            <img
              src={effectiveAuthImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBrokenImageUrl(effectiveAuthImageUrl)}
              style={{
                imageRendering: 'auto',
                filter: authWallpaperVisuals.filter,
              }}
              className="w-full h-full object-cover opacity-100 transition-opacity duration-300"
            />
          )
        )}
        <div
          className="absolute inset-0 transition-[background-color] duration-200"
          style={{
            backgroundColor:
              !isTiltedPosterWall && (effectiveAuthVideoUrl || effectiveAuthImageUrl)
                ? 'rgba(5, 5, 8, 0.28)'
                : 'rgba(5, 5, 8, 0)',
          }}
        />
      </div>

      {/* Compact Floating Styles / Auth Wallpaper Trigger */}
      <div className="fixed top-4 right-4 z-40">
        <button
          type="button"
          onClick={() => {
            setIsStylePanelOpen((prev) => !prev);
            setPanelNotice(null);
          }}
          className="glass-pill glass-pill-hover rounded-full px-3.5 py-2 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition-all"
          aria-expanded={isStylePanelOpen}
          aria-label="الأنماط وخلفية شاشة الدخول"
        >
          <Palette className="w-3.5 h-3.5 shrink-0" />
          <span>الأنماط</span>
        </button>

        {isStylePanelOpen && (
          <div
            className="mt-2 w-[300px] sm:w-[340px] max-w-[calc(100vw-2rem)] max-h-[75vh] overflow-y-auto glass-modal-panel rounded-3xl p-4 space-y-4 text-white"
            role="dialog"
            aria-label="إعدادات الأنماط وخلفية شاشة الدخول"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 shrink-0 text-white/85" />
                <span className="text-xs font-black truncate">الأنماط وخلفية الدخول</span>
              </div>
              <button
                type="button"
                onClick={() => setIsStylePanelOpen(false)}
                className="w-7 h-7 rounded-full glass-pill glass-pill-hover flex items-center justify-center cursor-pointer"
                aria-label="إغلاق القائمة"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Compact Auth Wallpaper Presets (Separate from inside App Wallpaper) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white/90">خلفية شاشة الدخول فقط</span>
                {hasLocalOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      clearLocalOverride();
                      setPanelNotice({ type: 'success', text: 'تمت العودة للخلفية الافتراضية المشتركة.' });
                    }}
                    className="text-[10px] font-bold text-white/75 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>الافتراضي</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {AUTH_WALLPAPER_PRESETS.map((preset) => {
                  const selected =
                    authWallpaper.mode === 'preset' && authWallpaper.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        selectPresetLocal(preset.id);
                        setPanelNotice({
                          type: 'success',
                          text: 'تم تطبيق الخلفية على شاشة الدخول فقط.',
                        });
                      }}
                      className={`text-right rounded-2xl border p-1.5 transition-all cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-white/20 border-white/80 ring-1 ring-white/50'
                          : 'bg-white/5 hover:bg-white/12 border-white/15 hover:border-white/35'
                      }`}
                    >
                      <div
                        className="relative h-12 w-full rounded-xl overflow-hidden border border-white/15"
                        style={{ background: preset.gradient }}
                      >
                        {preset.imageUrl && (
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                        {selected && (
                          <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-white text-neutral-950 flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-bold text-white/95 truncate px-0.5">
                        {preset.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Admin-only Custom URL / Upload for Auth Wallpaper */}
            <div className="pt-2.5 border-t border-white/15 space-y-2">
              <div className="text-[11px] font-bold text-white/85">
                رابط أو رفع مخصص (للأدمن فقط)
              </div>
              {isAdminSession ? (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAdminUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={adminBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2 px-3 rounded-full bg-white text-neutral-950 text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {adminBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>رفع صورة وتعميمها للزوار</span>
                  </button>
                  <form onSubmit={handleAdminUrlSave} className="flex items-center gap-1.5">
                    <input
                      type="url"
                      dir="ltr"
                      value={adminUrlInput}
                      onChange={(e) => setAdminUrlInput(e.target.value)}
                      placeholder="https://example.com/login-bg.jpg"
                      className="flex-1 min-w-0 glass-pill rounded-full px-3 py-1.5 text-[11px] text-white placeholder:text-white/50 focus:outline-none focus:border-white/60"
                    />
                    <button
                      type="submit"
                      disabled={adminBusy}
                      className="glass-pill glass-pill-hover rounded-full p-1.5 text-white cursor-pointer disabled:opacity-60"
                      title="حفظ رابط الخلفية"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              ) : (
                <p className="text-[10px] text-white/65 leading-relaxed">
                  يمكن للزوار اختيار الخلفيات الجاهزة أعلاه بحرية. رفع صورة أو رابط مخصص عام متاح للأدمن من قسم «الأنماط ← خلفية الدخول» بعد تسجيل الدخول.
                </p>
              )}
            </div>

            {/* Compact Site Style Switcher */}
            <div className="pt-2.5 border-t border-white/15 space-y-2">
              <div className="text-[11px] font-bold text-white/85">نمط الواجهة</div>
              <div className="flex flex-wrap gap-1.5">
                {SITE_STYLES.slice(0, 4).map((style) => {
                  const active = style.id === siteStyleId;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => setSiteStyleId(style.id)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-white text-neutral-950 border-white'
                          : 'bg-white/5 text-white/85 border-white/20 hover:bg-white/15'
                      }`}
                    >
                      {style.name.replace('نمط ', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {panelNotice && (
              <div
                className={`p-2 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 ${
                  panelNotice.type === 'success'
                    ? 'bg-white/15 border-white/35 text-white'
                    : 'bg-rose-950/50 border-rose-200/40 text-rose-100'
                }`}
              >
                {panelNotice.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{panelNotice.text}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center Stage: Prominent AniVerse+ Showcase (Tilted Poster Wall) + Adaptive Glass Login Card */}
      <div className="relative z-10 w-full max-w-md my-4 flex flex-col items-center gap-4 sm:gap-5">
        {isTiltedPosterWall && (
          <div className="flex flex-col items-center text-center select-none pointer-events-none px-4 mb-1">
            <div className="relative flex items-center justify-center">
              <div
                className="absolute -inset-6 rounded-full blur-3xl opacity-60"
                style={{
                  background:
                    'radial-gradient(circle, rgba(255,215,0,0.22) 0%, rgba(0,162,255,0.18) 50%, rgba(0,0,0,0) 80%)',
                }}
                aria-hidden="true"
              />
              <div className="relative p-2 bg-black/60 backdrop-blur-md rounded-2xl border border-white/20 shadow-[0_16px_48px_rgba(0,0,0,0.85)]">
                <BrandLogo size="lg" className="w-44 h-16 sm:w-56 sm:h-20 bg-transparent shadow-none border-0 rounded-xl" />
              </div>
            </div>
            <p className="mt-2.5 text-xs sm:text-sm font-bold text-white/85 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] max-w-xs">
              عالمك المتكامل للأنمي والمسلسلات والأفلام والمانجا
            </p>
          </div>
        )}

        {/* Main Adaptive Glass Login Card */}
        <div className="relative w-full glass-modal-panel rounded-[28px] p-6 sm:p-8 space-y-5">
          {/* Brand & Header */}
          {!isTiltedPosterWall && (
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
                <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-xs mx-auto">
                  سجّل دخولك بالبريد الإلكتروني أو حساب Google للوصول الفوري وحفظ جلستك تلقائياً.
                </p>
              </div>
            </div>
          )}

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
                ? isNeutralGlass
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'bg-white text-[#1b3268] shadow-sm'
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
                ? isNeutralGlass
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'bg-white text-[#1b3268] shadow-sm'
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
          className={`w-full py-3 px-4 rounded-full bg-white font-black text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 ${
            isNeutralGlass
              ? 'hover:bg-white/90 text-neutral-950'
              : 'hover:bg-white/90 text-[#1b3268]'
          }`}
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
        <div className="flex items-center gap-3 text-[11px] font-bold text-white/75">
          <div className="flex-1 h-px bg-white/20" />
          <span className="whitespace-nowrap shrink-0">أو عبر البريد الإلكتروني</span>
          <div className="flex-1 h-px bg-white/20" />
        </div>

        {/* Email / Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
                <UserIcon className="w-3.5 h-3.5 text-white/80 shrink-0" />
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
                className="glass-pill w-full rounded-full py-2.5 px-4 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/75 transition-colors"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-white/80 shrink-0" />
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
              className="glass-pill w-full rounded-full py-2.5 px-4 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/75 transition-colors text-left"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-white/95 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-white/80 shrink-0" />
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
                className="glass-pill w-full rounded-full py-2.5 pr-4 pl-11 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/75 transition-colors text-left"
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
            <div
              className={`p-3 rounded-2xl border text-xs font-bold text-center ${
                isAppleTv
                  ? 'bg-white/10 border-white/25 text-white'
                  : 'bg-white/10 border-white/30 text-white'
              }`}
            >
              {redirectStatusNote}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className={`p-3 rounded-2xl border text-xs font-bold flex items-start gap-2.5 leading-relaxed ${
                errorKind === 'network'
                  ? 'bg-white/10 border-white/30 text-white'
                  : errorKind === 'credentials'
                  ? 'bg-rose-950/45 border-rose-200/50 text-rose-50'
                  : 'bg-amber-950/45 border-amber-200/55 text-amber-50'
              }`}
            >
              {errorKind === 'network' ? (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-white/85" />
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
          <div className="pt-3 border-t border-white/20 space-y-3">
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
                    className="glass-pill w-full rounded-full py-2.5 px-10 text-center text-sm font-mono tracking-widest text-white placeholder:text-white/55 placeholder:tracking-normal focus:outline-none focus:border-white/75"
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
    </div>
  );
};
