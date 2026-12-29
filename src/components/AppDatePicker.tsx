import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';
import { Select } from './Select';
import './app-date-picker.css';

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parse = (value: string) => value ? new Date(`${value}T12:00:00`) : new Date();
const months = Array.from({ length: 12 }, (_, month) => new Date(2026, month, 1).toLocaleDateString('en-ZA', { month: 'long' }));

export function AppDatePicker({ id, value, disabled, describedBy, onChange }: {
  id: string; value: string; disabled?: boolean; describedBy?: string; onChange: (date: string) => void;
}) {
  const dialogId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => parse(value));
  const [focused, setFocused] = useState(() => iso(parse(value)));
  const year = view.getFullYear();
  const month = view.getMonth();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const today = iso(new Date());
  const focusInView = parse(focused).getFullYear() === year && parse(focused).getMonth() === month;

  useLayoutEffect(() => {
    if (!open || !dialog.current || !trigger.current) return;
    const panel = dialog.current;
    panel.showModal();
    const place = () => {
      const anchor = trigger.current!.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      panel.style.left = `${Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(anchor.bottom + 6, window.innerHeight - height - 8))}px`;
    };
    place();
    panel.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')?.focus();
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('resize', place); if (panel.open) panel.close(); };
  }, [open]);

  useLayoutEffect(() => {
    if (open) dialog.current?.querySelector<HTMLButtonElement>(`button[data-day="${focused}"]`)?.focus();
  }, [focused]);

  function choose(next: string) { onChange(next); dialog.current?.close(); }
  function moveMonth(offset: number) { setView(new Date(year, month + offset, 1)); }

  return <>
    <button ref={trigger} id={id} type="button" className="app-date-trigger" aria-label={value ? `Register date: ${parse(value).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Choose register date'} aria-describedby={describedBy} aria-haspopup="dialog" aria-expanded={open} aria-controls={dialogId} disabled={disabled} onClick={() => {
      const initial = parse(value); setView(initial); setFocused(iso(initial)); setOpen(true);
    }}><span className={value ? undefined : 'app-date-placeholder'}>{value ? parse(value).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Select date'}</span><Icon name="calendar" size={14} /></button>
    {createPortal(<dialog ref={dialog} id={dialogId} className="app-date-calendar" aria-label="Choose register date" onClose={() => { setOpen(false); trigger.current?.focus(); }} onCancel={event => { event.stopPropagation(); }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current?.close();
    }} onKeyDown={event => { event.stopPropagation(); }}>
      <header><button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}><Icon name="chevronLeft" size={15} /></button><div>
        <Select ariaLabel="Calendar month" value={String(month)} options={months.map((name, index) => ({ value: String(index), label: name }))} onChange={next => setView(new Date(year, Number(next), 1))} />
        <Select ariaLabel="Calendar year" value={String(year)} options={Array.from({ length: Math.max(new Date().getFullYear() + 10, year) - Math.min(new Date().getFullYear() - 100, year) + 1 }, (_, index) => { const item = Math.min(new Date().getFullYear() - 100, year) + index; return { value: String(item), label: String(item) }; })} onChange={next => setView(new Date(Number(next), month, 1))} />
      </div><button type="button" aria-label="Next month" onClick={() => moveMonth(1)}><Icon name="chevronRight" size={15} /></button></header>
      <div className="app-date-weekdays" aria-hidden="true">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day => <span key={day}>{day}</span>)}</div>
      <div className="app-date-days" role="group" aria-label={`${months[month]} ${year}`}>
        {Array.from({ length: first }, (_, index) => <span key={`blank-${index}`} />)}
        {Array.from({ length: count }, (_, index) => {
          const date = new Date(year, month, index + 1, 12);
          const key = iso(date);
          return <button type="button" key={key} data-day={key} aria-label={date.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })} aria-pressed={key === value} aria-current={key === today ? 'date' : undefined} tabIndex={focusInView ? key === focused ? 0 : -1 : index === 0 ? 0 : -1} onFocus={() => setFocused(key)} onClick={() => choose(key)} onKeyDown={event => {
            const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -((date.getDay() + 6) % 7), End: 6 - ((date.getDay() + 6) % 7) };
            if (!(event.key in offsets) && !['PageUp', 'PageDown'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'PageUp' || event.key === 'PageDown') {
              const target = new Date(year, month + (event.key === 'PageUp' ? -1 : 1), 1, 12);
              target.setDate(Math.min(date.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
              setView(target); setFocused(iso(target));
            } else { date.setDate(date.getDate() + offsets[event.key]); setView(date); setFocused(iso(date)); }
          }}>{index + 1}</button>;
        })}
      </div>
      <footer><button type="button" onClick={() => choose(today)}>Today</button><button type="button" disabled={!value} onClick={() => choose('')}>Clear date</button><button type="button" onClick={() => dialog.current?.close()}>Close</button></footer>
    </dialog>, window.document.body)}
  </>;
}
