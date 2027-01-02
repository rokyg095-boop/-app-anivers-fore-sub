import React, { useState, useRef, useEffect } from 'react';
import {
  BookOpen,
  Film,
  Sparkles,
  Tv,
  Clapperboard,
  MonitorPlay,
  Search,
  X,
  Home,
  ChevronLeft,
  ChevronDown,
  Palette,
  Users,
  LayoutGrid,
  Bookmark,
  Settings,
  Bell,
  Download,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { useSiteStyle } from '../utils/siteStyle.ts';

export type NavTabType = 'home' | 'anime' | 'movies' | 'tv' | 'dubbed' | 'comics';

export type HomeFilterId =
  | 'all'
  | 'tv'
  | 'movies'
  | 'anime'
  | 'dubbed'
  | 'duels'
  | 'scifi';

export const HOME_FILTERS: { id: HomeFilterId; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'anime', label: 'الأنمي' },
  { id: 'movies', label: 'الأفلام' },
  { id: 'tv', label: 'المسلسلات' },
  { id: 'dubbed', label: 'الكرتون' },
  { id: 'duels', label: 'مبارزات' },
  { id: 'scifi', label: 'خيال علمي' },
];

export interface CurrentUserBadge {
  name: string;
  email?: string;
  photoURL?: string;
}

interface NavbarProps {
  currentTab: NavTabType;
  activeHomeFilter?: HomeFilterId;
  onSelectHomeFilter?: (filter: HomeFilterId) => void;
  onSelectTab: (tab: NavTabType) => void;
  onOpenFeaturedReader: () => void;
  onOpenSearch: () => void;
  onOpenStyles: () => void;
  onOpenFavorites?: () => void;
  onOpenImport?: () => void;
  totalWorksCount?: number;
  favoritesCount?: number;
  currentStyleName?: string;
  isLightMode?: boolean;
  onOpenWatchPartyJoin?: () => void;
  activeWatchPartyCode?: string | null;
  currentUser?: CurrentUserBadge | null;
  isOwnerAdmin?: boolean;
  onSignOut?: () => void;
}

