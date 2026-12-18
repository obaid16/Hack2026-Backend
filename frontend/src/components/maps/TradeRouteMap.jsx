'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const COUNTRY_COORDS = {
  INDIA: [20.5937, 78.9629],
  IN: [20.5937, 78.9629],
  'UNITED STATES': [37.0902, -95.7129],
  USA: [37.0902, -95.7129],
  US: [37.0902, -95.7129],
  GERMANY: [51.1657, 10.4515],
  DE: [51.1657, 10.4515],
  'UNITED KINGDOM': [55.3781, -3.436],
  UK: [55.3781, -3.436],
  GB: [55.3781, -3.436],
  'UNITED ARAB EMIRATES': [23.4241, 53.8478],
  UAE: [23.4241, 53.8478],
  AE: [23.4241, 53.8478],
  SINGAPORE: [1.3521, 103.8198],
  SG: [1.3521, 103.8198],
  JAPAN: [36.2048, 138.2529],
  JP: [36.2048, 138.2529],
  AUSTRALIA: [-25.2744, 133.7751],
  AU: [-25.2744, 133.7751],
  NETHERLANDS: [52.1326, 5.2913],
  NL: [52.1326, 5.2913],
  FRANCE: [46.2276, 2.2137],
  FR: [46.2276, 2.2137],
  CANADA: [56.1304, -106.3468],
  CA: [56.1304, -106.3468],
  SWEDEN: [60.1282, 18.6435],
  SE: [60.1282, 18.6435],
};

function getCoords(label) {
  if (!label) return null;
  const key = String(label).trim().toUpperCase();
  return COUNTRY_COORDS[key] || null;
}

export function buildMarkerPopupElement(marker = {}) {
  const container = document.createElement('div');
  const titleEl = document.createElement('strong');
  titleEl.textContent = String(marker.label || marker.country || '');
  container.appendChild(titleEl);

  if (marker.detail) {
    container.appendChild(document.createElement('br'));
    const detailEl = document.createElement('span');
    detailEl.textContent = String(marker.detail);
    container.appendChild(detailEl);
  }
  return container;
}

export default function TradeRouteMap({ markers = [], routes = [], heightClass = 'h-64' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return undefined;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current, {
        center: [24, 25],
        zoom: 2,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;
    const layerGroup = L.layerGroup().addTo(map);
    const bounds = [];

    markers.forEach((m) => {
      const coords = m.coords || getCoords(m.country || m.label);
      if (!coords) return;
      bounds.push(coords);
      L.circleMarker(coords, {
        radius: 7,
        color: '#082B4C',
        fillColor: '#08B6A5',
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(buildMarkerPopupElement(m))
        .addTo(layerGroup);
    });

    routes.forEach((r) => {
      const from = r.fromCoords || getCoords(r.from);
      const to = r.toCoords || getCoords(r.to);
      if (!from || !to) return;
      bounds.push(from, to);
      L.polyline([from, to], { color: '#08B6A5', weight: 2.5, dashArray: '5, 5' }).addTo(layerGroup);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 5 });
    }
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize?.();
    }, 150);

    return () => {
      clearTimeout(timer);
      layerGroup.remove();
    };
  }, [markers, routes]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return <div ref={containerRef} className={`w-full overflow-hidden rounded-xl border border-slate-200 ${heightClass}`} />;
}
