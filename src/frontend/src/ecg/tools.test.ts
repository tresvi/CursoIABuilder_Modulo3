import { describe, it, expect } from 'vitest';
import { crop, fullWindow, measure, sampleRateHz, zoomTo } from './tools';
import type { EcgSignal } from './types';

const signal: EcgSignal = {
  time: [0, 1, 2, 3, 4, 5],
  value: [0, 10, 20, 30, 40, 50],
};

describe('tools', () => {
  it('fullWindow devuelve el rango completo (para restablecer zoom, AC-08)', () => {
    expect(fullWindow(signal)).toEqual({ from: 0, to: 5 });
  });

  it('zoomTo recorta a los límites de la señal', () => {
    expect(zoomTo(signal, -2, 3)).toEqual({ from: 0, to: 3 });
    expect(zoomTo(signal, 2, 99)).toEqual({ from: 2, to: 5 });
  });

  it('measure devuelve diferencias de tiempo y amplitud (AC-10)', () => {
    const { dt, dv } = measure({ t: 1, v: 10 }, { t: 3, v: 30 });
    expect(dt).toBe(2);
    expect(dv).toBe(20);
  });

  it('crop genera una nueva señal acotada sin mutar la original (AC-11)', () => {
    const c = crop(signal, 1.5, 3.5);
    expect(c.time).toEqual([2, 3]);
    expect(c.value).toEqual([20, 30]);
    // la señal original no cambió
    expect(signal.time).toHaveLength(6);
  });

  it('sampleRateHz estima la frecuencia de muestreo', () => {
    expect(sampleRateHz(signal)).toBeCloseTo(1, 6); // 1 muestra por segundo
    const fast: EcgSignal = { time: [0, 0.004, 0.008, 0.012], value: [0, 0, 0, 0] };
    expect(sampleRateHz(fast)).toBeCloseTo(250, 3);
  });
});
