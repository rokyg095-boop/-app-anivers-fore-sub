import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  BookOpen,
  Play,
  Tv,
  Film,
  MonitorPlay,
  Volume2,
  SlidersHorizontal,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { Comic, DubSeries } from '../data/mockData';
import { CUSTOM_WORKS_UPDATED_EVENT } from '../utils/customWorks';
import { CATALOG_OVERRIDES_UPDATED_EVENT } from '../utils/catalogOverrides';
import {
  buildLocalAndCachedUnifiedCatalog,
  mergeAndDeduplicateEntries,
  prefetchTmdbSeedFeedsOnce,
  searchTmdbUnifiedWithCache,
  TMDB_CACHE_UPDATED_EVENT,
  UnifiedSearchEntry,
  UnifiedSectionType,
} from '../utils/unifiedSearch';
import { NavTabType } from './Navbar';

type SectionFilter = 'all' | UnifiedSectionType;

const SECTION_LABELS: { id: SectionFilter; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'animation_movies', label: 'أفلام الأنميشن' },
  { id: 'movie', label: 'الأفلام' },
  { id: 'tv', label: 'المسلسلات التلفزيونية' },
  { id: 'anime', label: 'الأنمي' },
  { id: 'dubbed', label: 'الأنميشن والكرتون' },
  { id: 'comics', label: 'الكوميكس' },
];

const CORE_GENRES: string[] = [
  'أنيميشن',
  'أكشن',
  'مغامرات',
  'فانتازيا',
  'دراما',
  'عائلي',
  'خيال علمي',
  'غموض',
  'كوميديا',
  'رعب نفسي',
];

interface GlobalSearchPanelProps {
  onSelectMedia: (series: DubSeries) => void;
  onSelectComic: (comic: Comic) => void;
  onNavigateTab: (tab: NavTabType) => void;
  onCloseModal?: () => void;
  isModal?: boolean;
  initialQuery?: string;
}

