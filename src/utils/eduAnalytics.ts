import {
  EDU_TRACK_LABELS,
  EDU_TRACK_ORDER,
  EduAssignmentStatus,
  EduCmsProfile,
  EduTopicAssignment,
  EduTrack,
  EduWeeklyTopic,
  UserAccount,
} from '../types/edulms';
import { canViewEduRecord, normalizeOrgCode } from './rbac';

export type EduRatingTier =
  | 'CHUA_CO'
  | 'YEU'
  | 'TRUNG_BINH'
  | 'KHA'
  | 'TOT'
  | 'XUAT_SAC'
  | 'SIEU_XUAT_SAC';

export interface EduRatingResult {
  tier: EduRatingTier;
  label: string;
}

export const LMS_STAGE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export type LmsStageNumber = (typeof LMS_STAGE_NUMBERS)[number];

export interface LmsStageState {
  participated: boolean;
  completed: boolean;
  assignment?: EduTopicAssignment;
}

export function getLmsStageTopicId(stage: LmsStageNumber): string {
  return `lms_gd_${String(stage).padStart(2, '0')}`;
}

export function getLmsStageWeekLabel(stage: LmsStageNumber): string {
  return `GĐ ${String(stage).padStart(2, '0')}`;
}

export function parseLmsStageNumber(
  a: Pick<EduTopicAssignment, 'topicId' | 'weekLabel'>
): LmsStageNumber | null {
  const tid = (a.topicId || '').trim();
  const idMatch = tid.match(/^lms_gd_0?(\d{1,2})$/i);
  if (idMatch) {
    const n = Number(idMatch[1]);
    if (n >= 1 && n <= 12) return n as LmsStageNumber;
  }
  const wl = (a.weekLabel || '').trim();
  const wlMatch = wl.match(/^(?:GĐ|GD|Giai\s*đoạn)\s*0?(\d{1,2})$/i);
  if (wlMatch) {
    const n = Number(wlMatch[1]);
    if (n >= 1 && n <= 12) return n as LmsStageNumber;
  }
  return null;
}

export function createEmptyLmsStages(): Record<LmsStageNumber, LmsStageState> {
  return {
    1: { participated: false, completed: false },
    2: { participated: false, completed: false },
    3: { participated: false, completed: false },
    4: { participated: false, completed: false },
    5: { participated: false, completed: false },
    6: { participated: false, completed: false },
    7: { participated: false, completed: false },
    8: { participated: false, completed: false },
    9: { participated: false, completed: false },
    10: { participated: false, completed: false },
    11: { participated: false, completed: false },
    12: { participated: false, completed: false },
  };
}

export interface LmsManagementRow {
  rowKey: string;
  source: 'CMS_AUTO' | 'CMS_LINKED' | 'MANUAL';
  name: string;
  companyCode: string;
  areaCode: string;
  level: EduTrack;
  participated: boolean;
  completed: boolean;
  stages: Record<LmsStageNumber, LmsStageState>;
  participatedStagesCount: number;
  completedStagesCount: number;
  cmsProfileId?: string;
  assignment?: EduTopicAssignment;
  allAssignments: EduTopicAssignment[];
  note: string;
}

export interface LmsLevelAnalyticsRow {
  level: EduTrack | 'TOTAL';
  label: string;
  totalCount: number; // SL đầu người
  stageSlotsCount: number; // SL * 12 (tổng 12 GĐ) hoặc SL (nếu lọc 1 GĐ)
  participatedCount: number;
  participatedRate: number | null; // %
  participatedRating: EduRatingResult;
  completedCount: number;
  completedRate: number | null; // %
  completedRating: EduRatingResult;
}

export interface LmsAreaAnalyticsRow {
  companyCode: string;
  areaCode: string;
  totalCount: number;
  stageSlotsCount: number;
  participatedCount: number;
  participatedRate: number | null;
  participatedRating: EduRatingResult;
  completedCount: number;
  completedRate: number | null;
  completedRating: EduRatingResult;
}

export interface LmsManagementFilters {
  stageFilter?: 'ALL' | LmsStageNumber;
  weekFilter?: string; // legacy optional filter
  topicIdFilter?: string; // legacy optional filter
  companyFilter?: string; // 'ALL' | companyCode
  areaFilter?: string; // 'ALL' | areaCode
  levelFilter?: 'ALL' | EduTrack;
  searchQuery?: string;
}

export function normalizeEduText(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getISOWeekInfo(date: Date = new Date()): { week: number; year: number; weekLabel: string } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const year = d.getUTCFullYear();
  return {
    week,
    year,
    weekLabel: `Tuần ${String(week).padStart(2, '0')} / ${year}`,
  };
}

