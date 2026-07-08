import { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import * as api from './api/client';
import { EcgChart } from './ecg/EcgChart';
import { parseEcgCsv, SignalFormatError } from './ecg/parseEcgCsv';
import { computeMetrics } from './ecg/metrics';
import { addMarker, editMarkerLabel, removeMarker } from './ecg/markers';
import { crop, fullWindow, measure, sampleRateHz, zoomTo } from './ecg/tools';
import type { EcgSignal, FilterSpec, Marker, TimeWindow } from './ecg/types';
import { AuthPanel } from './components/AuthPanel';
import { FilterPanel } from './components/FilterPanel';
import { MetricsPanel } from './components/MetricsPanel';
import { MarkersPanel } from './components/MarkersPanel';

type Mode = 'mark' | 'ruler' | 'crop';

export default function App() {
  const [authed, setAuthed] = useState(() => !!api.loadToken());

  const [original, setOriginal] = useState<EcgSignal | null>(null);
  const [signal, setSignal] = useState<EcgSignal | null>(null);
  const [win, setWin] = useState<TimeWindow>({ from: 0, to: 0 });
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [mode, setMode] = useState<Mode>('mark');
  const [rulerPoints, setRulerPoints] = useState<{ t: number; v: number }[]>([]);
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
    setRulerPoints([]);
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

  function onPick(t: number, v: number) {
    if (!signal) return;
    if (mode === 'mark') {
      setMarkers((m) => addMarker(m, t));
      setDirty(true);
    } else {
      // regla y recorte usan hasta dos puntos
      setRulerPoints((pts) => (pts.length >= 2 ? [{ t, v }] : [...pts, { t, v }]));
    }
  }

  function doCrop() {
    if (!signal || rulerPoints.length < 2) return;
    const cropped = crop(signal, rulerPoints[0].t, rulerPoints[1].t);
    setSignal(cropped);
    setWin(fullWindow(cropped));
    setRulerPoints([]);
    setDirty(true);
    setStatus(`Recorte aplicado: ${cropped.time.length} muestras.`);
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

  const rulerMeasure = rulerPoints.length === 2 ? measure(rulerPoints[0], rulerPoints[1]) : null;

  if (!authed) {
    return (
      <div className="app auth-screen">
        <h1>ECGViewer</h1>
        <AuthPanel onAuth={() => setAuthed(true)} />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>ECGViewer</h1>
        <div className="spacer" />
        {dirty && <span className="dirty-badge">● cambios sin guardar</span>}
        <button
          onClick={async () => {
            await api.logout();
            setAuthed(false);
          }}
        >
          Salir
        </button>
      </header>

      <div className="toolbar">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx"
          style={{ display: 'none' }}
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <button onClick={() => fileRef.current?.click()}>Cargar CSV/XLSX</button>
        <button onClick={() => signal && setWin(fullWindow(signal))} disabled={!signal}>
          Restablecer zoom
        </button>
        <label className="check">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
          Rejilla ECG
        </label>
        <div className="modes">
          <ModeButton mode={mode} value="mark" set={setMode} label="Marcar" />
          <ModeButton mode={mode} value="ruler" set={setMode} label="Regla" />
          <ModeButton mode={mode} value="crop" set={setMode} label="Recorte" />
        </div>
        {mode === 'crop' && (
          <button onClick={doCrop} disabled={rulerPoints.length < 2}>
            Aplicar recorte
          </button>
        )}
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
                rulerPoints={rulerPoints}
                onPickTime={onPick}
              />
              <ZoomBar signal={signal} window={win} onZoom={setWin} />
              {(mode === 'ruler' || mode === 'crop') && rulerMeasure && (
                <p className="ruler-readout">
                  Δt = {rulerMeasure.dt.toFixed(3)} s · Δamplitud = {rulerMeasure.dv.toFixed(3)} mV
                </p>
              )}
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
    </div>
  );
}

function ModeButton({
  mode,
  value,
  set,
  label,
}: {
  mode: Mode;
  value: Mode;
  set: (m: Mode) => void;
  label: string;
}) {
  return (
    <button className={mode === value ? 'active' : ''} onClick={() => set(value)}>
      {label}
    </button>
  );
}

/** Control de zoom por rango sobre el eje temporal. */
function ZoomBar({
  signal,
  window,
  onZoom,
}: {
  signal: EcgSignal;
  window: TimeWindow;
  onZoom: (w: TimeWindow) => void;
}) {
  const full = fullWindow(signal);
  const step = (full.to - full.from) / 1000 || 0.001;
  return (
    <div className="zoombar">
      <label>
        Desde
        <input
          type="range"
          min={full.from}
          max={full.to}
          step={step}
          value={window.from}
          onChange={(e) => onZoom(zoomTo(signal, Number(e.target.value), window.to))}
        />
      </label>
      <label>
        Hasta
        <input
          type="range"
          min={full.from}
          max={full.to}
          step={step}
          value={window.to}
          onChange={(e) => onZoom(zoomTo(signal, window.from, Number(e.target.value)))}
        />
      </label>
      <span className="range-readout">
        [{window.from.toFixed(2)}, {window.to.toFixed(2)}] s
      </span>
    </div>
  );
}
