import React, { useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Globe,
  Upload,
  Link2,
  Check,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  compressImageFileToDataUrl,
  isValidBackgroundImageUrl,
  MAX_GLOBAL_BG_DATA_URL_CHARS,
  saveGlobalSiteBackground,
  SITE_BACKGROUND_PRESETS,
  SiteBackgroundPresetId,
  useSiteBackground,
} from '../utils/siteBackground.ts';

interface AdminGlobalWallpaperPanelProps {
  onToast: (message: string) => void;
}

export const AdminGlobalWallpaperPanel: React.FC<AdminGlobalWallpaperPanelProps> = ({
  onToast,
}) => {
  const [bgConfig] = useSiteBackground();
  const [selectedPreset, setSelectedPreset] = useState<SiteBackgroundPresetId>(
    bgConfig.presetId
  );
  const [urlInput, setUrlInput] = useState<string>(
    bgConfig.mode === 'url' ? bgConfig.customUrl : ''
  );
  const [pendingUploadUrl, setPendingUploadUrl] = useState<string>(
    bgConfig.mode === 'upload' ? bgConfig.customUrl : ''
  );
  const [mode, setMode] = useState<'preset' | 'url' | 'upload'>(bgConfig.mode);
  const [compressing, setCompressing] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setCompressing(true);
    try {
      const res = await compressImageFileToDataUrl(file, MAX_GLOBAL_BG_DATA_URL_CHARS);
      if (res.ok === false) {
        setErrorMsg(res.error);
        return;
      }
      setPendingUploadUrl(res.dataUrl);
      setMode('upload');
      onToast(`تم ضغط الصورة (${res.sizeKb} KB). اضغط «تعميم الخلفية للجميع» لنشرها.`);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handlePublish = async () => {
    setErrorMsg(null);
    const trimmedUrl = urlInput.trim();
    if (mode === 'url' && !isValidBackgroundImageUrl(trimmedUrl)) {
      setErrorMsg('أدخل رابط صورة مباشر صحيح يبدأ بـ https:// أو http://');
      return;
    }
    if (mode === 'upload' && !pendingUploadUrl.startsWith('data:image/')) {
      setErrorMsg('اختر صورة صالحة أولاً قبل النشر العام.');
      return;
    }

    setSaving(true);
    try {
      const res = await saveGlobalSiteBackground({
        mode,
        presetId: selectedPreset,
        customUrl:
          mode === 'url' ? trimmedUrl : mode === 'upload' ? pendingUploadUrl : '',
      });
      if (res.ok) {
        onToast('تم تعميم خلفية الموقع الجديدة لجميع المستخدمين في سحابة Firebase بنجاح!');
      } else {
        setErrorMsg(res.error || 'تعذّر حفظ الخلفية العامة.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-4 mt-5">
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFilePick}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">
            خلفية الموقع العامة (تظهر لجميع الزوار)
          </h3>
        </div>
        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 whitespace-nowrap shrink-0">
          مزامنة عالمية مخزّنة مؤقتاً (10 دقائق)
        </span>
      </div>

      <p className="text-xs text-neutral-400 leading-relaxed">
        أي خلفية تعتمدها هنا تُحفظ في <span className="font-mono">siteSettings/siteBackground</span> وتُعمّم تلقائياً على جميع المستخدمين مع ذاكرة مؤقتة تقلّل قراءات قاعدة البيانات.
      </p>

      {/* Preset Picker */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {SITE_BACKGROUND_PRESETS.map((preset) => {
          const active = mode === 'preset' && selectedPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSelectedPreset(preset.id);
                setMode('preset');
                setErrorMsg(null);
              }}
              className={`rounded-xl border p-1.5 text-right cursor-pointer transition-all ${
                active
                  ? 'border-sky-400 bg-sky-500/15'
                  : 'border-neutral-800 bg-neutral-900 hover:border-neutral-600'
              }`}
            >
              <div
                className="relative h-12 rounded-lg overflow-hidden mb-1"
                style={{ background: preset.gradient }}
              >
                {preset.imageUrl && (
                  <img
                    src={preset.imageUrl}
                    alt={preset.name}
                    className="w-full h-full object-cover"
                  />
                )}
                {active && (
                  <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-sky-400 text-neutral-950 flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div className="text-[10px] font-bold text-white truncate px-0.5">
                {preset.name}
              </div>
            </button>
          );
        })}
      </div>

      {/* URL & Upload Inputs */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Link2 className="w-4 h-4 text-neutral-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            dir="ltr"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              setMode('url');
              setErrorMsg(null);
            }}
            placeholder="https://example.com/wallpaper.jpg"
            className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 pr-9 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-400"
          />
        </div>

        <button
          type="button"
          disabled={compressing}
          onClick={() => fileRef.current?.click()}
          className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {compressing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Upload className="w-3.5 h-3.5" />
          )}
          <span>رفع صورة مضغوطة</span>
        </button>
      </div>

      {mode === 'upload' && pendingUploadUrl && (
        <div className="relative h-24 w-full rounded-xl overflow-hidden border border-sky-500/40 bg-neutral-900">
          <img
            src={pendingUploadUrl}
            alt="معاينة الخلفية المرفوعة"
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-neutral-950/75 text-[10px] font-bold text-sky-200">
            جاهزة للنشر العام
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving || compressing}
          onClick={() => {
            void handlePublish();
          }}
          className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-colors"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري التعميم...</span>
            </>
          ) : (
            <>
              <Globe className="w-4 h-4" />
              <span>تعميم الخلفية للجميع</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
