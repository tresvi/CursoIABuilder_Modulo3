import type { EcgSignal, TimeWindow } from './types';

/** Ventana temporal completa de la señal (para restablecer el zoom — AC-08). */
export function fullWindow(signal: EcgSignal): TimeWindow {
  if (signal.time.length === 0) return { from: 0, to: 0 };
  return { from: signal.time[0], to: signal.time[signal.time.length - 1] };
}

/** Aplica zoom sobre un sub-rango, recortado a los límites de la señal (RF-06). */
export function zoomTo(signal: EcgSignal, from: number, to: number): TimeWindow {
  const full = fullWindow(signal);
  const lo = Math.max(full.from, Math.min(from, to));
  const hi = Math.min(full.to, Math.max(from, to));
  return { from: lo, to: hi };
}

/** Diferencia de tiempo (s) y de amplitud (mV) entre dos puntos, para la regla (RF-08, AC-10). */
export function measure(
  a: { t: number; v: number },
  b: { t: number; v: number },
): { dt: number; dv: number } {
  return { dt: Math.abs(b.t - a.t), dv: Math.abs(b.v - a.v) };
}

/**
 * Recorta la señal al rango [from, to] devolviendo una NUEVA señal, sin alterar la original
 * (RF-09, AC-11). La señal de entrada no se modifica.
 */
export function crop(signal: EcgSignal, from: number, to: number): EcgSignal {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const time: number[] = [];
  const value: number[] = [];
  for (let i = 0; i < signal.time.length; i++) {
    if (signal.time[i] >= lo && signal.time[i] <= hi) {
      time.push(signal.time[i]);
      value.push(signal.value[i]);
    }
  }
  return { time, value };
}

/** Frecuencia de muestreo estimada (Hz) a partir del paso temporal medio. */
export function sampleRateHz(signal: EcgSignal): number {
  if (signal.time.length < 2) return 0;
  const span = signal.time[signal.time.length - 1] - signal.time[0];
  if (span <= 0) return 0;
  return (signal.time.length - 1) / span;
}
