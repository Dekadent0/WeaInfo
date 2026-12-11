import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAnchoredPosition } from './useAnchoredPosition.js';
import {
  MONTH_LABELS,
  WEEKDAY_LABELS,
  buildMonthCells,
  shiftMonth,
} from '../services/calendar.js';
import {
  canonicalToEuropean,
  normalizeLocalInput,
  parseLocalDateTime,
} from '../services/timeRange.js';

function pad(value) {
  return String(value).padStart(2, '0');
}

function selectedParts(value) {
  const canonical = normalizeLocalInput(value || '');
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(canonical);
  if (!match || !parseLocalDateTime(canonical).ok) return null;
  return {
    year: Number(match[1]),
    monthIndex: Number(match[2]) - 1,
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6]),
  };
}

function buildCanonical(parts) {
  return `${parts.year}-${pad(parts.monthIndex + 1)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

export default function DateTimePicker({ id, label, value, onChange }) {
  const autoId = useId();
  const inputId = id || autoId;
  const anchorRef = useRef(null);
  const popoverRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [view, setView] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  });
  const position = useAnchoredPosition(open, anchorRef, 420);

  useEffect(() => {
    if (!value) {
      setText('');
      setFieldError('');
      return;
    }
    const european = canonicalToEuropean(value);
    if (european) {
      setText(european);
      setFieldError('');
    }
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const parts = selectedParts(value);
    if (parts) setView({ year: parts.year, monthIndex: parts.monthIndex });

    function onPointerDown(event) {
      const target = event.target;
      if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, value]);

  function commitText(nextText) {
    setText(nextText);
    if (nextText.trim() === '') {
      setFieldError('');
      onChange('');
      return;
    }
    const parsed = parseLocalDateTime(nextText);
    if (!parsed.ok) {
      onChange(nextText);
      return;
    }
    const canonical = normalizeLocalInput(nextText);
    const withSeconds = canonical.length === 16 ? `${canonical}:00` : canonical;
    setFieldError('');
    onChange(withSeconds);
  }

  function commitParts(next) {
    const canonical = buildCanonical(next);
    const parsed = parseLocalDateTime(canonical);
    if (!parsed.ok) {
      setFieldError(parsed.error);
      return;
    }
    setFieldError('');
    onChange(canonical);
  }

  function chooseDay(day) {
    const current = selectedParts(value) || {
      hour: 0,
      minute: 0,
      second: 0,
    };
    commitParts({
      year: view.year,
      monthIndex: view.monthIndex,
      day,
      hour: current.hour,
      minute: current.minute,
      second: current.second,
    });
  }

  function changeClock(part, raw) {
    const current = selectedParts(value);
    const today = new Date();
    const base = current || {
      year: today.getFullYear(),
      monthIndex: today.getMonth(),
      day: today.getDate(),
      hour: 0,
      minute: 0,
      second: 0,
    };
    commitParts({ ...base, [part]: Number(raw) });
  }

  const selected = selectedParts(value);
  const cells = buildMonthCells(view.year, view.monthIndex);

  const popover = open && position ? (
    <div
      className="picker-popover"
      ref={popoverRef}
      role="dialog"
      aria-label={`${label} calendar`}
      style={{ top: position.top, left: position.left, width: Math.max(position.width, 300) }}
    >
      <div className="picker-month">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, -1))}
        >
          <ChevronLeft size={16} />
        </button>
        <strong>{MONTH_LABELS[view.monthIndex]} {view.year}</strong>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, 1))}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="picker-weekdays" aria-hidden="true">
        {WEEKDAY_LABELS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="picker-grid" role="grid" aria-label={label}>
        {cells.map((day, index) => (
          day == null ? <span key={`empty-${index}`} /> : (
            <button
              key={day}
              type="button"
              className={selected && selected.year === view.year && selected.monthIndex === view.monthIndex && selected.day === day ? 'is-selected' : undefined}
              onClick={() => chooseDay(day)}
            >
              {day}
            </button>
          )
        ))}
      </div>
      <div className="picker-time">
        <label>
          Hour
          <select
            aria-label={`${label} hour`}
            value={selected ? pad(selected.hour) : '00'}
            onChange={(event) => changeClock('hour', event.target.value)}
          >
            {Array.from({ length: 24 }, (_, hour) => (
              <option key={hour} value={pad(hour)}>{pad(hour)}</option>
            ))}
          </select>
        </label>
        <label>
          Minute
          <select
            aria-label={`${label} minute`}
            value={selected ? pad(selected.minute) : '00'}
            onChange={(event) => changeClock('minute', event.target.value)}
          >
            {Array.from({ length: 60 }, (_, minute) => (
              <option key={minute} value={pad(minute)}>{pad(minute)}</option>
            ))}
          </select>
        </label>
        <label>
          Second
          <select
            aria-label={`${label} second`}
            value={selected ? pad(selected.second) : '00'}
            onChange={(event) => changeClock('second', event.target.value)}
          >
            {Array.from({ length: 60 }, (_, second) => (
              <option key={second} value={pad(second)}>{pad(second)}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  ) : null;

  return (
    <div className="field" ref={anchorRef}>
      <label htmlFor={inputId}>{label}</label>
      <div className="field-control">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck="false"
          placeholder="DD.MM.YYYY HH:mm:ss"
          aria-invalid={fieldError ? 'true' : 'false'}
          aria-describedby={fieldError ? `${inputId}-error` : undefined}
          value={text}
          onChange={(event) => commitText(event.target.value)}
          onBlur={() => {
            if (text.trim() === '') {
              setFieldError('');
              return;
            }
            const parsed = parseLocalDateTime(text);
            setFieldError(parsed.ok ? '' : parsed.error);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            }
            if (event.key === 'Escape') setOpen(false);
          }}
        />
        <button
          type="button"
          className="field-icon-button"
          aria-label={`Open ${label} calendar`}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <Calendar size={16} />
        </button>
      </div>
      {fieldError ? <p className="field-error" id={`${inputId}-error`}>{fieldError}</p> : null}
      {popover ? createPortal(popover, document.body) : null}
    </div>
  );
}
