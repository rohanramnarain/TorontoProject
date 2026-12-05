import { useEffect, useRef, useState } from 'react';
import type { FeatureCollection, MultiPolygon } from 'geojson';
import { ArrowUpRight } from 'lucide-react';
import { fetchAsset } from './core/fetch-asset';
import type { MapBoundary } from './core/manifest';
import type { MapPoint } from './core/query-result';

export function ResultMap({ points, boundary, resultCount }: { points: MapPoint[]; boundary?: MapBoundary; resultCount: number }) {
  const element = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'points-only'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    let remove: (() => void) | undefined;
    async function draw() {
      try {
        const [leaflet] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
        if (controller.signal.aborted || !element.current) return;
        const map = leaflet.map(element.current, {
          attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.5,
        });
        remove = () => map.remove();
        const positions = points.map(({ latitude, longitude }) => leaflet.latLng(latitude, longitude));
        map.fitBounds(leaflet.latLngBounds(positions), { padding: [28, 28], maxZoom: 15 });

        const markers = leaflet.layerGroup().addTo(map);
        for (const [index, point] of points.entries()) {
          const label = document.createElement('span');
          label.textContent = point.label;
          leaflet.circleMarker(positions[index], {
            radius: 5, color: '#fff', weight: 1.5, fillColor: '#0e634c', fillOpacity: 0.92,
          }).bindTooltip(label).addTo(markers);
        }
        setStatus('ready');
        if (!boundary) return;

        try {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
          const bytes = await fetchAsset(boundary, signal);
          if (controller.signal.aborted) return;
          const geography: FeatureCollection<MultiPolygon> = JSON.parse(new TextDecoder().decode(bytes));
          leaflet.geoJSON(geography, {
            interactive: false,
            style: { color: '#77968b', weight: 1, fillColor: '#e3eee5', fillOpacity: 0.85 },
          }).addTo(map).bringToBack();
        } catch {
          if (!controller.signal.aborted) setStatus('points-only');
        }
      } catch {
        remove?.();
        remove = undefined;
        if (!controller.signal.aborted) setStatus('error');
      }
    }
    void draw();
    return () => { controller.abort(); remove?.(); };
  }, [points, boundary]);

  return (
    <div className="result-visual">
      {status === 'loading' && <p role="status">Loading the local map…</p>}
      {status === 'error' && <p role="alert">The map could not load. The result table and CSV are still available.</p>}
      {status === 'points-only' && <p role="status">Neighbourhood boundaries are unavailable. Record locations are still shown.</p>}
      <div ref={element} className="result-map" role="region" aria-label="Map of query results" hidden={status === 'error'} />
      {status !== 'error' && (
        <div className="map-caption">
          <span>{points.length} of {resultCount} returned records have map coordinates.</span>
          {boundary && status === 'ready' && (
            <a className="source-link" href={boundary.portalUrl}>{boundary.label} source <ArrowUpRight size={14} aria-hidden="true" /></a>
          )}
        </div>
      )}
    </div>
  );
}
