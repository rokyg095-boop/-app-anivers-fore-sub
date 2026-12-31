import React, { useState, useEffect } from 'react';
import { Play, Mic, Clock, Lock, ChevronLeft } from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData.ts';
import { SOURCES_UPDATED_EVENT } from '../utils/videoSource';
import {
  hasSavedEpisodeDriveOrVideo,
  isEpisodeAvailableForWatch,
  isEpisodePlayableViaNexstream,
} from '../config/nexstream';

interface DubCardProps {
  episode: DubEpisode;
  series: DubSeries;
  onPlay: (episode: DubEpisode, series: DubSeries) => void;
  onSelectSeries?: (series: DubSeries) => void;
}

export const DubCard: React.FC<DubCardProps> = ({ episode, series, onPlay, onSelectSeries }) => {
  const [, setVersionTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(SOURCES_UPDATED_EVENT, onUpdate);
  }, []);

  const hasSavedDriveLink = hasSavedEpisodeDriveOrVideo(episode);
  const seasonNum =
    series.seasons?.find((s) => (s.episodes || []).some((e) => e.id === episode.id))
      ?.seasonNumber || 1;
  const playableViaNexstream = isEpisodePlayableViaNexstream(
    episode,
    series,
    series.tmdbId,
    seasonNum
  );
  const isComingSoon = !isEpisodeAvailableForWatch(
    episode,
    series,
    series.tmdbId,
    seasonNum
  );

  const handleClick = () => {
    if (isComingSoon) {
      if (onSelectSeries) {
        onSelectSeries(series);
      }
      return;
    }
    onPlay(episode, series);
  };

  return (
    <div
      onClick={handleClick}
      className={`group relative rounded-[20px] overflow-hidden transition-all duration-200 flex flex-col cursor-pointer backdrop-blur-xl border ${
        isComingSoon
          ? 'bg-white/15 border-white/25 hover:border-white/50 opacity-85 hover:opacity-100'
          : 'glass-azure-panel hover:border-white hover:-translate-y-0.5'
      }`}
    >
      {/* Video Thumbnail Area */}
      <div className="relative aspect-video w-full overflow-hidden bg-[#3c73c4]/40">
        <img
          src={episode.thumbnail}
          alt={episode.title}
          className={`w-full h-full object-cover transition-transform duration-500 ${
            isComingSoon ? 'opacity-60' : 'group-hover:scale-105'
          }`}
          loading="lazy"
          referrerPolicy="no-referrer"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/80 via-[#162b63]/15 to-transparent" />

        {/* Duration Tag */}
        <div className="absolute bottom-2 left-2 glass-pill text-white font-mono text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
          {episode.duration}
        </div>

        {/* Episode Number & Status Badge */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          <div className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white text-[#2e58b8] shadow-sm whitespace-nowrap shrink-0 tabular-nums">
            الحلقة {episode.episodeNumber}
          </div>
          {isComingSoon && (
            <div className="glass-pill text-white text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              قريباً
            </div>
          )}
        </div>

        {/* Center Play / Lock Circle */}
        <div className="absolute inset-0 flex items-center justify-center">
          {isComingSoon ? (
            <div className="w-10 h-10 rounded-full glass-pill text-white flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
          ) : (
            <div className="w-11 h-11 rounded-full bg-white/95 text-[#2e58b8] flex items-center justify-center shadow-md group-hover:scale-110 transition-transform duration-200">
              <Play className="w-5 h-5 fill-[#2e58b8] translate-x-0.5" />
            </div>
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="p-3.5 flex-1 flex flex-col justify-between text-right">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] text-white/90 font-bold mb-1">
            <Mic className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{episode.dubStudio}</span>
          </div>

          <h3 className="text-sm font-black text-white line-clamp-1 mb-1 drop-shadow-sm">
            {episode.title}
          </h3>

          <p className="text-xs text-white/85 line-clamp-2 leading-relaxed mb-3">
            {episode.description}
          </p>
        </div>

        <div className="pt-2.5 border-t border-white/25 flex items-center justify-between gap-2 text-xs text-white/90">
          <span className="text-[11px] truncate max-w-[140px]">
            {episode.voiceActors[0]}
          </span>
          {isComingSoon ? (
            <span className="text-white/90 font-bold flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0">
              <span>قريباً</span>
              <Clock className="w-3 h-3" />
            </span>
          ) : (
            <span className="text-white font-extrabold flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0">
              <span>{!hasSavedDriveLink && playableViaNexstream ? 'مشاهدة (NexStream)' : 'مشاهدة'}</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
