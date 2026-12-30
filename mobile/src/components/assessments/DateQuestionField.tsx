import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import { ScaleQuestion } from '../../api/intakeApi';
import { getMessages } from '../../i18n';
import { getEventTargetValue } from '../../utils/errorMessage';
import {
  getDaysInMonth,
  validateBirthDate,
  MIN_STUDENT_AGE,
  MAX_STUDENT_AGE,
} from '../../domain/validators';

export interface DateQuestionFieldProps {
  readonly question: ScaleQuestion;
  readonly value?: string; // Canonical "YYYY-MM-DD" or undefined
  readonly error?: string;
  readonly disabled?: boolean;
  readonly onChange: (isoDate: string) => void;
  readonly onEnterPress?: () => void;
}

export const DateQuestionField: React.FC<DateQuestionFieldProps> = ({
  question,
  value,
  error: externalError,
  disabled = false,
  onChange,
  onEnterPress,
}) => {
  const dateMessages = getMessages().assessments.date;
  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const monthNum = index + 1;
        return {
          value: String(monthNum),
          label: dateMessages.monthLabel(monthNum),
        };
      }),
    [dateMessages]
  );
  const supportHintId = `date-hint-${question.id}`;
  // Parse initial value (expected YYYY-MM-DD)
  const parsedParts = useMemo(() => {
    if (!value || typeof value !== 'string') return { y: '', m: '', d: '' };
    const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value.trim());
    if (match) {
      return {
        y: match[1],
        m: String(parseInt(match[2], 10)),
        d: String(parseInt(match[3], 10)),
      };
    }
    return { y: '', m: '', d: '' };
  }, [value]);

  const [month, setMonth] = useState<string>(parsedParts.m);
  const [day, setDay] = useState<string>(parsedParts.d);
  const [year, setYear] = useState<string>(parsedParts.y);
  const [internalError, setInternalError] = useState<string>('');

  const lastQuestionIdRef = useRef(question.id);
  const lastEmittedValueRef = useRef(value);

  // Synchronize when question changes or external value is provided
  useEffect(() => {
    // If navigating to a different question, re-sync completely
    if (lastQuestionIdRef.current !== question.id) {
      lastQuestionIdRef.current = question.id;
      lastEmittedValueRef.current = value;
      setMonth(parsedParts.m);
      setDay(parsedParts.d);
      setYear(parsedParts.y);
      setInternalError('');
      return;
    }

    // If external value changed from outside (e.g. draft hydrated from server)
    if (value !== lastEmittedValueRef.current) {
      lastEmittedValueRef.current = value;
      // If external value is a non-empty ISO date, update fields
      if (parsedParts.y || parsedParts.m || parsedParts.d) {
        setMonth(parsedParts.m);
        setDay(parsedParts.d);
        setYear(parsedParts.y);
        setInternalError('');
      }
    }
  }, [question.id, value, parsedParts]);

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const minYear = currentYear - MAX_STUDENT_AGE;
  const maxYear = currentYear - MIN_STUDENT_AGE;

  const maxDays = useMemo(() => {
    const yNum = parseInt(year, 10);
    const mNum = parseInt(month, 10);
    if (!isNaN(yNum) && !isNaN(mNum) && mNum >= 1 && mNum <= 12) {
      return getDaysInMonth(yNum, mNum);
    }
    if (!isNaN(mNum) && mNum >= 1 && mNum <= 12) {
      // Use leap year 2024 as fallback so Feb 29 remains selectable before a year is entered.
      return getDaysInMonth(2024, mNum);
    }
    return 31;
  }, [year, month]);

  // Emit formatted ISO date when all 3 fields are non-empty
  const triggerChange = useCallback(
    (newY: string, newM: string, newD: string) => {
      if (!newY.trim() || !newM.trim() || !newD.trim()) {
        lastEmittedValueRef.current = '';
        onChange('');
        return;
      }

      const yNum = parseInt(newY, 10);
      const mNum = parseInt(newM, 10);
      const dNum = parseInt(newD, 10);

      if (isNaN(yNum) || isNaN(mNum) || isNaN(dNum)) {
        lastEmittedValueRef.current = '';
        onChange('');
        return;
      }

      const maxAllowed = getDaysInMonth(yNum, mNum);
      if (dNum > maxAllowed) {
        setInternalError(dateMessages.maxDaysError(maxAllowed));
        lastEmittedValueRef.current = '';
        onChange('');
        return;
      }

      const formatted = `${newY.padStart(4, '0')}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      const validation = validateBirthDate(formatted);
      if (!validation.isValid) {
        setInternalError(validation.error || dateMessages.invalidBirthDate);
      } else {
        setInternalError('');
      }

      lastEmittedValueRef.current = formatted;
      onChange(formatted);
    },
    [onChange, dateMessages]
  );

  const handleMonthChange = (val: string) => {
    setMonth(val);
    setInternalError('');
    triggerChange(year, val, day);
  };

  const handleDayInput = (val: string) => {
    const cleanVal = val.replace(/\D/g, '');
    setDay(cleanVal);
    setInternalError('');
    triggerChange(year, month, cleanVal);
  };

  const handleYearInput = (val: string) => {
    const cleanVal = val.replace(/\D/g, '');
    setYear(cleanVal);
    setInternalError('');
    triggerChange(cleanVal, month, day);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && onEnterPress) {
      onEnterPress();
    }
  };

  // Only show error if the user has interacted with the component or internal validation failed
  const isTouched = Boolean(year || month || day);
  const displayError = internalError || (isTouched && externalError ? externalError : '');
  const hasError = Boolean(displayError);

  return (
    <div className="space-y-3 pt-2">
      {/* 3-Column Responsive Date Input Grid (Option B Layout) */}
      <div className="grid grid-cols-3 gap-3 w-full">
        {/* 1. Month Dropdown */}
        <div className="min-w-0 w-full">
          <md-outlined-select
            label={dateMessages.monthFieldLabel}
            aria-describedby={supportHintId}
            className="w-full min-w-0"
            style={{
              minWidth: 0,
              width: '100%',
              '--md-outlined-select-text-field-container-shape': 'var(--md-outlined-text-field-container-shape, 4px)',
            } as React.CSSProperties}
            value={month}
            disabled={disabled || undefined}
            error={hasError || undefined}
            onChange={(e: Event) => {
              handleMonthChange(getEventTargetValue(e));
            }}
          >
            {monthOptions.map((m) => (
              <md-select-option key={m.value} value={m.value}>
                <div slot="headline">{m.label}</div>
              </md-select-option>
            ))}
          </md-outlined-select>
        </div>

        {/* 2. Day Number Input */}
        <div className="min-w-0 w-full">
          <md-outlined-text-field
            label={dateMessages.dayFieldLabel}
            aria-describedby={supportHintId}
            type="number"
            min="1"
            max={String(maxDays)}
            inputmode="numeric"
            className="w-full min-w-0"
            style={{ minWidth: 0, width: '100%' } as React.CSSProperties}
            value={day}
            disabled={disabled || undefined}
            error={hasError || undefined}
            onInput={(e: Event) => {
              handleDayInput(getEventTargetValue(e));
            }}
            onKeyDown={handleKeyDown}
          />
        </div>

        {/* 3. Year Number Input */}
        <div className="min-w-0 w-full">
          <md-outlined-text-field
            label={dateMessages.yearFieldLabel}
            aria-describedby={supportHintId}
            type="number"
            min={String(minYear)}
            max={String(maxYear)}
            inputmode="numeric"
            className="w-full min-w-0"
            style={{ minWidth: 0, width: '100%' } as React.CSSProperties}
            value={year}
            disabled={disabled || undefined}
            error={hasError || undefined}
            onInput={(e: Event) => {
              handleYearInput(getEventTargetValue(e));
            }}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>

      {/* Inline Error Display - only shown when there's an active error after interaction */}
      {displayError && (
        <div
          className="text-xs text-[var(--md-sys-color-error)] flex items-center gap-1 pt-1"
          role="alert"
        >
          <md-icon
            style={{
              '--md-icon-size': '16px',
              fontSize: '16px',
              width: '16px',
              height: '16px',
            } as React.CSSProperties}
          >
            error
          </md-icon>
          <span>{displayError}</span>
        </div>
      )}

      {/* Supporting Guidance Text */}
      <div
        id={supportHintId}
        className="text-xs text-[var(--md-sys-color-on-surface-variant)] pt-0.5"
      >
        {dateMessages.supportHint(MIN_STUDENT_AGE, MAX_STUDENT_AGE)}
      </div>
    </div>
  );
};
