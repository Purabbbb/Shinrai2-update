import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Crosshair, MapPin, Minus, Plus } from 'lucide-react';
import type { Coordinates } from '../types/complaints';

const FARIDABAD = { latitude: 28.4089, longitude: 77.3178 };
const TILE_SIZE = 256;
function project(point: Coordinates, zoom: number) {
  const size = TILE_SIZE * 2 ** zoom;
  const latitude = Math.max(-85.0511, Math.min(85.0511, point.latitude)) * Math.PI / 180;
  return { x: (point.longitude + 180) / 360 * size, y: (1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2 * size };
}
function unproject(x: number, y: number, zoom: number): Coordinates {
  const size = TILE_SIZE * 2 ** zoom;
  const normalizedX = ((x % size) + size) % size;
  const n = Math.PI * (1 - 2 * Math.max(0, Math.min(size, y)) / size);
  return { latitude: Math.atan(Math.sinh(n)) * 180 / Math.PI, longitude: normalizedX / size * 360 - 180 };
}

/** Small OSM picker with a stable coordinate interface; replaceable by Leaflet later. */
export interface IssueMarker extends Coordinates { id: string; category: string | null; priority: string | null; status: string }
export function LocationMap({ value, onSelect, disabled = false, markers, density = false, onMarker, initialZoom = 15 }: { value?: Coordinates; onSelect?: (point: Coordinates) => void; disabled?: boolean; markers?: IssueMarker[]; density?: boolean; onMarker?: (id: string) => void; initialZoom?: number }) {
  const helpId = useId();
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 600, height: 300 });
  const [center, setCenter] = useState<Coordinates>(value || FARIDABAD);
  const [zoom, setZoom] = useState(initialZoom);
  const [tileError, setTileError] = useState(false);
  const drag = useRef<{ x: number; y: number; center: Coordinates; moved: boolean } | null>(null);
  useEffect(() => {
    if (value) { setCenter(value); if (markers) setZoom(14); }
  }, [value?.latitude, value?.longitude]);
  useEffect(() => {
    if (!container.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height }); });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { setTileError(false); }, [zoom]);

  const world = project(center, zoom);
  const left = world.x - size.width / 2;
  const top = world.y - size.height / 2;
  const tiles = [];
  for (let x = Math.floor(left / TILE_SIZE); x <= Math.floor((left + size.width) / TILE_SIZE); x++) {
    for (let y = Math.floor(top / TILE_SIZE); y <= Math.floor((top + size.height) / TILE_SIZE); y++) {
      if (y < 0 || y >= 2 ** zoom) continue;
      const tileX = ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom;
      tiles.push({ key: `${zoom}/${x}/${y}`, url: `https://tile.openstreetmap.org/${zoom}/${tileX}/${y}.png`, x: x * TILE_SIZE - left, y: y * TILE_SIZE - top });
    }
  }
  const pin = value ? project(value, zoom) : null;
  const groups = new Map<string, { x: number; y: number; members: IssueMarker[] }>();
  for (const marker of markers || []) {
    const position = project(marker, zoom); const x = position.x - left, y = position.y - top;
    if (x < -50 || x > size.width + 50 || y < -50 || y > size.height + 50) continue;
    const key = density || zoom < 16 ? `${Math.floor(x / 48)}:${Math.floor(y / 48)}` : marker.id;
    const group = groups.get(key) || { x, y, members: [] }; group.members.push(marker); groups.set(key, group);
  }
  function select(point: Coordinates) {
    if (!disabled) onSelect?.({ latitude: Number(point.latitude.toFixed(6)), longitude: Number(point.longitude.toFixed(6)) });
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, center, moved: false };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x; const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 5) start.moved = true;
    if (start.moved) { const initial = project(start.center, zoom); setCenter(unproject(initial.x - dx, initial.y - dy, zoom)); }
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    if (!drag.current.moved) {
      const rect = event.currentTarget.getBoundingClientRect();
      select(unproject(left + event.clientX - rect.left, top + event.clientY - rect.top, zoom));
    }
    drag.current = null;
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || event.target !== event.currentTarget) return;
    const offsets: Record<string, [number, number]> = { ArrowUp: [0, -60], ArrowDown: [0, 60], ArrowLeft: [-60, 0], ArrowRight: [60, 0] };
    if (offsets[event.key]) { event.preventDefault(); const [dx, dy] = offsets[event.key]; setCenter(unproject(world.x + dx, world.y + dy, zoom)); }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(center); }
  }
  return <div className="location-map-wrap">
    <div ref={container} className="location-map" role="application" aria-label={markers ? 'Community issue map' : onSelect ? 'Choose issue location on map' : 'Complaint location map'} aria-describedby={helpId} tabIndex={disabled ? -1 : 0}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onKeyDown={keyboard}>
      <div className="map-tiles" aria-hidden="true">{tiles.map(tile => <img key={tile.key} src={tile.url} style={{ left: tile.x, top: tile.y }} width={256} height={256} alt="" draggable={false} onError={event => { event.currentTarget.style.visibility = 'hidden'; setTileError(true); }} onLoad={event => { event.currentTarget.style.visibility = 'visible'; }} />)}</div>
      <span className="map-crosshair" aria-hidden="true"><Crosshair size={22} /></span>
      {pin && !markers && <span className="selected-map-pin" aria-hidden="true" style={{ left: pin.x - left, top: pin.y - top }}><MapPin size={32} fill="currentColor" stroke="var(--paper)" /></span>}
      {[...groups].map(([key, group]) => <button type="button" key={key} className={`issue-map-marker ${density ? 'density-marker' : ''} ${group.members[0]?.status === 'RESOLVED' ? 'resolved' : group.members[0]?.priority?.toLowerCase() || 'unrated'}`} style={{ left: group.x, top: group.y, ...(density ? { width: Math.min(95, 28 + group.members.length * 9), height: Math.min(95, 28 + group.members.length * 9) } : {}) }} aria-label={group.members.length > 1 ? `${group.members.length} issues in this area` : `${group.members[0]!.id}: ${group.members[0]!.category || 'Uncategorized'}`} onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onClick={() => {
        if (group.members.length > 1 && zoom < 19) { setCenter(group.members[0]!); setZoom(Math.min(19, zoom + 2)); } else onMarker?.(group.members[0]!.id);
      }}>{group.members.length > 1 || density ? group.members.length : <MapPin size={16} />}</button>)}
      <div className="map-zoom" onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}><button type="button" disabled={disabled || zoom >= 19} aria-label="Zoom in" onClick={() => setZoom(Math.min(19, zoom + 1))}><Plus size={17} /></button><button type="button" disabled={disabled || zoom <= 3} aria-label="Zoom out" onClick={() => setZoom(Math.max(3, zoom - 1))}><Minus size={17} /></button></div>
      {onSelect && <button type="button" className="map-select-center" disabled={disabled} onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onClick={() => select(center)}><MapPin size={14} />Use map center</button>}
      <div className="map-attribution" onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
    </div>
    <p id={helpId} className="map-caption">{tileError ? markers ? 'Base-map tiles are unavailable. Saved markers, filters and the issue list still work.' : 'Map tiles are unavailable. GPS and coordinate entry still work.' : markers ? 'Select a marker to inspect an issue. Clusters zoom in. Drag or use arrow keys to pan.' : onSelect ? 'Click to place a pin. Drag to move. Keyboard: arrows to pan, Enter to select.' : 'Drag or zoom to explore the reported location.'}</p>
  </div>;
}
