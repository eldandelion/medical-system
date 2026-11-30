import * as React from 'react';

export interface HelpSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  clearLabel?: string;
}

export function HelpSearchField({
  value,
  onChange,
  placeholder = 'Search Help',
  clearLabel = 'Clear help search',
}: HelpSearchFieldProps) {
  const handleInput = (e: React.FormEvent<HTMLElement>) => {
    const current = e.currentTarget as HTMLInputElement | null;
    const target = e.target as HTMLInputElement | null;
    const nextValue = current?.value ?? target?.value ?? '';
    onChange(nextValue);
  };

  return (
    <div className="w-full min-w-0 overflow-hidden">
      <md-outlined-text-field
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onInput={handleInput}
        className="w-full"
        style={
          {
            display: 'block',
            width: '100%',
            maxWidth: '100%',
            '--md-outlined-text-field-container-shape': '24px',
            '--md-outlined-text-field-top-space': '10px',
            '--md-outlined-text-field-bottom-space': '10px',
            '--md-outlined-text-field-outline-color': 'transparent',
            '--md-outlined-text-field-hover-outline-color': 'var(--md-sys-color-outline-variant)',
            '--md-outlined-text-field-focus-outline-color': 'var(--md-sys-color-primary)',
          } as React.CSSProperties
        }
      >
        <md-icon slot="leading-icon" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
          search
        </md-icon>
        {value.length > 0 && (
          <md-icon-button
            slot="trailing-icon"
            aria-label={clearLabel}
            title={clearLabel}
            onClick={() => onChange('')}
          >
            <md-icon>close</md-icon>
          </md-icon-button>
        )}
      </md-outlined-text-field>
    </div>
  );
}
