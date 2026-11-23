import React from 'react';

export interface NotificationAction {
  label: string;
  variant?: 'filled' | 'outlined' | 'text';
  onClick?: () => void;
}

export interface NotificationItemProps {
  icon: string;
  iconBgColor: string;
  iconTextColor?: string;
  header: React.ReactNode;
  time: string;
  body?: React.ReactNode;
  actions?: NotificationAction[];
}

export function NotificationItem({ 
  icon, 
  iconBgColor, 
  iconTextColor = 'inherit', 
  header, 
  time, 
  body, 
  actions 
}: NotificationItemProps) {
  return (
    <div className="flex gap-4 py-2">
      <div 
        className="w-[48px] h-[48px] rounded-full flex items-center justify-center shrink-0"
        style={{ backgroundColor: iconBgColor, color: iconTextColor }}
      >
        <span className="material-symbols-outlined text-[22px]">{icon}</span>
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-baseline justify-between gap-4 mt-0.5">
          <div className="text-[16px] text-[var(--md-sys-color-on-surface)] font-medium leading-snug">
            {header}
          </div>
          <span className="text-[13px] text-[var(--md-sys-color-on-surface-variant)] font-normal shrink-0 ml-auto text-right">
            {time}
          </span>
        </div>
        {body && (
          <div className="text-[15px] text-[var(--md-sys-color-on-surface-variant)] mt-1.5 leading-relaxed">
            {body}
          </div>
        )}
        {actions && actions.length > 0 && (
          <div className="flex gap-3 mt-3.5">
            {actions.map((action, idx) => {
              const buttonStyle = { paddingLeft: '14px', paddingRight: '14px' };
              if (action.variant === 'filled') {
                return (
                  <md-filled-button key={idx} onClick={action.onClick} className="h-9" style={buttonStyle}>
                    {action.label}
                  </md-filled-button>
                );
              } else if (action.variant === 'outlined') {
                return (
                  <md-outlined-button key={idx} onClick={action.onClick} className="h-9" style={buttonStyle}>
                    {action.label}
                  </md-outlined-button>
                );
              } else {
                return (
                  <md-text-button key={idx} onClick={action.onClick} className="h-9" style={buttonStyle}>
                    {action.label}
                  </md-text-button>
                );
              }
            })}
          </div>
        )}
      </div>
    </div>
  );
}
