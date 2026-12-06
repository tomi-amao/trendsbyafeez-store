import {describe, expect, it} from 'vitest';
import {cmToInches, formatSizeValue, getSizeChart} from './sizeCharts';

describe('cmToInches', () => {
  it('rounds to the nearest quarter inch', () => {
    expect(cmToInches(2.54)).toBe('1');
    expect(cmToInches(107)).toBe('42¼');
    expect(cmToInches(43.5)).toBe('17¼');
    expect(cmToInches(57.5)).toBe('22¾');
    expect(cmToInches(22.5)).toBe('8¾');
  });

  it('shows a bare fraction under one inch', () => {
    expect(cmToInches(1.27)).toBe('½');
  });
});

describe('cargo pant size chart', () => {
  const chart = getSizeChart('transit-cargo-pant-cch');

  it('is stored in cm', () => {
    expect(chart.unit).toBe('cm');
    expect(chart.rows[0].values).toEqual([107, 109.5, 112, 114.5, 117]);
  });

  it('converts every row to inches', () => {
    const inches = chart.rows.map((row) =>
      row.values.map((v) => formatSizeValue(v, 'cm', 'in')),
    );
    expect(inches).toMatchSnapshot();
  });
});

describe('formatSizeValue', () => {
  it('leaves inch charts and range strings alone', () => {
    expect(formatSizeValue('36–38', 'in', 'in')).toBe('36–38');
    expect(formatSizeValue(27, 'in', 'in')).toBe(27);
  });
});
