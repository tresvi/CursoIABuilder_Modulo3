import type { Marker } from './types';

let counter = 0;
function nextId(): string {
  counter += 1;
  return `m${Date.now().toString(36)}-${counter}`;
}

/** Crea un marcador anclado al instante t (RF-03, AC-05). No muta la lista recibida. */
export function addMarker(markers: Marker[], t: number, label = ''): Marker[] {
  return [...markers, { id: nextId(), t, label }].sort((a, b) => a.t - b.t);
}

/** Edita la etiqueta de un marcador existente (RF-04, AC-06). No muta la lista recibida. */
export function editMarkerLabel(markers: Marker[], id: string, label: string): Marker[] {
  return markers.map((m) => (m.id === id ? { ...m, label } : m));
}

/** Elimina un marcador por id (RF-05, AC-07). No muta la lista recibida. */
export function removeMarker(markers: Marker[], id: string): Marker[] {
  return markers.filter((m) => m.id !== id);
}
