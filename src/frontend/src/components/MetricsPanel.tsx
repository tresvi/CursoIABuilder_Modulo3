import type { Metrics } from '../ecg/types';

function fmt(x: number | null, digits = 1, unit = ''): string {
  return x === null ? '—' : `${x.toFixed(digits)}${unit}`;
}

/** Panel de métricas cardíacas sobre la ventana visible (RF-14). */
export function MetricsPanel({ metrics }: { metrics: Metrics }) {
  return (
    <div className="panel">
      <h3>Métricas (ventana visible)</h3>
      <dl className="metrics-grid">
        <dt>BPM</dt>
        <dd>{fmt(metrics.bpm, 0)}</dd>
        <dt>SDNN</dt>
        <dd>{fmt(metrics.sdnn, 1, ' ms')}</dd>
        <dt>RMSSD</dt>
        <dd>{fmt(metrics.rmssd, 1, ' ms')}</dd>
        <dt>pNN50</dt>
        <dd>{fmt(metrics.pnn50, 1, ' %')}</dd>
        <dt>Latidos</dt>
        <dd>{metrics.beats}</dd>
      </dl>
    </div>
  );
}
