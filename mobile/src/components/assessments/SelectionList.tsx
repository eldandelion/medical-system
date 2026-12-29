import type { KeyboardEvent } from 'react';
import '@material/web/radio/radio.js';
import { GroupedInfoList } from '../common/GroupedInfoList';

interface SelectionListProps<T> {
  label: string;
  options: { label: string; value: T }[];
  selectedValue: T | null | undefined;
  onSelect: (value: T) => void;
}

export function SelectionList<T extends string | number>({
  label, options, selectedValue, onSelect,
}: SelectionListProps<T>) {
  const handleArrowKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key } = event;
    const forward = key === 'ArrowDown' || key === 'ArrowRight';
    if (!forward && key !== 'ArrowUp' && key !== 'ArrowLeft') return;

    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const index = rows.findIndex((row) => row === event.target);
    if (index < 0) return;
    event.preventDefault();
    const next = rows[(index + (forward ? 1 : -1) + rows.length) % rows.length];
    next.focus();
    next.click();
  };

  return (
    <div role="radiogroup" aria-label={label} onKeyDown={handleArrowKey}>
      <GroupedInfoList
        items={options.map((option) => ({
          id: String(option.value),
          label: option.label,
          value: null,
          className: 'text-left',
          selected: option.value === selectedValue,
          onClick: () => onSelect(option.value),
          trailing: (
            <md-radio
              checked={option.value === selectedValue}
              aria-hidden="true"
              tabIndex={-1}
              className="pointer-events-none"
            />
          ),
        }))}
        fallbackText=""
      />
    </div>
  );
}
