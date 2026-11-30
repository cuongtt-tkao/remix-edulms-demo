import type ExcelJS from 'exceljs';
import { loadExcelJS } from './excelWorkbookHelper';
import {
  DayThreeSessions,
  DEFAULT_WS_ACTIVE_DAYS,
  Member,
  ROLE_DISPLAY_META,
  UserAccount,
  WeekDayKey,
  WORK_WEEK_DAYS,
  WorkScheduleRecord,
  canExportExcel,
} from '../types/edulms';
import {
  canViewMemberDetail,
  isAdminRole,
  isMemberInManagerCluster,
  normalizeOrgCode,
} from './rbac';

export type WorkScheduleExportPeriod = 'WEEK' | 'MONTH' | 'ALL';

export interface WorkScheduleExportOptions {
  viewer: UserAccount;
  workSchedules: WorkScheduleRecord[];
  members: Member[];
  period: WorkScheduleExportPeriod;
  selectedWeekStart?: string; // YYYY-MM-DD (Chủ Nhật đầu tuần)
  targetMonth?: string; // YYYY-MM
  scopeMode?: 'SELF' | 'TEAM';
  filterCompanyCode?: string;
  filterAreaCode?: string;
  filterOwnerKey?: string; // 'ALL' | memberId | ownerUid
  includeWs?: boolean; // Mặc định true; nếu false sẽ ẩn toàn bộ cột/dòng WS khi xuất Excel
}

export interface WorkScheduleExportSummary {
  recordsCount: number;
  peopleCount: number;
  fileName: string;
}

interface WeekBucket {
  weekStart: string;
  weekEnd: string;
}

interface PersonScheduleGroup {
  personKey: string;
  fullName: string;
  companyCode: string;
  areaCode: string;
  unitCode: string;
  recordsByWeek: Map<string, WorkScheduleRecord>;
}

// Bảng màu Vàng dịu – Xanh đậm (hài hòa theo form mẫu, dịu mắt & rõ nét)
const COLORS = {
  HEADER_GOLD: 'FFFDE68A', // Vàng dịu
  HEADER_SAGE: 'FFDCFCE7', // Xanh lá dịu cột Buổi
  HEADER_NAVY: 'FF1E3A5F', // Xanh đậm dòng CN..T7
  BANNER_BG: 'FFF8FAFC',
  SESSION_BG: 'FFF8FAFC',
  FILLED_BG: 'FFE0F2FE', // Nhấn nhẹ ô có lịch
  WS_FILLED_BG: 'FFEDE9FE',
  ZEBRA_ALT: 'FFFFFFFF',
  TEXT_DARK: 'FF0F172A',
  TEXT_MUTED: 'FF334155',
  TEXT_SAGE: 'FF14532D',
  TEXT_WHITE: 'FFFFFFFF',
  BORDER_STRONG: 'FF334155',
  BORDER_THIN: 'FF64748B',
  BORDER_DOTTED: 'FF94A3B8',
};

function pad2(n: number): string {
  return n.toString().padStart(2, '0');
}

function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map((p) => parseInt(p, 10));
  if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  }
  return new Date();
}

