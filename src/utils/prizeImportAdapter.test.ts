import { describe, it, expect } from 'vitest';
import { preparePrizeImport } from './prizeImportAdapter';
import type { PrizeUnit } from '../types/draw';

function makeUnits(
  baseCode: string,
  quantity: number
): PrizeUnit[] {
  return Array.from({ length: quantity }, (_, i) => ({
    id: `test-${i + 1}`,
    item: 'Bluetooth Speaker',
    code: `${baseCode}-${String(i + 1).padStart(2, '0')}`,
    baseCode,
    unitIndex: i + 1,
    totalUnits: quantity,
    category: 'regular' as const,
  }));
}

describe('Check 103C-R33 Prize Import Adapter', () => {
  it('converts 3 units into one Supabase import item', () => {
    expect(preparePrizeImport(makeUnits('SPK01', 3), true)).toEqual([
      {
        item_name: 'Bluetooth Speaker',
        base_code: 'SPK01',
        category: 'regular',
        quantity: 3,
      },
    ]);
  });

  it('rejects Replace Mode', () => {
    expect(() => preparePrizeImport(makeUnits('SPK01', 3), false))
      .toThrow('Replace Mode is disabled');
  });

  it('rejects duplicate Base Code groups', () => {
    const duplicated = [
      ...makeUnits('SPK01', 2),
      ...makeUnits('SPK01', 2),
    ];

    expect(() => preparePrizeImport(duplicated, true))
      .toThrow('Duplicate Base Code');
  });

  it('rejects inconsistent prize categories', () => {
    const units = makeUnits('SPK01', 2);
    units[1].category = 'small_prize';

    expect(() => preparePrizeImport(units, true))
      .toThrow('inconsistent prize units');
  });

  it('rejects quantities above 500', () => {
    expect(() => preparePrizeImport(makeUnits('SPK01', 501), true))
      .toThrow('Quantity exceeds 500');
  });

  it('rejects empty imports', () => {
    expect(() => preparePrizeImport([], true))
      .toThrow('No prize units to import');
  });
});
