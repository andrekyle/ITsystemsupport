import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import './Select.css';
import './SearchableSelect.css';

/** Editable app combobox. Typed text filters locations; only a picked ID is saved. */
export function SearchableSelect({ id, value, options, onChange, onQueryChange, onSearch, autoSearch = false, emptyMessage, disabled = false, autoFocus = false, required = false }: {
  id: string; value: string; options: { value: string; label: string }[];
  onChange: (value: string) => void; disabled?: boolean; autoFocus?: boolean; required?: boolean;
  onQueryChange?: (query: string) => void; emptyMessage?: string;
  onSearch?: (query: string) => void;
  autoSearch?: boolean;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const selected = options.find(option => option.value === value);
  const terms = (query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options.filter(option => terms.every(term => option.label.toLowerCase().includes(term)));
  const activeIndex = Math.min(active, matches.length - 1);
  const expanded = open && !disabled && (matches.length > 0 || !!query?.trim());
  const canSearch = !!onSearch && !!query && query.trim().length >= 2;
  const search = () => { if (canSearch) { setOpen(false); onSearch!(query!.trim()); } };
  const pick = (next: string) => { onChange(next); setQuery(null); setOpen(false); };
  const searchHandler = useRef(onSearch);
  searchHandler.current = onSearch;
  useEffect(() => {
    if (!autoSearch || !expanded || !query || query.trim().length < 2 || matches.length || !searchHandler.current) return;
    // Pause before remote lookup, and cancel when typing, picking, or closing.
    const timer = window.setTimeout(() => { setOpen(false); searchHandler.current?.(query.trim()); }, 1200);
    return () => window.clearTimeout(timer);
  }, [autoSearch, expanded, query, matches.length]);

  useEffect(() => { input.current?.setCustomValidity(required && !value ? 'Choose a location from the list.' : ''); }, [required, value]);
  useLayoutEffect(() => {
    if (!expanded) return;
    const fit = () => {
      const box = input.current?.getBoundingClientRect();
      if (!box || !panel.current) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const below = Math.max(0, bottom - box.bottom - 12);
      const above = Math.max(0, box.top - top - 12);
      const upward = below < 200 && above > below;
      panel.current.style.maxHeight = `${Math.min(240, upward ? above : below)}px`;
      panel.current.style.top = upward ? 'auto' : 'calc(100% + 6px)';
      panel.current.style.bottom = upward ? 'calc(100% + 6px)' : 'auto';
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, true);
    window.visualViewport?.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit, true);
      window.visualViewport?.removeEventListener('resize', fit);
    };
  }, [expanded, matches.length]);
  useEffect(() => {
    const list = panel.current;
    const option = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [activeIndex, expanded]);

  return <div className="nice-select searchable-select" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <input ref={input} id={id} role="combobox" type="text" autoComplete="off" spellCheck={false}
      autoFocus={autoFocus} disabled={disabled} required={required} value={query ?? selected?.label ?? ''}
      placeholder="Type a location or choose from the list…" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={listId} aria-activedescendant={expanded ? matches[activeIndex] ? `${listId}-${activeIndex}` : canSearch ? `${listId}-search` : undefined : undefined}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      onChange={event => { setQuery(event.target.value); onChange(''); onQueryChange?.(event.target.value); setActive(0); setOpen(true); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); setOpen(true);
          setActive(index => !expanded ? 0 : Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
        } else if (event.key === 'Enter' && expanded) {
          event.preventDefault(); if (matches[activeIndex]) pick(matches[activeIndex].value); else search();
        } else if (event.key === 'Escape' && expanded) {
          event.preventDefault(); event.stopPropagation(); setOpen(false);
        } else if (event.key === 'Tab') setOpen(false);
      }} />
    <span className="searchable-select-chevron" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
    {expanded && <div ref={panel} className="nice-select-panel" role="listbox" id={listId} aria-labelledby={id}>
      {matches.map((option, index) => <div key={option.value} id={`${listId}-${index}`} data-index={index}
        role="option" aria-selected={value === option.value} data-value={option.value}
        className={`nice-select-opt${index === activeIndex ? ' active' : ''}${value === option.value ? ' selected' : ''}`}
        onMouseDown={event => event.preventDefault()} onClick={() => pick(option.value)}>
        <span className="nice-select-opt-label">{option.label}</span>
        {value === option.value && <Icon name="check" size={13} />}
      </div>)}
      {!matches.length && <div className="searchable-select-empty" role="status">{emptyMessage || 'No matching locations. Create a region or folder first if it does not exist.'}</div>}
      {canSearch && <div id={`${listId}-search`} role="option" aria-selected={false} className="nice-select-opt searchable-select-search"
        onMouseDown={event => event.preventDefault()} onClick={search}>
        <span>Find “{query!.trim()}” on map</span><Icon name="globe" size={15} />
      </div>}
    </div>}
  </div>;
}
