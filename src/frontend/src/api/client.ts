import type { EcgSignal, FilterSpec } from '../ecg/types';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:5080';

async function asError(res: Response): Promise<never> {
  let msg = `Error ${res.status}`;
  try {
    const body = await res.json();
    if (body?.error) msg = body.error;
  } catch {
    /* respuesta sin cuerpo JSON */
  }
  throw new Error(msg);
}

// ---- Filtros DSP (RF-10) ----
export async function applyFilter(
  signal: number[],
  sampleRateHz: number,
  spec: FilterSpec,
): Promise<number[]> {
  const res = await fetch(`${BASE}/api/filters/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      signal,
      sampleRateHz,
      type: spec.kind,
      lowHz: spec.lowHz ?? null,
      highHz: spec.highHz ?? null,
    }),
  });
  if (!res.ok) return asError(res);
  const body = await res.json();
  return body.signal as number[];
}

// ---- Excel (RF-12, RF-13) ----
export async function exportXlsx(signal: EcgSignal): Promise<Blob> {
  const res = await fetch(`${BASE}/api/excel/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ time: signal.time, value: signal.value }),
  });
  if (!res.ok) return asError(res);
  return res.blob();
}

export async function importXlsx(file: File): Promise<EcgSignal> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${BASE}/api/excel/import`, { method: 'POST', body: form });
  if (!res.ok) return asError(res);
  const body = await res.json();
  return { time: body.time, value: body.value };
}

// ---- Estudios guardados (RF-15). Libre acceso: sin usuarios. ----
export interface StudySummary {
  id: number;
  name: string;
  updatedAtUtc: string;
}

export async function listStudies(): Promise<StudySummary[]> {
  const res = await fetch(`${BASE}/api/studies`);
  if (!res.ok) return asError(res);
  return res.json();
}

export async function saveStudy(name: string, payload: unknown): Promise<StudySummary> {
  const res = await fetch(`${BASE}/api/studies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, payload: JSON.stringify(payload) }),
  });
  if (!res.ok) return asError(res);
  return res.json();
}
