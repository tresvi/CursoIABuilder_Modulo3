import { useEffect, useRef, useState } from 'react';
import type { EcgSignal, Marker, TimeWindow } from './types';

export type ChartMode = 'mark' | 'pan' | 'zoom' | 'ruler' | 'crop';

interface Props {
  signal: EcgSignal;
  window: TimeWindow;
  markers: Marker[];
  showGrid: boolean;
  /** Velocidad de papel en mm/s (25 o 50): define los pasos de la grilla en el eje X. */
  paperSpeed?: number;
  mode: ChartMode;
  /** Rango de un recorte pendiente de confirmación: se resalta hasta aceptar/cancelar. */
  pendingRange?: { from: number; to: number } | null;
  /** Instante de un marcador pendiente de confirmación: se muestra una línea provisional. */
  provisionalMarkT?: number | null;
  onMark: (t: number) => void;
  onPan: (deltaSeconds: number) => void;
  onZoomRange: (from: number, to: number) => void;
  onCropRange: (from: number, to: number) => void;
  width?: number;
  height?: number;
}

const PAD = { left: 56, right: 14, top: 14, bottom: 34 };

interface Geom {
  left: number;
  top: number;
  plotW: number;
  plotH: number;
  from: number;
  to: number;
  yMin: number;
  yMax: number;
}

function computeGeom(signal: EcgSignal, win: TimeWindow, width: number, height: number): Geom {
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < signal.time.length; i++) {
    if (signal.time[i] >= win.from && signal.time[i] <= win.to) {
      if (signal.value[i] < yMin) yMin = signal.value[i];
      if (signal.value[i] > yMax) yMax = signal.value[i];
    }
  }
  if (!Number.isFinite(yMin)) {
    yMin = -1;
    yMax = 1;
  }
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const margin = (yMax - yMin) * 0.1;
  return { left: PAD.left, top: PAD.top, plotW, plotH, from: win.from, to: win.to, yMin: yMin - margin, yMax: yMax + margin };
}

const tToX = (g: Geom, t: number) => g.left + ((t - g.from) / (g.to - g.from || 1)) * g.plotW;
const vToY = (g: Geom, v: number) => g.top + (1 - (v - g.yMin) / (g.yMax - g.yMin || 1)) * g.plotH;
const xToT = (g: Geom, px: number) => g.from + ((px - g.left) / (g.plotW || 1)) * (g.to - g.from);
const yToV = (g: Geom, py: number) => g.yMin + (1 - (py - g.top) / (g.plotH || 1)) * (g.yMax - g.yMin);

/** Ticks lineales "redondeados" para un rango. */
function ticks(min: number, max: number, count: number): number[] {
  const span = max - min || 1;
  const step = niceStep(span / count);
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 1e-6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}
function niceStep(raw: number): number {
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const nice = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return nice * mag;
}

