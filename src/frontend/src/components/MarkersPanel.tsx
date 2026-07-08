import type { Marker } from '../ecg/types';

interface Props {
  markers: Marker[];
  onEdit: (id: string, label: string) => void;
  onRemove: (id: string) => void;
}

/** Lista de marcadores con edición de etiqueta y borrado (RF-04, RF-05). */
export function MarkersPanel({ markers, onEdit, onRemove }: Props) {
  return (
    <div className="panel">
      <h3>Marcadores ({markers.length})</h3>
      {markers.length === 0 && <p className="hint">Hacé clic en el gráfico para marcar un evento.</p>}
      <ul className="markers-list">
        {markers.map((m) => (
          <li key={m.id}>
            <span className="marker-time">{m.t.toFixed(3)} s</span>
            <input
              type="text"
              value={m.label}
              placeholder="etiqueta…"
              onChange={(e) => onEdit(m.id, e.target.value)}
              aria-label={`Etiqueta del marcador en ${m.t.toFixed(3)} s`}
            />
            <button onClick={() => onRemove(m.id)} aria-label="Eliminar marcador">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
