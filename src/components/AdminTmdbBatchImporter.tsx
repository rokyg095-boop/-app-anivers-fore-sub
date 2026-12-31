import React, { useState, useRef, useEffect } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Cloud,
  Download,
  Flame,
  Hash,
  Layers,
  Loader2,
  ShieldCheck,
  Square,
  TrendingUp,
  Globe,
} from 'lucide-react';
import {
  CustomWorkCategory,
  CustomWorkRecord,
  buildDubSeriesFromCustomWork,
  formatCloudErrorMessage,
  saveCustomWorkToCloud,
} from '../utils/customWorks.ts';
import { saveSeasonEpisodesOverrideToCloud } from '../utils/catalogOverrides.ts';
import {
  ApiDiscoverItem,
  buildApiImportWorkId,
  discoverWorksFromApis,
  fetchTmdbEnrichmentForWork,
  saveTmdbWorkMapping,
} from '../utils/tmdbMetadata.ts';
import { ADMIN_EMAIL } from '../firebase.ts';

type BatchSourceMode = 'trending' | 'top_rated' | 'popular' | 'ids';

interface AdminTmdbBatchImporterProps {
  category: CustomWorkCategory;
  existingWorkIds: Set<string>;
  isOwnerVerified: boolean;
  onRequireLogin: () => void;
  onBatchComplete: (lastSaved: CustomWorkRecord | null, importedCount: number) => void;
}

interface BatchFailure {
  label: string;
  reason: string;
}

interface BatchProgress {
  done: number;
  total: number;
  currentTitle: string;
  stage: string;
  imported: number;
  skipped: number;
  failed: number;
}

function parseTmdbIds(raw: string): number[] {
  const matches = raw.match(/\d+/g) || [];
  const seen = new Set<number>();
  for (const token of matches) {
    const n = Number(token);
    if (Number.isInteger(n) && n > 0 && n <= 99999999) {
      seen.add(n);
      if (seen.size >= 100) break;
    }
  }
  return Array.from(seen);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /quota exceeded|resource-exhausted|free daily/i.test(msg);
}

const CATEGORY_META: Record<
  CustomWorkCategory,
  {
    singular: string;
    plural: string;
    endpointBadge: string;
    filterNote: string;
    placeholderIds: string;
  }
> = {
  tv: {
    singular: 'مسلسل',
    plural: 'المسلسلات',
    endpointBadge: '/tv/*',
    filterNote: 'المسلسلات التلفزيونية فقط — يُستبعد الأنمي الياباني (genre 16 + ja) تلقائياً',
    placeholderIds: '1399\n66732\n100088, 1396, 60059',
  },
  movie: {
    singular: 'فيلم',
    plural: 'الأفلام',
    endpointBadge: '/movie/*',
    filterNote: 'الأفلام فقط — مسارات TMDB للأفلام حصراً بدون مسلسلات',
    placeholderIds: '157336\n27205\n550, 155, 680',
  },
  anime: {
    singular: 'أنمي',
    plural: 'الأنمي',
    endpointBadge: '/discover/tv?with_genres=16&with_original_language=ja',
    filterNote: 'الأنمي الياباني فقط (تصنيف Animation 16 + لغة أصلية ja)',
    placeholderIds: '1429\n85937\n37854, 95479, 46260',
  },
  dubbed: {
    singular: 'أنيميشن/كرتون',
    plural: 'الأنيميشن والكرتون',
    endpointBadge: '/discover/tv?with_genres=16 (بدون ja)',
    filterNote: 'الأنيميشن والكرتون غير الياباني فقط (تصنيف 16 مع استبعاد اللغة ja)',
    placeholderIds: '94605\n60625\n1434, 4194, 65733',
  },
};

