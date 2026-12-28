import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import type { RegionalLocation } from '../lib/regionalLocationSearch';
import 'leaflet/dist/leaflet.css';

export default function RegionalLocationPreview({ location }: { location: RegionalLocation }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, { scrollWheelZoom: false, zoomAnimation: false }).setView([location.lat, location.lng], 11);
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    L.circleMarker([location.lat, location.lng], { radius: 8, color: '#216bd6', fillColor: '#216bd6', fillOpacity: .8 }).addTo(map);
    return () => { map.remove(); };
  }, [location.lat, location.lng]);
  return <div ref={container} className="mpact-location-preview" role="region" aria-label={`Map location: ${location.label}`} />;
}
