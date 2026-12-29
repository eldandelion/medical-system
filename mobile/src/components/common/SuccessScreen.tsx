import React from 'react';
import { motion } from 'motion/react';
import { PrimaryButton } from './Buttons';

const HERO_ICON_STYLE: React.CSSProperties = {
  '--md-icon-size': '48px',
  fontSize: '48px',
  width: '48px',
  height: '48px',
  overflow: 'visible',
} as React.CSSProperties;

const SCREEN_ENTER_MOTION = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
  transition: { duration: 0.2 },
};

export interface SuccessScreenProps {
  title: string;
  subtitle?: string;
  description?: string;
  attemptNumber?: number;
  continueLabel?: string;
  continueIcon?: string;
  trailingIcon?: boolean;
  onContinue: () => void;
  children?: React.ReactNode;
  className?: string;
}

/**
 * Centered completion screen with `task_alt` hero icon, optional summary children,
 * and pinned bottom primary CTA.
 */
export const SuccessScreen: React.FC<SuccessScreenProps> = ({
  title,
  subtitle,
  description,
  continueLabel = '继续',
  continueIcon = 'arrow_forward',
  trailingIcon = true,
  onContinue,
  children,
  className = 'flex-1 min-h-0 flex flex-col w-full',
}) => (
  <motion.div {...SCREEN_ENTER_MOTION} className={className}>
    <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 flex flex-col items-center">
      <div className="w-full flex flex-col items-center my-auto">
        <div className="w-20 h-20 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center mb-6 shadow-md shrink-0">
          <md-icon style={HERO_ICON_STYLE}>task_alt</md-icon>
        </div>
        <h2 className="text-2xl font-bold text-[var(--md-sys-color-on-surface)] text-center">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm font-medium text-[var(--md-sys-color-primary)] mt-1 text-center">
            {subtitle}
          </p>
        )}
        {description && (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)] mt-3 leading-relaxed max-w-xs text-center">
            {description}
          </p>
        )}
        {children && <div className="w-full mt-6">{children}</div>}
      </div>
    </div>

    <div className="shrink-0 px-5 pb-6 pt-3">
      <PrimaryButton
        label={continueLabel}
        icon={continueIcon}
        trailingIcon={trailingIcon}
        className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
        onClick={onContinue}
      />
    </div>
  </motion.div>
);