/** Múltiplos de `step` dentro de [min, max] — posiciones de la grilla ECG. */
function gridValues(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  const start = Math.ceil(min / step - 1e-9) * step;
  for (let v = start; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

// Grilla de papel ECG: subdivisión 1 mm, división 5 mm. El eje X depende de la velocidad de
// papel (mm/s); el eje Y usa ganancia estándar 10 mm/mV → 0.1 mV por mm.
const MM_PER_SMALL = 1;
const MM_PER_LARGE = 5;
const MV_PER_MM = 0.1; // ganancia 10 mm/mV
const GRID_MIN_PX = 4; // por debajo de esta separación, el nivel no se dibuja
const GRID_MINOR = '#fbe7e7';
const GRID_MAJOR = '#f0c4c4';

const RULER_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 24 24' fill='white' stroke='black' stroke-width='1.5'><rect x='2' y='8' width='20' height='8' rx='1'/><path d='M6 8v3M10 8v4M14 8v3M18 8v4'/></svg>";
const SCISSORS_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8'><circle cx='6' cy='6' r='3' fill='white'/><circle cx='6' cy='18' r='3' fill='white'/><path d='M8.5 8.5L20 18M8.5 15.5L20 6'/></svg>";

function svgCursor(svg: string, hx: number, hy: number): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hx} ${hy}, crosshair`;
}

function cursorFor(mode: ChartMode): string {
  switch (mode) {
    case 'pan':
      return 'grab';
    case 'zoom':
      return 'zoom-in';
    case 'ruler':
      return svgCursor(RULER_SVG, 4, 20);
    case 'crop':
      return svgCursor(SCISSORS_SVG, 4, 4);
    default:
      return 'crosshair';
  }
}

interface Drag {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Gráfico ECG sobre dos canvas superpuestos (RNF-01/02):
 * - base: rejilla, ejes con escala (X en s, Y en mV), traza y marcadores; se repinta solo
 *   al cambiar señal/ventana/marcadores.
 * - overlay: banda/rectángulo de la interacción de arrastre (zoom/regla/recorte); se repinta
 *   en cada movimiento del mouse sin redibujar la traza.
 */
export function EcgChart({
  signal,
  window: win,
  markers,
  showGrid,
  paperSpeed = 25,
  mode,
  pendingRange,
  provisionalMarkT,
  onMark,
  onPan,
  onZoomRange,
  onCropRange,
  width = 900,
  height = 320,
}: Props) {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const geomRef = useRef<Geom>(computeGeom(signal, win, width, height));
  const panRef = useRef<{ lastX: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // --- Canvas base ---
  useEffect(() => {
    const canvas = baseRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = globalThis.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const g = computeGeom(signal, win, width, height);
    geomRef.current = g;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const xTicks = ticks(g.from, g.to, 6);
    const yTicks = ticks(g.yMin, g.yMax, 5);

    // Grilla de papel ECG (subdivisiones finas + divisiones gruesas).
    if (showGrid) {
      const pxPerT = g.plotW / (g.to - g.from || 1);
      const pxPerV = g.plotH / (g.yMax - g.yMin || 1);
      // Pasos en unidades reales: X según velocidad de papel; Y con ganancia estándar.
      const secPerMm = 1 / paperSpeed;
      const xMinor = MM_PER_SMALL * secPerMm;
      const xMajor = MM_PER_LARGE * secPerMm;
      const yMinor = MM_PER_SMALL * MV_PER_MM;
      const yMajor = MM_PER_LARGE * MV_PER_MM;

      const vLine = (t: number) => {
        const x = tToX(g, t);
        ctx.beginPath();
        ctx.moveTo(x, g.top);
        ctx.lineTo(x, g.top + g.plotH);
        ctx.stroke();
      };
      const hLine = (v: number) => {
        const y = vToY(g, v);
        ctx.beginPath();
        ctx.moveTo(g.left, y);
        ctx.lineTo(g.left + g.plotW, y);
        ctx.stroke();
      };

      // Subdivisiones (finas), solo si quedan legibles.
      ctx.strokeStyle = GRID_MINOR;
      ctx.lineWidth = 1;
      if (xMinor * pxPerT >= GRID_MIN_PX) for (const t of gridValues(g.from, g.to, xMinor)) vLine(t);
      if (yMinor * pxPerV >= GRID_MIN_PX) for (const v of gridValues(g.yMin, g.yMax, yMinor)) hLine(v);

      // Divisiones (gruesas), por encima de las finas.
      ctx.strokeStyle = GRID_MAJOR;
      ctx.lineWidth = 1.3;
      if (xMajor * pxPerT >= GRID_MIN_PX) for (const t of gridValues(g.from, g.to, xMajor)) vLine(t);
      if (yMajor * pxPerV >= GRID_MIN_PX) for (const v of gridValues(g.yMin, g.yMax, yMajor)) hLine(v);
    }

    // Ejes + escalas numéricas.
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.strokeRect(g.left, g.top, g.plotW, g.plotH);
    ctx.fillStyle = '#333';
    ctx.font = '11px sans-serif';

    const spanT = g.to - g.from;
    const tDigits = spanT >= 10 ? 1 : spanT >= 1 ? 2 : 3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of xTicks) {
      const x = tToX(g, t);
      if (x < g.left - 1 || x > g.left + g.plotW + 1) continue;
      ctx.fillText(t.toFixed(tDigits), x, g.top + g.plotH + 6);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const v of yTicks) {
      const y = vToY(g, v);
      if (y < g.top - 1 || y > g.top + g.plotH + 1) continue;
      ctx.fillText(v.toFixed(2), g.left - 6, y);
    }
    // Rótulos de eje.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('mV', 6, 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('t (s)', g.left + g.plotW, height - 2);

    // Traza.
    ctx.strokeStyle = '#0b6e4f';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < signal.time.length; i++) {
      const t = signal.time[i];
      if (t < g.from || t > g.to) continue;
      const x = tToX(g, t);
      const y = vToY(g, signal.value[i]);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Marcadores.
    ctx.font = '11px sans-serif';
    for (const m of markers) {
      if (m.t < g.from || m.t > g.to) continue;
      const x = tToX(g, m.t);
      ctx.strokeStyle = '#c0392b';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, g.top);
      ctx.lineTo(x, g.top + g.plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (m.label) {
        ctx.fillStyle = '#c0392b';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(m.label, x + 3, g.top + 2);
      }
    }
  }, [signal, win, markers, showGrid, paperSpeed, width, height]);

  // --- Canvas overlay (interacción de arrastre) ---
  useEffect(() => {
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = globalThis.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const g = geomRef.current;

    // Recorte pendiente de confirmación: se atenúa lo que se descartaría y se resalta
    // (con borde) la región que se conservaría, sin alterar todavía la señal (AC-11).
    if (pendingRange) {
      const pa = Math.min(tToX(g, pendingRange.from), tToX(g, pendingRange.to));
      const pb = Math.max(tToX(g, pendingRange.from), tToX(g, pendingRange.to));
      ctx.fillStyle = 'rgba(20,25,35,0.28)';
      ctx.fillRect(g.left, g.top, g.plotW, g.plotH);
      ctx.clearRect(pa, g.top, pb - pa, g.plotH);
      ctx.strokeStyle = '#c0392b';
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(pa, g.top, pb - pa, g.plotH);
      ctx.setLineDash([]);
    }

    // Marcador pendiente de confirmación: línea provisional en el instante elegido.
    if (provisionalMarkT != null && provisionalMarkT >= g.from && provisionalMarkT <= g.to) {
      const x = tToX(g, provisionalMarkT);
      ctx.strokeStyle = '#e08a2b';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, g.top);
      ctx.lineTo(x, g.top + g.plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (!drag) return;

    const xa = Math.min(drag.x0, drag.x1);
    const xb = Math.max(drag.x0, drag.x1);

    if (mode === 'zoom' || mode === 'crop') {
      // Banda vertical: abarca todo el eje Y, selecciona rango en X.
      ctx.fillStyle = mode === 'zoom' ? 'rgba(11,110,79,0.15)' : 'rgba(192,57,43,0.15)';
      ctx.fillRect(xa, g.top, xb - xa, g.plotH);
      ctx.strokeStyle = mode === 'zoom' ? '#0b6e4f' : '#c0392b';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(xa, g.top, xb - xa, g.plotH);
      ctx.setLineDash([]);
    } else if (mode === 'ruler') {
      // Rectángulo entre inicio y cursor: informa Δt (X) y Δamplitud (Y).
      const ya = Math.min(drag.y0, drag.y1);
      const yb = Math.max(drag.y0, drag.y1);
      ctx.strokeStyle = '#2c3e9e';
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(xa, ya, xb - xa, yb - ya);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(drag.x0, drag.y0);
      ctx.lineTo(drag.x1, drag.y1);
      ctx.strokeStyle = '#2c3e9e';
      ctx.stroke();

      const dt = Math.abs(xToT(g, drag.x1) - xToT(g, drag.x0));
      const dv = Math.abs(yToV(g, drag.y1) - yToV(g, drag.y0));
      const label = `Δt = ${dt.toFixed(3)} s   Δ = ${dv.toFixed(3)} mV`;
      ctx.font = '12px sans-serif';
      const tw = ctx.measureText(label).width;
      let lx = drag.x1 + 8;
      let ly = drag.y1 - 10;
      if (lx + tw + 8 > width) lx = drag.x1 - tw - 16;
      if (ly < g.top + 12) ly = drag.y1 + 18;
      ctx.fillStyle = 'rgba(44,62,158,0.95)';
      ctx.fillRect(lx - 4, ly - 12, tw + 8, 18);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, ly - 3);
    }
  }, [drag, mode, pendingRange, provisionalMarkT, width, height]);

  // --- Mouse ---
  function localPos(e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } {
    const rect = overlayRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (mode === 'mark') return;
    const { x, y } = localPos(e);
    if (mode === 'pan') {
      panRef.current = { lastX: x };
      return;
    }
    setDrag({ x0: x, y0: y, x1: x, y1: y });
  }

  function onMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const { x, y } = localPos(e);
    if (mode === 'pan' && panRef.current) {
      const g = geomRef.current;
      const dx = x - panRef.current.lastX;
      panRef.current.lastX = x;
      // Arrastrar hacia la derecha revela tiempos anteriores: la ventana se corre a la izquierda.
      onPan(-dx * ((g.to - g.from) / (g.plotW || 1)));
      return;
    }
    if (!drag) return;
    setDrag({ ...drag, x1: x, y1: y });
  }

  function finishDrag() {
    panRef.current = null;
    if (!drag) return;
    const g = geomRef.current;
    if (Math.abs(drag.x1 - drag.x0) >= 3 && (mode === 'zoom' || mode === 'crop')) {
      const t0 = xToT(g, Math.min(drag.x0, drag.x1));
      const t1 = xToT(g, Math.max(drag.x0, drag.x1));
      if (mode === 'zoom') onZoomRange(t0, t1);
      else onCropRange(t0, t1);
    }
    // La regla no altera el gráfico: al soltar, la info desaparece.
    setDrag(null);
  }

  function onClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (mode !== 'mark') return;
    const g = geomRef.current;
    const { x } = localPos(e);
    if (x < g.left || x > g.left + g.plotW) return;
    onMark(xToT(g, x));
  }

  return (
    <div style={{ position: 'relative', width, height }}>
      <canvas ref={baseRef} style={{ position: 'absolute', inset: 0, border: '1px solid #ccc' }} aria-label="Gráfico ECG" />
      <canvas
        ref={overlayRef}
        style={{ position: 'absolute', inset: 0, cursor: cursorFor(mode) }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={finishDrag}
        onMouseLeave={finishDrag}
        onClick={onClick}
      />
    </div>
  );
}
