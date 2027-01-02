import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Film,
  Cloud,
  Check,
  AlertCircle,
  Copy,
  Trash2,
  RefreshCw,
  Upload,
  Play,
  FileText,
  X,
  ExternalLink,
  Save,
  Download,
  FolderOpen,
  Info,
  Tv,
  CheckCircle2,
  Layers,
  Plus,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Sun,
  Users,
  UserPlus,
  Crown
} from 'lucide-react';
import { ALL_MEDIA_WORKS } from '../data/mockData.ts';
import {
  extractDriveFileId,
  isGoogleDriveSource,
  getDriveDirectStreamUrl,
  normalizeDriveDirectUrl,
  getDrivePreviewUrl,
  getCustomEpisodeSource,
  saveCustomEpisodeSource,
  removeCustomEpisodeSource,
  getAllCustomEpisodeSources,
  exportCustomSourcesBackup,
  downloadEpisodeSourcesBackupFile,
  importCustomSourcesBackup,
  syncAllLocalSourcesToCloud,
  syncEpisodeSourcesFromServer,
  convertSrtToVtt,
  createVttBlobUrl,
  BackupDriveLink,
  SubtitleTrack,
  DEFAULT_SUBTITLE_TRACKS,
  SOURCES_UPDATED_EVENT
} from '../utils/videoSource';
import { User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  ADMIN_EMAILS_CHANGED_EVENT,
  isVerifiedAdminUser,
  signInWithGoogleAdmin,
  signOutAdmin,
  subscribeAuthState,
  verifyServerAdminSession,
} from '../firebase.ts';
import {
  addAdminEmailToRegistry,
  fetchAdminEmailsList,
  PRIMARY_ADMIN_EMAIL,
  removeAdminEmailFromRegistry,
} from '../utils/adminRegistry.ts';
import {
  CUSTOM_WORKS_UPDATED_EVENT,
  formatCloudErrorMessage,
  syncAllLocalCustomWorksToCloudAndServer,
  syncCustomWorksFromCloud,
} from '../utils/customWorks.ts';
import {
  CATALOG_OVERRIDES_UPDATED_EVENT,
  getAllEffectiveMediaWorks,
  getEffectiveWorksByCategory,
  syncCatalogOverridesFromCloud,
} from '../utils/catalogOverrides.ts';
import {
  AdminCatalogManager,
  AdminEpisodeListManager,
} from './AdminCatalogEpisodeManager.tsx';
import {
  AccessGateConfig,
  clearStoredAccessUnlock,
  fetchAccessGateConfig,
  getDefaultAccessGateConfig,
  saveAccessGateSettings,
} from '../utils/accessGate.ts';
import {
  applyWallpaperBrightnessCss,
  DEFAULT_WALLPAPER_BRIGHTNESS,
  getSavedGlobalWallpaperState,
  getSavedWallpaperBrightness,
  MAX_WALLPAPER_BRIGHTNESS,
  MIN_WALLPAPER_BRIGHTNESS,
  saveGlobalWallpaperBrightness,
  saveGlobalWallpaperSetting,
  syncGlobalWallpaperBrightness,
} from '../utils/wallpaperBrightness.ts';
import {
  isValidBackgroundImageUrl,
  readOriginalImageFileAsDataUrl,
} from '../utils/siteBackground.ts';
import {
  SplashBgType,
  isValidAuthWallpaperUrl,
  isValidSplashVideoUrl,
  saveGlobalAuthWallpaper,
  useAuthWallpaper,
} from '../utils/authWallpaper.ts';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';

interface AdminMediaDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  initialSeriesId?: string;
  initialEpisodeId?: string;
  onOpenCreateWork?: () => void;
}

