import React from 'react';

export function getProfileAvatarInitial(name?: string | null, fallback = '学'): string {
  const trimmed = name?.trim();
  if (!trimmed) return fallback;
  return Array.from(trimmed)[0] ?? fallback;
}

export type ProfileAvatarSize = 'xs' | 'sm' | 'md';
export type ProfileAvatarTone = 'primary' | 'tertiary';

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  xs: 'size-[18px] text-[10px] font-semibold',
  sm: 'w-8 h-8 text-xs font-medium',
  md: 'w-10 h-10 text-base font-bold shadow-xs',
};

const TONE_CLASSES: Record<ProfileAvatarTone, string> = {
  primary:
    'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]',
  tertiary:
    'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]',
};

export interface ProfileAvatarProps {
  initial: string;
  size?: ProfileAvatarSize;
  tone?: ProfileAvatarTone;
  as?: 'div' | 'span';
  ariaHidden?: boolean;
  className?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  initial,
  size = 'md',
  tone = 'tertiary',
  as: Tag = 'div',
  ariaHidden,
  className = '',
}) => (
  <Tag
    aria-hidden={ariaHidden}
    className={`${SIZE_CLASSES[size]} ${TONE_CLASSES[tone]} rounded-full flex items-center justify-center shrink-0 select-none ${className}`}
  >
    {initial}
  </Tag>
);
