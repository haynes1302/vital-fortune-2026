import * as XLSX from 'xlsx';
import { PrizeUnit, DrawRecord } from '../types/draw';

export interface ParsedExcelRow {
  item: string;
  code: string;
  quantity: number;
}

export interface ParseResult {
  success: boolean;
  units: PrizeUnit[];
  errors: string[];
  warnings: string[];
  totalUnitsCount: number;
  uniqueItemCount: number;
}

export type ValidPrizeCategory = 'regular' | 'small_prize' | 'travel_friendly';

/**
 * Normalizes user-friendly category names to canonical database values:
 * 'regular', 'travel_friendly', 'small_prize'.
 * Trims leading/trailing spaces, ignores capitalization, and converts internal spaces/hyphens to underscores.
 */
export function normalizePrizeCategory(input: unknown): {
  valid: boolean;
  category?: ValidPrizeCategory;
  error?: string;
} {
  if (input === null || input === undefined) {
    return {
      valid: false,
      error: 'Category is missing. Supported categories: "Regular", "Travel Friendly", "Small Prize".',
    };
  }

  const rawStr = String(input).trim();
  if (!rawStr) {
    return {
      valid: false,
      error: 'Category cannot be empty. Supported categories: "Regular", "Travel Friendly", "Small Prize".',
    };
  }

  // Trim leading/trailing spaces, lowercase, replace internal spaces/hyphens with underscores
  const cleaned = rawStr.toLowerCase().replace(/[\s-]+/g, '_');

  if (cleaned === 'regular' || cleaned === 'regular_prize') {
    return { valid: true, category: 'regular' };
  }

  if (cleaned === 'travel_friendly' || cleaned === 'travel') {
    return { valid: true, category: 'travel_friendly' };
  }

  if (cleaned === 'small_prize' || cleaned === 'small') {
    return { valid: true, category: 'small_prize' };
  }

  return {
    valid: false,
    error: `Unsupported category "${rawStr}". Supported categories: "Regular", "Travel Friendly", "Small Prize".`,
  };
}

/**
 * Formats database category value into user-friendly display string
 */
export function formatCategoryLabel(cat?: string): string {
  if (!cat) return 'Regular';
  const c = cat.toLowerCase().replace(/[\s-]+/g, '_');
  if (c === 'travel_friendly' || c === 'travel') return 'Travel Friendly';
  if (c === 'small_prize' || c === 'small') return 'Small Prize';
  return 'Regular';
}

/**
 * Normalizes column header names for flexible matching
 */
export function generatePrizeBaseCode(taken: Set<string>): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(4);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    crypto.getRandomValues(bytes);
    const prefix = Array.from(bytes, value => letters[value % letters.length]).join('');
    const suffix = crypto.getRandomValues(new Uint32Array(1))[0] % 10000;
    const code = `${prefix}-${String(suffix).padStart(4, '0')}`;
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
  throw new Error('Could not generate a unique prize code.');
}

/**
 * Normalizes column header names for flexible matching
 */
function findColumnKey(row: Record<string, unknown>, possibleNames: string[]): string | undefined {
  const keys = Object.keys(row);
  for (const name of possibleNames) {
    const cleanTarget = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const found = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanTarget);
    if (found) return found;
  }
  return undefined;
}

/**
 * Parses uploaded Excel / CSV file
 */
