import { describe, it, expect, vi } from 'vitest';
import { executePrizeImportWorkflow } from './prizeImportWorkflow';

const items = [{
  item_name: 'Test Speaker',
  base_code: 'TEST01',
  category: 'regular',
  quantity: 2,
}];

describe('Check 103C-R51 Import RPC Workflow', () => {
  it('imports once and refreshes Admin State', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: { success: true, units_added: 2 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { success: true, data: { prizeUnits: [] } },
        error: null,
      });

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(true);
    expect(result.importCommitted).toBe(true);
    expect(result.stateRefreshRequired).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(
      1, 'import_prize_inventory_v1', { p_items: items }
    );
    expect(rpc).toHaveBeenNthCalledWith(
      2, 'get_admin_draw_state_v1'
    );
  });

  it('does not retry import when State refresh fails', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: { success: true, units_added: 2 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Refresh failed' },
      });

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(true);
    expect(result.importCommitted).toBe(true);
    expect(result.stateRefreshRequired).toBe(true);
    expect(
      rpc.mock.calls.filter(
        call => call[0] === 'import_prize_inventory_v1'
      )
    ).toHaveLength(1);
  });

  it('does not refresh State when import fails', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Import failed' },
    });

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(false);
    expect(result.importCommitted).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('handles a thrown State refresh error', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: { success: true },
        error: null,
      })
      .mockRejectedValueOnce(new Error('Network failure'));

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(true);
    expect(result.importCommitted).toBe(true);
    expect(result.stateRefreshRequired).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});


describe('Check 103C-R52 Unknown Import Outcomes', () => {
  it('does not accept an empty RPC result as confirmed success', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(false);
    expect(result.importCommitted).toBeNull();
    expect(result.outcomeUnknown).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('does not retry import after network exception', async () => {
    const rpc = vi.fn()
      .mockRejectedValueOnce(new Error('Network interrupted'));

    const result = await executePrizeImportWorkflow(rpc, items);

    expect(result.success).toBe(false);
    expect(result.importCommitted).toBeNull();
    expect(result.outcomeUnknown).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
