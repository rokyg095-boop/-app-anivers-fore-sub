import React from 'react';

export const CAT_LOGO_SRC =
  '/assets/aistudio/IMAGE_2027-01-01_19_01_49_e038a6cf.jpg';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'w-7 h-7 rounded-lg p-[1px]'
      : size === 'sm'
      ? 'w-8 h-8 rounded-xl p-[1px]'
      : size === 'lg'
      ? 'w-24 h-16 sm:w-32 sm:h-20 rounded-2xl p-0'
      : 'w-10 h-9 rounded-xl p-[1px]';

  return (
    <span
      className={`inline-flex items-center justify-center bg-black overflow-hidden shadow-none ring-0 shrink-0 ${sizeClass} ${className}`}
    >
      <img
        src={CAT_LOGO_SRC}
        alt="AniVerse"
        style={{ mixBlendMode: 'screen' }}
        className="w-full h-full object-contain scale-125 select-none"
        draggable={false}
      />
    </span>
  );
};
