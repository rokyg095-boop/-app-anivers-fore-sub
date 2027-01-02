import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Palette,
  Check,
  X,
  Sparkles,
  Image as ImageIcon,
  Upload,
  Link2,
  RotateCcw,
  AlertCircle,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
  Building2,
  Trash2,
  Film,
  LayoutGrid,
} from 'lucide-react';
import {
  SITE_STYLES,
  SiteStyleId,
  SiteStyleMeta,
  useEdgeGlassIntensity,
  useSeriesWithTrailersOnly,
} from '../utils/siteStyle.ts';
import {
  readOriginalImageFileAsDataUrl,
  isValidBackgroundImageUrl,
  saveUnifiedGlobalSiteBackground,
  SITE_BACKGROUND_PRESETS,
  SiteBackgroundPresetId,
  useSiteBackground,
} from '../utils/siteBackground.ts';
import {
  AUTH_WALLPAPER_PRESETS,
  AuthWallpaperPresetId,
  SplashBgType,
  isValidAuthWallpaperUrl,
  isValidSplashVideoUrl,
  readAuthWallpaperFileAsDataUrl,
  saveGlobalAuthWallpaper,
  useAuthWallpaper,
} from '../utils/authWallpaper.ts';
import { ENTERTAINMENT_PROVIDERS } from './ProvidersRow.tsx';
import {
  isValidProviderWallpaperUrl,
  readProviderWallpaperFile,
  useProviderWallpapers,
} from '../utils/providerWallpapers.ts';

interface StyleSelectorModalProps {
  isOpen: boolean;
  currentStyleId: SiteStyleId;
  onSelectStyle: (styleId: SiteStyleId) => void;
  onClose: () => void;
  sampleCovers?: string[];
  isOwnerAdmin?: boolean;
  initialTab?: 'styles' | 'background' | 'auth-background' | 'providers';
  focusProviderId?: string | null;
}

