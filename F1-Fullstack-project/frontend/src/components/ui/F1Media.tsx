import { useEffect, useState } from 'react';
import {
  DriverPortraitPose,
  getDriverPortraitUrl,
  getTeamCarUrl,
  getTeamLogo,
  getTeamLogoToneClass,
} from '../../data/teamData';

interface DriverPortraitProps {
  codeOrName?: string | null;
  name?: string | null;
  teamColor?: string;
  variant?: 'cutout' | 'avatar';
  pose?: DriverPortraitPose;
  decorative?: boolean;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}

function getInitials(name?: string | null, fallbackCode?: string | null): string {
  const cleaned = String(name ?? '').trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
    }
    return cleaned.slice(0, 3).toUpperCase();
  }
  return String(fallbackCode ?? 'F1').trim().slice(0, 3).toUpperCase() || 'F1';
}

/**
 * Renders an official F1 driver cutout (`right` / `front` / `left`) or close-up
 * face-cropped `headshot` avatar, falling back cleanly to `'right'` then a Pit Wall monogram.
 */
export function DriverPortrait({
  codeOrName,
  name,
  teamColor = '#e10600',
  variant = 'cutout',
  pose,
  decorative = false,
  priority = false,
  className = '',
  imgClassName = '',
}: DriverPortraitProps) {
  const effectivePose: DriverPortraitPose = pose ?? (variant === 'avatar' ? 'headshot' : 'right');
  const primarySrc =
    getDriverPortraitUrl(codeOrName, effectivePose) ??
    getDriverPortraitUrl(name, effectivePose);
  const fallbackSrc =
    effectivePose !== 'right'
      ? (getDriverPortraitUrl(codeOrName, 'right') ?? getDriverPortraitUrl(name, 'right'))
      : null;

  const [srcStage, setSrcStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setSrcStage(0);
  }, [primarySrc]);

  const activeSrc = srcStage === 0 ? primarySrc : srcStage === 1 ? fallbackSrc : null;
  const isFailed = !activeSrc || srcStage >= 2;
  const altText = decorative ? '' : name ? `${name} portrait` : '';

  if (isFailed) {
    const initials = getInitials(name, codeOrName);
    if (variant === 'avatar') {
      return (
        <div
          aria-hidden="true"
          className={`flex items-center justify-center rounded-full border font-mono font-black tracking-tighter text-chalk select-none ${className}`}
          style={{
            borderColor: `${teamColor}66`,
            backgroundColor: `${teamColor}22`,
          }}
        >
          {initials}
        </div>
      );
    }

    return (
      <div
        aria-hidden="true"
        className={`flex flex-col items-center justify-center rounded-xs border border-white/10 bg-[#08090b] select-none ${className}`}
      >
        <span
          className="text-3xl sm:text-4xl font-black italic tracking-tighter"
          style={{ color: teamColor }}
        >
          {initials}
        </span>
      </div>
    );
  }

  const avatarCropClass = effectivePose === 'headshot' && srcStage === 0 ? 'object-center' : 'object-top';

  return (
    <img
      src={activeSrc}
      alt={altText}
      aria-hidden={decorative ? true : undefined}
      width={variant === 'avatar' ? 96 : 320}
      height={variant === 'avatar' ? 96 : 320}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onError={() => {
        if (srcStage === 0 && fallbackSrc && fallbackSrc !== primarySrc) {
          setSrcStage(1);
        } else {
          setSrcStage(2);
        }
      }}
      className={
        variant === 'avatar'
          ? `rounded-full object-cover ${avatarCropClass} bg-[#0b0d10] ${imgClassName} ${className}`
          : `object-contain object-bottom ${imgClassName} ${className}`
      }
    />
  );
}

interface TeamCarImageProps {
  teamName?: string | null;
  className?: string;
  imgClassName?: string;
}

/**
 * Renders the F1 side-profile constructor car WebP constrained inside a
 * dedicated flex wrapper so container sizing classes never clash with `w-full h-auto`.
 */
export function TeamCarImage({
  teamName,
  className = '',
  imgClassName = '',
}: TeamCarImageProps) {
  const carSrc = getTeamCarUrl(teamName);
  const logoSrc = getTeamLogo(teamName);
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);

  useEffect(() => {
    setErroredSrc(null);
  }, [carSrc]);

  if (!carSrc || erroredSrc === carSrc) {
    if (!logoSrc) return null;
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <img
          src={logoSrc}
          alt={teamName ? `${teamName} logo` : ''}
          width={96}
          height={48}
          loading="lazy"
          decoding="async"
          className={`h-12 w-auto object-contain opacity-85 ${getTeamLogoToneClass(teamName)} ${imgClassName}`}
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center ${className}`}>
      <img
        src={carSrc}
        alt={teamName ? `${teamName} F1 car` : 'F1 car'}
        width={640}
        height={200}
        loading="lazy"
        decoding="async"
        onError={() => setErroredSrc(carSrc)}
        className={`w-full h-auto aspect-[16/5] object-contain ${imgClassName}`}
      />
    </div>
  );
}
