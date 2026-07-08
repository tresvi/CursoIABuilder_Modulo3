import type { EcgSignal } from './types';

export class SignalFormatError extends Error {}

/**
 * Parsea un CSV de ECG de un solo canal (RF-01). Estructura esperada: primera línea de
 * encabezado y luego una fila por muestra con dos columnas — tiempo (s) y valor (mV) —
 * separadas por coma, punto y coma o tabulación.
 *
 * - Lanza SignalFormatError si faltan columnas, hay valores no numéricos o el encabezado
 *   es inválido (AC-02).
 * - Lanza SignalFormatError si el archivo tiene más de dos columnas: se interpreta como
 *   multicanal y no se procesa (AC-03).
 */
export function parseEcgCsv(text: string): EcgSignal {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new SignalFormatError('El archivo no contiene datos suficientes (encabezado + al menos una muestra).');
  }

  const delimiter = detectDelimiter(lines[0]);
  const header = splitLine(lines[0], delimiter);

  if (header.length > 2) {
    throw new SignalFormatError(
      `El archivo parece multicanal (${header.length} columnas). La aplicación solo admite un canal.`,
    );
  }
  if (header.length < 2) {
    throw new SignalFormatError('Se esperan dos columnas: tiempo y valor.');
  }
  // El encabezado no debe ser numérico (debe ser una fila de títulos).
  if (isNumeric(header[0]) && isNumeric(header[1])) {
    throw new SignalFormatError('Falta la línea de encabezado con los nombres de columna.');
  }

  const time: number[] = [];
  const value: number[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i], delimiter);
    if (cols.length !== 2) {
      throw new SignalFormatError(`La fila ${i + 1} no tiene exactamente dos columnas.`);
    }
    const t = Number(cols[0]);
    const v = Number(cols[1]);
    if (!Number.isFinite(t) || !Number.isFinite(v)) {
      throw new SignalFormatError(`Valor no numérico en la fila ${i + 1}.`);
    }
    time.push(t);
    value.push(v);
  }

  return { time, value };
}

function detectDelimiter(headerLine: string): string {
  if (headerLine.includes(';')) return ';';
  if (headerLine.includes('\t')) return '\t';
  return ',';
}

function splitLine(line: string, delimiter: string): string[] {
  return line.split(delimiter).map((c) => c.trim());
}

function isNumeric(s: string): boolean {
  return s.length > 0 && Number.isFinite(Number(s));
}
