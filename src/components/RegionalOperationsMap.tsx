import { useEffect, useMemo, useRef, useState } from 'react';
import * as L from 'leaflet';
import { Icon } from '../icons';
import type { ClientDocument } from '../lib/clientPortal';
import { regionalMapOperations } from '../lib/regionalMap';
import { PaletteTileLayer } from '../lib/mapTilePalette';
import 'leaflet/dist/leaflet.css';
import './regional-operations-map.css';

type Mode = 'operations' | 'regions' | 'density';
type Operation = ReturnType<typeof regionalMapOperations>[number];
const modes: { id: Mode; label: string; icon: string }[] = [
  { id: 'operations', label: 'Operations', icon: 'globe' },
  { id: 'regions', label: 'Regions', icon: 'layers' },
  { id: 'density', label: 'Learner density', icon: 'people' },
];

export default function RegionalOperationsMap({ documents, documentsReady, search, disabled, onOpen, onFolderView }: {
  documents: ClientDocument[]; documentsReady: boolean; search: string; disabled: boolean;
  onOpen: (id: string) => void; onFolderView: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [mode, setMode] = useState<Mode>('operations');
  const [selected, setSelected] = useState('');
  const [tileError, setTileError] = useState(false);
  const operations = useMemo(() => regionalMapOperations(documents, search), [documents, search]);
  const active = operations.find(operation => operation.id === selected);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fit = (items = operations) => {
    if (items.length) map.current?.fitBounds(L.latLngBounds(items.map(item => [item.lat, item.lng])), { padding: [60, 70], maxZoom: 11, animate: false });
  };

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { zoomControl: false, scrollWheelZoom: false, minZoom: 4, maxZoom: 18, zoomAnimation: false, attributionControl: true });
    map.current = instance;
    instance.setView([-29.5, 25.5], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(instance);
    instance.attributionControl.setPrefix(false);
    // Browser HTTP caching and referrers are preserved; no tile prefetch/offline download.
    const tiles = new PaletteTileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      // Render native 256px tiles at 128 CSS pixels on high-density displays.
      // This loads the next detail level rather than enlarging low-res pixels.
      detectRetina: true,
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      className: 'regional-map-tiles',
    }).addTo(instance);
    tiles.on('tileerror', () => setTileError(true));
    const observer = new ResizeObserver(() => instance.invalidateSize({ animate: false }));
    observer.observe(container.current);
    return () => { observer.disconnect(); instance.remove(); map.current = null; };
  }, []);

  useEffect(() => { fit(); }, [search]);

  useEffect(() => {
    const currentMap = map.current;
    if (!currentMap) return;
    const instance: L.Map = currentMap;
    const layer = L.layerGroup().addTo(instance);
    function pin(items: Operation[], label: string, centre: L.LatLngExpression, region = false) {
      const wrapper = document.createElement('div');
      const count = document.createElement('span');
      count.className = 'regional-pin-count';
      count.textContent = String(items.length > 1 ? items.length : items[0].learners);
      const name = document.createElement('span');
      name.className = 'regional-pin-name'; name.textContent = label;
      wrapper.append(count, name);
      const hasDocuments = items.some(item => item.documents > 0);
      const marker = L.marker(centre, {
        keyboard: true, title: `${label}, ${items.length > 1 ? `${items.length} operations. Zoom in` : `${items[0].learners} learner folders. Select operation`}`,
        icon: L.divIcon({ html: wrapper, className: `regional-pin ${region || items.length > 1 ? 'is-cluster' : documentsReady && hasDocuments ? 'has-documents' : 'no-documents'}${items.some(item => item.id === selected) ? ' is-selected' : ''}`, iconSize: [44, 44], iconAnchor: [22, 22] }),
      }).addTo(layer);
      marker.on('click', () => {
        if (disabled) return;
        if (items.length > 1) {
          instance.fitBounds(L.latLngBounds(items.map(item => [item.lat, item.lng])), { padding: [70, 80], maxZoom: 12, animate: !reducedMotion() });
          if (region) setMode('operations');
        } else setSelected(items[0].id);
      });
    }
    function draw() {
      layer.clearLayers();
      if (!operations.length) return;
      if (mode === 'regions') {
        const regions = new Map<string, Operation[]>();
        for (const operation of operations) regions.set(operation.province, [...(regions.get(operation.province) ?? []), operation]);
        for (const [province, items] of regions) {
          const centre = L.latLngBounds(items.map(item => [item.lat, item.lng])).getCenter();
          L.circle(centre, { radius: 65000, color: '#12a89d', weight: 1.5, dashArray: '6 6', fillOpacity: .08, interactive: false }).addTo(layer);
          pin(items, province, centre, true);
        }
        return;
      }
      if (mode === 'density') {
        const max = Math.max(1, ...operations.map(item => item.learners));
        for (const operation of operations) {
          const ratio = operation.learners / max;
          L.circleMarker([operation.lat, operation.lng], { radius: 18 + 48 * Math.sqrt(ratio), stroke: false,
            fillColor: ratio > .66 ? '#f5ad32' : '#1bb6a5', fillOpacity: .3, interactive: false }).addTo(layer);
        }
      }
      // Nearby operations group at country scale, then separate as the map zooms.
      const groups: Operation[][] = [];
      for (const operation of operations) {
        const point = instance.latLngToLayerPoint([operation.lat, operation.lng]);
        const group = groups.find(items => point.distanceTo(instance.latLngToLayerPoint([items[0].lat, items[0].lng])) < 64);
        if (group) group.push(operation); else groups.push([operation]);
      }
      for (const items of groups) {
        const centre = L.latLngBounds(items.map(item => [item.lat, item.lng])).getCenter();
        pin(items, items.length > 1 ? `${items.length} operations` : items[0].name, centre);
      }
    }
    draw(); instance.on('zoomend', draw);
    return () => { instance.off('zoomend', draw); layer.remove(); };
  }, [operations, mode, documentsReady, selected, disabled]);

  function selectOperation(operation: Operation) {
    setSelected(operation.id);
    map.current?.setView([operation.lat, operation.lng], 10, { animate: !reducedMotion() });
  }

  return <div className="regional-map-shell">
    <nav className="regional-map-tabs" aria-label="Regional map views">{modes.map(item => <button key={item.id} type="button"
      className={mode === item.id ? 'active' : ''} aria-pressed={mode === item.id} disabled={disabled} onClick={() => setMode(item.id)}><Icon name={item.icon} size={17} />{item.label}</button>)}</nav>
    <div className="regional-map-card">
      <div className="regional-map-toolbar"><div><strong>Employed learners</strong><span>{operations.length} operations · South Africa</span></div>
        <div className="regional-map-legend" aria-label="Map legend">{mode === 'density' ? <><i className="density" />Circle size shows learner-folder count</>
          : mode === 'regions' ? <><i />Province groupings</>
          : documentsReady ? <><span><i />With documents</span><span><i className="empty" />No documents</span></> : <span><i className="empty" />Documents not loaded</span>}</div>
        <button className="btn ghost sm" onClick={onFolderView} disabled={disabled}><Icon name="folder" />Folder view</button>
      </div>
      <div className="regional-map-stage">
        <div className="regional-map-canvas" ref={container} role="region" aria-label="Map of South African operations. Use the location buttons below as an alternative to the map." />
        <button className="btn regional-map-reset" onClick={() => { setSelected(''); fit(); }} disabled={disabled} aria-label="Show all operations"><Icon name="expand" />All operations</button>
        {!operations.length && <div className="regional-map-empty" role="status">No operations match your search.</div>}
        {active && <aside className="regional-map-detail" aria-label="Selected operation" aria-live="polite">
          <button className="icon-btn" aria-label="Close operation details" onClick={() => setSelected('')}><Icon name="close" /></button>
          <small>{active.province}</small><h3>{active.name}</h3>
          <p>{active.learners} learner folders · {documentsReady ? `${active.documents} documents` : 'Documents not loaded'}</p>
          <button className="btn primary" disabled={disabled} onClick={() => onOpen(active.id)}><Icon name="folder" />Open folders<Icon name="chevronRight" /></button>
        </aside>}
      </div>
      {tileError && <p className="regional-map-notice" role="status">The base map is unavailable. You can still select an operation below or use Folder view.</p>}
      <div className="regional-map-locations-heading"><strong>Locations</strong><span>Counts show learner folders</span></div>
      <div className="regional-map-locations" aria-label="Choose an operation">{operations.map(operation => <button key={operation.id}
        type="button" disabled={disabled} aria-label={`${operation.name}, ${operation.learners} learner folders`} aria-pressed={selected === operation.id} onClick={() => selectOperation(operation)}><span className="regional-location-header"><span className="regional-location-name">{operation.name}</span></span><span className="regional-location-copy"><span className="regional-location-province">{operation.province}</span><span className="regional-location-count"><strong>{operation.learners}</strong><span>{operation.learners === 1 ? 'learner' : 'learners'}</span></span></span></button>)}</div>
      <p className="regional-map-caption">Approximate town locations. Counts represent learner folders, not live tracking.{mode === 'regions' ? ' Circles indicate groupings, not provincial boundaries.' : ''}</p>
    </div>
  </div>;
}
