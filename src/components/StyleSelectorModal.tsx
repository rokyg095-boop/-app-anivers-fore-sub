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
  Globe,
} from 'lucide-react';
import {
  SITE_STYLES,
  SiteStyleId,
  SiteStyleMeta,
} from '../utils/siteStyle.ts';
import {
  compressImageFileToDataUrl,
  isValidBackgroundImageUrl,
  MAX_GLOBAL_BG_DATA_URL_CHARS,
  saveGlobalSiteBackground,
  SITE_BACKGROUND_PRESETS,
  SiteBackgroundPresetId,
  useSiteBackground,
} from '../utils/siteBackground.ts';

interface StyleSelectorModalProps {
  isOpen: boolean;
  currentStyleId: SiteStyleId;
  onSelectStyle: (styleId: SiteStyleId) => void;
  onClose: () => void;
  sampleCovers?: string[];
  isActiveAdmin?: boolean;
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
  isActiveAdmin = false,
}) => {
  const [activeTab, setActiveTab] = useState<'styles' | 'background'>('styles');
  const [bgConfig, updateBackground, resetBackground] = useSiteBackground();
  const [urlInput, setUrlInput] = useState<string>('');
  const [previewError, setPreviewError] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [isPublishingGlobal, setIsPublishingGlobal] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage(null);
    setPreviewError(false);
    setUrlInput(bgConfig.mode === 'url' ? bgConfig.customUrl : '');
  }, [isOpen, bgConfig.mode, bgConfig.customUrl]);

  if (!isOpen || typeof document === 'undefined') return null;

  const trimmedUrl = urlInput.trim();
  const hasValidUrlPreview = Boolean(trimmedUrl) && isValidBackgroundImageUrl(trimmedUrl);

  const handleSelectPreset = (presetId: SiteBackgroundPresetId) => {
    const res = updateBackground({
      mode: 'preset',
      presetId,
      customUrl: '',
    });
    if (res.ok) {
      setStatusMessage({ type: 'success', text: 'تم تطبيق خلفية الموقع وحفظها بنجاح.' });
    } else {
      setStatusMessage({ type: 'error', text: res.error || 'تعذّر حفظ الخلفية.' });
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setIsCompressing(true);
    try {
      const compressed = await compressImageFileToDataUrl(
        file,
        isActiveAdmin ? MAX_GLOBAL_BG_DATA_URL_CHARS : undefined
      );
      if (compressed.ok === false) {
        setStatusMessage({ type: 'error', text: compressed.error });
        return;
      }
      const nextCfg = {
        mode: 'upload' as const,
        presetId: bgConfig.presetId,
        customUrl: compressed.dataUrl,
      };
      const res = updateBackground(nextCfg);
      if (res.ok) {
        setUrlInput('');
        setStatusMessage({
          type: 'success',
          text: `تم رفع الصورة وضغطها (${compressed.sizeKb} KB) وتطبيقها على كامل الموقع.`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذّر حفظ الصورة محلياً.' });
      }
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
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
    const res = updateBackground({
      mode: 'url',
      presetId: bgConfig.presetId,
      customUrl: trimmedUrl,
    });
    if (res.ok) {
      setStatusMessage({ type: 'success', text: 'تم حفظ رابط الخلفية وتطبيقه على كامل الموقع.' });
    } else {
      setStatusMessage({ type: 'error', text: res.error || 'تعذّر حفظ رابط الخلفية.' });
    }
  };

  const handleResetDefault = () => {
    const res = resetBackground();
    setUrlInput('');
    setPreviewError(false);
    if (res.ok) {
      setStatusMessage({ type: 'success', text: 'تمت استعادة الخلفية الزرقاء الافتراضية بنجاح.' });
    } else {
      setStatusMessage({ type: 'error', text: res.error || 'تعذّرت استعادة الافتراضي.' });
    }
  };

  const handlePublishGlobal = async () => {
    if (!isActiveAdmin) return;
    setStatusMessage(null);
    setIsPublishingGlobal(true);
    try {
      const res = await saveGlobalSiteBackground(bgConfig);
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: 'تم تعميم الخلفية الحالية في السحابة لجميع المستخدمين بنجاح!',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'تعذّر تعميم الخلفية لجميع المستخدمين.',
        });
      }
    } finally {
      setIsPublishingGlobal(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#143072]/45 backdrop-blur-xl p-3 sm:p-5 overflow-y-auto"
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
              ) : (
                <ImageIcon className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-white truncate">
                {activeTab === 'styles' ? 'أنماط وتصاميم الموقع' : 'خلفية الموقع'}
              </h2>
              <p className="text-xs sm:text-sm text-white/85 mt-0.5 truncate">
                {activeTab === 'styles'
                  ? 'اختر الستايل والتصميم الذي يظهر به الموقع وأعمالك فوراً'
                  : 'ارفع صورة من جهازك أو الصق رابطاً أو اختر مشهداً جاهزاً'}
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

        {/* Section Tabs: أنماط العرض | خلفية الموقع */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setActiveTab('styles');
              setStatusMessage(null);
            }}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
              activeTab === 'styles'
                ? 'bg-white text-[#1b3268] border-white shadow-lg'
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
                ? 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>خلفية الموقع</span>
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
          </div>
        ) : (
          /* Background Customizer Tab */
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
                    : 'bg-[#173678]/85 border-white/50 text-sky-100'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-sky-100" />
                )}
                <span className="leading-relaxed">{statusMessage.text}</span>
              </div>
            )}

            {/* Quick Action Bar: Upload Image + Restore Default */}
            {isActiveAdmin ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isCompressing}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[52px] px-4 py-3 rounded-2xl bg-white hover:bg-sky-50 disabled:opacity-65 text-[#1b3268] font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors"
                  >
                    {isCompressing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري ضغط الصورة وحفظها...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>رفع صورة خلفية من الجهاز</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="min-h-[52px] px-4 py-3 rounded-2xl glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>استعادة الافتراضي</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isPublishingGlobal}
                  onClick={() => {
                    void handlePublishGlobal();
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-sky-950/60 hover:bg-sky-950/80 disabled:opacity-60 border border-white/40 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow"
                >
                  {isPublishingGlobal ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري تعميم الخلفية لجميع المستخدمين...</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-4 h-4" />
                      <span>حفظ وتعميم الخلفية الحالية لجميع المستخدمين</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-white/12 border border-white/25 text-xs text-sky-50 flex flex-wrap items-center justify-between gap-2">
                <span>
                  خلفية الموقع العامة تُدار تلقائياً من قِبل مالك المنصة للحفاظ على الهوية الموحّدة. يمكنك تجربة عرض محلي مؤقت على جهازك فقط.
                </span>
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="px-3 py-1.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الافتراضي</span>
                </button>
              </div>
            )}

            {/* Direct Image URL with Live Preview */}
            <form
              onSubmit={handleApplyUrl}
              className="rounded-3xl glass-azure-panel p-4 space-y-3"
            >
              <label className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-sky-100" />
                <span>لصق رابط صورة مباشر (URL)</span>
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
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/15 border border-white/30 focus:border-white text-xs sm:text-sm text-white placeholder:text-sky-100/60 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs sm:text-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow"
                >
                  حفظ وتطبيق
                </button>
              </div>

              {/* Instant Live Preview before Saving */}
              {hasValidUrlPreview && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-sky-100">
                    معاينة فورية للرابط قبل الحفظ:
                  </div>
                  <div className="relative h-32 sm:h-40 w-full rounded-2xl overflow-hidden border border-white/35 bg-[#1b4692]/50">
                    {!previewError ? (
                      <>
                        <img
                          src={trimmedUrl}
                          alt="معاينة خلفية الموقع"
                          className="w-full h-full object-cover"
                          onError={() => setPreviewError(true)}
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/60 via-transparent to-transparent" />
                        <div className="absolute bottom-2.5 right-3 glass-pill px-2.5 py-1 rounded-full text-[11px] font-bold text-white">
                          معاينة الشكل مع الزجاج الأزرق
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-sky-100 font-bold">
                        تعذّر عرض الصورة من هذا الرابط. تأكد أنه رابط مباشر لصورة (JPG / PNG / WebP).
                      </div>
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Quick Presets */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-white">
                  خلفيات جاهزة سريعة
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
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`group text-right rounded-2xl border p-2.5 transition-all cursor-pointer flex flex-col gap-2.5 ${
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
                          <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-white text-[#1b3268] flex items-center justify-center shadow">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="px-1 space-y-0.5">
                        <div className="text-xs sm:text-sm font-black text-white">
                          {preset.name}
                        </div>
                        <p className="text-[11px] text-sky-50/85 leading-relaxed line-clamp-2">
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
