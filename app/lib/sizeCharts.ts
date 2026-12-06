/* Size chart data and unit conversion for the product page size chart modal. */
export type SizeUnit = 'cm' | 'in';

export type SizeChartData = {
  sizes: string[];
  rows: {label: string; values: (string | number)[]}[];
  /** The unit the values are written in. A 'cm' chart can also be shown in inches. */
  unit: SizeUnit;
};

/**
 * Per-product size charts, keyed by product handle. Products not listed here
 * show DEFAULT_SIZE_CHART. Measurements are flat ("half" = across one side).
 */
const SIZE_CHARTS: Record<string, SizeChartData> = {
  // Supplier chart, in cm — the source of truth. Inches are worked out from these.
  'transit-cargo-pant-cch': {
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    unit: 'cm',
    rows: [
      {label: 'Total Length',              values: [107, 109.5, 112, 114.5, 117]},
      {label: 'Inseam Length',             values: [79, 80.5, 82, 83.5, 85]},
      {label: 'Half Waist',                values: [41, 43.5, 46, 48.5, 51]},
      {label: 'Half Hip',                  values: [52.5, 55, 57.5, 60, 62.5]},
      {label: 'Half Thigh',                values: [35, 36.25, 37.5, 38.75, 40]},
      {label: 'Half Bottom',               values: [21.5, 22.5, 23.5, 24.5, 25.5]},
      {label: 'Front Rise with Waistband', values: [29.5, 30.5, 31.5, 32.5, 33.5]},
      {label: 'Back Rise with Waistband',  values: [42.5, 43.5, 44.5, 45.5, 46.5]},
    ],
  },
};

const DEFAULT_SIZE_CHART: SizeChartData = {
  sizes: ['S', 'M', 'L', 'XL', '2XL'],
  unit: 'in',
  rows: [
    {label: 'Chest',  values: ['36–38', '38–40', '40–42', '42–44', '44–46']},
    {label: 'Waist',  values: ['28–30', '30–32', '32–34', '34–36', '36–38']},
    {label: 'Length', values: [27, 28, 29, 30, 31]},
  ],
};

export function getSizeChart(handle: string): SizeChartData {
  return SIZE_CHARTS[handle] ?? DEFAULT_SIZE_CHART;
}

/** "in" -> "inches", "cm" -> "cm" — used in the heading and the note so they always agree. */
export function sizeChartUnitLabel(unit: SizeUnit) {
  return unit === 'in' ? 'inches' : unit;
}

const QUARTER_FRACTIONS = ['', '¼', '½', '¾'];

/** cm -> inches, rounded to the nearest ¼ inch, e.g. 107 -> "42¼". */
export function cmToInches(cm: number): string {
  const quarters = Math.round((cm / 2.54) * 4);
  const whole = Math.floor(quarters / 4);
  const fraction = QUARTER_FRACTIONS[quarters % 4];
  return whole === 0 && fraction ? fraction : `${whole}${fraction}`;
}

export function formatSizeValue(value: string | number, from: SizeUnit, to: SizeUnit) {
  if (from === 'cm' && to === 'in' && typeof value === 'number') {
    return cmToInches(value);
  }
  return value;
}
