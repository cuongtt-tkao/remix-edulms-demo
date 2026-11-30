import type ExcelJS from 'exceljs';
import { loadExcelJS } from './excelWorkbookHelper';
import {
  EDU_CMS_STAGE_LABELS,
  EduCmsProfile,
  EduTopicAssignment,
  EduTrack,
  EduWeeklyTopic,
  ROLE_DISPLAY_META,
  UserAccount,
  canExportExcel,
} from '../types/edulms';
import { canViewEduRecord, isAdminRole, normalizeOrgCode } from './rbac';
import { isAssignmentParticipated, normalizeEduText } from './eduAnalytics';

export interface CmsExcelExportParams {
  viewer: UserAccount;
  cmsProfiles: EduCmsProfile[];
  topics: EduWeeklyTopic[];
  assignments: EduTopicAssignment[];
  targetMonth?: string; // 'YYYY-MM' hoặc 'ALL'
  companyCode?: string;
  areaCode?: string;
  stageFilter?: 'ALL' | 'TD_MOI' | 'TD_I' | 'TD_II';
}

export interface CmsExcelExportSummary {
  profilesCount: number;
  ngvCount: number;
  topicsCount: number;
  fileName: string;
}

interface CmsTopicColumn {
  key: string;
  weekLabel: string;
  rawTitle: string;
  headerText: string;
  topicIds: string[];
  isPlaceholder: boolean;
}

const COLORS = {
  BANNER_LEFT_BG: 'FFFDBA74', // Cam nhạt giống mẫu
  BANNER_RIGHT_BG: 'FF3B82F6', // Xanh dương giống mẫu
  COUNT_BAR_BG: 'FF991B1B', // Đỏ đậm giống mẫu
  HEADER_TEAL_BG: 'FF14B8A6', // Xanh ngọc giống mẫu
  HEADER_LEVEL_BG: 'FF1D4ED8', // Xanh dương đậm cho cột LEVEL
  HEADER_TOPIC_BG: 'FFFCE7F3', // Hồng phấn dịu cho Chủ đề
  HEADER_VISIT_BG: 'FFFEF08A', // Vàng tươi dịu cho Thăm viếng
  PARTICIPATED_BG: 'FF15803D', // Xanh lá đậm "Tham dự"
  VISIT_CELL_BG: 'FFF8FAFC',
  BORDER_DARK: 'FF334155',
  BORDER_LIGHT: 'FFCBD5E1',
  TEXT_DARK: 'FF0F172A',
  TEXT_WHITE: 'FFFFFFFF',
  TEXT_STT: 'FFB91C1C',
};

const AREA_PALETTE: Array<{ bg: string; fg: string }> = [
  { bg: 'FF0369A1', fg: 'FFFFFFFF' }, // Xanh dương đậm
  { bg: 'FFBBF7D0', fg: 'FF14532D' }, // Xanh lá nhạt
  { bg: 'FFFDE68A', fg: 'FF854D0E' }, // Vàng kem
  { bg: 'FFE0E7FF', fg: 'FF3730A3' }, // Chàm nhạt
  { bg: 'FFFECDD3', fg: 'FF9F1239' }, // Hồng nhạt
];

const STAGE_STYLE: Record<'TD_MOI' | 'TD_I' | 'TD_II', { bg: string; fg: string }> = {
  TD_MOI: { bg: 'FFFDE68A', fg: 'FF854D0E' }, // Vàng dịu
  TD_I: { bg: 'FFBAE6FD', fg: 'FF075985' }, // Xanh da trời nhạt
  TD_II: { bg: 'FF15803D', fg: 'FFFFFFFF' }, // Xanh lá đậm chữ trắng
};

function getDateStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now
    .getDate()
    .toString()
    .padStart(2, '0')}`;
}

function getSafeRoleBadge(viewer?: UserAccount | null): string {
  if (!viewer) return '';
  const badge = ROLE_DISPLAY_META[viewer.role]?.codeBadge || viewer.role;
  return badge.replace(/[^a-zA-Z0-9]/g, '') || viewer.role;
}

function colIndexToLetter(colNum: number): string {
  let n = colNum;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function getAreaStyle(areaCode: string): { bg: string; fg: string } {
  const clean = (areaCode || '').trim();
  if (!clean || clean === '—') return { bg: 'FFF1F5F9', fg: 'FF475569' };
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return AREA_PALETTE[hash % AREA_PALETTE.length];
}

function makeBorder(
  color: string,
  style: ExcelJS.BorderStyle = 'thin'
): Partial<ExcelJS.Border> {
  return { style, color: { argb: color } };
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
 * Xuất Excel Điểm danh CMS Hàng tuần theo form mẫu chuẩn:
 * - Sheet 1: Điểm danh CMS (STT | Họ và tên | Sion | Khu vực | Level | Chủ đề 1..N | Thăm viếng)
 *   + Cột Thăm viếng chỉ có trên Excel (gắn sẵn Dropdown O, ✓, Đã thăm)
 *   + Hàng tổng hợp đỏ phía trên AutoFilter dùng công thức SUBTOTAL(103, ...) tự nhảy khi lọc KV/Sion
 * - Sheet 2: Danh sách NGV (phụ trách & số TĐ)
 */
export async function exportCmsAttendanceExcel(
  params: CmsExcelExportParams
): Promise<CmsExcelExportSummary> {
  const {
    viewer,
    cmsProfiles,
    topics,
    assignments,
    targetMonth = 'ALL',
    companyCode = 'ALL',
    areaCode = 'ALL',
    stageFilter = 'ALL',
  } = params;

  if (!viewer || !canExportExcel(viewer.role)) {
    throw new Error('Chỉ tài khoản từ cấp TS, NQ (Cấp 4) trở lên mới được phép tải xuống Excel.');
  }

  // 1. Lọc danh sách học viên CMS (TĐ Mới, TĐ-I, TĐ-II) & danh sách NGV theo phân quyền + bộ lọc
  const scopedAllCms = cmsProfiles.filter((p) => {
    if (!canViewEduRecord(viewer, p)) return false;
    if (companyCode !== 'ALL' && normalizeOrgCode(p.companyCode) !== normalizeOrgCode(companyCode)) {
      return false;
    }
    if (areaCode !== 'ALL' && normalizeOrgCode(p.areaCode) !== normalizeOrgCode(areaCode)) {
      return false;
    }
    return true;
  });

  const stageRank: Record<string, number> = { TD_MOI: 1, TD_I: 2, TD_II: 3 };
  const learners = scopedAllCms
    .filter((p) => {
      if (p.stage === 'NGV') return false;
      if (stageFilter !== 'ALL' && p.stage !== stageFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const cCmp = (a.companyCode || '').localeCompare(b.companyCode || '', 'vi');
      if (cCmp !== 0) return cCmp;
      const aCmp = (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true });
      if (aCmp !== 0) return aCmp;
      const sCmp = (stageRank[a.stage] || 9) - (stageRank[b.stage] || 9);
      if (sCmp !== 0) return sCmp;
      return (a.fullName || '').localeCompare(b.fullName || '', 'vi');
    });

  const ngvs = scopedAllCms
    .filter((p) => p.stage === 'NGV')
    .sort((a, b) => {
      const cCmp = (a.companyCode || '').localeCompare(b.companyCode || '', 'vi');
      if (cCmp !== 0) return cCmp;
      const aCmp = (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true });
      if (aCmp !== 0) return aCmp;
      return (a.fullName || '').localeCompare(b.fullName || '', 'vi');
    });

  // Đếm số TĐ phụ trách theo NGV trong từng Sion
  const ngvMenteeCount = new Map<string, number>();
  cmsProfiles.forEach((p) => {
    if (p.stage !== 'NGV' && p.ngvName?.trim()) {
      const k = `${normalizeOrgCode(p.companyCode)}__${normalizeEduText(p.ngvName)}`;
      ngvMenteeCount.set(k, (ngvMenteeCount.get(k) || 0) + 1);
    }
  });

  // 2. Xác định các cột Chủ đề từ LMS trong tháng/kỳ đã chọn (dành cho TĐ Mới - TĐ-II)
  const cmsTracks: EduTrack[] =
    stageFilter !== 'ALL' ? [stageFilter] : ['TD_MOI', 'TD_I', 'TD_II'];

  const matchingTopics = topics
    .filter((t) => {
      if (!cmsTracks.includes(t.track)) return false;
      if (
        companyCode !== 'ALL' &&
        t.companyCode !== 'ALL' &&
        normalizeOrgCode(t.companyCode) !== normalizeOrgCode(companyCode)
      ) {
        return false;
      }
      if (
        areaCode !== 'ALL' &&
        t.areaCode &&
        t.areaCode !== 'ALL' &&
        normalizeOrgCode(t.areaCode) !== normalizeOrgCode(areaCode)
      ) {
        return false;
      }
      if (targetMonth && targetMonth !== 'ALL') {
        const matchStart = (t.startDate || '').startsWith(targetMonth);
        const matchEnd = (t.endDate || '').startsWith(targetMonth);
        if (!matchStart && !matchEnd) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      if (a.weekNumber !== b.weekNumber) return a.weekNumber - b.weekNumber;
      return (a.topicTitle || '').localeCompare(b.topicTitle || '', 'vi');
    });

  const topicGroupMap = new Map<string, CmsTopicColumn>();
  matchingTopics.forEach((t) => {
    const cleanTitle = (t.topicTitle || '').trim();
    const groupKey = `${t.weekLabel || ''}__${normalizeEduText(cleanTitle) || t.id}`;
    const existing = topicGroupMap.get(groupKey);
    if (existing) {
      existing.topicIds.push(t.id);
    } else {
      const idx = topicGroupMap.size + 1;
      topicGroupMap.set(groupKey, {
        key: groupKey,
        weekLabel: t.weekLabel || '',
        rawTitle: cleanTitle,
        headerText: cleanTitle ? `Chủ đề ${idx}\n${cleanTitle}` : `Chủ đề ${idx}`,
        topicIds: [t.id],
        isPlaceholder: false,
      });
    }
  });

  // Mặc định tối thiểu 2 cột (Chủ đề 1, Chủ đề 2), kể cả khi chưa có chủ đề nào trong hệ thống
  const topicColumns: CmsTopicColumn[] = Array.from(topicGroupMap.values());
  while (topicColumns.length < 2) {
    const num = topicColumns.length + 1;
    topicColumns.push({
      key: `DEFAULT_${num}`,
      weekLabel: '',
      rawTitle: '',
      headerText: `Chủ đề ${num}`,
      topicIds: [],
      isPlaceholder: true,
    });
  }

  // 3. Đối chiếu dữ liệu tham dự từ LMS (chỉ cần Tham gia — gồm cả Hoàn thành vì Hoàn thành >= Tham gia)
  const checkLearnerAttendedTopic = (
    learner: EduCmsProfile,
    col: CmsTopicColumn
  ): boolean => {
    if (col.isPlaceholder) return false;
    const normLearnerName = normalizeEduText(learner.fullName);
    const normLearnerComp = normalizeOrgCode(learner.companyCode);
    const normLearnerArea = normalizeOrgCode(learner.areaCode);

    return assignments.some((a) => {
      if (!isAssignmentParticipated(a)) return false;

      const matchesPerson =
        (a.cmsProfileId && a.cmsProfileId === learner.id) ||
        (normalizeEduText(a.studentName) === normLearnerName &&
          normalizeOrgCode(a.companyCode) === normLearnerComp &&
          normalizeOrgCode(a.areaCode) === normLearnerArea);

      if (!matchesPerson) return false;

      if (col.topicIds.includes(a.topicId)) return true;
      if (
        col.weekLabel &&
        a.weekLabel === col.weekLabel &&
        col.rawTitle &&
        normalizeEduText(a.topicTitle) === normalizeEduText(col.rawTitle)
      ) {
        return true;
      }
      return false;
    });
  };

  // =========================================================================
  // KHỞI TẠO WORKBOOK EXCELJS
  // =========================================================================
  const ExcelJSLib = await loadExcelJS();
  const wb = new ExcelJSLib.Workbook();
  wb.creator = 'Hành Thực Lực';
  wb.created = new Date();

  const ws1 = wb.addWorksheet('Điểm danh CMS', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 3 }],
  });

  const fixedCols = 5; // STT | Họ và tên | Sion | Khu vực | LEVEL
  const visitColIdx = fixedCols + topicColumns.length + 1;
  const totalCols = visitColIdx;

  // Cấu hình độ rộng cột
  ws1.getColumn(1).width = 6; // STT
  ws1.getColumn(2).width = 24; // Họ và tên
  ws1.getColumn(3).width = 9; // Sion
  ws1.getColumn(4).width = 10; // Khu vực
  ws1.getColumn(5).width = 11; // LEVEL
  topicColumns.forEach((_, idx) => {
    ws1.getColumn(fixedCols + 1 + idx).width = 19;
  });
  ws1.getColumn(visitColIdx).width = 14; // Thăm viếng

  // HÀNG 1: BANNER 2 KHỐI MÀU
  ws1.getRow(1).height = 26;
  ws1.mergeCells(1, 1, 1, 4); // STT -> Khu vực
  const bannerLeft = ws1.getCell(1, 1);
  bannerLeft.value = 'ĐIỂM DANH CMS HÀNG TUẦN';
  bannerLeft.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.TEXT_DARK } };
  bannerLeft.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.BANNER_LEFT_BG } };
  bannerLeft.alignment = { vertical: 'middle', horizontal: 'center' };

  ws1.mergeCells(1, 5, 1, totalCols); // LEVEL -> THĂM VIẾNG
  const monthLabel =
    targetMonth && targetMonth !== 'ALL'
      ? `THÁNG ${targetMonth.split('-')[1]}/${targetMonth.split('-')[0]}`
      : 'TẤT CẢ THỜI GIAN';
  const stageScopeLabel =
    stageFilter === 'ALL' ? 'DÀNH CHO TĐM - TĐ2' : `DÀNH CHO ${EDU_CMS_STAGE_LABELS[stageFilter]}`;
  const orgScopeTag =
    areaCode !== 'ALL'
      ? ` (${companyCode !== 'ALL' ? `${companyCode} · ` : ''}KV ${areaCode})`
      : companyCode !== 'ALL'
      ? ` (${companyCode})`
      : '';

  const bannerRight = ws1.getCell(1, 5);
  bannerRight.value = `${monthLabel} - ${stageScopeLabel}${orgScopeTag}`;
  bannerRight.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.TEXT_WHITE } };
  bannerRight.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.BANNER_RIGHT_BG },
  };
  bannerRight.alignment = { vertical: 'middle', horizontal: 'center' };

  for (let c = 1; c <= totalCols; c += 1) {
    ws1.getCell(1, c).border = {
      top: makeBorder(COLORS.BORDER_DARK, 'medium'),
      bottom: makeBorder(COLORS.BORDER_DARK, 'thin'),
      left: makeBorder(COLORS.BORDER_DARK, c === 1 || c === 5 ? 'medium' : 'thin'),
      right: makeBorder(COLORS.BORDER_DARK, c === totalCols ? 'medium' : 'thin'),
    };
  }

  // HÀNG 2: DẢI TỔNG HỢP MÀU ĐỎ ĐẬM DÙNG CÔNG THỨC SUBTOTAL ĐỘNG
  const dataStartRow = 4;
  const dataEndRow = Math.max(dataStartRow, dataStartRow + learners.length - 1);
  ws1.getRow(2).height = 21;

  for (let c = 1; c <= totalCols; c += 1) {
    const cell = ws1.getCell(2, c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.COUNT_BAR_BG } };
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: makeBorder(COLORS.BORDER_DARK, 'thin'),
      bottom: makeBorder(COLORS.BORDER_DARK, 'thin'),
      left: makeBorder(COLORS.BORDER_DARK, 'thin'),
      right: makeBorder(COLORS.BORDER_DARK, 'thin'),
    };
  }
  ws1.getCell(2, 2).value = 'Tổng đang hiển thị:';
  ws1.getCell(2, 2).alignment = { vertical: 'middle', horizontal: 'right' };
  ws1.getCell(2, 5).value =
    learners.length > 0
      ? { formula: `SUBTOTAL(103,B${dataStartRow}:B${dataEndRow})`, result: learners.length }
      : 0;

  topicColumns.forEach((col, idx) => {
    const colNum = fixedCols + 1 + idx;
    const colLetter = colIndexToLetter(colNum);
    const attendedCount = learners.reduce(
      (sum, lr) => sum + (checkLearnerAttendedTopic(lr, col) ? 1 : 0),
      0
    );
    ws1.getCell(2, colNum).value =
      learners.length > 0
        ? {
            formula: `SUBTOTAL(103,${colLetter}${dataStartRow}:${colLetter}${dataEndRow})`,
            result: attendedCount,
          }
        : 0;
  });

  const visitColLetter = colIndexToLetter(visitColIdx);
  ws1.getCell(2, visitColIdx).value =
    learners.length > 0
      ? {
          formula: `SUBTOTAL(103,${visitColLetter}${dataStartRow}:${visitColLetter}${dataEndRow})`,
          result: 0,
        }
      : 0;

  // HÀNG 3: TIÊU ĐỀ CỘT + BẬT AUTOFILTER
  ws1.getRow(3).height = 34;
  const headerDefs: Array<{ text: string; bg: string; fg: string; size?: number }> = [
    { text: 'STT', bg: COLORS.HEADER_TEAL_BG, fg: COLORS.TEXT_WHITE, size: 10 },
    { text: 'HỌ TÊN', bg: COLORS.HEADER_TEAL_BG, fg: COLORS.TEXT_WHITE, size: 11 },
    { text: 'Sion', bg: COLORS.HEADER_TEAL_BG, fg: COLORS.TEXT_WHITE, size: 10 },
    { text: 'Khu vực', bg: COLORS.HEADER_TEAL_BG, fg: COLORS.TEXT_WHITE, size: 10 },
    { text: 'LEVEL', bg: COLORS.HEADER_LEVEL_BG, fg: COLORS.TEXT_WHITE, size: 10 },
    ...topicColumns.map((c) => ({
      text: c.headerText,
      bg: COLORS.HEADER_TOPIC_BG,
      fg: COLORS.TEXT_DARK,
      size: 9.5,
    })),
    { text: 'THĂM VIẾNG', bg: COLORS.HEADER_VISIT_BG, fg: COLORS.TEXT_DARK, size: 10 },
  ];

  headerDefs.forEach((hd, idx) => {
    const colNum = idx + 1;
    const cell = ws1.getCell(3, colNum);
    cell.value = hd.text;
    cell.font = { name: 'Arial', size: hd.size || 10, bold: true, color: { argb: hd.fg } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hd.bg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: makeBorder(COLORS.BORDER_DARK, 'thin'),
      bottom: makeBorder(COLORS.BORDER_DARK, 'medium'),
      left: makeBorder(COLORS.BORDER_DARK, 'thin'),
      right: makeBorder(COLORS.BORDER_DARK, 'thin'),
    };
  });

  // HÀNG 4+: DỮ LIỆU HỌC VIÊN CMS
  if (learners.length === 0) {
    ws1.mergeCells(4, 1, 4, totalCols);
    const emptyCell = ws1.getCell(4, 1);
    emptyCell.value = 'Chưa có nhân sự CMS (TĐ Mới – TĐ-II) trong phạm vi đang lọc.';
    emptyCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws1.getRow(4).height = 26;
  } else {
    learners.forEach((lr, idx) => {
      const r = dataStartRow + idx;
      ws1.getRow(r).height = 22;

      // STT
      const sttCell = ws1.getCell(r, 1);
      sttCell.value = idx + 1;
      sttCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_STT } };
      sttCell.alignment = { vertical: 'middle', horizontal: 'center' };
      sttCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };

      // Họ tên
      const nameCell = ws1.getCell(r, 2);
      nameCell.value = lr.fullName;
      nameCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_DARK } };
      nameCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      // Sion
      const sionCell = ws1.getCell(r, 3);
      sionCell.value = lr.companyCode || '—';
      sionCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
      sionCell.alignment = { vertical: 'middle', horizontal: 'center' };

      // Khu vực (tô màu phân biệt theo KV)
      const areaCell = ws1.getCell(r, 4);
      const areaStyle = getAreaStyle(lr.areaCode);
      areaCell.value = lr.areaCode || '—';
      areaCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: areaStyle.fg } };
      areaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: areaStyle.bg } };
      areaCell.alignment = { vertical: 'middle', horizontal: 'center' };

      // LEVEL (TĐ Mới / TĐ-I / TĐ-II)
      const levelCell = ws1.getCell(r, 5);
      const stageKey = (lr.stage === 'TD_I' || lr.stage === 'TD_II' ? lr.stage : 'TD_MOI') as
        | 'TD_MOI'
        | 'TD_I'
        | 'TD_II';
      const stStyle = STAGE_STYLE[stageKey];
      levelCell.value = EDU_CMS_STAGE_LABELS[stageKey];
      levelCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: stStyle.fg } };
      levelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.bg } };
      levelCell.alignment = { vertical: 'middle', horizontal: 'center' };

      // Các cột Chủ đề (chỉ tích "Tham dự", kèm Dropdown chọn nhanh)
      topicColumns.forEach((col, cIdx) => {
        const colNum = fixedCols + 1 + cIdx;
        const attended = checkLearnerAttendedTopic(lr, col);
        const tCell = ws1.getCell(r, colNum);
        tCell.value = attended ? 'Tham dự' : '';
        tCell.font = {
          name: 'Arial',
          size: 10,
          bold: attended,
          color: { argb: attended ? COLORS.TEXT_WHITE : COLORS.TEXT_DARK },
        };
        if (attended) {
          tCell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: COLORS.PARTICIPATED_BG },
          };
        }
        tCell.alignment = { vertical: 'middle', horizontal: 'center' };
        tCell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"Tham dự"'],
          showErrorMessage: false,
        };
      });

      // Cột THĂM VIẾNG (chỉ tồn tại trên Excel, gắn sẵn Dropdown O, ✓, Đã thăm)
      const vCell = ws1.getCell(r, visitColIdx);
      vCell.value = '';
      vCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_DARK } };
      vCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.VISIT_CELL_BG } };
      vCell.alignment = { vertical: 'middle', horizontal: 'center' };
      vCell.dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: ['"O,✓,Đã thăm"'],
        showErrorMessage: false,
      };

      // Viền bảng rõ ràng từng dòng
      for (let c = 1; c <= totalCols; c += 1) {
        const cell = ws1.getCell(r, c);
        cell.border = {
          top: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
          bottom: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
          left: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
          right: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
        };
      }
    });

    ws1.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: dataEndRow, column: totalCols },
    };
  }

  // =========================================================================
  // SHEET 2: DANH SÁCH NGV
  // =========================================================================
  const ws2 = wb.addWorksheet('Danh sách NGV', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const ngvHeaders = ['STT', 'Họ và tên', 'Sion', 'Khu vực', 'Chuyên môn / Lĩnh vực', 'Số TĐ phụ trách', 'Ghi chú'];
  const ngvColWidths = [6, 24, 9, 10, 24, 16, 28];
  ngvColWidths.forEach((w, idx) => {
    ws2.getColumn(idx + 1).width = w;
  });

  const ngvHeaderRow = ws2.addRow(ngvHeaders);
  ngvHeaderRow.height = 24;
  ngvHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.TEXT_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.HEADER_LEVEL_BG } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: makeBorder(COLORS.BORDER_DARK, 'thin'),
      bottom: makeBorder(COLORS.BORDER_DARK, 'medium'),
      left: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
      right: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
    };
  });

  if (ngvs.length === 0) {
    const emptyNgv = ws2.addRow(['Chưa có NGV trong phạm vi đang lọc']);
    ws2.mergeCells(2, 1, 2, ngvHeaders.length);
    emptyNgv.getCell(1).font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyNgv.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  } else {
    ngvs.forEach((n, idx) => {
      const mKey = `${normalizeOrgCode(n.companyCode)}__${normalizeEduText(n.fullName)}`;
      const menteeCount = ngvMenteeCount.get(mKey) || 0;
      const row = ws2.addRow([
        idx + 1,
        n.fullName,
        n.companyCode || '—',
        n.areaCode || '—',
        n.specialty || '',
        menteeCount,
        n.note || '',
      ]);
      row.height = 21;
      row.eachCell((cell, colNum) => {
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: colNum === 2 || colNum === 6,
          color: { argb: COLORS.TEXT_DARK },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNum === 2 || colNum === 5 || colNum === 7 ? 'left' : 'center',
        };
        cell.border = {
          bottom: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
          left: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
          right: makeBorder(COLORS.BORDER_LIGHT, 'thin'),
        };
      });
    });

    ws2.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1 + ngvs.length, column: ngvHeaders.length },
    };
  }

  const scopeTag =
    areaCode !== 'ALL'
      ? `${companyCode !== 'ALL' ? `${companyCode}_` : ''}KV_${areaCode}`
      : companyCode !== 'ALL'
      ? companyCode
      : !isAdminRole(viewer.role)
      ? getSafeRoleBadge(viewer)
      : 'ToanHT';
  const safeScope = scopeTag.replace(/[^a-zA-Z0-9_-]/g, '_');
  const monthTag = targetMonth && targetMonth !== 'ALL' ? targetMonth.replace(/-/g, '') : 'TatCa';
  const fileName = `CMS_DiemDanh_${safeScope}_${monthTag}_${getDateStamp()}.xlsx`;

  await triggerExcelDownload(wb, fileName);

  return {
    profilesCount: learners.length,
    ngvCount: ngvs.length,
    topicsCount: topicColumns.length,
    fileName,
  };
}
