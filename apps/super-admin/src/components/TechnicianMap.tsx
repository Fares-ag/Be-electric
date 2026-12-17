'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  escapeHtml,
  type MarkerTone,
} from '@/lib/locations';

export type TechnicianMapMarker = {
  id: string;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  initials: string;
  name: string;
  tone: MarkerTone;
};

// OpenStreetMap needs no key. For heavier use, point these at a paid tile provider.
const TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim() ||
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION?.trim() ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const MAX_FIT_ZOOM = 15;

function iconKey(marker: TechnicianMapMarker, selected: boolean): string {
  return `${marker.tone}|${marker.initials}|${selected ? 1 : 0}`;
}

function markerIcon(marker: TechnicianMapMarker, selected: boolean): L.DivIcon {
  const classes = ['tech-marker', `tech-marker--${marker.tone}`];
  if (selected) classes.push('tech-marker--selected');
  return L.divIcon({
    // An empty class drops Leaflet's default white square behind the icon.
    className: '',
    html: `<div class="${classes.join(' ')}">${escapeHtml(marker.initials)}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    tooltipAnchor: [0, -18],
  });
}

function fitToMarkers(map: L.Map, markers: TechnicianMapMarker[]) {
  if (markers.length === 0) return;
  if (markers.length === 1) {
    map.setView([markers[0].latitude, markers[0].longitude], MAX_FIT_ZOOM);
    return;
  }
  const bounds = L.latLngBounds(markers.map((m) => [m.latitude, m.longitude] as L.LatLngTuple));
  map.fitBounds(bounds, { padding: [48, 48], maxZoom: MAX_FIT_ZOOM });
}

export default function TechnicianMap({
  markers,
  selectedId,
  onSelect,
  fitRequest,
}: {
  markers: TechnicianMapMarker[];
  selectedId: string | null;
  onSelect: (technicianId: string) => void;
  /** Increment to fit the view around every marker. */
  fitRequest: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerStoreRef = useRef(new Map<string, { marker: L.Marker; key: string }>());
  const accuracyRef = useRef<L.Circle | null>(null);
  const fittedOnceRef = useRef(false);
  const onSelectRef = useRef(onSelect);
  const markersRef = useRef(markers);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    markersRef.current = markers;
  }, [markers]);

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      center: DEFAULT_MAP_CENTER,
      zoom: DEFAULT_MAP_ZOOM,
      worldCopyJump: true,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    mapRef.current = map;

    // Leaflet measures its container once; re-measure when the layout changes.
    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(container);

    const store = markerStoreRef.current;
    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      store.clear();
      accuracyRef.current = null;
      fittedOnceRef.current = false;
    };
  }, []);

  // Keep markers in step with the data, moving existing ones instead of recreating them.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const store = markerStoreRef.current;
    const seen = new Set<string>();

    for (const item of markers) {
      seen.add(item.id);
      const selected = item.id === selectedId;
      const key = iconKey(item, selected);
      const existing = store.get(item.id);
      if (existing) {
        existing.marker.setLatLng([item.latitude, item.longitude]);
        if (existing.key !== key) {
          existing.marker.setIcon(markerIcon(item, selected));
          existing.key = key;
        }
        existing.marker.setTooltipContent(escapeHtml(item.name));
        existing.marker.setZIndexOffset(selected ? 1000 : 0);
      } else {
        const marker = L.marker([item.latitude, item.longitude], {
          icon: markerIcon(item, selected),
          title: item.name,
          keyboard: true,
          zIndexOffset: selected ? 1000 : 0,
        })
          .bindTooltip(escapeHtml(item.name), {
            direction: 'top',
            offset: [0, -4],
            className: 'tech-tooltip',
          })
          .on('click', () => onSelectRef.current(item.id))
          .addTo(map);
        store.set(item.id, { marker, key });
      }
    }

    store.forEach((entry, id) => {
      if (!seen.has(id)) {
        entry.marker.remove();
        store.delete(id);
      }
    });

    const selectedMarker = markers.find((item) => item.id === selectedId);
    if (selectedMarker?.accuracyM) {
      const center: L.LatLngTuple = [selectedMarker.latitude, selectedMarker.longitude];
      if (accuracyRef.current) {
        accuracyRef.current.setLatLng(center).setRadius(selectedMarker.accuracyM);
      } else {
        accuracyRef.current = L.circle(center, {
          radius: selectedMarker.accuracyM,
          interactive: false,
          weight: 1,
          color: 'rgb(5, 46, 22)',
          fillColor: 'rgb(5, 46, 22)',
          fillOpacity: 0.08,
          dashArray: '4 4',
        }).addTo(map);
      }
    } else if (accuracyRef.current) {
      accuracyRef.current.remove();
      accuracyRef.current = null;
    }

    if (!fittedOnceRef.current && markers.length > 0) {
      fitToMarkers(map, markers);
      fittedOnceRef.current = true;
    }
  }, [markers, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitRequest === 0) return;
    fitToMarkers(map, markersRef.current);
  }, [fitRequest]);

  // Bring the selected technician into view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const entry = markerStoreRef.current.get(selectedId);
    if (!entry) return;
    const position = entry.marker.getLatLng();
    const size = map.getSize();
    if (size.x < 640) {
      // On phones the details card covers the lower half of the map: keep the pin above it.
      const point = map.latLngToContainerPoint(position);
      map.panBy(point.subtract(L.point(size.x / 2, size.y * 0.28)));
    } else if (!map.getBounds().pad(-0.15).contains(position)) {
      map.panTo(position);
    }
  }, [selectedId]);

  return (
    <div
      ref={containerRef}
      className="tech-map h-full w-full"
      role="region"
      aria-label="Map of technicians on shift"
    />
  );
}
