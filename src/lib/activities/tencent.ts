import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { RawCell, RawSnapshot, CellStyle } from '../../features/activities/api/types.ts';
export const DOCUMENT_ID = 'DVWxqcXhQc2hNWVBG';
export const SHEET_ID = 's65pkk';
export const SHEET_NAME = '26活动';
export class ActivitySyncError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const READS = ['get_sheet_info', 'get_cell_data', 'get_merged_cells', 'get_cell_style'] as const;
export interface ReadClient {
  call(
    name: (typeof READS)[number],
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
function failure(code: unknown): ActivitySyncError {
  if (String(code).includes('400006') || String(code) === '401')
    return new ActivitySyncError('authorization', '腾讯文档授权失败，请更新服务端 Token');
  if (String(code).includes('400007'))
    return new ActivitySyncError('permission', '腾讯文档接口返回 VIP 权限不足');
  if (String(code).includes('400008'))
    return new ActivitySyncError('credits', '腾讯文档接口返回积分不足');
  return new ActivitySyncError(
    'upstream',
    '腾讯文档读取失败；保留上一次成功快照，请检查授权、文档权限或网络'
  );
}
export async function connectTencent(): Promise<ReadClient> {
  const token = process.env.TENCENT_DOCS_TOKEN?.trim();
  if (!token)
    throw new ActivitySyncError('missing-token', '待接入：未配置服务端 TENCENT_DOCS_TOKEN');
  const client = new Client({ name: 'heping-activity-dashboard-readonly', version: '1.0.0' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL('https://docs.qq.com/api/v6/sheet/mcp'), {
        requestInit: { headers: { Authorization: token }, redirect: 'error' },
        reconnectionOptions: {
          maxRetries: 0,
          initialReconnectionDelay: 1000,
          maxReconnectionDelay: 1000,
          reconnectionDelayGrowFactor: 1
        },
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            signal: AbortSignal.any([
              ...(init?.signal ? [init.signal] : []),
              AbortSignal.timeout(45000)
            ])
          })
      })
    );
    // Official archive uses sheet.* names; live service currently exposes bare names.
    const tools = await client.listTools();
    const names = new Set(tools.tools.map((t) => t.name));
    const mapped = Object.fromEntries(
      READS.map((name) => [
        name,
        names.has(name) ? name : names.has('sheet.' + name) ? 'sheet.' + name : ''
      ])
    );
    if (READS.some((name) => !mapped[name]))
      throw new ActivitySyncError('schema', '腾讯文档只读接口版本不兼容，未更新本地数据');
    return {
      async call(name, args) {
        if (
          !READS.includes(name) ||
          args.file_id !== DOCUMENT_ID ||
          (name !== 'get_sheet_info' && args.sheet_id !== SHEET_ID)
        )
          throw new ActivitySyncError('scope', '只允许读取指定的26活动工作表');
        try {
          const result = await client.callTool({ name: mapped[name], arguments: args }, undefined, {
            timeout: 60000
          });
          if (result.isError) throw failure(result.content);
          const value =
            result.structuredContent ??
            JSON.parse(
              (result.content as { type: string; text?: string }[])
                .filter((c) => c.type === 'text')
                .map((c) => c.text)
                .join('\n')
            );
          const object = value as Record<string, unknown>;
          if (object.error || object.code)
            throw failure(JSON.stringify(object.error || object.code));
          return object;
        } catch (error) {
          if (error instanceof ActivitySyncError) throw error;
          throw failure(error instanceof Error ? error.message : 'unknown');
        }
      },
      async close() {
        await client.close();
      }
    };
  } catch (error) {
    await client.close().catch(() => undefined);
    if (error instanceof ActivitySyncError) throw error;
    throw failure(error instanceof Error ? error.message : 'unknown');
  }
}
interface SheetMeta {
  sheet_id: string;
  sheet_name: string;
  row_count: number;
  col_count: number;
  used_range?: { row_count: number; col_count: number; start_row?: number; start_col?: number };
}
export async function readActivitySnapshot(
  api: ReadClient,
  now = new Date()
): Promise<RawSnapshot> {
  const info = await api.call('get_sheet_info', { file_id: DOCUMENT_ID });
  const sheet = (info.sheets as SheetMeta[] | undefined)?.find(
    (s) => s.sheet_id === SHEET_ID && s.sheet_name === SHEET_NAME
  );
  if (!sheet)
    throw new ActivitySyncError('sheet-not-found', '未找到指定的26活动工作表，保留旧快照');
  const rows = sheet.used_range?.row_count ?? sheet.row_count;
  const cols = sheet.used_range?.col_count ?? sheet.col_count;
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(cols) ||
    rows < 9 ||
    cols < 8 ||
    rows * cols > 500000
  )
    throw new ActivitySyncError('range', '工作表范围为空或异常，未覆盖旧数据');
  const cells: RawCell[] = [];
  const styles: CellStyle[] = [];
  const merges = new Set<string>();
  const batchRows = Math.max(1, Math.floor(10000 / cols));
  for (let start = 0; start < rows; start += batchRows) {
    const args = {
      file_id: DOCUMENT_ID,
      sheet_id: SHEET_ID,
      start_row: start,
      start_col: 0,
      end_row: Math.min(start + batchRows, rows) - 1,
      end_col: cols - 1
    };
    const values = await api.call('get_cell_data', {
      ...args,
      return_csv: false,
      include_formula: true
    });
    const merged = await api.call('get_merged_cells', args);
    const formats = await api.call('get_cell_style', args);
    if (
      !Array.isArray(values.cells) ||
      !Array.isArray(merged.merged_cells) ||
      !Array.isArray(formats.cells)
    )
      throw new ActivitySyncError(
        'incomplete',
        '腾讯文档返回了不完整的单元格或格式结果，未覆盖旧数据'
      );
    cells.push(...(values.cells as RawCell[]));
    styles.push(...(formats.cells as CellStyle[]));
    for (const merge of merged.merged_cells as string[]) merges.add(merge);
  }
  const seen = new Set<string>();
  for (const cell of cells) {
    const key = `${cell.row}:${cell.col}`;
    if (
      !Number.isInteger(cell.row) ||
      !Number.isInteger(cell.col) ||
      cell.row < 0 ||
      cell.col < 0 ||
      cell.row >= rows ||
      cell.col >= cols ||
      seen.has(key)
    )
      throw new ActivitySyncError('invalid-cells', '单元格坐标重复或越界，未覆盖旧数据');
    seen.add(key);
  }
  // The endpoint is sparse: omitted positions are explicit empty cells in the snapshot grid.
  return {
    fileId: DOCUMENT_ID,
    sheetId: SHEET_ID,
    sheetName: SHEET_NAME,
    fetchedAt: now.toISOString(),
    rows,
    cols,
    cells,
    styles,
    merges: [...merges],
    verification: {
      requestedCells: rows * cols,
      returnedCells: cells.length,
      emptyCells: rows * cols - cells.length,
      formulaCells: cells.filter((c) => !!c.formula).length,
      sheetNameVerified: true
    }
  };
}
