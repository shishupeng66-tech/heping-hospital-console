import { createHash } from 'node:crypto';
import type {
  RawCell,
  RawSnapshot,
  ParsedActivities,
  MetricKey,
  GoalValue,
  MonthlyMetric,
  DataIssue,
  ActivityRecord
} from '../../features/activities/api/types.ts';
export const PARSER_VERSION = 2;
export function cellValue(cell?: RawCell): string | number | boolean | null {
  if (!cell) return null;
  if (cell.value_type === 'ERROR') return null;
  if (cell.value_type === 'NUMBER')
    return Number.isFinite(cell.number_value) ? cell.number_value! : null;
  if (cell.value_type === 'BOOL') return cell.bool_value ?? false;
  if (cell.value_type === 'FORMULA') {
    if (cell.string_value?.trim() && !cell.string_value.startsWith('=')) return cell.string_value;
    if (typeof cell.number_value === 'number') return cell.number_value;
    return null;
  }
  return cell.string_value?.trim() || null;
}
export function columnName(col: number) {
  let n = col + 1,
    s = '';
  while (n) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}
export function a1(row: number, col: number) {
  return columnName(col) + (row + 1);
}
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    /^(?:[-—–/]|无|待定|未填|暂无|N\/A)$/i.test(value.trim())
  )
    return null;
  const raw = value.trim().replace(/[￥¥元人次场个份\s]/g, '');
  const match = raw.match(/^(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(万|w|W|千)?$/);
  if (!match) return null;
  return (
    Number(match[1].replace(/,/g, '')) *
    (match[2] && /万|w/i.test(match[2]) ? 10000 : match[2] === '千' ? 1000 : 1)
  );
}
const metricOf = (label: string): MetricKey | null =>
  /活动.*场次|活动场次/.test(label)
    ? 'count'
    : /业绩/.test(label)
      ? 'revenue'
      : /原创/.test(label)
        ? 'original'
        : /曝光/.test(label)
          ? 'exposure'
          : /预算/.test(label)
            ? 'budget'
            : /转化/.test(label)
              ? 'conversion'
              : null;