export function getWeekDateRange(week: number, year: number): { start: string; end: string } {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayNum = jan4.getUTCDay() || 7;
  const monWeek1Ms = jan4.getTime() + (1 - dayNum) * 86400000;
  const mon = new Date(monWeek1Ms + (week - 1) * 7 * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
  return { start: fmt(mon), end: fmt(sun) };
}

export function shiftWeekLabel(weekLabel: string, delta: number): string {
  const m = weekLabel.match(/(\d+)\s*\/\s*(\d{4})/);
  if (!m) {
    const cur = getISOWeekInfo();
    return delta === 0 ? cur.weekLabel : shiftWeekLabel(cur.weekLabel, delta);
  }
  const week = Number(m[1]);
  const year = Number(m[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayNum = jan4.getUTCDay() || 7;
  const thuWeek1Ms = jan4.getTime() + (4 - dayNum) * 86400000;
  const targetThu = new Date(thuWeek1Ms + (week - 1 + delta) * 7 * 86400000);
  return getISOWeekInfo(
    new Date(targetThu.getUTCFullYear(), targetThu.getUTCMonth(), targetThu.getUTCDate())
  ).weekLabel;
}

export function parseWeekLabelToIdSuffix(weekLabel: string): string {
  const m = weekLabel.match(/(\d+)\s*\/\s*(\d{4})/);
  if (m) {
    return `${m[2]}_W${m[1].padStart(2, '0')}`;
  }
  const safe = weekLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  return safe || 'WEEK';
}

export function isAssignmentCompleted(
  a: Pick<EduTopicAssignment, 'completed' | 'status'>
): boolean {
  if (typeof a.completed === 'boolean') return a.completed;
  return a.status === 'COMPLETED';
}

export function isAssignmentParticipated(
  a: Pick<EduTopicAssignment, 'participated' | 'completed' | 'status'>
): boolean {
  if (isAssignmentCompleted(a)) return true;
  if (typeof a.participated === 'boolean') return a.participated;
  return a.status === 'IN_PROGRESS' || a.status === 'COMPLETED';
}

export function deriveAssignmentStatus(participated: boolean, completed: boolean): {
  participated: boolean;
  completed: boolean;
  status: EduAssignmentStatus;
} {
  if (completed) {
    return { participated: true, completed: true, status: 'COMPLETED' };
  }
  if (participated) {
    return { participated: true, completed: false, status: 'IN_PROGRESS' };
  }
  return { participated: false, completed: false, status: 'REGISTERED' };
}

/**
 * Thang điểm Đánh giá theo chuẩn đã chốt:
 * - < 50%: Yếu
 * - 50% – 59%: Trung bình
 * - 60% – 69%: Khá
 * - 70% – 79%: Tốt
 * - 80% – 89%: Xuất sắc
 * - 90% – 100%: Siêu xuất sắc
 */
export function getEduRating(percent: number | null): EduRatingResult {
  if (percent === null || Number.isNaN(percent)) {
    return { tier: 'CHUA_CO', label: 'Chưa có SL' };
  }
  if (percent < 50) return { tier: 'YEU', label: 'Yếu' };
  if (percent < 60) return { tier: 'TRUNG_BINH', label: 'Trung bình' };
  if (percent < 70) return { tier: 'KHA', label: 'Khá' };
  if (percent < 80) return { tier: 'TOT', label: 'Tốt' };
  if (percent < 90) return { tier: 'XUAT_SAC', label: 'Xuất sắc' };
  return { tier: 'SIEU_XUAT_SAC', label: 'Siêu xuất sắc' };
}

export function formatEduPercent(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return '—';
  return Number.isInteger(rate) ? `${rate}%` : `${rate.toFixed(1)}%`;
}

function calcRate(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Hợp nhất danh sách nhân sự từ CMS (tự động nạp sẵn theo phạm vi lọc) và các bản ghi phân công thủ công
 * thành bảng Sheet 1: Quản lý theo tiến độ 12 Giai đoạn (GĐ 1–12).
 */
export function buildLmsManagementRows(params: {
  viewer: UserAccount | null;
  cmsProfiles: EduCmsProfile[];
  assignments: EduTopicAssignment[];
  topics?: EduWeeklyTopic[];
  filters?: LmsManagementFilters;
}): LmsManagementRow[] {
  const { viewer, cmsProfiles, assignments, topics = [], filters = {} } = params;
  if (!viewer) return [];

  const stageFilter = filters.stageFilter || 'ALL';
  const weekFilter = filters.weekFilter || 'ALL';
  const topicIdFilter = filters.topicIdFilter || 'ALL';
  const companyFilter = filters.companyFilter || 'ALL';
  const areaFilter = filters.areaFilter || 'ALL';
  const levelFilter = filters.levelFilter || 'ALL';
  const searchQuery = normalizeEduText(filters.searchQuery);

  const selectedTopic =
    topicIdFilter !== 'ALL' ? topics.find((t) => t.id === topicIdFilter) || null : null;

  const matchesOrgAndLevel = (item: {
    companyCode?: string;
    areaCode?: string;
    level: EduTrack;
    name: string;
  }): boolean => {
    if (companyFilter !== 'ALL' && normalizeOrgCode(item.companyCode) !== normalizeOrgCode(companyFilter)) {
      return false;
    }
    if (areaFilter !== 'ALL' && normalizeOrgCode(item.areaCode) !== normalizeOrgCode(areaFilter)) {
      return false;
    }
    if (levelFilter !== 'ALL' && item.level !== levelFilter) {
      return false;
    }
    if (selectedTopic) {
      if (selectedTopic.track !== item.level) return false;
      if (
        selectedTopic.companyCode !== 'ALL' &&
        normalizeOrgCode(selectedTopic.companyCode) !== normalizeOrgCode(item.companyCode)
      ) {
        return false;
      }
      if (
        selectedTopic.areaCode !== 'ALL' &&
        normalizeOrgCode(selectedTopic.areaCode) !== normalizeOrgCode(item.areaCode)
      ) {
        return false;
      }
    }
    if (searchQuery) {
      const hay = `${item.name} ${item.companyCode || ''} ${item.areaCode || ''} ${
        EDU_TRACK_LABELS[item.level]
      }`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  };

  // 1. Lọc danh sách assignments LMS theo quyền + bộ lọc tổ chức/tìm kiếm (bỏ qua bản ghi điểm danh CMS)
  const scopedAssignments = assignments.filter((a) => {
    if ((a.topicId || '').startsWith('cms_')) return false;
    if (
      !canViewEduRecord(viewer, {
        companyCode: a.companyCode,
        areaCode: a.areaCode,
        assignedByUid: a.assignedByUid,
        memberId: a.memberId,
      })
    ) {
      return false;
    }
    if (topicIdFilter !== 'ALL' && a.topicId !== topicIdFilter) return false;
    if (weekFilter !== 'ALL' && a.weekLabel !== weekFilter) return false;
    return matchesOrgAndLevel({
      companyCode: a.companyCode,
      areaCode: a.areaCode,
      level: a.track,
      name: a.studentName,
    });
  });

  // 2. Lọc danh sách CMS trong phạm vi xem & bộ lọc
  const scopedCms = cmsProfiles.filter((p) => {
    if (
      !canViewEduRecord(viewer, {
        companyCode: p.companyCode,
        areaCode: p.areaCode,
        ownerUid: p.ownerUid,
      })
    ) {
      return false;
    }
    return matchesOrgAndLevel({
      companyCode: p.companyCode,
      areaCode: p.areaCode,
      level: p.stage,
      name: p.fullName,
    });
  });

  const buildRowFromMatched = (
    sortedMatched: EduTopicAssignment[],
    fallbackProfile?: EduCmsProfile
  ): {
    stages: Record<LmsStageNumber, LmsStageState>;
    participatedStagesCount: number;
    completedStagesCount: number;
    participated: boolean;
    completed: boolean;
    primary?: EduTopicAssignment;
    note: string;
  } => {
    const stages = createEmptyLmsStages();

    for (const a of sortedMatched) {
      const stageNum = parseLmsStageNumber(a);
      if (stageNum !== null && !stages[stageNum].assignment) {
        const comp = isAssignmentCompleted(a);
        const part = comp || isAssignmentParticipated(a);
        stages[stageNum] = {
          participated: part,
          completed: comp,
          assignment: a,
        };
      }
    }

    let participatedStagesCount = 0;
    let completedStagesCount = 0;
    for (const n of LMS_STAGE_NUMBERS) {
      if (stages[n].participated) participatedStagesCount += 1;
      if (stages[n].completed) completedStagesCount += 1;
    }

    const activeStage = stageFilter !== 'ALL' ? stages[stageFilter] : null;
    const primary = activeStage?.assignment || sortedMatched[0];
    const participated = activeStage ? activeStage.participated : participatedStagesCount > 0;
    const completed = activeStage ? activeStage.completed : completedStagesCount === 12;

    const note =
      activeStage?.assignment?.note?.trim() ||
      sortedMatched.find((m) => Boolean(m.note?.trim()))?.note?.trim() ||
      fallbackProfile?.note?.trim() ||
      '';

    return {
      stages,
      participatedStagesCount,
      completedStagesCount,
      participated,
      completed,
      primary,
      note,
    };
  };

  const consumedAssignmentIds = new Set<string>();
  const rows: LmsManagementRow[] = [];

  // 3. Nạp sẵn toàn bộ nhân sự CMS và đối chiếu tiến độ 12 Giai đoạn
  for (const profile of scopedCms) {
    const pName = normalizeEduText(profile.fullName);
    const pArea = normalizeOrgCode(profile.areaCode);
    const pComp = normalizeOrgCode(profile.companyCode);

    const matched = scopedAssignments.filter((a) => {
      if (a.cmsProfileId && a.cmsProfileId === profile.id) return true;
      const sameName = normalizeEduText(a.studentName) === pName;
      const sameArea = normalizeOrgCode(a.areaCode) === pArea;
      const sameComp = !pComp || !a.companyCode || normalizeOrgCode(a.companyCode) === pComp;
      const sameLevel = a.track === profile.stage;
      return sameName && sameArea && sameComp && sameLevel;
    });

    matched.forEach((m) => consumedAssignmentIds.add(m.id));

    const sortedMatched = [...matched].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
    const computed = buildRowFromMatched(sortedMatched, profile);

    rows.push({
      rowKey: `cms_${profile.id}`,
      source: sortedMatched.length > 0 ? 'CMS_LINKED' : 'CMS_AUTO',
      name: profile.fullName,
      companyCode: profile.companyCode,
      areaCode: profile.areaCode,
      level: sortedMatched[0]?.track || profile.stage,
      participated: computed.participated,
      completed: computed.completed,
      stages: computed.stages,
      participatedStagesCount: computed.participatedStagesCount,
      completedStagesCount: computed.completedStagesCount,
      cmsProfileId: profile.id,
      assignment: computed.primary,
      allAssignments: sortedMatched,
      note: computed.note,
    });
  }

  // 4. Các dòng thêm thủ công (chưa có trong CMS) -> gộp theo người + KV + Level
  const manualGroups = new Map<string, EduTopicAssignment[]>();
  for (const a of scopedAssignments) {
    if (consumedAssignmentIds.has(a.id)) continue;
    const key = `${normalizeOrgCode(a.companyCode)}|${normalizeOrgCode(a.areaCode)}|${a.track}|${normalizeEduText(
      a.studentName
    )}`;
    const list = manualGroups.get(key) || [];
    list.push(a);
    manualGroups.set(key, list);
  }

  manualGroups.forEach((group, key) => {
    const sorted = [...group].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const newest = sorted[0];
    const computed = buildRowFromMatched(sorted);

    rows.push({
      rowKey: `manual_${key}`,
      source: 'MANUAL',
      name: newest.studentName,
      companyCode: newest.companyCode,
      areaCode: newest.areaCode,
      level: newest.track,
      participated: computed.participated,
      completed: computed.completed,
      stages: computed.stages,
      participatedStagesCount: computed.participatedStagesCount,
      completedStagesCount: computed.completedStagesCount,
      cmsProfileId: newest.cmsProfileId,
      assignment: computed.primary,
      allAssignments: sorted,
      note: computed.note,
    });
  });

  // 5. Sắp xếp: Level (TĐM -> TĐ1 -> TĐ2 -> NGV) -> Sion -> KV -> Họ tên
  const levelRank = (lv: EduTrack): number => {
    const idx = EDU_TRACK_ORDER.indexOf(lv);
    return idx >= 0 ? idx : 99;
  };

  rows.sort((a, b) => {
    const lr = levelRank(a.level) - levelRank(b.level);
    if (lr !== 0) return lr;
    const compCmp = (a.companyCode || '').localeCompare(b.companyCode || '', 'vi');
    if (compCmp !== 0) return compCmp;
    const areaCmp = (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true });
    if (areaCmp !== 0) return areaCmp;
    return a.name.localeCompare(b.name, 'vi');
  });

  return rows;
}

function summarizeStageMetrics(
  subset: LmsManagementRow[],
  stageFilter: 'ALL' | LmsStageNumber
): {
  totalCount: number;
  stageSlotsCount: number;
  participatedCount: number;
  completedCount: number;
  participatedRate: number | null;
  completedRate: number | null;
} {
  const totalCount = subset.length;
  if (stageFilter === 'ALL') {
    const stageSlotsCount = totalCount * 12;
    const participatedCount = subset.reduce((sum, r) => sum + r.participatedStagesCount, 0);
    const completedCount = subset.reduce((sum, r) => sum + r.completedStagesCount, 0);
    return {
      totalCount,
      stageSlotsCount,
      participatedCount,
      completedCount,
      participatedRate: calcRate(participatedCount, stageSlotsCount),
      completedRate: calcRate(completedCount, stageSlotsCount),
    };
  }

  const stageSlotsCount = totalCount;
  const participatedCount = subset.filter((r) => Boolean(r.stages[stageFilter]?.participated)).length;
  const completedCount = subset.filter((r) => Boolean(r.stages[stageFilter]?.completed)).length;
  return {
    totalCount,
    stageSlotsCount,
    participatedCount,
    completedCount,
    participatedRate: calcRate(participatedCount, stageSlotsCount),
    completedRate: calcRate(completedCount, stageSlotsCount),
  };
}

/**
 * Tính bảng Sheet 2: Phân tích theo 4 Level (TĐM, TĐ1, TĐ2, NGV) + Tổng cộng
 * Chấm 2 cột Đánh giá riêng cho Tham gia (%) và Hoàn thành (%) theo 12 Giai đoạn hoặc 1 GĐ đang lọc.
 */
export function buildLmsAnalyticsSummary(
  rows: LmsManagementRow[],
  stageFilter: 'ALL' | LmsStageNumber = 'ALL'
): {
  levelRows: LmsLevelAnalyticsRow[];
  totalRow: LmsLevelAnalyticsRow;
} {
  const levelRows: LmsLevelAnalyticsRow[] = EDU_TRACK_ORDER.map((lv) => {
    const subset = rows.filter((r) => r.level === lv);
    const m = summarizeStageMetrics(subset, stageFilter);

    return {
      level: lv,
      label: EDU_TRACK_LABELS[lv],
      totalCount: m.totalCount,
      stageSlotsCount: m.stageSlotsCount,
      participatedCount: m.participatedCount,
      participatedRate: m.participatedRate,
      participatedRating: getEduRating(m.participatedRate),
      completedCount: m.completedCount,
      completedRate: m.completedRate,
      completedRating: getEduRating(m.completedRate),
    };
  });

  const totalM = summarizeStageMetrics(rows, stageFilter);
  const totalRow: LmsLevelAnalyticsRow = {
    level: 'TOTAL',
    label: 'Tổng cộng',
    totalCount: totalM.totalCount,
    stageSlotsCount: totalM.stageSlotsCount,
    participatedCount: totalM.participatedCount,
    participatedRate: totalM.participatedRate,
    participatedRating: getEduRating(totalM.participatedRate),
    completedCount: totalM.completedCount,
    completedRate: totalM.completedRate,
    completedRating: getEduRating(totalM.completedRate),
  };

  return { levelRows, totalRow };
}

/**
 * Bảng phân tích bổ sung theo từng Khu vực (KV) trong phạm vi đang lọc.
 */
export function buildLmsAreaAnalytics(
  rows: LmsManagementRow[],
  stageFilter: 'ALL' | LmsStageNumber = 'ALL'
): LmsAreaAnalyticsRow[] {
  const map = new Map<string, { companyCode: string; areaCode: string; items: LmsManagementRow[] }>();
  for (const r of rows) {
    const comp = r.companyCode || '—';
    const area = r.areaCode || '—';
    const key = `${normalizeOrgCode(comp)}|${normalizeOrgCode(area)}`;
    const bucket = map.get(key) || { companyCode: comp, areaCode: area, items: [] };
    bucket.items.push(r);
    map.set(key, bucket);
  }

  const result: LmsAreaAnalyticsRow[] = [];
  map.forEach(({ companyCode, areaCode, items }) => {
    const m = summarizeStageMetrics(items, stageFilter);

    result.push({
      companyCode,
      areaCode,
      totalCount: m.totalCount,
      stageSlotsCount: m.stageSlotsCount,
      participatedCount: m.participatedCount,
      participatedRate: m.participatedRate,
      participatedRating: getEduRating(m.participatedRate),
      completedCount: m.completedCount,
      completedRate: m.completedRate,
      completedRating: getEduRating(m.completedRate),
    });
  });

  return result.sort((a, b) => {
    const compCmp = a.companyCode.localeCompare(b.companyCode, 'vi');
    if (compCmp !== 0) return compCmp;
    return a.areaCode.localeCompare(b.areaCode, 'vi', { numeric: true });
  });
}