const NAV_ITEMS: {
  id: NavTabType;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'home',
    label: 'الرئيسية',
    shortLabel: 'الرئيسية',
    description: 'البانر الرئيسي وأحدث الأعمال',
    icon: <Home className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
  {
    id: 'anime',
    label: 'الأنمي',
    shortLabel: 'الأنمي',
    description: 'مسلسلات الأنمي المترجمة والمدبلجة',
    icon: <Tv className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
  {
    id: 'movies',
    label: 'الأفلام',
    shortLabel: 'الأفلام',
    description: 'صالة الأفلام السينمائية',
    icon: <Clapperboard className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
  {
    id: 'tv',
    label: 'المسلسلات التلفزيونية',
    shortLabel: 'المسلسلات',
    description: 'المسلسلات العالمية والمواسم الكاملة',
    icon: <MonitorPlay className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
  {
    id: 'dubbed',
    label: 'الأنميشن والكرتون',
    shortLabel: 'الكرتون',
    description: 'أعمال الأنيميشن والكرتون المدبلجة',
    icon: <Film className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
  {
    id: 'comics',
    label: 'الكوميكس',
    shortLabel: 'الكوميكس',
    description: 'قراءة الكوميكس والمانجا المترجمة',
    icon: <BookOpen className="w-[18px] h-[18px]" strokeWidth={2} />,
  },
];

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  activeHomeFilter = 'all',
  onSelectHomeFilter,
  onSelectTab,
  onOpenFeaturedReader,
  onOpenSearch,
  onOpenStyles,
  onOpenFavorites,
  onOpenImport,
  totalWorksCount = 0,
  favoritesCount = 0,
  currentStyleName,
  onOpenWatchPartyJoin,
  activeWatchPartyCode,
  currentUser,
  isOwnerAdmin = false,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [notifOpen, setNotifOpen] = useState<boolean>(false);
  const [sectionsPopoverOpen, setSectionsPopoverOpen] = useState<boolean>(false);
  const [siteStyleId] = useSiteStyle();
  const isAppleTvMode = siteStyleId === 'apple-tv-glass';
  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const sectionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (sectionsRef.current && !sectionsRef.current.contains(e.target as Node)) {
        setSectionsPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleChooseTab = (tab: NavTabType) => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    setSectionsPopoverOpen(false);
    onSelectTab(tab);
  };

  const handleChooseFilter = (filterId: HomeFilterId) => {
    setMobileMenuOpen(false);
    if (currentTab !== 'home') {
      onSelectTab('home');
    }
    onSelectHomeFilter?.(filterId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {/* Floating Frosted Glass Top Bar (Unified Compact Safe-Area Bar on Mobile, Pill Row on Desktop) */}
      <header className="fixed top-0 inset-x-0 z-40 w-full pointer-events-none lg:pt-3.5 overflow-x-clip">
        <div className="max-w-[1380px] mx-auto px-0 lg:pr-20 lg:pl-8 pointer-events-auto">
          <div
            className={`flex items-center justify-between gap-2 lg:gap-3 px-3 sm:px-4 pt-[env(safe-area-inset-top)] lg:pt-0 h-[calc(3rem+env(safe-area-inset-top))] lg:h-[58px] min-w-0 border-b lg:border lg:rounded-full backdrop-blur-2xl ${
              isAppleTvMode
                ? 'bg-[#0a0a0e]/82 lg:bg-white/5 border-white/12 lg:border-white/15 shadow-[0_10px_32px_rgba(0,0,0,0.35)] adaptive-edge-rim'
                : 'bg-[#569de8]/72 lg:bg-[#64a8f2]/44 border-white/35 lg:border-white/45 shadow-[0_10px_32px_rgba(18,52,128,0.22)]'
            }`}
          >
            {/* START (Right in RTL): Mobile Brand | Desktop Periwinkle Search Pill */}
            <div className="flex items-center gap-1.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => {
                  handleChooseTab('home');
                  onSelectHomeFilter?.('all');
                }}
                className="flex lg:hidden items-center gap-1.5 text-right cursor-pointer whitespace-nowrap shrink-0"
              >
                <BrandLogo size="sm" />
                <span className="text-[15px] sm:text-lg font-black tracking-tight text-white drop-shadow-sm whitespace-nowrap shrink-0">
                  AniVerse
                </span>
              </button>

              {/* Desktop Search Pill (Exact Deep Periwinkle Reference Pill) */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenSearch();
                }}
                className="hidden lg:flex items-center gap-2.5 h-10 w-[210px] xl:w-[250px] px-4 rounded-full glass-pill glass-pill-hover text-xs font-medium text-white/95 cursor-pointer transition-all whitespace-nowrap shrink-0"
                aria-label="ابحث عن أنمي"
                title="بحث عن أنمي أو مسلسل أو فيلم"
              >
                <Search className="w-4 h-4 shrink-0 text-white" strokeWidth={2.3} />
                <span>ابحث عن أنمي أو عمل...</span>
              </button>
            </div>

            {/* CENTER (Desktop): Clean Tabs with Active Deep Periwinkle Pill */}
            <nav
              aria-label="تصفية الأقسام"
              className="hidden lg:flex items-center gap-1 xl:gap-2 min-w-0 overflow-x-auto no-scrollbar"
            >
              {HOME_FILTERS.map((filter) => {
                const active = currentTab === 'home' && activeHomeFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => handleChooseFilter(filter.id)}
                    className={`px-4 py-1.5 rounded-full text-xs xl:text-[13.5px] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer border ${
                      active
                        ? 'glass-pill border-white/35 text-white font-extrabold'
                        : 'text-white/95 hover:text-white hover:bg-white/18 border-transparent font-semibold'
                    }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </nav>

            {/* END (Left in RTL): Desktop Bell + Royal-Blue User Pill | Mobile Search + Sections */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Desktop Notifications Bell */}
              <div ref={notifRef} className="hidden lg:block relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setNotifOpen((prev) => !prev);
                  }}
                  className="relative w-10 h-10 rounded-full glass-pill glass-pill-hover flex items-center justify-center text-white cursor-pointer transition-all shrink-0"
                  aria-label="الإشعارات"
                  title="الإشعارات والتحديثات"
                >
                  <Bell className="w-[17px] h-[17px]" strokeWidth={2.1} />
                  {(activeWatchPartyCode || favoritesCount > 0) && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-white shadow-sm" />
                  )}
                </button>

                {notifOpen && (
                  <div
                    dir="rtl"
                    className="absolute left-0 mt-2.5 w-72 rounded-2xl glass-modal-panel p-3 space-y-2.5 z-50 text-white"
                  >
                    <div className="flex items-center justify-between border-b border-white/20 pb-2 px-1">
                      <span className="text-xs font-black">التحديثات</span>
                      <span className="text-[11px] text-white/85 tabular-nums whitespace-nowrap shrink-0">
                        {totalWorksCount} عمل
                      </span>
                    </div>

                    {activeWatchPartyCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onOpenWatchPartyJoin?.();
                        }}
                        className="w-full p-2.5 rounded-xl bg-white/18 hover:bg-white/28 border border-white/30 text-right cursor-pointer transition-colors"
                      >
                        <div className="text-xs font-bold text-white">غرفة Watch Party نشطة</div>
                        <div className="text-[11px] text-white/90 font-mono mt-0.5">
                          الكود: {activeWatchPartyCode}
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onOpenWatchPartyJoin?.();
                        }}
                        className="w-full p-2.5 rounded-xl bg-white/14 hover:bg-white/24 border border-white/25 text-right cursor-pointer transition-colors"
                      >
                        <div className="text-xs font-bold">شاهد مع أصدقائك</div>
                        <div className="text-[11px] text-white/85 mt-0.5">
                          أنشئ غرفة Watch Party أو انضم بكود من 6 أحرف.
                        </div>
                      </button>
                    )}

                    {onOpenFavorites && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onOpenFavorites();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-white/18 text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <Bookmark className="w-3.5 h-3.5" />
                          <span>قائمة المفضلة</span>
                        </span>
                        <span className="text-[11px] text-white/85 tabular-nums whitespace-nowrap shrink-0">
                          {favoritesCount}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Desktop Profile Pill (Matches Reference Dark-Royal-Blue Avatar Pill) */}
              <div ref={profileRef} className="hidden lg:block relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    setProfileMenuOpen((prev) => !prev);
                  }}
                  className="h-10 pl-3 pr-1.5 rounded-full glass-pill glass-pill-hover flex items-center gap-2 text-white cursor-pointer transition-all whitespace-nowrap shrink-0"
                  aria-expanded={profileMenuOpen}
                  aria-label="حساب AniVerse"
                >
                  <div className="w-7 h-7 rounded-full overflow-hidden bg-white/25 border border-white/50 flex items-center justify-center shrink-0">
                    {currentUser?.photoURL ? (
                      <img
                        src={currentUser.photoURL}
                        alt={currentUser.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <BrandLogo size="xs" />
                    )}
                  </div>
                  <div className="text-right leading-tight hidden xl:block max-w-[115px]">
                    <div className="text-[11px] font-extrabold truncate">
                      {currentUser?.name || 'AniVerse'}
                    </div>
                    <div className="text-[10px] text-white/80 truncate">
                      {currentUser?.email ? (isOwnerAdmin ? 'مشرف' : 'عضو') : currentStyleName || 'الأنماط'}
                    </div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-white/90 shrink-0" />
                </button>

                {profileMenuOpen && (
                  <div
                    className="absolute left-0 mt-2.5 w-56 rounded-2xl glass-modal-panel p-2 space-y-1 z-50 text-white"
                    dir="rtl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenStyles();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/18 text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors text-right"
                    >
                      <Palette className="w-4 h-4 shrink-0" />
                      <span>الأنماط والإعدادات</span>
                    </button>

                    {onOpenFavorites && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenFavorites();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-white/18 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors text-right"
                      >
                        <span className="flex items-center gap-2.5">
                          <Bookmark className="w-4 h-4 shrink-0" />
                          <span>المفضلة</span>
                        </span>
                        {favoritesCount > 0 && (
                          <span className="text-[11px] tabular-nums opacity-90 whitespace-nowrap shrink-0">
                            {favoritesCount}
                          </span>
                        )}
                      </button>
                    )}

                    {isOwnerAdmin && onOpenImport && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenImport();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-white/18 text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors text-right"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>الاستيراد ولوحة المشرف</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenFeaturedReader();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/18 text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors text-right"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>الفصل الحصري</span>
                    </button>

                    <div className="pt-1 border-t border-white/20 space-y-1">
                      <PWAInstallButton
                        variant="drawer"
                        onAfterTrigger={() => setProfileMenuOpen(false)}
                      />

                      {currentUser && onSignOut && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            onSignOut();
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/25 text-xs font-bold text-rose-100 flex items-center gap-2.5 cursor-pointer transition-colors text-right"
                        >
                          <LogOut className="w-4 h-4 shrink-0" />
                          <span>تسجيل الخروج</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Compact Utilities (No duplicate Search/Sections — those live exclusively in bottom bar) */}
              <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenStyles();
                  }}
                  className="w-8 h-8 rounded-full glass-pill glass-pill-hover flex items-center justify-center text-white cursor-pointer transition-all shrink-0"
                  aria-label="الأنماط والإعدادات"
                  title="الأنماط والإعدادات"
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" />
                </button>

                {currentUser && (
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen((prev) => !prev)}
                    className="w-8 h-8 rounded-full overflow-hidden glass-pill border border-white/25 flex items-center justify-center text-white cursor-pointer shrink-0"
                    aria-label={currentUser.name}
                    title={currentUser.name}
                  >
                    {currentUser.photoURL ? (
                      <img
                        src={currentUser.photoURL}
                        alt={currentUser.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="text-[11px] font-black">
                        {(currentUser.name || 'A').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Desktop Floating Azure Glass Vertical Icon Rail (Exact Reference Left Pill Capsule!) */}
      <aside
        ref={sectionsRef}
        aria-label="الشريط الجانبي"
        className="hidden lg:flex fixed right-3 xl:right-5 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-2.5 p-2 rounded-full glass-rail"
      >
        {/* 1. الرئيسية — Signature Crisp White Circle when Active */}
        <button
          type="button"
          onClick={() => {
            handleChooseTab('home');
            onSelectHomeFilter?.('all');
          }}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
            currentTab === 'home' && !sectionsPopoverOpen
              ? 'bg-white text-[#2e58b8] shadow-md'
              : 'text-white hover:bg-white/22'
          }`}
          title="الرئيسية"
          aria-label="الرئيسية"
        >
          <Home className="w-[19px] h-[19px]" strokeWidth={2.2} />
        </button>

        {/* 2. الأقسام */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setSectionsPopoverOpen((prev) => !prev)}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              sectionsPopoverOpen || currentTab !== 'home'
                ? 'bg-white text-[#2e58b8] shadow-md'
                : 'text-white hover:bg-white/22'
            }`}
            title="الأقسام"
            aria-label="الأقسام"
          >
            <LayoutGrid className="w-[19px] h-[19px]" strokeWidth={2} />
          </button>

          {sectionsPopoverOpen && (
            <div
              dir="rtl"
              className="absolute right-14 top-1/2 -translate-y-1/2 w-52 rounded-2xl glass-modal-panel p-2 space-y-1 z-50 text-white"
            >
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChooseTab(item.id)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors text-right ${
                    currentTab === item.id
                      ? 'bg-white text-[#2e58b8] font-bold shadow-sm'
                      : 'hover:bg-white/18 text-white'
                  }`}
                >
                  {item.icon}
                  <span className="whitespace-nowrap">{item.shortLabel}</span>
                </button>
              ))}
              {onOpenFavorites && (
                <button
                  type="button"
                  onClick={() => {
                    setSectionsPopoverOpen(false);
                    onOpenFavorites();
                  }}
                  className="w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors text-right hover:bg-white/18 text-white border-t border-white/20 mt-1 pt-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Bookmark className="w-[18px] h-[18px]" strokeWidth={2} />
                    <span>المفضلة</span>
                  </span>
                  <span className="text-[11px] tabular-nums opacity-90 whitespace-nowrap shrink-0">
                    {favoritesCount}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3. الاستيراد (للمشرف فقط) */}
        {isOwnerAdmin && onOpenImport ? (
          <button
            type="button"
            onClick={() => {
              setSectionsPopoverOpen(false);
              onOpenImport();
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/22 transition-all cursor-pointer shrink-0"
            title="الاستيراد ولوحة المشرف"
            aria-label="الاستيراد"
          >
            <Download className="w-[19px] h-[19px]" strokeWidth={2} />
          </button>
        ) : (
          <PWAInstallButton variant="rail" />
        )}

        {/* 4. Watch Party */}
        {onOpenWatchPartyJoin && (
          <button
            type="button"
            onClick={() => {
              setSectionsPopoverOpen(false);
              onOpenWatchPartyJoin();
            }}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              activeWatchPartyCode
                ? 'bg-white text-[#2e58b8] shadow-md'
                : 'text-white hover:bg-white/22'
            }`}
            title="Watch Party"
            aria-label="Watch Party"
          >
            <Users className="w-[19px] h-[19px]" strokeWidth={2} />
            {activeWatchPartyCode && (
              <span className="absolute top-2 left-2 w-2 h-2 rounded-full bg-[#2e58b8]" />
            )}
          </button>
        )}

        {/* 5. الإعدادات */}
        <button
          type="button"
          onClick={() => {
            setSectionsPopoverOpen(false);
            onOpenStyles();
          }}
          className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/22 transition-all cursor-pointer shrink-0"
          title="الإعدادات والأنماط"
          aria-label="الإعدادات"
        >
          <Settings className="w-[19px] h-[19px]" strokeWidth={2} />
        </button>
      </aside>

      {/* Mobile Floating Frosted Glass Bottom Navigation Pill (Single Primary Tab Bar on Mobile) */}
      <nav
        aria-label="التنقل السفلي"
        dir="rtl"
        className={`fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-40 lg:hidden rounded-full overflow-x-clip ${
          isAppleTvMode
            ? 'bg-[#0c0c10]/78 backdrop-blur-2xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.52)] adaptive-edge-rim'
            : 'glass-rail'
        }`}
      >
        <div className="grid grid-cols-4 items-center h-[58px] px-1.5 gap-1 min-w-0">
          <button
            type="button"
            onClick={() => {
              handleChooseTab('home');
              onSelectHomeFilter?.('all');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-all cursor-pointer ${
              currentTab === 'home' && !mobileMenuOpen
                ? isAppleTvMode
                  ? 'bg-white/90 text-neutral-950 font-black shadow-sm'
                  : 'bg-white text-[#2e58b8] font-black shadow-sm'
                : 'text-white/95 hover:bg-white/18'
            }`}
          >
            <Home className="w-[18px] h-[18px]" strokeWidth={2.2} />
            <span className="text-[10px] leading-none whitespace-nowrap shrink-0">الرئيسية</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenSearch();
            }}
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full text-white/95 hover:bg-white/18 transition-all cursor-pointer"
          >
            <Search className="w-[18px] h-[18px]" strokeWidth={2} />
            <span className="text-[10px] leading-none whitespace-nowrap shrink-0">البحث</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-all cursor-pointer ${
              mobileMenuOpen || currentTab !== 'home'
                ? isAppleTvMode
                  ? 'bg-white/90 text-neutral-950 font-black shadow-sm'
                  : 'bg-white text-[#2e58b8] font-black shadow-sm'
                : 'text-white/95 hover:bg-white/18'
            }`}
          >
            <LayoutGrid className="w-[18px] h-[18px]" strokeWidth={2.1} />
            <span className="text-[10px] leading-none whitespace-nowrap shrink-0">الأقسام</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenWatchPartyJoin?.();
            }}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-all cursor-pointer ${
              activeWatchPartyCode
                ? isAppleTvMode
                  ? 'bg-white/90 text-neutral-950 font-black shadow-sm'
                  : 'bg-white text-[#2e58b8] font-black shadow-sm'
                : 'text-white/95 hover:bg-white/18'
            }`}
          >
            <Users className="w-[18px] h-[18px]" strokeWidth={2} />
            <span className="text-[10px] leading-none whitespace-nowrap shrink-0">
              {activeWatchPartyCode ? activeWatchPartyCode : 'Watch Party'}
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile Sections Drawer Sheet (Adaptive Apple TV Glass on Mobile) */}
      {mobileMenuOpen && (
        <div
          className={`fixed inset-x-0 bottom-0 top-[calc(3rem+env(safe-area-inset-top))] z-50 lg:hidden backdrop-blur-xl overflow-y-auto overflow-x-clip pb-[calc(6.5rem+env(safe-area-inset-bottom))] ${
            isAppleTvMode ? 'bg-black/62' : 'bg-[#1e428c]/45'
          }`}
          dir="rtl"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="border-b border-white/20 rounded-b-3xl p-4 space-y-4 glass-modal-panel text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b border-white/15">
              <span className="text-sm font-black text-white">الأقسام والإعدادات</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-white cursor-pointer"
                aria-label="إغلاق القائمة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const active = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleChooseTab(item.id)}
                    className={`min-h-[60px] w-full px-3 py-2.5 rounded-2xl border flex items-center gap-2.5 text-right cursor-pointer transition-colors ${
                      active
                        ? isAppleTvMode
                          ? 'bg-white text-neutral-950 border-white shadow-sm'
                          : 'bg-white text-[#2e58b8] border-white shadow-sm'
                        : 'bg-white/10 hover:bg-white/18 border-white/20 text-white'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? isAppleTvMode
                            ? 'bg-neutral-900/10 text-neutral-950'
                            : 'bg-[#e6effc] text-[#2e58b8]'
                          : 'bg-white/15 text-white'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold truncate">{item.shortLabel}</div>
                      <div
                        className={`text-[10px] truncate ${
                          active
                            ? isAppleTvMode
                              ? 'text-neutral-700'
                              : 'text-[#3563c2]/85'
                            : 'text-white/75'
                        }`}
                      >
                        {item.id === 'tv'
                          ? 'مسلسلات عالمية'
                          : item.id === 'dubbed'
                          ? 'مدبلج وكرتون'
                          : item.description.split(' ').slice(0, 2).join(' ')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 space-y-2 border-t border-white/20">
              {onOpenFavorites && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenFavorites();
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-2xl bg-white/16 hover:bg-white/26 border border-white/30 text-white font-bold text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 shrink-0" />
                    <span>المفضلة</span>
                  </span>
                  <span className="text-[11px] tabular-nums opacity-90 whitespace-nowrap shrink-0">
                    {favoritesCount}
                  </span>
                </button>
              )}

              {isOwnerAdmin && onOpenImport && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenImport();
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-2xl bg-white/16 hover:bg-white/26 border border-white/30 text-white font-bold text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4 shrink-0" />
                    <span>الاستيراد ولوحة المشرف</span>
                  </span>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                </button>
              )}

              {onOpenWatchPartyJoin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenWatchPartyJoin();
                  }}
                  className="min-h-[46px] w-full px-4 py-2.5 rounded-2xl bg-white/16 hover:bg-white/26 border border-white/30 text-white font-bold text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4 shrink-0" />
                    <span>
                      {activeWatchPartyCode
                        ? `غرفة Watch Party النشطة (${activeWatchPartyCode})`
                        : 'إنشاء غرفة Watch Party أو الانضمام بكود'}
                    </span>
                  </span>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenStyles();
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-2xl border border-white/30 bg-white/16 hover:bg-white/26 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Palette className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap shrink-0">الإعدادات</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenFeaturedReader();
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-2xl bg-white hover:bg-white/90 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-sm ${
                    isAppleTvMode ? 'text-neutral-950' : 'text-[#2e58b8]'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap shrink-0">الفصل الحصري</span>
                </button>
              </div>

              {currentUser && onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-2xl bg-rose-500/18 hover:bg-rose-500/28 border border-rose-300/30 text-rose-100 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>تسجيل الخروج</span>
                </button>
              )}

              <PWAInstallButton
                variant="drawer"
                onAfterTrigger={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