const monthOf = (value: unknown) => {
  const m = String(value ?? '')
    .trim()
    .match(/^(?:20\d{2}年)?(\d{1,2})月?$/);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? Number(m[1]) : null;
};
function dateISO(year: number, month: number, day: number) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? d.toISOString().slice(0, 10)
    : null;
}
export function parseActivityDate(
  value: string | number | null,
  year: number,
  allocationMonth: number | null
): { start: string | null; end: string | null; label: string } {
  if (value === null) return { start: null, end: null, label: '日期缺失' };
  if (typeof value === 'number') {
    if (value > 0 && value < 13 && String(value).includes('.'))
      return parseActivityDate(String(value), year, allocationMonth);
    if (value < 20000 || value > 100000) return { start: null, end: null, label: String(value) };
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { start: d, end: d, label: d };
  }
  const raw = value.trim().replace(/(\d{4})-(\d{1,2})-(\d{1,2})/g, '$1/$2/$3');
  const parts = raw.split(/\s*(?:至|到|[－—~～]|-)\s*/);
  if (parts.length > 2) return { start: null, end: null, label: value };
  function point(text: string, baseMonth: number | null) {
    let match = text.match(/^(?:(20\d{2})[年/])?(\d{1,2})[月./](\d{1,2})日?$/);
    if (match)
      return {
        year: match[1] ? Number(match[1]) : year,
        month: Number(match[2]),
        day: Number(match[3]),
        explicit: !!match[1]
      };
    match = text.match(/^(\d{1,2})日?$/);
    if (match && baseMonth)
      return { year, month: baseMonth, day: Number(match[1]), explicit: false };
    return null;
  }
  const first = point(parts[0], allocationMonth);
  if (!first) return { start: null, end: null, label: value };
  let second = parts[1] ? point(parts[1], first.month) : { ...first };
  if (!second) return { start: null, end: null, label: value };
  if (!first.explicit && parts[1] && second.month < first.month) {
    if (allocationMonth === second.month) first.year--;
    else second.year++;
  }
  const start = dateISO(first.year, first.month, first.day),
    end = dateISO(second.year, second.month, second.day);
  if (!start || !end || end < start) return { start: null, end: null, label: value };
  return { start, end, label: start === end ? start : `${start} — ${end}` };
}
export function normalizeDepartment(value: string | null) {
  if (!value) return '未填写科室';
  const raw = value
    .trim()
    .replace(/\s*\n\s*|\s*[、/／]+\s*/g, ' / ')
    .replace(/\s+/g, ' ');
  const aliases: Record<string, string> = {
    屈光活动: '屈光',
    视光活动: '视光',
    视光科: '视光',
    干眼活动: '干眼',
    人事: '人事部'
  };
  return aliases[raw] || raw;
}
const mergeColumn = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export function parseActivities(
  snapshot: RawSnapshot,
  options: { revenueTargetUnit?: 'wan-yuan' | 'unconfirmed' } = {}
): ParsedActivities {
  if (snapshot.sheetId !== 's65pkk' || snapshot.sheetName !== '26活动')
    throw new Error('工作表不匹配，禁止解析其他工作表');
  const issues: DataIssue[] = [];
  const rawMap = new Map(snapshot.cells.map((c) => [`${c.row}:${c.col}`, c]));
  const expanded = new Map(rawMap);
  for (const range of snapshot.merges) {
    const match = range.match(/^s65pkk\$([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!match) throw new Error('合并单元格范围不兼容');

    const r1 = Number(match[2]) - 1,
      r2 = Number(match[4]) - 1,
      c1 = mergeColumn(match[1]),
      c2 = mergeColumn(match[3]);
    if (r2 >= snapshot.rows || c2 >= snapshot.cols || r2 < r1 || c2 < c1)
      throw new Error('合并单元格越界');
    const anchor = rawMap.get(`${r1}:${c1}`);
    if (anchor)
      for (let r = r1; r <= r2; r++)
        for (let c = c1; c <= c2; c++)
          if (!expanded.has(`${r}:${c}`)) expanded.set(`${r}:${c}`, anchor);
  }
  const val = (r: number, c: number) => cellValue(expanded.get(`${r}:${c}`));
  const text = (r: number, c: number) => String(val(r, c) ?? '').trim();
  const headerRow = Array.from({ length: Math.min(snapshot.rows, 30) }, (_, r) => r).find(
    (r) =>
      Array.from({ length: snapshot.cols }, (_, c) => text(r, c)).some((v) =>
        /^(活动)?主题$/.test(v)
      ) && Array.from({ length: snapshot.cols }, (_, c) => text(r, c)).includes('科室')
  );
  if (headerRow === undefined) throw new Error('缺少活动明细表头，未覆盖旧数据');
  const columns = Object.fromEntries(
    Array.from({ length: snapshot.cols }, (_, c) => [text(headerRow, c), c])
  );
  const col = {
    month: columns['月份'],
    department: columns['科室'],
    theme: columns['主题'] ?? columns['活动主题'],
    date: columns['日期'] ?? columns['活动日期'],
    budget: columns['预算'] ?? columns['活动预算'],
    participation: columns['参与'],
    conversion: columns['转化'],
    revenue: columns['业绩'] ?? columns['活动业绩']
  };
  if (Object.values(col).some((c) => !Number.isInteger(c)))
    throw new Error('活动明细字段不完整，未覆盖旧数据');
  const yearCell = snapshot.cells.find(
    (c) => c.row < headerRow && /^20\d{2}年?$/.test(String(cellValue(c)))
  );
  const year = Number(String(cellValue(yearCell) || '2026').slice(0, 4));
  const targetUnit = options.revenueTargetUnit ?? 'unconfirmed';
  const annual: GoalValue[] = [];
  const monthly: MonthlyMetric[] = [];
  const monthHeader = Array.from({ length: headerRow }, (_, r) => r).find(
    (r) =>
      Array.from({ length: snapshot.cols }, (_, c) => monthOf(val(r, c))).filter(Boolean).length >=
      6
  );
  if (monthHeader === undefined) throw new Error('缺少月度指标表头，未覆盖旧数据');
  const issue = (code: string, r: number, c: number, message: string, raw: unknown) =>
    issues.push({
      code,
      cell: a1(r, c),
      message,
      raw: typeof raw === 'string' || typeof raw === 'number' ? raw : null
    });
  for (let r = monthHeader + 1; r < headerRow; r++) {
    const label = text(r, 0),
      metric = metricOf(label);
    if (!metric) continue;
    const raw = val(r, 1);
    const number = parseNumber(raw);
    annual.push({
      metric,
      label,
      raw: typeof raw === 'boolean' ? String(raw) : raw,
      target:
        metric === 'revenue'
          ? targetUnit === 'wan-yuan' && number !== null
            ? number * 10000
            : null
          : number,
      unit:
        metric === 'revenue'
          ? targetUnit === 'wan-yuan'
            ? '万元'
            : '单位待确认'
          : metric === 'count'
            ? '场'
            : metric === 'original'
              ? '份'
              : '次',
      cell: a1(r, 1)
    });
    for (let c = 2; c < snapshot.cols; c++) {
      const month = monthOf(val(monthHeader, c));
      if (!month) continue;
      const value = val(r, c);
      let targetRaw: string | number | null = null,
        actualRaw: string | number | null = null;
      let status: MonthlyMetric['status'] = 'missing';
      if (value !== null) {
        const parts = String(value)
          .split(/[，,]/)
          .map((s) => s.trim());
        if (parts.length === 2 && parts.every((p) => parseNumber(p) !== null)) {
          [targetRaw, actualRaw] = parts;
          status = 'parsed';
        } else if (
          parts.length === 1 &&
          parseNumber(value) !== null &&
          (number === null || Number(parseNumber(value)) <= number || metric === 'revenue')
        ) {
          targetRaw = typeof value === 'boolean' ? String(value) : value;
          status = 'target-only';
        } else {
          status = 'ambiguous';
          issue(
            'missing-separator',
            r,
            c,
            `${label}${month}月的目标与实际缺少明确分隔符，保留原值，未自动拆分`,
            value
          );
        }
      }
      const target = parseNumber(targetRaw),
        actual = parseNumber(actualRaw);
      monthly.push({
        month,
        metric,
        label,
        targetRaw,
        actualRaw,
        target:
          metric === 'revenue'
            ? targetUnit === 'wan-yuan' && target !== null
              ? target * 10000
              : null
            : target,
        actual,
        raw: typeof value === 'boolean' ? String(value) : value,
        cell: a1(r, c),
        status
      });
    }
  }
  if (!annual.some((g) => g.metric === 'count') || !annual.some((g) => g.metric === 'revenue'))
    throw new Error('年度目标区域不完整，未覆盖旧数据');
  if (targetUnit === 'unconfirmed')
    issue(
      'target-unit',
      monthHeader + 2,
      1,
      '业绩目标金额单位未确认，不计算业绩目标完成率',
      val(monthHeader + 2, 1)
    );
  const activities: ActivityRecord[] = [];
  for (let r = headerRow + 1; r < snapshot.rows; r++) {
    const theme = text(r, col.theme);
    const populated = Object.values(col).some((c) => val(r, c) !== null);
    if (!theme) {
      if (populated)
        issue('missing-theme', r, col.theme, '明细行缺少活动主题，保留在快照中，未计为活动', null);
      continue;
    }
    const rowIssues: string[] = [];
    const raw = Object.fromEntries(
      Object.entries(col).map(([key, c]) => [key, cellValue(rawMap.get(`${r}:${c}`))])
    );
    const monthRaw = text(r, col.month) || null;
    let month = monthOf(monthRaw),
      monthBasis: ActivityRecord['monthBasis'] = month ? 'source' : 'missing';
    const dateRaw = val(r, col.date);
    const date = parseActivityDate(typeof dateRaw === 'boolean' ? null : dateRaw, year, month);
    if (!month && date.start) {
      month = Number(date.start.slice(5, 7));
      monthBasis = 'date';
      rowIssues.push('月份为空，按明确日期归属月份；原始月份仍保留为空');
      issue('month-from-date', r, col.month, '月份缺失，按日期推导归属月份', null);
    } else if (!month) {
      rowIssues.push('月份缺失，未计入月度筛选');
      issue('missing-month', r, col.month, '月份缺失，无法确定归属', monthRaw);
    }
    if (typeof dateRaw === 'number' && dateRaw < 13 && date.start) {
      rowIssues.push('数值短日期按月.日解析，原始数值保留以供核对');
      issue('numeric-short-date', r, col.date, '数值短日期按月.日解析，请核对原始日期', dateRaw);
    }
    if (dateRaw !== null && !date.start) {
      rowIssues.push('日期格式未能可靠解析，保留原值');
      issue('date-format', r, col.date, '日期格式未能可靠解析', dateRaw);
    }
    if (dateRaw === null) {
      rowIssues.push('活动日期缺失');
      issue('missing-date', r, col.date, '活动日期未填写', null);
    }
    if (date.start && month && Number(date.start.slice(5, 7)) !== month) {
      rowIssues.push('日期开始月份与源表归属月份不同，统计遵循归属月份');
      issue(
        'date-month-difference',
        r,
        col.date,
        '日期与活动归属月份不同，未更改归属月份',
        dateRaw
      );
    }
    const departmentRaw = text(r, col.department) || null,
      department = normalizeDepartment(departmentRaw);
    if (!departmentRaw) {
      rowIssues.push('科室缺失，单独归入未填写科室');
      issue('missing-department', r, col.department, '科室未填写，不按主题猜测科室', null);
    }
    const numeric: Record<string, number | null> = {};
    for (const key of ['budget', 'participation', 'conversion', 'revenue'] as const) {
      numeric[key] = parseNumber(raw[key]);
      if (raw[key] !== null && numeric[key] === null) {
        rowIssues.push(`${key}数值格式待确认`);
        issue('number-format', r, col[key], '金额或数量格式无法可靠解析', raw[key]);
      }
      if (raw[key] === null)
        rowIssues.push(
          { budget: '预算', participation: '参与', conversion: '转化', revenue: '业绩' }[key] +
            '未填写'
        );
    }
    const formulas = Object.fromEntries(
      Object.entries(col)
        .filter(([, c]) => rawMap.get(`${r}:${c}`)?.formula)
        .map(([key, c]) => [key, rawMap.get(`${r}:${c}`)!.formula!])
    );
    activities.push({
      id: createHash('sha256')
        .update(`${snapshot.fileId}:${snapshot.sheetId}:${r}:${theme}`)
        .digest('hex')
        .slice(0, 20),
      row: r + 1,
      year,
      month,
      monthRaw,
      monthBasis,
      department,
      departmentRaw,
      theme,
      dateRaw: typeof dateRaw === 'boolean' ? String(dateRaw) : dateRaw,
      dateStart: date.start,
      dateEnd: date.end,
      dateLabel: date.label,
      budget: numeric.budget,
      participation: numeric.participation,
      conversion: numeric.conversion,
      revenue: numeric.revenue,
      raw,
      formulas,
      issues: rowIssues
    });
  }
  if (!activities.length) throw new Error('未解析出活动明细，保留上一次成功数据');
  for (const cell of snapshot.cells) {
    if (
      cell.row > headerRow &&
      cell.col > Math.max(...Object.values(col)) &&
      cellValue(cell) !== null
    )
      issue(
        'unmapped-cell',
        cell.row,
        cell.col,
        '此明细区附加单元格无字段表头，保留快照但不纳入统计',
        cellValue(cell)
      );
  }
  return {
    year,
    hospital: text(0, 1),
    annual,
    monthly,
    activities,
    issues,
    moneyTargetUnit: targetUnit,
    sourceRange: `A1:${columnName(snapshot.cols - 1)}${snapshot.rows}`,
    parserVersion: PARSER_VERSION
  };
}
