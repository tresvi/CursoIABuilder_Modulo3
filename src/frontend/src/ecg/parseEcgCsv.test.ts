import { describe, it, expect } from 'vitest';
import { parseEcgCsv, SignalFormatError } from './parseEcgCsv';

describe('parseEcgCsv', () => {
  it('carga un CSV válido de un canal (AC-01)', () => {
    const csv = 'tiempo_s,valor_mV\n0,0.1\n0.004,0.5\n0.008,-0.2';
    const sig = parseEcgCsv(csv);
    expect(sig.time).toEqual([0, 0.004, 0.008]);
    expect(sig.value).toEqual([0.1, 0.5, -0.2]);
  });

  it('acepta separador punto y coma', () => {
    const sig = parseEcgCsv('t;v\n0;1\n1;2');
    expect(sig.time).toEqual([0, 1]);
    expect(sig.value).toEqual([1, 2]);
  });

  it('rechaza valores no numéricos (AC-02)', () => {
    const csv = 'tiempo,valor\n0,0.1\n0.004,xyz';
    expect(() => parseEcgCsv(csv)).toThrow(SignalFormatError);
  });

  it('rechaza encabezado faltante (primera fila numérica) (AC-02)', () => {
    const csv = '0,0.1\n0.004,0.5';
    expect(() => parseEcgCsv(csv)).toThrow(SignalFormatError);
  });

  it('rechaza archivo multicanal con más de dos columnas (AC-03)', () => {
    const csv = 'tiempo,canal1,canal2\n0,0.1,0.2\n1,0.3,0.4';
    expect(() => parseEcgCsv(csv)).toThrow(/multicanal/i);
  });

  it('rechaza archivo sin filas de datos (AC-02)', () => {
    expect(() => parseEcgCsv('tiempo,valor')).toThrow(SignalFormatError);
  });

  it('rechaza filas con columnas de más', () => {
    const csv = 'tiempo,valor\n0,0.1\n1,0.2,0.3';
    expect(() => parseEcgCsv(csv)).toThrow(SignalFormatError);
  });
});