export const AdminMediaDashboard: React.FC<AdminMediaDashboardProps> = ({
  isOpen,
  onClose,
  initialSeriesId,
  initialEpisodeId,
  onOpenCreateWork,
}) => {
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    initialSeriesId || ALL_MEDIA_WORKS[0]?.id || ''
  );
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>('');
  const [driveInputLink, setDriveInputLink] = useState<string>('');
  const [accountLabelInput, setAccountLabelInput] = useState<string>('');
  const [backupLinks, setBackupLinks] = useState<BackupDriveLink[]>([]);
  const [arabicVttInput, setArabicVttInput] = useState<string>('/subtitles/arabic.vtt');
  const [englishVttInput, setEnglishVttInput] = useState<string>('/subtitles/english.vtt');
  const [customTracks, setCustomTracks] = useState<SubtitleTrack[]>([]);
  const [activeTab, setActiveTab] = useState<
    'editor' | 'catalog' | 'episodes' | 'overview' | 'backup' | 'appearance' | 'security' | 'admins'
  >('editor');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testPlayActive, setTestPlayActive] = useState<boolean>(false);
  const [backupJson, setBackupJson] = useState<string>('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [, setVersionTick] = useState<number>(0);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncingCloud, setSyncingCloud] = useState<boolean>(false);

  // Access Gate security state
  const [gateConfig, setGateConfig] = useState<AccessGateConfig>(getDefaultAccessGateConfig());
  const [gateEnabledInput, setGateEnabledInput] = useState<boolean>(true);
  const [newPasscodeInput, setNewPasscodeInput] = useState<string>('');
  const [showNewPasscode, setShowNewPasscode] = useState<boolean>(false);
  const [savingGate, setSavingGate] = useState<boolean>(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Global Wallpaper Brightness & Lossless Wallpaper state
  const [brightnessDraft, setBrightnessDraft] = useState<number>(() =>
    getSavedWallpaperBrightness()
  );
  const [savingBrightness, setSavingBrightness] = useState<boolean>(false);
  const [brightnessFeedback, setBrightnessFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [globalWallpaperUrl, setGlobalWallpaperUrl] = useState<string>(
    () => getSavedGlobalWallpaperState().wallpaperUrl
  );
  const [globalWallpaperInput, setGlobalWallpaperInput] = useState<string>(
    () => getSavedGlobalWallpaperState().wallpaperUrl
  );
  const [globalClarityBoost, setGlobalClarityBoost] = useState<boolean>(
    () => getSavedGlobalWallpaperState().wallpaperClarityBoost
  );
  const [savingGlobalWallpaper, setSavingGlobalWallpaper] = useState<boolean>(false);
  const [globalWallpaperFeedback, setGlobalWallpaperFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Splash / Auth screen background (static image vs MP4 video)
  const { config: authSplashConfig } = useAuthWallpaper();
  const [splashBgTypeInput, setSplashBgTypeInput] = useState<SplashBgType>(
    () => authSplashConfig.splashBgType
  );
  const [splashImageInput, setSplashImageInput] = useState<string>(
    () => (authSplashConfig.mode === 'url' ? authSplashConfig.wallpaperUrl : '')
  );
  const [splashVideoInput, setSplashVideoInput] = useState<string>(
    () => authSplashConfig.splashVideoUrl || ''
  );
  const [savingSplashBg, setSavingSplashBg] = useState<boolean>(false);
  const [splashBgFeedback, setSplashBgFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Admins management state
  const [adminEmails, setAdminEmails] = useState<string[]>([PRIMARY_ADMIN_EMAIL]);
  const [loadingAdmins, setLoadingAdmins] = useState<boolean>(false);
  const [savingAdmins, setSavingAdmins] = useState<boolean>(false);
  const [newAdminEmailInput, setNewAdminEmailInput] = useState<string>('');
  const [adminsFeedback, setAdminsFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const adminWallpaperFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, handleUpdate);
    window.addEventListener(CUSTOM_WORKS_UPDATED_EVENT, handleUpdate);
    window.addEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, handleUpdate);
    window.addEventListener(ADMIN_EMAILS_CHANGED_EVENT, handleUpdate);
    const unsubAuth = subscribeAuthState((user, ready) => {
      setAuthUser(user);
      setAuthReady(ready);
      if (user) {
        void verifyServerAdminSession(user).then(() => {
          setVersionTick((v) => v + 1);
        });
      }
    });
    return () => {
      window.removeEventListener(SOURCES_UPDATED_EVENT, handleUpdate);
      window.removeEventListener(CUSTOM_WORKS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, handleUpdate);
      window.removeEventListener(ADMIN_EMAILS_CHANGED_EVENT, handleUpdate);
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (isOpen && initialSeriesId) {
      setSelectedSeriesId(initialSeriesId);
      setActiveTab('editor');
    }
    if (isOpen) {
      setSaveError(null);
      void fetchAccessGateConfig({ checkCloud: isVerifiedAdminUser(authUser) })
        .then((cfg) => {
          setGateConfig(cfg);
          setGateEnabledInput(cfg.enabled);
          setGateError(null);
        })
        .catch(() => {
          // Keep default config UI on offline/read errors
        });
      setBrightnessFeedback(null);
      setGlobalWallpaperFeedback(null);
      void syncGlobalWallpaperBrightness({
        includeFirestore: isVerifiedAdminUser(authUser),
      })
        .then((val) => {
          setBrightnessDraft(val);
          const gw = getSavedGlobalWallpaperState();
          setGlobalWallpaperUrl(gw.wallpaperUrl);
          setGlobalWallpaperInput(gw.wallpaperUrl);
          setGlobalClarityBoost(gw.wallpaperClarityBoost);
        })
        .catch(() => {
          // Keep cached brightness & wallpaper safely
        });
      setSplashBgFeedback(null);
      setSplashBgTypeInput(authSplashConfig.splashBgType);
      setSplashImageInput(authSplashConfig.mode === 'url' ? authSplashConfig.wallpaperUrl : '');
      setSplashVideoInput(authSplashConfig.splashVideoUrl || '');
    } else if (!isOpen) {
      applyWallpaperBrightnessCss(getSavedWallpaperBrightness());
    }
  }, [
    isOpen,
    initialSeriesId,
    initialEpisodeId,
    authUser,
    authSplashConfig.splashBgType,
    authSplashConfig.mode,
    authSplashConfig.wallpaperUrl,
    authSplashConfig.splashVideoUrl,
  ]);

  const dynamicAnimeWorks = getEffectiveWorksByCategory('anime');
  const dynamicMovieWorks = getEffectiveWorksByCategory('movie');
  const dynamicTvWorks = getEffectiveWorksByCategory('tv');
  const dynamicDubbedWorks = getEffectiveWorksByCategory('dubbed');
  const dynamicAllMediaWorks = getAllEffectiveMediaWorks();

  const selectedSeries =
    dynamicAllMediaWorks.find((s) => s.id === selectedSeriesId) || dynamicAllMediaWorks[0];
  const allEpisodes = React.useMemo(() => {
    if (!selectedSeries) return [];
    if (selectedSeries.seasons && selectedSeries.seasons.length > 0) {
      return selectedSeries.seasons.flatMap((s) => (s?.episodes || []).filter(Boolean));
    }
    return (selectedSeries.episodes || []).filter(Boolean);
  }, [selectedSeries]);

  // Initialize selected episode
  useEffect(() => {
    if (initialEpisodeId && allEpisodes.some((e) => e?.id === initialEpisodeId)) {
      setSelectedEpisodeId(initialEpisodeId);
    } else if (allEpisodes.length > 0 && !allEpisodes.some((e) => e?.id === selectedEpisodeId)) {
      setSelectedEpisodeId(allEpisodes[0]?.id || '');
    } else if (allEpisodes.length === 0 && selectedEpisodeId !== '') {
      setSelectedEpisodeId('');
    }
  }, [selectedSeriesId, initialEpisodeId, allEpisodes, selectedEpisodeId]);

  const currentEpisode =
    allEpisodes.find((e) => e?.id === selectedEpisodeId) || allEpisodes[0];

  const currentEpisodeId = currentEpisode?.id || '';
  const currentEpisodeFallbackDrive = currentEpisode?.driveLink || '';

  // Load existing configuration only when selected episode ID or modal open state changes
  useEffect(() => {
    if (!currentEpisodeId || !isOpen) return;
    setSaveError(null);
    const saved = getCustomEpisodeSource(currentEpisodeId);
    if (saved) {
      setDriveInputLink(saved.driveLink || saved.videoUrl || '');
      setAccountLabelInput(saved.accountLabel || '');
      setBackupLinks(Array.isArray(saved.backupDriveLinks) ? saved.backupDriveLinks : []);
      const arSub = saved.subtitles?.find((s) => s.lang === 'ar')?.src || '/subtitles/arabic.vtt';
      const enSub = saved.subtitles?.find((s) => s.lang === 'en')?.src || '/subtitles/english.vtt';
      setArabicVttInput(arSub);
      setEnglishVttInput(enSub);
      const others = saved.subtitles?.filter((s) => s.lang !== 'ar' && s.lang !== 'en') || [];
      setCustomTracks(others);
    } else {
      setDriveInputLink(currentEpisodeFallbackDrive);
      setAccountLabelInput('');
      setBackupLinks([]);
      setArabicVttInput('/subtitles/arabic.vtt');
      setEnglishVttInput('/subtitles/english.vtt');
      setCustomTracks([]);
    }
    setTestPlayActive(false);
  }, [currentEpisodeId, currentEpisodeFallbackDrive, isOpen]);

  if (!isOpen) return null;

  const fileId = extractDriveFileId(driveInputLink);
  const isValidDrive = Boolean(fileId);
  const directStreamUrl = fileId ? getDriveDirectStreamUrl(fileId) : '';
  const previewEmbedUrl = fileId ? getDrivePreviewUrl(fileId) : '';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEpisode) return;
    setSaveError(null);

    const trimmedLink = driveInputLink.trim();
    if (!trimmedLink) {
      setSaveError('يرجى وضع رابط Google Drive أو رابط الفيديو المباشر قبل الحفظ.');
      return;
    }

    const normalizedDriveLink = fileId
      ? `https://drive.google.com/uc?export=download&id=${fileId}`
      : normalizeDriveDirectUrl(trimmedLink);

    const subs: SubtitleTrack[] = [
      {
        id: 'sub-ar',
        lang: 'ar',
        label: 'العربية (Arabic)',
        src: arabicVttInput.trim() || '/subtitles/arabic.vtt',
        default: true,
      },
      {
        id: 'sub-en',
        lang: 'en',
        label: 'English (الإنجليزية)',
        src: englishVttInput.trim() || '/subtitles/english.vtt',
        default: false,
      },
      ...customTracks,
    ];

    const result = await saveCustomEpisodeSource(currentEpisode.id, {
      driveLink: normalizedDriveLink,
      videoUrl: normalizedDriveLink,
      accountLabel: accountLabelInput.trim(),
      backupDriveLinks: backupLinks,
      subtitles: subs,
    });

    setDriveInputLink(normalizedDriveLink);
    if (result.savedToCloud) {
      setSaveToast(`تم الحفظ الدائم للحلقة (${currentEpisode.title}) في سحابة Firebase للأبد بنجاح!`);
      setTimeout(() => setSaveToast(null), 5000);
    } else {
      setSaveError(
        formatCloudErrorMessage(
          result.cloudError,
          'تعذر الحفظ في سحابة Firebase الدائمة — تأكد من تسجيل الدخول بحساب المالك عبر Google.'
        )
      );
    }
  };

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const user = await signInWithGoogleAdmin();
      if (await verifyServerAdminSession(user)) {
        setSaveToast('تم تسجيل الدخول بحساب مشرف معتمد! يمكنك المزامنة وحفظ الإعدادات الآن.');
        setTimeout(() => setSaveToast(null), 4500);
      }
    } catch (err) {
      setAuthError(formatCloudErrorMessage(err, 'تعذر تسجيل الدخول عبر Google'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleManualCloudSync = async () => {
    if (!isVerifiedAdminUser(authUser)) {
      setAuthError('المزامنة السحابية متاحة لحساب المشرف الموثق فقط.');
      return;
    }
    setSyncingCloud(true);
    setAuthError(null);
    try {
      const [localWorksMirror] = await Promise.all([
        syncAllLocalCustomWorksToCloudAndServer(),
        syncCustomWorksFromCloud({ forceRefresh: true, includeFirestore: true }),
        syncCatalogOverridesFromCloud({ forceRefresh: true, includeFirestore: true }),
        syncEpisodeSourcesFromServer({ includeFirestore: true }),
      ]);

      let episodesSyncedCount = 0;
      try {
        const res = await syncAllLocalSourcesToCloud({ silentOffline: true });
        episodesSyncedCount = res.syncedCount;
      } catch {
        // Keep local/server episode sources safely even if cloud quota reached
      }

      if (localWorksMirror.cloudError && /quota|resource-exhausted/i.test(localWorksMirror.cloudError)) {
        setSaveToast(
          localWorksMirror.serverMirrored
            ? 'تم حفظ المسلسلات والأعمال على كاش السيرفر بأمان (حصة Firestore اليومية مكتملة مؤقتاً دون أي حذف).'
            : 'تم الاحتفاظ بالمسلسلات والأعمال محلياً بأمان (حصة Firestore اليومية مكتملة مؤقتاً).'
        );
      } else {
        setSaveToast(
          `تمت المزامنة اليدوية بنجاح (${localWorksMirror.totalLocal} أعمال مخصصة${
            episodesSyncedCount > 0 ? ` · ${episodesSyncedCount} حلقة جديدة` : ''
          }).`
        );
      }
      setTimeout(() => setSaveToast(null), 5000);
    } catch (err) {
      setAuthError(formatCloudErrorMessage(err, 'حدث خطأ أثناء المزامنة اليدوية مع السحابة'));
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleResetToDefault = async () => {
    if (!currentEpisode) return;
    if (window.confirm('هل أنت متأكد من حذف تخصيص هذا الرابط واستعادة الإعدادات الأصلية للحلقة؟')) {
      await removeCustomEpisodeSource(currentEpisode.id);
      setDriveInputLink(currentEpisode.driveLink || '');
      setAccountLabelInput('');
      setBackupLinks([]);
      setArabicVttInput('/subtitles/arabic.vtt');
      setEnglishVttInput('/subtitles/english.vtt');
      setCustomTracks([]);
      setSaveToast('تمت استعادة الإعدادات الأصلية للحلقة وحذف التخصيص من السيرفر بنجاح.');
      setTimeout(() => setSaveToast(null), 3500);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      let vttText = content;
      if (file.name.endsWith('.srt')) {
        vttText = convertSrtToVtt(content);
      }
      const blobUrl = createVttBlobUrl(vttText);
      const newTrack: SubtitleTrack = {
        id: `custom-track-${Date.now()}`,
        lang: `custom-${Date.now()}`,
        label: file.name.slice(0, 20),
        src: blobUrl,
      };

      setCustomTracks((prev) => [newTrack, ...prev]);
      setSaveToast(`تم تحميل ملف الترجمة (${file.name}) بنجاح`);
      setTimeout(() => setSaveToast(null), 3000);
    };
    reader.readAsText(file);
  };

  const handleExportBackup = () => {
    const json = exportCustomSourcesBackup();
    setBackupJson(json);
  };

  const handleImportBackup = async () => {
    if (!backupJson.trim()) return;
    const ok = await importCustomSourcesBackup(backupJson, 'merge');
    if (ok) {
      setImportStatus('تم استيراد ودمج الروابط وحفظها تلقائياً على السيرفر وفي ملفات المشروع بنجاح!');
      setBackupJson(exportCustomSourcesBackup());
      setTimeout(() => setImportStatus(null), 4000);
    } else {
      setImportStatus('خطأ: صيغة JSON غير صالحة. يرجى التأكد من صحة البيانات.');
    }
  };

  const handleBackupFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const content = ev.target?.result as string;
      if (!content) return;
      const ok = await importCustomSourcesBackup(content, 'merge');
      if (ok) {
        setBackupJson(exportCustomSourcesBackup());
        setImportStatus('تم رفع ملف النسخة الاحتياطية وحفظ كافة الروابط على السيرفر بنجاح!');
        setTimeout(() => setImportStatus(null), 4000);
      } else {
        setImportStatus('خطأ: ملف النسخة الاحتياطية لا يحتوي على بيانات JSON صالحة.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const allSavedConfigs = getAllCustomEpisodeSources();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2 sm:p-4 backdrop-blur-md overflow-y-auto"
      dir="rtl"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".vtt,.srt,text/vtt"
        onChange={handleFileUpload}
        className="hidden"
      />
      <input
        ref={backupFileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleBackupFileUpload}
        className="hidden"
      />

      <div className="relative w-full max-w-4xl bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl flex flex-col my-auto max-h-[92vh] overflow-hidden text-neutral-100">
        {/* Toast */}
        {saveToast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] bg-emerald-500 text-neutral-950 font-bold px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs sm:text-sm max-w-[92vw]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveToast}</span>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-600/20 text-rose-500 border border-rose-500/30 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white">
                  لوحة تحكم المشرف (Admin Media Dashboard)
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  لوحة خاصة غير مرئية للزوار
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                إدارة روابط Google Drive ومسارات الترجمة VTT في خلفية الموقع ليتم تشغيلها تلقائياً
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isVerifiedAdminUser(authUser) && onOpenCreateWork && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCreateWork();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-950/60 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة مسلسل / فيلم جديد</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict Owner-Only Email Gate */}
        {!authReady ? (
          <div className="p-10 flex flex-col items-center justify-center text-center gap-3 text-xs text-neutral-400">
            <ShieldCheck className="w-8 h-8 text-rose-500 animate-pulse" />
            <span>جاري التحقق من صلاحيات المالك...</span>
          </div>
        ) : !isVerifiedAdminUser(authUser) ? (
          <div className="p-6 sm:p-10 flex flex-col items-center justify-center text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-rose-600/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shadow-lg">
              <Lock className="w-8 h-8" />
            </div>

            {authUser ? (
              <div className="space-y-2 max-w-md">
                <h3 className="text-lg font-black text-rose-400">
                  تم رفض الدخول — هذه اللوحة للمالك فقط
                </h3>
                <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  البريد الإلكتروني الحالي (<span className="font-mono text-amber-300" dir="ltr">{authUser.email}</span>) غير مصرح له بدخول لوحة المشرف. الدخول محصور بالبريد الإلكتروني للمالك الموثق فقط.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-w-md">
                <h3 className="text-lg font-black text-white">
                  لوحة المشرف محمية — دخول المالك فقط
                </h3>
                <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  ممنوع دخول أي شخص آخر إلى لوحة الإدارة. لإضافة المسلسلات والأفلام أو إدارة الروابط وإعدادات القفل، يجب تسجيل الدخول بالبريد الإلكتروني الخاص بالمالك عبر Google.
                </p>
              </div>
            )}

            {authError && (
              <div className="w-full max-w-md p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-bold">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-950/60 disabled:opacity-60"
              >
                <Cloud className="w-4 h-4" />
                <span>
                  {authLoading
                    ? 'جاري فتح نافذة Google...'
                    : authUser
                    ? 'التبديل إلى حساب المالك (Google)'
                    : 'تسجيل دخول المالك عبر Google'}
                </span>
              </button>

              {authUser && (
                <button
                  type="button"
                  onClick={() => void signOutAdmin()}
                  className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 font-bold text-xs cursor-pointer"
                >
                  تسجيل الخروج
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Firebase Permanent Cloud Sync & Admin Auth Bar */}
        <div className="px-5 py-2.5 border-b border-neutral-800 bg-neutral-900/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          {!authReady ? (
            <span className="text-neutral-400">جاري التحقق من اتصال السحابة الدائمة...</span>
          ) : isVerifiedAdminUser(authUser) ? (
            <>
              <div className="flex items-center gap-2 text-emerald-400 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  متصل بسحابة Firebase الدائمة ({authUser?.email}) — كل رابط تحفظه يُخزَّن للأبد ويظهر لجميع الزوار!
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleManualCloudSync}
                  disabled={syncingCloud}
                  className="px-3 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
                  <span>{syncingCloud ? 'جاري المزامنة...' : 'مزامنة للسحابة الآن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutAdmin()}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 font-bold text-[11px] cursor-pointer"
                >
                  خروج
                </button>
              </div>
            </>
          ) : authUser ? (
            <>
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  أنت مسجل بحساب ({authUser.email})، لكن الحفظ في سحابة Firebase مخصص لحسابات المشرفين المعتمدين ({ADMIN_EMAIL} ومن تمت إضافتهم).
                </span>
              </div>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-[11px] cursor-pointer shrink-0"
              >
                {authLoading ? 'جاري التبديل...' : 'تبديل إلى حساب المشرف'}
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-blue-300 font-bold">
                <Cloud className="w-4 h-4 shrink-0 text-blue-400" />
                <span>
                  سجّل الدخول بحساب Google المعتمد كمشرف لتفعيل الحفظ السحابي الدائم في Firebase.
                </span>
              </div>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{authLoading ? 'جاري فتح نافذة Google...' : 'تسجيل الدخول بحساب Google (حفظ للأبد)'}</span>
              </button>
            </>
          )}
        </div>
        {authError && (
          <div className="px-5 py-2 bg-rose-950/60 border-b border-rose-500/30 text-rose-300 text-xs font-bold">
            {authError}
          </div>
        )}

        {/* Sub-nav Tabs */}
        <div className="flex border-b border-neutral-800 bg-neutral-950/50 px-3 sm:px-5 text-xs font-bold overflow-x-auto">
          <button
            onClick={() => setActiveTab('editor')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'editor'
                ? 'border-rose-500 text-rose-500'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>ربط الروابط</span>
          </button>

          <button
            onClick={() => setActiveTab('catalog')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'catalog'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Tv className="w-4 h-4" />
            <span>إدارة المسلسلات والأفلام (حذف / تعديل)</span>
          </button>

          <button
            onClick={() => setActiveTab('episodes')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'episodes'
                ? 'border-violet-400 text-violet-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>تعديل الحلقات والدمج</span>
          </button>

          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'overview'
                ? 'border-rose-500 text-rose-500'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>نظرة عامة ({Object.keys(allSavedConfigs).length} مربوطة)</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('backup');
              handleExportBackup();
            }}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'backup'
                ? 'border-rose-500 text-rose-500'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>النسخ الاحتياطي</span>
          </button>

          <button
            onClick={() => setActiveTab('appearance')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'appearance'
                ? 'border-sky-400 text-sky-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>سطوع الخلفية</span>
          </button>

          <button
            onClick={() => setActiveTab('security')}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'security'
                ? 'border-rose-500 text-rose-500'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>رمز الدخول</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('admins');
              setAdminsFeedback(null);
              if (isVerifiedAdminUser(authUser)) {
                setLoadingAdmins(true);
                void fetchAdminEmailsList()
                  .then((list) => setAdminEmails(list))
                  .finally(() => setLoadingAdmins(false));
              }
            }}
            className={`py-3 px-3.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'admins'
                ? 'border-emerald-400 text-emerald-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>إدارة المشرفين</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
          {activeTab === 'catalog' && (
            <AdminCatalogManager
              onShowToast={(msg) => {
                setSaveToast(msg);
                setTimeout(() => setSaveToast(null), 4500);
              }}
              onJumpToEpisodes={(sid) => {
                setSelectedSeriesId(sid);
                setActiveTab('episodes');
              }}
              onManualCloudSync={handleManualCloudSync}
              syncingCloud={syncingCloud}
              onOpenCreateWork={
                onOpenCreateWork
                  ? () => {
                      onClose();
                      onOpenCreateWork();
                    }
                  : undefined
              }
            />
          )}

          {activeTab === 'episodes' && (
            <AdminEpisodeListManager
              selectedSeriesId={selectedSeriesId}
              onChangeSeriesId={(sid) => setSelectedSeriesId(sid)}
              onShowToast={(msg) => {
                setSaveToast(msg);
                setTimeout(() => setSaveToast(null), 4500);
              }}
            />
          )}

          {activeTab === 'editor' && (
            <div className="space-y-5">
              {/* Selectors Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-neutral-950 p-3.5 rounded-xl border border-neutral-800">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">
                    اختر العمل (أنمي / فيلم / مسلسل):
                  </label>
                  <select
                    value={selectedSeriesId}
                    onChange={(e) => setSelectedSeriesId(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500 cursor-pointer"
                  >
                    <optgroup label="🌸 قسم الأنمي">
                      {dynamicAnimeWorks.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.episodesCount || (s.episodes || []).length} حلقة)
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="🎬 قسم الأفلام السينمائية">
                      {dynamicMovieWorks.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} (فيلم كامل)
                        </option>
                      ))}
                    </optgroup>
                    {dynamicTvWorks.length > 0 && (
                      <optgroup label="📺 المسلسلات التلفزيونية">
                        {dynamicTvWorks.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} ({s.episodesCount || (s.episodes || []).length} حلقة · {(s.seasons || []).length} {(s.seasons || []).length === 1 ? 'موسم' : 'مواسم'})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="🎬 قسم الأنميشن والكرتون">
                      {dynamicDubbedWorks.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.episodesCount || (s.episodes || []).length} حلقة · {(s.seasons || []).length} {(s.seasons || []).length === 1 ? 'موسم' : 'مواسم'})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-neutral-300">
                      اختر الحلقة المراد ربطها:
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveTab('episodes')}
                      className="text-[11px] font-bold text-violet-400 hover:text-violet-300 underline cursor-pointer"
                    >
                      تعديل قائمة الحلقات / الدمج
                    </button>
                  </div>
                  <select
                    value={selectedEpisodeId}
                    onChange={(e) => setSelectedEpisodeId(e.target.value)}
                    disabled={allEpisodes.length === 0}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500 cursor-pointer disabled:opacity-60"
                  >
                    {allEpisodes.length === 0 ? (
                      <option value="">لا توجد حلقات في هذا العمل حالياً</option>
                    ) : selectedSeries?.seasons && selectedSeries.seasons.length > 1 ? (
                      selectedSeries.seasons.map((season) => {
                        const seasonEpisodes = (season?.episodes || []).filter(Boolean);
                        return (
                          <optgroup
                            key={season.id}
                            label={`📺 ${season.title} (${seasonEpisodes.length} حلقة)`}
                          >
                            {seasonEpisodes.map((ep) => {
                              const epCfg = ep?.id ? allSavedConfigs[ep.id] : undefined;
                              const isLinked = Boolean(epCfg?.driveLink || epCfg?.videoUrl);
                              const isArchive = Boolean(epCfg?.accountLabel?.includes('Archive.org'));
                              return (
                                <option key={ep.id} value={ep.id}>
                                  الحلقة {ep.episodeNumber}: {ep.title} {isLinked ? (isArchive ? '🎬 (فيديو Archive.org)' : '⭐ (مربوطة بدرايف)') : ''}
                                </option>
                              );
                            })}
                          </optgroup>
                        );
                      })
                    ) : (
                      allEpisodes.map((ep) => {
                        const epCfg = ep?.id ? allSavedConfigs[ep.id] : undefined;
                        const isLinked = Boolean(epCfg?.driveLink || epCfg?.videoUrl);
                        const isArchive = Boolean(epCfg?.accountLabel?.includes('Archive.org'));
                        return (
                          <option key={ep.id} value={ep.id}>
                            الحلقة {ep.episodeNumber}: {ep.title} {isLinked ? (isArchive ? '🎬 (فيديو Archive.org)' : '⭐ (مربوطة بدرايف)') : ''}
                          </option>
                        );
                      })
                    )}
                  </select>
                </div>
              </div>

              {/* Current Episode Header Info */}
              {currentEpisode ? (
                <div className="flex items-center gap-3 p-3 bg-neutral-950/60 rounded-xl border border-neutral-800/80">
                  <div className="w-20 aspect-video rounded-lg overflow-hidden shrink-0 bg-neutral-800">
                    <img
                      src={currentEpisode.thumbnail}
                      alt={currentEpisode.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono font-bold text-rose-500">
                        الحلقة {currentEpisode.episodeNumber}
                      </span>
                      <span className="text-neutral-500 text-xs">·</span>
                      <span className="text-xs text-neutral-400 font-mono">
                        {currentEpisode.duration}
                      </span>
                      {allSavedConfigs[currentEpisode.id]?.driveLink || allSavedConfigs[currentEpisode.id]?.videoUrl ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          {allSavedConfigs[currentEpisode.id]?.accountLabel?.includes('Archive.org')
                            ? 'مربوطة بفيديو مباشر (Archive.org)'
                            : 'مربوطة بسحابة Google Drive في الخلفية'}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                          المصدر الافتراضي المدمج
                        </span>
                      )}
                      {allSavedConfigs[currentEpisode.id]?.infoHash && (
                        <span
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono"
                          title={`infoHash: ${allSavedConfigs[currentEpisode.id]?.infoHash}`}
                        >
                          Torrent
                          {typeof allSavedConfigs[currentEpisode.id]?.fileIndex === 'number'
                            ? ` · #${allSavedConfigs[currentEpisode.id]?.fileIndex}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                        {currentEpisode.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('episodes')}
                        className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/30 shrink-0 cursor-pointer"
                      >
                        استيراد موسم (Magnet)
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      لا توجد حلقات في هذا العمل حالياً لربطها. انتقل إلى «تعديل الحلقات والدمج» لإضافة حلقة جديدة أولاً.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('episodes')}
                    className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    إضافة حلقة جديدة
                  </button>
                </div>
              )}

              {/* Editor Form */}
              <form onSubmit={handleSave} className="space-y-4">
                {saveError && (
                  <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 text-blue-400" />
                      <span>رابط فيديو Google Drive المباشر (أعلى جودة أصلية بدون ضغط):</span>
                    </label>
                    {isValidDrive && (
                      <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>معرّف الملف: {fileId}</span>
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={driveInputLink}
                    onChange={(e) => setDriveInputLink(e.target.value)}
                    placeholder="https://drive.google.com/uc?export=download&id=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OGvE2upms"
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-neutral-600 focus:outline-none focus:border-rose-500"
                    dir="ltr"
                  />

                  {isValidDrive && (
                    <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-mono text-[11px] truncate" dir="ltr">
                          https://drive.google.com/uc?export=download&id={fileId}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                        بث مباشر أصلي (Full Quality HD)
                      </span>
                    </div>
                  )}

                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    يدعم الروابط من <strong>أي حساب Google Drive</strong> (فقط تأكد من تفعيل خيار «أي شخص لديه الرابط» في درايف). ويتم تحويل أي رابط تلقائياً لأعلى جودة أصلية.
                  </p>
                </div>

                {/* Google Drive Account Label & Multi-Account Backup Mirrors */}
                <div className="p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-xs font-bold text-neutral-200">
                      اسم أو رقم حساب Google Drive (اختياري لترتيب حساباتك):
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {['حساب 1', 'حساب 2', 'حساب 3', 'حساب 4'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAccountLabelInput(preset)}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer border ${
                            accountLabelInput === preset
                              ? 'bg-blue-600 text-white border-blue-500'
                              : 'bg-neutral-900 text-neutral-400 hover:text-white border-neutral-700'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <input
                    type="text"
                    value={accountLabelInput}
                    onChange={(e) => setAccountLabelInput(e.target.value)}
                    placeholder="مثال: حساب درايف 2 أو البريد الخاص بالحساب"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-blue-500"
                  />

                  <div className="pt-2 border-t border-neutral-800/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-neutral-300">
                        روابط احتياطية إضافية لنفس الحلقة (من حسابات Drive أخرى):
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBackupLinks((prev) => [
                            ...prev,
                            {
                              id: `backup-${Date.now()}`,
                              url: '',
                              accountLabel: `حساب ${prev.length + 2}`,
                            },
                          ])
                        }
                        className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة رابط من حساب آخر</span>
                      </button>
                    </div>

                    {backupLinks.map((b, idx) => (
                      <div key={b.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-neutral-900/70 p-2 rounded-lg border border-neutral-800">
                        <input
                          type="text"
                          value={b.accountLabel || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBackupLinks((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, accountLabel: val } : item))
                            );
                          }}
                          placeholder={`حساب ${idx + 2}`}
                          className="sm:col-span-3 bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={b.url}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBackupLinks((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, url: val } : item))
                            );
                          }}
                          placeholder="ضع رابط Google Drive الاحتياطي هنا..."
                          className="sm:col-span-8 bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                          dir="ltr"
                        />
                        <button
                          type="button"
                          onClick={() => setBackupLinks((prev) => prev.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 p-1.5 rounded-lg bg-neutral-800 hover:bg-rose-600/30 text-neutral-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                          title="حذف الرابط الاحتياطي"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Subtitle Configuration */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-neutral-300 block">
                      مسار الترجمة العربية (VTT):
                    </label>
                    <input
                      type="text"
                      value={arabicVttInput}
                      onChange={(e) => setArabicVttInput(e.target.value)}
                      placeholder="/subtitles/arabic.vtt"
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
                      dir="ltr"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-neutral-300 block">
                      مسار الترجمة الإنجليزية (VTT):
                    </label>
                    <input
                      type="text"
                      value={englishVttInput}
                      onChange={(e) => setEnglishVttInput(e.target.value)}
                      placeholder="/subtitles/english.vtt"
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
                      dir="ltr"
                    />
                  </div>
                </div>

                {/* Custom Tracks List & Upload */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-rose-400 border border-neutral-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع ملف ترجمة محلي (.vtt أو .srt)</span>
                  </button>

                  {customTracks.length > 0 && (
                    <span className="text-[11px] text-neutral-400">
                      يوجد {customTracks.length} مسار ترجمة مخصص مضاف
                    </span>
                  )}
                </div>

                {/* Live Test Preview Toggle */}
                {isValidDrive && (
                  <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                        <Play className="w-3.5 h-3.5 text-rose-500" />
                        <span>فحص واختبار البث المباشر الأصلي (Admin Test Player)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setTestPlayActive(!testPlayActive)}
                        className="text-xs font-bold text-rose-400 hover:text-rose-300 underline cursor-pointer"
                      >
                        {testPlayActive ? 'إخفاء المعاينة' : 'تشغيل معاينة فورية'}
                      </button>
                    </div>

                    {testPlayActive && (
                      <div className="aspect-video w-full rounded-lg overflow-hidden bg-black mt-2">
                        <video
                          controls
                          src={directStreamUrl}
                          className="w-full h-full object-contain"
                          playsInline
                        >
                          <source src={directStreamUrl} type="video/mp4" />
                        </video>
                      </div>
                    )}
                  </div>
                )}

                {/* Form Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-800">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={!currentEpisode}
                      className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-950 transition-all flex items-center gap-2 cursor-pointer hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                    >
                      <Save className="w-4 h-4" />
                      <span>حفظ وتفعيل للحلقة فورياً</span>
                    </button>

                    {currentEpisode && allSavedConfigs[currentEpisode.id] && (
                      <button
                        type="button"
                        onClick={handleResetToDefault}
                        className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-rose-400 hover:text-rose-300 font-bold text-xs rounded-xl border border-neutral-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>استرجاع المصدر الأصلي</span>
                      </button>
                    )}
                  </div>

                  <span className="text-[11px] text-emerald-400/90 font-medium">
                    يُحفظ الرابط تلقائياً وبشكل دائم في ملفات السيرفر والموقع ولن يضيع عند تحديث الصفحة أو تغيير المتصفح.
                  </span>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    نظرة عامة على مصادر الحلقات في المنصة
                  </h3>
                  <p className="text-xs text-neutral-400">
                    يمكنك معرفة الحلقات المرتبطة بروابط Google Drive أو الملفات المحلية
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {dynamicAllMediaWorks.map((series) => {
                  const seriesEpisodes = (
                    series.seasons && series.seasons.length > 0
                      ? series.seasons.flatMap((s) => s?.episodes || [])
                      : (series.episodes || [])
                  ).filter(Boolean);

                  return (
                    <div
                      key={series.id}
                      className="bg-neutral-950 rounded-xl border border-neutral-800 overflow-hidden"
                    >
                      <div className="px-4 py-2.5 bg-neutral-900/80 border-b border-neutral-800 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Tv className="w-4 h-4 text-rose-500" />
                          <span className="text-xs sm:text-sm font-bold text-white">
                            {series.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-neutral-400">
                          {seriesEpisodes.length} {seriesEpisodes.length === 1 ? 'فيلم / حلقة' : 'حلقة'}
                        </span>
                      </div>

                      <div className="divide-y divide-neutral-850">
                        {seriesEpisodes.map((ep) => {
                          const custom = allSavedConfigs[ep.id];
                          const isDrive = Boolean(custom?.driveLink);
                          return (
                          <div
                            key={ep.id}
                            className="px-4 py-2.5 flex items-center justify-between hover:bg-neutral-900/40 transition-colors text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono text-rose-400 font-bold shrink-0">
                                #{ep.episodeNumber}
                              </span>
                              <span className="font-medium text-neutral-200 truncate">
                                {ep.title}
                              </span>
                              {ep.isComingSoon && !isDrive && (
                                <span className="text-[10px] bg-amber-500/10 text-amber-400 px-1.5 py-0.2 rounded border border-amber-500/20">
                                  قريباً
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isDrive ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-mono">
                                  <Cloud className="w-3 h-3" />
                                  <span>Google Drive</span>
                                </span>
                              ) : !custom?.infoHash ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700">
                                  محلي
                                </span>
                              ) : null}
                              {custom?.infoHash && (
                                <span
                                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-mono"
                                  title={`infoHash: ${custom.infoHash}`}
                                >
                                  Torrent
                                  {typeof custom.fileIndex === 'number' ? ` #${custom.fileIndex}` : ''}
                                </span>
                              )}

                              <button
                                onClick={() => {
                                  setSelectedSeriesId(series.id);
                                  setSelectedEpisodeId(ep.id);
                                  setActiveTab('editor');
                                }}
                                className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                تعديل
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {activeTab === 'backup' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white mb-1">
                  النسخ الاحتياطي واستيراد قواعد بيانات الروابط
                </h3>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  يمكنك نسخ كافة الروابط المضافة كملف نصي بصيغة JSON لحفظها، أو نقلها إلى أي متصفح أو جهاز آخر بسهولة.
                </p>
              </div>

              {importStatus && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold ${
                    importStatus.startsWith('تم')
                      ? 'bg-emerald-500/20 border border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/20 border border-rose-500/30 text-rose-300'
                  }`}
                >
                  {importStatus}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-neutral-300">
                    بيانات JSON للروابط المحفوظة:
                  </label>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(backupJson);
                      setSaveToast('تم نسخ كود JSON إلى الحافظة');
                      setTimeout(() => setSaveToast(null), 2500);
                    }}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer font-bold"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ إلى الحافظة</span>
                  </button>
                </div>

                <textarea
                  rows={8}
                  value={backupJson}
                  onChange={(e) => setBackupJson(e.target.value)}
                  placeholder="{ 'episode-id': { 'driveLink': '...' } }"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl p-3 text-xs font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
                  dir="ltr"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleImportBackup}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>دمج واستيراد البيانات الآن</span>
                </button>

                <button
                  onClick={downloadEpisodeSourcesBackupFile}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  <Save className="w-4 h-4" />
                  <span>تنزيل ملف نسخة احتياطية (.json)</span>
                </button>

                <button
                  onClick={() => backupFileInputRef.current?.click()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  <Upload className="w-4 h-4" />
                  <span>رفع ملف .json من جهازك</span>
                </button>

                <button
                  onClick={handleExportBackup}
                  className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors border border-neutral-700"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>تحديث المعاينة</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sun className="w-4 h-4 text-sky-400 shrink-0" />
                    <h3 className="text-sm font-bold text-white">
                      التحكم العام في سطوع خلفية الموقع (Wallpaper Brightness)
                    </h3>
                  </div>

                  <span className="text-xs font-mono font-black px-3 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/35 tabular-nums whitespace-nowrap shrink-0">
                    {brightnessDraft}%
                  </span>
                </div>

                <p className="text-xs text-neutral-400 leading-relaxed">
                  ضبط سطوع الخلفية وتعميمه تلقائياً على جميع المستخدمين على الحاسوب والهاتف مع حفظه محلياً لتقليل استهلاك قراءات قاعدة البيانات.
                </p>
              </div>

              {!isVerifiedAdminUser(authUser) ? (
                <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>
                    لتعديل الخلفية العامة أو سطوعها وتعميمهما على جميع الزوار، يرجى تسجيل الدخول بحساب مشرف معتمد أولاً.
                  </span>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={authLoading}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {authLoading ? 'جاري الفتح...' : 'تسجيل دخول المشرف (Google)'}
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Global Admin Wallpaper Uploader (Lossless, Zero Blur, Cached Locally) */}
                  <div className="space-y-4 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          خلفية الموقع العامة (بأعلى حدة وألوانها الكاملة لجميع الزوار)
                        </h4>
                        <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                          تُرفع الصورة وتُعرض بدقتها الأصلية دون تصغير عبر canvas أو ضغط، ودون أي غبش (blur)، وتُحفظ في الكاش المحلي.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingGlobalWallpaper}
                        onClick={async () => {
                          setSavingGlobalWallpaper(true);
                          setGlobalWallpaperFeedback(null);
                          try {
                            const nextBoost = !globalClarityBoost;
                            const res = await saveGlobalWallpaperSetting({
                              mode: 'clarity-only',
                              clarityBoost: nextBoost,
                            });
                            if (res.ok) {
                              setGlobalClarityBoost(res.state.wallpaperClarityBoost);
                            }
                            setGlobalWallpaperFeedback({
                              type: res.ok ? 'success' : 'error',
                              text: res.message,
                            });
                          } finally {
                            setSavingGlobalWallpaper(false);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          globalClarityBoost
                            ? 'bg-sky-500 text-white border-sky-400'
                            : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-neutral-500'
                        }`}
                      >
                        {globalClarityBoost
                          ? 'تحسين الوضوح الخفيف: مفعّل (1.04 / 1.05)'
                          : 'تحسين الوضوح الخفيف: متوقف (أصلي)'}
                      </button>
                    </div>

                    <input
                      ref={adminWallpaperFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setSavingGlobalWallpaper(true);
                        setGlobalWallpaperFeedback(null);
                        try {
                          const original = await readOriginalImageFileAsDataUrl(file);
                          if (original.ok === false) {
                            setGlobalWallpaperFeedback({ type: 'error', text: original.error });
                            return;
                          }
                          const res = await saveGlobalWallpaperSetting({
                            mode: 'upload',
                            dataUrl: original.dataUrl,
                            clarityBoost: globalClarityBoost,
                          });
                          if (res.ok) {
                            setGlobalWallpaperUrl(res.state.wallpaperUrl);
                            setGlobalWallpaperInput(res.state.wallpaperUrl);
                            setSaveToast(res.message);
                            setTimeout(() => setSaveToast(null), 4500);
                          }
                          setGlobalWallpaperFeedback({
                            type: res.ok ? 'success' : 'error',
                            text: res.message,
                          });
                        } finally {
                          setSavingGlobalWallpaper(false);
                          if (adminWallpaperFileRef.current) {
                            adminWallpaperFileRef.current.value = '';
                          }
                        }
                      }}
                    />

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        dir="ltr"
                        value={globalWallpaperInput}
                        onChange={(e) => {
                          setGlobalWallpaperInput(e.target.value);
                          setGlobalWallpaperFeedback(null);
                        }}
                        placeholder="https://example.com/sharp-wallpaper.png"
                        className="flex-1 min-w-0 bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        disabled={savingGlobalWallpaper}
                        onClick={async () => {
                          const clean = globalWallpaperInput.trim();
                          if (!isValidBackgroundImageUrl(clean)) {
                            setGlobalWallpaperFeedback({
                              type: 'error',
                              text: 'يرجى إدخال رابط صورة مباشر صحيح يبدأ بـ https:// أو http://',
                            });
                            return;
                          }
                          setSavingGlobalWallpaper(true);
                          setGlobalWallpaperFeedback(null);
                          try {
                            const res = await saveGlobalWallpaperSetting({
                              mode: 'url',
                              wallpaperUrl: clean,
                              clarityBoost: globalClarityBoost,
                            });
                            if (res.ok) {
                              setGlobalWallpaperUrl(res.state.wallpaperUrl);
                              setSaveToast(res.message);
                              setTimeout(() => setSaveToast(null), 4500);
                            }
                            setGlobalWallpaperFeedback({
                              type: res.ok ? 'success' : 'error',
                              text: res.message,
                            });
                          } finally {
                            setSavingGlobalWallpaper(false);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        حفظ رابط الخلفية للجميع
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={savingGlobalWallpaper}
                        onClick={() => adminWallpaperFileRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-white hover:bg-sky-50 disabled:opacity-60 text-neutral-950 font-black text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {savingGlobalWallpaper
                            ? 'جاري الرفع بالدقة الأصلية...'
                            : 'رفع صورة بدقتها الأصلية (PNG/JPG/WebP)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={savingGlobalWallpaper}
                        onClick={async () => {
                          setSavingGlobalWallpaper(true);
                          setGlobalWallpaperFeedback(null);
                          try {
                            const res = await saveGlobalWallpaperSetting({ mode: 'reset' });
                            if (res.ok) {
                              setGlobalWallpaperUrl('');
                              setGlobalWallpaperInput('');
                              setSaveToast(res.message);
                              setTimeout(() => setSaveToast(null), 4500);
                            }
                            setGlobalWallpaperFeedback({
                              type: res.ok ? 'success' : 'error',
                              text: res.message,
                            });
                          } finally {
                            setSavingGlobalWallpaper(false);
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-neutral-200 border border-neutral-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        استعادة خلفية السماء الافتراضية
                      </button>
                    </div>

                    {globalWallpaperFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs font-bold ${
                          globalWallpaperFeedback.type === 'success'
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        {globalWallpaperFeedback.text}
                      </div>
                    )}
                  </div>

                  {/* Live Brightness Control Layer */}
                  <div className="space-y-4 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
                    {/* Live Mini Preview */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-neutral-300 font-bold">
                        <span>معاينة حية للخلفية الحادّة وطبقة السطوع المنفصلة:</span>
                        <span className="font-mono tabular-nums text-sky-300">
                          {brightnessDraft}%
                        </span>
                      </div>
                      <div className="relative h-32 sm:h-40 rounded-2xl overflow-hidden border border-neutral-700 bg-[#142e69]">
                        <img
                          src={globalWallpaperUrl || animeSkyBg}
                          alt="معاينة سطوع الخلفية"
                          referrerPolicy="no-referrer"
                          style={{
                            imageRendering: 'auto',
                            filter: 'var(--aniverse-bg-filter)',
                          }}
                          className="aniverse-global-bg-layer w-full h-full object-cover opacity-100"
                        />
                        <div className="aniverse-global-bg-dimmer absolute inset-0 transition-[background-color] duration-150" />
                        <div className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-white text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums">
                          السطوع المحدّد: {brightnessDraft}%
                        </div>
                      </div>
                    </div>

                  {/* Range Slider 20% to 100% */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between text-xs text-neutral-300">
                      <span className="font-bold">شريط التحكم بالسطوع:</span>
                      <span className="text-[11px] text-neutral-400 tabular-nums">
                        من {MIN_WALLPAPER_BRIGHTNESS}% (هادئ) إلى {MAX_WALLPAPER_BRIGHTNESS}% (ساطع)
                      </span>
                    </div>

                    <div className="flex items-center gap-3" dir="ltr">
                      <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                        {MIN_WALLPAPER_BRIGHTNESS}%
                      </span>
                      <input
                        type="range"
                        min={MIN_WALLPAPER_BRIGHTNESS}
                        max={MAX_WALLPAPER_BRIGHTNESS}
                        step={5}
                        value={brightnessDraft}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setBrightnessDraft(next);
                          setBrightnessFeedback(null);
                          applyWallpaperBrightnessCss(next);
                        }}
                        aria-label="نسبة سطوع الخلفية"
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                      <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                        {MAX_WALLPAPER_BRIGHTNESS}%
                      </span>
                    </div>

                    {/* Quick Presets */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {[
                        { val: 25, label: '25% ليلي' },
                        { val: 50, label: '50% مريح' },
                        { val: 75, label: '75% متوازن' },
                        { val: 100, label: '100% ساطع' },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => {
                            setBrightnessDraft(preset.val);
                            setBrightnessFeedback(null);
                            applyWallpaperBrightnessCss(preset.val);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                            brightnessDraft === preset.val
                              ? 'bg-sky-500 text-white border-sky-400 shadow'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border-neutral-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {brightnessFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-bold ${
                        brightnessFeedback.type === 'success'
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                          : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {brightnessFeedback.text}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-800">
                    <button
                      type="button"
                      disabled={savingBrightness}
                      onClick={async () => {
                        setSavingBrightness(true);
                        setBrightnessFeedback(null);
                        try {
                          const res = await saveGlobalWallpaperBrightness(brightnessDraft);
                          setBrightnessDraft(res.brightness);
                          setBrightnessFeedback({
                            type: res.ok ? 'success' : 'error',
                            text: res.message,
                          });
                          if (res.ok) {
                            setSaveToast(res.message);
                            setTimeout(() => setSaveToast(null), 4500);
                          }
                        } catch (err) {
                          setBrightnessFeedback({
                            type: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'تعذر حفظ سطوع الخلفية وتعميمه.',
                          });
                        } finally {
                          setSavingBrightness(false);
                        }
                      }}
                      className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span>
                        {savingBrightness
                          ? 'جاري الحفظ والتعميم...'
                          : 'حفظ وتعميم السطوع على الجميع'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={savingBrightness}
                      onClick={async () => {
                        setSavingBrightness(true);
                        setBrightnessFeedback(null);
                        setBrightnessDraft(DEFAULT_WALLPAPER_BRIGHTNESS);
                        try {
                          const res = await saveGlobalWallpaperBrightness(
                            DEFAULT_WALLPAPER_BRIGHTNESS
                          );
                          setBrightnessFeedback({
                            type: res.ok ? 'success' : 'error',
                            text: res.message,
                          });
                          if (res.ok) {
                            setSaveToast(res.message);
                            setTimeout(() => setSaveToast(null), 4500);
                          }
                        } catch (err) {
                          setBrightnessFeedback({
                            type: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'تعذر استعادة السطوع الافتراضي.',
                          });
                        } finally {
                          setSavingBrightness(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-neutral-200 border border-neutral-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      استعادة 100%
                    </button>
                  </div>
                </div>

                {/* Splash / Login Screen Background Type (Static Image vs MP4 Video vs Tilted Poster Wall) */}
                <div className="space-y-4 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        خلفية شاشة البداية / تسجيل الدخول (صورة ثابتة أو فيديو أو جدار بوسترات)
                      </h4>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        اختر بين الصورة الثابتة الحالية أو تشغيل فيديو MP4 أو تفعيل شبكة البوسترات المائلة (Tilted Poster Wall).
                      </p>
                    </div>

                    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-neutral-900 border border-neutral-700">
                      <button
                        type="button"
                        disabled={savingSplashBg}
                        onClick={() => {
                          setSplashBgTypeInput('image');
                          setSplashBgFeedback(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          splashBgTypeInput === 'image'
                            ? 'bg-sky-500 text-white shadow'
                            : 'text-neutral-300 hover:text-white'
                        }`}
                      >
                        صورة ثابتة
                      </button>
                      <button
                        type="button"
                        disabled={savingSplashBg}
                        onClick={() => {
                          setSplashBgTypeInput('video');
                          setSplashBgFeedback(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          splashBgTypeInput === 'video'
                            ? 'bg-sky-500 text-white shadow'
                            : 'text-neutral-300 hover:text-white'
                        }`}
                      >
                        فيديو
                      </button>
                      <button
                        type="button"
                        disabled={savingSplashBg}
                        onClick={() => {
                          setSplashBgTypeInput('poster-wall');
                          setSplashBgFeedback(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          splashBgTypeInput === 'poster-wall'
                            ? 'bg-sky-500 text-white shadow'
                            : 'text-neutral-300 hover:text-white'
                        }`}
                      >
                        Tilted Poster Wall
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-neutral-300 block">
                        رابط الصورة الثابتة لشاشة البداية:
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={splashImageInput}
                        onChange={(e) => {
                          setSplashImageInput(e.target.value);
                          setSplashBgFeedback(null);
                        }}
                        placeholder="https://example.com/login-wallpaper.jpg"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-neutral-300 block">
                        رابط الفيديو (MP4 — اختياري):
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={splashVideoInput}
                        onChange={(e) => {
                          setSplashVideoInput(e.target.value);
                          setSplashBgFeedback(null);
                        }}
                        placeholder="https://example.com/splash-loop.mp4"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  {splashBgFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-bold ${
                        splashBgFeedback.type === 'success'
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                          : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {splashBgFeedback.text}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingSplashBg}
                      onClick={async () => {
                        const cleanImg = splashImageInput.trim();
                        const cleanVideo = splashVideoInput.trim();
                        if (cleanImg && !isValidAuthWallpaperUrl(cleanImg)) {
                          setSplashBgFeedback({
                            type: 'error',
                            text: 'رابط الصورة الثابتة غير صالح.',
                          });
                          return;
                        }
                        if (cleanVideo && !isValidSplashVideoUrl(cleanVideo)) {
                          setSplashBgFeedback({
                            type: 'error',
                            text: 'يرجى إدخال رابط فيديو MP4 مباشر وصحيح (https:// أو http://).',
                          });
                          return;
                        }
                        setSavingSplashBg(true);
                        setSplashBgFeedback(null);
                        try {
                          const res = await saveGlobalAuthWallpaper({
                            mode: 'splash-media',
                            splashBgType: splashBgTypeInput,
                            splashVideoUrl: cleanVideo,
                            wallpaperUrl: cleanImg,
                          });
                          setSplashBgFeedback({
                            type: res.ok ? 'success' : 'error',
                            text: res.message,
                          });
                          if (res.ok) {
                            setSaveToast(res.message);
                            setTimeout(() => setSaveToast(null), 4500);
                          }
                        } catch (err) {
                          setSplashBgFeedback({
                            type: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'تعذر حفظ إعدادات خلفية البداية.',
                          });
                        } finally {
                          setSavingSplashBg(false);
                        }
                      }}
                      className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span>
                        {savingSplashBg ? 'جاري الحفظ...' : 'حفظ خلفية شاشة البداية للجميع'}
                      </span>
                    </button>
                  </div>
                </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-rose-500" />
                    <h3 className="text-sm font-bold text-white">
                      حماية الموقع برمز الدخول الخاص (Access Gate)
                    </h3>
                  </div>

                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                      gateConfig.enabled
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {gateConfig.enabled
                      ? 'مفعّل — يُطلب رمز الدخول عند فتح الموقع'
                      : 'معطّل — الموقع مفتوح للجميع دون رمز'}
                  </span>
                </div>

                <p className="text-xs text-neutral-400 leading-relaxed">
                  يُشفَّر رمز الدخول ولا يظهر لأي زائر. الرمز الافتراضي هو الكود الذي اخترته، ويمكنك تغييره في أي وقت أو إيقاف القفل بالكامل. عند تغيير الرمز تُلغى الجلسات السابقة تلقائياً ليُطلب الرمز الجديد من الزوار.
                </p>
              </div>

              {!isVerifiedAdminUser(authUser) ? (
                <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>
                    لتغيير رمز الدخول أو إيقاف/تشغيل القفل في السحابة، يرجى تسجيل الدخول بحساب مشرف معتمد أولاً.
                  </span>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={authLoading}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs cursor-pointer shrink-0"
                  >
                    {authLoading ? 'جاري الفتح...' : 'تسجيل دخول المشرف (Google)'}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingGate(true);
                    setGateError(null);
                    try {
                      const updated = await saveAccessGateSettings({
                        enabled: gateEnabledInput,
                        newPasscode: newPasscodeInput,
                      });
                      setGateConfig(updated);
                      setNewPasscodeInput('');
                      setSaveToast(
                        updated.enabled
                          ? 'تم حفظ إعدادات القفل ورمز الدخول في سحابة Firebase بنجاح!'
                          : 'تم إيقاف قفل الدخول وحفظ الإعداد في سحابة Firebase بنجاح!'
                      );
                      setTimeout(() => setSaveToast(null), 4500);
                    } catch (err) {
                      setGateError(
                        err instanceof Error ? err.message : 'تعذر حفظ إعدادات رمز الدخول.'
                      );
                    } finally {
                      setSavingGate(false);
                    }
                  }}
                  className="space-y-4 bg-neutral-950 p-4 rounded-2xl border border-neutral-800"
                >
                  {/* Enable/Disable Switch */}
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-neutral-800">
                    <div>
                      <div className="text-xs font-bold text-white">
                        تفعيل قفل الدخول في بداية الموقع
                      </div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        عند التفعيل، لا يظهر أي محتوى أو حلقات للزائر قبل إدخال الرمز الصحيح.
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setGateEnabledInput((prev) => !prev)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-colors cursor-pointer border shrink-0 ${
                        gateEnabledInput
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                          : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border-neutral-700'
                      }`}
                    >
                      {gateEnabledInput ? 'القفل مفعّل (ON)' : 'القفل معطّل (OFF)'}
                    </button>
                  </div>

                  {/* New Passcode Field */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                      <span>تعيين رمز دخول جديد (اختياري):</span>
                    </label>

                    <div className="relative">
                      <input
                        type={showNewPasscode ? 'text' : 'password'}
                        value={newPasscodeInput}
                        onChange={(e) => setNewPasscodeInput(e.target.value)}
                        placeholder="اتركه فارغاً للإبقاء على الرمز الحالي، أو اكتب رمزاً جديداً..."
                        dir="ltr"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2.5 pl-10 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-rose-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPasscode((prev) => !prev)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                        title={showNewPasscode ? 'إخفاء' : 'إظهار'}
                      >
                        {showNewPasscode ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {gateError && (
                    <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-bold">
                      {gateError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={savingGate}
                      className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-950/60 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingGate
                          ? 'جاري الحفظ في السحابة...'
                          : 'حفظ إعدادات رمز الدخول في السحابة'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        clearStoredAccessUnlock();
                        setSaveToast(
                          'تم مسح تصريح الدخول المحلي — عند تسجيل الخروج أو فتح نافذة خاصة سيطلب الموقع الرمز.'
                        );
                        setTimeout(() => setSaveToast(null), 4000);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 text-xs font-bold cursor-pointer"
                    >
                      إلغاء فتح الجلسة الحالية في هذا المتصفح
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {activeTab === 'admins' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-bold text-white">
                      إدارة المشرفين (Admins)
                    </h3>
                  </div>

                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {adminEmails.length} {adminEmails.length === 1 ? 'مشرف' : 'مشرفين'}
                  </span>
                </div>

                <p className="text-xs text-neutral-400 leading-relaxed">
                  أضف بريد أي مشرف جديد لمنحه صلاحيات التعديل وإدارة الخلفيات والأعمال فور تسجيل دخوله، مع بقاء المشرف الأساسي دائماً وغير قابل للحذف.
                </p>
              </div>

              {!isVerifiedAdminUser(authUser) ? (
                <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>
                    لإدارة قائمة المشرفين في السحابة، يرجى تسجيل الدخول بحساب مشرف معتمد أولاً.
                  </span>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={authLoading}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs cursor-pointer shrink-0"
                  >
                    {authLoading ? 'جاري الفتح...' : 'تسجيل الدخول (Google)'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSavingAdmins(true);
                      setAdminsFeedback(null);
                      try {
                        const updatedList = await addAdminEmailToRegistry(newAdminEmailInput);
                        setAdminEmails(updatedList);
                        setNewAdminEmailInput('');
                        setAdminsFeedback({
                          type: 'success',
                          text: 'تمت إضافة المشرف الجديد وتفعيل صلاحياته بنجاح!',
                        });
                        setSaveToast('تمت إضافة المشرف الجديد بنجاح!');
                        setTimeout(() => setSaveToast(null), 4000);
                      } catch (err) {
                        setAdminsFeedback({
                          type: 'error',
                          text: err instanceof Error ? err.message : 'تعذّرت إضافة المشرف.',
                        });
                      } finally {
                        setSavingAdmins(false);
                      }
                    }}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <input
                      type="email"
                      dir="ltr"
                      value={newAdminEmailInput}
                      onChange={(e) => {
                        setNewAdminEmailInput(e.target.value);
                        setAdminsFeedback(null);
                      }}
                      placeholder="new-admin@gmail.com"
                      required
                      className="flex-1 min-w-0 bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={savingAdmins || !newAdminEmailInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{savingAdmins ? 'جاري الإضافة...' : 'إضافة مشرف'}</span>
                    </button>
                  </form>

                  {adminsFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-bold ${
                        adminsFeedback.type === 'success'
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                          : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {adminsFeedback.text}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-neutral-400">
                      <span className="font-bold text-neutral-200">قائمة المشرفين المعتمدين:</span>
                      <button
                        type="button"
                        disabled={loadingAdmins || savingAdmins}
                        onClick={() => {
                          setLoadingAdmins(true);
                          setAdminsFeedback(null);
                          void fetchAdminEmailsList()
                            .then((list) => setAdminEmails(list))
                            .finally(() => setLoadingAdmins(false));
                        }}
                        className="text-[11px] text-neutral-300 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingAdmins ? 'animate-spin' : ''}`} />
                        <span>تحديث</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {adminEmails.map((email) => {
                        const isPrimary = email === PRIMARY_ADMIN_EMAIL;
                        return (
                          <div
                            key={email}
                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isPrimary ? (
                                <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                              ) : (
                                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                              )}
                              <span dir="ltr" className="text-xs font-mono text-white truncate">
                                {email}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isPrimary ? (
                                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-1">
                                  <Lock className="w-3 h-3" />
                                  <span>المشرف الأساسي (دائم)</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={savingAdmins}
                                  onClick={async () => {
                                    setSavingAdmins(true);
                                    setAdminsFeedback(null);
                                    try {
                                      const updated = await removeAdminEmailFromRegistry(email);
                                      setAdminEmails(updated);
                                      setAdminsFeedback({
                                        type: 'success',
                                        text: `تمت إزالة (${email}) من قائمة المشرفين.`,
                                      });
                                    } catch (err) {
                                      setAdminsFeedback({
                                        type: 'error',
                                        text:
                                          err instanceof Error
                                            ? err.message
                                            : 'تعذّر حذف المشرف.',
                                      });
                                    } finally {
                                      setSavingAdmins(false);
                                    }
                                  }}
                                  className="px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/35 text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
};
