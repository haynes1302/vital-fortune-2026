import React from 'react';
import { StagingPrizeImport } from './StagingPrizeImport';
import type { PrizeUnit } from '../types/draw';
import { LuckyDrawState } from '../types/draw';

/** Check 103C-R2: bounded, read-only administrator view.
 * Legacy AdminPage writes are deliberately unavailable in Staging until migrated.
 */
export function StagingAdminReadOnly({
  state,
  onSetPrizes,
}: {
  state: LuckyDrawState;
  onSetPrizes: (
    prizes: PrizeUnit[],
    append: boolean
  ) => Promise<{ success: boolean; error?: string; warning?: string }>;
}) {
  const remaining = state.availableUnitIds.length;
  const awarded = state.drawRecords.length;
  return (
    <section className="max-w-6xl mx-auto px-4 py-8 space-y-6 text-slate-100">
      <StagingPrizeImport onSetPrizes={onSetPrizes} />
      <header>
        <h2 className="text-3xl font-bold text-amber-300">Admin Dashboard</h2>
        <p className="text-amber-200/80 text-sm mt-2">Staging — live database data, read-only. Prize and employee changes are disabled pending UAT.</p>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-slate-900 border border-amber-800/40 p-5"><div className="text-slate-400 text-sm">Available prizes</div><div className="text-3xl font-black mt-2">{remaining}</div></div>
        <div className="rounded-2xl bg-slate-900 border border-amber-800/40 p-5"><div className="text-slate-400 text-sm">Awards recorded</div><div className="text-3xl font-black mt-2">{awarded}</div></div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-700">
        <h3 className="p-4 font-bold text-amber-200">Prize units ({state.prizes.length})</h3>
        <table className="w-full text-left text-sm"><thead className="bg-slate-900 text-slate-300"><tr><th className="p-3">Code</th><th className="p-3">Prize</th><th className="p-3">Status</th></tr></thead>
          <tbody>{state.prizes.map(p => <tr key={p.id} className="border-t border-slate-800"><td className="p-3 font-mono">{p.code}</td><td className="p-3">{p.item}</td><td className="p-3">{state.availableUnitIds.includes(p.id) ? 'Available' : 'Awarded'}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-700">
        <h3 className="p-4 font-bold text-amber-200">Draw records ({awarded})</h3>
        <table className="w-full text-left text-sm"><thead className="bg-slate-900 text-slate-300"><tr><th className="p-3">Employee</th><th className="p-3">Prize code</th><th className="p-3">Prize</th></tr></thead>
          <tbody>{state.drawRecords.map(r => <tr key={r.id} className="border-t border-slate-800"><td className="p-3">{r.employeeEmail || r.employeeName}</td><td className="p-3 font-mono">{r.prizeCode}</td><td className="p-3">{r.prizeItem}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