const StyleMiniaturePreview: React.FC<{
  styleMeta: SiteStyleMeta;
  sampleCovers: string[];
}> = ({ styleMeta, sampleCovers }) => {
  const c0 = sampleCovers[0] || '/pwa-192x192.png';
  const c1 = sampleCovers[1] || c0;
  const c2 = sampleCovers[2] || c0;

  return (
    <div
      className="relative h-28 w-full rounded-2xl overflow-hidden border border-white/10 p-2.5 flex flex-col justify-between"
      style={{ backgroundColor: styleMeta.bgHex }}
    >
      {/* Ambient Wash */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background: `radial-gradient(circle at 25% 25%, ${styleMeta.accentHex}55, transparent 60%), radial-gradient(circle at 80% 80%, ${styleMeta.secondaryHex}44, transparent 55%)`,
        }}
      />

      {styleMeta.previewType === 'wing-3d' && (
        <div className="relative z-10 flex-1 flex items-center justify-center gap-1.5" dir="ltr">
          <img
            src={c1}
            alt=""
            className="w-8 h-12 rounded-md object-cover opacity-65 -rotate-6 scale-90 border border-white/20"
            referrerPolicy="no-referrer"
          />
          <img
            src={c0}
            alt=""
            className="w-12 h-16 rounded-lg object-cover shadow-lg border-2"
            style={{ borderColor: styleMeta.accentHex }}
            referrerPolicy="no-referrer"
          />
          <img
            src={c2}
            alt=""
            className="w-8 h-12 rounded-md object-cover opacity-65 rotate-6 scale-90 border border-white/20"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {styleMeta.previewType === 'curved-fan' && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded-full bg-white/85" />
          <div className="flex items-center justify-center gap-1" dir="ltr">
            {[c1, c2, c0, c1, c2].map((src, i) => (
              <img
                key={i}
                src={src}
                alt=""
                style={{
                  transform: `translateY(${Math.abs(i - 2) * 2}px) rotate(${(i - 2) * 4}deg)`,
                }}
                className="w-6 h-10 rounded-md object-cover border border-white/25"
                referrerPolicy="no-referrer"
              />
            ))}
          </div>
        </div>
      )}

      {styleMeta.previewType === 'focal-stage' && (
        <div className="relative z-10 flex-1 flex items-center justify-between gap-2 px-1">
          <div className="space-y-1 flex-1 text-right">
            <div
              className="h-2 w-16 rounded-full"
              style={{ backgroundColor: styleMeta.accentHex }}
            />
            <div className="h-1.5 w-11 rounded-full bg-white/40" />
            <div className="flex gap-1 pt-1">
              <span className="h-3 w-7 rounded bg-white/25" />
              <span className="h-3 w-7 rounded bg-white/15" />
            </div>
          </div>
          <img
            src={c0}
            alt=""
            className="w-12 h-16 rounded-xl object-cover border border-white/50 shadow-xl -rotate-3"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {styleMeta.previewType === 'apple-tv' && (
        <div className="relative z-10 flex-1 flex flex-col justify-between overflow-hidden rounded-xl border border-white/15 bg-black/50">
          <img
            src={c0}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-55"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
          <div className="relative z-10 mt-auto p-2 flex items-end justify-between gap-2">
            <div className="space-y-1 text-right">
              <div className="h-1.5 w-14 rounded-full bg-white/90" />
              <div className="flex items-center gap-1">
                <span className="h-2.5 w-7 rounded-full bg-white/85" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/25 border border-white/35" />
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2.5 h-1 rounded-full bg-white" />
              <span className="w-1 h-1 rounded-full bg-white/40" />
              <span className="w-1 h-1 rounded-full bg-white/40" />
            </div>
          </div>
        </div>
      )}

      {(styleMeta.previewType === 'cinema' ||
        styleMeta.previewType === 'split-glass' ||
        styleMeta.previewType === 'neon-hud' ||
        styleMeta.previewType === 'light-paper') && (
        <div className="relative z-10 flex-1 flex items-end justify-between gap-2 px-1">
          <div className="space-y-1 flex-1 text-right">
            <div
              className="h-2 w-14 rounded-full"
              style={{ backgroundColor: styleMeta.accentHex }}
            />
            <div
              className={`h-1.5 w-20 rounded-full ${
                styleMeta.isLight ? 'bg-neutral-800/70' : 'bg-white/60'
              }`}
            />
            <div className="flex items-center gap-1 pt-1">
              {[c0, c1, c2].map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt=""
                  className="w-6 h-8 rounded object-cover border border-white/25"
                  referrerPolicy="no-referrer"
                />
              ))}
            </div>
          </div>
          <img
            src={c0}
            alt=""
            className="w-11 h-16 rounded-lg object-cover shadow-md border"
            style={{
              borderColor:
                styleMeta.previewType === 'neon-hud'
                  ? styleMeta.accentHex
                  : 'rgba(255,255,255,0.2)',
            }}
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </div>
  );
};

export const StyleSelectorModal: React.FC<StyleSelectorModalProps> = ({
  isOpen,
  currentStyleId,
  onSelectStyle,
  onClose,
  sampleCovers = [],
  isOwnerAdmin = false,
  initialTab = 'styles',
  focusProviderId = null,
}) => {
  const [activeTab, setActiveTab] = useState<'styles' | 'background' | 'auth-background' | 'providers'>(initialTab);
  const [bgConfig] = useSiteBackground();
  const { config: authBgConfig } = useAuthWallpaper();
  const {
    wallpapers: providerWallpapers,
    saveSlot: saveProviderSlot,
    clearSlot: clearProviderSlot,
  } = useProviderWallpapers();
  const [edgeGlassIntensity, setEdgeGlassIntensity] = useEdgeGlassIntensity();
  const [seriesWithTrailersOnly, setSeriesWithTrailersOnly] = useSeriesWithTrailersOnly();
  const isAppleTvMode = currentStyleId === 'apple-tv-glass';
  const [urlInput, setUrlInput] = useState<string>('');
  const [authUrlInput, setAuthUrlInput] = useState<string>('');
  const [splashBgTypeDraft, setSplashBgTypeDraft] = useState<SplashBgType>(authBgConfig.splashBgType);
  const [splashVideoUrlInput, setSplashVideoUrlInput] = useState<string>(authBgConfig.splashVideoUrl);
  const [authVideoPreviewError, setAuthVideoPreviewError] = useState<boolean>(false);
  const [providerUrlDrafts, setProviderUrlDrafts] = useState<Record<string, string>>({});
  const [providerPreviewErrors, setProviderPreviewErrors] = useState<Record<string, boolean>>({});
  const [uploadingProviderId, setUploadingProviderId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<boolean>(false);
  const [authPreviewError, setAuthPreviewError] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [isUnifiedSaving, setIsUnifiedSaving] = useState<boolean>(false);
  const [savingProviderId, setSavingProviderId] = useState<string | null>(null);
  const [isAuthSaving, setIsAuthSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const authFileInputRef = useRef<HTMLInputElement>(null);
  const providerFileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadProviderRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setStatusMessage(null);
    setPreviewError(false);
    setAuthPreviewError(false);
    setAuthVideoPreviewError(false);
    setProviderPreviewErrors({});
    setUrlInput(bgConfig.mode === 'url' ? bgConfig.customUrl : '');
    setAuthUrlInput(authBgConfig.mode === 'url' ? authBgConfig.wallpaperUrl : '');
    setSplashBgTypeDraft(authBgConfig.splashBgType);
    setSplashVideoUrlInput(authBgConfig.splashVideoUrl || '');
    const nextDrafts: Record<string, string> = {};
    for (const p of ENTERTAINMENT_PROVIDERS) {
      const slot = providerWallpapers[p.id];
      nextDrafts[p.id] = slot && slot.mode === 'url' ? slot.imageUrl : '';
    }
    setProviderUrlDrafts(nextDrafts);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setUrlInput(bgConfig.mode === 'url' ? bgConfig.customUrl : '');
    setAuthUrlInput(authBgConfig.mode === 'url' ? authBgConfig.wallpaperUrl : '');
    setSplashBgTypeDraft(authBgConfig.splashBgType);
    setSplashVideoUrlInput(authBgConfig.splashVideoUrl || '');
  }, [
    isOpen,
    bgConfig.mode,
    bgConfig.customUrl,
    authBgConfig.mode,
    authBgConfig.wallpaperUrl,
    authBgConfig.splashBgType,
    authBgConfig.splashVideoUrl,
  ]);

  if (!isOpen || typeof document === 'undefined') return null;

  const trimmedUrl = urlInput.trim();
  const hasValidUrlPreview = Boolean(trimmedUrl) && isValidBackgroundImageUrl(trimmedUrl);

  const handleSelectPreset = async (presetId: SiteBackgroundPresetId) => {
    if (!isOwnerAdmin) {
      setStatusMessage({
        type: 'error',
        text: 'تعديل الخلفية الموحّدة للموقع متاح للمشرفين المعتمدين فقط.',
      });
      return;
    }
    setStatusMessage(null);
    setIsUnifiedSaving(true);
    try {
      const res = await saveUnifiedGlobalSiteBackground({
        mode: 'preset',
        presetId,
        clarityBoost: bgConfig.clarityBoost,
      });
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: 'تم حفظ الخلفية الموحّدة وتعميمها فوراً على جميع المستخدمين.',
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّر حفظ الخلفية.' });
      }
    } finally {
      setIsUnifiedSaving(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwnerAdmin) return;
    setStatusMessage(null);
    setIsCompressing(true);
    setIsUnifiedSaving(true);
    try {
      const original = await readOriginalImageFileAsDataUrl(file);
      if (original.ok === false) {
        setStatusMessage({ type: 'error', text: original.error });
        return;
      }
      const res = await saveUnifiedGlobalSiteBackground({
        mode: 'upload',
        presetId: bgConfig.presetId,
        dataUrl: original.dataUrl,
        clarityBoost: bgConfig.clarityBoost,
      });
      if (res.ok) {
        setUrlInput('');
        setStatusMessage({
          type: 'success',
          text: `تم رفع الصورة بالدقة الأصلية (${original.sizeKb} KB) وتعميمها على جميع المستخدمين فوراً.`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّر رفع الخلفية وتعميمها.' });
      }
    } finally {
      setIsCompressing(false);
      setIsUnifiedSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    if (!hasValidUrlPreview) {
      setStatusMessage({
        type: 'error',
        text: 'يرجى إدخال رابط صورة مباشر وصحيح يبدأ بـ https:// أو http://',
      });
      return;
    }
    if (previewError) {
      setStatusMessage({
        type: 'error',
        text: 'تعذّر تحميل معاينة الصورة من هذا الرابط. تأكد أنه رابط صورة مباشر.',
      });
      return;
    }
    setStatusMessage(null);
    setIsUnifiedSaving(true);
    try {
      const res = await saveUnifiedGlobalSiteBackground({
        mode: 'url',
        presetId: bgConfig.presetId,
        url: trimmedUrl,
        clarityBoost: bgConfig.clarityBoost,
      });
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: 'تم حفظ رابط الخلفية الموحّدة وتعميمه للجميع فوراً.',
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّر حفظ رابط الخلفية.' });
      }
    } finally {
      setIsUnifiedSaving(false);
    }
  };

  const handleToggleClarityBoost = async () => {
    if (!isOwnerAdmin) return;
    const nextBoost = !bgConfig.clarityBoost;
    setIsUnifiedSaving(true);
    try {
      const res = await saveUnifiedGlobalSiteBackground({
        mode: 'clarity-only',
        clarityBoost: nextBoost,
      });
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: nextBoost
            ? 'تم تفعيل تحسين الوضوح الخفيف وتعميمه على الجميع.'
            : 'تم عرض الخلفية بألوانها الأصلية الصافية للجميع.',
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّر تحديث تحسين الوضوح.' });
      }
    } finally {
      setIsUnifiedSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!isOwnerAdmin) return;
    setIsUnifiedSaving(true);
    try {
      const res = await saveUnifiedGlobalSiteBackground({ mode: 'reset' });
      setUrlInput('');
      setPreviewError(false);
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: 'تمت استعادة الخلفية الموحّدة الافتراضية للجميع بنجاح.',
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّرت استعادة الافتراضي.' });
      }
    } finally {
      setIsUnifiedSaving(false);
    }
  };

  const handleSelectAuthPreset = async (presetId: AuthWallpaperPresetId) => {
    setStatusMessage(null);
    if (!isOwnerAdmin) {
      setStatusMessage({
        type: 'error',
        text: 'تعديل خلفية شاشة الدخول العامة متاح للمشرفين المعتمدين فقط.',
      });
      return;
    }
    setIsAuthSaving(true);
    try {
      const res = await saveGlobalAuthWallpaper({
        mode: 'preset',
        presetId,
        clarityBoost: authBgConfig.clarityBoost,
      });
      setStatusMessage({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر حفظ خلفية شاشة الدخول.',
      });
    } finally {
      setIsAuthSaving(false);
    }
  };

  const handleAuthUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwnerAdmin) return;
    setStatusMessage(null);
    setIsAuthSaving(true);
    try {
      const original = await readAuthWallpaperFileAsDataUrl(file);
      if (original.ok === false) {
        setStatusMessage({ type: 'error', text: original.error });
        return;
      }
      const res = await saveGlobalAuthWallpaper({
        mode: 'upload',
        presetId: authBgConfig.presetId,
        dataUrl: original.dataUrl,
        clarityBoost: authBgConfig.clarityBoost,
      });
      if (res.ok) setAuthUrlInput('');
      setStatusMessage({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر رفع خلفية شاشة الدخول.',
      });
    } finally {
      setIsAuthSaving(false);
      if (authFileInputRef.current) authFileInputRef.current.value = '';
    }
  };

  const handleApplyAuthUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    const trimmed = authUrlInput.trim();
    if (!isValidAuthWallpaperUrl(trimmed)) {
      setStatusMessage({
        type: 'error',
        text: 'يرجى إدخال رابط صورة مباشر وصحيح يبدأ بـ https:// أو http://',
      });
      return;
    }
    if (authPreviewError) {
      setStatusMessage({
        type: 'error',
        text: 'تعذّر تحميل معاينة الصورة من هذا الرابط.',
      });
      return;
    }
    setIsAuthSaving(true);
    setStatusMessage(null);
    try {
      const res = await saveGlobalAuthWallpaper({
        mode: 'url',
        presetId: authBgConfig.presetId,
        wallpaperUrl: trimmed,
        clarityBoost: authBgConfig.clarityBoost,
      });
      setStatusMessage({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر حفظ رابط خلفية الدخول.',
      });
    } finally {
      setIsAuthSaving(false);
    }
  };

  const handleResetAuthDefault = async () => {
    setStatusMessage(null);
    if (!isOwnerAdmin) {
      setStatusMessage({
        type: 'error',
        text: 'تعديل خلفية شاشة الدخول العامة متاح للمشرفين المعتمدين فقط.',
      });
      return;
    }
    setIsAuthSaving(true);
    try {
      const res = await saveGlobalAuthWallpaper({ mode: 'reset' });
      if (res.ok) {
        setAuthUrlInput('');
        setSplashBgTypeDraft('image');
        setSplashVideoUrlInput('');
        setAuthPreviewError(false);
        setAuthVideoPreviewError(false);
      }
      setStatusMessage({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّرت استعادة خلفية الدخول الافتراضية.',
      });
    } finally {
      setIsAuthSaving(false);
    }
  };

  const handleSwitchSplashBgType = async (nextType: SplashBgType) => {
    if (!isOwnerAdmin) return;
    setSplashBgTypeDraft(nextType);
    setStatusMessage(null);
    setIsAuthSaving(true);
    try {
      const trimmedVideo = splashVideoUrlInput.trim();
      const payloadVideo =
        trimmedVideo && isValidSplashVideoUrl(trimmedVideo)
          ? trimmedVideo
          : authBgConfig.splashVideoUrl;
      const res = await saveGlobalAuthWallpaper({
        mode: 'splash-media',
        splashBgType: nextType,
        splashVideoUrl: payloadVideo,
      });
      setStatusMessage({
        type: res.ok ? 'success' : 'error',
        text: res.ok
          ? nextType === 'video'
            ? payloadVideo
              ? 'تم تفعيل وضع الفيديو لشاشة البداية وتعميمه للجميع فوراً.'
              : 'تم تحديد وضع الفيديو؛ أدخل رابط MP4 أدناه (وتبقى الصورة الثابتة مفعّلة حتى إضافة الرابط).'
            : nextType === 'poster-wall'
            ? 'تم تفعيل خلفية Tilted Poster Wall لشاشة البداية وتعميمها للجميع فوراً.'
            : 'تم تفعيل وضع الصورة الثابتة لشاشة البداية وتعميمه للجميع فوراً.'
          : res.message,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر تحديث نوع خلفية البداية.',
      });
    } finally {
      setIsAuthSaving(false);
    }
  };

  const handleApplySplashVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    const trimmedVideo = splashVideoUrlInput.trim();
    if (trimmedVideo && !isValidSplashVideoUrl(trimmedVideo)) {
      setStatusMessage({
        type: 'error',
        text: 'يرجى إدخال رابط فيديو MP4 مباشر وصحيح يبدأ بـ https:// أو http://',
      });
      return;
    }
    setIsAuthSaving(true);
    setStatusMessage(null);
    try {
      const res = await saveGlobalAuthWallpaper({
        mode: 'splash-media',
        splashBgType: splashBgTypeDraft,
        splashVideoUrl: trimmedVideo,
      });
      setStatusMessage({ type: res.ok ? 'success' : 'error', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذّر حفظ رابط فيديو شاشة البداية.',
      });
    } finally {
      setIsAuthSaving(false);
    }
  };

  const handleApplyProviderUrl = async (providerId: string, providerLabel: string) => {
    if (!isOwnerAdmin) {
      setStatusMessage({
        type: 'error',
        text: 'تعديل خلفيات المنصات متاح للمشرفين المعتمدين فقط.',
      });
      return;
    }
    const raw = (providerUrlDrafts[providerId] || '').trim();
    if (!isValidProviderWallpaperUrl(raw)) {
      setStatusMessage({
        type: 'error',
        text: `يرجى إدخال رابط صورة صحيح لشركة ${providerLabel}.`,
      });
      return;
    }
    setSavingProviderId(providerId);
    setStatusMessage(null);
    try {
      const res = await saveProviderSlot(providerId, { mode: 'url', imageUrl: raw });
      if (res.ok) {
        setProviderPreviewErrors((prev) => ({ ...prev, [providerId]: false }));
        setStatusMessage({
          type: 'success',
          text: `تم حفظ خلفية ${providerLabel} وتعميمها للجميع فوراً.`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || `تعذّر حفظ خلفية ${providerLabel}.`,
        });
      }
    } finally {
      setSavingProviderId(null);
    }
  };

  const handleProviderUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetProviderId = pendingUploadProviderRef.current;
    if (!file || !targetProviderId || !isOwnerAdmin) return;
    const providerLabel =
      ENTERTAINMENT_PROVIDERS.find((p) => p.id === targetProviderId)?.label || targetProviderId;
    setUploadingProviderId(targetProviderId);
    setSavingProviderId(targetProviderId);
    setStatusMessage(null);
    try {
      const original = await readProviderWallpaperFile(file);
      if (original.ok === false) {
        setStatusMessage({ type: 'error', text: original.error });
        return;
      }
      const res = await saveProviderSlot(targetProviderId, {
        mode: 'upload',
        imageUrl: original.dataUrl,
      });
      if (res.ok) {
        setProviderUrlDrafts((prev) => ({ ...prev, [targetProviderId]: '' }));
        setProviderPreviewErrors((prev) => ({ ...prev, [targetProviderId]: false }));
        setStatusMessage({
          type: 'success',
          text: `تم رفع خلفية ${providerLabel} (${original.sizeKb} KB) وتعميمها على الجميع فوراً.`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || `تعذّر حفظ خلفية ${providerLabel}.`,
        });
      }
    } finally {
      setUploadingProviderId(null);
      setSavingProviderId(null);
      pendingUploadProviderRef.current = null;
      if (providerFileInputRef.current) providerFileInputRef.current.value = '';
    }
  };

  const handleClearProviderSlot = async (providerId: string, providerLabel: string) => {
    if (!isOwnerAdmin) return;
    setSavingProviderId(providerId);
    setStatusMessage(null);
    try {
      const res = await clearProviderSlot(providerId);
      if (res.ok) {
        setProviderUrlDrafts((prev) => ({ ...prev, [providerId]: '' }));
        setProviderPreviewErrors((prev) => ({ ...prev, [providerId]: false }));
        setStatusMessage({
          type: 'success',
          text: `تم مسح خلفية ${providerLabel}؛ ستعتمد الآن على الخلفية الموحّدة للموقع.`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || `تعذّر مسح خلفية ${providerLabel}.`,
        });
      }
    } finally {
      setSavingProviderId(null);
    }
  };

  const trimmedAuthUrl = authUrlInput.trim();
  const hasValidAuthUrlPreview = Boolean(trimmedAuthUrl) && isValidAuthWallpaperUrl(trimmedAuthUrl);
  const trimmedSplashVideoUrl = splashVideoUrlInput.trim();
  const hasValidSplashVideoPreview =
    Boolean(trimmedSplashVideoUrl) && isValidSplashVideoUrl(trimmedSplashVideoUrl);

  return createPortal(
    <div
      className={`fixed inset-0 z-[110] flex items-center justify-center backdrop-blur-xl p-3 sm:p-5 overflow-y-auto ${
        isAppleTvMode ? 'bg-black/65' : 'bg-[#143072]/45'
      }`}
      dir="rtl"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="اختيار نمط وتصميم الموقع"
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] overflow-y-auto rounded-[28px] glass-modal-panel p-4 sm:p-7 space-y-5 my-auto text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/25 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl glass-azure-panel flex items-center justify-center text-white shrink-0">
              {activeTab === 'styles' ? (
                <Palette className="w-5 h-5" />
              ) : activeTab === 'providers' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <ImageIcon className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-white truncate">
                {activeTab === 'styles'
                  ? 'أنماط وتصاميم الموقع'
                  : activeTab === 'background'
                  ? 'خلفية الموقع (الداخل)'
                  : activeTab === 'providers'
                  ? 'خلفيات الشركات والمنصات'
                  : 'خلفية شاشة الدخول'}
              </h2>
              <p className="text-xs sm:text-sm text-white/85 mt-0.5 truncate">
                {activeTab === 'styles'
                  ? 'اختر الستايل والتصميم الذي يظهر به الموقع وأعمالك فوراً'
                  : activeTab === 'background'
                  ? 'تؤثر على الواجهة الرئيسية بعد تسجيل الدخول فقط'
                  : activeTab === 'providers'
                  ? 'خانات منفصلة لكل شركة تضع فيها صورتك أو رابطك مع fallback آمن عند الفراغ'
                  : 'منفصلة تماماً عن خلفية الداخل وتظهر فوراً للزوار قبل تسجيل الدخول'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full glass-pill glass-pill-hover text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            aria-label="إغلاق الأنماط"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs: أنماط العرض | خلفية الموقع | خلفيات الشركات | خلفية الدخول */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setActiveTab('styles');
              setStatusMessage(null);
            }}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
              activeTab === 'styles'
                ? isAppleTvMode
                  ? 'bg-white text-neutral-950 border-white shadow-lg'
                  : 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>الأنماط</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('background');
              setStatusMessage(null);
            }}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
              activeTab === 'background'
                ? isAppleTvMode
                  ? 'bg-white text-neutral-950 border-white shadow-lg'
                  : 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>خلفية الموقع</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('providers');
              setStatusMessage(null);
            }}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
              activeTab === 'providers'
                ? isAppleTvMode
                  ? 'bg-white text-neutral-950 border-white shadow-lg'
                  : 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>خلفيات الشركات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('auth-background');
              setStatusMessage(null);
            }}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
              activeTab === 'auth-background'
                ? isAppleTvMode
                  ? 'bg-white text-neutral-950 border-white shadow-lg'
                  : 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>خلفية الدخول</span>
          </button>
        </div>

        {activeTab === 'styles' ? (
          /* Style Cards Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {SITE_STYLES.map((styleMeta) => {
              const selected = styleMeta.id === currentStyleId;
              return (
                <button
                  key={styleMeta.id}
                  type="button"
                  onClick={() => {
                    onSelectStyle(styleMeta.id);
                    onClose();
                  }}
                  className={`group text-right rounded-3xl border p-3.5 transition-all duration-200 cursor-pointer flex flex-col gap-3 ${
                    selected
                      ? 'bg-white/22 border-white ring-2 ring-white/55'
                      : 'bg-white/10 hover:bg-white/18 border-white/25 hover:border-white/55'
                  }`}
                >
                  <StyleMiniaturePreview
                    styleMeta={styleMeta}
                    sampleCovers={sampleCovers}
                  />

                  <div className="flex-1 flex flex-col justify-between gap-2 px-1">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm sm:text-base font-black text-white transition-colors">
                          {styleMeta.name}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-white/35 bg-white/15 text-white whitespace-nowrap shrink-0">
                          {styleMeta.tag}
                        </span>
                      </div>

                      <p className="text-xs text-white/85 leading-relaxed mt-1">
                        {styleMeta.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-white/20 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                          style={{ backgroundColor: styleMeta.bgHex }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                          style={{ backgroundColor: styleMeta.accentHex }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                          style={{ backgroundColor: styleMeta.secondaryHex }}
                        />
                      </div>

                      {selected ? (
                        <span className="text-white font-black flex items-center gap-1 whitespace-nowrap shrink-0">
                          <Check className="w-3.5 h-3.5" />
                          <span>مفعّل حالياً</span>
                        </span>
                      ) : (
                        <span className="text-sky-100 group-hover:text-white font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                          <Sparkles className="w-3 h-3" />
                          <span>تطبيق النمط</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Adaptive Edge Glass / Ambient Rim Control */}
            <div className="sm:col-span-2 lg:col-span-3 rounded-3xl border border-white/15 bg-white/5 backdrop-blur-md p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-sm font-black text-white">
                  <SlidersHorizontal className="w-4 h-4 text-white/85 shrink-0" />
                  <span>شدة الزجاج المحيطي للحواف (Edge Glass)</span>
                  <span className="text-[11px] font-mono text-white/75 tabular-nums whitespace-nowrap shrink-0">
                    {edgeGlassIntensity === 0 ? 'معطّل' : `${edgeGlassIntensity}%`}
                  </span>
                </div>
                <p className="text-xs text-white/70 leading-relaxed">
                  يتحكم بوضوح الإطار الزجاجي المتكيّف حول البطاقات والنوافذ والشريط السفلي في نمط Apple TV.
                </p>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[260px]">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={edgeGlassIntensity}
                  onChange={(e) => setEdgeGlassIntensity(Number(e.target.value))}
                  aria-label="شدة الزجاج المحيطي للحواف"
                  className="flex-1 accent-white cursor-pointer h-1.5 bg-white/20 rounded-full"
                />
                <button
                  type="button"
                  onClick={() => setEdgeGlassIntensity(edgeGlassIntensity === 0 ? 75 : 0)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    edgeGlassIntensity === 0
                      ? 'bg-white/10 text-white/85 border-white/25 hover:bg-white/20'
                      : 'bg-white text-neutral-950 border-white hover:bg-white/90'
                  }`}
                >
                  {edgeGlassIntensity === 0 ? 'تفعيل' : 'تعطيل'}
                </button>
              </div>
            </div>

            {/* Hero Carousel Filter: Series with TMDB Trailer Only */}
            <div className="sm:col-span-2 lg:col-span-3 rounded-3xl border border-white/15 bg-white/5 backdrop-blur-md p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-black text-white">
                  شاشة الإعلانات العلوية: مسلسلات بإعلان فقط
                </div>
                <p className="text-xs text-white/70 leading-relaxed">
                  يُطبَّق هذا الشرط على شاشة الإعلانات العلوية فقط بحيث تعرض المسلسلات التي تملك إعلاناً متاحاً من TMDB، دون منع بقية الأقسام من عرض الأفلام والأنمي والأنيميشن.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={seriesWithTrailersOnly}
                onClick={() => setSeriesWithTrailersOnly(!seriesWithTrailersOnly)}
                className={`px-4 py-2 rounded-full text-xs font-black border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  seriesWithTrailersOnly
                    ? 'bg-white text-neutral-950 border-white shadow'
                    : 'bg-white/10 text-white border-white/25 hover:bg-white/20'
                }`}
              >
                {seriesWithTrailersOnly ? 'مسلسلات بإعلان فقط' : 'عرض جميع الأنواع'}
              </button>
            </div>
          </div>
        ) : activeTab === 'background' ? (
          /* Background Customizer Tab (App Wallpaper only) */
          <div className="space-y-5">
            {/* Hidden file picker */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadFile}
              className="hidden"
            />

            {/* Status / Quota feedback */}
            {statusMessage && (
              <div
                className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 ${
                  statusMessage.type === 'success'
                    ? 'bg-white/20 border-white/55 text-white'
                    : 'bg-rose-950/60 border-rose-200/40 text-rose-50'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-200" />
                )}
                <span className="leading-relaxed">{statusMessage.text}</span>
              </div>
            )}

            <div className="rounded-2xl glass-azure-panel px-4 py-3 text-xs text-white/85 leading-relaxed">
              {isOwnerAdmin
                ? 'أي تعديل تجريه هنا يغيّر الخلفية الموحّدة للموقع عند جميع المستخدمين فوراً، وتعتمد عليها أي منصة أو صفحة مشاهدة لم تُحدَّد لها خلفية خاصة.'
                : 'تعديل الخلفية الموحّدة العامة للموقع متاح للمشرفين المعتمدين فقط — يتم عرض الخلفية المعتمدة من المشرف تلقائياً للجميع.'}
            </div>

            {isOwnerAdmin && (
              <>
                {/* Quick Action Bar: Upload Image + Restore Default */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isCompressing || isUnifiedSaving}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[52px] px-4 py-3 rounded-2xl bg-white hover:bg-white/90 disabled:opacity-65 text-neutral-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors"
                  >
                    {isCompressing || isUnifiedSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري الرفع والتعميم...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>رفع صورة موحّدة للجميع (بلا ضغط)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isUnifiedSaving}
                    onClick={() => void handleResetDefault()}
                    className="min-h-[52px] px-4 py-3 rounded-2xl glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-65"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>استعادة الافتراضي</span>
                  </button>
                </div>

                {/* Optional Safe Clarity Enhancement Toggle */}
                <div className="rounded-2xl glass-azure-panel px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-white/85 shrink-0" />
                      <span>تحسين طفيف للوضوح والتباين</span>
                    </div>
                    <p className="text-[11px] text-white/75">
                      يرفع الحدة بأمان عند الطلب (contrast 1.04 · saturate 1.05) مع بقاء الخلفية بلا غبش.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    disabled={isUnifiedSaving}
                    aria-checked={Boolean(bgConfig.clarityBoost)}
                    onClick={() => void handleToggleClarityBoost()}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 border disabled:opacity-65 ${
                      bgConfig.clarityBoost
                        ? 'bg-white text-neutral-950 border-white shadow'
                        : 'glass-pill text-white border-white/30'
                    }`}
                  >
                    {bgConfig.clarityBoost ? 'مفعّل' : 'متوقف (أصلي)'}
                  </button>
                </div>

                {/* Direct Image URL with Live Preview */}
                <form
                  onSubmit={(e) => void handleApplyUrl(e)}
                  className="rounded-3xl glass-azure-panel p-4 space-y-3"
                >
                  <label className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-white/85" />
                    <span>لصق رابط صورة مباشر (URL) للجميع</span>
                  </label>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={urlInput}
                      onChange={(e) => {
                        setUrlInput(e.target.value);
                        setPreviewError(false);
                        setStatusMessage(null);
                      }}
                      placeholder="https://example.com/wallpaper.jpg"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/15 border border-white/30 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/55 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isUnifiedSaving}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-white hover:bg-white/90 text-neutral-950 font-black text-xs sm:text-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow disabled:opacity-65"
                    >
                      حفظ وتعميم
                    </button>
                  </div>

                  {/* Instant Live Preview before Saving */}
                  {hasValidUrlPreview && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-white/80">
                        معاينة فورية للرابط قبل الحفظ:
                      </div>
                      <div className="relative h-32 sm:h-40 w-full rounded-2xl overflow-hidden border border-white/35 bg-black/40">
                        {!previewError ? (
                          <>
                            <img
                              src={trimmedUrl}
                              alt="معاينة خلفية الموقع"
                              style={{ imageRendering: 'auto' }}
                              className="aniverse-global-bg-layer w-full h-full object-cover opacity-100"
                              onError={() => setPreviewError(true)}
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute bottom-2.5 right-3 glass-pill px-2.5 py-1 rounded-full text-[11px] font-bold text-white whitespace-nowrap shrink-0">
                              معاينة بالدقة الكاملة
                            </div>
                          </>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-white/80 font-bold">
                            تعذّر عرض الصورة من هذا الرابط. تأكد أنه رابط مباشر لصورة (JPG / PNG / WebP).
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </form>
              </>
            )}

            {/* Quick Presets */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-white">
                  خلفيات جاهزة موحّدة
                </h3>
                {(bgConfig.mode === 'upload' || bgConfig.mode === 'url') && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full glass-pill text-white whitespace-nowrap shrink-0">
                    {bgConfig.mode === 'upload' ? 'صورة مرفوعة حالياً' : 'رابط مخصص حالياً'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {SITE_BACKGROUND_PRESETS.map((preset) => {
                  const isActive =
                    bgConfig.mode === 'preset' && bgConfig.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!isOwnerAdmin || isUnifiedSaving}
                      onClick={() => void handleSelectPreset(preset.id)}
                      className={`group text-right rounded-2xl border p-2.5 transition-all flex flex-col gap-2.5 ${
                        isOwnerAdmin ? 'cursor-pointer' : 'cursor-default opacity-85'
                      } ${
                        isActive
                          ? 'bg-white/25 border-white ring-2 ring-white/60 shadow-lg'
                          : 'bg-white/10 hover:bg-white/18 border-white/25 hover:border-white/55'
                      }`}
                    >
                      <div
                        className="relative h-24 w-full rounded-xl overflow-hidden border border-white/25"
                        style={{ background: preset.gradient }}
                      >
                        {preset.imageUrl && (
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            className={`w-full h-full object-cover ${preset.opacityClass}`}
                          />
                        )}
                        <div className={`absolute inset-0 ${preset.overlayClass}`} />
                        {isActive && (
                          <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="px-1 space-y-0.5">
                        <div className="text-xs sm:text-sm font-black text-white">
                          {preset.name}
                        </div>
                        <p className="text-[11px] text-white/75 leading-relaxed line-clamp-2">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : activeTab === 'providers' ? (
          /* Dedicated Empty Provider Wallpaper Slots (No random images when left empty) */
          <div className="space-y-4">
            <input
              ref={providerFileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleProviderUploadFile(e)}
              className="hidden"
            />

            {statusMessage && (
              <div
                className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 ${
                  statusMessage.type === 'success'
                    ? 'bg-white/20 border-white/55 text-white'
                    : 'bg-rose-950/60 border-rose-200/40 text-rose-50'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-200" />
                )}
                <span className="leading-relaxed">{statusMessage.text}</span>
              </div>
            )}

            <div className="rounded-2xl glass-azure-panel px-4 py-3 text-xs text-white/85 leading-relaxed">
              {isOwnerAdmin
                ? 'تبقى كل خانة فارغة حتى يضع المشرف رابط الصورة أو يرفعها، ويُحفظ التعديل مباشرة لجميع المستخدمين. عند ترك أي شركة فارغة ترجع تلقائياً للخلفية الموحّدة للموقع.'
                : 'تعديل خلفيات المنصات والشركات متاح للمشرفين المعتمدين فقط — تعرض كل منصة خلفيتها المخصّصة من المشرف أو الخلفية الموحّدة عند الفراغ.'}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ENTERTAINMENT_PROVIDERS.map((provider) => {
                const slot = providerWallpapers[provider.id];
                const hasImage = Boolean(
                  slot &&
                    slot.mode !== 'empty' &&
                    slot.imageUrl &&
                    !slot.imageUrl.startsWith('idb://')
                );
                const draftUrl = providerUrlDrafts[provider.id] ?? '';
                const isFocused = focusProviderId === provider.id;
                const isUploadingThis = uploadingProviderId === provider.id;
                const isSavingThis = savingProviderId === provider.id;
                const isPreviewBroken = Boolean(providerPreviewErrors[provider.id]);

                return (
                  <div
                    key={provider.id}
                    className={`rounded-3xl border p-4 space-y-3 transition-all ${
                      isFocused
                        ? 'bg-white/15 border-white ring-2 ring-white/45'
                        : 'bg-white/[0.06] border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="text-sm sm:text-base font-black text-white tracking-wide">
                        {provider.label}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
                          hasImage
                            ? 'bg-white text-neutral-950 border-white'
                            : 'bg-white/10 text-white/75 border-white/20'
                        }`}
                      >
                        {hasImage ? 'مخصّصة للجميع' : 'فارغة (تعتمد الموحّدة)'}
                      </span>
                    </div>

                    {/* Preview Slot: Empty neutral slot when unconfigured; real image when configured */}
                    <div className="relative h-28 w-full rounded-2xl overflow-hidden border border-white/20 bg-white/[0.03] flex items-center justify-center">
                      {hasImage && !isPreviewBroken ? (
                        <img
                          src={slot!.imageUrl}
                          alt={`خلفية ${provider.label}`}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setProviderPreviewErrors((prev) => ({ ...prev, [provider.id]: true }))
                          }
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 text-white/45 px-3 text-center">
                          <ImageIcon className="w-5 h-5" />
                          <span className="text-[11px] font-bold">
                            {isPreviewBroken
                              ? 'تعذّر تحميل الصورة — تعتمد الخلفية الموحّدة'
                              : 'خانة فارغة — تعتمد الخلفية الموحّدة للموقع'}
                          </span>
                        </div>
                      )}
                    </div>

                    {isOwnerAdmin && (
                      <>
                        <div className="flex items-center gap-2">
                          <input
                            type="url"
                            dir="ltr"
                            value={draftUrl}
                            onChange={(e) => {
                              setProviderUrlDrafts((prev) => ({
                                ...prev,
                                [provider.id]: e.target.value,
                              }));
                              setProviderPreviewErrors((prev) => ({
                                ...prev,
                                [provider.id]: false,
                              }));
                            }}
                            placeholder="https://example.com/backdrop.jpg"
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/12 border border-white/25 focus:border-white text-xs text-white placeholder:text-white/45 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isSavingThis || isUploadingThis}
                            onClick={() => void handleApplyProviderUrl(provider.id, provider.label)}
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-white/90 text-neutral-950 font-black text-xs cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                          >
                            {isSavingThis ? 'جاري...' : 'حفظ'}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={isUploadingThis || isSavingThis}
                            onClick={() => {
                              pendingUploadProviderRef.current = provider.id;
                              providerFileInputRef.current?.click();
                            }}
                            className="flex-1 px-3 py-2 rounded-xl glass-pill glass-pill-hover text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {isUploadingThis ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>رفع صورة</span>
                          </button>

                          {slot && slot.mode !== 'empty' && (
                            <button
                              type="button"
                              disabled={isSavingThis || isUploadingThis}
                              onClick={() => void handleClearProviderSlot(provider.id, provider.label)}
                              className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/30 text-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>مسح</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Independent Login/Auth Screen Wallpaper Tab */
          <div className="space-y-5">
            <input
              ref={authFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAuthUploadFile}
              className="hidden"
            />

            {statusMessage && (
              <div
                className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 ${
                  statusMessage.type === 'success'
                    ? 'bg-white/20 border-white/55 text-white'
                    : 'bg-rose-950/60 border-rose-200/40 text-rose-50'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-200" />
                )}
                <span className="leading-relaxed">{statusMessage.text}</span>
              </div>
            )}

            <div className="rounded-2xl glass-azure-panel px-4 py-3 text-xs text-white/85 leading-relaxed">
              هذا القسم يغيّر <strong className="text-white">خلفية شاشة الدخول فقط</strong> (قبل تسجيل الدخول)، ولا يؤثر إطلاقاً على خلفية الواجهة الرئيسية بعد الدخول.
              {isOwnerAdmin
                ? ' بصفتك مشرفاً معتمداً، أي تعديل هنا يُحفظ في الإعدادات المشتركة ويظهر فوراً لجميع الزوار.'
                : ' تعديل خلفية شاشة الدخول العامة متاح للمشرفين المعتمدين فقط.'}
            </div>

            {isOwnerAdmin && (
              <>
                {/* Splash Background Type Switcher: Static Image vs MP4 Video vs Tilted Poster Wall */}
                <div className="rounded-3xl glass-azure-panel p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm font-black text-white">
                        نوع خلفية شاشة البداية / تسجيل الدخول
                      </div>
                      <p className="text-[11px] text-white/75">
                        تبقى الصورة الثابتة مفعّلة افتراضياً، ويمكنك التبديل فوراً إلى فيديو MP4 أو جدار البوسترات المتحرك (Tilted Poster Wall).
                      </p>
                    </div>

                    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl sm:rounded-full glass-pill">
                      <button
                        type="button"
                        disabled={isAuthSaving}
                        onClick={() => void handleSwitchSplashBgType('image')}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 ${
                          splashBgTypeDraft === 'image'
                            ? isAppleTvMode
                              ? 'bg-white text-neutral-950 shadow'
                              : 'bg-white text-[#1b3268] shadow'
                            : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>صورة ثابتة</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAuthSaving}
                        onClick={() => void handleSwitchSplashBgType('video')}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 ${
                          splashBgTypeDraft === 'video'
                            ? isAppleTvMode
                              ? 'bg-white text-neutral-950 shadow'
                              : 'bg-white text-[#1b3268] shadow'
                            : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <Film className="w-3.5 h-3.5 shrink-0" />
                        <span>فيديو</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAuthSaving}
                        onClick={() => void handleSwitchSplashBgType('poster-wall')}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 ${
                          splashBgTypeDraft === 'poster-wall'
                            ? isAppleTvMode
                              ? 'bg-white text-neutral-950 shadow'
                              : 'bg-white text-[#1b3268] shadow'
                            : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                        <span>Tilted Poster Wall</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isAuthSaving}
                    onClick={() => authFileInputRef.current?.click()}
                    className="min-h-[52px] px-4 py-3 rounded-2xl bg-white hover:bg-white/90 disabled:opacity-65 text-neutral-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors"
                  >
                    {isAuthSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>رفع خلفية لشاشة الدخول (للجميع)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAuthSaving}
                    onClick={handleResetAuthDefault}
                    className="min-h-[52px] px-4 py-3 rounded-2xl glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-65"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>استعادة خلفية الدخول الافتراضية</span>
                  </button>
                </div>

                <form
                  onSubmit={handleApplyAuthUrl}
                  className="rounded-3xl glass-azure-panel p-4 space-y-3"
                >
                  <label className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-white/85" />
                    <span>رابط الصورة الثابتة لشاشة الدخول (للجميع)</span>
                  </label>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={authUrlInput}
                      onChange={(e) => {
                        setAuthUrlInput(e.target.value);
                        setAuthPreviewError(false);
                        setStatusMessage(null);
                      }}
                      placeholder="https://example.com/login-wallpaper.jpg"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/15 border border-white/30 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/55 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isAuthSaving}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-white hover:bg-white/90 text-neutral-950 font-black text-xs sm:text-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow disabled:opacity-65"
                    >
                      حفظ وتعميم
                    </button>
                  </div>

                  {hasValidAuthUrlPreview && (
                    <div className="relative h-32 sm:h-36 w-full rounded-2xl overflow-hidden border border-white/30 bg-black/40">
                      {!authPreviewError ? (
                        <img
                          src={trimmedAuthUrl}
                          alt="معاينة خلفية شاشة الدخول"
                          className="w-full h-full object-cover"
                          onError={() => setAuthPreviewError(true)}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-white/80 font-bold">
                          تعذّر عرض الصورة من هذا الرابط.
                        </div>
                      )}
                    </div>
                  )}
                </form>

                {/* Optional MP4 Video URL for Splash/Login Screen */}
                <form
                  onSubmit={handleApplySplashVideo}
                  className="rounded-3xl glass-azure-panel p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                      <Film className="w-4 h-4 text-white/85" />
                      <span>رابط الفيديو لخلفية البداية (MP4 — اختياري)</span>
                    </label>
                    {authBgConfig.splashVideoUrl && (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full glass-pill text-white/90">
                        {authBgConfig.splashBgType === 'video'
                          ? 'مفعّل حالياً'
                          : authBgConfig.splashBgType === 'poster-wall'
                          ? 'محفوظ (وضع البوسترات)'
                          : 'محفوظ (بوضع الصورة)'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={splashVideoUrlInput}
                      onChange={(e) => {
                        setSplashVideoUrlInput(e.target.value);
                        setAuthVideoPreviewError(false);
                        setStatusMessage(null);
                      }}
                      placeholder="https://example.com/splash-loop.mp4"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/15 border border-white/30 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/55 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isAuthSaving}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-white hover:bg-white/90 text-neutral-950 font-black text-xs sm:text-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow disabled:opacity-65"
                    >
                      حفظ وتعميم
                    </button>
                  </div>

                  {hasValidSplashVideoPreview && (
                    <div className="relative h-32 sm:h-36 w-full rounded-2xl overflow-hidden border border-white/30 bg-black/40">
                      {!authVideoPreviewError ? (
                        <video
                          key={trimmedSplashVideoUrl}
                          src={trimmedSplashVideoUrl}
                          autoPlay
                          loop
                          muted
                          playsInline
                          onError={() => setAuthVideoPreviewError(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-white/80 font-bold">
                          تعذّر تشغيل الفيديو من هذا الرابط. سيتم استخدام الصورة الثابتة تلقائياً عند الزوار.
                        </div>
                      )}
                    </div>
                  )}
                </form>
              </>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-white">
                  خلفيات جاهزة لشاشة الدخول
                </h3>
                {(authBgConfig.mode === 'upload' || authBgConfig.mode === 'url') && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full glass-pill text-white whitespace-nowrap shrink-0">
                    {authBgConfig.mode === 'upload' ? 'صورة مرفوعة حالياً' : 'رابط مخصص حالياً'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {AUTH_WALLPAPER_PRESETS.map((preset) => {
                  const isActive =
                    authBgConfig.mode === 'preset' && authBgConfig.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isAuthSaving || !isOwnerAdmin}
                      onClick={() => void handleSelectAuthPreset(preset.id)}
                      className={`group text-right rounded-2xl border p-2.5 transition-all flex flex-col gap-2.5 ${
                        isOwnerAdmin ? 'cursor-pointer disabled:opacity-65' : 'cursor-not-allowed opacity-75'
                      } ${
                        isActive
                          ? 'bg-white/25 border-white ring-2 ring-white/60 shadow-lg'
                          : 'bg-white/10 hover:bg-white/18 border-white/25 hover:border-white/55'
                      }`}
                    >
                      <div
                        className="relative h-24 w-full rounded-xl overflow-hidden border border-white/25"
                        style={{ background: preset.gradient }}
                      >
                        {preset.imageUrl && (
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                        {isActive && (
                          <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="px-1 space-y-0.5">
                        <div className="text-xs sm:text-sm font-black text-white">
                          {preset.name}
                        </div>
                        <p className="text-[11px] text-white/75 leading-relaxed line-clamp-2">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
