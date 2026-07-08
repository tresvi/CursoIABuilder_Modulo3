import { useState } from 'react';
import type { FilterKind, FilterSpec } from '../ecg/types';

interface Props {
  disabled: boolean;
  onApply: (spec: FilterSpec) => void;
  onRevert: () => void;
  canRevert: boolean;
}

const KINDS: { value: FilterKind; label: string; needsLow: boolean; needsHigh: boolean }[] = [
  { value: 'lowpass', label: 'Pasa bajo', needsLow: false, needsHigh: true },
  { value: 'highpass', label: 'Pasa alto', needsLow: true, needsHigh: false },
  { value: 'bandpass', label: 'Pasa banda', needsLow: true, needsHigh: true },
  { value: 'notch', label: 'Notch', needsLow: true, needsHigh: true },
];

/** Filtrado digital desde la pantalla principal (RF-10) con opción de revertir (RF-11). */
export function FilterPanel({ disabled, onApply, onRevert, canRevert }: Props) {
  const [kind, setKind] = useState<FilterKind>('lowpass');
  const [low, setLow] = useState('0.5');
  const [high, setHigh] = useState('40');

  const meta = KINDS.find((k) => k.value === kind)!;

  function apply() {
    onApply({
      kind,
      lowHz: meta.needsLow ? Number(low) : undefined,
      highHz: meta.needsHigh ? Number(high) : undefined,
    });
  }

  return (
    <div className="panel">
      <h3>Filtro digital</h3>
      <label>
        Tipo
        <select value={kind} onChange={(e) => setKind(e.target.value as FilterKind)}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      {meta.needsLow && (
        <label>
          Corte inferior (Hz)
          <input type="number" value={low} min={0} step="0.1" onChange={(e) => setLow(e.target.value)} />
        </label>
      )}
      {meta.needsHigh && (
        <label>
          Corte superior (Hz)
          <input type="number" value={high} min={0} step="0.1" onChange={(e) => setHigh(e.target.value)} />
        </label>
      )}
      <div className="row">
        <button onClick={apply} disabled={disabled}>
          Aplicar filtro
        </button>
        <button onClick={onRevert} disabled={!canRevert}>
          Revertir a original
        </button>
      </div>
    </div>
  );
}
