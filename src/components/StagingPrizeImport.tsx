import React, { useRef, useState } from 'react';
import type { PrizeUnit } from '../types/draw';
import { parseExcelFile } from '../utils/excel';
import { preparePrizeImport } from '../utils/prizeImportAdapter';

type ImportResult = {
  success: boolean;
  error?: string;
  warning?: string;
};

type Props = {
  onSetPrizes: (
    prizes: PrizeUnit[],
    append: boolean
  ) => Promise<ImportResult>;
};

export function StagingPrizeImport({ onSetPrizes }: Props) {
  const [preview, setPreview] = useState<PrizeUnit[]>([]);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const busyRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadFile = async (file?: File) => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setPreview([]);
    setError('');
    setNotice('');
    setFilename(file.name);

    try {
      const result = await parseExcelFile(file);

      if (!result.success || !result.units?.length) {
        throw new Error(
          result.errors?.join('; ') || 'Excel parsing failed.'
        );
      }

      // Validate before anything can be submitted.
      preparePrizeImport(result.units, true);

      setPreview(result.units);
      if (result.warnings?.length) {
        setNotice(result.warnings.join('; '));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!preview.length || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      preparePrizeImport(preview, true);
      const result = await onSetPrizes(preview, true);

      if (!result.success) {
        setError(
          result.error ||
          'Import not confirmed. Check inventory before retrying.'
        );
        return;
      }

      setNotice(
        result.warning ||
        'Import confirmed. Inventory updated in Supabase.'
      );
      setPreview([]);
      setFilename('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)) +
        ' Check inventory before retrying.'
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-amber-700/40 bg-slate-900 p-5 space-y-4">
      <h3 className="text-xl font-bold text-amber-200">
        Excel Prize Import
      </h3>

      <p className="text-sm text-slate-300">
        Staging — Append Only. Existing inventory and draw records
        cannot be replaced.
      </p>

      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        disabled={busy}
        onChange={e => loadFile(e.target.files?.[0])}
        className="block w-full text-sm"
        aria-label="Upload prize Excel or CSV"
      />

      {filename && (
        <p className="text-sm text-slate-300">
          Selected file: {filename}
        </p>
      )}

      {preview.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-white">
            Preview: {preview.length} prize units,
            {' '}{new Set(preview.map(p => p.baseCode)).size} prize items
          </p>

          <div className="max-h-64 overflow-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-amber-200">
                  <th className="p-2">Code</th>
                  <th className="p-2">Prize</th>
                  <th className="p-2">Category</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((p, i) => (
                  <tr key={`${p.baseCode}-${i}`} className="border-t border-slate-700">
                    <td className="p-2">{p.code}</td>
                    <td className="p-2">{p.item}</td>
                    <td className="p-2">{p.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950 disabled:opacity-50"
          >
            {busy ? 'Processing...' : 'Confirm Append Import'}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-red-300 whitespace-pre-wrap">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-amber-200 whitespace-pre-wrap">
          {notice}
        </p>
      )}
    </section>
  );
}
