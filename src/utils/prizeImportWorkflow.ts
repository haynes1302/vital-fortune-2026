export interface ImportRpcResponse {
  data: any;
  error: any;
}

export type ImportRpc = (
  name: string,
  args?: Record<string, unknown>
) => Promise<ImportRpcResponse>;

export interface PrizeImportWorkflowResult {
  success: boolean;
  importCommitted: boolean | null;
  stateRefreshRequired: boolean;
  outcomeUnknown?: boolean;
  result?: any;
  state?: any;
  error?: any;
}

export async function executePrizeImportWorkflow(
  rpc: ImportRpc,
  items: unknown[]
): Promise<PrizeImportWorkflowResult> {
  let importResponse: ImportRpcResponse;

  try {
    importResponse = await rpc(
      'import_prize_inventory_v1',
      { p_items: items }
    );
  } catch {
    return {
      success: false,
      importCommitted: null,
      stateRefreshRequired: true,
      outcomeUnknown: true,
      error: 'IMPORT_OUTCOME_UNKNOWN',
    };
  }

  if (importResponse.error || importResponse.data?.success === false) {
    return {
      success: false,
      importCommitted: false,
      stateRefreshRequired: false,
      error: importResponse.error || importResponse.data,
    };
  }

  if (importResponse.data?.success !== true) {
    return {
      success: false,
      importCommitted: null,
      stateRefreshRequired: true,
      outcomeUnknown: true,
      error: 'IMPORT_OUTCOME_UNKNOWN',
    };
  }

  // Database explicitly confirmed import success.
  // Never call the import RPC again during state refresh.
  try {
    const stateResponse = await rpc('get_admin_draw_state_v1');

    if (
      stateResponse.error ||
      stateResponse.data?.success !== true ||
      !stateResponse.data.data
    ) {
      return {
        success: true,
        importCommitted: true,
        stateRefreshRequired: true,
        result: importResponse.data,
      };
    }

    return {
      success: true,
      importCommitted: true,
      stateRefreshRequired: false,
      result: importResponse.data,
      state: stateResponse.data.data,
    };
  } catch {
    return {
      success: true,
      importCommitted: true,
      stateRefreshRequired: true,
      result: importResponse.data,
    };
  }
}
