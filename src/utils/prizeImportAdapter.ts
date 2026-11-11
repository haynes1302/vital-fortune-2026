import type { PrizeUnit, PrizeCategory } from '../types/draw';

export interface PrizeImportItem {
  item_name: string;
  base_code: string;
  category: PrizeCategory;
  quantity: number;
}

export function preparePrizeImport(
  units: PrizeUnit[],
  append: boolean
): PrizeImportItem[] {
  if (!append) {
    throw new Error('Replace Mode is disabled in Staging.');
  }

  if (!Array.isArray(units) || units.length === 0) {
    throw new Error('No prize units to import.');
  }

  const grouped = new Map<string, PrizeUnit[]>();

  for (const unit of units) {
    const code = unit.baseCode?.trim().toUpperCase();

    if (!code || !unit.item?.trim()) {
      throw new Error('Missing prize name or base code.');
    }

    if (!['regular', 'small_prize', 'travel_friendly'].includes(
      String(unit.category)
    )) {
      throw new Error(`Invalid category for ${code}.`);
    }

    const existing = grouped.get(code) || [];
    existing.push(unit);
    grouped.set(code, existing);
  }

  return Array.from(grouped.entries()).map(([code, group]) => {
    const first = group[0];

    if (group.length > 500) {
      throw new Error(`${code}: Quantity exceeds 500.`);
    }

    const indexes = new Set(group.map(u => u.unitIndex));

    if (
      indexes.size !== group.length ||
      group.some(u =>
        u.item.trim() !== first.item.trim() ||
        u.category !== first.category ||
        u.totalUnits !== group.length
      ) ||
      Array.from({ length: group.length }, (_, i) => i + 1)
        .some(index => !indexes.has(index))
    ) {
      throw new Error(
        `${code}: Duplicate Base Code or inconsistent prize units.`
      );
    }

    return {
      item_name: first.item.trim(),
      base_code: code,
      category: first.category as PrizeCategory,
      quantity: group.length,
    };
  });
}
