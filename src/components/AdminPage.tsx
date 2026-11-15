import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { 
  Upload, 
  Download, 
  FileSpreadsheet, 
  CheckCircle, 
  AlertTriangle, 
  RotateCcw, 
  Trash2, 
  Search, 
  Sparkles, 
  Ticket, 
  Layers, 
  Trophy, 
  ChevronDown, 
  ChevronUp, 
  Gift, 
  Edit3,
  RefreshCw,
  Sliders,
  Settings,
  CheckCircle2,
  AlertCircle,
  Plane,
  Tag,
  Plus,
  X,
  Crown,
  Eye,
  EyeOff,
  Save,
  Check,
  Wand2,
  Lock
} from 'lucide-react';
import { LuckyDrawState, PrizeUnit, PrizeItemSummary, DrawRecord, PrizeCategory, QuotaUsage, TopPrizeConfig } from '../types/draw';
import { 
  parseExcelFile, 
  downloadSampleExcelTemplate, 
  exportCurrentPrizeInventoryToExcel,
  exportDrawRecordsToExcel, 
  exportDrawRecordsToCSV,
  normalizePrizeCategory,
  formatCategoryLabel
} from '../utils/excel';
import { UserManagement } from './UserManagement';
import { generateRandomTopPrizeCode } from '../utils/topPrizeCode';
import { adminFetch } from '../utils/adminFetch';

