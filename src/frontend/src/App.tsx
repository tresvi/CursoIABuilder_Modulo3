import { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import * as api from './api/client';
import { EcgChart, type ChartMode } from './ecg/EcgChart';
import { parseEcgCsv, SignalFormatError } from './ecg/parseEcgCsv';
import { computeMetrics } from './ecg/metrics';
import { addMarker, editMarkerLabel, removeMarker } from './ecg/markers';
import { crop, fullWindow, sampleRateHz, zoomTo } from './ecg/tools';
import type { EcgSignal, FilterSpec, Marker, TimeWindow } from './ecg/types';
import { FilterPanel } from './components/FilterPanel';
import { MetricsPanel } from './components/MetricsPanel';
import { MarkersPanel } from './components/MarkersPanel';

export default function App() {
  const [original, setOriginal] = useState<EcgSignal | null>(null);
  const [signal, setSignal] = useState<EcgSignal | null>(null);
  const [win, setWin] = useState<TimeWindow>({ from: 0, to: 0 });
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [paperSpeed, setPaperSpeed] = useState(25); // mm/s (grilla ECG del eje X)
  const [mode, setMode] = useState<ChartMode>('mark');
  const [pendingCrop, setPendingCrop] = useState<{ from: number; to: number } | null>(null);
  const [pendingMarker, setPendingMarker] = useState<{ t: number } | null>(null);
  const [markerText, setMarkerText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Guardia de cambios sin guardar (RNF-07/08, AC-27/28).
  useEffect(() => {
    function beforeUnload(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    }
    globalThis.addEventListener('beforeunload', beforeUnload);
    return () => globalThis.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const metrics = useMemo(
    () =>
      signal
        ? computeMetrics(signal, win)
        : { bpm: null, sdnn: null, rmssd: null, pnn50: null, beats: 0 },
    [signal, win],
  );

  function loadSignal(sig: EcgSignal) {
    setOriginal(sig);
    setSignal(sig);
    setWin(fullWindow(sig));
    setMarkers([]);
    setDirty(false);
    setError(null);
    setStatus(`Señal cargada: ${sig.time.length} muestras.`);
  }

  async function onFile(file: File) {
    setError(null);
    try {
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        loadSignal(await api.importXlsx(file));
      } else {
        loadSignal(parseEcgCsv(await file.text()));
      }
    } catch (err) {
      if (err instanceof SignalFormatError || err instanceof Error) setError(err.message);
      setSignal(null);
    }
  }

  // El texto del marcador se pide en un diálogo aparte; no se coloca hasta confirmar.
  function handleMark(t: number) {
    setMarkerText('');
    setPendingMarker({ t });
  }

  function confirmMarker() {
    if (!pendingMarker) return;
    setMarkers((m) => addMarker(m, pendingMarker.t, markerText.trim()));
    setDirty(true);
    setPendingMarker(null);
  }

  function cancelMarker() {
    setPendingMarker(null);
  }

  function handlePan(deltaSeconds: number) {
    if (!signal) return;
    const full = fullWindow(signal);
    setWin((w) => {
      const span = w.to - w.from;
      let from = w.from + deltaSeconds;
      let to = w.to + deltaSeconds;
      if (from < full.from) {
        from = full.from;
        to = full.from + span;
      }
      if (to > full.to) {
        to = full.to;
        from = full.to - span;
      }
      return { from, to };
    });
  }

  function handleZoom(from: number, to: number) {
    if (!signal) return;
    setWin(zoomTo(signal, from, to));
  }

  // El recorte NO se aplica de inmediato: se deja pendiente y se pide confirmación (AC-11).
  function handleCrop(from: number, to: number) {
    if (!signal) return;
    setPendingCrop({ from, to });
  }

  function confirmCrop() {
    if (!signal || !pendingCrop) return;
    const cropped = crop(signal, pendingCrop.from, pendingCrop.to);
    setPendingCrop(null);
    if (cropped.time.length === 0) {
      setError('El rango seleccionado no contiene muestras.');
      return;
    }
    setSignal(cropped);
    setWin(fullWindow(cropped));
    setDirty(true);
    setStatus(`Recorte aplicado: ${cropped.time.length} muestras.`);
  }

  function cancelCrop() {
    setPendingCrop(null);
    setStatus('Recorte cancelado. La señal no se modificó.');
  }

  async function applyFilter(spec: FilterSpec) {
    if (!signal) return;
    setError(null);
    try {
      const fs = sampleRateHz(signal);
      const filtered = await api.applyFilter(signal.value, fs, spec);
      setSignal({ time: signal.time, value: filtered });
      setDirty(true);
      setStatus(`Filtro ${spec.kind} aplicado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar el filtro.');
    }
  }

  function revertSignal() {
    if (!original) return;
    setSignal(original);
    setWin(fullWindow(original));
    setStatus('Señal revertida a la original.');
  }

  async function save() {
    if (!signal) return;
    try {
      const name = prompt('Nombre del estudio:', 'Estudio ECG') ?? 'Estudio ECG';
      await api.saveStudy(name, { signal, markers });
      setDirty(false);
      setStatus('Cambios guardados.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  }

  async function exportXlsx() {
    if (!signal) return;
    const blob = await api.exportXlsx(signal);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ecg.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>ECGViewer</h1>
        <div className="spacer" />
        {dirty && <span className="dirty-badge">● cambios sin guardar</span>}
      </header>

      <div className="toolbar">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            // Permite volver a cargar el mismo archivo (el onChange no dispara si el value no cambia).
            e.target.value = '';
          }}
        />
        <button onClick={() => fileRef.current?.click()}>Cargar CSV/XLSX</button>
        <button onClick={() => signal && setWin(fullWindow(signal))} disabled={!signal}>
          Restablecer zoom
        </button>
        <label className="check">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
          Rejilla ECG
        </label>
        <label className="check">
          Velocidad
          <select value={paperSpeed} onChange={(e) => setPaperSpeed(Number(e.target.value))}>
            <option value={25}>25 mm/s</option>
            <option value={50}>50 mm/s</option>
          </select>
        </label>
        <div className="modes">
          <ModeButton mode={mode} value="mark" set={setMode} label="Marcar" />
          <ModeButton mode={mode} value="pan" set={setMode} label="Mover" />
          <ModeButton mode={mode} value="zoom" set={setMode} label="Zoom" />
          <ModeButton mode={mode} value="ruler" set={setMode} label="Regla" />
          <ModeButton mode={mode} value="crop" set={setMode} label="Recorte" />
        </div>
        <div className="spacer" />
        <button onClick={save} disabled={!signal}>
          Guardar
        </button>
        <button onClick={exportXlsx} disabled={!signal}>
          Exportar .xlsx
        </button>
      </div>

      {error && <div className="error banner">{error}</div>}
      {status && !error && <div className="status banner">{status}</div>}

      <div className="main">
        <section className="chart-area">
          {signal ? (
            <>
              <EcgChart
                signal={signal}
                window={win}
                markers={markers}
                showGrid={showGrid}
                paperSpeed={paperSpeed}
                mode={mode}
                pendingRange={pendingCrop}
                provisionalMarkT={pendingMarker?.t ?? null}
                onMark={handleMark}
                onPan={handlePan}
                onZoomRange={handleZoom}
                onCropRange={handleCrop}
              />
              <p className="tool-hint">{TOOL_HINTS[mode]}</p>
            </>
          ) : (
            <p className="hint">Cargá un archivo CSV o XLSX de un canal para comenzar.</p>
          )}
        </section>

        <aside className="side">
          <MetricsPanel metrics={metrics} />
          <FilterPanel
            disabled={!signal}
            onApply={applyFilter}
            onRevert={revertSignal}
            canRevert={!!original && signal !== original}
          />
          <MarkersPanel
            markers={markers}
            onEdit={(id, label) => {
              setMarkers((m) => editMarkerLabel(m, id, label));
              setDirty(true);
            }}
            onRemove={(id) => {
              setMarkers((m) => removeMarker(m, id));
              setDirty(true);
            }}
          />
        </aside>
      </div>

      {pendingCrop && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="crop-title">
          <div className="modal">
            <h3 id="crop-title">Confirmar recorte</h3>
            <p>
              Se recortará la señal al rango{' '}
              <strong>
                [{pendingCrop.from.toFixed(3)}, {pendingCrop.to.toFixed(3)}] s
              </strong>
              . Los datos fuera de la selección se descartarán. ¿Aceptás los cambios?
            </p>
            <div className="modal-actions">
              <button onClick={cancelCrop}>Cancelar</button>
              <button className="primary" onClick={confirmCrop}>
                Aceptar recorte
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingMarker && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="marker-title">
          <div className="modal">
            <h3 id="marker-title">Nuevo marcador</h3>
            <p>
              Se colocará un marcador en <strong>{pendingMarker.t.toFixed(3)} s</strong>. Podés
              asociarle un texto (opcional):
            </p>
            <input
              type="text"
              autoFocus
              value={markerText}
              placeholder="Texto del marcador (opcional)…"
              onChange={(e) => setMarkerText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmMarker();
                if (e.key === 'Escape') cancelMarker();
              }}
              aria-label="Texto del marcador"
            />
            <div className="modal-actions">
              <button onClick={cancelMarker}>Cancelar</button>
              <button className="primary" onClick={confirmMarker}>
                Aceptar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const TOOL_HINTS: Record<ChartMode, string> = {
  mark: 'Marcar: hacé clic en el gráfico; se te pedirá el texto del marcador.',
  pan: 'Mover: arrastrá para desplazar el contenido dentro de la ventana (con zoom aplicado).',
  zoom: 'Zoom: arrastrá horizontalmente para acercar ese rango de tiempo.',
  ruler: 'Regla: arrastrá para medir Δt y Δamplitud; al soltar, la medición desaparece.',
  crop: 'Recorte: arrastrá horizontalmente para recortar la señal a ese rango de tiempo.',
};

function ModeButton({
  mode,
  value,
  set,
  label,
}: {
  mode: ChartMode;
  value: ChartMode;
  set: (m: ChartMode) => void;
  label: string;
}) {
  return (
    <button className={mode === value ? 'active' : ''} onClick={() => set(value)}>
      {label}
    </button>
  );
}
