import type { EcgSignal, FilterSpec } from '../ecg/types';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:5080';

let token: string | null = null;

export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem('ecg_token', t);
  else localStorage.removeItem('ecg_token');
}

export function loadToken(): string | null {
  token = localStorage.getItem('ecg_token');
  return token;
}

export function isAuthenticated(): boolean {
  return !!token;
}

function authHeaders(): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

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

// ---- Auth (RF-16) ----
export async function register(email: string, password: string): Promise<void> {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return asError(res);
  const { token: t } = await res.json();
  setToken(t);
}

export async function login(email: string, password: string): Promise<void> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return asError(res);
  const { token: t } = await res.json();
  setToken(t);
}

export async function logout(): Promise<void> {
  await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: authHeaders() });
  setToken(null);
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

// ---- Estudios (RF-15, RF-17) ----
export interface StudySummary {
  id: number;
  name: string;
  updatedAtUtc: string;
}

export async function listStudies(): Promise<StudySummary[]> {
  const res = await fetch(`${BASE}/api/studies`, { headers: authHeaders() });
  if (!res.ok) return asError(res);
  return res.json();
}

export async function saveStudy(name: string, payload: unknown): Promise<StudySummary> {
  const res = await fetch(`${BASE}/api/studies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ name, payload: JSON.stringify(payload) }),
  });
  if (!res.ok) return asError(res);
  return res.json();
}
