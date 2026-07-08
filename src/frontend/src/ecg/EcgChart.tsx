import { useEffect, useRef } from 'react';
import type { EcgSignal, Marker, TimeWindow } from './types';

interface Props {
  signal: EcgSignal;
  window: TimeWindow;
  markers: Marker[];
  showGrid: boolean;
  rulerPoints: { t: number; v: number }[];
  onPickTime: (t: number, v: number) => void;
  width?: number;
  height?: number;
}

const PAD = { left: 48, right: 12, top: 12, bottom: 28 };

/**
 * Gráfico ECG sobre Canvas 2D (RNF-01/02): un solo repintado por cambio de props, sin
 * redibujado del DOM. Dibuja rejilla ECG opcional, la traza en la ventana visible y los
 * marcadores. El clic reporta el instante/amplitud bajo el cursor (para marcar o medir).
 */
export function EcgChart({
  signal,
  window,
  markers,
  showGrid,
  rulerPoints,
  onPickTime,
  width = 900,
  height = 320,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Rango de amplitud visible (para escalar el eje Y).
  const yRange = useRef({ min: -1, max: 1 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = globalThis.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plotW = width - PAD.left - PAD.right;
    const plotH = height - PAD.top - PAD.bottom;

    // Índices visibles y rango Y.
    let yMin = Infinity;
    let yMax = -Infinity;
    const visible: number[] = [];
    for (let i = 0; i < signal.time.length; i++) {
      if (signal.time[i] >= window.from && signal.time[i] <= window.to) {
        visible.push(i);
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
    yMin -= margin;
    yMax += margin;
    yRange.current = { min: yMin, max: yMax };

    const xToPx = (t: number) => PAD.left + ((t - window.from) / (window.to - window.from || 1)) * plotW;
    const yToPx = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Rejilla ECG (RF-07): cuadrícula fina roja tipo papel milimetrado.
    if (showGrid) {
      ctx.strokeStyle = '#f4c9c9';
      ctx.lineWidth = 1;
      const stepT = (window.to - window.from) / 25 || 1;
      for (let t = window.from; t <= window.to + 1e-9; t += stepT) {
        ctx.beginPath();
        ctx.moveTo(xToPx(t), PAD.top);
        ctx.lineTo(xToPx(t), PAD.top + plotH);
        ctx.stroke();
      }
      const stepY = (yMax - yMin) / 10 || 1;
      for (let v = yMin; v <= yMax + 1e-9; v += stepY) {
        ctx.beginPath();
        ctx.moveTo(PAD.left, yToPx(v));
        ctx.lineTo(PAD.left + plotW, yToPx(v));
        ctx.stroke();
      }
    }

    // Ejes.
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD.left, PAD.top, plotW, plotH);
    ctx.fillStyle = '#333';
    ctx.font = '11px sans-serif';
    ctx.fillText('mV', 6, PAD.top + 10);
    ctx.fillText('t (s)', PAD.left + plotW - 26, height - 8);

    // Traza.
    ctx.strokeStyle = '#0b6e4f';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < visible.length; k++) {
      const i = visible[k];
      const x = xToPx(signal.time[i]);
      const y = yToPx(signal.value[i]);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Marcadores (RF-03).
    for (const m of markers) {
      if (m.t < window.from || m.t > window.to) continue;
      const x = xToPx(m.t);
      ctx.strokeStyle = '#c0392b';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (m.label) {
        ctx.fillStyle = '#c0392b';
        ctx.fillText(m.label, x + 3, PAD.top + 12);
      }
    }

    // Puntos de la regla (RF-08).
    ctx.fillStyle = '#2c3e9e';
    for (const p of rulerPoints) {
      if (p.t < window.from || p.t > window.to) continue;
      ctx.beginPath();
      ctx.arc(xToPx(p.t), yToPx(p.v), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [signal, window, markers, showGrid, rulerPoints, width, height]);

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const plotW = width - PAD.left - PAD.right;
    const frac = (px - PAD.left) / plotW;
    if (frac < 0 || frac > 1) return;
    const t = window.from + frac * (window.to - window.from);

    // Amplitud interpolada más cercana en el tiempo t.
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < signal.time.length; i++) {
      const d = Math.abs(signal.time[i] - t);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    onPickTime(t, signal.value[nearest] ?? 0);
  }

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height, border: '1px solid #ccc', cursor: 'crosshair' }}
      onClick={handleClick}
      aria-label="Gráfico ECG"
    />
  );
}