function formatDateVN(dateStr: string): string {
  if (!dateStr) return '';
  const d = parseLocalDate(dateStr);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatDayMonthVN(dateStr: string): string {
  if (!dateStr) return '';
  const d = parseLocalDate(dateStr);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}

function addDaysStr(baseDateStr: string, offsetDays: number): string {
  const d = parseLocalDate(baseDateStr);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getDateStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
}

function resolveActiveWsDays(rec: WorkScheduleRecord): WeekDayKey[] {
  const activeSet = new Set<WeekDayKey>(
    Array.isArray(rec.wsActiveDays) && rec.wsActiveDays.length > 0
      ? rec.wsActiveDays
      : DEFAULT_WS_ACTIVE_DAYS
  );
  if (rec.ws) {
    WORK_WEEK_DAYS.forEach(({ key }) => {
      const entry = rec.ws?.[key];
      if (
        entry &&
        ((entry.morning || '').trim() ||
          (entry.afternoon || '').trim() ||
          (entry.evening || '').trim())
      ) {
        activeSet.add(key);
      }
    });
  }
  return WORK_WEEK_DAYS.map((d) => d.key).filter((k) => activeSet.has(k));
}

function formatWsSummaryCompact(rec: WorkScheduleRecord): string {
  const activeDays = resolveActiveWsDays(rec);
  const parts: string[] = [];
  activeDays.forEach((dayKey) => {
    const entry = rec.ws?.[dayKey];
    if (!entry) return;
    const sub: string[] = [];
    if ((entry.morning || '').trim()) sub.push(`S:${entry.morning.trim()}`);
    if ((entry.afternoon || '').trim()) sub.push(`C:${entry.afternoon.trim()}`);
    if ((entry.evening || '').trim()) sub.push(`T:${entry.evening.trim()}`);
    if (sub.length > 0) {
      const label = WORK_WEEK_DAYS.find((d) => d.key === dayKey)?.shortLabel || dayKey;
      parts.push(`${label}(${sub.join(', ')})`);
    }
  });
  return parts.join(' · ');
}

function matchesPeriod(rec: WorkScheduleRecord, opts: WorkScheduleExportOptions): boolean {
  if (opts.period === 'WEEK' && opts.selectedWeekStart) {
    return rec.weekStart === opts.selectedWeekStart;
  }
  if (opts.period === 'MONTH' && opts.targetMonth) {
    return (
      rec.weekStart.startsWith(opts.targetMonth) ||
      rec.weekEnd.startsWith(opts.targetMonth)
    );
  }
  return true;
}

function makeSolidBorder(
  color: string,
  style: ExcelJS.BorderStyle = 'thin'
): Partial<ExcelJS.Border> {
  return { style, color: { argb: color } };
}

function applyBoxBorder(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number,
  style: ExcelJS.BorderStyle = 'medium',
  color: string = COLORS.BORDER_STRONG
): void {
  for (let r = startRow; r <= endRow; r += 1) {
    for (let c = startCol; c <= endCol; c += 1) {
      const cell = ws.getCell(r, c);
      const current = cell.border ? { ...cell.border } : {};
      if (r === startRow) current.top = makeSolidBorder(color, style);
      if (r === endRow) current.bottom = makeSolidBorder(color, style);
      if (c === startCol) current.left = makeSolidBorder(color, style);
      if (c === endCol) current.right = makeSolidBorder(color, style);
      cell.border = current;
    }
  }
}

async function triggerExcelDownload(wb: ExcelJS.Workbook, fileName: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * Xuất Excel Lịch Làm Việc Tuần (LLV) chuẩn Form Ma trận 3 buổi (Vàng dịu – Xanh đậm)
 * - Sheet 1: Bảng Lịch Tuần (STT | Sion | KV | Họ và tên | Buổi + các Tuần nối ngang + Lịch WS + Ghi chú)
 * - Sheet 2: Dữ liệu Lọc (Bảng phẳng không merge ô, bật sẵn AutoFilter để lọc/Pivot)
 * - Sheet 3 (khi xuất cá nhân / 1 nhân sự): Ma trận Cá nhân chi tiết
 */
export async function exportWorkSchedulesByRbacExcel(
  opts: WorkScheduleExportOptions
): Promise<WorkScheduleExportSummary> {
  const { viewer, workSchedules, members } = opts;
  if (!viewer || !canExportExcel(viewer.role)) {
    throw new Error('Chỉ tài khoản từ cấp TS, NQ (Cấp 4) trở lên mới được phép tải xuống Excel.');
  }

  const includeWs = opts.includeWs !== false;
  const ownMemberId = viewer.memberId || `m-${viewer.id}`;
  const isSelfOnly = opts.scopeMode === 'SELF' || viewer.role === 'MEMBER';

  const memberById = new Map<string, Member>();
  const memberByUid = new Map<string, Member>();
  members.forEach((m) => {
    memberById.set(m.id, m);
    if (m.id.startsWith('m-')) {
      memberByUid.set(m.id.slice(2), m);
    }
  });

  const isMatchedOrgFilter = (comp?: string, area?: string): boolean => {
    if (opts.filterCompanyCode && opts.filterCompanyCode !== 'ALL') {
      if (normalizeOrgCode(comp) !== normalizeOrgCode(opts.filterCompanyCode)) return false;
    }
    if (opts.filterAreaCode && opts.filterAreaCode !== 'ALL') {
      if (normalizeOrgCode(area) !== normalizeOrgCode(opts.filterAreaCode)) return false;
    }
    return true;
  };

  const resolveLinkedMember = (rec: WorkScheduleRecord): Member | undefined =>
    (rec.ownerMemberId && memberById.get(rec.ownerMemberId)) ||
    memberByUid.get(rec.ownerUid);

  const canAccessRecord = (rec: WorkScheduleRecord): boolean => {
    const isOwn =
      rec.ownerUid === viewer.id ||
      (rec.ownerMemberId && rec.ownerMemberId === ownMemberId);

    if (isSelfOnly) {
      return Boolean(isOwn);
    }

    const linkedMember =
      resolveLinkedMember(rec) ||
      ({
        id: rec.ownerMemberId || `m-${rec.ownerUid}`,
        code: '',
        fullName: rec.ownerName,
        companyCode: rec.companyCode,
        areaCode: rec.areaCode,
        departmentCode: rec.ownerUnitCode || '',
        unitCode: rec.ownerUnitCode || '',
        active: true,
        goals: { s1: 0, s2: 0, s3: 0, s4: 0, s5: 0, s6: 0 },
        results: { s1: 0, s2: 0, s3: 0, s4: 0, s5: 0, s6: 0 },
        score: 0,
        targets: [],
        createdAt: rec.createdAt,
      } satisfies Member);

    const effCompany = linkedMember.companyCode || rec.companyCode;
    const effArea = linkedMember.areaCode || rec.areaCode;

    if (!isMatchedOrgFilter(effCompany, effArea)) return false;

    if (opts.filterOwnerKey && opts.filterOwnerKey !== 'ALL') {
      const targetKey = opts.filterOwnerKey;
      const matchesTarget =
        rec.ownerUid === targetKey ||
        rec.ownerMemberId === targetKey ||
        `m-${rec.ownerUid}` === targetKey ||
        linkedMember.id === targetKey;
      if (!matchesTarget) return false;
    }

    if (isAdminRole(viewer.role)) return true;
    if (isOwn) return true;
    if (viewer.role === 'MANAGER') {
      return isMemberInManagerCluster(viewer, linkedMember);
    }
    return canViewMemberDetail(viewer, linkedMember);
  };

  const scopedRecords = workSchedules
    .filter((rec) => matchesPeriod(rec, opts) && canAccessRecord(rec))
    .sort((a, b) => {
      const wCmp = (a.weekStart || '').localeCompare(b.weekStart || '');
      if (wCmp !== 0) return wCmp;
      const cCmp = (a.companyCode || '').localeCompare(b.companyCode || '');
      if (cCmp !== 0) return cCmp;
      return (a.ownerName || '').localeCompare(b.ownerName || '', 'vi');
    });

  // 1. Tập hợp các tuần theo thứ tự tăng dần (Tuần 1 -> Tuần 2 -> ... chạy ngang)
  const weekBucketMap = new Map<string, WeekBucket>();
  scopedRecords.forEach((rec) => {
    if (rec.weekStart && !weekBucketMap.has(rec.weekStart)) {
      weekBucketMap.set(rec.weekStart, {
        weekStart: rec.weekStart,
        weekEnd: rec.weekEnd || addDaysStr(rec.weekStart, 6),
      });
    }
  });
  if (weekBucketMap.size === 0 && opts.selectedWeekStart) {
    weekBucketMap.set(opts.selectedWeekStart, {
      weekStart: opts.selectedWeekStart,
      weekEnd: addDaysStr(opts.selectedWeekStart, 6),
    });
  }
  const weekBuckets = Array.from(weekBucketMap.values()).sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart)
  );

  // 2. Gom nhóm theo từng nhân sự (mỗi người 1 khối 3 dòng: Sáng / Chiều / Tối)
  const personMap = new Map<string, PersonScheduleGroup>();
  scopedRecords.forEach((rec) => {
    const linked = resolveLinkedMember(rec);
    const personKey =
      linked?.id || rec.ownerMemberId || (rec.ownerUid ? `u-${rec.ownerUid}` : rec.ownerName);
    const existing = personMap.get(personKey);
    if (!existing) {
      personMap.set(personKey, {
        personKey,
        fullName: linked?.fullName || rec.ownerName || 'Chưa rõ tên',
        companyCode: linked?.companyCode || rec.companyCode || '—',
        areaCode: linked?.areaCode || rec.areaCode || '—',
        unitCode: linked?.unitCode || rec.ownerUnitCode || '',
        recordsByWeek: new Map([[rec.weekStart, rec]]),
      });
    } else {
      existing.recordsByWeek.set(rec.weekStart, rec);
    }
  });

  const sortedPeople = Array.from(personMap.values()).sort((a, b) => {
    const cCmp = (a.companyCode || '').localeCompare(b.companyCode || '', 'vi');
    if (cCmp !== 0) return cCmp;
    const aCmp = (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true });
    if (aCmp !== 0) return aCmp;
    return (a.fullName || '').localeCompare(b.fullName || '', 'vi');
  });

  const ExcelJSLib = await loadExcelJS();
  const wb = new ExcelJSLib.Workbook();
  wb.creator = 'Hành Thực Lực';
  wb.created = new Date();

  // =========================================================================
  // SHEET 1: BẢNG LỊCH TUẦN (MA TRẬN 3 BUỔI + NỐI NGANG CÁC TUẦN)
  // =========================================================================
  const ws1 = wb.addWorksheet(isSelfOnly ? 'Bảng Lịch Cá Nhân' : 'Bảng Lịch Tuần', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 3 }],
  });

  const fixedLeftCount = 5; // STT | Sion | KV | Họ và tên | Buổi
  const daysTotalCols = weekBuckets.length * 7;
  const wsColIndex = includeWs ? fixedLeftCount + daysTotalCols + 1 : null;
  const noteColIndex = fixedLeftCount + daysTotalCols + (includeWs ? 2 : 1);
  const totalCols = noteColIndex;

  // Cấu hình độ rộng cột
  ws1.getColumn(1).width = 6; // STT
  ws1.getColumn(2).width = 9; // Sion
  ws1.getColumn(3).width = 9; // KV
  ws1.getColumn(4).width = 23; // Họ và tên
  ws1.getColumn(5).width = 9.5; // Buổi
  for (let c = fixedLeftCount + 1; c <= fixedLeftCount + daysTotalCols; c += 1) {
    ws1.getColumn(c).width = 9.5;
  }
  if (wsColIndex) {
    ws1.getColumn(wsColIndex).width = 28;
  }
  ws1.getColumn(noteColIndex).width = 26;

  // Hàng 1: Dòng tiêu đề tổng quan
  const scopeLabel = isSelfOnly
    ? viewer.fullName
    : [
        opts.filterCompanyCode && opts.filterCompanyCode !== 'ALL'
          ? `Sion ${opts.filterCompanyCode}`
          : 'Tất cả Sion',
        opts.filterAreaCode && opts.filterAreaCode !== 'ALL' ? `KV ${opts.filterAreaCode}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

  const periodLabel =
    opts.period === 'WEEK' && weekBuckets[0]
      ? `Tuần (${formatDayMonthVN(weekBuckets[0].weekStart)} – ${formatDateVN(weekBuckets[0].weekEnd)})`
      : opts.period === 'MONTH' && opts.targetMonth
      ? `Tháng ${opts.targetMonth.split('-').reverse().join('/')}`
      : `Tất cả (${weekBuckets.length} tuần)`;

  ws1.mergeCells(1, 1, 1, totalCols);
  const bannerCell = ws1.getCell(1, 1);
  bannerCell.value = `LỊCH LÀM VIỆC TUẦN (LLV)  ·  Phạm vi: ${scopeLabel}  ·  Kỳ: ${periodLabel}  ·  Nhân sự: ${sortedPeople.length}  ·  Xuất: ${new Date().toLocaleString('vi-VN')}`;
  bannerCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.TEXT_DARK } };
  bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.BANNER_BG } };
  bannerCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws1.getRow(1).height = 24;

  // Hàng 2 & 3: Header Ma trận (Vàng dịu – Xanh đậm)
  ws1.getRow(2).height = 24;
  ws1.getRow(3).height = 30;

  const leftHeaders: Array<{ col: number; label: string; bg: string; color: string }> = [
    { col: 1, label: 'STT', bg: COLORS.HEADER_GOLD, color: COLORS.TEXT_DARK },
    { col: 2, label: 'Sion', bg: COLORS.HEADER_GOLD, color: COLORS.TEXT_DARK },
    { col: 3, label: 'KV', bg: COLORS.HEADER_GOLD, color: COLORS.TEXT_DARK },
    { col: 4, label: 'Họ và tên', bg: COLORS.HEADER_GOLD, color: COLORS.TEXT_DARK },
    { col: 5, label: 'Buổi', bg: COLORS.HEADER_SAGE, color: COLORS.TEXT_SAGE },
  ];

  leftHeaders.forEach((h) => {
    ws1.mergeCells(2, h.col, 3, h.col);
    const cell = ws1.getCell(2, h.col);
    cell.value = h.label;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: h.color } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: h.bg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    applyBoxBorder(ws1, 2, 3, h.col, h.col, 'thin', COLORS.BORDER_STRONG);
  });

  // Các khối Tuần chạy ngang
  weekBuckets.forEach((wbItem, wIdx) => {
    const startCol = fixedLeftCount + wIdx * 7 + 1;
    const endCol = startCol + 6;

    ws1.mergeCells(2, startCol, 2, endCol);
    const weekHeaderCell = ws1.getCell(2, startCol);
    const weekTitle =
      weekBuckets.length > 1
        ? `TUẦN ${wIdx + 1} (${formatDayMonthVN(wbItem.weekStart)} – ${formatDayMonthVN(wbItem.weekEnd)})`
        : `TUẦN (${formatDayMonthVN(wbItem.weekStart)} – ${formatDateVN(wbItem.weekEnd)})`;
    weekHeaderCell.value = weekTitle;
    weekHeaderCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.TEXT_DARK } };
    weekHeaderCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: COLORS.HEADER_GOLD },
    };
    weekHeaderCell.alignment = { vertical: 'middle', horizontal: 'center' };

    WORK_WEEK_DAYS.forEach((d, dIdx) => {
      const col = startCol + dIdx;
      const dateLabel = formatDayMonthVN(addDaysStr(wbItem.weekStart, dIdx));
      const dayCell = ws1.getCell(3, col);
      dayCell.value = `${d.shortLabel}\n${dateLabel}`;
      dayCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.TEXT_WHITE } };
      dayCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: COLORS.HEADER_NAVY },
      };
      dayCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      dayCell.border = {
        top: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
        bottom: makeSolidBorder(COLORS.BORDER_STRONG, 'medium'),
        left: makeSolidBorder(
          dIdx === 0 ? COLORS.BORDER_STRONG : COLORS.BORDER_THIN,
          dIdx === 0 ? 'medium' : 'thin'
        ),
        right: makeSolidBorder(
          dIdx === 6 ? COLORS.BORDER_STRONG : COLORS.BORDER_THIN,
          dIdx === 6 ? 'medium' : 'thin'
        ),
      };
    });

    applyBoxBorder(ws1, 2, 2, startCol, endCol, 'medium', COLORS.BORDER_STRONG);
  });

  // Cột phải (Lịch WS & Ghi chú)
  const rightHeaders: Array<{ col: number; label: string }> = [
    ...(wsColIndex ? [{ col: wsColIndex, label: 'Lịch WS' }] : []),
    { col: noteColIndex, label: 'Ghi chú / Quy ước' },
  ];
  rightHeaders.forEach((rh) => {
    ws1.mergeCells(2, rh.col, 3, rh.col);
    const cell = ws1.getCell(2, rh.col);
    cell.value = rh.label;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.HEADER_GOLD } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    applyBoxBorder(ws1, 2, 3, rh.col, rh.col, 'medium', COLORS.BORDER_STRONG);
  });

  // Đổ dữ liệu từng nhân sự (3 dòng/người)
  if (sortedPeople.length === 0) {
    const r = 4;
    ws1.mergeCells(r, 1, r, totalCols);
    const emptyCell = ws1.getCell(r, 1);
    emptyCell.value = 'Chưa có dữ liệu lịch làm việc trong phạm vi và kỳ đã chọn.';
    emptyCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: COLORS.TEXT_MUTED } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws1.getRow(r).height = 28;
    applyBoxBorder(ws1, r, r, 1, totalCols, 'thin', COLORS.BORDER_THIN);
  } else {
    const sessionDefs: Array<{ key: keyof DayThreeSessions; label: string }> = [
      { key: 'morning', label: 'Sáng' },
      { key: 'afternoon', label: 'Chiều' },
      { key: 'evening', label: 'Tối' },
    ];

    sortedPeople.forEach((person, pIdx) => {
      const rStart = 4 + pIdx * 3;
      const rEnd = rStart + 2;

      // Merge 4 cột thông tin bên trái
      const infoValues: Array<{
        col: number;
        val: string | number;
        align: 'center' | 'left';
        bold?: boolean;
        color?: string;
      }> = [
        { col: 1, val: pIdx + 1, align: 'center', bold: true, color: COLORS.TEXT_MUTED },
        { col: 2, val: person.companyCode, align: 'center', bold: true, color: 'FF1D4ED8' },
        { col: 3, val: person.areaCode, align: 'center', bold: true, color: COLORS.TEXT_DARK },
        { col: 4, val: person.fullName, align: 'left', bold: true, color: COLORS.TEXT_DARK },
      ];

      infoValues.forEach((iv) => {
        ws1.mergeCells(rStart, iv.col, rEnd, iv.col);
        const cell = ws1.getCell(rStart, iv.col);
        cell.value = iv.val;
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: Boolean(iv.bold),
          color: { argb: iv.color || COLORS.TEXT_DARK },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: iv.align,
          indent: iv.align === 'left' ? 1 : 0,
          wrapText: true,
        };
        applyBoxBorder(ws1, rStart, rEnd, iv.col, iv.col, 'thin', COLORS.BORDER_STRONG);
        // Viền trên/dưới đậm phân tách rõ từng người
        for (let rr = rStart; rr <= rEnd; rr += 1) {
          const cRef = ws1.getCell(rr, iv.col);
          cRef.border = {
            ...cRef.border,
            ...(rr === rStart ? { top: makeSolidBorder(COLORS.BORDER_STRONG, 'medium') } : {}),
            ...(rr === rEnd ? { bottom: makeSolidBorder(COLORS.BORDER_STRONG, 'medium') } : {}),
          };
        }
      });

      // 3 dòng Sáng / Chiều / Tối
      sessionDefs.forEach((sDef, sIdx) => {
        const r = rStart + sIdx;
        ws1.getRow(r).height = 20;

        // Cột Buổi (col 5)
        const sessionCell = ws1.getCell(r, 5);
        sessionCell.value = sDef.label;
        sessionCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.TEXT_MUTED } };
        sessionCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: COLORS.SESSION_BG },
        };
        sessionCell.alignment = { vertical: 'middle', horizontal: 'center' };
        sessionCell.border = {
          left: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
          right: makeSolidBorder(COLORS.BORDER_STRONG, 'medium'),
          top:
            sIdx === 0
              ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
              : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
          bottom:
            sIdx === 2
              ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
              : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
        };

        // Đổ các ô ngày của từng Tuần chạy ngang
        weekBuckets.forEach((wbItem, wIdx) => {
          const rec = person.recordsByWeek.get(wbItem.weekStart);
          const startCol = fixedLeftCount + wIdx * 7 + 1;

          WORK_WEEK_DAYS.forEach((d, dIdx) => {
            const col = startCol + dIdx;
            const rawVal = (rec?.sessions?.[d.key]?.[sDef.key] || '').trim();
            const cell = ws1.getCell(r, col);
            cell.value = rawVal;
            const hasVal = rawVal.length > 0;
            cell.font = {
              name: 'Arial',
              size: 10,
              bold: hasVal,
              color: { argb: COLORS.TEXT_DARK },
            };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: hasVal ? COLORS.FILLED_BG : COLORS.ZEBRA_ALT },
            };
            cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            cell.border = {
              top:
                sIdx === 0
                  ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
                  : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
              bottom:
                sIdx === 2
                  ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
                  : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
              left:
                dIdx === 0
                  ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
                  : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
              right:
                dIdx === 6
                  ? makeSolidBorder(COLORS.BORDER_STRONG, 'medium')
                  : makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
            };
          });
        });
      });

      // Cột Lịch WS (nếu bật)
      if (wsColIndex) {
        ws1.mergeCells(rStart, wsColIndex, rEnd, wsColIndex);
        const wsLines: string[] = [];
        weekBuckets.forEach((wbItem, wIdx) => {
          const rec = person.recordsByWeek.get(wbItem.weekStart);
          if (!rec) return;
          const summary = formatWsSummaryCompact(rec);
          if (summary) {
            wsLines.push(weekBuckets.length > 1 ? `T${wIdx + 1}: ${summary}` : summary);
          }
        });
        const wsCell = ws1.getCell(rStart, wsColIndex);
        wsCell.value = wsLines.length ? wsLines.join('\n') : '—';
        wsCell.font = {
          name: 'Arial',
          size: 9.5,
          bold: wsLines.length > 0,
          color: { argb: wsLines.length > 0 ? 'FF4C1D95' : COLORS.BORDER_DOTTED },
        };
        if (wsLines.length > 0) {
          wsCell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: COLORS.WS_FILLED_BG },
          };
        }
        wsCell.alignment = {
          vertical: 'middle',
          horizontal: wsLines.length > 0 ? 'left' : 'center',
          wrapText: true,
        };
        applyBoxBorder(ws1, rStart, rEnd, wsColIndex, wsColIndex, 'medium', COLORS.BORDER_STRONG);
      }

      // Cột Ghi chú / Quy ước số (kèm Đội/Uni nếu có)
      ws1.mergeCells(rStart, noteColIndex, rEnd, noteColIndex);
      const noteParts: string[] = [];
      if (person.unitCode) {
        noteParts.push(`Đội/Uni: ${person.unitCode}`);
      }
      const seenLegends = new Set<string>();
      weekBuckets.forEach((wbItem, wIdx) => {
        const rec = person.recordsByWeek.get(wbItem.weekStart);
        const legend = (rec?.noteLegend || '').trim();
        if (legend && !seenLegends.has(legend)) {
          seenLegends.add(legend);
          noteParts.push(weekBuckets.length > 1 ? `T${wIdx + 1}: ${legend}` : legend);
        }
      });
      const noteCell = ws1.getCell(rStart, noteColIndex);
      noteCell.value = noteParts.join(' | ');
      noteCell.font = { name: 'Arial', size: 9.5, color: { argb: COLORS.TEXT_MUTED } };
      noteCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      applyBoxBorder(ws1, rStart, rEnd, noteColIndex, noteColIndex, 'medium', COLORS.BORDER_STRONG);
    });
  }

  // =========================================================================
  // SHEET 2: DỮ LIỆU LỌC (BẢNG PHẲNG KHÔNG MERGE Ô · BẬT AUTOFILTER)
  // =========================================================================
  const ws2 = wb.addWorksheet('Dữ liệu Lọc', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const flatHeaders = [
    'Tuần',
    'Thứ',
    'Ngày',
    'Sion',
    'KV',
    'Đội / Uni',
    'Họ và tên',
    'Sáng',
    'Chiều',
    'Tối',
    ...(includeWs ? ['Có WS', 'WS Sáng', 'WS Chiều', 'WS Tối'] : []),
    'Ghi chú quy ước',
  ];

  const headerRow2 = ws2.addRow(flatHeaders);
  headerRow2.height = 24;
  headerRow2.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.HEADER_NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
      bottom: makeSolidBorder(COLORS.BORDER_STRONG, 'medium'),
      left: makeSolidBorder(COLORS.BORDER_THIN, 'thin'),
      right: makeSolidBorder(COLORS.BORDER_THIN, 'thin'),
    };
  });

  const flatColWidths = [
    22, 11, 12, 9, 9, 13, 24, 12, 12, 12,
    ...(includeWs ? [9, 12, 12, 12] : []),
    26,
  ];
  flatColWidths.forEach((w, idx) => {
    ws2.getColumn(idx + 1).width = w;
  });

  let flatRowCount = 0;
  scopedRecords.forEach((rec) => {
    const linked = resolveLinkedMember(rec);
    const effCompany = linked?.companyCode || rec.companyCode || '';
    const effArea = linked?.areaCode || rec.areaCode || '';
    const effUnit = linked?.unitCode || rec.ownerUnitCode || '';
    const effName = linked?.fullName || rec.ownerName || '';
    const weekLabel = `${formatDayMonthVN(rec.weekStart)} – ${formatDateVN(rec.weekEnd)}`;
    const activeWsSet = new Set(resolveActiveWsDays(rec));

    WORK_WEEK_DAYS.forEach((d, dayIdx) => {
      const sEntry = rec.sessions?.[d.key];
      const wEntry = rec.ws?.[d.key];
      const isWsDay = activeWsSet.has(d.key);
      const dateStr = addDaysStr(rec.weekStart, dayIdx);

      const rowValues: Array<string | number> = [
        weekLabel,
        d.fullLabel,
        formatDateVN(dateStr),
        effCompany,
        effArea,
        effUnit,
        effName,
        (sEntry?.morning || '').trim(),
        (sEntry?.afternoon || '').trim(),
        (sEntry?.evening || '').trim(),
        ...(includeWs
          ? [
              isWsDay ? 'Có' : '',
              isWsDay ? (wEntry?.morning || '').trim() : '',
              isWsDay ? (wEntry?.afternoon || '').trim() : '',
              isWsDay ? (wEntry?.evening || '').trim() : '',
            ]
          : []),
        rec.noteLegend || '',
      ];
      const dataRow = ws2.addRow(rowValues);
      dataRow.height = 19;
      dataRow.eachCell((cell, colNum) => {
        cell.font = { name: 'Arial', size: 9.5, color: { argb: COLORS.TEXT_DARK } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNum === 7 || colNum === flatHeaders.length ? 'left' : 'center',
        };
        cell.border = {
          bottom: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
          left: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
          right: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
        };
      });
      flatRowCount += 1;
    });
  });

  if (flatRowCount === 0) {
    const emptyFlat = ws2.addRow(['Chưa có dữ liệu chi tiết theo ngày trong kỳ đã chọn']);
    ws2.mergeCells(2, 1, 2, flatHeaders.length);
    emptyFlat.getCell(1).font = {
      name: 'Arial',
      size: 10,
      italic: true,
      color: { argb: COLORS.TEXT_MUTED },
    };
    emptyFlat.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  } else {
    ws2.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1 + flatRowCount, column: flatHeaders.length },
    };
  }

  // =========================================================================
  // SHEET 3: MA TRẬN CÁ NHÂN (khi xuất cá nhân hoặc lọc riêng 1 nhân sự)
  // =========================================================================
  const shouldIncludeMatrix =
    isSelfOnly ||
    (opts.filterOwnerKey && opts.filterOwnerKey !== 'ALL') ||
    sortedPeople.length === 1;

  if (shouldIncludeMatrix && scopedRecords.length > 0) {
    const ws3 = wb.addWorksheet('Ma Trận Cá Nhân');
    ws3.getColumn(1).width = 22;
    for (let c = 2; c <= 8; c += 1) {
      ws3.getColumn(c).width = 16;
    }

    let cursorRow = 1;
    scopedRecords.forEach((rec) => {
      const linked = resolveLinkedMember(rec);
      const effName = linked?.fullName || rec.ownerName;
      const effCompany = linked?.companyCode || rec.companyCode || '—';
      const effArea = linked?.areaCode || rec.areaCode || '—';
      const effUnit = linked?.unitCode || rec.ownerUnitCode || '';

      ws3.mergeCells(cursorRow, 1, cursorRow, 8);
      const titleCell = ws3.getCell(cursorRow, 1);
      titleCell.value = `TUẦN ${formatDayMonthVN(rec.weekStart)} – ${formatDateVN(rec.weekEnd)}  ·  ${effName} (${effCompany} · KV ${effArea}${effUnit ? ` · ${effUnit}` : ''})`;
      titleCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.TEXT_DARK } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.HEADER_GOLD } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      ws3.getRow(cursorRow).height = 24;
      applyBoxBorder(ws3, cursorRow, cursorRow, 1, 8, 'medium', COLORS.BORDER_STRONG);
      cursorRow += 1;

      const dayHeadersRow = ws3.getRow(cursorRow);
      dayHeadersRow.height = 24;
      const colTitles = [
        'Khung giờ / Hạng mục',
        ...WORK_WEEK_DAYS.map(
          (d, idx) => `${d.fullLabel} (${formatDayMonthVN(addDaysStr(rec.weekStart, idx))})`
        ),
      ];
      colTitles.forEach((t, idx) => {
        const cell = ws3.getCell(cursorRow, idx + 1);
        cell.value = t;
        cell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.TEXT_WHITE } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.HEADER_NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = {
          top: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
          bottom: makeSolidBorder(COLORS.BORDER_STRONG, 'medium'),
          left: makeSolidBorder(COLORS.BORDER_THIN, 'thin'),
          right: makeSolidBorder(COLORS.BORDER_THIN, 'thin'),
        };
      });
      cursorRow += 1;

      const matrixSessions: Array<{ key: keyof DayThreeSessions; label: string }> = [
        { key: 'morning', label: 'Sáng (06:00–11:59)' },
        { key: 'afternoon', label: 'Chiều (12:00–17:59)' },
        { key: 'evening', label: 'Tối (18:00–22:59)' },
      ];

      matrixSessions.forEach((sDef) => {
        ws3.getRow(cursorRow).height = 21;
        const lblCell = ws3.getCell(cursorRow, 1);
        lblCell.value = sDef.label;
        lblCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.TEXT_MUTED } };
        lblCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SESSION_BG } };
        lblCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        lblCell.border = {
          bottom: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
          left: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
          right: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
        };

        WORK_WEEK_DAYS.forEach((d, dIdx) => {
          const val = (rec.sessions?.[d.key]?.[sDef.key] || '').trim();
          const c = ws3.getCell(cursorRow, dIdx + 2);
          c.value = val || '—';
          c.font = {
            name: 'Arial',
            size: 10,
            bold: Boolean(val),
            color: { argb: val ? COLORS.TEXT_DARK : COLORS.BORDER_DOTTED },
          };
          if (val) {
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.FILLED_BG } };
          }
          c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          c.border = {
            bottom: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
            right: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
          };
        });
        cursorRow += 1;
      });

      if (includeWs) {
        const activeWsSet = new Set(resolveActiveWsDays(rec));
        matrixSessions.forEach((sDef) => {
          ws3.getRow(cursorRow).height = 20;
          const lblCell = ws3.getCell(cursorRow, 1);
          lblCell.value = `WS · ${sDef.label.split(' ')[0]}`;
          lblCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF4C1D95' } };
          lblCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.WS_FILLED_BG } };
          lblCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
          lblCell.border = {
            bottom: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
            left: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
            right: makeSolidBorder(COLORS.BORDER_STRONG, 'thin'),
          };

          WORK_WEEK_DAYS.forEach((d, dIdx) => {
            const val = activeWsSet.has(d.key) ? (rec.ws?.[d.key]?.[sDef.key] || '').trim() : '';
            const c = ws3.getCell(cursorRow, dIdx + 2);
            c.value = activeWsSet.has(d.key) ? val || '—' : 'Không bật';
            c.font = {
              name: 'Arial',
              size: 9.5,
              bold: Boolean(val),
              color: { argb: val ? 'FF4C1D95' : COLORS.BORDER_DOTTED },
            };
            c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            c.border = {
              bottom: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
              right: makeSolidBorder(COLORS.BORDER_DOTTED, 'dotted'),
            };
          });
          cursorRow += 1;
        });
      }

      if (rec.noteLegend) {
        ws3.mergeCells(cursorRow, 2, cursorRow, 8);
        const kCell = ws3.getCell(cursorRow, 1);
        kCell.value = 'Ghi chú quy ước số';
        kCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.TEXT_MUTED } };
        const vCell = ws3.getCell(cursorRow, 2);
        vCell.value = rec.noteLegend;
        vCell.font = { name: 'Arial', size: 9.5, color: { argb: COLORS.TEXT_DARK } };
        vCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        ws3.getRow(cursorRow).height = 20;
        cursorRow += 1;
      }

      cursorRow += 1; // Dòng trống giữa các tuần
    });
  }

  const roleMeta = ROLE_DISPLAY_META[viewer.role] || ROLE_DISPLAY_META.MEMBER;
  const safeBadge = isSelfOnly
    ? 'CaNhan'
    : roleMeta.codeBadge.replace(/[^a-zA-Z0-9]/g, '') || viewer.role;
  const periodTag =
    opts.period === 'WEEK'
      ? opts.selectedWeekStart?.replace(/-/g, '') || getDateStamp()
      : opts.period === 'MONTH'
      ? (opts.targetMonth || '').replace(/-/g, '') || 'Thang'
      : 'TatCa';

  const fileName = `LichLamViec_${safeBadge}_${periodTag}.xlsx`;
  await triggerExcelDownload(wb, fileName);

  return {
    recordsCount: scopedRecords.length,
    peopleCount: sortedPeople.length,
    fileName,
  };
}
