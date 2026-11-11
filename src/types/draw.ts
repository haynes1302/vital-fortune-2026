import { EmployeeCategory } from './auth';

export type PrizeCategory = 'regular' | 'small_prize' | 'travel_friendly';

export interface PrizeUnit {
  id: string; // unique unit id
  item: string; // e.g. "iPhone 16 Pro Max"
  code: string; // unique prize code, e.g. "IPH-8891-1"
  baseCode: string; // e.g. "IPH-8891"
  unitIndex: number; // 1, 2, ...
  totalUnits: number;
  category?: PrizeCategory;
}

export interface PrizeItemSummary {
  item: string;
  baseCode: string;
  totalQuantity: number;
  remainingQuantity: number;
  awardedQuantity: number;
  category?: PrizeCategory;
}

export interface DrawRecord {
  id: string;
  employeeName: string;
  employeeId?: string;
  employeeEmail?: string;
  employeeCategory?: EmployeeCategory;
  prizeItem: string;
  prizeCode: string;
  prizeCategory?: PrizeCategory;
  drawTime: string; // ISO string
  formattedTime: string;
}

export interface PrizeEligibilitySettings {
  regularSmallPrizeMax: number;
  regularTravelFriendlyMax: number;
  updatedAt?: string;
}

export interface QuotaUsage {
  smallPrizeUsed: number;
  smallPrizeMax: number;
  travelFriendlyUsed: number;
  travelFriendlyMax: number;
}

export interface TopPrizeConfig {
  rank: number; // 1 = Grand Prize, 2 = 2nd, etc.
  code: string; // e.g. "TOP-01", "TOP-02", etc.
  realItemName?: string; // Secret actual item name (only admin can see; omitted in public state)
  stageAwardedToCode?: string; // which participant code won this prize on stage wheel
  stageAwardedToName?: string;
  stageAwardedTime?: string;
}

export interface LuckyDrawState {
  eventName: string;
  prizes: PrizeUnit[]; // all configured prize units
  availableUnitIds: string[]; // IDs of units still available
  drawRecords: DrawRecord[]; // completed draws
  isEnded: boolean;
  lastUpdated: string;
  eligibilitySettings?: PrizeEligibilitySettings;
  quotaUsage?: QuotaUsage;
  topPrizes?: TopPrizeConfig[];
  canAttemptDraw?: boolean; // Server-authorized eligibility, not exposed stock count
  participantStateLoaded?: boolean;
}

export interface DrawResultResponse {
  success: boolean;
  error?: 'NO_PRIZES_LEFT' | 'ALREADY_DRAWN' | 'EMPTY_NAME' | 'SERVER_BUSY' | 'DRAW_CLOSED' | 'NO_ELIGIBLE_PRIZES';
  message?: string;
  record?: DrawRecord;
  remainingCount?: number;
}
