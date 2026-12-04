import * as XLSX from 'xlsx';
import type { EmployeeCategory, UserRole } from '../types/auth';

export interface ImportedUserRow {
  rowNum: number;
  email: string;
  role: UserRole;
  employeeCategory: EmployeeCategory;
  setupCode: string;
}

function findColumnKey(row: Record<string, unknown>, possibleNames: string[]): string | undefined {
  const keys = Object.keys(row);
  for (const name of possibleNames) {
    const cleanTarget = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const found = keys.find(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanTarget);
    if (found) return found;
  }
  return undefined;
}

function parseRole(value: string): UserRole | null {
  const cleaned = value.trim().toLowerCase();
  if (cleaned === 'admin' || cleaned === 'administrator') return 'admin';
  if (cleaned === 'employee' || cleaned === 'participant') return 'employee';
  return null;
}

function parseCategory(value: string): EmployeeCategory | null {
  const cleaned = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (cleaned === 'regular') return 'regular';
  if (cleaned === 'new_joiner' || cleaned === 'newjoiner') return 'new_joiner';
  if (cleaned === 'overseas') return 'overseas';
  return null;
}

export async function parseAuthorizedUsersFile(file: File): Promise<{ rows: ImportedUserRow[]; errors: string[] }> {
  const errors: string[] = [];
  const rows: ImportedUserRow[] = [];
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array' });
  if (!workbook.SheetNames.length) {
    return { rows: [], errors: ['The uploaded workbook contains no sheets.'] };
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!rawRows.length) {
    return { rows: [], errors: ['The sheet is empty. Use columns Authorized Email Address, Role, Participant Category, and Setup Code.'] };
  }

  const sample = rawRows[0];
  const emailKey = findColumnKey(sample, ['Authorized Email Address', 'Email', 'Email Address']);
  const roleKey = findColumnKey(sample, ['Role']);
  const categoryKey = findColumnKey(sample, ['Participant Category', 'Employee Category', 'Category']);
  const codeKey = findColumnKey(sample, ['Setup Code', 'setup code']);
  const missing: string[] = [];
  if (!emailKey) missing.push('"Authorized Email Address"');
  if (!roleKey) missing.push('"Role"');
  if (!categoryKey) missing.push('"Participant Category"');
  if (!codeKey) missing.push('"Setup Code"');
  if (missing.length || !emailKey || !roleKey || !categoryKey || !codeKey) {
    return { rows: [], errors: [`Missing required columns: ${missing.join(', ')}.`] };
  }
  const columns = { emailKey, roleKey, categoryKey, codeKey };

  const seen = new Set<string>();
  rawRows.forEach((row, index) => {
    const rowNum = index + 2;
    const email = String(row[columns.emailKey] || '').trim().toLowerCase();
    const roleText = String(row[columns.roleKey] || '').trim();
    const categoryText = String(row[columns.categoryKey] || '').trim();
    const rawCode = row[columns.codeKey];
    const setupCode = typeof rawCode === 'number'
      ? String(Math.trunc(rawCode)).padStart(6, '0')
      : String(rawCode || '').trim();
    if (!email && !roleText && !categoryText && !setupCode) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push(`Row ${rowNum}: Enter a valid email address.`);
      return;
    }
    const role = parseRole(roleText);
    if (!role) {
      errors.push(`Row ${rowNum}: Role must be Participant or Admin.`);
      return;
    }
    const employeeCategory = parseCategory(categoryText);
    if (!employeeCategory) {
      errors.push(`Row ${rowNum}: Participant Category must be Regular, New Joiner, or Overseas.`);
      return;
    }
    const codeAlreadyUsed = setupCode.toLowerCase() === 'used';
    if (!codeAlreadyUsed && !/^[0-9]{6}$/.test(setupCode)) {
      errors.push(`Row ${rowNum}: Setup Code must be exactly 6 digits, or Used when the code was already used.`);
      return;
    }
    if (seen.has(email)) {
      errors.push(`Row ${rowNum}: ${email} is listed more than once.`);
      return;
    }
    seen.add(email);
    rows.push({
      rowNum,
      email,
      role,
      employeeCategory,
      setupCode: codeAlreadyUsed ? 'Used' : setupCode,
    });
  });

  if (!rows.length && !errors.length) errors.push('No user rows found.');
  return { rows, errors };
}

export function downloadUserImportTemplate() {
  const worksheet = XLSX.utils.json_to_sheet([
    {
      'Authorized Email Address': 'participant@company.com',
      'Role': 'Participant',
      'Participant Category': 'Regular',
      'Setup Code': '123456',
    },
  ]);
  worksheet['!cols'] = [{ wch: 36 }, { wch: 16 }, { wch: 24 }, { wch: 14 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Authorized_Users');
  XLSX.writeFile(workbook, 'Authorized_Users_Template.xlsx');
}

function categoryLabel(category?: string): string {
  if (category === 'new_joiner') return 'New Joiner';
  if (category === 'overseas') return 'Overseas';
  return 'Regular';
}

export function exportAuthorizedUsers(users: Array<{
  email: string;
  role: UserRole;
  employeeCategory?: EmployeeCategory;
  setupCode?: string;
  passwordSetupCompleted?: boolean;
  setupCodeStatus?: string;
}>) {
  const rows = users
    .filter(user => user.role !== 'admin')
    .map(user => {
      const codeUsed = user.passwordSetupCompleted === true || user.setupCodeStatus === 'used';
      return {
        'Authorized Email Address': user.email,
        'Role': 'Participant',
        'Participant Category': categoryLabel(user.employeeCategory),
        'Setup Code': codeUsed ? 'Used' : (user.setupCode || ''),
      };
    });
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  for (let rowIndex = 1; rowIndex <= range.e.r; rowIndex += 1) {
    const address = XLSX.utils.encode_cell({ r: rowIndex, c: 3 });
    const cell = worksheet[address];
    if (!cell || cell.v === '') continue;
    cell.t = 's';
    cell.v = String(cell.v);
    cell.z = '@';
  }
  worksheet['!cols'] = [{ wch: 36 }, { wch: 16 }, { wch: 24 }, { wch: 14 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Authorized_Users');
  XLSX.writeFile(workbook, 'Authorized_Users_Export.xlsx');
}
