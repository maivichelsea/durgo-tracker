import { describe, expect, it } from 'vitest';
import { guessYear, isDuplicate, parseAmount, parseStatement, readDate, tidy } from './parse';

describe('valores', () => {
  it('entiende formato colombiano y estadounidense', () => {
    expect(parseAmount('$ 1.234.567,89')).toBe(1234568);
    expect(parseAmount('1,234,567.89')).toBe(1234568);
    expect(parseAmount('45.900')).toBe(45900);
    expect(parseAmount('45,900')).toBe(45900);
    expect(parseAmount('12000')).toBe(12000);
  });
});

describe('fechas', () => {
  it('lee varios formatos', () => {
    expect(readDate('15/11/2026 EXITO', 2026)?.iso).toBe('2026-11-15');
    expect(readDate('2026-11-03 x', 2026)?.iso).toBe('2026-11-03');
    expect(readDate('05 NOV 2026 x', 2026)?.iso).toBe('2026-11-05');
    expect(readDate('05-dic x', 2026)?.iso).toBe('2026-12-05');
    expect(readDate('15/11 compra', 2025)?.iso).toBe('2025-11-15');
    expect(readDate('31/02/2026', 2026)).toBeNull();
  });
  it('deduce el año del extracto', () => {
    expect(guessYear(['Periodo 01/11/2025 al 30/11/2025', 'x 2025'], new Date(2026, 0, 5))).toBe(2025);
  });
});

describe('extracto de tarjeta de crédito', () => {
  const lines = [
    'BANCO EJEMPLO  EXTRACTO TARJETA VISA',
    'Fecha de corte 15/11/2026  Pago mínimo $ 120.000',
    'Saldo anterior $ 500.000',
    '02/11/2026 000123 COMPRA EXITO CALLE 80 $ 245.900,00 1/1 2,15% $ 0',
    '05/11/2026 NETFLIX.COM $ 44.900 1/1',
    '10/11/2026 SU PAGO GRACIAS $ 500.000,00 -',
    '12/11/2026 RAPPI*RESTAURANTE 3/12 $ 360.000 $ 240.000',
    'Total $ 1.000.000',
  ];
  const rows = parseStatement(lines, { credit: true, now: new Date(2026, 11, 1) });

  it('encuentra solo los movimientos', () => {
    expect(rows.map((r) => r.description)).toEqual(['Compra Exito Calle 80', 'Netflix.com', 'Su Pago Gracias', 'Rappi*restaurante']);
  });
  it('usa el valor de la transacción, no el saldo', () => {
    expect(rows.map((r) => r.amount)).toEqual([245900, 44900, 500000, 360000]);
  });
  it('detecta las compras a cuotas', () => {
    expect(rows.map((r) => r.installments?.total ?? 1)).toEqual([1, 1, 1, 12]);
    expect(rows[3].installments).toEqual({ current: 3, total: 12 });
  });

  it('los pagos entran', () => {
    expect(rows.map((r) => r.direction)).toEqual(['out', 'out', 'in', 'out']);
  });
});

describe('extracto de cuenta', () => {
  it('lee abonos, nómina y retiros', () => {
    const rows = parseStatement(
      ['01 NOV 2026 PAGO NOMINA EMPRESA SAS 3.500.000,00 3.600.000,00', '03 NOV 2026 RETIRO CAJERO 200.000,00- 3.400.000,00', '04 NOV 2026 TRANSFERENCIA DE JUAN 50.000,00 3.450.000,00'],
      { credit: false, now: new Date(2026, 11, 1) },
    );
    expect(rows.map((r) => [r.date, r.amount, r.direction])).toEqual([
      ['2026-11-01', 3500000, 'in'],
      ['2026-11-03', 200000, 'out'],
      ['2026-11-04', 50000, 'in'],
    ]);
  });
});

describe('ayudas', () => {
  it('ordena mayúsculas y detecta duplicados', () => {
    expect(tidy('COMPRA EN EXITO')).toBe('Compra En Exito');
    expect(tidy('Compra en Éxito')).toBe('Compra en Éxito');
    expect(isDuplicate({ date: '2026-11-02', amount: 245900 }, [{ date: '2026-11-02', amount: 245900 }])).toBe(true);
    expect(isDuplicate({ date: '2026-11-03', amount: 245900 }, [{ date: '2026-11-02', amount: 245900 }])).toBe(false);
  });
});
