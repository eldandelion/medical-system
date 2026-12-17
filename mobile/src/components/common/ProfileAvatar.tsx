import React from 'react';

export function getProfileAvatarInitial(name?: string | null, fallback = '学'): string {
  const trimmed = name?.trim();
  if (!trimmed) return fallback;
  return Array.from(trimmed)[0] ?? fallback;
}

export interface ProfileAvatarProps {
  initial: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({ initial }) => (
  <div className="w-10 h-10 rounded-full bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] flex items-center justify-center font-bold text-base shrink-0 shadow-xs">
    {initial}
  </div>
);
