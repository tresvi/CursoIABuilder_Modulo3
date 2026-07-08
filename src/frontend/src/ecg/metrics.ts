import type { EcgSignal, Metrics, TimeWindow } from './types';

/**
 * Detecta los picos R dentro de la ventana visible usando un umbral adaptativo
 * (media + k·desvío) y un período refractario mínimo entre latidos.
 * Devuelve los instantes (en segundos) de cada pico.
 */
export function detectRPeaks(
  signal: EcgSignal,
  window: TimeWindow,
  opts: { refractoryMs?: number; k?: number } = {},
): number[] {
  const refractory = (opts.refractoryMs ?? 200) / 1000; // s (RR mínimo fisiológico ≈ 300 bpm)
  const k = opts.k ?? 2;

  const idx: number[] = [];
  for (let i = 0; i < signal.time.length; i++) {
    if (signal.time[i] >= window.from && signal.time[i] <= window.to) idx.push(i);
  }
  if (idx.length < 3) return [];

  let mean = 0;
  for (const i of idx) mean += signal.value[i];
  mean /= idx.length;
  let variance = 0;
  for (const i of idx) variance += (signal.value[i] - mean) ** 2;
  const std = Math.sqrt(variance / idx.length);
  const threshold = mean + k * std;

  const peaks: number[] = [];
  let lastPeakT = -Infinity;
  for (let p = 1; p < idx.length - 1; p++) {
    const i = idx[p];
    const v = signal.value[i];
    const isLocalMax = v > signal.value[idx[p - 1]] && v >= signal.value[idx[p + 1]];
    if (v >= threshold && isLocalMax && signal.time[i] - lastPeakT >= refractory) {
      peaks.push(signal.time[i]);
      lastPeakT = signal.time[i];
    }
  }
  return peaks;
}

/** Intervalos RR (en milisegundos) entre picos R consecutivos. */
export function rrIntervalsMs(peakTimes: number[]): number[] {
  const rr: number[] = [];
  for (let i = 1; i < peakTimes.length; i++) rr.push((peakTimes[i] - peakTimes[i - 1]) * 1000);
  return rr;
}

/**
 * Calcula BPM, SDNN, RMSSD y pNN50 SOLO sobre la ventana visible (RF-14, AC-16).
 * Devuelve null en cada métrica cuando no hay suficientes latidos para calcularla.
 */
export function computeMetrics(signal: EcgSignal, window: TimeWindow): Metrics {
  const peaks = detectRPeaks(signal, window);
  const rr = rrIntervalsMs(peaks);
  const beats = peaks.length;

  if (rr.length < 1) {
    return { bpm: null, sdnn: null, rmssd: null, pnn50: null, beats };
  }

  const meanRr = mean(rr);
  const bpm = 60000 / meanRr;

  // SDNN y RMSSD requieren al menos 2 y 2 intervalos respectivamente.
  const sdnn = rr.length >= 2 ? std(rr) : null;

  let rmssd: number | null = null;
  let pnn50: number | null = null;
  if (rr.length >= 2) {
    const diffs: number[] = [];
    for (let i = 1; i < rr.length; i++) diffs.push(rr[i] - rr[i - 1]);
    rmssd = Math.sqrt(mean(diffs.map((d) => d * d)));
    const over50 = diffs.filter((d) => Math.abs(d) > 50).length;
    pnn50 = (over50 / diffs.length) * 100;
  }

  return { bpm, sdnn, rmssd, pnn50, beats };
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function std(xs: number[]): number {
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
  return Math.sqrt(v);
}
