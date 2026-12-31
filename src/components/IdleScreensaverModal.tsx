import React, { useEffect, useRef } from 'react';

interface IdleScreensaverModalProps {
  works?: any;
  isActive: boolean;
  onDismiss: () => void;
}

export const IdleScreensaverModal: React.FC<IdleScreensaverModalProps> = ({
  isActive,
  onDismiss,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Keep video continuously pre-warmed & playing in the background from app mount
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const playVideo = () => {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          // Gracefully handle browser autoplay policies
        });
      }
    };

    playVideo();
    const handleVis = () => {
      if (!document.hidden) playVideo();
    };

    document.addEventListener('visibilitychange', handleVis);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, []);

  return (
    <div
      onClick={onDismiss}
      onKeyDown={onDismiss}
      tabIndex={0}
      role="button"
      aria-label="إلغاء شاشة الخمول"
      className={`fixed inset-0 z-[99999] bg-black flex items-center justify-center overflow-hidden select-none transition-none ${
        isActive
          ? 'visible opacity-100 pointer-events-auto cursor-pointer'
          : 'invisible opacity-0 pointer-events-none'
      }`}
      style={{ direction: 'rtl' }}
    >
      {/* High Quality Bokeh & Rays Video - constantly decoding in GPU memory, reveals instantly */}
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none contrast-[1.03] saturate-[1.04]"
        style={{
          transform: 'translateZ(0)',
          willChange: 'transform',
        }}
        src="/assets/aistudio/4k_Natural_Lighting_Bokeh_Overlay_light_leaks__Lamp_Rays_Video_Overlay_Effects_cf9677ec.mp4"
      >
        <source
          src="/assets/aistudio/4k_Natural_Lighting_Bokeh_Overlay_light_leaks__Lamp_Rays_Video_Overlay_Effects_cf9677ec.mp4"
          type="video/mp4"
        />
      </video>

      {/* 100% Transparent PNG Logo in the Center - instant appearance, zero box or borders */}
      <div className="relative z-10 flex flex-col items-center justify-center pointer-events-none select-none bg-transparent">
        <img
          src="/assets/aistudio/aniverse_plus_transparent.png"
          alt="AniVerse+"
          className="w-[280px] sm:w-[380px] md:w-[440px] max-w-[85vw] object-contain bg-transparent border-0 shadow-none pointer-events-none select-none"
        />
      </div>
    </div>
  );
};