export const GlobalSearchPanel: React.FC<GlobalSearchPanelProps> = ({
  onSelectMedia,
  onSelectComic,
  onNavigateTab,
  onCloseModal,
  isModal = false,
  initialQuery = '',
}) => {
  const [query, setQuery] = useState<string>(initialQuery);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [catalogTick, setCatalogTick] = useState<number>(0);
  const [seedTmdbItems, setSeedTmdbItems] = useState<UnifiedSearchEntry[]>([]);
  const [remoteSearchItems, setRemoteSearchItems] = useState<UnifiedSearchEntry[]>([]);
  const [remoteSearching, setRemoteSearching] = useState<boolean>(false);

  // Refresh local & TMDB cached catalog whenever custom works, catalog overrides, or TMDB caches update
  useEffect(() => {
    const refresh = () => setCatalogTick((t) => t + 1);
    window.addEventListener(CUSTOM_WORKS_UPDATED_EVENT, refresh);
    window.addEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, refresh);
    window.addEventListener(TMDB_CACHE_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(CUSTOM_WORKS_UPDATED_EVENT, refresh);
      window.removeEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, refresh);
      window.removeEventListener(TMDB_CACHE_UPDATED_EVENT, refresh);
    };
  }, []);

  // Warm TMDB discover seed feeds once per session (served via server disk/RAM cache)
  useEffect(() => {
    let cancelled = false;
    void prefetchTmdbSeedFeedsOnce().then((items) => {
      if (!cancelled && items.length > 0) {
        setSeedTmdbItems(items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced server-side TMDB search when query >= 2 chars (with client localStorage cache)
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || sectionFilter === 'comics') {
      setRemoteSearchItems([]);
      setRemoteSearching(false);
      return;
    }

    const scope: 'multi' | 'movie' | 'tv' =
      sectionFilter === 'movie' || sectionFilter === 'animation_movies'
        ? 'movie'
        : sectionFilter === 'tv' || sectionFilter === 'anime' || sectionFilter === 'dubbed'
        ? 'tv'
        : 'multi';

    const controller = new AbortController();
    setRemoteSearching(true);

    const timer = window.setTimeout(() => {
      void searchTmdbUnifiedWithCache(trimmed, scope, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setRemoteSearchItems(res.items);
          }
        })
        .catch(() => {
          // Non-fatal: local + cached items remain visible
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setRemoteSearching(false);
          }
        });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, sectionFilter]);

  const localAndCachedItems = useMemo<UnifiedSearchEntry[]>(() => {
    void catalogTick;
    const base = buildLocalAndCachedUnifiedCatalog({ includeComics: true });
    return mergeAndDeduplicateEntries(base, seedTmdbItems);
  }, [catalogTick, seedTmdbItems]);

  const allItems = useMemo<UnifiedSearchEntry[]>(() => {
    if (remoteSearchItems.length === 0) return localAndCachedItems;
    return mergeAndDeduplicateEntries(localAndCachedItems, remoteSearchItems);
  }, [localAndCachedItems, remoteSearchItems]);

  const allGenres = useMemo<string[]>(() => {
    const set = new Set<string>();
    allItems.forEach((item) => {
      item.genres.forEach((g) => {
        const clean = g.trim();
        if (clean) set.add(clean);
      });
    });
    CORE_GENRES.forEach((g) => set.add(g));
    return Array.from(set);
  }, [allItems]);

  const remoteMatchIdSet = useMemo(
    () => new Set(remoteSearchItems.map((item) => item.id)),
    [remoteSearchItems]
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (sectionFilter !== 'all' && item.section !== sectionFilter) return false;
      if (selectedGenre !== 'all') {
        const gLower = selectedGenre.toLowerCase();
        const hasGenre = item.genres.some((g) => g.toLowerCase().includes(gLower));
        if (!hasGenre) return false;
      }
      if (!q) return true;
      if (remoteMatchIdSet.has(item.id)) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalTitle.toLowerCase().includes(q) ||
        item.synopsis.toLowerCase().includes(q) ||
        item.sectionLabel.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [allItems, query, sectionFilter, selectedGenre, remoteMatchIdSet]);

  const showResults =
    isModal || query.trim().length > 0 || sectionFilter !== 'all' || selectedGenre !== 'all';

  const handleOpenItem = (item: UnifiedSearchEntry) => {
    if (onCloseModal) onCloseModal();
    if (item.kind === 'comic' && item.comic) {
      onSelectComic(item.comic);
    } else if (item.mediaSeries) {
      onSelectMedia(item.mediaSeries);
    }
  };

  const renderSectionIcon = (sec: UnifiedSectionType) => {
    if (sec === 'animation_movies') return <Sparkles className="w-3.5 h-3.5 text-white shrink-0" />;
    if (sec === 'anime') return <Tv className="w-3.5 h-3.5 text-white shrink-0" />;
    if (sec === 'movie') return <Film className="w-3.5 h-3.5 text-white shrink-0" />;
    if (sec === 'tv') return <MonitorPlay className="w-3.5 h-3.5 text-white shrink-0" />;
    if (sec === 'comics') return <BookOpen className="w-3.5 h-3.5 text-white shrink-0" />;
    return <Volume2 className="w-3.5 h-3.5 text-white shrink-0" />;
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Frosted Periwinkle Search Input */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-white/85 absolute top-1/2 right-3.5 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن فيلم، فيلم أنميشن، مسلسل، أنمي، أو كوميكس..."
            autoFocus={isModal}
            className="w-full min-h-[44px] glass-pill rounded-full py-2.5 pr-10 pl-10 text-xs sm:text-sm text-white placeholder:text-white/75 focus:outline-none focus:border-white/70 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-8 h-8 rounded-full text-white/80 hover:text-white hover:bg-white/20 flex items-center justify-center absolute top-1/2 left-2 -translate-y-1/2 cursor-pointer transition-colors"
              aria-label="مسح البحث"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {(query || sectionFilter !== 'all' || selectedGenre !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSectionFilter('all');
              setSelectedGenre('all');
            }}
            className="min-h-[44px] px-4 rounded-full bg-white/22 hover:bg-white/32 border border-white/35 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            إعادة ضبط
          </button>
        )}
      </div>

      {/* Section Filter Pills */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-bold text-white/90 flex items-center gap-1 shrink-0 whitespace-nowrap">
            <SlidersHorizontal className="w-3.5 h-3.5 text-white" />
            <span>القسم:</span>
          </span>
          {SECTION_LABELS.map((sec) => {
            const active = sectionFilter === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSectionFilter(sec.id)}
                className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all border ${
                  active
                    ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                    : 'bg-white/16 hover:bg-white/26 text-white border-white/28'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>

        {/* Genre Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-bold text-white/90 shrink-0 ml-1 whitespace-nowrap">
            التصنيفات:
          </span>
          <button
            type="button"
            onClick={() => setSelectedGenre('all')}
            className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all border ${
              selectedGenre === 'all'
                ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                : 'bg-white/14 hover:bg-white/24 text-white border-white/26'
            }`}
          >
            كل التصنيفات
          </button>
          {allGenres.map((genre) => {
            const active = selectedGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(active ? 'all' : genre)}
                className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all border ${
                  active
                    ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                    : 'bg-white/14 hover:bg-white/24 text-white border-white/26'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results List */}
      {showResults && (
        <div className="pt-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/90 border-b border-white/25 pb-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold tabular-nums whitespace-nowrap shrink-0">
                نتائج البحث الموحّد ({filteredItems.length})
              </span>
              {selectedGenre !== 'all' && (
                <span className="text-sky-100 whitespace-nowrap shrink-0">
                  · تصنيف: {selectedGenre}
                </span>
              )}
              {remoteSearching && (
                <span className="inline-flex items-center gap-1 text-[11px] text-sky-100 whitespace-nowrap shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>جاري البحث في TMDB...</span>
                </span>
              )}
            </div>

            {filteredItems.length === 0 && !remoteSearching && (sectionFilter === 'tv' || sectionFilter === 'animation_movies' || sectionFilter === 'movie') && (
              <button
                type="button"
                onClick={() => {
                  if (onCloseModal) onCloseModal();
                  onNavigateTab(sectionFilter === 'tv' ? 'tv' : 'movies');
                }}
                className="text-white underline font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                {sectionFilter === 'tv'
                  ? 'الانتقال إلى قسم المسلسلات التلفزيونية'
                  : 'الانتقال إلى قسم الأفلام وأفلام الأنميشن'}
              </button>
            )}
          </div>

          {filteredItems.length === 0 && !remoteSearching ? (
            <div className="p-6 rounded-2xl bg-white/14 border border-white/28 text-center text-xs text-white/90">
              لم يتم العثور على أعمال مطابقة لبحثك في الأعمال المحلية أو TMDB حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredItems.slice(0, 96).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="text-right p-2.5 rounded-2xl bg-white/16 hover:bg-white/28 border border-white/30 hover:border-white/65 flex items-center gap-3 transition-all cursor-pointer group backdrop-blur-md"
                >
                  {item.coverImage ? (
                    <img
                      src={item.coverImage}
                      alt={item.title}
                      className="w-13 h-[74px] object-cover rounded-xl shrink-0 bg-white/20 border border-white/35"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-13 h-[74px] rounded-xl shrink-0 bg-[#1a3e88]/45 border border-white/35 flex items-center justify-center">
                      {renderSectionIcon(item.section)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] text-white/90 mb-1">
                      {renderSectionIcon(item.section)}
                      <span className="font-bold whitespace-nowrap shrink-0">{item.sectionLabel}</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-white/18 border border-white/25 text-[9px] font-bold text-white whitespace-nowrap shrink-0">
                        {item.sourceBadge}
                      </span>
                      <span className="tabular-nums whitespace-nowrap shrink-0 truncate opacity-85">
                        {item.metaText}
                      </span>
                    </div>
                    <h4 className="text-xs sm:text-sm font-black text-white truncate">
                      {item.title}
                    </h4>
                    <p className="text-[11px] text-white/80 truncate mt-0.5">
                      {item.genres.slice(0, 3).join(' · ')}
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                    {item.kind === 'comic' ? (
                      <BookOpen className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-[#2e58b8] translate-x-[0.5px]" />
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMedia: (series: DubSeries) => void;
  onSelectComic: (comic: Comic) => void;
  onNavigateTab: (tab: NavTabType) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectMedia,
  onSelectComic,
  onNavigateTab,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#1e428c]/48 backdrop-blur-xl p-3 sm:p-6 overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl glass-modal-panel rounded-[28px] p-4 sm:p-6 my-4 sm:my-10 space-y-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/25 pb-3">
          <div className="flex items-center gap-2">
            <Search className="w-5 h-5 text-white" />
            <h2 className="text-base sm:text-lg font-black text-white">
              البحث الشامل والتصفية بالتصنيفات
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/20 hover:bg-white/32 border border-white/35 text-white flex items-center justify-center cursor-pointer transition-colors"
            aria-label="إغلاق البحث"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <GlobalSearchPanel
          isModal
          onSelectMedia={onSelectMedia}
          onSelectComic={onSelectComic}
          onNavigateTab={onNavigateTab}
          onCloseModal={onClose}
        />
      </div>
    </div>
  );
};