export async function parseExcelFile(file: File, existingCodes: Iterable<string> = []): Promise<ParseResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const units: PrizeUnit[] = [];

  try {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array' });

    if (!workbook.SheetNames.length) {
      return {
        success: false,
        units: [],
        errors: ['The uploaded workbook contains no sheets.'],
        warnings: [],
        totalUnitsCount: 0,
        uniqueItemCount: 0,
      };
    }

    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

    if (!rawRows || rawRows.length === 0) {
      return {
        success: false,
        units: [],
        errors: ['The Excel sheet appears to be empty. Please include headers: Prize Item, Category, Quantity.'],
        warnings: [],
        totalUnitsCount: 0,
        uniqueItemCount: 0,
      };
    }

    // Inspect first row to detect column headers
    const sampleRow = rawRows[0];
    const itemKey = findColumnKey(sampleRow, ['Prize Item', 'Item', 'Prize', 'Prize Name', 'Item Name', 'Name']);
    const codeKey = findColumnKey(sampleRow, ['Base Code', 'Prize Code', 'Code', 'Prize ID', 'Item Code', 'ID']);
    const qtyKey = findColumnKey(sampleRow, ['Quantity', 'Total Qty', 'Qty', 'Count', 'Amount', 'Units']);
    const categoryKey = findColumnKey(sampleRow, ['Category', 'Prize Category', 'Type', 'Prize Type', 'Eligibility', 'Eligible Category']);

    if (!itemKey || !qtyKey) {
      const missing: string[] = [];
      if (!itemKey) missing.push('"Prize Item"');
      if (!qtyKey) missing.push('"Quantity"');

      return {
        success: false,
        units: [],
        errors: [`Missing required columns: ${missing.join(', ')}. Please verify the header row.`],
        warnings: [],
        totalUnitsCount: 0,
        uniqueItemCount: 0,
      };
    }

    const takenCodes = new Set(
      Array.from(existingCodes, code => String(code || '').trim().toUpperCase()).filter(Boolean)
    );
    const seenUnitCodes = new Set<string>();

    rawRows.forEach((row, idx) => {
      const rowNum = idx + 2; // 1-indexed, accounting for header
      const itemVal = String(row[itemKey] || '').trim();
      const suppliedCode = codeKey ? String(row[codeKey] || '').trim().toUpperCase() : '';
      const rawQty = row[qtyKey];

      if (!itemVal && !suppliedCode && (rawQty === '' || rawQty === undefined)) {
        return;
      }

      if (!itemVal) {
        errors.push(`Row ${rowNum}: Missing "Prize Item" name.`);
        return;
      }

      let codeVal = suppliedCode;
      if (!codeVal) {
        try {
          codeVal = generatePrizeBaseCode(takenCodes);
          warnings.push(`Row ${rowNum}: Base code generated as ${codeVal} for "${itemVal}".`);
        } catch {
          errors.push(`Row ${rowNum}: Could not generate a prize code for "${itemVal}".`);
          return;
        }
      } else if (takenCodes.has(codeVal)) {
        warnings.push(`Row ${rowNum}: Prize Code "${codeVal}" was already used.`);
      } else {
        takenCodes.add(codeVal);
      }

      const qty = parseInt(String(rawQty), 10);
      if (isNaN(qty) || qty <= 0) {
        errors.push(`Row ${rowNum}: Invalid Quantity "${rawQty}" for "${itemVal}". Quantity must be a positive integer.`);
        return;
      }

      // Validate & Normalize Category (Regular, Travel Friendly, Small Prize)
      const rawCatVal = categoryKey && row[categoryKey] !== undefined ? row[categoryKey] : '';
      if (!categoryKey || String(rawCatVal).trim() === '') {
        errors.push(`Row ${rowNum}: Missing Category for "${itemVal}". Supported categories: "Regular", "Travel Friendly", "Small Prize".`);
        return;
      }

      const catResult = normalizePrizeCategory(rawCatVal);
      if (!catResult.valid || !catResult.category) {
        errors.push(`Row ${rowNum}: ${catResult.error || `Unsupported category "${rawCatVal}". Supported categories: "Regular", "Travel Friendly", "Small Prize".`}`);
        return;
      }

      const categoryVal: ValidPrizeCategory = catResult.category;

      // Expand units
      for (let u = 1; u <= qty; u++) {
        let unitCode: string;
        if (qty === 1) {
          unitCode = seenUnitCodes.has(codeVal) ? `${codeVal}-${u}` : codeVal;
        } else {
          unitCode = `${codeVal}-${String(u).padStart(2, '0')}`;
        }

        // Guarantee absolute uniqueness across all units
        let collisionCounter = 1;
        let finalCode = unitCode;
        while (seenUnitCodes.has(finalCode)) {
          finalCode = `${unitCode}-${collisionCounter++}`;
        }

        seenUnitCodes.add(finalCode);

        units.push({
          id: `unit_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          item: itemVal,
          code: finalCode,
          baseCode: codeVal,
          unitIndex: u,
          totalUnits: qty,
          category: categoryVal,
        });
      }
    });

    if (units.length === 0 && errors.length === 0) {
      errors.push('No valid prize entries found in the file.');
    }

    const uniqueItems = new Set(units.map(u => u.item)).size;

    return {
      success: errors.length === 0,
      units,
      errors,
      warnings,
      totalUnitsCount: units.length,
      uniqueItemCount: uniqueItems,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      units: [],
      errors: [`Failed to parse Excel file: ${msg}`],
      warnings: [],
      totalUnitsCount: 0,
      uniqueItemCount: 0,
    };
  }
}

/**
 * Generates and triggers download of a sample Excel template matching the Prize Items & Categories table
 */
export function downloadSampleExcelTemplate() {
  const sampleData = [
    { 'Prize Item': 'Apple MacBook Pro 14" M3', 'Category': 'Regular', 'Quantity': 1 },
    { 'Prize Item': 'iPhone 16 Pro (256GB)', 'Category': 'Regular', 'Quantity': 2 },
    { 'Prize Item': 'Sony WH-1000XM5 Noise-Cancelling Headphones', 'Category': 'Travel Friendly', 'Quantity': 3 },
    { 'Prize Item': 'Dyson Supersonic Nural Hair Dryer', 'Category': 'Regular', 'Quantity': 2 },
    { 'Prize Item': 'Logitech MX Master 3S Wireless Mouse', 'Category': 'Small Prize', 'Quantity': 3 },
    { 'Prize Item': 'Starbucks Festive Tumbler & Coffee Set', 'Category': 'Travel Friendly', 'Quantity': 3 },
    { 'Prize Item': 'Universal Travel Adapter 65W GaN Charger', 'Category': 'Travel Friendly', 'Quantity': 2 },
    { 'Prize Item': 'Pure Gold Lucky Coin (5 Grams)', 'Category': 'Small Prize', 'Quantity': 1 },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  worksheet['!cols'] = [
    { wch: 48 },
    { wch: 20 },
    { wch: 12 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Prize_Inventory');

  XLSX.writeFile(workbook, 'Prize_Inventory_Template.xlsx');
}

/**
 * Exports current live prize items and categories to an Excel file formatted as a reusable template
 */
export function exportCurrentPrizeInventoryToExcel(prizes: PrizeUnit[]) {
  // Aggregate by baseCode
  const summaryMap = new Map<string, { item: string; baseCode: string; category: string; quantity: number }>();
  
  prizes.forEach(p => {
    if (!summaryMap.has(p.baseCode)) {
      summaryMap.set(p.baseCode, {
        item: p.item,
        baseCode: p.baseCode,
        category: formatCategoryLabel(p.category),
        quantity: 0,
      });
    }
    summaryMap.get(p.baseCode)!.quantity += 1;
  });

  const exportData = Array.from(summaryMap.values()).map(row => ({
    'Prize Item': row.item,
    'Base Code': row.baseCode,
    'Category': row.category,
    'Quantity': row.quantity,
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  worksheet['!cols'] = [
    { wch: 45 },
    { wch: 18 },
    { wch: 20 },
    { wch: 12 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Current_Prizes');

  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `Prize_Inventory_Export_${dateStr}.xlsx`);
}

/**
 * Exports completed draw winners to Excel (.xlsx)
 */
export function exportDrawRecordsToExcel(records: DrawRecord[], eventName = 'Company Lucky Draw') {
  const exportData = records.map((rec, index) => ({
    'Draw #': index + 1,
    'Email Address': rec.employeeEmail || rec.employeeName,
    'Prize Item': rec.prizeItem,
    'Prize Code': rec.prizeCode,
    'Draw Date & Time': rec.formattedTime,
    'Timestamp': rec.drawTime,
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  worksheet['!cols'] = [
    { wch: 8 },
    { wch: 32 },
    { wch: 40 },
    { wch: 20 },
    { wch: 26 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Winners');

  const dateStr = new Date().toISOString().slice(0, 10);
  const cleanName = eventName.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(workbook, `${cleanName}_Winners_${dateStr}.xlsx`);
}

/**
 * Exports draw records to CSV
 */
export function exportDrawRecordsToCSV(records: DrawRecord[], eventName = 'Company Lucky Draw') {
  const headers = ['Draw #', 'Email Address', 'Prize Item', 'Prize Code', 'Draw Date & Time'];
  const rows = records.map((r, i) => [
    i + 1,
    `"${(r.employeeEmail || r.employeeName).replace(/"/g, '""')}"`,
    `"${r.prizeItem.replace(/"/g, '""')}"`,
    `"${r.prizeCode.replace(/"/g, '""')}"`,
    `"${r.formattedTime.replace(/"/g, '""')}"`,
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  const cleanName = eventName.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = URL.createObjectURL(blob);
  link.download = `${cleanName}_Winners_${dateStr}.csv`;
  link.click();
}
