import './appTooltips.css';

// One delegated tooltip layer also covers controls mounted in portals.
const tooltip = document.createElement('div');
tooltip.id = 'app-tooltip';
tooltip.className = 'app-tooltip';
tooltip.setAttribute('role', 'tooltip');
tooltip.hidden = true;
document.body.append(tooltip);

let active: Element | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let warmUntil = 0;

function hide() {
  clearTimeout(timer);
  if (!tooltip.hidden) warmUntil = performance.now() + 500;
  if (active) {
    const ids = (active.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== tooltip.id);
    if (ids.length) active.setAttribute('aria-describedby', ids.join(' '));
    else active.removeAttribute('aria-describedby');
  }
  active = null;
  tooltip.hidden = true;
}

function show(target: Element | null, immediate = false) {
  if (target === active) return;
  hide();
  if (!target?.getAttribute('data-app-tooltip')?.trim()) return;
  active = target;
  timer = setTimeout(() => {
    if (!target.isConnected || active !== target) return hide();
    tooltip.textContent = target.getAttribute('data-app-tooltip');
    tooltip.hidden = false;
    const rect = target.getBoundingClientRect();
    const bounds = tooltip.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left + (rect.width - bounds.width) / 2, window.innerWidth - bounds.width - 8));
    const top = rect.top >= bounds.height + 16 ? rect.top - bounds.height - 8 : Math.min(rect.bottom + 8, window.innerHeight - bounds.height - 8);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
    const ids = (target.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    target.setAttribute('aria-describedby', [...new Set([...ids, tooltip.id])].join(' '));
  }, immediate || performance.now() < warmUntil ? 0 : 350);
}

function owner(target: EventTarget | null) {
  return target instanceof Element ? target.closest('[data-app-tooltip]') : null;
}

document.addEventListener('pointerover', event => {
  if (event.pointerType !== 'touch') show(owner(event.target));
});
document.addEventListener('pointerout', event => {
  if (owner(event.relatedTarget) !== active) hide();
});
document.addEventListener('focusin', event => show(owner(event.target), true));
document.addEventListener('focusout', hide);
document.addEventListener('pointerdown', hide);
document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
document.addEventListener('scroll', hide, true);
window.addEventListener('resize', hide);
window.addEventListener('blur', hide);

// Imported HTML and imperative controls can still supply native title attributes.
function migrateTitles(root: Element) {
  const elements = [...root.querySelectorAll('[title]:not(iframe)')];
  if (root.matches('[title]:not(iframe)')) elements.push(root);
  for (const element of elements) {
    element.setAttribute('data-app-tooltip', element.getAttribute('title') ?? '');
    element.removeAttribute('title');
  }
}
migrateTitles(document.body);
new MutationObserver(records => {
  for (const record of records) {
    if (record.type === 'attributes' && record.target instanceof Element) migrateTitles(record.target);
    for (const node of record.addedNodes) if (node instanceof Element) migrateTitles(node);
  }
  if (active && (!active.isConnected || !active.getAttribute('data-app-tooltip')?.trim())) hide();
  else if (active && !tooltip.hidden && tooltip.textContent !== active.getAttribute('data-app-tooltip')) tooltip.textContent = active.getAttribute('data-app-tooltip');
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'data-app-tooltip'] });