function matchesStrictCategoryClient(
  category: CustomWorkCategory,
  genreIds?: number[],
  originalLanguage?: string
): { ok: boolean; reason?: string } {
  const hasGenres = Array.isArray(genreIds) && genreIds.length > 0;
  const lang = String(originalLanguage || '').trim().toLowerCase();
  const hasAnimation = hasGenres ? genreIds!.includes(16) : false;

  if (category === 'movie') return { ok: true };

  if (category === 'tv') {
    if (hasAnimation && lang === 'ja') {
      return {
        ok: false,
        reason: 'مستبعد تلقائياً: أنمي ياباني (genre 16 + ja) — أضفه من قسم الأنمي',
      };
    }
    return { ok: true };
  }

  if (category === 'anime') {
    if (!hasGenres || !lang) {
      return {
        ok: false,
        reason: 'مستبعد: تعذّر التحقق من أنه أنمي ياباني (genre 16 + ja)',
      };
    }
    if (!(hasAnimation && lang === 'ja')) {
      return {
        ok: false,
        reason: 'مستبعد: ليس أنمي يابانياً (يتطلب genre 16 + لغة أصلية ja)',
      };
    }
    return { ok: true };
  }

  // dubbed (الأنيميشن والكرتون غير الياباني)
  if (!hasGenres || !lang) {
    return {
      ok: false,
      reason: 'مستبعد: تعذّر التحقق من تصنيف الأنيميشن غير الياباني',
    };
  }
  if (!hasAnimation) {
    return {
      ok: false,
      reason: 'مستبعد: ليس عملاً كرتونياً/أنيميشن (لا يحتوي genre 16)',
    };
  }
  if (lang === 'ja') {
    return {
      ok: false,
      reason: 'مستبعد تلقائياً: أنمي ياباني (ja) — أضفه من قسم الأنمي',
    };
  }
  return { ok: true };
}

