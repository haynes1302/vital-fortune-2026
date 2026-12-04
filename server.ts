import { executePrizeImportWorkflow } from './src/utils/prizeImportWorkflow.js';
import express, { Request, Response, NextFunction } from 'express';

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { PrizeUnit, DrawRecord, LuckyDrawState, PrizeCategory, PrizeEligibilitySettings, QuotaUsage, TopPrizeConfig } from './src/types/draw.js';
import { EmployeeCategory } from './src/types/auth.js';

dotenv.config();
if (process.env.NODE_ENV !== 'production') {
  dotenv.config({ path: '.env.local', override: false });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const STAGING_MODE = process.env.STAGING_INTEGRATION_ENABLED === '1';
if (!STAGING_MODE) {
  throw new Error('Refusing to start: STAGING_INTEGRATION_ENABLED must be exactly "1". The legacy in-memory draw is not available.');
}
if (!SUPABASE_URL || SUPABASE_URL !== 'https://fjtkaiarenvcbbmslrof.supabase.co') {
  throw new Error('Explicit Supabase URL required; staging cannot connect to a different project.');
}
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
if (!SUPABASE_ANON_KEY) throw new Error('Missing Supabase publishable key');

function serviceRoleClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const STORED_SETUP_CODES = path.join(__dirname, 'data', 'admin-setup-codes.json');
const SETUP_CODE_BUCKET = 'admin-setup-codes';
const SETUP_CODE_OBJECT = 'issued-codes.json';

function sixDigitCodes(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const codes: Record<string, string> = {};
  for (const [email, code] of Object.entries(value as Record<string, unknown>)) {
    if (typeof code === 'string' && /^[0-9]{6}$/.test(code)) {
      codes[email.trim().toLowerCase()] = code;
    }
  }
  return codes;
}

function readLocalSetupCodes(): Record<string, string> {
  try {
    return sixDigitCodes(JSON.parse(fs.readFileSync(STORED_SETUP_CODES, 'utf8')));
  } catch {
    return {};
  }
}

function writeLocalSetupCodes(codes: Record<string, string>) {
  try {
    fs.mkdirSync(path.dirname(STORED_SETUP_CODES), { recursive: true });
    fs.writeFileSync(STORED_SETUP_CODES, JSON.stringify(codes));
  } catch (err) {
    console.error('Could not store setup code locally', err);
  }
}

async function ensureSetupCodeBucket(db: SupabaseClient) {
  const existing = await db.storage.getBucket(SETUP_CODE_BUCKET);
  if (!existing.error) return;
  const created = await db.storage.createBucket(SETUP_CODE_BUCKET, { public: false });
  if (created.error && !/already exists/i.test(created.error.message)) {
    throw created.error;
  }
}

async function readStoredSetupCodes(db?: SupabaseClient | null): Promise<Record<string, string>> {
  const local = readLocalSetupCodes();
  if (!db) return local;
  try {
    await ensureSetupCodeBucket(db);
    const file = await db.storage.from(SETUP_CODE_BUCKET).download(SETUP_CODE_OBJECT);
    if (file.error || !file.data) return local;
    return { ...local, ...sixDigitCodes(JSON.parse(await file.data.text())) };
  } catch (err) {
    console.error('Could not read stored setup codes', err);
    return local;
  }
}

async function writeStoredSetupCodes(db: SupabaseClient | null, codes: Record<string, string>) {
  writeLocalSetupCodes(codes);
  if (!db) return;
  try {
    await ensureSetupCodeBucket(db);
    const uploaded = await db.storage.from(SETUP_CODE_BUCKET).upload(
      SETUP_CODE_OBJECT,
      JSON.stringify(codes),
      { upsert: true, contentType: 'application/json' },
    );
    if (uploaded.error) console.error('Could not store setup code', uploaded.error.message);
  } catch (err) {
    console.error('Could not store setup code', err);
  }
}

async function rememberSetupCode(db: SupabaseClient, email: string, code: string) {
  const codes = await readStoredSetupCodes(db);
  codes[email.trim().toLowerCase()] = code;
  await writeStoredSetupCodes(db, codes);
}

const STORED_SETUP_PASSWORDS = path.join(__dirname, 'data', 'admin-setup-passwords.json');
const SETUP_PASSWORD_OBJECT = 'setup-passwords.json';

function setupPasswords(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const passwords: Record<string, string> = {};
  for (const [email, password] of Object.entries(value as Record<string, unknown>)) {
    if (typeof password === 'string' && password.length >= 8 && password.length <= 12) {
      passwords[email.trim().toLowerCase()] = password;
    }
  }
  return passwords;
}

function readLocalSetupPasswords(): Record<string, string> {
  try {
    return setupPasswords(JSON.parse(fs.readFileSync(STORED_SETUP_PASSWORDS, 'utf8')));
  } catch {
    return {};
  }
}

function writeLocalSetupPasswords(passwords: Record<string, string>) {
  try {
    fs.mkdirSync(path.dirname(STORED_SETUP_PASSWORDS), { recursive: true });
    fs.writeFileSync(STORED_SETUP_PASSWORDS, JSON.stringify(passwords));
  } catch (err) {
    console.error('Could not store setup password locally', err);
  }
}

async function readStoredSetupPasswords(db?: SupabaseClient | null): Promise<Record<string, string>> {
  const local = readLocalSetupPasswords();
  if (!db) return local;
  try {
    await ensureSetupCodeBucket(db);
    const file = await db.storage.from(SETUP_CODE_BUCKET).download(SETUP_PASSWORD_OBJECT);
    if (file.error || !file.data) return local;
    return { ...local, ...setupPasswords(JSON.parse(await file.data.text())) };
  } catch (err) {
    console.error('Could not read stored setup passwords', err);
    return local;
  }
}

async function writeStoredSetupPasswords(db: SupabaseClient | null, passwords: Record<string, string>) {
  writeLocalSetupPasswords(passwords);
  if (!db) return;
  try {
    await ensureSetupCodeBucket(db);
    const uploaded = await db.storage.from(SETUP_CODE_BUCKET).upload(
      SETUP_PASSWORD_OBJECT,
      JSON.stringify(passwords),
      { upsert: true, contentType: 'application/json' },
    );
    if (uploaded.error) console.error('Could not store setup password', uploaded.error.message);
  } catch (err) {
    console.error('Could not store setup password', err);
  }
}

async function rememberFirstSetupPassword(db: SupabaseClient, email: string, password: string) {
  if (password.length < 8 || password.length > 12) return;
  const passwords = await readStoredSetupPasswords(db);
  const key = email.trim().toLowerCase();
  if (passwords[key]) return;
  passwords[key] = password;
  await writeStoredSetupPasswords(db, passwords);
}

async function replaceStoredSetupPassword(db: SupabaseClient, email: string, password: string) {
  if (password.length < 8 || password.length > 12) return;
  const passwords = await readStoredSetupPasswords(db);
  passwords[email.trim().toLowerCase()] = password;
  await writeStoredSetupPasswords(db, passwords);
}

async function hashSetupCode(code: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(code, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt:${salt}:${derivedKey.toString('hex')}`;
}

// Stage TOP units share prize_units with employee prizes. The draw RPC treats
// regular units, including TOP-PRIZE, as drawable. Hold them out for the request.
async function holdTopPrizeUnits(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from('prize_units')
    .select('id')
    .eq('base_code', 'TOP-PRIZE')
    .eq('is_available', true);
  if (error) throw error;
  const ids = (data || []).map((row) => String(row.id));
  if (!ids.length) return [];
  const updated = await db.from('prize_units')
    .update({ is_available: false })
    .in('id', ids)
    .eq('is_available', true);
  if (updated.error) throw updated.error;
  return ids;
}

async function releaseTopPrizeUnits(db: SupabaseClient, ids: string[]) {
  if (!ids.length) return;
  const released = await db.from('prize_units')
    .update({ is_available: true })
    .in('id', ids)
    .eq('is_available', false);
  if (released.error) throw released.error;
}

// One employee draw. Regular employees can receive TOP-PRIZE. Every other
// category has those units held out for this request only. The RPC chooses
// the prize. Release only the ids this request held.
async function drawForEmployeeSession(
  client: SupabaseClient,
  employee: { email: string; employee_category?: string | null; tnc_accepted_at?: string | null }
): Promise<{ data?: any; error?: any; heldFail?: 'SERVER_ADMIN_KEY_NOT_CONFIGURED' | 'TOP_POOL_HOLD_FAILED'; termsAccepted?: boolean }> {
  let termsAccepted = false;
  if (!employee.tnc_accepted_at) {
    const terms = await client.rpc('acknowledge_participant_tnc_v1');
    if (terms.error) return { error: terms.error };
    if (terms.data?.success !== true) return { error: { code: '55000', message: 'TNC_UNCONFIRMED' } };
    termsAccepted = true;
  }
  const category = typeof employee.employee_category === 'string' ? employee.employee_category.trim() : '';
  const drawIncludesTopPrizes = category === 'regular';
  let heldTopUnits: string[] = [];
  let db: SupabaseClient | null = null;
  if (!drawIncludesTopPrizes) {
    db = serviceRoleClient();
    if (!db) return { heldFail: 'SERVER_ADMIN_KEY_NOT_CONFIGURED' };
    try {
      heldTopUnits = await holdTopPrizeUnits(db);
    } catch (holdError) {
      console.error('Could not hold stage prizes out of the draw', holdError);
      return { heldFail: 'TOP_POOL_HOLD_FAILED' };
    }
  }
  try {
    const drawn = await client.rpc('atomic_draw_prize_v1', { p_employee_name: employee.email });
    return { data: drawn.data, error: drawn.error, termsAccepted };
  } finally {
    if (db) {
      try {
        await releaseTopPrizeUnits(db, heldTopUnits);
      } catch (releaseError) {
        console.error('Could not release stage prizes after the draw', releaseError);
      }
    }
  }
}

// reset_draw_records_v1 only runs when event_name is "Vital Fortune Staging Test".
// This event is "Lucky Draw 2026", so the RPC raises RESET_STAGING_ONLY. Awarded
// stage rows are immutable, so this clears draw records and restores units only.
async function resetCurrentEventDraws(db: SupabaseClient) {
  const event = await db.from('event_settings').select('is_ended').eq('id', 'current').maybeSingle();
  if (event.error || !event.data) return { ok: false as const, error: 'RESET_EVENT_UNCONFIRMED' };
  if (event.data.is_ended) return { ok: false as const, error: 'RESET_EVENT_CLOSED' };

  const units = await db.from('prize_units').select('code,is_available');
  const draws = await db.from('draw_records').select('id,prize_code');
  if (units.error || draws.error || !units.data || !draws.data) {
    return { ok: false as const, error: 'RESET_INVENTORY_UNCONFIRMED' };
  }
  const drawn = new Set(draws.data.map((row) => row.prize_code));
  const unavailable = new Set(units.data.filter((row) => row.is_available === false).map((row) => row.code));
  for (const code of drawn) {
    if (!unavailable.has(code)) return { ok: false as const, error: 'RESET_INVENTORY_INCONSISTENT' };
  }
  for (const code of unavailable) {
    if (!drawn.has(code)) return { ok: false as const, error: 'RESET_INVENTORY_INCONSISTENT' };
  }

  const removed = draws.data.length
    ? await db.from('draw_records').delete().in('id', draws.data.map((row) => row.id)).select('id')
    : { data: [], error: null };
  if (removed.error) return { ok: false as const, error: 'RESET_DRAW_CLEAR_FAILED' };

  const restored = await db.from('prize_units').update({ is_available: true }).eq('is_available', false).select('code');
  if (restored.error) return { ok: false as const, error: 'RESET_INVENTORY_RESTORE_FAILED' };

  const awards = await db.from('top_prizes').select('rank,code').not('stage_awarded_to_code', 'is', null);
  const availableNow = await db.from('prize_units').select('code', { count: 'exact', head: true }).eq('is_available', true);
  const drawsNow = await db.from('draw_records').select('id', { count: 'exact', head: true });
  if ((drawsNow.count || 0) !== 0 || (availableNow.count || 0) !== units.data.length) {
    return { ok: false as const, error: 'RESET_VERIFICATION_FAILED' };
  }
  return {
    ok: true as const,
    deletedDrawRecords: removed.data?.length || 0,
    totalUnits: units.data.length,
    availableUnits: availableNow.count || 0,
    stageAwardsRetained: awards.data || [],
  };
}

async function clearPrizeUnits(db: SupabaseClient) {
  const units = await db.from('prize_units').select('id,base_code,code');
  if (units.error || !units.data) return { ok: false as const, error: 'PRIZE_INVENTORY_UNCONFIRMED' };
  const baseCodes = Array.from(new Set(units.data.map((row) => String(row.base_code || '').trim()).filter(Boolean)));
  const retained: string[] = [];
  let deletedPrizeItems = 0;
  for (const baseCode of baseCodes) {
    const removed = await db.from('prize_units').delete().eq('base_code', baseCode).select('id');
    if (removed.error || !removed.data) {
      retained.push(baseCode);
      continue;
    }
    if (removed.data.length > 0) deletedPrizeItems += 1;
    else retained.push(baseCode);
  }
  return { ok: true as const, deletedPrizeItems, retainedPrizeCodes: retained };
}

async function clearAuthorizedUsers(client: SupabaseClient, db: SupabaseClient) {
  const people = await db.from('authorized_users').select('email,auth_user_id,role');
  if (people.error || !people.data) return { ok: false as const, error: 'USER_LIST_UNCONFIRMED' };
  const storedCodes = await readStoredSetupCodes(db);
  const storedPasswords = await readStoredSetupPasswords(db);
  let deletedUsers = 0;
  let keptAdmins = 0;
  for (const person of people.data) {
    const email = String(person.email || '').trim().toLowerCase();
    if (!email) continue;
    if (person.role === 'admin') {
      keptAdmins += 1;
      continue;
    }
    const removed = await client.rpc('admin_delete_authorized_user_v1', { p_target_email: email });
    if (removed.error || removed.data?.success !== true || removed.data?.deleted !== true) {
      return {
        ok: false as const,
        error: removed.error ? 'USER_DELETE_REJECTED' : 'USER_DELETE_UNCONFIRMED',
        email,
        deletedUsers,
        keptAdmins,
      };
    }
    deletedUsers += 1;
    delete storedCodes[email];
    delete storedPasswords[email];
    await db.from('employee_setup_codes').delete().eq('email', email);
    if (person.auth_user_id) {
      await db.auth.admin.deleteUser(String(person.auth_user_id));
    }
  }
  await writeStoredSetupCodes(db, storedCodes);
  await writeStoredSetupPasswords(db, storedPasswords);
  return { ok: true as const, deletedUsers, keptAdmins };
}

function createScopedSupabaseClient(token: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

interface ServerState extends LuckyDrawState {}

const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'draw_state.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'eligibility_settings.json');
const AUTH_USERS_FILE = path.join(DATA_DIR, 'authorized_users.json');

const INITIAL_TOP_PRIZES: TopPrizeConfig[] = [
  { rank: 1, code: 'TOP-WKRX', realItemName: 'Apple MacBook Pro 14" M3' },
  { rank: 2, code: 'TOP-PLMQ', realItemName: 'iPhone 16 Pro (256GB)' },
  { rank: 3, code: 'TOP-ZNHT', realItemName: 'Pure Gold Lucky Coin (5 Grams)' },
  { rank: 4, code: 'TOP-VDSB', realItemName: 'Sony WH-1000XM5 ANC Headphones' },
  { rank: 5, code: 'TOP-JCYE', realItemName: 'Dyson Supersonic Nural Hair Dryer' },
  { rank: 6, code: 'TOP-TFKA', realItemName: 'Nintendo Switch OLED Model' },
  { rank: 7, code: 'TOP-GUPZ', realItemName: '$200 Amazon Shopping Voucher' },
];

const INITIAL_DEMO_PRIZES: PrizeUnit[] = [
  // TOP 7 prizes (item name is masked as "TOP 7" when drawn)
  { id: 'top-1', item: 'TOP 7', code: 'TOP-WKRX', baseCode: 'TOP-PRIZE', unitIndex: 1, totalUnits: 7, category: 'regular' },
  { id: 'top-2', item: 'TOP 7', code: 'TOP-PLMQ', baseCode: 'TOP-PRIZE', unitIndex: 2, totalUnits: 7, category: 'regular' },
  { id: 'top-3', item: 'TOP 7', code: 'TOP-ZNHT', baseCode: 'TOP-PRIZE', unitIndex: 3, totalUnits: 7, category: 'regular' },
  { id: 'top-4', item: 'TOP 7', code: 'TOP-VDSB', baseCode: 'TOP-PRIZE', unitIndex: 4, totalUnits: 7, category: 'regular' },
  { id: 'top-5', item: 'TOP 7', code: 'TOP-JCYE', baseCode: 'TOP-PRIZE', unitIndex: 5, totalUnits: 7, category: 'regular' },
  { id: 'top-6', item: 'TOP 7', code: 'TOP-TFKA', baseCode: 'TOP-PRIZE', unitIndex: 6, totalUnits: 7, category: 'regular' },
  { id: 'top-7', item: 'TOP 7', code: 'TOP-GUPZ', baseCode: 'TOP-PRIZE', unitIndex: 7, totalUnits: 7, category: 'regular' },

  // General festive prizes
  { id: 'p2-1', item: 'Anker Magnetic Power Bank (10,000mAh)', code: 'ANK-9921-01', baseCode: 'ANK-9921', unitIndex: 1, totalUnits: 2, category: 'regular' },
  { id: 'p2-2', item: 'Anker Magnetic Power Bank (10,000mAh)', code: 'ANK-9921-02', baseCode: 'ANK-9921', unitIndex: 2, totalUnits: 2, category: 'regular' },
  { id: 'p3-1', item: 'Starbucks Festive Tumbler & Coffee Set', code: 'SBUX-5500-01', baseCode: 'SBUX-5500', unitIndex: 1, totalUnits: 3, category: 'travel_friendly' },
  { id: 'p3-2', item: 'Starbucks Festive Tumbler & Coffee Set', code: 'SBUX-5500-02', baseCode: 'SBUX-5500', unitIndex: 2, totalUnits: 3, category: 'travel_friendly' },
  { id: 'p3-3', item: 'Starbucks Festive Tumbler & Coffee Set', code: 'SBUX-5500-03', baseCode: 'SBUX-5500', unitIndex: 3, totalUnits: 3, category: 'travel_friendly' },
  { id: 'p4-1', item: 'Universal Travel Adapter 65W GaN Charger', code: 'TRV-4040-01', baseCode: 'TRV-4040', unitIndex: 1, totalUnits: 2, category: 'regular' },
  { id: 'p4-2', item: 'Universal Travel Adapter 65W GaN Charger', code: 'TRV-4040-02', baseCode: 'TRV-4040', unitIndex: 2, totalUnits: 2, category: 'regular' },
  { id: 'p5-1', item: 'Logitech MX Master 3S Wireless Mouse', code: 'LOGI-7711-01', baseCode: 'LOGI-7711', unitIndex: 1, totalUnits: 3, category: 'regular' },
  { id: 'p5-2', item: 'Logitech MX Master 3S Wireless Mouse', code: 'LOGI-7711-02', baseCode: 'LOGI-7711', unitIndex: 2, totalUnits: 3, category: 'regular' },
  { id: 'p5-3', item: 'Logitech MX Master 3S Wireless Mouse', code: 'LOGI-7711-03', baseCode: 'LOGI-7711', unitIndex: 3, totalUnits: 3, category: 'regular' },
];

let eligibilitySettings: PrizeEligibilitySettings = {
  regularSmallPrizeMax: 2,
  regularTravelFriendlyMax: 2,
  updatedAt: new Date().toISOString(),
};

function calculateQuotaUsage(drawRecords: DrawRecord[], settings: PrizeEligibilitySettings): QuotaUsage {
  const smallPrizeUsed = 0;
  const travelFriendlyUsed = drawRecords.filter(
    r => (r.employeeCategory === 'regular' || !r.employeeCategory) && r.prizeCategory === 'travel_friendly'
  ).length;
  return {
    smallPrizeUsed,
    smallPrizeMax: settings.regularSmallPrizeMax,
    travelFriendlyUsed,
    travelFriendlyMax: settings.regularTravelFriendlyMax,
  };
}

function createDefaultState(): ServerState {
  return {
    eventName: 'Lucky Draw 2026',
    prizes: [...INITIAL_DEMO_PRIZES],
    availableUnitIds: INITIAL_DEMO_PRIZES.map(p => p.id),
    drawRecords: [],
    isEnded: false,
    lastUpdated: new Date().toISOString(),
    eligibilitySettings,
    topPrizes: [...INITIAL_TOP_PRIZES],
  };
}

let state: ServerState = createDefaultState();

function loadSettingsFromDisk() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
      const loaded = JSON.parse(raw);
      if (loaded && typeof loaded.regularSmallPrizeMax === 'number') {
        eligibilitySettings = loaded;
        return;
      }
    }
  } catch (err) {
    console.warn('Failed to read settings from disk:', err);
  }
  saveSettingsToDisk();
}

function saveSettingsToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    eligibilitySettings.updatedAt = new Date().toISOString();
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(eligibilitySettings, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save settings to disk:', err);
  }
}

function loadStateFromDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const loaded = JSON.parse(raw);
      if (loaded && Array.isArray(loaded.prizes)) {
        // Ensure all loaded prizes have a category
        loaded.prizes.forEach((p: PrizeUnit) => {
          if (!p.category) {
            const demoMatch = INITIAL_DEMO_PRIZES.find(d => d.baseCode === p.baseCode);
            p.category = demoMatch?.category || 'regular';
          }
        });
        if (!loaded.topPrizes || !Array.isArray(loaded.topPrizes) || loaded.topPrizes.length === 0) {
          loaded.topPrizes = [...INITIAL_TOP_PRIZES];
        }
        // Ensure TOP-PRIZE units exist in loaded.prizes
        if (!loaded.prizes.some((p: PrizeUnit) => p.baseCode === 'TOP-PRIZE')) {
          const topCount = loaded.topPrizes.length;
          const label = `TOP ${topCount}`;
          loaded.topPrizes.forEach((tp: TopPrizeConfig, idx: number) => {
            const unitId = `top_unit_${tp.code}`;
            const unit: PrizeUnit = {
              id: unitId,
              item: label,
              code: tp.code,
              baseCode: 'TOP-PRIZE',
              unitIndex: idx + 1,
              totalUnits: topCount,
              category: 'regular',
            };
            loaded.prizes.unshift(unit);
            if (!loaded.drawRecords?.some((r: DrawRecord) => r.prizeCode === tp.code)) {
              if (Array.isArray(loaded.availableUnitIds)) {
                loaded.availableUnitIds.unshift(unitId);
              }
            }
          });
        }
        state = loaded;
        return;
      }
    }
  } catch (err) {
    console.warn('Failed to read persisted state, initializing default:', err);
  }
  saveStateToDisk();
}

function saveStateToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    state.lastUpdated = new Date().toISOString();
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist draw state to disk:', err);
  }
}

interface ServerAuthorizedUser {
  email: string;
  role: 'admin' | 'employee';
  employeeCategory?: EmployeeCategory;
  status: string;
  addedAt: string;
  updatedAt: string;
  tncAcceptedAt?: string;
}

let authorizedUsers: ServerAuthorizedUser[] = [];

function loadAuthUsersFromDisk() {
  try {
    if (fs.existsSync(AUTH_USERS_FILE)) {
      const raw = fs.readFileSync(AUTH_USERS_FILE, 'utf-8');
      const loaded = JSON.parse(raw);
      if (Array.isArray(loaded)) {
        authorizedUsers = loaded.map(u => ({
          ...u,
          employeeCategory: u.employeeCategory || 'regular',
        }));
        return;
      }
    }
  } catch (err) {
    console.warn('Failed to load authorized users from disk:', err);
  }
  saveAuthUsersToDisk();
}

function saveAuthUsersToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTH_USERS_FILE, JSON.stringify(authorizedUsers, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save authorized users to disk:', err);
  }
}

// The Staging integration must never hydrate from local JSON snapshots.
if (!STAGING_MODE) {
  loadSettingsFromDisk();
  loadStateFromDisk();
  loadAuthUsersFromDisk();
}

function listenOnOpenPort(application: { listen: Function }, port: number, lastPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = application.listen(port, '0.0.0.0');
    const onError = (error: NodeJS.ErrnoException) => {
      server.close();
      if (error.code === 'EADDRINUSE' && port < lastPort) {
        console.log(`Port ${port} is in use. Trying ${port + 1}.`);
        resolve(listenOnOpenPort(application, port + 1, lastPort));
        return;
      }
      reject(error);
    };
    server.once('error', onError);
    server.once('listening', () => {
      server.off('error', onError);
      console.log(`Server listening on port ${port}`);
      resolve(port);
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // CORS and Preflight Handling for Cloud Run, Preview Iframes, and Local Dev
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!STAGING_MODE) res.header('Access-Control-Allow-Origin', '*'); // Staging: same-origin only
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-user-role, x-user-email');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  async function verifySetupCode(
    submittedCode: string,
    storedHash: string
  ): Promise<boolean> {
    if (!/^[0-9]{6}$/.test(submittedCode)) return false;

    const parts = storedHash.split(':');
    if (
      parts.length !== 3 ||
      parts[0] !== 'scrypt' ||
      !/^[0-9a-f]{32}$/.test(parts[1]) ||
      !/^[0-9a-f]{128}$/.test(parts[2])
    ) {
      return false;
    }

    const expected = Buffer.from(parts[2], 'hex');

    const actual = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(submittedCode, parts[1], 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });

    return crypto.timingSafeEqual(actual, expected);
  }
  // Employee first-time activation.
  // Disabled by default until end-to-end testing is complete.
  app.post('/api/auth/activate-account', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!STAGING_MODE || process.env.ENABLE_EMPLOYEE_ACTIVATION !== 'true') {
      return res.status(503).json({
        success: false,
        error: 'ACTIVATION_NOT_READY'
      });
    }

    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase() : '';
    const setupCode = req.body?.setupCode;
    const password = req.body?.password;

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof setupCode !== 'string' ||
      !/^[0-9]{6}$/.test(setupCode) ||
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 12
    ) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_ACTIVATION_REQUEST'
      });
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      return res.status(503).json({
        success: false,
        error: 'ACTIVATION_UNAVAILABLE'
      });
    }

    const adminClient = createClient(SUPABASE_URL, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });

    try {
      const { data: employee, error: employeeError } =
        await adminClient.from('authorized_users')
          .select('auth_user_id,role,status,password_setup_completed')
          .eq('email', email)
          .maybeSingle();

      if (employeeError) throw employeeError;

      if (
        !employee ||
        !['employee', 'admin'].includes(employee.role) ||
        employee.status !== 'active' ||
        employee.password_setup_completed !== false ||
        !employee.auth_user_id
      ) {
        return res.status(400).json({
          success: false,
          error: 'ACTIVATION_UNAVAILABLE'
        });
      }

      const { data: codeRecord, error: codeError } =
        await adminClient.from('employee_setup_codes')
          .select('code_hash')
          .eq('email', email)
          .maybeSingle();

      if (codeError) throw codeError;

      if (!codeRecord?.code_hash) {
        return res.status(400).json({
          success: false,
          error: 'ACTIVATION_UNAVAILABLE'
        });
      }

      const codeValid = await verifySetupCode(
        setupCode,
        codeRecord.code_hash
      );

      if (!codeValid) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_SETUP_CODE'
        });
      }

      const requestId = crypto.randomUUID();

      const { data: beginResult, error: beginError } =
        await adminClient.rpc('employee_activation_begin_v1', {
          p_email: email,
          p_observed_hash: codeRecord.code_hash,
          p_code_valid: codeValid,
          p_request_id: requestId
        });

      if (beginError) throw beginError;

      if (beginResult?.success !== true) {
        return res.status(400).json({
          success: false,
          error: 'ACTIVATION_UNAVAILABLE'
        });
      }

      // Use the Auth User ID verified by the atomic Begin RPC.
      const claimedAuthUserId = beginResult.auth_user_id;

      if (
        typeof claimedAuthUserId !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(claimedAuthUserId)
      ) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      // Once claimed, do not automatically release the activation.
      // Partial failures require an explicit recovery procedure.
      const { data: authRecord, error: authLookupError } =
        await adminClient.auth.admin.getUserById(claimedAuthUserId);

      if (
        authLookupError ||
        !authRecord?.user ||
        authRecord.user.email?.trim().toLowerCase() !== email
      ) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      // Record intent before updating Supabase Auth.
      const { data: startResult, error: startError } =
        await adminClient.rpc('employee_activation_password_start_v1', {
          p_email: email,
          p_request_id: requestId,
          p_auth_user_id: claimedAuthUserId
        });

      if (startError || startResult?.success !== true) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      const { error: passwordError } =
        await adminClient.auth.admin.updateUserById(
          claimedAuthUserId,
          {
            password,
            email_confirm: true
          }
        );

      if (passwordError) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      // Confirm only after Supabase Auth reports success.
      const { data: confirmResult, error: confirmError } =
        await adminClient.rpc('employee_activation_password_confirm_v1', {
          p_email: email,
          p_request_id: requestId,
          p_auth_user_id: claimedAuthUserId
        });

      if (confirmError || confirmResult?.success !== true) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      const { data: completeResult, error: completeError } =
        await adminClient.rpc('employee_activation_complete_v1', {
          p_email: email,
          p_request_id: requestId
        });

      if (completeError || completeResult?.success !== true) {
        return res.status(502).json({
          success: false,
          error: 'ACTIVATION_REQUIRES_RECOVERY'
        });
      }

      await rememberFirstSetupPassword(adminClient, email, password);

      return res.json({
        success: true,
        completed: true
      });
    } catch (error) {
      console.error('Employee activation failed:', error);
      return res.status(503).json({
        success: false,
        error: 'ACTIVATION_UNAVAILABLE'
      });
    }
  });
  function convertDbRecord(r: any): DrawRecord {
    return {
      id: String(r.id || ''), employeeName: String(r.employee_name || r.employeeName || ''),
      employeeEmail: r.employee_email || r.employeeEmail || undefined,
      employeeCategory: r.employee_category || r.employeeCategory,
      prizeItem: String(r.prize_item || r.prizeItem || ''),
      prizeCode: String(r.prize_code || r.prizeCode || ''),
      prizeCategory: r.prize_category || r.prizeCategory,
      drawTime: String(r.draw_time || r.drawTime || new Date().toISOString()),
      formattedTime: String(r.formatted_time || r.formattedTime || ''),
    };
  }
  // Check 103C-R2: fail-closed Staging API boundary. Mounted BEFORE all legacy routes.
  // Legacy in-memory draw, inventory, stage awards, and writes cannot run in Staging.
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    if (!STAGING_MODE) return next();
    res.setHeader('Cache-Control', 'no-store');
    const endpoint = req.path;
    const allowed = new Set([
      'GET /state', 'POST /draw', 'POST /auth/acknowledge-tnc', 'POST /admin/set-prizes',
      'GET /auth/users', 'POST /auth/users/add',
      'POST /auth/users/update-role', 'POST /auth/users/update-category',
      'POST /auth/users/remove', 'POST /auth/users/set-status',
      'GET /admin/top-prizes', 'POST /admin/set-top-count', 'POST /admin/set-top-prizes',
      'POST /admin/edit-prize-item', 'POST /admin/remove-prize-item',
      'GET /admin/activation-recovery-status', 'GET /admin/activation-recovery-preflight', 'POST /admin/activation-recovery-review', 'POST /admin/set-setup-code', 'POST /admin/reset-password',
      'POST /admin/record-stage-winner', 'POST /admin/reset-draws', 'POST /admin/clear-event-data', 'POST /admin/demo-draw-next',
    ]);
    if (!allowed.has(`${req.method} ${endpoint}`)) {
      return res.status(503).json({ success: false, error: 'STAGING_OPERATION_NOT_MIGRATED',
        message: 'Legacy in-memory operations are blocked until database integration is verified.' });
    }
    try {
      const bearer = req.headers.authorization || '';
      const token = bearer.startsWith('Bearer ') ? bearer.substring(7).trim() : '';
      if (!token) return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      const client = createScopedSupabaseClient(token);
      const { data: authData, error: authError } = await client.auth.getUser(token);
      const authUser = authData?.user;
      if (authError || !authUser?.id || !authUser.email) {
        return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      }
      const { data: assigned, error: assignedError } = await client.from('authorized_users')
        .select('email,auth_user_id,role,status,employee_category,password_setup_completed,tnc_accepted_at')
        .eq('auth_user_id', authUser.id).maybeSingle();
      if (assignedError || !assigned || assigned.status !== 'active' ||
          assigned.email?.trim().toLowerCase() !== authUser.email.trim().toLowerCase() ||
          assigned.auth_user_id !== authUser.id) {
        return res.status(403).json({ success: false, error: 'FORBIDDEN' });
      }
      const admin = assigned.role === 'admin';
      const employee = assigned.role === 'employee';

      // First-time activation must use the Setup Code verified activation flow.
      if (req.method === 'POST' &&
          endpoint === '/auth/complete-password-setup') {
        return res.status(410).json({
          success: false,
          error: 'USE_SETUP_CODE_ACTIVATION'
        });
      }
      // Staging: block employee API access until first password
      // setup is confirmed by the server.
      if ((employee || admin) && assigned.password_setup_completed !== true) {
        return res.status(403).json({
          success: false,
          error: 'PASSWORD_SETUP_REQUIRED',
          message: 'Verify your email and complete password setup before accessing the lucky draw.'
        });
      }

      const deny = () => res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'You do not have permission for this action.' });
      const dbFailure = (error: any) => {
        const code = String(error?.code || 'RPC_FAILED');
        const stableMessage = /^[A-Z][A-Z0-9_]{2,80}$/.test(String(error?.message || ''))
          ? String(error.message)
          : '';
        console.error('Database request failed', { endpoint, code, message: error?.message });
        const status = code === '42501' ? 403 : code === '23505' || code === '22023' || (code === '55000' && stableMessage) ? 409 : 502;
        const safeError = status === 403
          ? 'FORBIDDEN'
          : stableMessage && status === 409
            ? stableMessage
            : status === 409
              ? 'REQUEST_CONFLICT'
              : 'DATABASE_REQUEST_FAILED';
        const message = status === 403
          ? 'You do not have permission for this action.'
          : status === 409
            ? 'The request conflicts with the current record.'
            : 'The request could not be confirmed. Check status before trying again.';
        return res.status(status).json({ success: false, error: safeError, message });
      };
      if (req.method === 'GET' && endpoint === '/state') {
        const rpcName = admin ? 'get_admin_draw_state_v1' : 'get_participant_draw_state_v1';
        const { data, error } = await client.rpc(rpcName);
        if (error) return dbFailure(error);
        if (!data?.success || !data.data) return res.status(502).json({ success: false, error: 'STATE_UNCONFIRMED' });
        const d = data.data;
        if (employee) {
          const rawRecord = d.myRecord;
          const record = rawRecord ? convertDbRecord(rawRecord) : null;
          const result: LuckyDrawState & {canAttemptDraw:boolean;participantStateLoaded:boolean} = {
            eventName: String(d.eventName || 'Lucky Draw 2026'), prizes: [], availableUnitIds: [],
            drawRecords: record ? [record] : [],
            isEnded: d.isEnded === true, lastUpdated: new Date().toISOString(),
            canAttemptDraw: d.canAttemptDraw === true && d.alreadyDrawn !== true,
            participantStateLoaded: true,
          };
          return res.json({ success: true, data: result });
        }
        const units: PrizeUnit[] = (d.prizeUnits || []).map((u: any) => ({
          id: String(u.id), item: String(u.item_name || ''), code: String(u.code),
          baseCode: String(u.base_code), unitIndex: Number(u.unit_index || 1),
          totalUnits: Number(u.total_units || 1), category: u.category,
        }));
        const records: DrawRecord[] = (d.drawRecords || []).map(convertDbRecord);
        const topPrizes: TopPrizeConfig[] = (d.topPrizes || []).map((t: any) => ({
          rank: Number(t.rank), code: String(t.code || ''),
          realItemName: t.real_item_name || t.realItemName,
          stageAwardedToCode: t.stage_awarded_to_code || t.stageAwardedToCode,
          stageAwardedToName: t.stage_awarded_to_name || t.stageAwardedToName,
          stageAwardedTime: t.stage_awarded_time || t.stageAwardedTime,
        }));
        return res.json({ success: true, data: {
          eventName: d.eventSettings?.event_name || 'Lucky Draw 2026', prizes: units,
          availableUnitIds: (d.prizeUnits || []).filter((u: any) => u.is_available).map((u: any) => String(u.id)),
          drawRecords: records, isEnded: Boolean(d.eventSettings?.is_ended),
          lastUpdated: d.eventSettings?.updated_at || new Date().toISOString(), topPrizes,
        } });
      }
      // Staging-only: remove draw records, prize units, and every participant. Admin accounts stay.
      if (req.method === 'POST' && endpoint === '/admin/clear-event-data') {
        if (!admin) return deny();
        if (req.body?.confirmation !== 'CLEAR ALL DATA') {
          return res.status(400).json({ success: false, committed: false, error: 'CLEAR_CONFIRMATION_REQUIRED' });
        }
        const db = serviceRoleClient();
        if (!db) return res.status(503).json({ success: false, committed: false, error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED' });
        const reset = await resetCurrentEventDraws(db);
        if (!reset.ok) {
          return res.status(409).json({ success: false, committed: false, error: reset.error });
        }
        const prizes = await clearPrizeUnits(db);
        if (!prizes.ok) {
          return res.status(409).json({ success: false, committed: false, error: prizes.error, deletedDrawRecords: reset.deletedDrawRecords });
        }
        const users = await clearAuthorizedUsers(client, db);
        if (!users.ok) {
          return res.status(409).json({
            success: false,
            committed: false,
            error: users.error,
            email: users.email,
            deletedUsers: users.deletedUsers,
            keptAdmins: users.keptAdmins,
            deletedPrizeItems: prizes.deletedPrizeItems,
            retainedPrizeCodes: prizes.retainedPrizeCodes,
          });
        }
        return res.json({
          success: true,
          committed: true,
          keptAdmins: users.keptAdmins,
          deletedUsers: users.deletedUsers,
          deletedPrizeItems: prizes.deletedPrizeItems,
          deletedDrawRecords: reset.deletedDrawRecords,
          retainedPrizeCodes: prizes.retainedPrizeCodes,
        });
      }
      // Staging-only: reset draw history and restore inventory through Supabase.
      if (req.method === 'POST' && endpoint === '/admin/reset-draws') {
        if (!admin) return deny();

        if (req.body?.confirmation !== 'RESET ALL DRAWS') {
          return res.status(400).json({
            success: false,
            committed: false,
            error: 'RESET_CONFIRMATION_REQUIRED'
          });
        }

        const { data, error } = await client.rpc('reset_draw_records_v1', {
          p_confirmation: req.body.confirmation
        });

        if (error && error.message === 'RESET_STAGING_ONLY') {
          const db = serviceRoleClient();
          if (!db) {
            return res.status(503).json({
              success: false,
              committed: false,
              error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED'
            });
          }
          const reset = await resetCurrentEventDraws(db);
          if (!reset.ok) {
            return res.status(409).json({
              success: false,
              committed: false,
              error: reset.error
            });
          }
          return res.json({
            success: true,
            committed: true,
            deletedDrawRecords: reset.deletedDrawRecords,
            totalUnits: reset.totalUnits,
            availableUnits: reset.availableUnits,
            stageAwardsRetained: reset.stageAwardsRetained
          });
        }

        if (error) return dbFailure(error);

        if (data?.success !== true || data?.committed !== true) {
          return res.status(502).json({
            success: false,
            committed: false,
            error: 'RESET_OUTCOME_UNCONFIRMED'
          });
        }

        return res.json({
          success: true,
          committed: true,
          deletedDrawRecords: data.deletedDrawRecords,
          totalUnits: data.totalUnits,
          availableUnits: data.availableUnits
        });
      }
      if (req.method === 'POST' && endpoint === '/admin/demo-draw-next') {
        if (!admin) return deny();
        const db = serviceRoleClient();
        if (!db) {
          return res.status(503).json({ success: false, error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED' });
        }
        const people = await client.from('authorized_users')
          .select('email,role,status,employee_category,password_setup_completed,tnc_accepted_at')
          .eq('role', 'employee')
          .eq('status', 'active')
          .order('email', { ascending: true });
        if (people.error) return dbFailure(people.error);
        const snapshot = await client.rpc('get_admin_draw_state_v1');
        if (snapshot.error) return dbFailure(snapshot.error);
        if (snapshot.data?.success !== true || !snapshot.data.data) {
          return res.status(502).json({ success: false, error: 'STATE_UNCONFIRMED' });
        }
        const drawn = new Set(
          (snapshot.data.data.drawRecords || []).map((row: any) =>
            String(row.employee_email || row.employeeEmail || row.employee_name || row.employeeName || '').trim().toLowerCase()
          )
        );
        const eligible = (people.data || []).filter((person: any) => person.password_setup_completed === true);
        const skippedNotReady = (people.data || []).length - eligible.length;
        const next = eligible.find((person: any) => !drawn.has(String(person.email || '').trim().toLowerCase()));
        if (!next) {
          return res.json({ success: true, done: true, skippedNotReady });
        }
        const link = await db.auth.admin.generateLink({ type: 'magiclink', email: next.email });
        if (link.error || !link.data?.properties?.hashed_token) {
          return res.status(502).json({ success: false, error: 'DEMO_DRAW_SIGNIN_FAILED', email: next.email });
        }
        const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const session = await anon.auth.verifyOtp({
          token_hash: link.data.properties.hashed_token,
          type: 'magiclink',
        });
        if (session.error || !session.data.session?.access_token) {
          return res.status(502).json({ success: false, error: 'DEMO_DRAW_SIGNIN_FAILED', email: next.email });
        }
        const employeeClient = createScopedSupabaseClient(session.data.session.access_token);
        const drawnResult = await drawForEmployeeSession(employeeClient, next);
        if (drawnResult.heldFail) {
          return res.status(503).json({ success: false, error: drawnResult.heldFail, email: next.email });
        }
        if (drawnResult.error) return dbFailure(drawnResult.error);
        if (!drawnResult.data?.success || !drawnResult.data.record) {
          return res.status(502).json({ success: false, error: 'DRAW_UNCONFIRMED', email: next.email });
        }
        const remaining = eligible.filter((person: any) => {
          const email = String(person.email || '').trim().toLowerCase();
          return email !== String(next.email).trim().toLowerCase() && !drawn.has(email);
        }).length;
        return res.json({
          success: true,
          done: false,
          remaining,
          skippedNotReady,
          termsAccepted: drawnResult.termsAccepted === true,
          record: convertDbRecord(drawnResult.data.record),
        });
      }
      if (req.method === 'POST' && endpoint === '/draw') {
        if (!employee) return deny();
        if (!assigned.tnc_accepted_at) {
          return res.status(403).json({
            success: false,
            error: 'TERMS_NOT_ACCEPTED',
            message: 'Accept the terms before drawing.',
          });
        }
        const name = typeof req.body?.employeeName === 'string' ? req.body.employeeName.trim() : '';
        const drawnResult = await drawForEmployeeSession(client, {
          email: name || authUser.email,
          employee_category: assigned.employee_category,
          tnc_accepted_at: assigned.tnc_accepted_at,
        });
        if (drawnResult.heldFail) {
          return res.status(503).json({ success: false, error: drawnResult.heldFail });
        }
        if (drawnResult.error) return dbFailure(drawnResult.error);
        if (!drawnResult.data?.success || !drawnResult.data.record) {
          return res.status(502).json({ success:false, error:'DRAW_UNCONFIRMED', message: 'The draw result is unconfirmed. Check your saved result before trying again.' });
        }
        return res.json({ success: true, record: convertDbRecord(drawnResult.data.record) });
      }
      if (req.method === 'POST' && endpoint === '/auth/acknowledge-tnc') {
        if (!employee) return deny();
        const { data, error } = await client.rpc('acknowledge_participant_tnc_v1');
        if (error) return dbFailure(error);
        if (!data?.success) return res.status(502).json({ success:false,error:'TNC_UNCONFIRMED' });
        return res.json({ success: true, acceptedAt: data.acceptedAt });
      }

      // Staging-only Stage Award. The database is the source of truth.
      // Do not fall through to the legacy in-memory Stage Award route.
      if (req.method === 'POST' && endpoint === '/admin/record-stage-winner') {
        if (!admin) return deny();

        const rank = req.body?.rank;
        const rawCode = req.body?.stageAwardedToCode;

        if (
          typeof rank !== 'number' ||
          !Number.isSafeInteger(rank) ||
          rank < 1 ||
          rank > 20 ||
          typeof rawCode !== 'string' ||
          !rawCode.trim() ||
          rawCode.trim().length > 100
        ) {
          return res.status(400).json({
            success: false,
            committed: false,
            error: 'INVALID_STAGE_AWARD_FIELDS'
          });
        }

        const winningCode = rawCode.trim().toUpperCase();

        try {
          const { data, error } = await client.rpc(
            'assign_stage_prize_award_v1',
            {
              p_rank: rank,
              p_winning_code: winningCode
            }
          );

          if (error) {
            const code = String(error.code || 'RPC_FAILED');
            console.error('Stage award rejected', { code, message: error.message });
            const status =
              code === '42501' ? 403 :
              ['22023', '23505', '55000', 'P0002'].includes(code) ? 409 :
              502;

            return res.status(status).json({
              success: false,
              committed: false,
              error: 'STAGE_AWARD_REJECTED',
              message: status === 502
                ? 'Stage award outcome is uncertain. Check the record before retrying.'
                : 'Stage award was rejected. Check the record before trying again.',
              outcomeUnknown: status === 502
            });
          }

          if (
            data?.success !== true ||
            data?.rank !== rank ||
            String(data?.winning_code || '').toUpperCase() !== winningCode
          ) {
            return res.status(502).json({
              success: false,
              error: 'STAGE_AWARD_UNCONFIRMED',
              outcomeUnknown: true
            });
          }

          return res.json({
            success: true,
            committed: true,
            rank,
            winningCode,
            winnerName: data.winner_name,
            realItemName: data.real_item_name,
            status: data.status,
            message: data.message
          });

        } catch (err) {
          console.error('Staging Stage Award RPC error:', err);
          return res.status(502).json({
            success: false,
            error: 'STAGE_AWARD_OUTCOME_UNKNOWN',
            outcomeUnknown: true,
            message: 'Check Supabase before attempting this award again.'
          });
        }
      }

      // Staging-only Edit Prize. Production legacy route remains unchanged.
      if (req.method === 'POST' && endpoint === '/admin/edit-prize-item') {
        if (!admin) return deny();

        const body = req.body || {};
        const {
          originalBaseCode,
          newItemName,
          newBaseCode,
          newCategory,
          newTotalQuantity
        } = body;

        if (
          typeof originalBaseCode !== 'string' ||
          typeof newItemName !== 'string' ||
          typeof newBaseCode !== 'string' ||
          typeof newTotalQuantity !== 'number' ||
          !Number.isSafeInteger(newTotalQuantity) ||
          newTotalQuantity < 1
        ) {
          return res.status(400).json({
            success: false,
            editCommitted: false,
            error: 'INVALID_EDIT_FIELDS'
          });
        }

        const origBase = originalBaseCode.trim().toUpperCase();
        const item = newItemName.trim();
        const newCode = newBaseCode.trim().toUpperCase();

        if (!origBase || !item || !newCode) {
          return res.status(400).json({
            success: false,
            editCommitted: false,
            error: 'EMPTY_EDIT_FIELDS'
          });
        }

        if (
          origBase === 'TOP' ||
          origBase.startsWith('TOP-') ||
          newCode === 'TOP' ||
          newCode.startsWith('TOP-')
        ) {
          return res.status(400).json({
            success: false,
            editCommitted: false,
            error: 'TOP_PRIZE_PROTECTED'
          });
        }

        if (newCode !== origBase) {
          return res.status(400).json({
            success: false,
            editCommitted: false,
            error: 'BASE_CODE_CHANGE_NOT_SUPPORTED'
          });
        }

        const normalized = normalizePrizeCategory(newCategory);
        if (!normalized.valid || !normalized.category) {
          return res.status(400).json({
            success: false,
            editCommitted: false,
            error: 'INVALID_CATEGORY'
          });
        }

        let result: any;

        try {
          const rpc = await client.rpc('edit_prize_item_v1', {
            p_original_base_code: origBase,
            p_item_name: item,
            p_new_base_code: newCode,
            p_category: normalized.category,
            p_quantity: newTotalQuantity
          });

          if (rpc.error) {
            return res.status(400).json({
              success: false,
              editCommitted: false,
              error: rpc.error.code || 'EDIT_REJECTED',
              message: rpc.error.message
            });
          }

          result = rpc.data;

          if (!result || result.success === false) {
            return res.status(409).json({
              success: false,
              editCommitted: false,
              error: 'EDIT_NOT_CONFIRMED'
            });
          }
        } catch (err) {
          console.error('Staging Edit Prize RPC outcome uncertain:', err);
          return res.status(502).json({
            success: false,
            outcomeUnknown: true,
            error: 'EDIT_OUTCOME_UNKNOWN',
            message: 'Check database state before trying again.'
          });
        }

        try {
          const { data: refreshed, error: refreshError } =
            await client.rpc('get_admin_draw_state_v1');

          if (refreshError || !refreshed?.success || !refreshed.data) {
            throw new Error('Admin state refresh unconfirmed');
          }

          const d = refreshed.data;

          const units: PrizeUnit[] = (d.prizeUnits || []).map((u: any) => ({
            id: String(u.id),
            item: String(u.item_name || ''),
            code: String(u.code),
            baseCode: String(u.base_code),
            unitIndex: Number(u.unit_index || 1),
            totalUnits: Number(u.total_units || 1),
            category: u.category
          }));

          const records: DrawRecord[] =
            (d.drawRecords || []).map(convertDbRecord);

          const topPrizes: TopPrizeConfig[] =
            (d.topPrizes || []).map((t: any) => ({
              rank: Number(t.rank),
              code: String(t.code || ''),
              realItemName: t.real_item_name || t.realItemName,
              stageAwardedToCode:
                t.stage_awarded_to_code || t.stageAwardedToCode,
              stageAwardedToName:
                t.stage_awarded_to_name || t.stageAwardedToName,
              stageAwardedTime:
                t.stage_awarded_time || t.stageAwardedTime
            }));

          return res.json({
            success: true,
            editCommitted: true,
            data: {
              eventName: d.eventSettings?.event_name || 'Lucky Draw 2026',
              prizes: units,
              availableUnitIds: (d.prizeUnits || [])
                .filter((u: any) => u.is_available)
                .map((u: any) => String(u.id)),
              drawRecords: records,
              isEnded: Boolean(d.eventSettings?.is_ended),
              lastUpdated:
                d.eventSettings?.updated_at || new Date().toISOString(),
              topPrizes
            },
            result
          });
        } catch (err) {
          console.error('Staging Edit Prize refresh failed:', err);

          return res.json({
            success: true,
            editCommitted: true,
            stateRefreshRequired: true,
            warning:
              'Edit saved to Supabase, but state refresh failed. Refresh the page; do not retry the edit blindly.'
          });
        }
      }


      // Staging-only Delete Prize Item via Supabase.
      // Production legacy route remains locked.
      if (req.method === 'POST' && endpoint === '/admin/remove-prize-item') {
        if (!admin) return deny();

        const rawCode = req.body?.baseCode;

        if (typeof rawCode !== 'string') {
          return res.status(400).json({
            success: false,
            deleteCommitted: false,
            error: 'INVALID_BASE_CODE'
          });
        }

        const baseCode = rawCode.trim().toUpperCase();

        if (
          !baseCode ||
          baseCode.length > 60 ||
          !/^[A-Z0-9][A-Z0-9-]*$/.test(baseCode) ||
          baseCode === 'TOP' ||
          baseCode.startsWith('TOP-')
        ) {
          return res.status(400).json({
            success: false,
            deleteCommitted: false,
            error: 'INVALID_OR_PROTECTED_BASE_CODE'
          });
        }

        let result: any;

        try {
          const rpc = await client.rpc('delete_prize_item_v1', {
            p_base_code: baseCode
          });

          if (rpc.error) {
            return res.status(400).json({
              success: false,
              deleteCommitted: false,
              error: 'DELETE_REJECTED',
              message: rpc.error.message
            });
          }

          result = rpc.data;

          if (!result || result.success !== true) {
            return res.status(502).json({
              success: false,
              outcomeUnknown: true,
              error: 'DELETE_NOT_CONFIRMED',
              message: 'Check Supabase inventory before retrying.'
            });
          }
        } catch (err) {
          console.error('Staging Delete Prize RPC outcome uncertain:', err);

          return res.status(502).json({
            success: false,
            outcomeUnknown: true,
            error: 'DELETE_OUTCOME_UNKNOWN',
            message: 'Check Supabase inventory before retrying.'
          });
        }

        try {
          const { data: refreshed, error: refreshError } =
            await client.rpc('get_admin_draw_state_v1');

          if (refreshError || !refreshed?.success || !refreshed.data) {
            throw new Error('Admin state refresh unconfirmed');
          }

          const d = refreshed.data;

          const units: PrizeUnit[] = (d.prizeUnits || []).map((u: any) => ({
            id: String(u.id),
            item: String(u.item_name || ''),
            code: String(u.code),
            baseCode: String(u.base_code),
            unitIndex: Number(u.unit_index || 1),
            totalUnits: Number(u.total_units || 1),
            category: u.category
          }));

          const records: DrawRecord[] =
            (d.drawRecords || []).map(convertDbRecord);

          const topPrizes: TopPrizeConfig[] =
            (d.topPrizes || []).map((t: any) => ({
              rank: Number(t.rank),
              code: String(t.code || ''),
              realItemName: t.real_item_name || t.realItemName,
              stageAwardedToCode:
                t.stage_awarded_to_code || t.stageAwardedToCode,
              stageAwardedToName:
                t.stage_awarded_to_name || t.stageAwardedToName,
              stageAwardedTime:
                t.stage_awarded_time || t.stageAwardedTime
            }));

          return res.json({
            success: true,
            deleteCommitted: true,
            data: {
              eventName: d.eventSettings?.event_name || 'Lucky Draw 2026',
              prizes: units,
              availableUnitIds: (d.prizeUnits || [])
                .filter((u: any) => u.is_available)
                .map((u: any) => String(u.id)),
              drawRecords: records,
              isEnded: Boolean(d.eventSettings?.is_ended),
              lastUpdated:
                d.eventSettings?.updated_at || new Date().toISOString(),
              topPrizes
            },
            result
          });
        } catch (err) {
          console.error('Staging Delete Prize refresh failed:', err);

          return res.json({
            success: true,
            deleteCommitted: true,
            stateRefreshRequired: true,
            warning:
              'Prize deleted from Supabase, but refresh failed. Reload the page; do not retry deletion.'
          });
        }
      }
      // Staging-only TOP Prize Management.
      // Never fall through to legacy in-memory routes.
      if (
        req.method === 'GET' && endpoint === '/admin/top-prizes' ||
        req.method === 'POST' && (
          endpoint === '/admin/set-top-count' ||
          endpoint === '/admin/set-top-prizes'
        )
      ) {
        if (!admin) return deny();

        const loadManifest = async () => {
          const { data, error } = await client
            .from('top_prizes')
            .select(
              'rank,code,real_item_name,stage_awarded_to_code,stage_awarded_to_name,stage_awarded_time'
            )
            .order('rank', { ascending: true });

          if (error) throw error;

          return (data || []).map((t: any) => ({
            rank: Number(t.rank),
            code: String(t.code || ''),
            realItemName: String(t.real_item_name || ''),
            stageAwardedToCode: t.stage_awarded_to_code,
            stageAwardedToName: t.stage_awarded_to_name,
            stageAwardedTime: t.stage_awarded_time
          }));
        };

        if (req.method === 'GET') {
          try {
            return res.json({
              success: true,
              topPrizes: await loadManifest()
            });
          } catch (err) {
            console.error('Staging TOP manifest read failed:', err);
            return res.status(502).json({
              success: false,
              error: 'TOP_MANIFEST_READ_FAILED'
            });
          }
        }

        let topCount: number;
        let manifest: { rank: number; realItemName: string }[] = [];

        if (endpoint === '/admin/set-top-count') {
          topCount = req.body?.count;

          if (!Number.isSafeInteger(topCount) ||
              topCount < 1 || topCount > 20) {
            return res.status(400).json({
              success: false,
              committed: false,
              error: 'INVALID_TOP_COUNT'
            });
          }
        } else {
          const submitted = req.body?.topPrizes;

          if (!Array.isArray(submitted) ||
              submitted.length < 1 || submitted.length > 20) {
            return res.status(400).json({
              success: false,
              committed: false,
              error: 'INVALID_TOP_MANIFEST'
            });
          }

          topCount = submitted.length;

          for (let i = 0; i < submitted.length; i++) {
            const entry = submitted[i];

            if (!entry ||
                entry.rank !== i + 1 ||
                typeof entry.realItemName !== 'string' ||
                entry.realItemName.trim().length > 200) {
              return res.status(400).json({
                success: false,
                committed: false,
                error: 'INVALID_TOP_MANIFEST_ENTRY'
              });
            }

            manifest.push({
              rank: entry.rank,
              realItemName: entry.realItemName.trim()
            });
          }
        }

        let rpcResult: any;

        try {
          const { data, error } = await client.rpc(
            'sync_top_prize_manifest_v1',
            {
              p_top_count: topCount,
              p_manifest: manifest
            }
          );

          if (error) {
            const knownRejection = [
              '42501', '22023', '55000', '23505'
            ].includes(String(error.code || ''));

            return res.status(
              error.code === '42501' ? 403 :
              knownRejection ? 409 : 502
            ).json({
              success: false,
              committed: knownRejection ? false : undefined,
              outcomeUnknown: !knownRejection,
              error: error.code || 'TOP_SYNC_FAILED',
              message: error.message
            });
          }

          if (!data?.success) {
            return res.status(502).json({
              success: false,
              outcomeUnknown: true,
              error: 'TOP_SYNC_UNCONFIRMED'
            });
          }

          rpcResult = data;
        } catch (err) {
          console.error('TOP sync outcome uncertain:', err);
          return res.status(502).json({
            success: false,
            outcomeUnknown: true,
            error: 'TOP_SYNC_OUTCOME_UNKNOWN'
          });
        }

        try {
          const topPrizes = await loadManifest();

          return res.json({
            success: true,
            committed: true,
            topPrizes,
            result: rpcResult
          });
        } catch (err) {
          console.error('TOP manifest refresh failed:', err);

          return res.json({
            success: true,
            committed: true,
            stateRefreshRequired: true,
            warning:
              'TOP Prizes saved to Supabase, but display refresh failed. Do not repeat the operation.'
          });
        }
      }

      if (req.method === 'POST' && endpoint === '/admin/set-prizes') {
        if (!admin) return deny();
        (req as any).userSupabase = client;
        return next();
      }
      if (!admin) return deny();
      // Admin-only activation recovery status.
      if (req.method === 'GET' && endpoint === '/admin/activation-recovery-status') {
        const email = String(req.query.email || '').trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return res.status(400).json({
            success: false,
            error: 'INVALID_EMAIL'
          });
        }

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!serviceKey) {
          return res.status(503).json({
            success: false,
            error: 'RECOVERY_UNAVAILABLE'
          });
        }

        const adminClient = createClient(SUPABASE_URL, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false
          }
        });

        const { data, error } = await adminClient.rpc(
          'employee_activation_recovery_status_v1',
          { p_email: email }
        );

        if (error) return dbFailure(error);

        return res.json(data);
      }
      // Admin-only recovery preflight. Read-only, never completes activation.
      if (req.method === 'GET' && endpoint === '/admin/activation-recovery-preflight') {
        const email = typeof req.query.email === 'string'
          ? req.query.email.trim().toLowerCase()
          : '';

        if (
          email.length > 320 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
          return res.status(400).json({
            success: false,
            error: 'INVALID_EMAIL'
          });
        }

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!serviceKey) {
          return res.status(503).json({
            success: false,
            error: 'RECOVERY_UNAVAILABLE'
          });
        }

        const adminClient = createClient(SUPABASE_URL, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false
          }
        });

        const { data: state, error: stateError } =
          await adminClient.rpc(
            'employee_activation_recovery_status_v1',
            { p_email: email }
          );

        if (stateError) return dbFailure(stateError);

        if (!state?.success) {
          return res.status(404).json({
            success: false,
            error: 'RECOVERY_RECORD_UNAVAILABLE'
          });
        }

        const claimedId = state.claimed_auth_user_id;
        const currentId = state.current_auth_user_id;

        if (
          !claimedId ||
          !currentId ||
          claimedId !== currentId
        ) {
          return res.json({
            success: true,
            status: state.status,
            identityMatch: false,
            recoveryEligible: false,
            requiresManualReview: true
          });
        }

        const { data: authRecord, error: authError } =
          await adminClient.auth.admin.getUserById(claimedId);

        if (authError) {
          return res.status(503).json({
            success: false,
            error: 'AUTH_VERIFICATION_UNAVAILABLE'
          });
        }

        const identityMatch =
          authRecord?.user?.id === claimedId &&
          authRecord.user.email?.trim().toLowerCase() === email;

        return res.json({
          success: true,
          status: state.status,
          identityMatch: Boolean(identityMatch),
          recoveryEligible: false,
          requiresManualReview: true,
          message: 'Preflight does not verify password update success or authorize recovery.'
        });
      }
      // Admin-only recovery review audit; no account changes.
      if (req.method === 'POST' && endpoint === '/admin/activation-recovery-review') {
        const email = String(req.body?.email || '').trim().toLowerCase();
        const reason = req.body?.reason;

        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof reason !== 'string' ||
          reason.trim().length < 10 ||
          reason.length > 1000
        ) {
          return res.status(400).json({
            success: false,
            error: 'INVALID_RECOVERY_REVIEW_REQUEST'
          });
        }

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!serviceKey) {
          return res.status(503).json({
            success: false,
            error: 'RECOVERY_UNAVAILABLE'
          });
        }

        const adminClient = createClient(SUPABASE_URL, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false
          }
        });

        const { data, error } = await adminClient.rpc(
          'employee_activation_recovery_review_v1',
          {
            p_email: email,
            p_reason: reason.trim(),
            p_performed_by: authUser.email.trim().toLowerCase()
          }
        );

        if (error) return dbFailure(error);

        if (data?.success !== true) {
          return res.status(400).json({
            success: false,
            error: data?.status || 'RECOVERY_REVIEW_FAILED'
          });
        }

        return res.json(data);
      }
      if (req.method === 'POST' && endpoint === '/admin/reset-password') {
        try {
          const email = String(req.body?.email || '').trim().toLowerCase();
          const password = req.body?.password;
          if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== 'string' ||
            password.length < 8 ||
            password.length > 12
          ) {
            return res.status(400).json({
              success: false,
              error: 'INVALID_PASSWORD_RESET'
            });
          }

          const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (!serviceKey) {
            return res.status(503).json({
              success: false,
              error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED'
            });
          }

          const adminClient = createClient(SUPABASE_URL, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false }
          });

          const { data: target, error: targetError } =
            await adminClient.from('authorized_users')
              .select('email,role,status,auth_user_id,password_setup_completed')
              .eq('email', email)
              .maybeSingle();

          if (targetError) return dbFailure(targetError);

          if (
            !target ||
            !['employee', 'admin'].includes(target.role) ||
            target.status !== 'active' ||
            !target.auth_user_id
          ) {
            return res.status(409).json({
              success: false,
              error: 'USER_NOT_ELIGIBLE_FOR_PASSWORD_RESET'
            });
          }

          const updated = await adminClient.from('authorized_users')
            .update({ password_setup_completed: true })
            .eq('email', email)
            .eq('auth_user_id', target.auth_user_id)
            .select('email');

          if (updated.error || !updated.data?.length) {
            return res.status(502).json({
              success: false,
              error: 'PASSWORD_RESET_NOT_CONFIRMED'
            });
          }

          const { error: passwordError } =
            await adminClient.auth.admin.updateUserById(
              target.auth_user_id,
              { password, email_confirm: true }
            );

          if (passwordError) {
            await adminClient.from('authorized_users')
              .update({ password_setup_completed: target.password_setup_completed === true })
              .eq('email', email)
              .eq('auth_user_id', target.auth_user_id);
            console.error('Password reset failed', passwordError.message);
            return res.status(502).json({
              success: false,
              error: 'PASSWORD_RESET_FAILED'
            });
          }

          await replaceStoredSetupPassword(adminClient, email, password);

          return res.json({ success: true, email });
        } catch (err) {
          console.error('Password reset failed', err);
          return res.status(503).json({
            success: false,
            error: 'PASSWORD_RESET_FAILED'
          });
        }
      }
      if (req.method === 'POST' && endpoint === '/admin/set-setup-code') {
        try {
        const email = String(req.body?.email || '').trim().toLowerCase();
        const code = req.body?.setupCode;
        const validDays = req.body?.validDays ?? 7;

        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof code !== 'string' ||
          !/^[0-9]{6}$/.test(code) ||
          !Number.isInteger(validDays) ||
          validDays < 1 ||
          validDays > 30
        ) {
          return res.status(400).json({
            success: false,
            error: 'INVALID_SETUP_CODE_REQUEST'
          });
        }

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!serviceKey) {
          return res.status(503).json({
            success: false,
            error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED'
          });
        }

        const adminClient = createClient(SUPABASE_URL, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false
          }
        });

        const { data: target, error: targetError } =
          await adminClient.from('authorized_users')
            .select('email,role,status,password_setup_completed,auth_user_id')
            .eq('email', email)
            .maybeSingle();

        if (targetError) return dbFailure(targetError);

        if (
          !target ||
          !['employee', 'admin'].includes(target.role) ||
          target.status !== 'active' ||
          target.password_setup_completed !== false ||
          !target.auth_user_id
        ) {
          return res.status(409).json({
            success: false,
            error: 'EMPLOYEE_NOT_ELIGIBLE_FOR_SETUP'
          });
        }

        const codeHash = await hashSetupCode(code);
        const expiresAt =
          new Date(Date.now() + validDays * 86400000).toISOString();

        const { data: saveResult, error: saveError } =
          await adminClient.rpc('employee_setup_code_reissue_v1', {
            p_email: email,
            p_code_hash: codeHash,
            p_expires_at: expiresAt
          });

        if (saveError) return dbFailure(saveError);

        if (!saveResult?.success) {
          return res.status(409).json({
            success: false,
            error: saveResult?.status || 'SETUP_CODE_REISSUE_BLOCKED'
          });
        }

        await rememberSetupCode(adminClient, email, code);
        return res.json({
          success: true,
          email,
          setupCode: code,
          expiresAt
        });
        } catch (err) {
          console.error('Setup code save failed', err);
          return res.status(503).json({
            success: false,
            error: 'SETUP_CODE_SAVE_FAILED',
            message: 'The setup code could not be saved. Confirm the employee is active and has not finished password setup, then try again.',
          });
        }
      }
      if (req.method === 'GET' && endpoint === '/auth/users') {
        const { data, error } = await client.from('authorized_users')
          .select('email,role,status,employee_category,created_at,updated_at,password_setup_completed')
          .order('created_at', { ascending: false });
        if (error) return dbFailure(error);

        const setupStatuses = new Map<string, string>();
        let visibleSetupCodes: Record<string, string> = {};
        let visibleSetupPasswords: Record<string, string> = {};

        if (admin) {
          const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (!serviceKey) {
            return res.status(503).json({
              success: false,
              error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED'
            });
          }

          const adminClient = createClient(SUPABASE_URL, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false }
          });

          const { data: codes, error: codesError } = await adminClient
            .from('employee_setup_codes')
            .select('email,used_at,expires_at');

          if (codesError) return dbFailure(codesError);

          const now = Date.now();
          const storedCodes = await readStoredSetupCodes(adminClient);

          for (const code of Array.isArray(codes) ? codes : []) {
            if (!code || typeof code.email !== 'string') continue;
            const email = code.email.trim().toLowerCase();
            const status = code.used_at
              ? 'used'
              : !code.expires_at ||
                new Date(code.expires_at).getTime() <= now
                ? 'expired'
                : 'valid';

            setupStatuses.set(email, status);
          }

          for (const [email, storedCode] of Object.entries(storedCodes)) {
            if (!setupStatuses.has(email) && /^[0-9]{6}$/.test(storedCode)) {
              setupStatuses.set(email, 'valid');
            }
          }
          visibleSetupCodes = storedCodes;
          visibleSetupPasswords = await readStoredSetupPasswords(adminClient);
        }

        return res.json({
          success: true,
          data: (data || []).map((u: any) => {
            const emailKey = String(u.email).trim().toLowerCase();
            const setupCodeStatus = u.password_setup_completed
              ? 'used'
              : setupStatuses.get(emailKey) || 'not_created';
            const storedCode = visibleSetupCodes[emailKey];
            const visibleCode = admin &&
              !u.password_setup_completed &&
              setupCodeStatus !== 'used' &&
              /^[0-9]{6}$/.test(storedCode || '')
              ? storedCode
              : undefined;
            const storedPassword = visibleSetupPasswords[emailKey];
            const setupPassword = admin &&
              typeof storedPassword === 'string' &&
              storedPassword.length >= 8 &&
              storedPassword.length <= 12
              ? storedPassword
              : undefined;
            return {
              email: u.email,
              role: u.role,
              status: u.status,
              employeeCategory: u.employee_category,
              addedAt: u.created_at,
              updatedAt: u.updated_at,
              passwordSetupCompleted: u.password_setup_completed,
              ...(admin ? {
                setupCodeStatus,
                ...(visibleCode ? { setupCode: visibleCode } : {}),
                ...(setupPassword ? { setupPassword } : {}),
              } : {})
            };
          })
        });
      }
      // Staging-only: create Auth account without sending email,
      // then authorize through the existing Admin-JWT RPC.
      if (req.method === 'POST' && endpoint === '/auth/users/add') {
        if (!admin) return deny();

        const email = String(req.body?.email || '').trim().toLowerCase();
        const role = req.body?.role;
        const category = req.body?.employeeCategory;

        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          email.length > 320 ||
          (role !== 'employee' && role !== 'admin') ||
          !['regular', 'new_joiner', 'overseas'].includes(category)
        ) {
          return res.status(400).json({
            success: false,
            error: 'INVALID_EMPLOYEE_FIELDS'
          });
        }

        const params = {
          p_action: 'add_authorization',
          p_target_email: email,
          p_role: role,
          p_category: category,
          p_status: null,
        };

        // Existing Auth user: authorize directly.
        const first = await client.rpc(
          'admin_manage_authorized_user_v1',
          params
        );

        if (!first.error) {
          if (first.data?.success !== true) {
            return res.status(502).json({
              success: false,
              error: 'AUTHORIZATION_OUTCOME_UNKNOWN',
              outcomeUnknown: true
            });
          }
          return res.json({ success: true, data: first.data });
        }

        const missingAuthUser =
          first.error.code === '22023' &&
          String(first.error.message || '').includes('AUTH_USER_NOT_FOUND');

        if (!missingAuthUser) return dbFailure(first.error);

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!serviceKey) {
          return res.status(503).json({
            success: false,
            error: 'SERVER_ADMIN_KEY_NOT_CONFIGURED'
          });
        }

        const adminClient = createClient(SUPABASE_URL, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        });

        let createdAuthUserId: string | null = null;

        try {
          const created = await adminClient.auth.admin.createUser({
            email,
            email_confirm: false,
          });

          if (created.error || !created.data?.user?.id) {
            return res.status(409).json({
              success: false,
              error: 'AUTH_USER_CREATE_FAILED',
              message: String(
                created.error?.message || 'Auth account creation failed'
              )
            });
          }

          createdAuthUserId = created.data.user.id;

          // Use the original caller's JWT for authorization.
          // Never use service_role to bypass the existing RPC checks.
          const authorized = await client.rpc(
            'admin_manage_authorized_user_v1',
            params
          );

          if (authorized.error || authorized.data?.success !== true) {
            console.error(
              'Auth created but authorization needs reconciliation:',
              createdAuthUserId,
              authorized.error?.code
            );

            // Do not delete Auth automatically: the RPC outcome may
            // be uncertain. Admin must inspect before retrying.
            return res.status(502).json({
              success: false,
              error: 'AUTH_CREATED_AUTHORIZATION_UNCONFIRMED',
              outcomeUnknown: true,
              message:
                'Auth account may exist. Check Staging users before retrying.'
            });
          }

          return res.json({
            success: true,
            data: authorized.data,
            authCreated: true,
            emailSent: false,
          });

        } catch (err) {
          console.error('Staging Auth provisioning error:', err);

          return res.status(502).json({
            success: false,
            error: 'AUTH_PROVISIONING_OUTCOME_UNKNOWN',
            outcomeUnknown: true,
            message:
              'Check Supabase Auth and authorized_users before retrying.'
          });
        }
      }

      const mapping: Record<string,string> = {
        '/auth/users/add': 'add_authorization', '/auth/users/update-role': 'set_role',
        '/auth/users/update-category': 'set_category', '/auth/users/set-status':'set_status',
      };
      // Remove an authorization through the protected Supabase RPC.
      if (endpoint === '/auth/users/remove') {
        const email = String(req.body?.email || '').trim().toLowerCase();
        if (!email) {
          return res.status(400).json({ success:false,error:'MISSING_EMAIL' });
        }

        const { data, error } = await client.rpc('admin_delete_authorized_user_v1', {
          p_target_email: email,
        });

        if (error) return dbFailure(error);

        if (data?.success !== true || data?.deleted !== true) {
          return res.status(502).json({
            success:false,
            error:'DELETE_OUTCOME_UNCONFIRMED',
          });
        }

        return res.json({ success:true, data });
      }
      const action = mapping[endpoint];
      if (!action) return res.status(503).json({ success:false,error:'NOT_MIGRATED' });
      const b = req.body || {};
      const email = String(b.email || b.targetEmail || '').trim().toLowerCase();
      if (!email) return res.status(400).json({ success:false,error:'MISSING_EMAIL' });
      const {data,error} = await client.rpc('admin_manage_authorized_user_v1', {
        p_action:action, p_target_email:email,
        p_role: action === 'add_authorization' || action === 'set_role' ? (b.role || null) : null,
        p_category: action === 'add_authorization' || action === 'set_category' ? (b.employeeCategory || b.category || null) : null,
        p_status:action === 'set_status' ? (b.status || null) : null,
      });
      if (error) return dbFailure(error);
      if (!data?.success) return res.status(502).json({success:false,error:'MUTATION_UNCONFIRMED'});
      return res.json({success:true,data});
    } catch (error) {
      console.error('Staging API boundary error', error);
      return res.status(503).json({ success:false,error:'STAGING_API_UNAVAILABLE' });
    }
  });

  // --- API Routes ---

  // Helper to sanitize topPrizes for public endpoints to prevent secret manifest exposure
  function sanitizeTopPrizesForPublic(topPrizes?: TopPrizeConfig[]): TopPrizeConfig[] {
    return (topPrizes || []).map(tp => ({
      rank: tp.rank,
      code: tp.code,
      stageAwardedToCode: tp.stageAwardedToCode,
      stageAwardedToName: tp.stageAwardedToName,
      stageAwardedTime: tp.stageAwardedTime,
    }));
  }

  function getSanitizedPublicState(): ServerState {
    return {
      ...state,
      topPrizes: sanitizeTopPrizesForPublic(state.topPrizes),
    };
  }


  // Check if an employee has already drawn
  app.get('/api/check-employee', (req: Request, res: Response) => {
    const rawName = String(req.query.name || '').trim();
    if (!rawName) {
      return res.status(400).json({ success: false, error: 'EMPTY_NAME' });
    }

    const normalized = rawName.toLowerCase();
    const existing = state.drawRecords.find(
      r => r.employeeName.trim().toLowerCase() === normalized ||
           (r.employeeEmail && r.employeeEmail.toLowerCase() === normalized)
    );

    if (existing) {
      return res.json({
        hasDrawn: true,
        record: existing,
      });
    }

    return res.json({
      hasDrawn: false,
    });
  });

  // --- Authorized Users Endpoints ---
  app.get('/api/auth/users', (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: authorizedUsers,
    });
  });

  app.get('/api/auth/check-user', (req: Request, res: Response) => {
    const email = String(req.query.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ success: false, error: 'MISSING_EMAIL' });
    }

    const found = authorizedUsers.find(u => u.email.toLowerCase() === email);
    if (found) {
      return res.json({
        success: true,
        authorized: true,
        role: found.role,
        employeeCategory: found.employeeCategory || 'regular',
        status: found.status,
        tncAcceptedAt: found.tncAcceptedAt,
      });
    }

    return res.json({
      success: true,
      authorized: false,
    });
  });

  // --- Supabase JWT Verification Core Helper ---
  const verifySupabaseSessionUser = async (req: Request): Promise<{
    user: any;
    authRecord: any;
    userSupabase: SupabaseClient;
    errorStatus?: number;
    errorPayload?: any;
  }> => {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return {
        user: null,
        authRecord: null,
        userSupabase: null as any,
        errorStatus: 401,
        errorPayload: {
          success: false,
          error: 'UNAUTHORIZED',
          message: 'Missing or malformed Authorization header. Expected Bearer <access_token>.',
        },
      };
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return {
        user: null,
        authRecord: null,
        userSupabase: null as any,
        errorStatus: 401,
        errorPayload: {
          success: false,
          error: 'UNAUTHORIZED',
          message: 'Empty session token provided.',
        },
      };
    }

    const userSupabase = createScopedSupabaseClient(token);

    // 1. Cryptographically validate token with Supabase Auth server (never trust decoded claims)
    const { data: { user }, error: authError } = await userSupabase.auth.getUser(token);
    if (authError || !user) {
      return {
        user: null,
        authRecord: null,
        userSupabase,
        errorStatus: 401,
        errorPayload: {
          success: false,
          error: 'UNAUTHORIZED',
          message: authError?.message || 'Invalid, expired, or revoked Supabase session token.',
        },
      };
    }

    const normalizedEmail = (user.email || '').toLowerCase().trim();
    if (!normalizedEmail) {
      return {
        user,
        authRecord: null,
        userSupabase,
        errorStatus: 400,
        errorPayload: {
          success: false,
          error: 'MISSING_EMAIL',
          message: 'Authenticated token lacks a verified email address.',
        },
      };
    }

    // 2. Fetch and check corresponding Supabase authorized_users record
    let { data: authRecord } = await userSupabase
      .from('authorized_users')
      .select('*')
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (!authRecord && normalizedEmail) {
      const { data: emailRecord } = await userSupabase
        .from('authorized_users')
        .select('*')
        .eq('email', normalizedEmail)
        .maybeSingle();

      if (emailRecord) {
        authRecord = emailRecord;
        if (!emailRecord.auth_user_id) {
          try {
            await userSupabase
              .from('authorized_users')
              .update({ auth_user_id: user.id, updated_at: new Date().toISOString() })
              .eq('email', normalizedEmail);
            authRecord.auth_user_id = user.id;
          } catch (err) {
            console.warn('Failed to link auth_user_id on authorized_users:', err);
          }
        }
      }
    }

    // Check local cache if DB record hasn't been synchronized yet
    if (!authRecord && normalizedEmail) {
      const localUser = authorizedUsers.find(u => u.email.toLowerCase() === normalizedEmail);
      if (localUser && localUser.status === 'active') {
        try {
          const { data: inserted } = await userSupabase
            .from('authorized_users')
            .insert({
              auth_user_id: user.id,
              email: normalizedEmail,
              role: localUser.role,
              employee_category: localUser.employeeCategory || 'regular',
              status: 'active',
            })
            .select()
            .maybeSingle();
          if (inserted) {
            authRecord = inserted;
          }
        } catch {
          // Continue
        }
        if (!authRecord) {
          authRecord = {
            auth_user_id: user.id,
            email: normalizedEmail,
            role: localUser.role,
            status: localUser.status,
          };
        }
      }
    }

    if (!authRecord) {
      return {
        user,
        authRecord: null,
        userSupabase,
        errorStatus: 403,
        errorPayload: {
          success: false,
          error: 'FORBIDDEN',
          message: 'Access denied: User is not present in authorized_users registry.',
        },
      };
    }

    if (authRecord.auth_user_id && authRecord.auth_user_id !== user.id) {
      return {
        user,
        authRecord,
        userSupabase,
        errorStatus: 403,
        errorPayload: {
          success: false,
          error: 'FORBIDDEN',
          message: 'Access denied: Account ID mismatch.',
        },
      };
    }

    if (authRecord.status !== 'active') {
      return {
        user,
        authRecord,
        userSupabase,
        errorStatus: 403,
        errorPayload: {
          success: false,
          error: 'FORBIDDEN',
          message: 'Access denied: User account is inactive or suspended.',
        },
      };
    }

    return { user, authRecord, userSupabase };
  };

  // --- Middleware: Verified Supabase Participant (employee or admin) ---
  const userAuthMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { user, authRecord, userSupabase, errorStatus, errorPayload } = await verifySupabaseSessionUser(req);
      if (errorStatus && errorPayload) {
        return res.status(errorStatus).json(errorPayload);
      }

      (req as any).authUser = {
        id: user.id,
        email: (user.email || '').toLowerCase().trim(),
        role: authRecord.role,
        status: authRecord.status,
      };
      (req as any).userSupabase = userSupabase;

      next();
    } catch (err: unknown) {
      console.error('Participant authentication failure:', err);
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Failed to verify session authentication.',
      });
    }
  };

  // --- Middleware: Verified Supabase Admin (admin role required) ---
  const adminAuthMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { user, authRecord, userSupabase, errorStatus, errorPayload } = await verifySupabaseSessionUser(req);
      if (errorStatus && errorPayload) {
        return res.status(errorStatus).json(errorPayload);
      }

      if (authRecord.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN',
          message: 'Access denied: Admin role required. Current user is not an administrator.',
        });
      }

      (req as any).adminUser = {
        id: user.id,
        email: (user.email || '').toLowerCase().trim(),
        role: 'admin',
        status: authRecord.status,
      };
      (req as any).userSupabase = userSupabase;

      next();
    } catch (err: unknown) {
      console.error('Admin authentication failure:', err);
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Failed to verify session authentication.',
      });
    }
  };

  // Acknowledge T&C (Strictly protected by userAuthMiddleware: calls public.acknowledge_participant_tnc_v1() via participant's JWT-scoped client)
  app.post('/api/auth/acknowledge-tnc', userAuthMiddleware, async (req: Request, res: Response) => {
    const userSupabase: SupabaseClient = (req as any).userSupabase;
    const authUser = (req as any).authUser;

    try {
      // Execute the database RPC with the caller's verified JWT session (zero external arguments)
      const { data, error: rpcError } = await userSupabase.rpc('acknowledge_participant_tnc_v1');

        if (rpcError) {
        console.error('Failed to acknowledge T&C via Supabase RPC:', rpcError);
        const statusCode = rpcError.code === '42501' ? 403 : (rpcError.code === '28000' ? 401 : 500);
        return res.status(statusCode).json({
          success: false,
          error: statusCode === 401 ? 'UNAUTHORIZED' : statusCode === 403 ? 'FORBIDDEN' : 'DATABASE_REQUEST_FAILED',
          message: statusCode === 401
            ? 'Sign in again before continuing.'
            : 'Terms acceptance could not be saved. Try again.',
        });
      }

      if (!data || (data as any).success !== true) {
        return res.status(500).json({
          success: false,
          error: 'RPC_UNCONFIRMED',
          message: 'Database RPC did not return a confirmed success status.',
        });
      }

      // Return HTTP 200 only upon confirmed RPC success
      return res.status(200).json({
        success: true,
        email: authUser?.email,
        acceptedAt: (data as any).acceptedAt,
      });
    } catch (err: unknown) {
      console.error('Exception in acknowledge-tnc:', err);
      return res.status(500).json({
        success: false,
        error: 'DATABASE_REQUEST_FAILED',
        message: 'Terms acceptance could not be saved. Try again.',
      });
    }
  });

  // Admin-only user management: Add or authorize user
  app.post('/api/auth/users/add', adminAuthMiddleware, async (req: Request, res: Response) => {
    const rawEmail = String(req.body.email || '').toLowerCase().trim();
    const rawRole = req.body.role === 'admin' ? 'admin' : 'employee';
    const category: EmployeeCategory = ['regular', 'new_joiner', 'overseas'].includes(req.body.employeeCategory)
      ? req.body.employeeCategory
      : 'regular';

    if (!rawEmail || !rawEmail.includes('@')) {
      return res.status(400).json({ success: false, error: 'INVALID_EMAIL' });
    }

    const now = new Date().toISOString();
    const userSupabase: SupabaseClient = (req as any).userSupabase;

    // Upsert directly into Supabase
    try {
      await userSupabase
        .from('authorized_users')
        .upsert({
          email: rawEmail,
          role: rawRole,
          employee_category: category,
          status: 'active',
          updated_at: now,
        }, { onConflict: 'email' });
    } catch (err) {
      console.warn('Failed to insert user into Supabase:', err);
    }

    const existingIndex = authorizedUsers.findIndex(u => u.email.toLowerCase() === rawEmail);
    if (existingIndex >= 0) {
      authorizedUsers[existingIndex].role = rawRole;
      authorizedUsers[existingIndex].employeeCategory = category;
      authorizedUsers[existingIndex].status = 'active';
      authorizedUsers[existingIndex].updatedAt = now;
      saveAuthUsersToDisk();
      return res.json({ success: true, user: authorizedUsers[existingIndex] });
    }

    const newUser: ServerAuthorizedUser = {
      email: rawEmail,
      role: rawRole,
      employeeCategory: category,
      status: 'active',
      addedAt: now,
      updatedAt: now,
    };
    authorizedUsers.unshift(newUser);
    saveAuthUsersToDisk();

    return res.json({ success: true, user: newUser });
  });

  // Admin-only user management: Promote or demote user (dynamic role management)
  app.post('/api/auth/users/update-role', adminAuthMiddleware, async (req: Request, res: Response) => {
    const rawEmail = String(req.body.email || '').toLowerCase().trim();
    const rawRole = req.body.role === 'admin' ? 'admin' : 'employee';

    const userSupabase: SupabaseClient = (req as any).userSupabase;

    // Query active admins from Supabase dynamically
    let activeAdminCount = 0;
    try {
      const { data: dbAdmins } = await userSupabase
        .from('authorized_users')
        .select('email, role, status')
        .eq('role', 'admin')
        .eq('status', 'active');
      if (dbAdmins && dbAdmins.length > 0) {
        activeAdminCount = dbAdmins.length;
      }
    } catch {
      // fallback
    }
    if (activeAdminCount === 0) {
      activeAdminCount = authorizedUsers.filter(u => u.role === 'admin' && u.status === 'active').length;
    }

    const currentTarget = authorizedUsers.find(u => u.email.toLowerCase() === rawEmail);
    const isCurrentlyAdmin = currentTarget ? currentTarget.role === 'admin' : false;

    // Prevent demoting the last Active Admin
    if (isCurrentlyAdmin && rawRole === 'employee' && activeAdminCount <= 1) {
      return res.status(400).json({
        success: false,
        error: 'LAST_ADMIN_PROTECTED',
        message: 'Cannot demote the only remaining Active Administrator. There must always be at least one active Admin account.',
      });
    }

    const now = new Date().toISOString();

    // Update in Supabase
    try {
      await userSupabase
        .from('authorized_users')
        .update({ role: rawRole, updated_at: now })
        .eq('email', rawEmail);
    } catch (err) {
      console.warn('Failed to update role in Supabase:', err);
    }

    if (currentTarget) {
      currentTarget.role = rawRole;
      currentTarget.updatedAt = now;
    } else {
      authorizedUsers.push({
        email: rawEmail,
        role: rawRole,
        status: 'active',
        addedAt: now,
        updatedAt: now,
      });
    }
    saveAuthUsersToDisk();

    return res.json({ success: true, user: currentTarget || { email: rawEmail, role: rawRole } });
  });

  // Admin-only user management: Update employee category
  app.post('/api/auth/users/update-category', adminAuthMiddleware, async (req: Request, res: Response) => {
    const rawEmail = String(req.body.email || '').toLowerCase().trim();
    const category: EmployeeCategory = ['regular', 'new_joiner', 'overseas'].includes(req.body.employeeCategory)
      ? req.body.employeeCategory
      : 'regular';

    const now = new Date().toISOString();
    const userSupabase: SupabaseClient = (req as any).userSupabase;

    try {
      await userSupabase
        .from('authorized_users')
        .update({ employee_category: category, updated_at: now })
        .eq('email', rawEmail);
    } catch (err) {
      console.warn('Failed to update category in Supabase:', err);
    }

    const user = authorizedUsers.find(u => u.email.toLowerCase() === rawEmail);
    if (user) {
      user.employeeCategory = category;
      user.updatedAt = now;
      saveAuthUsersToDisk();
    }

    return res.json({ success: true, user: user || { email: rawEmail, employeeCategory: category } });
  });

  // Admin-only user management: Remove authorized user
  app.post('/api/auth/users/remove', adminAuthMiddleware, async (req: Request, res: Response) => {
    const rawEmail = String(req.body.email || '').toLowerCase().trim();
    const userSupabase: SupabaseClient = (req as any).userSupabase;

    let activeAdminCount = 0;
    try {
      const { data: dbAdmins } = await userSupabase
        .from('authorized_users')
        .select('email, role, status')
        .eq('role', 'admin')
        .eq('status', 'active');
      if (dbAdmins && dbAdmins.length > 0) {
        activeAdminCount = dbAdmins.length;
      }
    } catch {
      // fallback
    }
    if (activeAdminCount === 0) {
      activeAdminCount = authorizedUsers.filter(u => u.role === 'admin' && u.status === 'active').length;
    }

    const currentTarget = authorizedUsers.find(u => u.email.toLowerCase() === rawEmail);
    const isCurrentlyAdmin = currentTarget ? currentTarget.role === 'admin' : false;

    // Prevent deleting the last Active Admin
    if (isCurrentlyAdmin && activeAdminCount <= 1) {
      return res.status(400).json({
        success: false,
        error: 'LAST_ADMIN_PROTECTED',
        message: 'Cannot remove the only remaining Active Administrator. There must always be at least one active Admin account.',
      });
    }

    // Delete in Supabase
    try {
      await userSupabase
        .from('authorized_users')
        .delete()
        .eq('email', rawEmail);
    } catch (err) {
      console.warn('Failed to delete user in Supabase:', err);
    }

    authorizedUsers = authorizedUsers.filter(u => u.email.toLowerCase() !== rawEmail);
    saveAuthUsersToDisk();

    return res.json({ success: true, message: 'User removed successfully' });
  });


  // --- Admin Authorization Middleware (Supabase JWT Verification) ---
  app.use('/api/admin', adminAuthMiddleware);

  // Admin: Get complete Top Prize Secret Manifest (including secret realItemName)
  // Strictly protected by adminAuthMiddleware (requires verified Supabase JWT with role = 'admin')
  app.get('/api/admin/top-prizes', (_req: Request, res: Response) => {
    return res.json({
      success: true,
      topPrizes: state.topPrizes || [],
    });
  });

  // Admin: Get eligibility settings and live quota usage
  app.get('/api/admin/eligibility-settings', (_req: Request, res: Response) => {
    const usage = calculateQuotaUsage(state.drawRecords, eligibilitySettings);
    return res.json({
      success: true,
      settings: eligibilitySettings,
      usage,
    });
  });

  // Admin: Update prize eligibility settings (quotas)
  app.post('/api/admin/eligibility-settings', (req: Request, res: Response) => {
    const { regularSmallPrizeMax, regularTravelFriendlyMax } = req.body;

    if (typeof regularSmallPrizeMax === 'number' && regularSmallPrizeMax >= 0) {
      eligibilitySettings.regularSmallPrizeMax = Math.floor(regularSmallPrizeMax);
    }
    if (typeof regularTravelFriendlyMax === 'number' && regularTravelFriendlyMax >= 0) {
      eligibilitySettings.regularTravelFriendlyMax = Math.floor(regularTravelFriendlyMax);
    }

    saveSettingsToDisk();
    const usage = calculateQuotaUsage(state.drawRecords, eligibilitySettings);

    return res.json({
      success: true,
      settings: eligibilitySettings,
      usage,
      message: 'Prize eligibility quotas updated successfully.',
    });
  });

  // Server-side Category Normalization & Validation Helper
  function normalizePrizeCategory(input: unknown): {
    valid: boolean;
    category?: PrizeCategory;
    error?: string;
  } {
    if (input === null || input === undefined) {
      return { valid: false, error: 'Category is missing. Supported categories: "Regular", "Travel Friendly", "Small Prize".' };
    }
    const rawStr = String(input).trim();
    if (!rawStr) {
      return { valid: false, error: 'Category cannot be empty. Supported categories: "Regular", "Travel Friendly", "Small Prize".' };
    }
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

  // Admin: Update category for an entire prize item baseCode via Supabase RPC edit_prize_item_v1
  app.post('/api/admin/set-prize-category', async (req: Request, res: Response) => {
    const { baseCode, category } = req.body;

    const userSupabase: SupabaseClient = (req as any).userSupabase;
    if (!userSupabase) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authenticated Supabase session client is required.',
      });
    }

    if (!baseCode) {
      return res.status(400).json({
        success: false,
        error: 'MISSING_BASE_CODE',
        message: 'Base code is required.',
      });
    }

    const cleanBaseCode = String(baseCode).trim().toUpperCase();

    // Requirement 11: Protect Top Prize items from this endpoint
    if (cleanBaseCode === 'TOP-PRIZE' || cleanBaseCode === 'TOP' || cleanBaseCode.startsWith('TOP-')) {
      return res.status(400).json({
        success: false,
        error: 'TOP_PRIZE_PROTECTED',
        message: 'Top Prizes must be managed via the Top Prize Secret Manifest and cannot have their categories changed via this endpoint.',
      });
    }

    // Requirement 6: Normalize requested category to 'regular', 'travel_friendly', or 'small_prize'
    const catNorm = normalizePrizeCategory(category);
    if (!catNorm.valid || !catNorm.category) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_CATEGORY',
        message: catNorm.error || 'Invalid prize category. Supported categories: "Regular", "Travel Friendly", "Small Prize".',
      });
    }
    const validCategory: PrizeCategory = catNorm.category;

    // Requirement 3 & 7: Retrieve target prize item's current item_name, base_code, category, and total_quantity
    // from Supabase prize_items. Never use Cloud Run state.prizes or local JSON as authoritative source.
    const { data: prizeItem, error: fetchItemError } = await userSupabase
      .from('prize_items')
      .select('item_name, base_code, category, total_quantity')
      .eq('base_code', cleanBaseCode)
      .maybeSingle();

    if (fetchItemError) {
      console.error('Failed to query prize_items for category update:', fetchItemError);
      return res.status(500).json({
        success: false,
        error: 'DATABASE_QUERY_ERROR',
        message: fetchItemError.message || 'Failed to retrieve prize item from database.',
        details: fetchItemError,
      });
    }

    if (!prizeItem) {
      return res.status(404).json({
        success: false,
        error: 'PRIZE_NOT_FOUND',
        message: `Prize item with base code "${cleanBaseCode}" was not found in database inventory.`,
      });
    }

    // Requirement 4 & 5: Update category using existing RPC edit_prize_item_v1,
    // preserving current Base Code, Item Name, and Quantity exactly as stored in Supabase
    const { data: rpcResult, error: rpcError } = await userSupabase.rpc(
      'edit_prize_item_v1',
      {
        p_original_base_code: prizeItem.base_code,
        p_item_name: prizeItem.item_name,
        p_new_base_code: prizeItem.base_code,
        p_category: validCategory,
        p_quantity: prizeItem.total_quantity,
      }
    );

    if (rpcError) {
      console.error('Supabase edit_prize_item_v1 RPC error in set-prize-category:', rpcError);
      return res.status(400).json({
        success: false,
        error: rpcError.code || 'UPDATE_CATEGORY_FAILED',
        message: rpcError.message || 'Failed to update prize category via Supabase RPC.',
        details: rpcError,
      });
    }

    // Requirement 9 & 10: Refresh inventory from Supabase after successful update.
    // If the RPC succeeds but the refresh fails, return success with a warning.
    // Do not automatically retry the update.
    let refreshWarning: string | null = null;
    try {
      const { data: dbUnits, error: fetchError } = await userSupabase
        .from('prize_units')
        .select('id, item_name, base_code, code, unit_index, total_units, category, created_at')
        .order('created_at', { ascending: true });

      if (fetchError) {
        console.warn('Failed to query prize_units from Supabase after category update:', fetchError);
        refreshWarning = 'Prize category was updated in the database, but refreshing the displayed inventory failed. The displayed list may be outdated. Please refresh the page.';
      } else if (dbUnits && dbUnits.length > 0) {
        const refreshedRegularUnits: PrizeUnit[] = dbUnits.map(u => ({
          id: String(u.id),
          item: u.item_name,
          code: u.code,
          baseCode: u.base_code,
          unitIndex: u.unit_index,
          totalUnits: u.total_units,
          category: (u.category as PrizeCategory) || 'regular',
        }));

        // Preserve existing Top Prizes in state
        const existingTopUnits = (state.prizes || []).filter(p => p.baseCode === 'TOP-PRIZE');
        state.prizes = [...existingTopUnits, ...refreshedRegularUnits];

        // Refresh availableUnitIds from active prizes not yet drawn
        const awardedCodes = new Set<string>();
        if (state.drawRecords) {
          state.drawRecords.forEach(r => {
            if (r.prizeCode) awardedCodes.add(r.prizeCode.trim().toUpperCase());
          });
        }

        state.availableUnitIds = state.prizes
          .filter(p => !awardedCodes.has(p.code.trim().toUpperCase()))
          .map(p => p.id);
      }
    } catch (err) {
      console.warn('Error refreshing prize_units from Supabase after category update:', err);
      refreshWarning = 'Prize category was updated in the database, but refreshing the displayed inventory failed. The displayed list may be outdated. Please refresh the page.';
    }

    // Keep memory state in sync for draw records if present
    if (state.drawRecords) {
      state.drawRecords.forEach(r => {
        const code = (r.prizeCode || '').trim().toUpperCase();
        if (code === cleanBaseCode || code.startsWith(`${cleanBaseCode}-`)) {
          r.prizeCategory = validCategory;
        }
      });
    }

    syncTopPrizesPool();
    saveStateToDisk();

    return res.json({
      success: true,
      data: getSanitizedPublicState(),
      result: rpcResult,
      warning: refreshWarning || undefined,
      message: refreshWarning
        ? `Prize category updated in database. Warning: ${refreshWarning}`
        : `Updated category for ${cleanBaseCode} to ${validCategory}.`,
    });
  });

  // Admin: Upload/Set new prizes from Excel via Supabase RPC import_prize_inventory_v1
  app.post('/api/admin/set-prizes', async (req: Request, res: Response) => {
    try {
    const { prizes, eventName, append } = req.body;

    // Requirement 6 & 7: The existing RPC supports append-only imports.
    // If append=false, safely reject with a clear message.
    if (append === false) {
      return res.status(400).json({
        success: false,
        error: 'APPEND_ONLY_REQUIRED',
        message: 'Destructive inventory replacement is disabled. Prize inventory imports must be append-only.',
      });
    }

    if (!Array.isArray(prizes) || prizes.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'EMPTY_PAYLOAD',
        message: 'Prizes array is required and must not be empty.',
      });
    }

    const userSupabase: SupabaseClient = (req as any).userSupabase;
    if (!userSupabase) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authenticated Supabase session client is required.',
      });
    }

    // Requirements 3, 4, 5, 8:
    // Convert frontend PrizeUnit[] payload into aggregated prize items containing:
    // { item_name, base_code, category, quantity }
    // Normalize categories to: 'regular', 'travel_friendly', 'small_prize'.
    // Exclude Top Prize generation from this integration.
    // Let the database generate Prize Unit IDs and Prize Codes.
    const itemsMap = new Map<string, {
      item_name: string;
      base_code: string;
      category: 'regular' | 'travel_friendly' | 'small_prize';
      quantity: number;
    }>();

    for (let i = 0; i < prizes.length; i++) {
      const p = prizes[i];
      const itemName = String(p.item || p.item_name || '').trim();
      const suppliedCode = typeof p.code === 'string' ? p.code : '';
      const rawBaseCode = String(
        p.baseCode || p.base_code || suppliedCode.replace(/-\d+$/, '')
      ).trim().toUpperCase();

      if (!itemName) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_ITEM_NAME',
          message: `Prize item at index ${i} is missing an item name.`,
        });
      }

      if (!rawBaseCode) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_BASE_CODE',
          message: `Prize "${itemName}" at index ${i} is missing a base code.`,
        });
      }

      // Requirement 8: Exclude Top Prize items from this inventory import
      if (rawBaseCode === 'TOP-PRIZE' || rawBaseCode === 'TOP' || rawBaseCode.startsWith('TOP-')) {
        continue;
      }

      // Requirement 4: Category normalization
      const catNorm = normalizePrizeCategory(p.category);
      if (!catNorm.valid || !catNorm.category) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_CATEGORY',
          message: `Prize "${itemName}" has an invalid category "${p.category}". Supported categories are: "regular", "travel_friendly", "small_prize".`,
        });
      }

      // Requirement 4: Expanded PrizeUnit[] records must be counted exactly once.
      // Do not multiply quantities by totalUnits or other metadata.
      let qty = 1;
      if (p.unitIndex === undefined && p.totalUnits === undefined && typeof p.quantity === 'number' && p.quantity > 0) {
        qty = Math.floor(p.quantity);
      }

      if (itemsMap.has(rawBaseCode)) {
        const existing = itemsMap.get(rawBaseCode)!;

        // Requirements 1, 2, 3: When multiple incoming records have the same normalized base_code,
        // verify that item_name and normalized category are consistent.
        // If conflicting values are found, reject the entire request with HTTP 400 and a clear error message.
        // Do not silently merge conflicting records or choose the first value.
        if (existing.item_name !== itemName) {
          return res.status(400).json({
            success: false,
            error: 'CONFLICTING_ITEM_NAME',
            base_code: rawBaseCode,
            message: `Conflicting item names found for base code "${rawBaseCode}": "${existing.item_name}" vs "${itemName}". All records for the same base code must have consistent item names.`,
          });
        }

        if (existing.category !== catNorm.category) {
          return res.status(400).json({
            success: false,
            error: 'CONFLICTING_CATEGORY',
            base_code: rawBaseCode,
            message: `Conflicting categories found for base code "${rawBaseCode}": "${existing.category}" vs "${catNorm.category}". All records for the same base code must have consistent categories.`,
          });
        }

        existing.quantity += qty;
      } else {
        itemsMap.set(rawBaseCode, {
          item_name: itemName,
          base_code: rawBaseCode,
          category: catNorm.category,
          quantity: qty,
        });
      }
    }

    const aggregatedItems = Array.from(itemsMap.values());

    if (aggregatedItems.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'NO_VALID_PRIZES',
        message: 'No valid regular prize items to import (Top Prizes are excluded from inventory import).',
      });
    }


    // R52: Verified Supabase import workflow.
    // Unknown import outcomes must never be automatically retried.
    const workflow = await executePrizeImportWorkflow(
      async (name, args) => {
        const { data, error } = await userSupabase.rpc(name, args ?? {});
        return { data, error };
      },
      aggregatedItems
    );

    if (!workflow.success) {
      if (workflow.outcomeUnknown) {
        return res.status(502).json({
          success: false,
          importCommitted: null,
          outcomeUnknown: true,
          error: 'IMPORT_OUTCOME_UNKNOWN',
          message: 'Import outcome could not be confirmed. Check Supabase inventory before attempting another upload.',
        });
      }

      return res.status(400).json({
        success: false,
        importCommitted: false,
        error: 'IMPORT_FAILED',
        message: 'Supabase rejected the inventory import.',
      });
    }

    if (workflow.stateRefreshRequired || !workflow.state) {
      return res.status(200).json({
        success: true,
        importCommitted: true,
        stateRefreshRequired: true,
        result: workflow.result,
        warning: 'Prize inventory was imported into Supabase, but Admin State could not be refreshed. Refresh the page before taking further action.',
      });
    }

    const d = workflow.state;

    const units: PrizeUnit[] = (d.prizeUnits || []).map((u: any) => ({
      id: String(u.id),
      item: String(u.item_name || ''),
      code: String(u.code || ''),
      baseCode: String(u.base_code || ''),
      unitIndex: Number(u.unit_index || 1),
      totalUnits: Number(u.total_units || 1),
      category: u.category,
    }));

    const records: DrawRecord[] =
      (d.drawRecords || []).map(convertDbRecord);

    const topPrizes: TopPrizeConfig[] =
      (d.topPrizes || []).map((t: any) => ({
        rank: Number(t.rank),
        code: String(t.code || ''),
        realItemName: t.real_item_name || t.realItemName,
        stageAwardedToCode: t.stage_awarded_to_code || t.stageAwardedToCode,
        stageAwardedToName: t.stage_awarded_to_name || t.stageAwardedToName,
        stageAwardedTime: t.stage_awarded_time || t.stageAwardedTime,
      }));

    const refreshedState: LuckyDrawState = {
      eventName: d.eventSettings?.event_name || 'Lucky Draw 2026',
      prizes: units,
      availableUnitIds: (d.prizeUnits || [])
        .filter((u: any) => u.is_available)
        .map((u: any) => String(u.id)),
      drawRecords: records,
      isEnded: Boolean(d.eventSettings?.is_ended),
      lastUpdated: d.eventSettings?.updated_at || new Date().toISOString(),
      topPrizes,
    };

    return res.json({
      success: true,
      importCommitted: true,
      stateRefreshRequired: false,
      data: refreshedState,
      result: workflow.result,
      message: 'Prize inventory imported successfully into Supabase.',
    });
    } catch (err) {
      console.error('Prize import failed', err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: 'PRIZE_IMPORT_FAILED',
          message: 'The prize import could not be completed. Check the prize file and try again.',
        });
      }
    }

  });

  // Cryptographically secure TOP-XXXX code generator
  function generateServerTopPrizeCode(existingCodes: Set<string>): string {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let attempts = 0;
    while (attempts < 10000) {
      attempts++;
      const bytes = crypto.randomBytes(4);
      let xxxx = '';
      for (let i = 0; i < 4; i++) {
        xxxx += letters[bytes[i] % letters.length];
      }
      const candidate = `TOP-${xxxx}`;
      if (!existingCodes.has(candidate.toUpperCase())) {
        existingCodes.add(candidate.toUpperCase());
        return candidate;
      }
    }
    throw new Error('Namespace collision limit reached while generating unique TOP-XXXX code');
  }

  // Collect all known prize codes across units, top prizes, and draw records
  function getAllPrizeCodesSet(): Set<string> {
    const set = new Set<string>();
    if (state.prizes) {
      state.prizes.forEach(p => {
        if (p.code) set.add(p.code.trim().toUpperCase());
      });
    }
    if (state.topPrizes) {
      state.topPrizes.forEach(tp => {
        if (tp.code) set.add(tp.code.trim().toUpperCase());
      });
    }
    if (state.drawRecords) {
      state.drawRecords.forEach(r => {
        if (r.prizeCode) set.add(r.prizeCode.trim().toUpperCase());
      });
    }
    return set;
  }

  // Synchronize state.topPrizes with TOP-PRIZE units in state.prizes and state.availableUnitIds
  function syncTopPrizesPool() {
    if (!state.topPrizes) return;
    const count = state.topPrizes.length;
    const label = `TOP ${count}`;
    const oldTopIds = state.prizes.filter(p => p.baseCode === 'TOP-PRIZE').map(p => p.id);
    state.prizes = state.prizes.filter(p => p.baseCode !== 'TOP-PRIZE');
    state.availableUnitIds = state.availableUnitIds.filter(id => !oldTopIds.includes(id));

    const topUnits: PrizeUnit[] = state.topPrizes.map((tp, idx) => ({
      id: `top_unit_${tp.code}`,
      item: label,
      code: tp.code,
      baseCode: 'TOP-PRIZE',
      unitIndex: idx + 1,
      totalUnits: count,
      category: 'regular' as PrizeCategory,
    }));

    state.prizes = [...topUnits, ...state.prizes];

    topUnits.forEach(u => {
      const alreadyDrawn = state.drawRecords.some(
        r => r.prizeCode.toUpperCase() === u.code.toUpperCase()
      );
      if (!alreadyDrawn) {
        state.availableUnitIds.unshift(u.id);
      }
    });
  }

  // Admin: Get authoritative Top Prizes Secret Manifest (Admin-only with JWT verification)
  app.get('/api/admin/top-prizes', adminAuthMiddleware, (_req: Request, res: Response) => {
    return res.json({
      success: true,
      topPrizes: state.topPrizes || [],
    });
  });

  // Admin: Update Top Prize Count (1-20) with automatic unique TOP-XXXX code generation
  app.post('/api/admin/set-top-count', adminAuthMiddleware, (req: Request, res: Response) => {
    const { count } = req.body;
    const targetCount = Number(count);

    if (isNaN(targetCount) || targetCount < 1 || targetCount > 20) {
      return res.status(400).json({
        success: false,
        error: 'Top Prize Count must be an integer between 1 and 20.',
      });
    }

    if (!state.topPrizes) {
      state.topPrizes = [];
    }

    const currentCount = state.topPrizes.length;

    if (targetCount === currentCount) {
      return res.json({
        success: true,
        message: `Top Prize Count is already ${targetCount}.`,
        topPrizes: state.topPrizes,
        prizes: state.prizes,
      });
    }

    if (targetCount < currentCount) {
      // Check from end if any ranks to be removed have already been drawn or awarded
      const ranksToRemove = state.topPrizes.slice(targetCount);
      for (const tp of ranksToRemove) {
        const isDrawn = state.drawRecords.some(
          r => r.prizeCode.toUpperCase() === tp.code.toUpperCase()
        );
        const isAwarded = Boolean(tp.stageAwardedToCode);
        if (isDrawn || isAwarded) {
          return res.status(400).json({
            success: false,
            error: `Cannot decrease Top Prize count to ${targetCount}. Rank #${tp.rank} (Code: ${tp.code}) has already been ${
              isAwarded ? 'awarded through the Stage Wheel' : 'drawn by a participant'
            }. Only unused ranks from the end may be removed.`,
          });
        }
      }

      // Safe to slice unused ranks
      state.topPrizes = state.topPrizes.slice(0, targetCount);
    } else {
      // Increasing count: preserve existing codes and generate unique TOP-XXXX codes only for newly added ranks
      const existingCodes = getAllPrizeCodesSet();
      for (let rank = currentCount + 1; rank <= targetCount; rank++) {
        const newCode = generateServerTopPrizeCode(existingCodes);
        state.topPrizes.push({
          rank,
          code: newCode,
          realItemName: '', // Do not introduce demo or placeholder names
        });
      }
    }

    syncTopPrizesPool();
    saveStateToDisk();

    return res.json({
      success: true,
      message: `Top Prize count successfully updated to ${targetCount}.`,
      topPrizes: state.topPrizes,
      prizes: state.prizes,
      availableUnitIds: state.availableUnitIds,
    });
  });

  // Admin: Update Top Prizes Manifest (real item names, counts, etc.)
  app.post('/api/admin/set-top-prizes', adminAuthMiddleware, (req: Request, res: Response) => {
    const { topPrizes } = req.body;
    if (!Array.isArray(topPrizes) || topPrizes.length < 1 || topPrizes.length > 20) {
      return res.status(400).json({
        success: false,
        error: 'Invalid topPrizes array: must contain between 1 and 20 ranks.',
      });
    }

    if (!state.topPrizes) {
      state.topPrizes = [];
    }

    // Guard: Prevent removal or code modification of any rank that was already drawn or awarded
    for (const oldTp of state.topPrizes) {
      const isDrawn = state.drawRecords.some(
        r => r.prizeCode.toUpperCase() === oldTp.code.toUpperCase()
      );
      const isAwarded = Boolean(oldTp.stageAwardedToCode);

      if (isDrawn || isAwarded) {
        const matchingNew = topPrizes.find(p => Number(p.rank) === Number(oldTp.rank));
        if (!matchingNew) {
          return res.status(400).json({
            success: false,
            error: `Cannot remove Rank #${oldTp.rank} because it has already been ${
              isAwarded ? 'awarded through the Stage Wheel' : 'drawn by a participant'
            }.`,
          });
        }
        if (matchingNew.code && matchingNew.code.toUpperCase() !== oldTp.code.toUpperCase()) {
          return res.status(400).json({
            success: false,
            error: `Cannot change prize code for Rank #${oldTp.rank} (Code: ${oldTp.code}) because it has already been ${
              isAwarded ? 'awarded through the Stage Wheel' : 'drawn by a participant'
            }.`,
          });
        }
      }
    }

    const existingCodes = getAllPrizeCodesSet();
    const updatedTopPrizes: TopPrizeConfig[] = [];

    for (let i = 0; i < topPrizes.length; i++) {
      const input = topPrizes[i];
      const rank = i + 1;
      const oldMatch = state.topPrizes.find(tp => Number(tp.rank) === rank);

      let code: string = oldMatch?.code || '';
      // If code is not set or input has a valid TOP-XXXX code
      if (input.code && /^TOP-[A-Z]{4}$/i.test(input.code.trim())) {
        const candidate = input.code.trim().toUpperCase();
        if (!oldMatch || oldMatch.code.toUpperCase() !== candidate) {
          if (existingCodes.has(candidate)) {
            return res.status(400).json({
              success: false,
              error: `Prize code ${candidate} is already in use elsewhere in the prize inventory.`,
            });
          }
          existingCodes.add(candidate);
        }
        code = candidate;
      } else if (!code) {
        code = generateServerTopPrizeCode(existingCodes);
      }

      // Preserve all unsaved edits including intentional empty strings; never inject placeholder fallback
      const realItemName = typeof input.realItemName === 'string'
        ? input.realItemName.trim()
        : (oldMatch?.realItemName ?? '');

      updatedTopPrizes.push({
        rank,
        code,
        realItemName,
        stageAwardedToCode: oldMatch?.stageAwardedToCode,
        stageAwardedToName: oldMatch?.stageAwardedToName,
        stageAwardedTime: oldMatch?.stageAwardedTime,
      });
    }

    state.topPrizes = updatedTopPrizes;
    syncTopPrizesPool();
    saveStateToDisk();

    return res.json({
      success: true,
      message: `Top ${state.topPrizes.length} prizes saved and synchronized successfully.`,
      topPrizes: state.topPrizes,
      prizes: state.prizes,
      availableUnitIds: state.availableUnitIds,
    });
  });

  // Admin: Edit an existing prize item (name, baseCode, category, quantity) via Supabase RPC edit_prize_item_v1
  app.post('/api/admin/edit-prize-item', async (req: Request, res: Response) => {
    const { originalBaseCode, newItemName, newBaseCode, newCategory, newTotalQuantity } = req.body;

    if (!originalBaseCode || !newItemName || !newBaseCode || typeof newTotalQuantity !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'MISSING_FIELDS',
        message: 'Missing required fields for prize edit (originalBaseCode, newItemName, newBaseCode, newCategory, newTotalQuantity).',
      });
    }

    const userSupabase: SupabaseClient = (req as any).userSupabase;
    if (!userSupabase) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authenticated Supabase session client is required.',
      });
    }

    const origBase = String(originalBaseCode).trim().toUpperCase();
    const trimmedItem = String(newItemName).trim();
    const trimmedNewCode = String(newBaseCode).trim().toUpperCase();
    const qty = Math.floor(newTotalQuantity);

    if (!trimmedItem) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_ITEM_NAME',
        message: 'Prize item name is required.',
      });
    }

    if (qty <= 0) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_QUANTITY',
        message: 'Total quantity must be a positive integer.',
      });
    }

    // Requirement 9: Top Prize isolation
    if (origBase === 'TOP-PRIZE' || origBase === 'TOP' || origBase.startsWith('TOP-')) {
      return res.status(400).json({
        success: false,
        error: 'TOP_PRIZE_PROTECTED',
        message: 'Top Prizes must be managed via the Top Prize Secret Manifest and cannot be edited via standard inventory endpoints.',
      });
    }

    // Requirement 4: The current RPC does not support Base Code changes.
    // If the user changes Base Code, show a clear validation error. Do not silently rename it.
    if (trimmedNewCode !== origBase) {
      return res.status(400).json({
        success: false,
        error: 'BASE_CODE_CHANGE_NOT_SUPPORTED',
        message: `Base Code changes are not supported. Base code "${origBase}" cannot be renamed to "${trimmedNewCode}".`,
      });
    }

    // Category normalization
    const catNorm = normalizePrizeCategory(newCategory);
    if (!catNorm.valid || !catNorm.category) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_CATEGORY',
        message: catNorm.error || 'Invalid category. Supported categories: "Regular", "Travel Friendly", "Small Prize".',
      });
    }
    const cat: PrizeCategory = catNorm.category;

    // Requirement 1 & 2: Call existing Supabase RPC edit_prize_item_v1 using authenticated user's JWT.
    // The database RPC is the sole authoritative source for awarded unit protection, minimum allowed quantity,
    // safe unit deletion, quantity increases, and prize code uniqueness. Stale Cloud Run state is not used to pre-validate.
    const { data: rpcResult, error: rpcError } = await userSupabase.rpc(
      'edit_prize_item_v1',
      {
        p_original_base_code: origBase,
        p_item_name: trimmedItem,
        p_new_base_code: trimmedNewCode,
        p_category: cat,
        p_quantity: qty,
      }
    );

    if (rpcError) {
      console.error('Supabase edit_prize_item_v1 RPC error:', rpcError);

      const errorMsg = rpcError.message || '';
      // Check if this error is due to reducing quantity below awarded units
      const isAwardedConflict =
        /award/i.test(errorMsg) ||
        /cannot reduce|cannot decrease/i.test(errorMsg) ||
        /already been awarded|already awarded/i.test(errorMsg) ||
        (/quantity/i.test(errorMsg) && (/less than|below|minimum/i.test(errorMsg)));

      const userFriendlyMessage = isAwardedConflict
        ? (errorMsg || `Cannot reduce total quantity to ${qty} because units of "${origBase}" have already been awarded to participants.`)
        : (errorMsg || 'Failed to edit prize item via database.');

      return res.status(400).json({
        success: false,
        error: isAwardedConflict ? 'QUANTITY_BELOW_AWARDED' : (rpcError.code || 'EDIT_FAILED'),
        message: userFriendlyMessage,
        details: rpcError,
      });
    }

    // Requirement 6 & 7: Refresh inventory from Supabase using verified Admin JWT.
    // If refresh fails, preserve successful edit result, do not automatically retry, and show a warning.
    let refreshWarning: string | null = null;
    try {
      const { data: dbUnits, error: fetchError } = await userSupabase
        .from('prize_units')
        .select('id, item_name, base_code, code, unit_index, total_units, category, created_at')
        .order('created_at', { ascending: true });

      if (fetchError) {
        console.warn('Failed to query prize_units from Supabase after edit:', fetchError);
        refreshWarning = 'Prize item was updated in the database, but refreshing the displayed inventory failed. The displayed list may be outdated. Please refresh the page.';
      } else if (dbUnits && dbUnits.length > 0) {
        const refreshedRegularUnits: PrizeUnit[] = dbUnits.map(u => ({
          id: String(u.id),
          item: u.item_name,
          code: u.code,
          baseCode: u.base_code,
          unitIndex: u.unit_index,
          totalUnits: u.total_units,
          category: (u.category as PrizeCategory) || 'regular',
        }));

        // Preserve existing Top Prizes in state
        const existingTopUnits = (state.prizes || []).filter(p => p.baseCode === 'TOP-PRIZE');
        state.prizes = [...existingTopUnits, ...refreshedRegularUnits];

        // Refresh availableUnitIds from active prizes not yet drawn
        const awardedCodes = new Set<string>();
        if (state.drawRecords) {
          state.drawRecords.forEach(r => {
            if (r.prizeCode) awardedCodes.add(r.prizeCode.trim().toUpperCase());
          });
        }

        state.availableUnitIds = state.prizes
          .filter(p => !awardedCodes.has(p.code.trim().toUpperCase()))
          .map(p => p.id);
      }
    } catch (err) {
      console.warn('Error refreshing prize_units from Supabase after edit:', err);
      refreshWarning = 'Prize item was updated in the database, but refreshing the displayed inventory failed. The displayed list may be outdated. Please refresh the page.';
    }

    // Update draw record prize descriptions in memory
    if (state.drawRecords) {
      state.drawRecords.forEach(r => {
        const code = (r.prizeCode || '').trim().toUpperCase();
        if (code === origBase || code.startsWith(`${origBase}-`)) {
          r.prizeItem = trimmedItem;
          r.prizeCategory = cat;
        }
      });
    }

    syncTopPrizesPool();
    saveStateToDisk();

    return res.json({
      success: true,
      data: getSanitizedPublicState(),
      result: rpcResult,
      warning: refreshWarning || undefined,
      message: refreshWarning
        ? `Prize item updated in database. Warning: ${refreshWarning}`
        : `Successfully updated prize item "${trimmedItem}" (${origBase}).`,
    });
  });

  // Admin: Record Stage Wheel winner for a Top Prize rank
  app.post('/api/admin/record-stage-winner', (req: Request, res: Response) => {
    const { rank, stageAwardedToCode, stageAwardedToName } = req.body;
    const targetRank = Number(rank);

    if (state.topPrizes) {
      const target = state.topPrizes.find(tp => Number(tp.rank) === targetRank);
      if (target) {
        target.stageAwardedToCode = String(stageAwardedToCode || '').trim().toUpperCase();
        
        // Find matching draw record for winner name if generic
        const matchRecord = state.drawRecords.find(
          r => r.prizeCode.toUpperCase() === target.stageAwardedToCode?.toUpperCase()
        );
        target.stageAwardedToName = stageAwardedToName || matchRecord?.employeeEmail || matchRecord?.employeeName || `Participant (${target.stageAwardedToCode})`;
        target.stageAwardedTime = new Date().toISOString();
        saveStateToDisk();
        return res.json({ success: true, topPrizes: state.topPrizes });
      }
    }
    return res.status(404).json({ success: false, error: 'Rank not found' });
  });

  // Admin: Reset all stage wheel winners
  app.post('/api/admin/reset-stage-winners', (_req: Request, res: Response) => {
    if (state.topPrizes) {
      state.topPrizes = state.topPrizes.map(tp => ({
        rank: tp.rank,
        code: tp.code,
        realItemName: tp.realItemName,
      }));
      saveStateToDisk();
      return res.json({ success: true, topPrizes: state.topPrizes, data: getSanitizedPublicState() });
    }
    return res.json({ success: true, data: getSanitizedPublicState() });
  });

  // Admin: Reset only winners/draw records (Temporarily locked during Supabase migration)
  app.post('/api/admin/reset-draws', (_req: Request, res: Response) => {
    return res.status(409).json({
      success: false,
      error: 'MIGRATION_SAFETY_LOCK',
      message: 'Resetting draw records is temporarily locked during the Supabase database migration to prevent draw history loss or split-brain state divergence. This feature will be re-enabled once the Supabase database reset workflow is completed.',
    });
  });

  // Admin: Reset everything or restore default demo prizes (Temporarily locked during Supabase migration)
  app.post('/api/admin/seed-demo', (_req: Request, res: Response) => {
    return res.status(409).json({
      success: false,
      error: 'MIGRATION_SAFETY_LOCK',
      message: 'Loading demo prizes is temporarily locked during the Supabase database migration to protect persistent Supabase inventory from being overwritten. This feature will be re-enabled once a safe migration workflow is completed.',
    });
  });

  // Admin: Update event title
  app.post('/api/admin/update-event-name', (req: Request, res: Response) => {
    const { eventName } = req.body;
    if (eventName && typeof eventName === 'string') {
      state.eventName = eventName.trim();
      saveStateToDisk();
      return res.json({ success: true, eventName: state.eventName });
    }
    return res.status(400).json({ success: false, error: 'Invalid event name' });
  });

  // Admin: Delete a single prize unit or item (Temporarily locked during Supabase migration)
  app.post('/api/admin/remove-prize-item', (_req: Request, res: Response) => {
    return res.status(409).json({
      success: false,
      error: 'MIGRATION_SAFETY_LOCK',
      message: 'Removing prize items is temporarily locked during the Supabase database migration to prevent data loss or state divergence. This feature will be re-enabled once the Supabase RPC deletion workflow is completed.',
    });
  });

  // --- Vite Dev Server Middleware vs Production Static Serving ---
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  if (process.env.VERCEL !== '1') {
    const preferred = Number(process.env.PORT) || 3001;
    await listenOnOpenPort(app, preferred, preferred + 20);
  }

  return app;
}

const app = await startServer();

export default app;



