import { describe, it, expect } from 'vitest';
import { addMarker, editMarkerLabel, removeMarker } from './markers';
import type { Marker } from './types';

describe('markers', () => {
  it('agrega un marcador anclado a un instante (AC-05)', () => {
    const out = addMarker([], 1.5, 'artefacto');
    expect(out).toHaveLength(1);
    expect(out[0].t).toBe(1.5);
    expect(out[0].label).toBe('artefacto');
  });

  it('mantiene los marcadores ordenados por tiempo', () => {
    let m: Marker[] = [];
    m = addMarker(m, 3);
    m = addMarker(m, 1);
    m = addMarker(m, 2);
    expect(m.map((x) => x.t)).toEqual([1, 2, 3]);
  });

  it('edita la etiqueta de un marcador (AC-06)', () => {
    const m = addMarker([], 1, 'viejo');
    const edited = editMarkerLabel(m, m[0].id, 'nuevo');
    expect(edited[0].label).toBe('nuevo');
  });

  it('elimina un marcador (AC-07)', () => {
    const m = addMarker([], 1, 'x');
    const removed = removeMarker(m, m[0].id);
    expect(removed).toHaveLength(0);
  });

  it('no muta la lista original (inmutabilidad)', () => {
    const original = addMarker([], 1);
    const after = addMarker(original, 2);
    expect(original).toHaveLength(1);
    expect(after).toHaveLength(2);
  });
});
