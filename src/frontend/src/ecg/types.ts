/** Señal ECG de un solo canal: pares (tiempo en s, amplitud en mV) en orden temporal. */
export interface EcgSignal {
  time: number[];
  value: number[];
}

/** Marcador de evento anclado a un instante del eje temporal (RF-03). */
export interface Marker {
  id: string;
  /** Instante en segundos al que está anclado. */
  t: number;
  label: string;
}

/** Rango temporal visible `[from, to]` en segundos tras pan/zoom. */
export interface TimeWindow {
  from: number;
  to: number;
}

/** Métricas cardíacas calculadas sobre la ventana visible (RF-14). */
export interface Metrics {
  bpm: number | null;
  sdnn: number | null;
  rmssd: number | null;
  pnn50: number | null;
  beats: number;
}

export type FilterKind = 'lowpass' | 'highpass' | 'bandpass' | 'notch';

export interface FilterSpec {
  kind: FilterKind;
  lowHz?: number;
  highHz?: number;
}
