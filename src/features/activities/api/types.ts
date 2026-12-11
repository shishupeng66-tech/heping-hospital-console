export type MetricKey = 'count' | 'revenue' | 'original' | 'exposure' | 'budget' | 'conversion';
export interface RawCell {
  row: number;
  col: number;
  value_type: string;
  number_value?: number;
  string_value?: string;
  bool_value?: boolean;
  formula?: string;
  rich_string?: unknown[];
}
export interface CellStyle {
  row: number;
  col: number;
  number_format?: string;
}
export interface RawSnapshot {
  fileId: string;
  sheetId: string;
  sheetName: string;
  fetchedAt: string;
  rows: number;
  cols: number;
  cells: RawCell[];
  styles: CellStyle[];
  merges: string[];
  verification: {
    requestedCells: number;
    returnedCells: number;
    emptyCells: number;
    formulaCells: number;
    sheetNameVerified: boolean;
  };
}
export interface DataIssue {
  code: string;
  cell: string;
  message: string;
  raw: string | number | null;
}
export interface GoalValue {
  metric: MetricKey;
  label: string;
  raw: string | number | null;
  target: number | null;
  unit: string;
  cell: string;
}
export interface MonthlyMetric {
  month: number;
  metric: MetricKey;
  label: string;
  targetRaw: string | number | null;
  actualRaw: string | number | null;
  target: number | null;
  actual: number | null;
  raw: string | number | null;
  cell: string;
  status: 'parsed' | 'target-only' | 'ambiguous' | 'missing';
}
export interface ActivityRecord {
  id: string;
  row: number;
  year: number;
  month: number | null;
  monthRaw: string | null;
  monthBasis: 'source' | 'date' | 'missing';
  department: string;
  departmentRaw: string | null;
  theme: string;
  dateRaw: string | number | null;
  dateStart: string | null;
  dateEnd: string | null;
  dateLabel: string;
  budget: number | null;
  participation: number | null;
  conversion: number | null;
  revenue: number | null;
  formulas: Record<string, string>;
  raw: Record<string, string | number | boolean | null>;
  issues: string[];
}
export interface ParsedActivities {
  year: number;
  hospital: string;
  annual: GoalValue[];
  monthly: MonthlyMetric[];
  activities: ActivityRecord[];
  issues: DataIssue[];
  moneyTargetUnit: 'wan-yuan' | 'unconfirmed';
  sourceRange: string;
  parserVersion: number;
}
export interface SyncRun {
  id: number;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'success' | 'error';
  message: string | null;
  snapshotId: number | null;
}
export interface SyncStatus {
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  nextSyncAt: string | null;
  lastError: string | null;
  running: boolean;
  intervalMinutes: number;
  configured: boolean;
}
export interface ActivityDashboardData {
  snapshotId: number | null;
  syncedAt: string | null;
  parsed: ParsedActivities | null;
  sync: SyncStatus;
  verification: RawSnapshot['verification'] | null;
  canSync: boolean;
}
export interface DashboardFilters {
  year: number;
  month: number | null;
  department: string | null;
}
export interface MetricTotal {
  value: number | null;
  known: number;
  missing: number;
}
export interface TrendPoint {
  month: number;
  name: string;
  count: number | null;
  revenue: number | null;
  budget: number | null;
  conversion: number | null;
  countTarget: number | null;
  revenueTarget: number | null;
  budgetTarget: number | null;
  conversionTarget: number | null;
}
export interface DepartmentStats {
  name: string;
  count: number;
  revenue: number | null;
  budget: number | null;
  conversion: number | null;
}