export const AdminTmdbBatchImporter: React.FC<AdminTmdbBatchImporterProps> = ({
  category,
  existingWorkIds,
  isOwnerVerified,
  onRequireLogin,
  onBatchComplete,
}) => {
  const [sourceMode, setSourceMode] = useState<BatchSourceMode>('trending');
  const [batchSize, setBatchSize] = useState<number>(20);
  const [maxSeasonsToSync, setMaxSeasonsToSync] = useState<number>(3);
  const [skipExisting, setSkipExisting] = useState<boolean>(true);
  const [idsInput, setIdsInput] = useState<string>('');

  const [running, setRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failures, setFailures] = useState<BatchFailure[]>([]);
  const [tmdbMissingNotice, setTmdbMissingNotice] = useState<boolean>(false);

  const cancelRef = useRef<boolean>(false);

  const isMovieCategory = category === 'movie';
  const mediaType: 'tv' | 'movie' = isMovieCategory ? 'movie' : 'tv';
  const meta = CATEGORY_META[category];
  const parsedIds = parseTmdbIds(idsInput);
  const effectiveTargetCount = sourceMode === 'ids' ? parsedIds.length : batchSize;

  useEffect(() => {
    setProgress(null);
    setSummaryMsg(null);
    setErrorMsg(null);
    setFailures([]);
    setTmdbMissingNotice(false);
  }, [category]);

  const handleStop = () => {
    cancelRef.current = true;
  };

  const fetchBatchCandidatesFromFeed = async (
    feed: 'trending' | 'top_rated' | 'popular',
    targetCount: number
  ): Promise<{ items: ApiDiscoverItem[]; configured: boolean }> => {
    const collected: ApiDiscoverItem[] = [];
    const seenTmdbIds = new Set<number>();
    const maxPages = Math.min(12, Math.ceil(targetCount / 10) + 3);

    for (let page = 1; page <= maxPages; page += 1) {
      if (cancelRef.current) break;
      setProgress({
        done: 0,
        total: targetCount,
        currentTitle: '',
        stage: `جاري جلب القائمة من TMDB (صفحة ${page})...`,
        imported: 0,
        skipped: 0,
        failed: 0,
      });

      const res = await discoverWorksFromApis({
        category,
        feed,
        page,
      });

      if (!res.configured && res.sourcesAvailable && !res.sourcesAvailable.tmdb) {
        return { items: [], configured: false };
      }

      const pageItems = (res.results || []).filter(
        (it) => it.source === 'tmdb' && typeof it.tmdbId === 'number' && it.tmdbId > 0
      );

      if (pageItems.length === 0) {
        if (page === 1 && !res.configured) {
          return { items: [], configured: false };
        }
        break;
      }

      for (const it of pageItems) {
        const tid = Number(it.tmdbId);
        if (!tid || seenTmdbIds.has(tid)) continue;
        if (
          Array.isArray(it.genreIds) &&
          it.genreIds.length > 0 &&
          it.originalLanguage &&
          !matchesStrictCategoryClient(category, it.genreIds, it.originalLanguage).ok
        ) {
          continue;
        }
        const candidateWorkId = buildApiImportWorkId(category, it);
        if (skipExisting && existingWorkIds.has(candidateWorkId)) {
          continue;
        }
        seenTmdbIds.add(tid);
        collected.push(it);
        if (collected.length >= targetCount) break;
      }

      if (collected.length >= targetCount || page >= (res.totalPages || 1)) {
        break;
      }
      await sleep(90);
    }

    return { items: collected, configured: true };
  };

  const handleStartBatch = async () => {
    setErrorMsg(null);
    setSummaryMsg(null);
    setFailures([]);
    setTmdbMissingNotice(false);

    if (!isOwnerVerified) {
      setErrorMsg(
        `يرجى تسجيل الدخول بحساب المالك (${ADMIN_EMAIL}) أولاً لحفظ الدفعة في قاعدة بيانات Firebase.`
      );
      onRequireLogin();
      return;
    }

    if (sourceMode === 'ids' && parsedIds.length === 0) {
      setErrorMsg('أدخل رقم tmdbId واحد على الأقل (مثال: 1399, 66732, 94605).');
      return;
    }

    cancelRef.current = false;
    setRunning(true);

    let importedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let lastSaved: CustomWorkRecord | null = null;
    const localFailures: BatchFailure[] = [];
    let quotaStopped = false;

    try {
      // Build uniform target queue of { tmdbId, fallbackDiscover? }
      let queue: Array<{ tmdbId: number; discover?: ApiDiscoverItem }> = [];

      if (sourceMode === 'ids') {
        queue = parsedIds.map((id) => ({ tmdbId: id }));
      } else {
        const feedRes = await fetchBatchCandidatesFromFeed(sourceMode, batchSize);
        if (!feedRes.configured) {
          setTmdbMissingNotice(true);
          setErrorMsg(
            'مفتاح TMDB_API_KEY غير مضبوط في إعدادات الأسرار (Settings → Secrets). أضفه ثم أعد المحاولة.'
          );
          return;
        }
        queue = feedRes.items
          .filter((it) => it.tmdbId && it.tmdbId > 0)
          .map((it) => ({ tmdbId: Number(it.tmdbId), discover: it }));
      }

      if (queue.length === 0) {
        setSummaryMsg(
          skipExisting
            ? `جميع أعمال ${meta.plural} في هذه الدفعة مضافة مسبقاً بالفعل — لم يتم حذف أو تعديل أي عمل موجود.`
            : `لم يرجع TMDB أي نتائج مطابقة لقسم ${meta.plural} حالياً.`
        );
        return;
      }

      const total = queue.length;

      for (let i = 0; i < total; i += 1) {
        if (cancelRef.current) break;

        const entry = queue[i];
        const tmdbId = entry.tmdbId;
        const discover = entry.discover;
        const workId = `cw-${category}-tmdb-${tmdbId}`.slice(0, 100);
        const displayLabel = discover?.title || discover?.originalTitle || `TMDB #${tmdbId}`;

        // Strictly never overwrite existing works or Drive links when skipExisting is enabled
        if (skipExisting && existingWorkIds.has(workId)) {
          skippedCount += 1;
          setProgress({
            done: i + 1,
            total,
            currentTitle: displayLabel,
            stage: 'تم التخطي (موجود مسبقاً دون تعديل)',
            imported: importedCount,
            skipped: skippedCount,
            failed: failedCount,
          });
          continue;
        }

        setProgress({
          done: i,
          total,
          currentTitle: displayLabel,
          stage: 'جاري جلب تفاصيل العمل من TMDB...',
          imported: importedCount,
          skipped: skippedCount,
          failed: failedCount,
        });

        try {
          const enrichParams = new URLSearchParams({
            tmdbId: String(tmdbId),
            mediaType,
            seasonNumber: '1',
          });
          const res = await fetch(`/api/tmdb/enrich?${enrichParams.toString()}`, {
            cache: 'no-store',
          });
          const enriched = res.ok ? await res.json() : null;

          if (enriched && enriched.configured === false) {
            setTmdbMissingNotice(true);
            setErrorMsg(
              'مفتاح TMDB_API_KEY غير مضبوط في إعدادات الأسرار (Settings → Secrets).'
            );
            break;
          }

          if (!enriched?.found && !discover) {
            failedCount += 1;
            localFailures.push({
              label: `TMDB #${tmdbId}`,
              reason: `لم يُعثر على ${meta.singular} بهذا الرقم في TMDB`,
            });
            continue;
          }

          // Strict section-only validation (essential for manually pasted tmdbId lists)
          const resolvedGenreIds: number[] | undefined =
            Array.isArray(enriched?.genreIds) && enriched.genreIds.length > 0
              ? enriched.genreIds
              : Array.isArray(discover?.genreIds)
              ? discover.genreIds
              : undefined;
          const resolvedLang = String(
            enriched?.originalLanguage || discover?.originalLanguage || ''
          ).trim();
          const categoryCheck = matchesStrictCategoryClient(
            category,
            resolvedGenreIds,
            resolvedLang
          );
          if (!categoryCheck.ok) {
            skippedCount += 1;
            localFailures.push({
              label: `${enriched?.title || discover?.title || displayLabel} (#${tmdbId})`,
              reason: categoryCheck.reason || `لا يطابق قسم ${meta.plural}`,
            });
            setProgress({
              done: i + 1,
              total,
              currentTitle: enriched?.title || discover?.title || displayLabel,
              stage: 'تم الاستبعاد (خارج نطاق القسم المحدد)',
              imported: importedCount,
              skipped: skippedCount,
              failed: failedCount,
            });
            continue;
          }

          const title = String(
            enriched?.title || discover?.title || enriched?.originalTitle || discover?.originalTitle || displayLabel
          ).trim();
          const originalTitle = String(
            enriched?.originalTitle || discover?.originalTitle || title
          ).trim();
          const coverImage = String(
            enriched?.posterUrl ||
              discover?.posterUrl ||
              enriched?.backdropUrl ||
              discover?.backdropUrl ||
              ''
          ).trim();
          const bannerImage = String(
            enriched?.backdropUrl || discover?.backdropUrl || coverImage
          ).trim();

          if (!coverImage) {
            failedCount += 1;
            localFailures.push({
              label: `${title} (#${tmdbId})`,
              reason: 'لا يحتوي على صورة غلاف في TMDB',
            });
            continue;
          }

          const rawOverview = String(enriched?.overview || discover?.overview || '').trim();
          const year = String(enriched?.releaseDate || discover?.releaseDate || '').slice(0, 4);
          const safeSynopsis =
            rawOverview ||
            `${title}${year ? ` (${year})` : ''} — متاح للمشاهدة عبر NexStream (TMDB #${tmdbId}).`;

          const genresRaw =
            Array.isArray(enriched?.genres) && enriched.genres.length > 0
              ? (enriched.genres as string[])
              : discover?.genres || [];
          const genres = genresRaw.slice(0, 5);
          if (genres.length === 0) {
            genres.push(category === 'movie' ? 'سينما' : category === 'anime' ? 'أنمي' : 'دراما');
          }

          const rating =
            Number(enriched?.rating || discover?.voteAverage || 8.0) || 8.0;

          const totalSeasons = isMovieCategory
            ? 1
            : Math.min(30, Math.max(1, Number(enriched?.seasonsCount || 1)));
          const season1Eps: Array<{
            episodeNumber?: number;
            name?: string;
            nameEn?: string;
            durationText?: string;
            stillUrl?: string;
            airDate?: string;
            overview?: string;
            overviewEn?: string;
          }> = Array.isArray(enriched?.episodes) ? enriched.episodes : [];

          const initialEpEstimate = isMovieCategory
            ? 1
            : Math.min(
                300,
                Math.max(
                  1,
                  season1Eps.length > 0 ? season1Eps.length * Math.min(totalSeasons, maxSeasonsToSync) : totalSeasons * 10
                )
              );

          setProgress({
            done: i,
            total,
            currentTitle: title,
            stage: 'جاري حفظ العمل في Firebase...',
            imported: importedCount,
            skipped: skippedCount,
            failed: failedCount,
          });

          const saved = await saveCustomWorkToCloud({
            workId,
            category,
            title,
            originalTitle,
            coverImage,
            bannerImage,
            genres,
            dubStudio: 'TMDB · NexStream',
            rating,
            seasonsCount: totalSeasons,
            episodesCount: initialEpEstimate,
            synopsis: safeSynopsis,
          });

          // Map tmdbId locally and on server so NexStream opens immediately as primary server
          void saveTmdbWorkMapping(
            saved.workId,
            tmdbId,
            mediaType,
            saved.originalTitle || saved.title
          );

          // Sync seasons & episodes into seasonOverrides (NEVER touches existing Google Drive episodeSources)
          if (!isMovieCategory) {
            const builtSeries = buildDubSeriesFromCustomWork(saved);
            const seasonsCap = Math.min(builtSeries.seasons.length, maxSeasonsToSync);

            for (let sIdx = 0; sIdx < seasonsCap; sIdx += 1) {
              if (cancelRef.current) break;
              const season = builtSeries.seasons[sIdx];
              const sNum = season.seasonNumber;

              setProgress({
                done: i,
                total,
                currentTitle: title,
                stage: `جاري حفظ حلقات الموسم ${sNum} من ${seasonsCap}...`,
                imported: importedCount,
                skipped: skippedCount,
                failed: failedCount,
              });

              let tmdbEps = sNum === 1 ? season1Eps : [];
              if (sNum > 1) {
                const sEnrich = await fetchTmdbEnrichmentForWork(
                  {
                    id: saved.workId,
                    title: saved.title,
                    originalTitle: saved.originalTitle,
                    category: saved.category,
                  },
                  sNum,
                  false
                );
                tmdbEps = sEnrich?.episodes || [];
                await sleep(60);
              }

              if (tmdbEps.length > 0) {
                const syncedEps = tmdbEps.slice(0, 250).map((tmEp, epIdx) => {
                  const epNum = tmEp.episodeNumber || epIdx + 1;
                  const epId =
                    sNum === 1
                      ? `${saved.workId}-ep-${epNum}`
                      : `${saved.workId}-s${sNum}-ep-${epNum}`;
                  return {
                    id: epId,
                    episodeNumber: epNum,
                    title: tmEp.name || tmEp.nameEn || `الحلقة ${epNum}`,
                    duration: tmEp.durationText || '45:00',
                    thumbnail: tmEp.stillUrl || saved.coverImage,
                    videoUrl: '',
                    dubStudio: saved.dubStudio,
                    voiceActors: [saved.dubStudio],
                    releaseDate: tmEp.airDate || 'TMDB',
                    description: tmEp.overview || tmEp.overviewEn || saved.synopsis,
                    // Open immediately via NexStream (Drive remains backup whenever linked)
                    isComingSoon: false,
                  };
                });

                await saveSeasonEpisodesOverrideToCloud(
                  builtSeries,
                  season,
                  syncedEps,
                  `الموسم ${sNum}`
                );
              }
            }
          }

          importedCount += 1;
          lastSaved = saved;
        } catch (err) {
          if (isQuotaError(err)) {
            quotaStopped = true;
            setErrorMsg(
              'تم بلوغ الحد اليومي لقاعدة بيانات Firebase (Quota exceeded) — تم إيقاف الدفعة بأمان. يتجدد الحد يومياً منتصف الليل بتوقيت المحيط الهادئ.'
            );
            break;
          }
          failedCount += 1;
          localFailures.push({
            label: `${displayLabel} (#${tmdbId})`,
            reason: formatCloudErrorMessage(err, 'تعذّر حفظ هذا العمل'),
          });
        }

        setProgress({
          done: i + 1,
          total,
          currentTitle: displayLabel,
          stage: 'تمت معالجة العمل',
          imported: importedCount,
          skipped: skippedCount,
          failed: failedCount,
        });

        // Gentle yield so the browser stays smooth and responsive
        await sleep(100);
      }

      setFailures(localFailures);

      const stoppedText = cancelRef.current
        ? 'تم إيقاف الاستيراد يدوياً. '
        : quotaStopped
        ? 'توقف الاستيراد عند حد السحابة اليومي. '
        : '';

      setSummaryMsg(
        `${stoppedText}تم استيراد وحفظ ${importedCount} ${meta.singular} في قسم «${meta.plural}» بنجاح (مع ربط NexStream كسيرفر أساسي وإبقاء روابط Google Drive الاحتياطية دون أي تعديل).` +
          (skippedCount > 0 ? ` تم تخطي/استبعاد ${skippedCount}.` : '') +
          (failedCount > 0 ? ` تعذّر استيراد ${failedCount}.` : '')
      );

      if (importedCount > 0) {
        onBatchComplete(lastSaved, importedCount);
      }
    } catch (err) {
      setErrorMsg(formatCloudErrorMessage(err, 'حدث خطأ أثناء تنفيذ الاستيراد المجمّع'));
    } finally {
      setRunning(false);
      cancelRef.current = false;
    }
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-neutral-950 border border-indigo-500/35 space-y-4">
        {/* Title & Safe Behavior Note */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              <span>الاستيراد المجمّع على دفعات من TMDB</span>
            </h3>
            <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
              يجلب 20 أو 50 عملاً دفعة واحدة مع مواسمها وحلقاتها، ويحفظها في Firebase مربوطة بـ{' '}
              <span className="text-indigo-300 font-bold">NexStream كأساسي</span> مع بقاء{' '}
              <span className="text-emerald-300 font-bold">Google Drive كاحتياطي</span> دون حذف أو تعديل أي أعمال أو روابط قائمة.
            </p>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1 shrink-0">
            <Globe className="w-3 h-3" />
            <span>TMDB → NexStream</span>
          </span>
        </div>

        {/* Active Strict Category Filter Notice */}
        <div className="px-3 py-2 rounded-xl bg-emerald-950/35 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-emerald-200 font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>نطاق الاستيراد: {meta.filterNote}</span>
          </span>
          <code
            dir="ltr"
            className="text-[10px] font-mono text-emerald-300 bg-neutral-950/80 px-2 py-0.5 rounded-md border border-emerald-500/25"
          >
            {meta.endpointBadge}
          </code>
        </div>

        {/* Source Picker */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'trending', label: 'الرائج الآن', icon: <TrendingUp className="w-3.5 h-3.5" /> },
              { id: 'top_rated', label: 'الأعلى تقييماً', icon: <Award className="w-3.5 h-3.5" /> },
              { id: 'popular', label: 'الأكثر شعبية', icon: <Flame className="w-3.5 h-3.5" /> },
              { id: 'ids', label: 'لصق أرقام tmdbId', icon: <Hash className="w-3.5 h-3.5" /> },
            ] as Array<{ id: BatchSourceMode; label: string; icon: React.ReactNode }>
          ).map((tab) => {
            const active = sourceMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={running}
                onClick={() => {
                  setSourceMode(tab.id);
                  setErrorMsg(null);
                }}
                className={`py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-400 shadow'
                    : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Feed Batch Size OR Pasted IDs */}
        {sourceMode === 'ids' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <label className="font-bold text-neutral-300">
                ألصق أرقام tmdbId (مفصولة بفاصلة أو مسافة أو سطر جديد — حتى 100 رقم):
              </label>
              <span className="font-mono text-indigo-300 font-bold">
                {parsedIds.length} معرّف صالح
              </span>
            </div>
            <textarea
              value={idsInput}
              disabled={running}
              onChange={(e) => setIdsInput(e.target.value)}
              rows={4}
              dir="ltr"
              placeholder={meta.placeholderIds}
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl p-3 text-xs font-mono text-white focus:outline-none focus:border-indigo-400 disabled:opacity-50"
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-neutral-900/70 border border-neutral-800 rounded-xl p-3">
            <span className="text-xs font-bold text-neutral-200">
              عدد الأعمال في هذه الدفعة:
            </span>
            <div className="flex items-center gap-2">
              {[10, 20, 50].map((size) => (
                <button
                  key={size}
                  type="button"
                  disabled={running}
                  onClick={() => setBatchSize(size)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer disabled:opacity-50 ${
                    batchSize === size
                      ? 'bg-emerald-500 text-neutral-950 border-emerald-400 shadow'
                      : 'bg-neutral-950 text-neutral-300 border-neutral-700 hover:text-white'
                  }`}
                >
                  {size} {size === 20 ? '(موصى به للتجربة)' : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Season Sync Depth & Safe Skip Existing Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          {!isMovieCategory && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-neutral-400 font-bold">مزامنة الحلقات:</span>
              {[
                { val: 1, label: 'الموسم 1 (سريع)' },
                { val: 3, label: 'حتى 3 مواسم' },
                { val: 6, label: 'حتى 6 مواسم' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  disabled={running}
                  onClick={() => setMaxSeasonsToSync(opt.val)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-50 ${
                    maxSeasonsToSync === opt.val
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <label className="flex items-center gap-2 text-[11px] font-bold text-neutral-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipExisting}
              disabled={running}
              onChange={(e) => setSkipExisting(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 rounded"
            />
            <span>تخطي الأعمال الموجودة مسبقاً (حماية كاملة للروابط الحالية)</span>
          </label>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-800">
          <div className="text-[11px] text-neutral-400 flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              يستخدم <code className="font-mono text-sky-300" dir="ltr">TMDB_API_KEY</code> من الأسرار على الخادم فقط.
            </span>
          </div>

          <div className="flex items-center gap-2">
            {running && (
              <button
                type="button"
                onClick={handleStop}
                className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-500/40 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-rose-300" />
                <span>إيقاف الدفعة</span>
              </button>
            )}

            <button
              type="button"
              disabled={running || effectiveTargetCount === 0}
              onClick={() => void handleStartBatch()}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-neutral-950 font-black text-xs flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-950/40 transition-colors"
            >
              {running ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الاستيراد التدريجي...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>
                    بدء الاستيراد المجمّع ({effectiveTargetCount} {meta.singular})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Visual Progress Bar */}
        {progress && (
          <div className="p-3.5 rounded-xl bg-neutral-900 border border-indigo-500/30 space-y-2.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="min-w-0">
                <div className="font-black text-white truncate">
                  {progress.currentTitle || 'جاري التحضير...'}
                </div>
                <div className="text-[11px] text-indigo-300 truncate">{progress.stage}</div>
              </div>
              <span className="font-mono font-black text-emerald-300 shrink-0 tabular-nums">
                {progress.done}/{progress.total} ({pct}%)
              </span>
            </div>

            <div className="w-full h-2.5 bg-neutral-950 rounded-full overflow-hidden border border-neutral-800">
              <div
                className="h-full bg-gradient-to-l from-emerald-400 via-sky-400 to-indigo-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold tabular-nums">
              <span className="text-emerald-400">تم حفظها: {progress.imported}</span>
              <span className="text-sky-300">تم تخطيها: {progress.skipped}</span>
              <span className="text-rose-400">تعذّرت: {progress.failed}</span>
            </div>
          </div>
        )}

        {/* TMDB Secret Missing Notice */}
        {tmdbMissingNotice && (
          <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              تأكد من إضافة المتغير <code className="font-mono" dir="ltr">TMDB_API_KEY</code> في{' '}
              <strong>Settings → Secrets</strong> في AI Studio ثم أعد تشغيل الدفعة.
            </span>
          </div>
        )}

        {/* Error Message */}
        {errorMsg && !tmdbMissingNotice && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Summary Message */}
        {summaryMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{summaryMsg}</span>
          </div>
        )}

        {/* Compact Failures / Exclusions Breakdown */}
        {failures.length > 0 && (
          <div className="p-3 rounded-xl bg-neutral-900 border border-rose-500/30 space-y-1.5 max-h-36 overflow-y-auto">
            <div className="text-[11px] font-black text-rose-300">
              تفاصيل الأعمال المستبعدة أو التي تعذّر استيرادها ({failures.length}):
            </div>
            {failures.map((f, idx) => (
              <div key={`${f.label}-${idx}`} className="text-[11px] text-neutral-300">
                <strong className="text-white">{f.label}:</strong> {f.reason}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
