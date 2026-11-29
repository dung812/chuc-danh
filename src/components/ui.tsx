import type { ChangeEvent, ReactNode } from 'react';
import { useStore } from '../store';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="m-0 text-[12px] font-semibold uppercase tracking-[.06em] text-muted">{children}</h2>;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx('flex rounded-lg bg-seg p-[3px]', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'h-[34px] flex-1 whitespace-nowrap rounded-md border-0 px-3 text-[13px] font-semibold',
              on ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.18)]' : 'bg-transparent text-muted',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  inputMode,
  error,
  placeholder,
  maxLength,
  suggestions,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: 'text' | 'decimal';
  /** red message under the box; also marks the box as invalid for screen readers */
  error?: string;
  placeholder?: string;
  maxLength?: number;
  /** values offered while typing (a <datalist>); anything else can still be typed */
  suggestions?: string[];
  onBlur?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink2">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        list={suggestions ? `${id}-list` : undefined}
        autoComplete={suggestions ? 'off' : undefined}
        onBlur={onBlur}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        className={cx('box-border h-10 w-full rounded-lg bg-white px-3 text-[14px]', error ? 'border-[1.5px] border-err-fg' : 'border border-field')}
      />
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {error && (
        <span id={`${id}-err`} role="alert" className="text-[12px] font-medium text-err-fg">
          {error}
        </span>
      )}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-ink2">
      <input type="checkbox" checked={checked} onChange={onChange} className="m-0 size-4" />
      {children}
    </label>
  );
}

/** Selectable card with the brand outline when active (type buttons, palettes, formats...). */
export function choiceClass(on: boolean) {
  return cx('text-left', on ? 'border-2 border-brand bg-brand-soft' : 'm-px border border-field bg-white');
}

export function Pill({ level, children }: { level: 'ok' | 'warn' | 'err'; children: ReactNode }) {
  const c = { ok: 'bg-ok-bg text-ok-fg', warn: 'bg-warn-bg text-warn-fg', err: 'bg-err-bg text-err-fg' }[level];
  return <span className={cx('whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold', c)}>{children}</span>;
}

/** Dashed button for features that arrive in a later phase: clicking explains instead of doing nothing. */
export function StubButton({ children, phase, className }: { children: ReactNode; phase: number; className?: string }) {
  const notify = useStore((s) => s.notify);
  return (
    <button
      type="button"
      onClick={() => notify(`Tính năng này sẽ làm ở Phase ${phase}.`)}
      className={cx(
        'h-9 min-w-0 whitespace-nowrap rounded-lg border-[1.5px] border-dashed border-[#9a958a] bg-white px-2 text-[13px] font-semibold text-brand-dark',
        className,
      )}
    >
      {children}
    </button>
  );
}

export const LockIcon = ({ size = 16, stroke = '#6B665E' }: { size?: number; stroke?: string }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div role="status" className="no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-ink px-4 py-2.5 text-[13px] font-medium text-white shadow-lg">
      {toast}
    </div>
  );
}