interface AdminPageProps {
  stagingSafeMode?: boolean;
  state: LuckyDrawState;
  onSetPrizes: (prizes: PrizeUnit[], append: boolean, eventName?: string) => Promise<boolean | { success: boolean; error?: string; warning?: string }>;
  onResetDraws: () => Promise<boolean>;
  onSeedDemo: () => Promise<boolean>;
  onUpdateEventName: (name: string) => Promise<boolean>;
  onRemoveItem: (baseCode: string) => Promise<boolean>;
  onEditItem?: (params: {
    originalBaseCode: string;
    newItemName: string;
    newBaseCode: string;
    newCategory: PrizeCategory;
    newTotalQuantity: number;
  }) => Promise<{ success: boolean; error?: string; warning?: string }>;
  onRefreshState?: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  stagingSafeMode = false,
  state,
  onSetPrizes,
  onResetDraws,
  onSeedDemo,
  onUpdateEventName,
  onRemoveItem,
  onEditItem,
  onRefreshState,
}) => {
  // File upload state
  const [isParsing, setIsParsing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadWarning, setUploadWarning] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<PrizeUnit[] | null>(null);
  const [appendMode, setAppendMode] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit Prize Item in Table State
  const [editingItem, setEditingItem] = useState<PrizeItemSummary | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editBaseCode, setEditBaseCode] = useState('');
  const [editCategory, setEditCategory] = useState<PrizeCategory>('regular');
  const [editQuantity, setEditQuantity] = useState(1);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);

  const handleStartEditItem = (item: PrizeItemSummary) => {
    setEditingItem(item);
    setEditItemName(item.item);
    setEditBaseCode(item.baseCode);
    setEditCategory(item.category || 'regular');
    setEditQuantity(item.totalQuantity);
    setEditError(null);
    setEditSuccess(null);
  };

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stagingSafeMode && !onEditItem) return;
    if (!editingItem) return;

    if (!editItemName.trim()) {
      setEditError('Prize item name is required.');
      return;
    }
    if (!editBaseCode.trim()) {
      setEditError('Base code is required.');
      return;
    }
    if (editBaseCode.trim().toUpperCase() !== editingItem.baseCode.trim().toUpperCase()) {
      setEditError(`Base Code cannot be changed (${editingItem.baseCode}). Editing base codes is not supported by the prize inventory database.`);
      return;
    }
    if (!Number.isSafeInteger(editQuantity) || editQuantity < 1) {
      setEditError('Total quantity must be a positive integer.');
      return;
    }

    const catNorm = normalizePrizeCategory(editCategory);
    if (!catNorm.valid || !catNorm.category) {
      setEditError(catNorm.error || 'Please select a valid prize category.');
      return;
    }
    const validatedCategory = catNorm.category;

    setEditLoading(true);
    setEditError(null);

    try {
      if (onEditItem) {
        const res = await onEditItem({
          originalBaseCode: editingItem.baseCode,
          newItemName: editItemName.trim(),
          newBaseCode: editBaseCode.trim().toUpperCase(),
          newCategory: validatedCategory,
          newTotalQuantity: editQuantity,
        });

        if (res.success) {
          if (res.warning) {
            setUploadWarning(res.warning);
          }
          setEditSuccess('Prize item updated successfully!');
          setTimeout(() => {
            setEditingItem(null);
            setEditSuccess(null);
          }, res.warning ? 2500 : 800);
          if (onRefreshState) onRefreshState();
        } else {
          setEditError(res.error || 'Failed to update prize item.');
        }
      } else {
        // Fallback direct API call
        const res = await adminFetch('/api/admin/edit-prize-item', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            originalBaseCode: editingItem.baseCode,
            newItemName: editItemName.trim(),
            newBaseCode: editBaseCode.trim().toUpperCase(),
            newCategory: editCategory,
            newTotalQuantity: editQuantity,
          }),
        });
        const json = await res.json();
        if (json.success) {
          if (json.warning) {
            setUploadWarning(json.warning);
          }
          setEditSuccess('Prize item updated successfully!');
          setTimeout(() => {
            setEditingItem(null);
            setEditSuccess(null);
          }, json.warning ? 2500 : 800);
          if (onRefreshState) onRefreshState();
        } else {
          setEditError(json.message || json.error || 'Failed to update prize item.');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setEditError(msg);
    } finally {
      setEditLoading(false);
    }
  };

  // Search & filter state for winners
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedBaseCode, setExpandedBaseCode] = useState<string | null>(null);

  // Event title edit state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState(state.eventName || '');

  // Confirm modals & Manual Add Modal
  const [showResetDrawsModal, setShowResetDrawsModal] = useState(false);
  const [resetConfirmationText, setResetConfirmationText] = useState('');
  const [showResetStageModal, setShowResetStageModal] = useState(false);
  const [showSeedDemoModal, setShowSeedDemoModal] = useState(false);
  const [showManualAddModal, setShowManualAddModal] = useState(false);
  const [manualItem, setManualItem] = useState('');
  const [manualBaseCode, setManualBaseCode] = useState('');
  const [manualQuantity, setManualQuantity] = useState(1);
  const [manualCategory, setManualCategory] = useState<PrizeCategory>('regular');
  const [manualError, setManualError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const handleManualAddPrize = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);

    const trimmedItem = manualItem.trim();
    const trimmedCode = manualBaseCode.trim().toUpperCase();
    const qty = Math.max(1, Math.floor(Number(manualQuantity) || 1));

    if (!trimmedItem) {
      setManualError('Please enter a prize item name.');
      return;
    }
    if (!trimmedCode) {
      setManualError('Please enter a unique prize code/base code.');
      return;
    }

    if (state.prizes.some(p => p.baseCode === trimmedCode)) {
      setManualError(`Prize code "${trimmedCode}" already exists. Please choose a distinct code.`);
      return;
    }

    const catNorm = normalizePrizeCategory(manualCategory);
    if (!catNorm.valid || !catNorm.category) {
      setManualError(catNorm.error || 'Please select a valid prize category.');
      return;
    }
    const validatedCategory = catNorm.category;

    setActionLoading(true);

    const units: PrizeUnit[] = [];
    for (let u = 1; u <= qty; u++) {
      const unitCode = qty === 1 ? trimmedCode : `${trimmedCode}-${String(u).padStart(2, '0')}`;
      units.push({
        id: `unit_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        item: trimmedItem,
        code: unitCode,
        baseCode: trimmedCode,
        unitIndex: u,
        totalUnits: qty,
        category: validatedCategory,
      });
    }

    const res = await onSetPrizes(units, true);
    const isSuccess = typeof res === 'boolean' ? res : res.success;
    setActionLoading(false);

    if (isSuccess) {
      setManualItem('');
      setManualBaseCode('');
      setManualQuantity(1);
      setManualCategory('regular');
      setShowManualAddModal(false);
      if (typeof res === 'object' && res.warning) {
        setUploadWarning(res.warning);
      }
    } else {
      const errMsg = typeof res === 'object' && res.error ? res.error : 'Failed to add prize item. Please try again.';
      setManualError(errMsg);
    }
  };

  // Prize Eligibility Quotas state (Travel Friendly)
  const [travelFriendlyQuota, setTravelFriendlyQuota] = useState<number>(
    state.eligibilitySettings?.regularTravelFriendlyMax ?? 2
  );
  const [quotaSaveSuccess, setQuotaSaveSuccess] = useState<string | null>(null);
  const [quotaSaveLoading, setQuotaSaveLoading] = useState<boolean>(false);

  useEffect(() => {
    if (state.eligibilitySettings) {
      setTravelFriendlyQuota(state.eligibilitySettings.regularTravelFriendlyMax);
    }
  }, [state.eligibilitySettings]);

  // Live quota usage calculation across all Regular Employee draws combined
  const quotaUsage: QuotaUsage = useMemo(() => {
    if (state.quotaUsage) return state.quotaUsage;
    const smallPrizeUsed = 0;
    const travelFriendlyUsed = state.drawRecords.filter(
      r => (r.employeeCategory === 'regular' || !r.employeeCategory) && r.prizeCategory === 'travel_friendly'
    ).length;
    return {
      smallPrizeUsed,
      smallPrizeMax: 0,
      travelFriendlyUsed,
      travelFriendlyMax: state.eligibilitySettings?.regularTravelFriendlyMax ?? travelFriendlyQuota,
    };
  }, [state.quotaUsage, state.drawRecords, state.eligibilitySettings, travelFriendlyQuota]);

  // Save Quotas
  const handleSaveQuotas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stagingSafeMode) return;
    setQuotaSaveLoading(true);
    setQuotaSaveSuccess(null);
    try {
      const res = await adminFetch('/api/admin/eligibility-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          regularSmallPrizeMax: 0,
          regularTravelFriendlyMax: Number(travelFriendlyQuota),
        }),
      });
      if (res.ok) {
        setQuotaSaveSuccess('Prize eligibility quotas updated successfully!');
        if (onRefreshState) onRefreshState();
        setTimeout(() => setQuotaSaveSuccess(null), 3500);
      }
    } catch (err) {
      console.error('Failed to save quotas:', err);
    } finally {
      setQuotaSaveLoading(false);
    }
  };

  // Change category for a prize baseCode
  const handleChangePrizeCategory = async (baseCode: string, category: PrizeCategory) => {
    if (stagingSafeMode) return;
    const catNorm = normalizePrizeCategory(category);
    if (!catNorm.valid || !catNorm.category) return;
    const validatedCategory = catNorm.category;

    try {
      const res = await adminFetch('/api/admin/set-prize-category', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ baseCode, category: validatedCategory }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.warning) {
          setUploadWarning(json.warning);
        }
        if (onRefreshState) {
          onRefreshState();
        }
      }
    } catch (err) {
      console.error('Failed to set category:', err);
    }
  };

  // Top Prizes Secret Manifest State (Admin Only - Authoritative from /api/admin/top-prizes)
  const unsavedEditsRef = useRef<Map<number, string>>(new Map());
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [manifestLoading, setManifestLoading] = useState(false);

  const [topPrizes, setTopPrizes] = useState<TopPrizeConfig[]>(() => {
    if (state.topPrizes && state.topPrizes.length > 0) {
      return state.topPrizes.map(tp => ({
        ...tp,
        realItemName: '', // Never inject placeholder demo names; wait for authoritative Admin manifest
      }));
    }
    return [];
  });
  const [topCountInput, setTopCountInput] = useState<number>(() => {
    return (state.topPrizes && state.topPrizes.length > 0) ? state.topPrizes.length : 7;
  });
  const [topCountLoading, setTopCountLoading] = useState(false);
  const [topSaveLoading, setTopSaveLoading] = useState(false);
  const [topSaveSuccess, setTopSaveSuccess] = useState<string | null>(null);
  const [topError, setTopError] = useState<string | null>(null);

  // Requirement 1 & 5 & 6 & 8: Authoritative Secret Manifest fetch with JWT authentication
  // Preserves unsaved edits even if initial fetch is delayed or called after user started editing
  const fetchTopPrizesManifest = useCallback(async () => {
    setManifestLoading(true);
    try {
      const res = await adminFetch('/api/admin/top-prizes');
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !Array.isArray(data.topPrizes)) {
        const errorMsg = data?.error || data?.message || `Failed to fetch Top Prizes manifest (HTTP ${res.status})`;
        // Requirement 8: Show clear error without discarding unsaved changes
        setTopError(errorMsg);
        return;
      }

      setTopError(null);
      const serverManifest: TopPrizeConfig[] = data.topPrizes;

      setTopPrizes(serverManifest.map(serverTp => {
        // Requirement 6: If Admin already edited this rank locally, preserve their unsaved edit
        const hasUnsaved = unsavedEditsRef.current.has(serverTp.rank);
        const resolvedName = hasUnsaved
          ? (unsavedEditsRef.current.get(serverTp.rank) ?? '')
          : (serverTp.realItemName ?? '');

        return {
          ...serverTp,
          code: serverTp.code, // Always preserve server code strictly; never regenerate
          realItemName: resolvedName,
          stageAwardedToCode: serverTp.stageAwardedToCode,
          stageAwardedToName: serverTp.stageAwardedToName,
          stageAwardedTime: serverTp.stageAwardedTime,
        };
      }));

      setTopCountInput(serverManifest.length);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error loading Secret Manifest.';
      console.warn('Failed to fetch top prizes manifest from Admin endpoint:', err);
      // Requirement 8: Show clear error without discarding unsaved changes
      setTopError(msg);
    } finally {
      setManifestLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTopPrizesManifest();
  }, [fetchTopPrizesManifest]);

  // Requirement 2 & 4: Separate editable Secret Manifest state from public polling state (/api/state)
  // Public state intentionally omits realItemName; NEVER overwrite or populate realItemName from public state
  useEffect(() => {
    if (!state.topPrizes || state.topPrizes.length === 0) return;

    setTopPrizes(prev => {
      if (prev.length === 0) return prev; // Initial load handled by fetchTopPrizesManifest

      return prev.map(tp => {
        const publicMatch = state.topPrizes?.find(p => p.rank === tp.rank);
        if (!publicMatch) return tp;

        return {
          ...tp,
          // Retain existing code and realItemName (including unsaved edits) completely intact
          stageAwardedToCode: publicMatch.stageAwardedToCode,
          stageAwardedToName: publicMatch.stageAwardedToName,
          stageAwardedTime: publicMatch.stageAwardedTime,
        };
      });
    });
  }, [state.topPrizes]);

  // Set Top Prize Count (1-20) with backend validation and automatic TOP-XXXX generation
  const handleConfirmTopCount = async (targetCount: number) => {
    const clamped = Math.max(1, Math.min(20, Math.floor(targetCount)));
    setTopError(null);
    setTopSaveSuccess(null);

    if (clamped === topPrizes.length) {
      return;
    }

    // Client-side guard: when decreasing count, reject if any rank to be removed has been drawn or awarded
    if (clamped < topPrizes.length) {
      const ranksToRemove = topPrizes.slice(clamped);
      for (const tp of ranksToRemove) {
        const isDrawn = state.drawRecords.some(
          r => r.prizeCode.toUpperCase() === tp.code.toUpperCase()
        );
        const isAwarded = Boolean(tp.stageAwardedToCode);
        if (isDrawn || isAwarded) {
          setTopError(
            `Cannot decrease Top Prize count to ${clamped}. Rank #${tp.rank} (Code: ${tp.code}) has already been ${
              isAwarded ? 'awarded through the Stage Wheel' : 'drawn by a participant'
            }. Only unused ranks from the end may be removed.`
          );
          return;
        }
      }
    }

    setTopCountLoading(true);
    try {
      const res = await adminFetch('/api/admin/set-top-count', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ count: clamped }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setTopError(data?.error || data?.message || 'Failed to update Top Prize count.');
        return;
      }

      if (stagingSafeMode && data.committed !== true) {
        setTopError('TOP Count outcome is unconfirmed. Check Supabase before retrying.');
        return;
      }
      if (!Array.isArray(data.topPrizes)) {
        setTopError(
          data.warning ||
          'TOP Count saved, but the updated manifest could not be loaded. Refresh before making another change.'
        );
        if (onRefreshState) void onRefreshState();
        return;
      }
      const returnedTopPrizes: TopPrizeConfig[] = data.topPrizes;
      setTopPrizes(returnedTopPrizes.map(serverTp => {
        const hasUnsaved = unsavedEditsRef.current.has(serverTp.rank);
        return {
          ...serverTp,
          realItemName: hasUnsaved
            ? (unsavedEditsRef.current.get(serverTp.rank) ?? '')
            : (serverTp.realItemName ?? ''),
        };
      }));
      setTopCountInput(returnedTopPrizes.length);
      setTopSaveSuccess(
        data.warning ||
        `Successfully set Top Prize Count to ${clamped}!`
      );
      if (onRefreshState) onRefreshState();
      setTimeout(() => setTopSaveSuccess(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error while setting top prize count.';
      console.error('Failed to set top prize count:', err);
      setTopError(stagingSafeMode
        ? 'TOP Count outcome unknown. Check Supabase before retrying.'
        : msg);
    } finally {
      setTopCountLoading(false);
    }
  };

  // Requirement 3: Update real prize item name in local edit state, preserving intentional empty strings
  const handleEditTopPrize = (index: number, value: string) => {
    setTopPrizes(prev => {
      const copy = [...prev];
      const targetRank = copy[index].rank;
      unsavedEditsRef.current.set(targetRank, value);
      setHasUnsavedEdits(true);
      copy[index] = { ...copy[index], realItemName: value };
      return copy;
    });
  };

  // Requirement 7 & 8: Save Top Prizes to server & refresh manifest from authenticated endpoint
  const handleSaveTopPrizes = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTopSaveLoading(true);
    setTopSaveSuccess(null);
    setTopError(null);

    try {
      const res = await adminFetch('/api/admin/set-top-prizes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ topPrizes }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        // Requirement 8: Show clear error without discarding unsaved changes
        setTopError(data?.error || data?.message || 'Failed to save Top Prizes.');
        return;
      }

      if (stagingSafeMode && data.committed !== true) {
        setTopError('TOP Prize save outcome is unconfirmed. Check Supabase before retrying.');
        return;
      }

      // Clear local unsaved edit tracking upon confirmed save
      unsavedEditsRef.current.clear();
      setHasUnsavedEdits(false);

      // Requirement 7: Refresh authoritative Secret Manifest after successful save
      await fetchTopPrizesManifest();

      setTopSaveSuccess(
        data.warning ||
        `Successfully saved Top ${topPrizes.length} prizes & synchronized prize pool!`
      );
      if (onRefreshState) onRefreshState();
      setTimeout(() => setTopSaveSuccess(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error while saving top prizes.';
      console.error('Failed to save top prizes:', err);
      // Requirement 8: Show clear error without discarding unsaved changes
      setTopError(stagingSafeMode
        ? 'TOP Prize save outcome unknown. Check Supabase before retrying.'
        : msg);
    } finally {
      setTopSaveLoading(false);
    }
  };

  // Reset Stage Wheel Winners
  const handleConfirmResetStageWinners = async () => {
    if (stagingSafeMode) return;
    setActionLoading(true);
    try {
      const res = await adminFetch('/api/admin/reset-stage-winners', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        setTopPrizes(prev =>
          prev.map(tp => ({
            rank: tp.rank,
            code: tp.code,
            realItemName: tp.realItemName,
          }))
        );
        setTopSaveSuccess('All Stage Fortune Wheel winners have been reset successfully!');
        setTimeout(() => setTopSaveSuccess(null), 3500);
        if (onRefreshState) onRefreshState();
      }
    } catch (err) {
      console.error('Failed to reset stage winners:', err);
    } finally {
      setActionLoading(false);
      setShowResetStageModal(false);
    }
  };

  // Group prizes by item/baseCode to compute summary
  const itemSummaries: PrizeItemSummary[] = useMemo(() => {
    const map = new Map<string, PrizeItemSummary>();

    state.prizes.forEach(p => {
      const key = `${p.item}:::${p.baseCode}`;
      if (!map.has(key)) {
        map.set(key, {
          item: p.item,
          baseCode: p.baseCode,
          totalQuantity: 0,
          remainingQuantity: 0,
          awardedQuantity: 0,
          category: p.category || 'regular',
        });
      }
      const summary = map.get(key)!;
      summary.totalQuantity += 1;

      const isAvailable = state.availableUnitIds.includes(p.id);
      if (isAvailable) {
        summary.remainingQuantity += 1;
      } else {
        summary.awardedQuantity += 1;
      }
    });

    return Array.from(map.values());
  }, [state.prizes, state.availableUnitIds]);

  // Filtered draw records for search
  const filteredRecords = useMemo(() => {
    if (!searchQuery.trim()) return state.drawRecords;
    const q = searchQuery.toLowerCase();
    return state.drawRecords.filter(r =>
      (r.employeeEmail && r.employeeEmail.toLowerCase().includes(q)) ||
      r.employeeName.toLowerCase().includes(q) ||
      r.prizeItem.toLowerCase().includes(q) ||
      r.prizeCode.toLowerCase().includes(q) ||
      (r.employeeCategory && r.employeeCategory.includes(q)) ||
      (r.prizeCategory && r.prizeCategory.includes(q)) ||
      r.formattedTime.toLowerCase().includes(q)
    );
  }, [state.drawRecords, searchQuery]);

  // Handle Excel file drag and drop or selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsing(true);
    setUploadError(null);
    setUploadWarning(null);
    setParsedPreview(null);

    const result = await parseExcelFile(file);
    setIsParsing(false);

    if (!result.success || !result.units) {
      setUploadError(result.errors && result.errors.length > 0 ? result.errors.join('\n') : 'Failed to parse file.');
      return;
    }

    if (result.warnings && result.warnings.length > 0) {
      setUploadWarning(result.warnings.join(' '));
    }

    setParsedPreview(result.units);
  };

  // Commit uploaded units to state
  const handleCommitPrizes = async () => {
    if (!parsedPreview) return;
    setActionLoading(true);
    setUploadError(null);
    const res = await onSetPrizes(parsedPreview, appendMode, undefined);
    setActionLoading(false);

    const isSuccess = typeof res === 'boolean' ? res : res.success;
    if (isSuccess) {
      setParsedPreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (typeof res === 'object' && res.warning) {
        setUploadWarning(res.warning);
      }
    } else {
      const errMsg = typeof res === 'object' && res.error ? res.error : 'Failed to import prizes.';
      setUploadError(errMsg);
    }
  };

  // Save new event title
  const handleSaveTitle = async () => {
    if (stagingSafeMode) return;
    if (!newEventTitle.trim()) return;
    setActionLoading(true);
    await onUpdateEventName(newEventTitle.trim());
    setActionLoading(false);
    setIsEditingTitle(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8">
      {/* Top Banner & Title Management */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Admin Control Room</span>
          </div>

          {isEditingTitle ? (
            <div className="flex items-center gap-2 mt-1">
              <input
                type="text"
                value={newEventTitle ?? ''}
                onChange={(e) => setNewEventTitle(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-amber-500/60 text-white font-serif-gala text-xl sm:text-2xl font-bold focus:outline-none focus:ring-2 focus:ring-amber-400/20"
                autoFocus
              />
              <button
                onClick={handleSaveTitle}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
              >
                Save
              </button>
              <button
                onClick={() => {
                  setNewEventTitle(state.eventName);
                  setIsEditingTitle(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-3xl font-extrabold text-white font-serif-gala">
                {state.eventName}
              </h2>
              <button
                disabled={stagingSafeMode}
                onClick={() => setIsEditingTitle(true)}
                className="p-1.5 text-slate-400 hover:text-amber-300 rounded-lg hover:bg-slate-800 transition-colors"
                title="Edit Event Title"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>
          )}

          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Manage prize eligibility quotas, authorized users, Excel inventories, and completed draws.
          </p>
        </div>

        {/* Quick Demo & Reset Controls (Temporarily Disabled under Migration Safety Lock) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative group">
            <button
              disabled
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/50 border border-slate-700/50 text-slate-400 text-xs font-semibold cursor-not-allowed opacity-60 transition-all select-none"
              title="Temporarily locked: Loading demo prizes is disabled during Supabase database migration to protect inventory."
            >
              <Lock className="w-3.5 h-3.5 text-amber-400/80" />
              <Sparkles className="w-3.5 h-3.5 text-slate-500" />
              <span>Load Demo Prizes</span>
            </button>
            <div className="absolute top-full mt-1.5 right-0 hidden group-hover:block z-30 w-64 p-2.5 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl text-[11px] text-slate-300 leading-tight pointer-events-none">
              <span className="font-bold text-amber-400 flex items-center gap-1 mb-1">
                <Lock className="w-3 h-3" /> Migration Safety Lock
              </span>
              Loading demo prizes is temporarily locked during the Supabase database migration to protect persistent inventory from overwrite.
            </div>
          </div>

          <div className="relative group">
            <button
              type="button"
              onClick={() => { setResetConfirmationText(''); setShowResetDrawsModal(true); }}
              disabled={actionLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/40 border border-rose-700/50 text-rose-300 text-xs font-semibold hover:bg-rose-900/40 disabled:opacity-50 transition-all"
              title="Reset completed draws and restore prize availability"
            >
              <Lock className="w-3.5 h-3.5 text-rose-400/80" />
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>Reset Draw Records</span>
            </button>
            <div className="absolute top-full mt-1.5 right-0 hidden group-hover:block z-30 w-64 p-2.5 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl text-[11px] text-slate-300 leading-tight pointer-events-none">
              <span className="font-bold text-rose-400 flex items-center gap-1 mb-1">
                <Lock className="w-3 h-3" /> Migration Safety Lock
              </span>
              Resetting draw records is temporarily locked during the Supabase database migration to prevent draw history loss or split-brain divergence.
            </div>
          </div>
        </div>
      </div>

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Total Units</span>
            <Gift className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold text-white mt-1">
            {state.prizes.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {itemSummaries.length} unique prize items
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center justify-between">
            <span>Remaining Units</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold text-emerald-300 mt-1">
            {state.availableUnitIds.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Ready for live draw
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center justify-between">
            <span>Awarded Units</span>
            <Trophy className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold text-amber-300 mt-1">
            {state.drawRecords.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Participants awarded
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Draw Status</span>
            <span className={`w-2.5 h-2.5 rounded-full ${state.availableUnitIds.length > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
          </div>
          <div className="text-lg sm:text-2xl font-bold mt-1">
            {state.availableUnitIds.length > 0 ? (
              <span className="text-emerald-400">ACTIVE & OPEN</span>
            ) : (
              <span className="text-rose-400">DRAW ENDED</span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {state.availableUnitIds.length > 0 ? 'Prizes still in pool' : 'All units distributed'}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* SECTION: PRIZE ELIGIBILITY SETTINGS & QUOTAS             */}
      {/* ======================================================== */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-amber-400" />
              <span>Prize Eligibility Settings</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Configure maximum special prize quotas for Regular Participants. When the quota is reached, Travel Friendly prizes are reserved exclusively for Overseas Participants.
            </p>
          </div>
        </div>

        {/* Live Quota Usage Cards */}
        <div className="mb-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-400" />
            <span>Regular Participant Special Prize Allocation (Live Usage)</span>
          </h4>

          <div className="max-w-xl">
            {/* Travel Friendly Quota Card */}
            <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                  <Plane className="w-4 h-4" />
                  <span>Travel Friendly</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                    quotaUsage.travelFriendlyUsed >= quotaUsage.travelFriendlyMax
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  }`}
                >
                  {quotaUsage.travelFriendlyUsed >= quotaUsage.travelFriendlyMax
                    ? 'Quota Reached'
                    : `${quotaUsage.travelFriendlyMax - quotaUsage.travelFriendlyUsed} remaining`}
                </span>
              </div>

              <div className="my-3">
                <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
                  {quotaUsage.travelFriendlyUsed} / {quotaUsage.travelFriendlyMax}{' '}
                  <span className="text-xs font-sans text-slate-400 font-normal">used</span>
                </div>
                <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden mt-2 border border-slate-800">
                  <div
                    className={`h-full transition-all duration-500 ${
                      quotaUsage.travelFriendlyUsed >= quotaUsage.travelFriendlyMax ? 'bg-rose-500' : 'bg-purple-400'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        quotaUsage.travelFriendlyMax > 0
                          ? (quotaUsage.travelFriendlyUsed / quotaUsage.travelFriendlyMax) * 100
                          : 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-400">
                Combined limit for Regular Participants. Overseas Participants are NOT affected by this quota and can continue drawing remaining travel-friendly prizes.
              </p>
            </div>
          </div>
        </div>

        {/* Quota Settings Form */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
            <Settings className="w-4 h-4 text-amber-400" />
            <span>Configure Regular Participant Travel Friendly Quota</span>
          </h4>

          {quotaSaveSuccess && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{quotaSaveSuccess}</span>
            </div>
          )}

          <form onSubmit={handleSaveQuotas} className="flex flex-col sm:flex-row items-center gap-4">
            <div className="w-full sm:flex-1">
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Travel Friendly Maximum Wins for Regular Participants
              </label>
              <input
                disabled={stagingSafeMode}
                type="number"
                min="0"
                max="1000"
                value={travelFriendlyQuota}
                onChange={(e) => setTravelFriendlyQuota(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                required
              />
            </div>

            <div className="w-full sm:w-auto pt-0 sm:pt-5">
              <button
                type="submit"
                disabled={stagingSafeMode || quotaSaveLoading}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50 shadow-md"
              >
                {quotaSaveLoading ? 'Saving...' : 'Save Quota Settings'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* SECTION: EXCEL UPLOAD */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-amber-400" />
              <span>Upload Prize Inventory (Excel / CSV)</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Template matches the table below: columns <span className="text-amber-300 font-medium">Prize Item</span>, <span className="text-amber-300 font-medium">Base Code</span>, <span className="text-amber-300 font-medium">Category</span>, and <span className="text-amber-300 font-medium">Quantity</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => exportCurrentPrizeInventoryToExcel(state.prizes)}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-colors shadow-sm cursor-pointer"
              title="Export active prize table as Excel file"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Export Current Inventory</span>
            </button>

            <button
              onClick={downloadSampleExcelTemplate}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition-colors shadow-sm cursor-pointer"
              title="Download clean sample template"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>Download Sample Template</span>
            </button>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-2xl p-6 sm:p-8 text-center bg-slate-950/40 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx, .xls, .csv"
            onChange={handleFileChange}
            className="hidden"
            id="excel-file-input"
          />
          <label htmlFor="excel-file-input" className="cursor-pointer flex flex-col items-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-3">
              <Upload className="w-7 h-7" />
            </div>
            <span className="text-sm font-semibold text-white mb-1">
              Click to select or drag and drop your spreadsheet
            </span>
            <span className="text-xs text-slate-400">
              Excel (.xlsx, .xls) or CSV files up to 10MB
            </span>
          </label>
        </div>

        {/* Upload Parsing Spinner */}
        {isParsing && (
          <div className="mt-4 p-4 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
            <span>Analyzing rows and expanding quantities into unique unit codes...</span>
          </div>
        )}

        {/* Upload Errors */}
        {uploadError && (
          <div className="mt-4 p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-rose-300 mb-0.5">Spreadsheet Validation Error</div>
              <div className="whitespace-pre-line leading-relaxed">{uploadError}</div>
            </div>
          </div>
        )}

        {/* Upload Warnings */}
        {uploadWarning && (
          <div className="mt-4 p-4 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-300 mb-0.5">Notice</div>
              <div className="whitespace-pre-line leading-relaxed">{uploadWarning}</div>
            </div>
          </div>
        )}

        {/* Parsed Preview Table */}
        {parsedPreview && (
          <div className="mt-6 p-5 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-800">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400 block">
                  File Preview Ready
                </span>
                <span className="text-sm font-bold text-white">
                  {parsedPreview.length} Total Units Found Across Unique Prize Items
                </span>
              </div>

              {/* Mode Toggle */}
              <div className="flex items-center gap-3 text-xs bg-slate-900 p-1.5 rounded-xl border border-slate-800">
                <button
                  type="button"
                  disabled={stagingSafeMode}
                  onClick={() => setAppendMode(false)}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                    !appendMode ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Replace Pool
                </button>
                <button
                  type="button"
                  onClick={() => setAppendMode(true)}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                    appendMode ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Append Units
                </button>
              </div>
            </div>

            {/* Preview Sample List */}
            <div className="max-h-60 overflow-y-auto space-y-1.5 mb-4 pr-1">
              {parsedPreview.slice(0, 15).map((u, i) => (
                <div key={i} className="text-xs font-mono flex items-center justify-between p-2 rounded-lg bg-slate-900/60 border border-slate-800/80">
                  <span className="text-white truncate max-w-[240px] sm:max-w-md">{u.item}</span>
                  <span className="text-amber-400 font-bold shrink-0">{u.code}</span>
                </div>
              ))}
              {parsedPreview.length > 15 && (
                <div className="text-center text-[11px] text-slate-500 py-1 font-mono">
                  + {parsedPreview.length - 15} more units...
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-400">
                {!appendMode
                  ? '⚠️ Destructive replacement is disabled. Database prize imports must be append-only.'
                  : 'Appending will register new items into Supabase inventory and generate codes without affecting existing winners.'}
              </span>

              <button
                type="button"
                disabled={actionLoading || (stagingSafeMode && !appendMode)}
                onClick={handleCommitPrizes}
                
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-50"
              >
                {actionLoading ? 'Importing...' : appendMode ? 'Append Prizes to Pool' : 'Replace Entire Prize Pool'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: PRIZE ITEM INVENTORY & REMAINING QUANTITY */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-400" />
              <span>Prize Items & Categories</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Live inventory tracking. Assign categories to control which participant groups can win each item.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => {
                setManualError(null);
                setShowManualAddModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold transition-all shadow-sm active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Manual Add Prize</span>
            </button>

            <span className="text-xs font-mono font-semibold px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300">
              {itemSummaries.length} Prize Items
            </span>
          </div>
        </div>

        {itemSummaries.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-slate-950/40 rounded-2xl border border-slate-800">
            No prizes currently configured. Upload an Excel file or click &quot;Load Demo Prizes&quot; above to populate.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4">Prize Item</th>
                  <th className="py-3 px-4">Base Code</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-center">Total Qty</th>
                  <th className="py-3 px-4 text-center">Awarded</th>
                  <th className="py-3 px-4 text-center">Remaining</th>
                  <th className="py-3 px-4">Stock Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {itemSummaries.map((item) => {
                  const percentLeft = Math.round((item.remainingQuantity / item.totalQuantity) * 100);
                  const isDepleted = item.remainingQuantity === 0;
                  const isExpanded = expandedBaseCode === item.baseCode;
                  const itemUnits = state.prizes.filter(p => p.baseCode === item.baseCode);
                  const currentCategory = item.category || 'regular';

                  return (
                    <React.Fragment key={item.baseCode}>
                      <tr className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-white">
                          {item.item}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-amber-400">
                          {item.baseCode}
                        </td>

                        {/* Category Selector on the fly */}
                        <td className="py-3.5 px-4">
                          <select
                            value={currentCategory}
                            disabled={stagingSafeMode}
                             onChange={(e) => handleChangePrizeCategory(item.baseCode, e.target.value as PrizeCategory)}
                            className={`text-xs px-2.5 py-1 rounded-lg border font-semibold outline-none transition-colors cursor-pointer ${
                              currentCategory === 'travel_friendly'
                                ? 'bg-purple-950/60 border-purple-500/40 text-purple-300'
                                : currentCategory === 'small_prize'
                                ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                                : 'bg-blue-950/60 border-blue-500/40 text-blue-300'
                            }`}
                          >
                            <option value="regular">Regular</option>
                            <option value="travel_friendly">Travel Friendly</option>
                            <option value="small_prize">Small Prize</option>
                          </select>
                        </td>

                        <td className="py-3.5 px-4 text-center font-bold text-slate-200">
                          {item.totalQuantity}
                        </td>
                        <td className="py-3.5 px-4 text-center font-semibold text-amber-400">
                          {item.awardedQuantity}
                        </td>
                        <td className="py-3.5 px-4 text-center font-extrabold text-base">
                          <span className={item.remainingQuantity > 0 ? 'text-emerald-400' : 'text-slate-500'}>
                            {item.remainingQuantity}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                              <div
                                className={`h-full transition-all duration-500 ${
                                  isDepleted
                                    ? 'bg-slate-600'
                                    : percentLeft <= 25
                                    ? 'bg-rose-500'
                                    : percentLeft <= 50
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-400'
                                }`}
                                style={{ width: `${percentLeft}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 w-9 text-right">
                              {percentLeft}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Edit Button for Prize Item */}
                            <button
                              disabled={stagingSafeMode && !onEditItem}
                              onClick={() => handleStartEditItem(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-colors cursor-pointer"
                              title="Edit Prize Item Name & Details"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>

                            {item.awardedQuantity === 0 && (
                              <div className="relative group">
                                <button
                                  type="button"
                                  disabled={actionLoading}
                                  onClick={async () => {
                                    if (!window.confirm(`Delete "${item.item}" (${item.baseCode}) and all its prize units? This cannot be undone.`)) return;
                                    setActionLoading(true);
                                    try {
                                      const success = await onRemoveItem(item.baseCode);
                                      if (!success) {
                                        window.alert('Delete failed or could not be confirmed. Check Supabase inventory before retrying.');
                                      }
                                    } finally {
                                      setActionLoading(false);
                                    }
                                  }}
                                  className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 rounded-lg disabled:opacity-40"
                                  title="Delete this unawarded prize item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                                <div className="absolute bottom-full mb-1 right-0 hidden group-hover:block z-30 w-56 p-2 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl text-[10px] text-slate-300 leading-tight pointer-events-none text-left">
                                  <span className="font-bold text-amber-400 flex items-center gap-1 mb-0.5">
                                    <Lock className="w-2.5 h-2.5" /> Migration Safety Lock
                                  </span>
                                  Deleting prize items is temporarily disabled during Supabase database migration to prevent data loss.
                                </div>
                              </div>
                            )}
                            <button
                              onClick={() => setExpandedBaseCode(isExpanded ? null : item.baseCode)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                            >
                              <span>{itemUnits.length} Codes</span>
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable row showing individual unique prize codes */}
                      {isExpanded && (
                        <tr className="bg-slate-950/70 border-b border-slate-800">
                          <td colSpan={8} className="p-4">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                              Individual Unit Codes for &quot;{item.item}&quot;:
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                              {itemUnits.map((u) => {
                                const isAvailable = state.availableUnitIds.includes(u.id);
                                const awardedRecord = state.drawRecords.find(r => r.prizeCode === u.code);

                                return (
                                  <div
                                    key={u.id}
                                    className={`p-2.5 rounded-xl border flex flex-col justify-between text-xs ${
                                      isAvailable
                                        ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                                        : 'bg-slate-900 border-slate-800 text-slate-400'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between font-mono font-bold">
                                      <span className="text-amber-300">{u.code}</span>
                                      <span
                                        className={`px-1.5 py-0.2 rounded text-[9px] uppercase font-bold tracking-wider ${
                                          isAvailable
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'bg-rose-500/20 text-rose-300'
                                        }`}
                                      >
                                        {isAvailable ? 'Available' : 'Awarded'}
                                      </span>
                                    </div>
                                    {!isAvailable && awardedRecord && (
                                      <div className="mt-1 pt-1 border-t border-slate-800 text-[10px] text-slate-400 truncate">
                                        Won by: <strong className="text-slate-200">{awardedRecord.employeeEmail || awardedRecord.employeeName}</strong>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* SECTION: TOP PRIZES SECRET MANIFEST (ADMIN ONLY VIEW)     */}
      {/* ======================================================== */}
      <div className="bg-slate-900/90 border-2 border-amber-500/40 rounded-3xl p-6 sm:p-8 shadow-xl gold-border-glow">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6 pb-4 border-b border-amber-500/20">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wider mb-2">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              <span>TOP PRIZE SECRET MANIFEST • ADMIN ONLY</span>
            </div>
            <h3 className="text-lg sm:text-2xl font-bold text-white font-serif-gala tracking-wide flex items-center gap-2">
              <span>Top {topPrizes.length} Prize Items (Admin Secret View)</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
              When participants spin the lucky draw, they only see <strong className="text-amber-300 font-mono">TOP {topPrizes.length}</strong> with their code. The secret actual prize item names below are strictly hidden from participants and only visible to administrators. Changing the Top Prize count here dynamically adjusts the prize pool and Stage View Fortune Wheel.
            </p>
          </div>

          {/* Controls: Top Count Box + Set Count + Save Top Prizes */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-2xl border border-slate-800">
              <span className="text-xs font-semibold text-slate-300 ml-1">Top Count:</span>
              <button
                disabled={false}
                type="button"
                onClick={() => setTopCountInput(prev => Math.max(1, prev - 1))}
                className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                title="Decrease Count"
              >
                -
              </button>
              <input
                disabled={false}
                type="number"
                min="1"
                max="20"
                value={topCountInput ?? 7}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  if (!isNaN(val)) setTopCountInput(val);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleConfirmTopCount(topCountInput);
                  }
                }}
                className="w-14 px-2 py-1 text-center bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
              />
              <button
                disabled={false}
                type="button"
                onClick={() => setTopCountInput(prev => Math.min(20, prev + 1))}
                className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                title="Increase Count"
              >
                +
              </button>
              <button
                type="button"
                disabled={topCountLoading || topCountInput === topPrizes.length}
                 onClick={() => handleConfirmTopCount(topCountInput)}
                
                className="ml-1 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {topCountLoading ? 'Updating...' : 'Set Count'}
              </button>
            </div>

            <button
              disabled={topSaveLoading}
               onClick={() => handleSaveTopPrizes()}
              
              className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer disabled:opacity-50 ${
                hasUnsavedEdits
                  ? 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 ring-2 ring-amber-400/50 gold-border-glow'
                  : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 hover:from-amber-400 hover:to-yellow-400'
              }`}
            >
              <Save className="w-4 h-4 text-slate-950" />
              <span>
                {topSaveLoading
                  ? 'Saving...'
                  : hasUnsavedEdits
                  ? 'Save Unsaved Changes'
                  : 'Save Top Prizes'}
              </span>
              {hasUnsavedEdits && (
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" title="Unsaved changes pending" />
              )}
            </button>
          </div>
        </div>

        {topError && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{topError}</span>
          </div>
        )}

        {topSaveSuccess && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{topSaveSuccess}</span>
          </div>
        )}

        {/* Table of Top Prizes */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4 w-28">Rank</th>
                <th className="py-3 px-4">Secret Real Prize Item Name (Admin Only)</th>
                <th className="py-3 px-4 text-right">Stage Fortune Wheel Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {topPrizes.map((tp, idx) => {
                return (
                  <tr key={tp.rank} className="hover:bg-slate-800/40 transition-colors">
                    {/* Rank Badge */}
                    <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold ${
                          tp.rank === 1
                            ? 'bg-amber-500 text-slate-950'
                            : tp.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : tp.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}>
                          #{tp.rank}
                        </span>
                        <span className="text-xs font-serif-gala text-amber-300">
                          {tp.rank === 1 ? 'Grand Prize' : `${tp.rank}th Prize`}
                        </span>
                      </div>
                    </td>

                    {/* Real Prize Item Name Input */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <input
                disabled={false}
                          type="text"
                          value={tp.realItemName ?? ''}
                          onChange={(e) => handleEditTopPrize(idx, e.target.value)}
                          placeholder="e.g. Apple MacBook Pro, iPhone 16 Pro, etc."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </td>

                    {/* Stage Fortune Wheel Awarded Status */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {tp.stageAwardedToCode ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold font-mono">
                          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          <span>Awarded to Code {tp.stageAwardedToCode}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Pending Stage Draw
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer info & Reset button */}
        <div className="mt-4 pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-amber-400" />
            <span>Top Prize ticket name in participant lucky draw: <strong className="text-amber-300 font-mono">TOP {topPrizes.length}</strong></span>
          </div>

          <div className="flex items-center gap-2">
            <button
              disabled={stagingSafeMode}
               onClick={() => setShowResetStageModal(true)}
              className="text-xs text-rose-400 hover:text-rose-300 font-medium transition-colors underline underline-offset-2 cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Stage Wheel Winners</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION: AUTHORIZED USERS */}
      <UserManagement stagingSafeMode={stagingSafeMode} />

      {/* SECTION 3: COMPLETED DRAWS RECORD */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <span>Record of All Completed Draws</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Auditable timestamped log of each participant, their eligibility category, awarded prize item, and category.
            </p>
          </div>

          {/* Search bar & Export Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search email, category, or code..."
                className="pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 w-48 sm:w-60"
              />
            </div>

            <button
              onClick={() => exportDrawRecordsToExcel(state.drawRecords, state.eventName)}
              disabled={state.drawRecords.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
              title="Export Winners to Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              onClick={() => exportDrawRecordsToCSV(state.drawRecords, state.eventName)}
              disabled={state.drawRecords.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700 shadow-sm"
              title="Export Winners to CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-slate-950/40 rounded-2xl border border-slate-800">
            {searchQuery
              ? `No completed draw records matching "${searchQuery}".`
              : 'No draws have taken place yet. Once participants spin, results will automatically appear here.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Email Address</th>
                  <th className="py-3 px-4">Participant Category</th>
                  <th className="py-3 px-4">Prize Item</th>
                  <th className="py-3 px-4">Prize Category</th>
                  <th className="py-3 px-4">Unique Prize Code</th>
                  <th className="py-3 px-4 text-right">Draw Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRecords.map((record, index) => {
                  const empCat = record.employeeCategory || 'regular';
                  const prizeCat = record.prizeCategory || 'regular';

                  return (
                    <tr key={record.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {state.drawRecords.length - index}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-white font-mono text-xs sm:text-sm">
                        {record.employeeEmail || record.employeeName}
                      </td>

                      {/* Participant Category Badge */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            empCat === 'overseas'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          }`}
                        >
                          {empCat.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-200 font-medium">
                        {record.prizeItem}
                      </td>

                      {/* Prize Category Badge - Regular standardized to Blue */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            prizeCat === 'travel_friendly'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          }`}
                        >
                          {prizeCat.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold text-amber-400">
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 inline-block">
                          {record.prizeCode}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right text-slate-400 font-mono text-xs">
                        {record.formattedTime}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* RESET DRAWS CONFIRMATION MODAL */}
      {showResetDrawsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <RotateCcw className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">
              Reset All Completed Draws?
            </h3>
            <p className="text-xs text-slate-300 mb-4">
              This will clear all <strong className="text-amber-300">{state.drawRecords.length} winner records</strong> and return all prize codes back to the available pool.
            </p>

            {/* Migration Safety Lock Notice */}
            <div className="mb-5 p-3 rounded-2xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2.5 text-left">
              <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-rose-300 font-semibold mb-0.5">Permanent Reset Warning</strong>
                <span>This permanently deletes completed draw records and restores prize availability in Supabase. Export a backup before proceeding. Do not retry if the result is uncertain.</span>
              </div>
            </div>

            <div className="mb-4 text-left">
              <label className="block text-xs text-slate-300 mb-2">
                Type <strong className="text-rose-300 font-mono">RESET ALL DRAWS</strong> to confirm:
              </label>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={resetConfirmationText}
                onChange={(e) => setResetConfirmationText(e.target.value)}
                placeholder="RESET ALL DRAWS"
                disabled={actionLoading}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-600 text-white text-sm font-mono focus:outline-none focus:border-rose-400"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setResetConfirmationText(''); setShowResetDrawsModal(false); }}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={actionLoading || resetConfirmationText !== 'RESET ALL DRAWS'}
                onClick={async () => {
                  if (actionLoading || resetConfirmationText !== 'RESET ALL DRAWS') return;
                  setActionLoading(true);
                  try {
                    const success = await onResetDraws();
                    if (success) {
                      setResetConfirmationText('');
                      setShowResetDrawsModal(false);
                    } else {
                      window.alert('Reset was not confirmed. Check Supabase state before retrying.');
                    }
                  } catch {
                    window.alert('Reset result is uncertain. Check Supabase before retrying.');
                  } finally {
                    setActionLoading(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{actionLoading ? 'Resetting...' : 'Confirm Reset'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET STAGE WHEEL WINNERS CONFIRMATION MODAL */}
      {showResetStageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <RotateCcw className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">
              Reset Stage Wheel Winners?
            </h3>
            <p className="text-xs text-slate-300 mb-6">
              This will clear all Fortune Wheel winning assignments on the stage board, allowing you to spin the wheel again from Prize #{topPrizes.length} down to Grand Prize #1.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowResetStageModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetStageWinners}
                disabled={actionLoading}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {actionLoading ? 'Resetting...' : 'Yes, Reset Wheel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SEED DEMO CONFIRMATION MODAL */}
      {showSeedDemoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">
              Load Festive Demo Prizes?
            </h3>
            <p className="text-xs text-slate-300 mb-4">
              This will load ready-to-test gala prizes with pre-configured prize categories, and reset current draw records.
            </p>

            {/* Migration Safety Lock Notice */}
            <div className="mb-5 p-3 rounded-2xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5 text-left">
              <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-amber-300 font-semibold mb-0.5">Migration Safety Lock Active</strong>
                <span>Loading demo prizes is temporarily locked during the Supabase database migration to protect persistent Supabase inventory from being overwritten.</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowSeedDemoModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                disabled
                className="flex-1 py-2.5 rounded-xl bg-amber-950/40 border border-amber-800/40 text-amber-400 text-xs font-bold transition-colors cursor-not-allowed opacity-50 flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Temporarily Locked</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL ADD PRIZE MODAL */}
      {showManualAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 text-left shadow-2xl relative">
            <button
              onClick={() => setShowManualAddModal(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <Gift className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Manual Add Prize Item</h3>
                <p className="text-xs text-slate-400">Add a new prize item directly into the pool.</p>
              </div>
            </div>

            {manualError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{manualError}</span>
              </div>
            )}

            <form onSubmit={handleManualAddPrize} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Prize Item Name <span className="text-amber-400">*</span>
                </label>
                <input
                  type="text"
                  value={manualItem}
                  onChange={(e) => setManualItem(e.target.value)}
                  placeholder="e.g. iPad Air M2 (128GB)"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Prize Code / Base <span className="text-amber-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={manualBaseCode}
                    onChange={(e) => setManualBaseCode(e.target.value.toUpperCase())}
                    placeholder="e.g. IPD-2026"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Quantity <span className="text-amber-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={manualQuantity}
                    onChange={(e) => setManualQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Prize Category <span className="text-amber-400">*</span>
                </label>
                <select
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as PrizeCategory)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                >
                  <option value="regular">Regular</option>
                  <option value="travel_friendly">Travel Friendly</option>
                  <option value="small_prize">Small Prize</option>
                </select>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowManualAddModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold transition-all shadow-md disabled:opacity-50"
                >
                  {actionLoading ? 'Adding...' : 'Add to Prize Pool'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PRIZE ITEM MODAL */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-6 text-left shadow-2xl relative gold-border-glow">
            <button
              onClick={() => setEditingItem(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Edit Prize Item</h3>
                <p className="text-xs text-slate-400">Update item name, category, or total pool quantity.</p>
              </div>
            </div>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            {editSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{editSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditItem} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Prize Item Name <span className="text-amber-400">*</span>
                </label>
                <input
                  type="text"
                  value={editItemName}
                  onChange={(e) => setEditItemName(e.target.value)}
                  placeholder="e.g. iPhone 16 Pro Max"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Base Code <span className="text-slate-500 font-normal">(Read-Only)</span>
                  </label>
                  <input
                    type="text"
                    value={editBaseCode}
                    readOnly
                    title="Base Code cannot be modified once created."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 font-mono text-xs sm:text-sm cursor-not-allowed select-none"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Permanent identifier
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Total Quantity <span className="text-amber-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                  />
                  {editingItem.awardedQuantity > 0 && (
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Currently awarded: <strong className="text-amber-400">{editingItem.awardedQuantity}</strong> (enforced by database)
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Prize Category <span className="text-amber-400">*</span>
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as PrizeCategory)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                >
                  <option value="regular">Regular</option>
                  <option value="travel_friendly">Travel Friendly</option>
                  <option value="small_prize">Small Prize</option>
                </select>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editLoading}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-bold transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {editLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
