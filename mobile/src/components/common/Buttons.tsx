import * as React from 'react';

interface ButtonProps {
  id?: string;
  icon?: string;
  iconColor?: string;
  label: string;
  type?: 'button' | 'submit' | 'reset';
  size?: 'md' | 'sm';
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
  trailingIcon?: boolean;
  iconSize?: string;
  disabled?: boolean;
}

const DEFAULT_BUTTON_SIZE_CLASS = {
  md: 'h-12 min-h-[48px] px-6 text-base font-medium rounded-full',
  sm: 'h-10 min-h-[40px] px-3 text-xs font-medium rounded-full',
} as const;

export function PrimaryButton({
  id,
  icon,
  iconColor,
  label,
  type = 'button',
  size = 'md',
  className,
  onClick,
  style,
  trailingIcon,
  iconSize = "20px",
  disabled
}: ButtonProps) {
  const sizeClass = className ?? DEFAULT_BUTTON_SIZE_CLASS[size];
  return (
    <md-filled-button
      id={id}
      type={type}
      role="button"
      className={`shrink-0 select-none ${sizeClass}`}
      onClick={onClick}
      disabled={disabled}
      trailing-icon={trailingIcon ? "" : undefined}
      style={{
        '--md-filled-button-container-elevation': '0',
        '--md-filled-button-hover-container-elevation': '0',
        '--md-filled-button-icon-size': iconSize,
        ...style
      } as React.CSSProperties}
    >
      {icon && <md-icon slot="icon" style={{ color: iconColor ?? 'inherit', '--md-icon-size': iconSize } as React.CSSProperties}>{icon}</md-icon>}
      {label}
    </md-filled-button>
  );
}

export function SecondaryButton({
  id,
  icon,
  iconColor,
  label,
  type = 'button',
  size = 'md',
  className,
  onClick,
  style,
  trailingIcon,
  iconSize = "20px",
  disabled
}: ButtonProps) {
  const sizeClass = className ?? DEFAULT_BUTTON_SIZE_CLASS[size];
  return (
    <md-filled-tonal-button
      id={id}
      type={type}
      role="button"
      className={`shrink-0 select-none ${sizeClass}`}
      onClick={onClick}
      disabled={disabled}
      trailing-icon={trailingIcon ? "" : undefined}
      style={{
        '--md-filled-tonal-button-icon-size': iconSize,
        ...style
      } as React.CSSProperties}
    >
      {icon && <md-icon slot="icon" style={{ color: iconColor ?? 'inherit', '--md-icon-size': iconSize } as React.CSSProperties}>{icon}</md-icon>}
      {label}
    </md-filled-tonal-button>
  );
}

export const FilledTonalButton = SecondaryButton;

export function OutlinedButton({
  id,
  icon,
  iconColor,
  label,
  type = 'button',
  size = 'md',
  className,
  onClick,
  style,
  trailingIcon,
  iconSize = "20px",
  disabled
}: ButtonProps) {
  const sizeClass = className ?? DEFAULT_BUTTON_SIZE_CLASS[size];
  return (
    <md-outlined-button
      id={id}
      type={type}
      role="button"
      className={`shrink-0 select-none ${sizeClass}`}
      onClick={onClick}
      disabled={disabled}
      trailing-icon={trailingIcon ? "" : undefined}
      style={{
        '--md-outlined-button-icon-size': iconSize,
        ...style
      } as React.CSSProperties}
    >
      {icon && <md-icon slot="icon" style={{ color: iconColor ?? 'inherit', '--md-icon-size': iconSize } as React.CSSProperties}>{icon}</md-icon>}
      {label}
    </md-outlined-button>
  );
}

export function TertiaryButton({
  id,
  icon,
  iconColor,
  label,
  type = 'button',
  className = "h-12 min-h-[48px] px-4 text-base font-medium",
  onClick,
  style,
  trailingIcon,
  iconSize = "20px",
  disabled
}: ButtonProps) {
  return (
    <md-text-button
      id={id}
      type={type}
      role="button"
      className={`shrink-0 select-none ${className}`}
      onClick={onClick}
      disabled={disabled}
      trailing-icon={trailingIcon ? "" : undefined}
      style={{
        '--md-text-button-icon-size': iconSize,
        ...style
      } as React.CSSProperties}
    >
      {icon && <md-icon slot="icon" style={{ color: iconColor ?? 'inherit', '--md-icon-size': iconSize } as React.CSSProperties}>{icon}</md-icon>}
      {label}
    </md-text-button>
  );
}

export const TextButton = TertiaryButton;

export interface SegmentedButtonItem {
  label: string;
  value: string;
}

export interface SegmentedButtonProps {
  items: SegmentedButtonItem[];
  selectedValue: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

export function SegmentedButton({
  items,
  selectedValue,
  onChange,
  disabled,
  className = '',
}: SegmentedButtonProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled || items.length === 0) return;
    let targetIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      targetIndex = (index + 1) % items.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      targetIndex = (index - 1 + items.length) % items.length;
    }
    if (targetIndex === null) return;
    e.preventDefault();
    const targetItem = items[targetIndex];
    onChange(targetItem.value);
    const group = e.currentTarget.closest('[role="radiogroup"]');
    const radios = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[targetIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      className={`inline-flex min-h-[44px] border border-[var(--md-sys-color-outline)] rounded-full overflow-hidden bg-transparent ${className}`}
    >
      {items.map((item, index) => {
        const isSelected = item.value === selectedValue;
        const isLast = index === items.length - 1;

        return (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`flex items-center justify-center px-4 sm:px-6 text-sm font-medium transition-all relative group select-none ${
              disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
            } ${
              isSelected
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                : 'text-[var(--md-sys-color-on-surface)]'
            } ${!isLast ? 'border-r border-[var(--md-sys-color-outline)]' : ''}`}
          >
            {/* MD3 State Layer */}
            <div className="absolute inset-0 bg-current opacity-0 group-hover:opacity-[0.08] active:opacity-[0.12] transition-opacity pointer-events-none" />

            <div className="relative flex items-center justify-center">
              {isSelected && (
                <span className="material-symbols-outlined text-[18px] mr-1.5 sm:mr-2">check</span>
              )}
              {item.label}
            </div>
          </button>
        );
      })}
    </div>
  );
}
