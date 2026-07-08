import { describe, it, expect } from 'vitest';
import { computeMetrics, detectRPeaks } from './metrics';
import type { EcgSignal } from './types';

/** ECG sintético: picos R nítidos (amplitud 1) cada `rrSec` sobre línea de base ~0. */
function syntheticEcg(durationSec: number, fs: number, rrSec: number, firstBeat = 0.5): EcgSignal {
  const n = Math.round(durationSec * fs);
  const time: number[] = [];
  const value: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    time.push(t);
    // pequeña ondulación de base + pico agudo en cada latido
    let v = 0.02 * Math.sin(2 * Math.PI * 0.3 * t);
    const phase = (t - firstBeat) % rrSec;
    if (Math.abs(phase) < 0.5 / fs || Math.abs(phase - rrSec) < 0.5 / fs) v += 1.0;
    value.push(v);
  }
  return { time, value };
}

describe('detectRPeaks / computeMetrics', () => {
  const fs = 250;
  const ecg = syntheticEcg(10, fs, 1.0); // 60 bpm, 10 latidos

  it('detecta un pico por latido en la ventana completa', () => {
    const peaks = detectRPeaks(ecg, { from: 0, to: 10 });
    expect(peaks.length).toBeGreaterThanOrEqual(9);
    expect(peaks.length).toBeLessThanOrEqual(10);
  });

  it('calcula ~60 bpm para RR de 1 s', () => {
    const m = computeMetrics(ecg, { from: 0, to: 10 });
    expect(m.bpm).not.toBeNull();
    expect(m.bpm!).toBeGreaterThan(58);
    expect(m.bpm!).toBeLessThan(62);
  });

  it('para ritmo perfectamente regular, SDNN/RMSSD/pNN50 ≈ 0', () => {
    const m = computeMetrics(ecg, { from: 0, to: 10 });
    expect(m.sdnn!).toBeLessThan(1);
    expect(m.rmssd!).toBeLessThan(1);
    expect(m.pnn50!).toBe(0);
  });

  it('calcula SOLO sobre la ventana visible (AC-16)', () => {
    const full = computeMetrics(ecg, { from: 0, to: 10 });
    const sub = computeMetrics(ecg, { from: 2.0, to: 5.0 });
    // La ventana [2,5] contiene menos latidos que el archivo completo.
    expect(sub.beats).toBeLessThan(full.beats);
    expect(sub.beats).toBeGreaterThanOrEqual(2);
    expect(sub.bpm!).toBeGreaterThan(58);
    expect(sub.bpm!).toBeLessThan(62);
  });

  it('recalcula al cambiar el rango (AC-17)', () => {
    const a = computeMetrics(ecg, { from: 0, to: 5 });
    const b = computeMetrics(ecg, { from: 0, to: 10 });
    expect(b.beats).toBeGreaterThan(a.beats);
  });

  it('devuelve null sin latidos suficientes', () => {
    const flat: EcgSignal = { time: [0, 1, 2], value: [0, 0, 0] };
    const m = computeMetrics(flat, { from: 0, to: 2 });
    expect(m.bpm).toBeNull();
  });
});
