import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  Lock,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  Company,
  EDU_TRACK_LABELS,
  EDU_TRACK_ORDER,
  EduCmsProfile,
  EduCurriculumTemplate,
  EduTopicAssignment,
  EduTrack,
  EduWeeklyTopic,
  Member,
  UserAccount,
} from '../types/edulms';
import { CustomSelect } from './CustomSelect';
import {
  canModifyEduRecord,
  canViewMemberDetail,
  getScopedAreaOptions,
  getScopedCompanyOptions,
  isAdminRole,
  normalizeOrgCode,
} from '../utils/rbac';
import {
  EduRatingResult,
  EduRatingTier,
  LMS_STAGE_NUMBERS,
  LmsManagementRow,
  LmsStageNumber,
  buildLmsAnalyticsSummary,
  buildLmsAreaAnalytics,
  buildLmsManagementRows,
  deriveAssignmentStatus,
  formatEduPercent,
  getLmsStageTopicId,
  getLmsStageWeekLabel,
  normalizeEduText,
} from '../utils/eduAnalytics';

interface EduLmsPageProps {
  currentUser: UserAccount | null;
  topics: EduWeeklyTopic[];
  assignments: EduTopicAssignment[];
  cmsProfiles?: EduCmsProfile[];
  curriculumTemplates?: EduCurriculumTemplate[];
  companies: Company[];
  areas: Area[];
  members: Member[];
  isLoading: boolean;
  onSaveTopic: (topic: Omit<EduWeeklyTopic, 'id'>, existingId?: string) => Promise<void>;
  onDeleteTopic: (topicId: string) => Promise<void>;
  onSaveAssignment: (
    assignment: Omit<EduTopicAssignment, 'id'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteAssignment: (assignmentId: string) => Promise<void>;
  onSaveCmsProfile?: (profile: Omit<EduCmsProfile, 'id'>, existingId?: string) => Promise<void>;
  onSaveCurriculumTemplate?: (
    template: Omit<EduCurriculumTemplate, 'id'>,
    existingId?: string
  ) => Promise<void>;
  onNavigateToCmsTemplates?: () => void;
  onOpenAuthModal: () => void;
  onShowNotification: (msg: string) => void;
}

type LmsWorkspaceTab = 'MANAGEMENT' | 'ANALYTICS';

type StageDraftMap = Record<LmsStageNumber, { participated: boolean; completed: boolean }>;

const createInitialStageDraft = (): StageDraftMap => ({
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
});

const RATING_BADGE_STYLES: Record<EduRatingTier, string> = {
  CHUA_CO:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  YEU:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
  TRUNG_BINH:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  KHA:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
  TOT:
    'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
  XUAT_SAC:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  SIEU_XUAT_SAC:
    'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
};

const RATING_TEXT_STYLES: Record<EduRatingTier, string> = {
  CHUA_CO: 'text-slate-500 dark:text-slate-400',
  YEU: 'text-rose-600 dark:text-rose-400',
  TRUNG_BINH: 'text-amber-700 dark:text-amber-400',
  KHA: 'text-sky-700 dark:text-sky-300',
  TOT: 'text-teal-700 dark:text-teal-300',
  XUAT_SAC: 'text-emerald-700 dark:text-emerald-300',
  SIEU_XUAT_SAC: 'text-indigo-700 dark:text-indigo-300',
};

const LEVEL_BADGE_STYLES: Record<EduTrack, string> = {
  TD_MOI:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
  TD_I:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
  TD_II:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
  NGV:
    'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
};

const LEVEL_TEXT_STYLES: Record<EduTrack, string> = {
  TD_MOI: 'text-sky-700 dark:text-sky-300',
  TD_I: 'text-emerald-700 dark:text-emerald-300',
  TD_II: 'text-amber-700 dark:text-amber-300',
  NGV: 'text-indigo-700 dark:text-indigo-300',
};

const RatingBadge: React.FC<{ rating: EduRatingResult }> = ({ rating }) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border whitespace-nowrap ${
      RATING_BADGE_STYLES[rating.tier]
    }`}
  >
    {rating.label}
  </span>
);

const AREA_BADGE_PALETTE = [
  'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70',
  'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  'bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/70',
  'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
  'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
];

function getAreaBadgeClass(areaCode: string): string {
  const clean = (areaCode || '').trim();
  if (!clean) {
    return 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return AREA_BADGE_PALETTE[hash % AREA_BADGE_PALETTE.length];
}

const LEVEL_CELL_STYLES: Record<EduTrack, string> = {
  TD_MOI:
    'bg-amber-50/90 text-amber-800 border-amber-200/90 hover:bg-amber-100/80 dark:bg-amber-950/45 dark:text-amber-200 dark:border-amber-800/70 dark:hover:bg-amber-900/60',
  TD_I:
    'bg-sky-50/90 text-sky-800 border-sky-200/90 hover:bg-sky-100/80 dark:bg-sky-950/45 dark:text-sky-200 dark:border-sky-800/70 dark:hover:bg-sky-900/60',
  TD_II:
    'bg-emerald-50/90 text-emerald-800 border-emerald-200/90 hover:bg-emerald-100/80 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70 dark:hover:bg-emerald-900/60',
  NGV:
    'bg-indigo-50/90 text-indigo-800 border-indigo-200/90 hover:bg-indigo-100/80 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/70 dark:hover:bg-indigo-900/60',
};

const STAGE_CELL_STYLES: Record<LmsStageNumber, string> = {
  1: 'bg-emerald-50 text-emerald-800 border-emerald-200/80 hover:bg-emerald-100/75 dark:bg-emerald-950/45 dark:text-emerald-200 dark:border-emerald-800/70',
  2: 'bg-sky-50 text-sky-800 border-sky-200/80 hover:bg-sky-100/75 dark:bg-sky-950/45 dark:text-sky-200 dark:border-sky-800/70',
  3: 'bg-violet-50 text-violet-800 border-violet-200/80 hover:bg-violet-100/75 dark:bg-violet-950/45 dark:text-violet-200 dark:border-violet-800/70',
  4: 'bg-amber-50 text-amber-800 border-amber-200/80 hover:bg-amber-100/75 dark:bg-amber-950/45 dark:text-amber-200 dark:border-amber-800/70',
  5: 'bg-teal-50 text-teal-800 border-teal-200/80 hover:bg-teal-100/75 dark:bg-teal-950/45 dark:text-teal-200 dark:border-teal-800/70',
  6: 'bg-indigo-50 text-indigo-800 border-indigo-200/80 hover:bg-indigo-100/75 dark:bg-indigo-950/45 dark:text-indigo-200 dark:border-indigo-800/70',
  7: 'bg-cyan-50 text-cyan-800 border-cyan-200/80 hover:bg-cyan-100/75 dark:bg-cyan-950/45 dark:text-cyan-200 dark:border-cyan-800/70',
  8: 'bg-rose-50 text-rose-800 border-rose-200/80 hover:bg-rose-100/75 dark:bg-rose-950/45 dark:text-rose-200 dark:border-rose-800/70',
  9: 'bg-lime-50 text-lime-800 border-lime-200/80 hover:bg-lime-100/75 dark:bg-lime-950/45 dark:text-lime-200 dark:border-lime-800/70',
  10: 'bg-blue-50 text-blue-800 border-blue-200/80 hover:bg-blue-100/75 dark:bg-blue-950/45 dark:text-blue-200 dark:border-blue-800/70',
  11: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200/80 hover:bg-fuchsia-100/75 dark:bg-fuchsia-950/45 dark:text-fuchsia-200 dark:border-fuchsia-800/70',
  12: 'bg-orange-50 text-orange-800 border-orange-200/80 hover:bg-orange-100/75 dark:bg-orange-950/45 dark:text-orange-200 dark:border-orange-800/70',
};

function getDefaultRowStage(row: LmsManagementRow): LmsStageNumber {
  for (let i = LMS_STAGE_NUMBERS.length - 1; i >= 0; i -= 1) {
    const n = LMS_STAGE_NUMBERS[i];
    if (row.stages[n]?.completed || row.stages[n]?.participated) {
      return n;
    }
  }
  return 1;
}

export const EduLmsPage: React.FC<EduLmsPageProps> = ({
  currentUser,
  assignments,
  cmsProfiles = [],
  companies,
  areas,
  members,
  isLoading,
  onSaveAssignment,
  onDeleteAssignment,
  onSaveCmsProfile,
  onOpenAuthModal,
  onShowNotification,
}) => {
  const isAdmin = isAdminRole(currentUser?.role);

  // Workspace tabs: Sheet 1 (MANAGEMENT), Sheet 2 (ANALYTICS)
  const [workspaceTab, setWorkspaceTab] = useState<LmsWorkspaceTab>('MANAGEMENT');

  // Shared filters for Sheet 1 & Sheet 2
  const [sheetStageFilter, setSheetStageFilter] = useState<'ALL' | LmsStageNumber>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [areaFilter, setAreaFilter] = useState<string>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | EduTrack>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [savingRowKeys, setSavingRowKeys] = useState<Record<string, boolean>>({});
  const [rowStageSelection, setRowStageSelection] = useState<Record<string, LmsStageNumber>>({});
  const [openLevelMenuRowKey, setOpenLevelMenuRowKey] = useState<string | null>(null);
  const [openStageMenuRowKey, setOpenStageMenuRowKey] = useState<string | null>(null);
  const [mobileActionRow, setMobileActionRow] = useState<LmsManagementRow | null>(null);

  useEffect(() => {
    setRowStageSelection({});
  }, [sheetStageFilter]);

  useEffect(() => {
    if (!openLevelMenuRowKey && !openStageMenuRowKey) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.('[data-lms-popover]')) {
        setOpenLevelMenuRowKey(null);
        setOpenStageMenuRowKey(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openLevelMenuRowKey, openStageMenuRowKey]);

  // Sheet 2 (Phân tích) streamlined view controls
  const [analyticsViewMode, setAnalyticsViewMode] = useState<'LEVEL' | 'AREA'>('LEVEL');
  const [analyticsMobileLayout, setAnalyticsMobileLayout] = useState<
    'AUTO' | 'GRID' | 'COLLAPSIBLE'
  >('AUTO');
  const [expandedAnalyticsRowKeys, setExpandedAnalyticsRowKeys] = useState<
    Record<string, boolean>
  >({});
  const [showAllAreasMobile, setShowAllAreasMobile] = useState(false);
  const [areaSortBy, setAreaSortBy] = useState<'WEAKEST' | 'NAME'>('WEAKEST');
  const [showRatingLegend, setShowRatingLegend] = useState(false);

  // Manual Row / Edit Modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<LmsManagementRow | null>(null);
  const [aCompanyCode, setACompanyCode] = useState<string>(
    currentUser?.companyCode || companies[0]?.code || ''
  );
  const [aAreaCode, setAAreaCode] = useState<string>(
    currentUser?.areaCode || areas[0]?.code || ''
  );
  const [aMemberId, setAMemberId] = useState<string>('');
  const [aCmsProfileId, setACmsProfileId] = useState<string>('');
  const [aStudentName, setAStudentName] = useState<string>('');
  const [aLevel, setALevel] = useState<EduTrack>('TD_MOI');
  const [aStage, setAStage] = useState<LmsStageNumber>(1);
  const [aParticipated, setAParticipated] = useState<boolean>(true);
  const [aCompleted, setACompleted] = useState<boolean>(false);
  const [aStagesDraft, setAStagesDraft] = useState<StageDraftMap>(createInitialStageDraft);
  const [aNote, setANote] = useState<string>('');
  const [isSavingAssign, setIsSavingAssign] = useState(false);

  // Multi-select Thành viên KV & Đồng bộ sang CMS
  const [modalEntryMode, setModalEntryMode] = useState<'MULTI' | 'SINGLE'>('MULTI');
  const [memberSearchQuery, setMemberSearchQuery] = useState<string>('');
  const [selectedMembersMap, setSelectedMembersMap] = useState<Record<string, EduTrack>>({});
  const [syncToCmsOnAdd, setSyncToCmsOnAdd] = useState<boolean>(true);

  // Tick nhanh theo KV & GĐ đang lọc
  const [bulkTickConfirm, setBulkTickConfirm] = useState<{
    field: 'participated' | 'completed';
    stageNum: LmsStageNumber;
    areaLabel: string;
    targetRows: LmsManagementRow[];
  } | null>(null);
  const [isBulkTicking, setIsBulkTicking] = useState(false);

  // In-app delete confirm modal
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const scopedCompanies = useMemo(
    () => getScopedCompanyOptions(currentUser, companies, members),
    [currentUser, companies, members]
  );

  const scopedAreasForFilter = useMemo(
    () =>
      getScopedAreaOptions(
        currentUser,
        areas,
        companyFilter === 'ALL' ? '' : companyFilter,
        members
      ),
    [currentUser, areas, companyFilter, members]
  );

  // Rows for Sheet 1 (Quản lý) and Sheet 2 (Phân tích)
  const managementRows = useMemo(
    () =>
      buildLmsManagementRows({
        viewer: currentUser,
        cmsProfiles,
        assignments,
        filters: {
          stageFilter: sheetStageFilter,
          companyFilter,
          areaFilter,
          levelFilter,
          searchQuery,
        },
      }),
    [currentUser, cmsProfiles, assignments, sheetStageFilter, companyFilter, areaFilter, levelFilter, searchQuery]
  );

  const analyticsSummary = useMemo(
    () => buildLmsAnalyticsSummary(managementRows, sheetStageFilter),
    [managementRows, sheetStageFilter]
  );

  const visibleLevelAnalyticsRows = useMemo(() => {
    if (levelFilter === 'ALL') return analyticsSummary.levelRows;
    return analyticsSummary.levelRows.filter((r) => r.level === levelFilter);
  }, [analyticsSummary.levelRows, levelFilter]);

  const areaAnalyticsRows = useMemo(
    () => buildLmsAreaAnalytics(managementRows, sheetStageFilter),
    [managementRows, sheetStageFilter]
  );

  const sortedAreaAnalyticsRows = useMemo(() => {
    if (areaSortBy === 'NAME') return areaAnalyticsRows;
    return [...areaAnalyticsRows].sort((a, b) => {
      const aRate = a.completedRate ?? 999;
      const bRate = b.completedRate ?? 999;
      if (aRate !== bRate) return aRate - bRate;
      const aPart = a.participatedRate ?? 999;
      const bPart = b.participatedRate ?? 999;
      if (aPart !== bPart) return aPart - bPart;
      return b.totalCount - a.totalCount;
    });
  }, [areaAnalyticsRows, areaSortBy]);

  const canModifyRow = (row: LmsManagementRow): boolean => {
    if (!currentUser) return false;
    if (isAdmin) return true;
    if (currentUser.role === 'MEMBER') {
      return Boolean(
        (row.assignment?.assignedByUid && row.assignment.assignedByUid === currentUser.id) ||
          (row.assignment?.memberId &&
            currentUser.memberId &&
            row.assignment.memberId === currentUser.memberId) ||
          (row.name.trim().toLowerCase() === currentUser.fullName.trim().toLowerCase() &&
            normalizeOrgCode(row.areaCode) === normalizeOrgCode(currentUser.areaCode))
      );
    }
    return canModifyEduRecord(currentUser, {
      companyCode: row.companyCode,
      areaCode: row.areaCode,
      assignedByUid: row.assignment?.assignedByUid,
      memberId: row.assignment?.memberId,
    });
  };

  const upsertStageAssignment = async (params: {
    stageNum: LmsStageNumber;
    companyCode: string;
    areaCode: string;
    studentName: string;
    level: EduTrack;
    participated: boolean;
    completed: boolean;
    note?: string;
    memberId?: string;
    cmsProfileId?: string;
    existing?: EduTopicAssignment | null;
  }) => {
    if (!currentUser) return;
    const {
      stageNum,
      companyCode,
      areaCode,
      studentName,
      level,
      participated: pRaw,
      completed: cRaw,
      note,
      memberId,
      cmsProfileId,
      existing,
    } = params;

    const nowIso = new Date().toISOString();
    const { participated, completed, status } = deriveAssignmentStatus(pRaw, cRaw);

    await onSaveAssignment(
      {
        topicId: getLmsStageTopicId(stageNum),
        track: level,
        weekLabel: getLmsStageWeekLabel(stageNum),
        topicTitle: `Giai đoạn ${stageNum}`,
        companyCode,
        areaCode: areaCode.trim(),
        memberId: memberId || existing?.memberId || undefined,
        cmsProfileId: cmsProfileId || existing?.cmsProfileId,
        studentName: studentName.trim(),
        assignedByUid: existing?.assignedByUid || currentUser.id,
        assignedByName: existing?.assignedByName || currentUser.fullName,
        status,
        participated,
        completed,
        note: (note !== undefined ? note : existing?.note || '').trim(),
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      },
      existing?.id
    );
  };

  const handleToggleRowStage = async (
    row: LmsManagementRow,
    stageNum: LmsStageNumber,
    field: 'participated' | 'completed'
  ) => {
    if (!currentUser || !canModifyRow(row)) {
      onShowNotification('Bạn không có quyền cập nhật trạng thái cho nhân sự này.');
      return;
    }
    const lockKey = `${row.rowKey}_gd${stageNum}`;
    if (savingRowKeys[lockKey]) return;

    const curState = row.stages[stageNum] || { participated: false, completed: false };
    const nextParticipatedRaw =
      field === 'participated'
        ? !curState.participated
        : !curState.completed
        ? true
        : curState.participated;
    const nextCompletedRaw =
      field === 'completed'
        ? !curState.completed
        : !nextParticipatedRaw
        ? false
        : curState.completed;

    setSavingRowKeys((prev) => ({ ...prev, [lockKey]: true }));
    try {
      const existing = curState.assignment;
      const resolvedCompany =
        existing?.companyCode || row.companyCode || currentUser.companyCode || 'HT';
      const resolvedArea =
        existing?.areaCode || row.areaCode || currentUser.areaCode || 'Chung';

      await upsertStageAssignment({
        stageNum,
        companyCode: resolvedCompany,
        areaCode: resolvedArea,
        studentName: existing?.studentName || row.name,
        level: row.level,
        participated: nextParticipatedRaw,
        completed: nextCompletedRaw,
        note: existing?.note ?? row.note ?? '',
        memberId:
          existing?.memberId ||
          row.assignment?.memberId ||
          (currentUser.role === 'MEMBER' ? currentUser.memberId || `m-${currentUser.id}` : undefined),
        cmsProfileId: existing?.cmsProfileId || row.cmsProfileId,
        existing,
      });
    } catch (err: any) {
      onShowNotification(`Lỗi lưu dấu tích GĐ ${stageNum}: ${err?.message || 'Vui lòng thử lại'}`);
    } finally {
      setSavingRowKeys((prev) => {
        const next = { ...prev };
        delete next[lockKey];
        return next;
      });
    }
  };

  const handleChangeRowLevel = async (row: LmsManagementRow, nextLevel: EduTrack) => {
    setOpenLevelMenuRowKey(null);
    if (!currentUser || !canModifyRow(row) || row.level === nextLevel) return;
    const lockKey = `${row.rowKey}_level`;
    if (savingRowKeys[lockKey]) return;

    setSavingRowKeys((prev) => ({ ...prev, [lockKey]: true }));
    try {
      const tasks: Promise<void>[] = [];
      const nowIso = new Date().toISOString();

      if (row.cmsProfileId && onSaveCmsProfile && currentUser.role !== 'MEMBER') {
        const linkedCms = cmsProfiles.find((p) => p.id === row.cmsProfileId);
        if (linkedCms && linkedCms.stage !== nextLevel && canModifyEduRecord(currentUser, linkedCms)) {
          tasks.push(
            onSaveCmsProfile(
              {
                fullName: linkedCms.fullName,
                companyCode: linkedCms.companyCode,
                areaCode: linkedCms.areaCode,
                stage: nextLevel,
                ngvName: nextLevel === 'NGV' ? linkedCms.fullName : linkedCms.ngvName || '',
                specialty: linkedCms.specialty || '',
                currentTopicId: linkedCms.currentTopicId,
                currentTopicTitle: linkedCms.currentTopicTitle,
                note: linkedCms.note || '',
                ownerUid: linkedCms.ownerUid,
                updatedBy: currentUser.fullName.slice(0, 100),
                createdAt: linkedCms.createdAt,
                updatedAt: nowIso,
              },
              linkedCms.id
            )
          );
        }
      }

      row.allAssignments.forEach((a) => {
        if (a.track !== nextLevel) {
          tasks.push(
            onSaveAssignment(
              {
                topicId: a.topicId,
                track: nextLevel,
                weekLabel: a.weekLabel,
                topicTitle: a.topicTitle,
                companyCode: a.companyCode,
                areaCode: a.areaCode,
                memberId: a.memberId,
                cmsProfileId: a.cmsProfileId,
                studentName: a.studentName,
                assignedByUid: a.assignedByUid,
                assignedByName: a.assignedByName,
                status: a.status,
                participated: a.participated,
                completed: a.completed,
                note: a.note || '',
                createdAt: a.createdAt,
                updatedAt: nowIso,
              },
              a.id
            )
          );
        }
      });

      await Promise.all(tasks);
      onShowNotification(`Đã đổi Level "${row.name}" sang ${EDU_TRACK_LABELS[nextLevel]}.`);
    } catch (err: any) {
      onShowNotification(`Lỗi đổi Level: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setSavingRowKeys((prev) => {
        const next = { ...prev };
        delete next[lockKey];
        return next;
      });
    }
  };

  const handleDeleteRowRecords = async (row: LmsManagementRow) => {
    const targetStageAssign =
      sheetStageFilter !== 'ALL' ? row.stages[sheetStageFilter]?.assignment : undefined;
    const targets = targetStageAssign ? [targetStageAssign] : row.allAssignments;
    if (targets.length === 0) return;
    await Promise.all(targets.map((a) => onDeleteAssignment(a.id)));
  };

  const openManualModal = (options?: { row?: LmsManagementRow }) => {
    const row = options?.row || null;
    setEditingRow(row);

    if (row) {
      setACompanyCode(row.companyCode || currentUser?.companyCode || companies[0]?.code || '');
      setAAreaCode(row.areaCode || currentUser?.areaCode || areas[0]?.code || '');
      setAMemberId(row.assignment?.memberId || '');
      setACmsProfileId(row.cmsProfileId || '');
      setAStudentName(row.name);
      setALevel(row.level);
      setAStage(sheetStageFilter !== 'ALL' ? sheetStageFilter : 1);
      const draft = createInitialStageDraft();
      for (const n of LMS_STAGE_NUMBERS) {
        draft[n] = {
          participated: row.stages[n]?.participated || false,
          completed: row.stages[n]?.completed || false,
        };
      }
      setAStagesDraft(draft);
      setANote(row.note || '');
      setModalEntryMode('SINGLE');
    } else {
      const isMemberOnly = currentUser?.role === 'MEMBER';
      const defComp = isMemberOnly
        ? currentUser.companyCode
        : companyFilter !== 'ALL'
        ? companyFilter
        : currentUser?.companyCode || scopedCompanies[0]?.code || companies[0]?.code || '';
      const defArea = isMemberOnly
        ? currentUser.areaCode
        : areaFilter !== 'ALL'
        ? areaFilter
        : currentUser?.areaCode ||
          areas.find((a) => a.companyCode === defComp)?.code ||
          areas[0]?.code ||
          '';
      setACompanyCode(defComp);
      setAAreaCode(defArea);
      setAMemberId(isMemberOnly ? currentUser.memberId || `m-${currentUser.id}` : '');
      setACmsProfileId('');
      setAStudentName(isMemberOnly ? currentUser.fullName : '');
      setALevel(levelFilter !== 'ALL' ? levelFilter : 'TD_MOI');
      setAStage(sheetStageFilter !== 'ALL' ? sheetStageFilter : 1);
      setAParticipated(true);
      setACompleted(false);
      setAStagesDraft(createInitialStageDraft());
      setANote('');
      setModalEntryMode(isMemberOnly ? 'SINGLE' : 'MULTI');
    }
    setMemberSearchQuery('');
    setSelectedMembersMap({});
    setSyncToCmsOnAdd(true);
    setIsManualModalOpen(true);
  };

  const syncMissingToCmsIfEnabled = async (
    items: Array<{
      fullName: string;
      companyCode: string;
      areaCode: string;
      level: EduTrack;
      note?: string;
    }>
  ): Promise<number> => {
    if (!syncToCmsOnAdd || !onSaveCmsProfile || !currentUser || currentUser.role === 'MEMBER') {
      return 0;
    }
    const existingKeys = new Set(
      cmsProfiles.map(
        (p) =>
          `${normalizeOrgCode(p.companyCode)}|${normalizeOrgCode(p.areaCode)}|${normalizeEduText(
            p.fullName
          )}`
      )
    );
    const toCreate = items.filter((item) => {
      const k = `${normalizeOrgCode(item.companyCode)}|${normalizeOrgCode(
        item.areaCode
      )}|${normalizeEduText(item.fullName)}`;
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });
    if (toCreate.length === 0) return 0;

    const nowIso = new Date().toISOString();
    await Promise.all(
      toCreate.map((item) =>
        onSaveCmsProfile({
          fullName: item.fullName.trim(),
          companyCode: item.companyCode,
          areaCode: item.areaCode.trim(),
          stage: item.level,
          ngvName: '',
          specialty: '',
          note: (item.note || '').trim(),
          ownerUid: currentUser.id,
          updatedBy: currentUser.fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
      )
    );
    return toCreate.length;
  };

  const handleSaveManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    // 1. Chỉnh sửa dòng hiện có (12 giai đoạn + thông tin cơ bản + ghi chú)
    if (editingRow) {
      if (!aAreaCode.trim() || !aStudentName.trim()) {
        onShowNotification('Vui lòng nhập đầy đủ Khu vực (KV) và Họ tên (Name).');
        return;
      }
      setIsSavingAssign(true);
      try {
        const trimmedNote = aNote.trim();
        const metadataChanged =
          aStudentName.trim() !== editingRow.name ||
          aCompanyCode !== editingRow.companyCode ||
          aAreaCode.trim() !== editingRow.areaCode ||
          aLevel !== editingRow.level;

        const savePromises: Promise<void>[] = [];
        let savedAnyNoteAnchor = false;

        for (const n of LMS_STAGE_NUMBERS) {
          const orig = editingRow.stages[n];
          const draft = aStagesDraft[n];
          const stateChanged =
            draft.participated !== orig.participated || draft.completed !== orig.completed;
          const existing = orig.assignment;

          if (stateChanged || (existing && (metadataChanged || trimmedNote !== (existing.note || '').trim()))) {
            savedAnyNoteAnchor = true;
            savePromises.push(
              upsertStageAssignment({
                stageNum: n,
                companyCode: aCompanyCode,
                areaCode: aAreaCode,
                studentName: aStudentName,
                level: aLevel,
                participated: draft.participated,
                completed: draft.completed,
                note: trimmedNote,
                memberId: aMemberId || existing?.memberId,
                cmsProfileId: aCmsProfileId || editingRow.cmsProfileId,
                existing,
              })
            );
          }
        }

        // Nếu chưa có bản ghi stage nào mà user nhập ghi chú hoặc đổi thông tin
        if (!savedAnyNoteAnchor && trimmedNote !== (editingRow.note || '').trim()) {
          const anchorStage: LmsStageNumber = sheetStageFilter !== 'ALL' ? sheetStageFilter : 1;
          const anchorState = aStagesDraft[anchorStage];
          savePromises.push(
            upsertStageAssignment({
              stageNum: anchorStage,
              companyCode: aCompanyCode,
              areaCode: aAreaCode,
              studentName: aStudentName,
              level: aLevel,
              participated: anchorState.participated,
              completed: anchorState.completed,
              note: trimmedNote,
              memberId: aMemberId || undefined,
              cmsProfileId: aCmsProfileId || editingRow.cmsProfileId,
              existing: editingRow.stages[anchorStage]?.assignment,
            })
          );
        }

        // Đồng bộ Level & Ghi chú sang CMS nếu có liên kết
        if (aCmsProfileId && onSaveCmsProfile && currentUser.role !== 'MEMBER') {
          const linkedCms = cmsProfiles.find((p) => p.id === aCmsProfileId);
          if (
            linkedCms &&
            (linkedCms.stage !== aLevel || trimmedNote !== (linkedCms.note || '').trim()) &&
            canModifyEduRecord(currentUser, linkedCms)
          ) {
            savePromises.push(
              onSaveCmsProfile(
                {
                  fullName: linkedCms.fullName,
                  companyCode: linkedCms.companyCode,
                  areaCode: linkedCms.areaCode,
                  stage: aLevel,
                  ngvName: linkedCms.ngvName,
                  specialty: linkedCms.specialty,
                  currentTopicId: linkedCms.currentTopicId,
                  currentTopicTitle: linkedCms.currentTopicTitle,
                  note: trimmedNote,
                  ownerUid: linkedCms.ownerUid,
                  updatedBy: currentUser.fullName,
                  createdAt: linkedCms.createdAt,
                  updatedAt: new Date().toISOString(),
                },
                linkedCms.id
              )
            );
          }
        }

        await Promise.all(savePromises);
        setIsManualModalOpen(false);
        setEditingRow(null);
        onShowNotification('Đã cập nhật tiến độ 12 GĐ & thông tin LMS!');
      } catch (err: any) {
        onShowNotification(`Lỗi lưu dữ liệu: ${err?.message || 'Thử lại sau'}`);
      } finally {
        setIsSavingAssign(false);
      }
      return;
    }

    // 2. Thêm hàng loạt nhiều thành viên đã tích
    if (modalEntryMode === 'MULTI' && currentUser.role !== 'MEMBER') {
      const selectedEntries = Object.entries(selectedMembersMap);
      if (selectedEntries.length === 0) {
        onShowNotification('Vui lòng tích chọn ít nhất 1 thành viên trong danh sách.');
        return;
      }
      setIsSavingAssign(true);
      try {
        const chosenMembers = selectedEntries
          .map(([id, lv]) => ({
            member: members.find((m) => m.id === id),
            level: lv,
          }))
          .filter((item): item is { member: Member; level: EduTrack } => Boolean(item.member));

        await Promise.all(
          chosenMembers.map(({ member, level }) =>
            upsertStageAssignment({
              stageNum: aStage,
              companyCode: aCompanyCode || member.companyCode,
              areaCode: aAreaCode || member.areaCode || 'Chung',
              studentName: member.fullName,
              level,
              participated: aParticipated,
              completed: aCompleted,
              note: aNote,
              memberId: member.id,
            })
          )
        );

        const cmsAddedCount = await syncMissingToCmsIfEnabled(
          chosenMembers.map(({ member, level }) => ({
            fullName: member.fullName,
            companyCode: aCompanyCode || member.companyCode,
            areaCode: aAreaCode || member.areaCode || 'Chung',
            level,
            note: aNote,
          }))
        );

        setIsManualModalOpen(false);
        setSelectedMembersMap({});
        onShowNotification(
          `Đã thêm ${chosenMembers.length} thành viên (${getLmsStageWeekLabel(aStage)})${
            cmsAddedCount > 0 ? ` & đồng bộ ${cmsAddedCount} hồ sơ sang CMS` : ''
          }!`
        );
      } catch (err: any) {
        onShowNotification(`Lỗi lưu hàng loạt: ${err?.message || 'Thử lại sau'}`);
      } finally {
        setIsSavingAssign(false);
      }
      return;
    }

    // 3. Nhập tay 1 dòng mới
    if (!aAreaCode.trim() || !aStudentName.trim()) {
      onShowNotification('Vui lòng nhập đầy đủ Khu vực (KV) và Họ tên (Name).');
      return;
    }

    setIsSavingAssign(true);
    try {
      await upsertStageAssignment({
        stageNum: aStage,
        companyCode: aCompanyCode,
        areaCode: aAreaCode,
        studentName: aStudentName,
        level: aLevel,
        participated: aParticipated,
        completed: aCompleted,
        note: aNote,
        memberId: aMemberId || undefined,
      });

      const cmsAddedCount = await syncMissingToCmsIfEnabled([
        {
          fullName: aStudentName,
          companyCode: aCompanyCode,
          areaCode: aAreaCode,
          level: aLevel,
          note: aNote,
        },
      ]);

      setIsManualModalOpen(false);
      onShowNotification(
        `Đã thêm dòng dữ liệu LMS mới (${getLmsStageWeekLabel(aStage)})${
          cmsAddedCount > 0 ? ' & đồng bộ sang CMS' : ''
        }!`
      );
    } catch (err: any) {
      onShowNotification(`Lỗi lưu dữ liệu: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setIsSavingAssign(false);
    }
  };

  const handleBulkTickConfirmSubmit = async () => {
    if (!bulkTickConfirm || !currentUser) return;
    const { field, stageNum, areaLabel, targetRows } = bulkTickConfirm;
    if (targetRows.length === 0) {
      setBulkTickConfirm(null);
      return;
    }
    setIsBulkTicking(true);
    try {
      await Promise.all(
        targetRows.map((row) => {
          const curStageState = row.stages[stageNum];
          const existing = curStageState?.assignment || null;
          return upsertStageAssignment({
            stageNum,
            companyCode:
              existing?.companyCode || row.companyCode || currentUser.companyCode || 'HT',
            areaCode: existing?.areaCode || row.areaCode || currentUser.areaCode || 'Chung',
            studentName: existing?.studentName || row.name,
            level: row.level,
            participated: true,
            completed: field === 'completed' ? true : Boolean(curStageState?.completed),
            note: existing?.note || row.note || '',
            memberId: existing?.memberId || row.assignment?.memberId,
            cmsProfileId: existing?.cmsProfileId || row.cmsProfileId,
            existing,
          });
        })
      );
      setBulkTickConfirm(null);
      onShowNotification(
        `Đã tick nhanh ${field === 'participated' ? 'Tham gia' : 'Hoàn thành'} ${getLmsStageWeekLabel(
          stageNum
        )} cho ${targetRows.length} nhân sự (${areaLabel})!`
      );
    } catch (err: any) {
      onShowNotification(`Lỗi tick nhanh hàng loạt: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setIsBulkTicking(false);
    }
  };

  const scopedCompanyOptionsForAssign = useMemo(
    () => getScopedCompanyOptions(currentUser, companies, members),
    [currentUser, companies, members]
  );

  const areaOptionsForAssign = useMemo(
    () => getScopedAreaOptions(currentUser, areas, aCompanyCode, members),
    [currentUser, areas, aCompanyCode, members]
  );

  const memberCandidatesForAssign = useMemo(
    () =>
      members
        .filter(
          (m) =>
            canViewMemberDetail(currentUser, m) &&
            (!aCompanyCode || normalizeOrgCode(m.companyCode) === normalizeOrgCode(aCompanyCode)) &&
            (!aAreaCode || normalizeOrgCode(m.areaCode) === normalizeOrgCode(aAreaCode))
        )
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi')),
    [members, currentUser, aCompanyCode, aAreaCode]
  );

  const existingKeysInModalScope = useMemo(() => {
    const keys = new Set<string>();
    const memberIds = new Set<string>();
    const existingLevelMap = new Map<string, EduTrack>();

    const allRows = buildLmsManagementRows({
      viewer: currentUser,
      cmsProfiles,
      assignments,
      filters: { stageFilter: 'ALL' },
    });
    allRows.forEach((r) => {
      const k = `${normalizeOrgCode(r.companyCode)}|${normalizeOrgCode(
        r.areaCode
      )}|${normalizeEduText(r.name)}`;
      keys.add(k);
      existingLevelMap.set(k, r.level);
      if (r.assignment?.memberId) memberIds.add(r.assignment.memberId);
    });
    return { keys, memberIds, existingLevelMap };
  }, [assignments, currentUser, cmsProfiles]);

  const filteredModalMemberCandidates = useMemo(() => {
    const q = normalizeEduText(memberSearchQuery);
    return memberCandidatesForAssign.filter((m) => {
      if (!q) return true;
      return (
        normalizeEduText(m.fullName).includes(q) ||
        normalizeEduText(m.unitCode).includes(q) ||
        normalizeEduText(m.departmentCode).includes(q)
      );
    });
  }, [memberCandidatesForAssign, memberSearchQuery]);

  // Kiểm tra bảng Sheet 1 có đang lọc trên 1 KV + 1 GĐ cụ thể để bật tick nhanh hàng loạt
  const areaFocusInfo = useMemo(() => {
    const distinctKeys = new Set<string>();
    managementRows.forEach((r) => {
      distinctKeys.add(`${normalizeOrgCode(r.companyCode)}|${normalizeOrgCode(r.areaCode)}`);
    });
    const isSingleAreaFocused =
      managementRows.length > 0 && (areaFilter !== 'ALL' || distinctKeys.size === 1);

    const firstRow = managementRows[0];
    const areaLabel =
      areaFilter !== 'ALL'
        ? `${companyFilter !== 'ALL' ? `${companyFilter} · ` : ''}KV ${areaFilter}`
        : firstRow
        ? `${firstRow.companyCode ? `${firstRow.companyCode} · ` : ''}KV ${firstRow.areaCode || '—'}`
        : 'KV đang lọc';

    const targetStage = sheetStageFilter !== 'ALL' ? sheetStageFilter : null;

    const editableUnparticipated = targetStage
      ? managementRows.filter((r) => canModifyRow(r) && !r.stages[targetStage]?.participated)
      : [];
    const editableUncompleted = targetStage
      ? managementRows.filter((r) => canModifyRow(r) && !r.stages[targetStage]?.completed)
      : [];

    return {
      isSingleAreaFocused,
      targetStage,
      areaLabel,
      editableUnparticipated,
      editableUncompleted,
    };
  }, [managementRows, areaFilter, companyFilter, sheetStageFilter, currentUser, isAdmin]);

  if (!currentUser) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 max-w-md mx-auto text-center shadow-sm border border-slate-200 dark:border-slate-800 my-10">
        <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8" />
        </div>
        <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">
          Đăng nhập để truy cập Edu LMS
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          Quản lý tiến độ tham gia &amp; hoàn thành 12 giai đoạn theo 4 cấp độ (TĐM, TĐ1, TĐ2, NTĐ) và xem bảng phân tích tỷ lệ đạt chuẩn.
        </p>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
        >
          Đăng nhập / Đăng ký ngay
        </button>
      </div>
    );
  }

  const stageStepPrev = () => {
    setSheetStageFilter((prev) => {
      if (prev === 'ALL') return 12;
      if (prev === 1) return 'ALL';
      return (prev - 1) as LmsStageNumber;
    });
  };

  const stageStepNext = () => {
    setSheetStageFilter((prev) => {
      if (prev === 'ALL') return 1;
      if (prev === 12) return 'ALL';
      return (prev + 1) as LmsStageNumber;
    });
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header & Workspace Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Edu LMS — Quản lý &amp; Phân tích (12 GĐ)</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Theo dõi 4 cấp độ <strong>TĐM</strong>, <strong>TĐ1</strong>, <strong>TĐ2</strong>,{' '}
              <strong>NTĐ</strong> qua <strong>12 giai đoạn (GĐ 1–12)</strong> · Nạp sẵn nhân sự CMS để tick nhanh.
            </p>
          </div>
        </div>

        {/* 2-Sheet Switcher: Quản lý | Phân tích */}
        <div className="grid grid-cols-2 gap-1 sm:gap-2 p-1 rounded-xl sm:rounded-2xl bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setWorkspaceTab('MANAGEMENT')}
            className={`h-9 sm:h-10 px-2 sm:px-4 rounded-lg sm:rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              workspaceTab === 'MANAGEMENT'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Sheet 1: Quản lý ({managementRows.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceTab('ANALYTICS')}
            className={`h-9 sm:h-10 px-2 sm:px-4 rounded-lg sm:rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              workspaceTab === 'ANALYTICS'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Sheet 2: Phân tích</span>
          </button>
        </div>

        {/* Shared Filter Bar for Sheet 1 & Sheet 2 */}
        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs">
          <div className="col-span-2 sm:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm Name, KV..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div className="col-span-1 sm:col-span-3 flex items-center gap-1">
            <button
              type="button"
              onClick={stageStepPrev}
              title="Giai đoạn trước"
              aria-label="Chuyển sang giai đoạn trước"
              className="w-8 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 min-w-0">
              <CustomSelect
                size="sm"
                value={String(sheetStageFilter)}
                onChange={(val) =>
                  setSheetStageFilter(val === 'ALL' ? 'ALL' : (Number(val) as LmsStageNumber))
                }
                options={[
                  { value: 'ALL', label: 'Tất cả 12 GĐ' },
                  ...LMS_STAGE_NUMBERS.map((n) => ({
                    value: String(n),
                    label: getLmsStageWeekLabel(n),
                  })),
                ]}
                ariaLabel="Chọn Giai đoạn"
              />
            </div>
            <button
              type="button"
              onClick={stageStepNext}
              title="Giai đoạn tiếp theo"
              aria-label="Chuyển sang giai đoạn tiếp theo"
              className="w-8 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="col-span-1 sm:col-span-2">
            <CustomSelect
              size="sm"
              value={levelFilter}
              onChange={(val) => setLevelFilter(val as 'ALL' | EduTrack)}
              options={[
                { value: 'ALL', label: 'Tất cả Level' },
                ...EDU_TRACK_ORDER.map((lv) => ({
                  value: lv,
                  label: EDU_TRACK_LABELS[lv],
                })),
              ]}
              ariaLabel="Lọc theo Level"
            />
          </div>

          <div className="col-span-1 sm:col-span-2">
            <CustomSelect
              size="sm"
              value={companyFilter}
              onChange={(val) => {
                setCompanyFilter(val);
                setAreaFilter('ALL');
              }}
              options={[
                { value: 'ALL', label: 'Tất cả Sion' },
                ...scopedCompanies.map((c) => ({
                  value: c.code,
                  label: c.name,
                  badge: c.code,
                })),
              ]}
              ariaLabel="Lọc theo Sion"
            />
          </div>

          <div className="col-span-1 sm:col-span-2">
            <CustomSelect
              size="sm"
              value={areaFilter}
              onChange={setAreaFilter}
              options={[
                { value: 'ALL', label: 'Tất cả KV' },
                ...scopedAreasForFilter.map((a) => ({
                  value: a.code,
                  label: `KV ${a.code}`,
                  badge: a.companyCode,
                })),
              ]}
              ariaLabel="Lọc theo Khu vực"
            />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: SHEET 1 - QUẢN LÝ (Bố cục 7 cột theo mẫu + Tiến độ TG & HT)    */}
      {/* ===================================================================== */}
      {workspaceTab === 'MANAGEMENT' && (
        <div className="space-y-3">
          {/* Compact Action Strip */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:px-4 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="font-bold text-slate-900 dark:text-white">
                {sheetStageFilter === 'ALL'
                  ? 'Tổng hợp 12 giai đoạn (GĐ 1–12)'
                  : getLmsStageWeekLabel(sheetStageFilter)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                SL:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {analyticsSummary.totalRow.totalCount}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                Bấm trực tiếp ô GĐ, Tham gia, Hoàn thành hoặc Level để cập nhật
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {currentUser.role !== 'MEMBER' && managementRows.length > 0 && (
                areaFocusInfo.isSingleAreaFocused && areaFocusInfo.targetStage ? (
                  <>
                    <button
                      type="button"
                      disabled={areaFocusInfo.editableUnparticipated.length === 0}
                      onClick={() =>
                        setBulkTickConfirm({
                          field: 'participated',
                          stageNum: areaFocusInfo.targetStage!,
                          areaLabel: areaFocusInfo.areaLabel,
                          targetRows: areaFocusInfo.editableUnparticipated,
                        })
                      }
                      className="px-3 h-9 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                      title={`Đánh dấu Tham gia ${getLmsStageWeekLabel(
                        areaFocusInfo.targetStage
                      )} cho ${areaFocusInfo.areaLabel}`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>
                        Tick TG GĐ {areaFocusInfo.targetStage} (
                        {areaFocusInfo.editableUnparticipated.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={areaFocusInfo.editableUncompleted.length === 0}
                      onClick={() =>
                        setBulkTickConfirm({
                          field: 'completed',
                          stageNum: areaFocusInfo.targetStage!,
                          areaLabel: areaFocusInfo.areaLabel,
                          targetRows: areaFocusInfo.editableUncompleted,
                        })
                      }
                      className="px-3 h-9 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                      title={`Đánh dấu Hoàn thành ${getLmsStageWeekLabel(
                        areaFocusInfo.targetStage
                      )} cho ${areaFocusInfo.areaLabel}`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        Tick HT GĐ {areaFocusInfo.targetStage} (
                        {areaFocusInfo.editableUncompleted.length})
                      </span>
                    </button>
                  </>
                ) : (
                  <span className="px-3 h-9 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 text-[11px] font-semibold inline-flex items-center whitespace-nowrap">
                    {!areaFocusInfo.isSingleAreaFocused
                      ? 'Chọn 1 KV để tick nhanh'
                      : 'Chọn 1 GĐ (1–12) để tick nhanh KV'}
                  </span>
                )
              )}

              <button
                type="button"
                onClick={() => openManualModal()}
                className="px-3.5 h-9 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {currentUser.role === 'MEMBER' ? 'Tự đăng ký' : 'Thêm thành viên'}
                </span>
              </button>
            </div>
          </div>

          {/* Main Spreadsheet Container */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
            {isLoading ? (
              <div className="p-4 space-y-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : managementRows.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-400 mx-auto" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    Chưa có nhân sự nào trong phạm vi đang lọc
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Danh sách tự động nạp nhân sự từ mục <strong>CMS</strong> theo bộ lọc Sion / Khu vực / Level, hoặc bạn có thể thêm thủ công từng dòng.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openManualModal()}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm dòng thủ công</span>
                </button>
              </div>
            ) : (
              <>
                {/* ========================================================= */}
                {/* MOBILE COMPACT 1-LINE TABLE (< md) — STICKY HEADER        */}
                {/* ========================================================= */}
                <div className="md:hidden">
                  <div className="sticky top-16 z-20 bg-white dark:bg-slate-900 shadow-xs border-b border-slate-200/80 dark:border-slate-800">
                    {/* Soft Dual Progress Header Bar */}
                    <div className="grid grid-cols-2 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-extrabold tabular-nums">
                      <div className="bg-blue-50/95 dark:bg-blue-950/60 px-2 py-1.5 text-center border-r border-slate-200/70 dark:border-slate-800">
                        <span className="text-blue-800 dark:text-blue-200">
                          Tham gia: {formatEduPercent(analyticsSummary.totalRow.participatedRate)}
                        </span>{' '}
                        <span className="text-[10px] font-semibold text-blue-600/90 dark:text-blue-300/85">
                          ({analyticsSummary.totalRow.participatedCount}/
                          {analyticsSummary.totalRow.stageSlotsCount})
                        </span>
                      </div>
                      <div className="bg-emerald-50/95 dark:bg-emerald-950/60 px-2 py-1.5 text-center">
                        <span className="text-emerald-800 dark:text-emerald-200">
                          Hoàn thành: {formatEduPercent(analyticsSummary.totalRow.completedRate)}
                        </span>{' '}
                        <span className="text-[10px] font-semibold text-emerald-600/90 dark:text-emerald-300/85">
                          ({analyticsSummary.totalRow.completedCount}/
                          {analyticsSummary.totalRow.stageSlotsCount})
                        </span>
                      </div>
                    </div>

                    {/* Mobile Soft Teal Strip */}
                    <div className="bg-teal-50/95 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100 border-b border-teal-200/70 dark:border-teal-900/60 px-2.5 py-1 flex items-center justify-between text-[10.5px] font-extrabold tabular-nums">
                      <span>DANH SÁCH LMS ({managementRows.length})</span>
                      <span>
                        {sheetStageFilter === 'ALL'
                          ? 'GĐ hiện tại (1–12)'
                          : getLmsStageWeekLabel(sheetStageFilter)}
                      </span>
                    </div>

                    {/* Sticky Mobile Column Header */}
                    <table className="w-full table-fixed border-collapse text-[10px]">
                      <colgroup>
                        <col />
                        <col className="w-[30px]" />
                        <col className="w-[36px]" />
                        <col className="w-[26px]" />
                        <col className="w-[66px]" />
                        <col className="w-[76px]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-teal-50/90 dark:bg-teal-950/50 text-teal-950 dark:text-teal-100 font-extrabold">
                          <th className="py-1.5 pl-2 pr-1 text-left">Họ tên</th>
                          <th className="py-1.5 px-0.5 text-center border-l border-teal-200/60 dark:border-teal-900/50">
                            KV
                          </th>
                          <th className="py-1.5 px-0.5 text-center border-l border-teal-200/60 dark:border-teal-900/50">
                            Lv
                          </th>
                          <th className="py-1.5 px-0.5 text-center border-l border-teal-200/60 dark:border-teal-900/50">
                            GĐ
                          </th>
                          <th className="py-1.5 px-0.5 text-center border-l border-teal-200/60 dark:border-teal-900/50 text-blue-800 dark:text-blue-200 whitespace-nowrap">
                            Tham gia
                          </th>
                          <th className="py-1.5 px-0.5 text-center border-l border-teal-200/60 dark:border-teal-900/50 text-emerald-800 dark:text-emerald-200 whitespace-nowrap">
                            Hoàn thành
                          </th>
                        </tr>
                      </thead>
                    </table>
                  </div>

                  <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                      <col />
                      <col className="w-[30px]" />
                      <col className="w-[36px]" />
                      <col className="w-[26px]" />
                      <col className="w-[66px]" />
                      <col className="w-[76px]" />
                    </colgroup>
                    <tbody>
                      {managementRows.map((row, idx) => {
                        const editable = canModifyRow(row);
                        const activeStageNum: LmsStageNumber =
                          rowStageSelection[row.rowKey] ??
                          (sheetStageFilter !== 'ALL' ? sheetStageFilter : getDefaultRowStage(row));
                        const stageState = row.stages[activeStageNum] || {
                          participated: false,
                          completed: false,
                        };
                        const savingStage = Boolean(
                          savingRowKeys[`${row.rowKey}_gd${activeStageNum}`]
                        );
                        const savingLevel = Boolean(savingRowKeys[`${row.rowKey}_level`]);
                        const isLevelOpen = openLevelMenuRowKey === row.rowKey;
                        const isStageOpen = openStageMenuRowKey === row.rowKey;
                        const openUpwards =
                          idx >= managementRows.length - 3 && managementRows.length > 4;

                        return (
                          <tr
                            key={row.rowKey}
                            className="border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            {/* Họ tên (ngắn gọn 1 dòng; chạm để mở chi tiết & Sửa/Xóa) */}
                            <td className="py-1.5 pl-2 pr-1 min-w-0">
                              {editable ? (
                                <button
                                  type="button"
                                  onClick={() => setMobileActionRow(row)}
                                  className="w-full min-w-0 flex items-center gap-0.5 text-left cursor-pointer active:opacity-70"
                                  aria-label={`Thao tác với ${row.name}`}
                                >
                                  <span className="text-[9.5px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                    {idx + 1}.
                                  </span>
                                  <span className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                                    {row.name}
                                  </span>
                                </button>
                              ) : (
                                <div className="w-full min-w-0 flex items-center gap-0.5">
                                  <span className="text-[9.5px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                    {idx + 1}.
                                  </span>
                                  <span className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                                    {row.name}
                                  </span>
                                </div>
                              )}
                            </td>

                            {/* KV */}
                            <td className="py-1.5 px-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                              <span
                                className={`inline-flex items-center justify-center max-w-full px-1 py-0.5 rounded-full text-[9px] font-bold border whitespace-nowrap truncate tabular-nums ${getAreaBadgeClass(
                                  row.areaCode
                                )}`}
                              >
                                {row.areaCode || '—'}
                              </span>
                            </td>

                            {/* Lv */}
                            <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60 relative">
                              <div data-lms-popover className="relative">
                                <button
                                  type="button"
                                  disabled={!editable || savingLevel}
                                  onClick={() => {
                                    if (!editable) return;
                                    setOpenStageMenuRowKey(null);
                                    setOpenLevelMenuRowKey((cur) =>
                                      cur === row.rowKey ? null : row.rowKey
                                    );
                                  }}
                                  className={`w-full h-7 px-0.5 rounded-md border text-[9.5px] font-bold flex items-center justify-center whitespace-nowrap transition ${
                                    LEVEL_CELL_STYLES[row.level]
                                  } ${editable ? 'cursor-pointer' : 'cursor-default'}`}
                                >
                                  {EDU_TRACK_LABELS[row.level]}
                                </button>

                                {isLevelOpen && (
                                  <div
                                    className={`absolute right-0 ${
                                      openUpwards ? 'bottom-full mb-1' : 'top-full mt-1'
                                    } z-30 w-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-left`}
                                  >
                                    {EDU_TRACK_ORDER.map((lv) => (
                                      <button
                                        key={lv}
                                        type="button"
                                        onClick={() => handleChangeRowLevel(row, lv)}
                                        className={`w-full px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                          row.level === lv
                                            ? 'text-blue-700 dark:text-blue-300'
                                            : 'text-slate-700 dark:text-slate-200'
                                        }`}
                                      >
                                        <span>{EDU_TRACK_LABELS[lv]}</span>
                                        {row.level === lv && <Check className="w-3 h-3" />}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* GĐ */}
                            <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60 relative">
                              <div data-lms-popover className="relative">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenLevelMenuRowKey(null);
                                    setOpenStageMenuRowKey((cur) =>
                                      cur === row.rowKey ? null : row.rowKey
                                    );
                                  }}
                                  aria-label={`Chọn giai đoạn cho ${row.name}`}
                                  className={`w-full h-7 px-0.5 rounded-md border text-[10.5px] font-extrabold flex items-center justify-center cursor-pointer tabular-nums ${
                                    STAGE_CELL_STYLES[activeStageNum]
                                  }`}
                                >
                                  {activeStageNum}
                                </button>

                                {isStageOpen && (
                                  <div
                                    className={`absolute right-0 ${
                                      openUpwards ? 'bottom-full mb-1' : 'top-full mt-1'
                                    } z-30 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-2 text-left`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center justify-between">
                                      <span>Chọn Giai đoạn (1–12)</span>
                                      <span className="tabular-nums">
                                        HT {row.completedStagesCount}/12
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-4 gap-1">
                                      {LMS_STAGE_NUMBERS.map((n) => {
                                        const st = row.stages[n];
                                        const isSelected = activeStageNum === n;
                                        return (
                                          <button
                                            key={n}
                                            type="button"
                                            onClick={() => {
                                              setRowStageSelection((prev) => ({
                                                ...prev,
                                                [row.rowKey]: n,
                                              }));
                                              setOpenStageMenuRowKey(null);
                                            }}
                                            className={`h-8 rounded-md text-[11px] font-bold border tabular-nums cursor-pointer transition ${
                                              st.completed
                                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                                : st.participated
                                                ? 'bg-blue-600 border-blue-600 text-white'
                                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                            } ${
                                              isSelected
                                                ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900'
                                                : ''
                                            }`}
                                          >
                                            {n}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Tham gia */}
                            <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                              <button
                                type="button"
                                disabled={!editable || savingStage}
                                onClick={() =>
                                  handleToggleRowStage(row, activeStageNum, 'participated')
                                }
                                aria-label={`Tham gia GĐ ${activeStageNum} - ${row.name}`}
                                aria-pressed={stageState.participated}
                                className={`w-full h-7 px-0.5 rounded-lg border flex items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap tracking-tight transition ${
                                  stageState.participated
                                    ? 'bg-blue-50 border-blue-300/90 text-blue-700 dark:bg-blue-950/65 dark:border-blue-700 dark:text-blue-300'
                                    : 'bg-slate-50/70 border-slate-200/80 text-slate-400 dark:bg-slate-800/50 dark:border-slate-700/80 dark:text-slate-500'
                                } ${
                                  editable
                                    ? 'cursor-pointer active:scale-95'
                                    : 'cursor-default opacity-80'
                                }`}
                              >
                                {stageState.participated && (
                                  <Check className="w-2.5 h-2.5 stroke-[3] shrink-0" />
                                )}
                                <span>{stageState.participated ? 'Tham gia' : 'Chưa'}</span>
                              </button>
                            </td>

                            {/* Hoàn thành */}
                            <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                              <button
                                type="button"
                                disabled={!editable || savingStage}
                                onClick={() =>
                                  handleToggleRowStage(row, activeStageNum, 'completed')
                                }
                                aria-label={`Hoàn thành GĐ ${activeStageNum} - ${row.name}`}
                                aria-pressed={stageState.completed}
                                className={`w-full h-7 px-0.5 rounded-lg border flex items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap tracking-tight transition ${
                                  stageState.completed
                                    ? 'bg-emerald-50 border-emerald-300/90 text-emerald-700 dark:bg-emerald-950/65 dark:border-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-50/70 border-slate-200/80 text-slate-400 dark:bg-slate-800/50 dark:border-slate-700/80 dark:text-slate-500'
                                } ${
                                  editable
                                    ? 'cursor-pointer active:scale-95'
                                    : 'cursor-default opacity-80'
                                }`}
                              >
                                {stageState.completed && (
                                  <Check className="w-2.5 h-2.5 stroke-[3] shrink-0" />
                                )}
                                <span>{stageState.completed ? 'Hoàn thành' : 'Chưa'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* ========================================================= */}
                {/* DESKTOP SPREADSHEET TABLE (>= md) — MODERN HARMONIZED SAAS */}
                {/* ========================================================= */}
                <div className="hidden md:block overflow-x-auto xl:overflow-x-clip">
                  <table className="w-full border-collapse text-xs">
                    <thead className="xl:sticky xl:top-16 xl:z-20 bg-white dark:bg-slate-900 shadow-2xs">
                      {/* Top Progress Row aligned over THAM GIA & HOÀN THÀNH */}
                      <tr>
                        <th
                          colSpan={5}
                          className="bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-left border-b border-r border-slate-200/80 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-extrabold tracking-wide text-slate-700 dark:text-slate-200 uppercase">
                              BẢNG THEO DÕI TIẾN ĐỘ LMS
                            </span>
                            <span className="font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                              {analyticsSummary.totalRow.totalCount} nhân sự ·{' '}
                              {sheetStageFilter === 'ALL'
                                ? '12 Giai đoạn'
                                : getLmsStageWeekLabel(sheetStageFilter)}
                            </span>
                          </div>
                        </th>
                        <th className="bg-blue-50/90 dark:bg-blue-950/45 py-2 px-3 text-center border-b border-r border-blue-200/70 dark:border-blue-900/60 tabular-nums">
                          <div className="text-[13px] font-black text-blue-800 dark:text-blue-200 leading-tight">
                            Tiến độ: {formatEduPercent(analyticsSummary.totalRow.participatedRate)}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="w-16 h-1 rounded-full bg-blue-200/80 dark:bg-blue-900/70 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600 dark:bg-blue-400 transition-all"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    analyticsSummary.totalRow.participatedRate ?? 0
                                  )}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-blue-700/85 dark:text-blue-300/85">
                              {analyticsSummary.totalRow.participatedCount}/
                              {analyticsSummary.totalRow.stageSlotsCount}
                            </span>
                          </div>
                        </th>
                        <th className="bg-emerald-50/90 dark:bg-emerald-950/45 py-2 px-3 text-center border-b border-emerald-200/70 dark:border-emerald-900/60 tabular-nums">
                          <div className="text-[13px] font-black text-emerald-800 dark:text-emerald-200 leading-tight">
                            Tiến độ: {formatEduPercent(analyticsSummary.totalRow.completedRate)}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="w-16 h-1 rounded-full bg-emerald-200/80 dark:bg-emerald-900/70 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    analyticsSummary.totalRow.completedRate ?? 0
                                  )}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-emerald-700/85 dark:text-emerald-300/85">
                              {analyticsSummary.totalRow.completedCount}/
                              {analyticsSummary.totalRow.stageSlotsCount}
                            </span>
                          </div>
                        </th>
                      </tr>

                      {/* Main 7-Column Soft Teal Header Row */}
                      <tr className="bg-teal-50/80 dark:bg-teal-950/35 text-teal-950 dark:text-teal-100 text-center font-extrabold border-b border-teal-200/70 dark:border-teal-900/60">
                        <th className="w-12 py-2.5 px-2 border-r border-teal-200/60 dark:border-teal-900/50">
                          STT
                        </th>
                        <th className="min-w-[200px] py-2.5 px-3 text-left border-r border-teal-200/60 dark:border-teal-900/50">
                          HỌ TÊN
                        </th>
                        <th className="w-24 py-2.5 px-2 border-r border-teal-200/60 dark:border-teal-900/50">
                          Khu vực
                        </th>
                        <th className="w-28 py-2.5 px-2 border-r border-teal-200/60 dark:border-teal-900/50">
                          LEVER
                        </th>
                        <th className="w-22 py-2.5 px-2 border-r border-teal-200/60 dark:border-teal-900/50">
                          GĐ
                        </th>
                        <th className="w-44 py-2.5 px-3 border-r border-teal-200/60 dark:border-teal-900/50 text-blue-900 dark:text-blue-200">
                          THAM GIA
                        </th>
                        <th className="w-44 py-2.5 px-3 text-emerald-900 dark:text-emerald-200">
                          HOÀN THÀNH
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {managementRows.map((row, idx) => {
                        const editable = canModifyRow(row);
                        const activeStageNum: LmsStageNumber =
                          rowStageSelection[row.rowKey] ??
                          (sheetStageFilter !== 'ALL' ? sheetStageFilter : getDefaultRowStage(row));
                        const stageState = row.stages[activeStageNum] || {
                          participated: false,
                          completed: false,
                        };
                        const savingStage = Boolean(
                          savingRowKeys[`${row.rowKey}_gd${activeStageNum}`]
                        );
                        const savingLevel = Boolean(savingRowKeys[`${row.rowKey}_level`]);
                        const isLevelOpen = openLevelMenuRowKey === row.rowKey;
                        const isStageOpen = openStageMenuRowKey === row.rowKey;
                        const openUpwards =
                          idx >= managementRows.length - 3 && managementRows.length > 4;

                        return (
                          <tr
                            key={row.rowKey}
                            className="border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/85 dark:hover:bg-slate-800/35 transition-colors group"
                          >
                            {/* 1. STT */}
                            <td className="py-1.5 px-2 text-center font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-800/25 border-r border-slate-200/60 dark:border-slate-800/70 tabular-nums">
                              {idx + 1}
                            </td>

                            {/* 2. HỌ TÊN + hover actions */}
                            <td className="py-1.5 px-3 border-r border-slate-200/60 dark:border-slate-800/70">
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="font-semibold text-[13px] text-slate-900 dark:text-white truncate"
                                    title={
                                      row.note
                                        ? `${row.name} (${row.companyCode} · KV ${row.areaCode}) — ${row.note}`
                                        : `${row.name} (${row.companyCode} · KV ${row.areaCode})`
                                    }
                                  >
                                    {row.name}
                                  </span>
                                  {row.note && (
                                    <span
                                      title={row.note}
                                      className="text-[10px] font-semibold text-slate-400 truncate max-w-[110px]"
                                    >
                                      · {row.note}
                                    </span>
                                  )}
                                </div>

                                {editable && (
                                  <div className="flex items-center gap-0.5 opacity-55 group-hover:opacity-100 transition-opacity shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openManualModal({ row })}
                                      className="p-1 rounded-md text-slate-400 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                                      title="Chỉnh sửa 12 GĐ / Ghi chú"
                                      aria-label={`Chỉnh sửa ${row.name}`}
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    {row.allAssignments.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDelete({
                                            title:
                                              sheetStageFilter !== 'ALL' &&
                                              row.stages[sheetStageFilter]?.assignment
                                                ? `Xóa trạng thái ${getLmsStageWeekLabel(
                                                    sheetStageFilter
                                                  )} của "${row.name}"?`
                                                : `Xóa toàn bộ trạng thái 12 GĐ của "${row.name}"?`,
                                            onConfirm: () => handleDeleteRowRecords(row),
                                          })
                                        }
                                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer"
                                        title="Xóa bản ghi"
                                        aria-label={`Xóa ${row.name}`}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* 3. Khu vực */}
                            <td className="py-1.5 px-2 text-center border-r border-slate-200/60 dark:border-slate-800/70">
                              <span
                                className={`inline-flex items-center justify-center min-w-[54px] px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap tabular-nums ${getAreaBadgeClass(
                                  row.areaCode
                                )}`}
                                title={`${row.companyCode} · KV ${row.areaCode}`}
                              >
                                {row.areaCode || '—'}
                              </span>
                            </td>

                            {/* 4. LEVER */}
                            <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70 relative">
                              <div data-lms-popover className="relative h-full">
                                <button
                                  type="button"
                                  disabled={!editable || savingLevel}
                                  onClick={() => {
                                    if (!editable) return;
                                    setOpenStageMenuRowKey(null);
                                    setOpenLevelMenuRowKey((cur) =>
                                      cur === row.rowKey ? null : row.rowKey
                                    );
                                  }}
                                  className={`w-full h-7 px-2 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-bold transition ${
                                    LEVEL_CELL_STYLES[row.level]
                                  } ${editable ? 'cursor-pointer' : 'cursor-default'}`}
                                >
                                  <span className="whitespace-nowrap">
                                    {EDU_TRACK_LABELS[row.level]}
                                  </span>
                                  {editable && <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />}
                                </button>

                                {isLevelOpen && (
                                  <div
                                    className={`absolute left-0 ${
                                      openUpwards ? 'bottom-full mb-1' : 'top-full mt-1'
                                    } z-30 w-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-left`}
                                  >
                                    {EDU_TRACK_ORDER.map((lv) => (
                                      <button
                                        key={lv}
                                        type="button"
                                        onClick={() => handleChangeRowLevel(row, lv)}
                                        className={`w-full px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                          row.level === lv
                                            ? 'text-blue-700 dark:text-blue-300'
                                            : 'text-slate-700 dark:text-slate-200'
                                        }`}
                                      >
                                        <span>{EDU_TRACK_LABELS[lv]}</span>
                                        {row.level === lv && <Check className="w-3 h-3" />}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* 5. GĐ (1..12) */}
                            <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70 relative">
                              <div data-lms-popover className="relative h-full">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenLevelMenuRowKey(null);
                                    setOpenStageMenuRowKey((cur) =>
                                      cur === row.rowKey ? null : row.rowKey
                                    );
                                  }}
                                  title={`GĐ ${activeStageNum} · Tham gia ${row.participatedStagesCount}/12 · Hoàn thành ${row.completedStagesCount}/12`}
                                  className={`w-full h-7 px-2 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-extrabold tabular-nums transition cursor-pointer ${
                                    STAGE_CELL_STYLES[activeStageNum]
                                  }`}
                                >
                                  <span>{activeStageNum}</span>
                                  <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />
                                </button>

                                {isStageOpen && (
                                  <div
                                    className={`absolute left-1/2 -translate-x-1/2 ${
                                      openUpwards ? 'bottom-full mb-1' : 'top-full mt-1'
                                    } z-30 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-2 text-left`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center justify-between">
                                      <span>Chọn Giai đoạn</span>
                                      <span className="tabular-nums">
                                        TG {row.participatedStagesCount} · HT{' '}
                                        {row.completedStagesCount}/12
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-4 gap-1">
                                      {LMS_STAGE_NUMBERS.map((n) => {
                                        const st = row.stages[n];
                                        const isSelected = activeStageNum === n;
                                        return (
                                          <button
                                            key={n}
                                            type="button"
                                            onClick={() => {
                                              setRowStageSelection((prev) => ({
                                                ...prev,
                                                [row.rowKey]: n,
                                              }));
                                              setOpenStageMenuRowKey(null);
                                            }}
                                            className={`h-7 rounded-md text-[11px] font-bold border tabular-nums cursor-pointer transition ${
                                              st.completed
                                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                                : st.participated
                                                ? 'bg-blue-600 border-blue-600 text-white'
                                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                                            } ${
                                              isSelected
                                                ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900'
                                                : ''
                                            }`}
                                          >
                                            {n}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* 6. THAM GIA */}
                            <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70">
                              <button
                                type="button"
                                disabled={!editable || savingStage}
                                onClick={() =>
                                  handleToggleRowStage(row, activeStageNum, 'participated')
                                }
                                aria-label={`Tham gia GĐ ${activeStageNum} cho ${row.name}`}
                                aria-pressed={stageState.participated}
                                className={`w-full h-7 px-2.5 rounded-lg border flex items-center justify-between text-[11px] font-bold transition ${
                                  stageState.participated
                                    ? 'bg-blue-50 hover:bg-blue-100/80 border-blue-200/90 text-blue-700 dark:bg-blue-950/55 dark:hover:bg-blue-900/65 dark:border-blue-800/80 dark:text-blue-300'
                                    : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200/70 text-slate-400 dark:bg-slate-800/45 dark:hover:bg-slate-800 dark:border-slate-700/70 dark:text-slate-500'
                                } ${editable ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                              >
                                <span className="flex-1 flex items-center justify-center gap-1">
                                  {stageState.participated && (
                                    <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
                                  )}
                                  <span>
                                    {stageState.participated ? 'Tham dự' : 'Không tham dự'}
                                  </span>
                                </span>
                                <ChevronDown
                                  className={`w-3 h-3 shrink-0 ${
                                    stageState.participated
                                      ? 'text-blue-600/80 dark:text-blue-400'
                                      : 'text-slate-400/80'
                                  }`}
                                />
                              </button>
                            </td>

                            {/* 7. HOÀN THÀNH */}
                            <td className="p-1.5">
                              <button
                                type="button"
                                disabled={!editable || savingStage}
                                onClick={() =>
                                  handleToggleRowStage(row, activeStageNum, 'completed')
                                }
                                aria-label={`Hoàn thành GĐ ${activeStageNum} cho ${row.name}`}
                                aria-pressed={stageState.completed}
                                className={`w-full h-7 px-2.5 rounded-lg border flex items-center justify-between text-[11px] font-bold transition ${
                                  stageState.completed
                                    ? 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200/90 text-emerald-700 dark:bg-emerald-950/55 dark:hover:bg-emerald-900/65 dark:border-emerald-800/80 dark:text-emerald-300'
                                    : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200/70 text-slate-400 dark:bg-slate-800/45 dark:hover:bg-slate-800 dark:border-slate-700/70 dark:text-slate-500'
                                } ${editable ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                              >
                                <span className="flex-1 flex items-center justify-center gap-1">
                                  {stageState.completed && (
                                    <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
                                  )}
                                  <span>
                                    {stageState.completed ? 'Hoàn thành' : 'Chưa hoàn thành'}
                                  </span>
                                </span>
                                <ChevronDown
                                  className={`w-3 h-3 shrink-0 ${
                                    stageState.completed
                                      ? 'text-emerald-600/80 dark:text-emerald-400'
                                      : 'text-slate-400/80'
                                  }`}
                                />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: SHEET 2 - PHÂN TÍCH (TINH GỌN 4 CỘT · LEVEL / KV · 12 GĐ)      */}
      {/* ===================================================================== */}
      {workspaceTab === 'ANALYTICS' && (() => {
        const hasMultiAreas = areaAnalyticsRows.length > 1;
        const effectiveView = analyticsViewMode === 'AREA' && hasMultiAreas ? 'AREA' : 'LEVEL';
        const effectiveMobileLayout: 'GRID' | 'COLLAPSIBLE' =
          analyticsMobileLayout === 'AUTO'
            ? effectiveView === 'LEVEL'
              ? 'GRID'
              : 'COLLAPSIBLE'
            : analyticsMobileLayout;
        const showTotalRow = effectiveView === 'LEVEL' ? visibleLevelAnalyticsRows.length > 1 : true;
        const levelTableRows = showTotalRow
          ? [...visibleLevelAnalyticsRows, analyticsSummary.totalRow]
          : visibleLevelAnalyticsRows;
        const MOBILE_AREA_LIMIT = 6;
        const hasExtraAreasMobile = sortedAreaAnalyticsRows.length > MOBILE_AREA_LIMIT;
        const mobileAreaRows =
          hasExtraAreasMobile && !showAllAreasMobile
            ? sortedAreaAnalyticsRows.slice(0, MOBILE_AREA_LIMIT)
            : sortedAreaAnalyticsRows;

        const toggleAnalyticsExpand = (key: string) => {
          setExpandedAnalyticsRowKeys((prev) => ({
            ...prev,
            [key]: !prev[key],
          }));
        };

        const drillDownLevel = (level: EduTrack, label: string) => {
          setLevelFilter(level);
          setWorkspaceTab('MANAGEMENT');
          onShowNotification(`Đang xem danh sách Level ${label} ở Sheet 1.`);
        };

        const drillDownArea = (companyCode: string, areaCode: string) => {
          if (companyCode && companyCode !== '—') {
            setCompanyFilter(companyCode);
          }
          if (areaCode && areaCode !== '—') {
            setAreaFilter(areaCode);
          }
          setWorkspaceTab('MANAGEMENT');
          onShowNotification(`Đang xem danh sách ${companyCode} · KV ${areaCode} ở Sheet 1.`);
        };

        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {/* Compact Top Control & Summary Strip */}
            <div className="px-3.5 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
                <span className="font-black text-slate-900 dark:text-white">
                  {sheetStageFilter === 'ALL'
                    ? 'Tổng hợp 12 Giai đoạn'
                    : getLmsStageWeekLabel(sheetStageFilter)}
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-600 dark:text-slate-300">
                  SL:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {analyticsSummary.totalRow.totalCount}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-600 dark:text-slate-300">
                  Tham gia:{' '}
                  <strong className={RATING_TEXT_STYLES[analyticsSummary.totalRow.participatedRating.tier]}>
                    {formatEduPercent(analyticsSummary.totalRow.participatedRate)}
                  </strong>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({analyticsSummary.totalRow.participatedCount}/
                    {analyticsSummary.totalRow.stageSlotsCount})
                  </span>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-600 dark:text-slate-300">
                  Hoàn thành:{' '}
                  <strong className={RATING_TEXT_STYLES[analyticsSummary.totalRow.completedRating.tier]}>
                    {formatEduPercent(analyticsSummary.totalRow.completedRate)}
                  </strong>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({analyticsSummary.totalRow.completedCount}/
                    {analyticsSummary.totalRow.stageSlotsCount})
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasMultiAreas && (
                  <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setAnalyticsViewMode('LEVEL')}
                      className={`px-2.5 h-7.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                        effectiveView === 'LEVEL'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Theo Level ({visibleLevelAnalyticsRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalyticsViewMode('AREA')}
                      className={`px-2.5 h-7.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                        effectiveView === 'AREA'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Theo Khu vực ({areaAnalyticsRows.length})
                    </button>
                  </div>
                )}

                {/* Mobile Display Switcher: Lưới thẻ gọn nhẹ | Bảng thu gọn */}
                <div
                  className="md:hidden inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold"
                  role="group"
                  aria-label="Chế độ hiển thị di động"
                >
                  <button
                    type="button"
                    onClick={() => setAnalyticsMobileLayout('GRID')}
                    aria-pressed={effectiveMobileLayout === 'GRID'}
                    className={`px-2 h-7 rounded-lg inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                      effectiveMobileLayout === 'GRID'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Thẻ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnalyticsMobileLayout('COLLAPSIBLE')}
                    aria-pressed={effectiveMobileLayout === 'COLLAPSIBLE'}
                    className={`px-2 h-7 rounded-lg inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                      effectiveMobileLayout === 'COLLAPSIBLE'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Thu gọn</span>
                  </button>
                </div>

                {effectiveView === 'AREA' && (
                  <button
                    type="button"
                    onClick={() =>
                      setAreaSortBy((prev) => (prev === 'WEAKEST' ? 'NAME' : 'WEAKEST'))
                    }
                    className="px-2.5 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                    title="Đổi thứ tự sắp xếp Khu vực"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                    <span>{areaSortBy === 'WEAKEST' ? 'Thấp → Cao' : 'Theo tên KV'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowRatingLegend((prev) => !prev)}
                  aria-expanded={showRatingLegend}
                  className={`px-2.5 h-8 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition ${
                    showRatingLegend
                      ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Thang điểm</span>
                </button>
              </div>
            </div>

            {/* Collapsible Rating Legend */}
            {showRatingLegend && (
              <div className="px-4 sm:px-5 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-slate-800 dark:text-slate-100">Mốc đánh giá:</span>
                <span><strong className="text-rose-600 dark:text-rose-400">&lt;50%</strong> Yếu</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-amber-700 dark:text-amber-400">50–59%</strong> Trung bình</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-sky-700 dark:text-sky-300">60–69%</strong> Khá</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-teal-700 dark:text-teal-300">70–79%</strong> Tốt</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-emerald-700 dark:text-emerald-300">80–89%</strong> Xuất sắc</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-indigo-700 dark:text-indigo-300">90–100%</strong> Siêu xuất sắc</span>
              </div>
            )}

            {/* Empty State */}
            {analyticsSummary.totalRow.totalCount === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Chưa có dữ liệu nhân sự trong phạm vi đang lọc để phân tích.
              </div>
            ) : (
              <>
                {/* MOBILE VIEW (< md) */}
                <div className="md:hidden">
                  {effectiveMobileLayout === 'GRID' ? (
                    <>
                      <div className="p-2.5 grid grid-cols-2 gap-2">
                        {effectiveView === 'LEVEL'
                          ? visibleLevelAnalyticsRows.map((item) => (
                              <button
                                key={item.level}
                                type="button"
                                onClick={() => drillDownLevel(item.level as EduTrack, item.label)}
                                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-blue-300 dark:hover:border-blue-700 active:scale-[0.99] transition text-left p-2.5 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className={`font-black text-xs whitespace-nowrap ${
                                      LEVEL_TEXT_STYLES[item.level as EduTrack]
                                    }`}
                                  >
                                    {item.label}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                    <span>{item.totalCount} NS</span>
                                    <ChevronRight className="w-3 h-3 text-slate-400" />
                                  </span>
                                </div>

                                <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                                  <div>
                                    <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                      <span className="text-slate-500 dark:text-slate-400">Tham gia</span>
                                      <span
                                        className={`font-mono font-black tabular-nums ${
                                          RATING_TEXT_STYLES[item.participatedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(item.participatedRate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-mono text-slate-400 tabular-nums">
                                        {item.participatedCount}/{item.stageSlotsCount}
                                      </span>
                                      <span
                                        className={`font-bold truncate ${
                                          RATING_TEXT_STYLES[item.participatedRating.tier]
                                        }`}
                                      >
                                        {item.participatedRating.label}
                                      </span>
                                    </div>
                                  </div>

                                  <div>
                                    <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                      <span className="text-slate-500 dark:text-slate-400">Hoàn thành</span>
                                      <span
                                        className={`font-mono font-black tabular-nums ${
                                          RATING_TEXT_STYLES[item.completedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(item.completedRate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-mono text-slate-400 tabular-nums">
                                        {item.completedCount}/{item.stageSlotsCount}
                                      </span>
                                      <span
                                        className={`font-bold truncate ${
                                          RATING_TEXT_STYLES[item.completedRating.tier]
                                        }`}
                                      >
                                        {item.completedRating.label}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </button>
                            ))
                          : mobileAreaRows.map((ar) => (
                              <button
                                key={`${ar.companyCode}_${ar.areaCode}`}
                                type="button"
                                onClick={() => drillDownArea(ar.companyCode, ar.areaCode)}
                                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-blue-300 dark:hover:border-blue-700 active:scale-[0.99] transition text-left p-2.5 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <span className="font-extrabold text-xs text-blue-700 dark:text-blue-300 truncate">
                                    {ar.companyCode} · {ar.areaCode}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                    <span>{ar.totalCount}</span>
                                    <ChevronRight className="w-3 h-3 text-slate-400" />
                                  </span>
                                </div>

                                <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                                  <div>
                                    <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                      <span className="text-slate-500 dark:text-slate-400">Tham gia</span>
                                      <span
                                        className={`font-mono font-black tabular-nums ${
                                          RATING_TEXT_STYLES[ar.participatedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(ar.participatedRate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-mono text-slate-400 tabular-nums">
                                        {ar.participatedCount}/{ar.stageSlotsCount}
                                      </span>
                                      <span
                                        className={`font-bold truncate ${
                                          RATING_TEXT_STYLES[ar.participatedRating.tier]
                                        }`}
                                      >
                                        {ar.participatedRating.label}
                                      </span>
                                    </div>
                                  </div>

                                  <div>
                                    <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                      <span className="text-slate-500 dark:text-slate-400">Hoàn thành</span>
                                      <span
                                        className={`font-mono font-black tabular-nums ${
                                          RATING_TEXT_STYLES[ar.completedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(ar.completedRate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-mono text-slate-400 tabular-nums">
                                        {ar.completedCount}/{ar.stageSlotsCount}
                                      </span>
                                      <span
                                        className={`font-bold truncate ${
                                          RATING_TEXT_STYLES[ar.completedRating.tier]
                                        }`}
                                      >
                                        {ar.completedRating.label}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </button>
                            ))}
                      </div>

                      {effectiveView === 'AREA' && hasExtraAreasMobile && (
                        <button
                          type="button"
                          onClick={() => setShowAllAreasMobile((prev) => !prev)}
                          className="w-full py-2.5 text-center text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {showAllAreasMobile ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span>Thu gọn danh sách</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span>
                                Xem thêm {sortedAreaAnalyticsRows.length - MOBILE_AREA_LIMIT} khu vực
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Mobile Collapsible 3-Column Table */}
                      <table className="w-full table-fixed text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800 text-[11px]">
                          <tr>
                            <th className="py-2 pl-3 pr-1.5">
                              {effectiveView === 'LEVEL' ? 'Level · SL' : 'Khu vực · SL'}
                            </th>
                            <th className="py-2 px-1 text-right w-[72px] whitespace-nowrap">
                              Tham gia
                            </th>
                            <th className="py-2 pl-1 pr-3 text-right w-[82px] whitespace-nowrap">
                              Hoàn thành
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {effectiveView === 'LEVEL'
                            ? levelTableRows.map((item) => {
                                const isTotal = item.level === 'TOTAL';
                                const rowKey = `LVL_${item.level}`;
                                const isExpanded = Boolean(expandedAnalyticsRowKeys[rowKey]);
                                return (
                                  <React.Fragment key={rowKey}>
                                    <tr
                                      onClick={() => {
                                        if (!isTotal) toggleAnalyticsExpand(rowKey);
                                      }}
                                      className={
                                        isTotal
                                          ? 'bg-slate-50/90 dark:bg-slate-800/60 font-extrabold border-t-2 border-slate-200 dark:border-slate-700'
                                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer'
                                      }
                                    >
                                      <td className="py-2.5 pl-3 pr-1.5 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          {!isTotal &&
                                            (isExpanded ? (
                                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            ) : (
                                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            ))}
                                          <span
                                            className={`truncate ${
                                              isTotal
                                                ? 'font-black text-slate-900 dark:text-white'
                                                : `font-extrabold ${LEVEL_TEXT_STYLES[item.level as EduTrack]}`
                                            }`}
                                          >
                                            {isTotal ? 'Tổng cộng' : item.label}
                                          </span>
                                          <span className="text-[11px] font-mono font-semibold text-slate-400 tabular-nums shrink-0">
                                            ({item.totalCount})
                                          </span>
                                        </div>
                                      </td>

                                      <td
                                        className={`py-2.5 px-1 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                          RATING_TEXT_STYLES[item.participatedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(item.participatedRate)}
                                      </td>

                                      <td
                                        className={`py-2.5 pl-1 pr-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                          RATING_TEXT_STYLES[item.completedRating.tier]
                                        }`}
                                      >
                                        {formatEduPercent(item.completedRate)}
                                      </td>
                                    </tr>

                                    {!isTotal && isExpanded && (
                                      <tr className="bg-slate-50/75 dark:bg-slate-800/45">
                                        <td colSpan={3} className="px-3 py-2 text-[11px]">
                                          <div className="flex items-center justify-between gap-2">
                                            <div className="space-y-0.5 tabular-nums min-w-0">
                                              <div className="text-slate-600 dark:text-slate-300">
                                                Tham gia:{' '}
                                                <span className="font-mono font-bold">
                                                  {item.participatedCount}/{item.stageSlotsCount}
                                                </span>{' '}
                                                ·{' '}
                                                <strong
                                                  className={
                                                    RATING_TEXT_STYLES[item.participatedRating.tier]
                                                  }
                                                >
                                                  {item.participatedRating.label}
                                                </strong>
                                              </div>
                                              <div className="text-slate-600 dark:text-slate-300">
                                                Hoàn thành:{' '}
                                                <span className="font-mono font-bold">
                                                  {item.completedCount}/{item.stageSlotsCount}
                                                </span>{' '}
                                                ·{' '}
                                                <strong
                                                  className={
                                                    RATING_TEXT_STYLES[item.completedRating.tier]
                                                  }
                                                >
                                                  {item.completedRating.label}
                                                </strong>
                                              </div>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                drillDownLevel(item.level as EduTrack, item.label)
                                              }
                                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                            >
                                              <span>Xem Sheet 1</span>
                                              <ChevronRight className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })
                            : (
                                <>
                                  {mobileAreaRows.map((ar) => {
                                    const rowKey = `AREA_${ar.companyCode}_${ar.areaCode}`;
                                    const isExpanded = Boolean(expandedAnalyticsRowKeys[rowKey]);
                                    return (
                                      <React.Fragment key={rowKey}>
                                        <tr
                                          onClick={() => toggleAnalyticsExpand(rowKey)}
                                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                                        >
                                          <td className="py-2.5 pl-3 pr-1.5 min-w-0">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                              {isExpanded ? (
                                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                              ) : (
                                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                              )}
                                              <span className="font-bold text-blue-700 dark:text-blue-300 truncate">
                                                {ar.companyCode} · KV {ar.areaCode}
                                              </span>
                                              <span className="text-[11px] font-mono font-semibold text-slate-400 tabular-nums shrink-0">
                                                ({ar.totalCount})
                                              </span>
                                            </div>
                                          </td>

                                          <td
                                            className={`py-2.5 px-1 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                              RATING_TEXT_STYLES[ar.participatedRating.tier]
                                            }`}
                                          >
                                            {formatEduPercent(ar.participatedRate)}
                                          </td>

                                          <td
                                            className={`py-2.5 pl-1 pr-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                              RATING_TEXT_STYLES[ar.completedRating.tier]
                                            }`}
                                          >
                                            {formatEduPercent(ar.completedRate)}
                                          </td>
                                        </tr>

                                        {isExpanded && (
                                          <tr className="bg-slate-50/75 dark:bg-slate-800/45">
                                            <td colSpan={3} className="px-3 py-2 text-[11px]">
                                              <div className="flex items-center justify-between gap-2">
                                                <div className="space-y-0.5 tabular-nums min-w-0">
                                                  <div className="text-slate-600 dark:text-slate-300">
                                                    Tham gia:{' '}
                                                    <span className="font-mono font-bold">
                                                      {ar.participatedCount}/{ar.stageSlotsCount}
                                                    </span>{' '}
                                                    ·{' '}
                                                    <strong
                                                      className={
                                                        RATING_TEXT_STYLES[ar.participatedRating.tier]
                                                      }
                                                    >
                                                      {ar.participatedRating.label}
                                                    </strong>
                                                  </div>
                                                  <div className="text-slate-600 dark:text-slate-300">
                                                    Hoàn thành:{' '}
                                                    <span className="font-mono font-bold">
                                                      {ar.completedCount}/{ar.stageSlotsCount}
                                                    </span>{' '}
                                                    ·{' '}
                                                    <strong
                                                      className={
                                                        RATING_TEXT_STYLES[ar.completedRating.tier]
                                                      }
                                                    >
                                                      {ar.completedRating.label}
                                                    </strong>
                                                  </div>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    drillDownArea(ar.companyCode, ar.areaCode)
                                                  }
                                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                                >
                                                  <span>Xem Sheet 1</span>
                                                  <ChevronRight className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}

                                  {sortedAreaAnalyticsRows.length > 1 && (
                                    <tr className="bg-slate-50/90 dark:bg-slate-800/60 font-extrabold border-t-2 border-slate-200 dark:border-slate-700">
                                      <td className="py-2.5 pl-3 pr-1.5 font-black text-slate-900 dark:text-white truncate">
                                        Tổng ({sortedAreaAnalyticsRows.length} KV ·{' '}
                                        <span className="font-mono tabular-nums">
                                          {analyticsSummary.totalRow.totalCount}
                                        </span>
                                        )
                                      </td>
                                      <td
                                        className={`py-2.5 px-1 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                          RATING_TEXT_STYLES[
                                            analyticsSummary.totalRow.participatedRating.tier
                                          ]
                                        }`}
                                      >
                                        {formatEduPercent(analyticsSummary.totalRow.participatedRate)}
                                      </td>
                                      <td
                                        className={`py-2.5 pl-1 pr-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                                          RATING_TEXT_STYLES[
                                            analyticsSummary.totalRow.completedRating.tier
                                          ]
                                        }`}
                                      >
                                        {formatEduPercent(analyticsSummary.totalRow.completedRate)}
                                      </td>
                                    </tr>
                                  )}
                                </>
                              )}
                        </tbody>
                      </table>

                      {effectiveView === 'AREA' && hasExtraAreasMobile && (
                        <button
                          type="button"
                          onClick={() => setShowAllAreasMobile((prev) => !prev)}
                          className="w-full py-2.5 text-center text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {showAllAreasMobile ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span>Thu gọn danh sách</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span>
                                Xem thêm {sortedAreaAnalyticsRows.length - MOBILE_AREA_LIMIT} khu vực
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* DESKTOP VIEW (>= md): 4-Column Streamlined Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-5">
                          {effectiveView === 'LEVEL' ? 'Level' : 'Khu vực'}
                        </th>
                        <th className="py-2.5 px-4 text-right w-14">SL</th>
                        <th className="py-2.5 px-4">Tham gia</th>
                        <th className="py-2.5 px-5">Hoàn thành</th>
                      </tr>
                    </thead>

                    {effectiveView === 'LEVEL' ? (
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {levelTableRows.map((item) => {
                          const isTotal = item.level === 'TOTAL';
                          return (
                            <tr
                              key={item.level}
                              onClick={() => {
                                if (isTotal) return;
                                drillDownLevel(item.level as EduTrack, item.label);
                              }}
                              title={isTotal ? undefined : `Bấm để xem danh sách ${item.label} ở Sheet 1`}
                              className={
                                isTotal
                                  ? 'bg-slate-50/90 dark:bg-slate-800/60 font-extrabold border-t-2 border-slate-200 dark:border-slate-700'
                                  : 'hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition cursor-pointer group'
                              }
                            >
                              <td className="py-3 px-5 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {isTotal ? (
                                    <span className="font-black text-slate-900 dark:text-white">
                                      Tổng cộng
                                    </span>
                                  ) : (
                                    <>
                                      <span
                                        className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-black border ${
                                          LEVEL_BADGE_STYLES[item.level as EduTrack]
                                        }`}
                                      >
                                        {item.label}
                                      </span>
                                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition" />
                                    </>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {item.totalCount}
                              </td>

                              <td className="py-3 px-4">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span
                                    className={`font-mono font-black text-sm tabular-nums ${
                                      RATING_TEXT_STYLES[item.participatedRating.tier]
                                    }`}
                                  >
                                    {formatEduPercent(item.participatedRate)}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                    ({item.participatedCount}/{item.stageSlotsCount})
                                  </span>
                                  <RatingBadge rating={item.participatedRating} />
                                </div>
                              </td>

                              <td className="py-3 px-5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span
                                    className={`font-mono font-black text-sm tabular-nums ${
                                      RATING_TEXT_STYLES[item.completedRating.tier]
                                    }`}
                                  >
                                    {formatEduPercent(item.completedRate)}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                    ({item.completedCount}/{item.stageSlotsCount})
                                  </span>
                                  <RatingBadge rating={item.completedRating} />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    ) : (
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {sortedAreaAnalyticsRows.map((ar) => (
                          <tr
                            key={`${ar.companyCode}_${ar.areaCode}`}
                            onClick={() => drillDownArea(ar.companyCode, ar.areaCode)}
                            title={`Bấm để xem danh sách ${ar.companyCode} · KV ${ar.areaCode} ở Sheet 1`}
                            className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition cursor-pointer group"
                          >
                            <td className="py-3 px-5 font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <span>
                                  {ar.companyCode} · KV {ar.areaCode}
                                </span>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition" />
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {ar.totalCount}
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`font-mono font-black text-sm tabular-nums ${
                                    RATING_TEXT_STYLES[ar.participatedRating.tier]
                                  }`}
                                >
                                  {formatEduPercent(ar.participatedRate)}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  ({ar.participatedCount}/{ar.stageSlotsCount})
                                </span>
                                <RatingBadge rating={ar.participatedRating} />
                              </div>
                            </td>

                            <td className="py-3 px-5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`font-mono font-black text-sm tabular-nums ${
                                    RATING_TEXT_STYLES[ar.completedRating.tier]
                                  }`}
                                >
                                  {formatEduPercent(ar.completedRate)}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  ({ar.completedCount}/{ar.stageSlotsCount})
                                </span>
                                <RatingBadge rating={ar.completedRating} />
                              </div>
                            </td>
                          </tr>
                        ))}

                        {sortedAreaAnalyticsRows.length > 1 && (
                          <tr className="bg-slate-50/90 dark:bg-slate-800/60 font-extrabold border-t-2 border-slate-200 dark:border-slate-700">
                            <td className="py-3 px-5 font-black text-slate-900 dark:text-white whitespace-nowrap">
                              Tổng cộng ({sortedAreaAnalyticsRows.length} KV)
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {analyticsSummary.totalRow.totalCount}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`font-mono font-black text-sm tabular-nums ${
                                    RATING_TEXT_STYLES[
                                      analyticsSummary.totalRow.participatedRating.tier
                                    ]
                                  }`}
                                >
                                  {formatEduPercent(analyticsSummary.totalRow.participatedRate)}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  ({analyticsSummary.totalRow.participatedCount}/
                                  {analyticsSummary.totalRow.stageSlotsCount})
                                </span>
                                <RatingBadge
                                  rating={analyticsSummary.totalRow.participatedRating}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`font-mono font-black text-sm tabular-nums ${
                                    RATING_TEXT_STYLES[
                                      analyticsSummary.totalRow.completedRating.tier
                                    ]
                                  }`}
                                >
                                  {formatEduPercent(analyticsSummary.totalRow.completedRate)}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  ({analyticsSummary.totalRow.completedCount}/
                                  {analyticsSummary.totalRow.stageSlotsCount})
                                </span>
                                <RatingBadge
                                  rating={analyticsSummary.totalRow.completedRating}
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    )}
                  </table>
                </div>

                {/* Subtle 1-line Drill-down Hint */}
                <div className="px-3.5 sm:px-5 py-2 bg-slate-50/60 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="hidden md:inline">
                    Mẹo: Bấm trực tiếp vào một dòng {effectiveView === 'LEVEL' ? 'Level' : 'Khu vực'} để chuyển nhanh sang <strong>Sheet 1: Quản lý</strong> xem danh sách chi tiết.
                  </span>
                  <span className="md:hidden">
                    {effectiveMobileLayout === 'GRID'
                      ? `Mẹo: Bấm vào thẻ ${effectiveView === 'LEVEL' ? 'Level' : 'Khu vực'} để mở Sheet 1.`
                      : 'Mẹo: Bấm vào dòng để xem xếp loại chi tiết · Bấm "Xem Sheet 1" để mở danh sách.'}
                  </span>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* MODAL: ADD / EDIT ROW & 12-STAGE PROGRESS */}
      {isManualModalOpen && (
        <div
          onClick={() => setIsManualModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveManualSubmit}
            className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  {editingRow
                    ? `Cập nhật tiến độ 12 GĐ — ${editingRow.name}`
                    : modalEntryMode === 'MULTI'
                    ? 'Chọn nhiều thành viên thêm vào LMS'
                    : 'Thêm dòng LMS thủ công'}
                </h3>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-0.5">
                  {editingRow
                    ? `${editingRow.companyCode ? `${editingRow.companyCode} · ` : ''}KV ${
                        editingRow.areaCode
                      } · ${EDU_TRACK_LABELS[editingRow.level]}`
                    : `Khởi tạo cho ${getLmsStageWeekLabel(aStage)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher when Adding as Manager */}
            {!editingRow && currentUser.role !== 'MEMBER' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setModalEntryMode('MULTI')}
                  className={`h-8.5 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    modalEntryMode === 'MULTI'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Chọn nhiều từ Thành viên ({memberCandidatesForAssign.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModalEntryMode('SINGLE')}
                  className={`h-8.5 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    modalEntryMode === 'SINGLE'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Nhập tên thủ công (1 dòng)
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sion / Công ty
                </label>
                <CustomSelect
                  size="sm"
                  disabled={Boolean(editingRow) || (!isAdmin && scopedCompanyOptionsForAssign.length <= 1)}
                  value={aCompanyCode}
                  onChange={(nextComp) => {
                    setACompanyCode(nextComp);
                    const allowedAreas = getScopedAreaOptions(currentUser, areas, nextComp, members);
                    if (allowedAreas[0]?.code) setAAreaCode(allowedAreas[0].code);
                    setSelectedMembersMap({});
                  }}
                  options={scopedCompanyOptionsForAssign.map((c) => ({
                    value: c.code,
                    label: c.name,
                    badge: c.code,
                  }))}
                  ariaLabel="Chọn Sion"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Khu vực (KV) <span className="text-rose-500">*</span>
                </label>
                {areaOptionsForAssign.length > 0 ? (
                  <CustomSelect
                    size="sm"
                    disabled={
                      Boolean(editingRow) ||
                      (!isAdmin &&
                        currentUser.role !== 'MANAGER' &&
                        currentUser.role !== 'SION_LEADER' &&
                        areaOptionsForAssign.length <= 1)
                    }
                    value={aAreaCode}
                    onChange={(nextArea) => {
                      setAAreaCode(nextArea);
                      setSelectedMembersMap({});
                    }}
                    options={areaOptionsForAssign.map((a) => ({
                      value: a.code,
                      label: `KV ${a.code} (${a.name})`,
                      badge: a.code,
                    }))}
                    ariaLabel="Chọn Khu vực"
                  />
                ) : (
                  <input
                    type="text"
                    required
                    disabled={
                      Boolean(editingRow) ||
                      currentUser.role === 'MEMBER' ||
                      currentUser.role === 'UNI_LEADER'
                    }
                    value={aAreaCode}
                    onChange={(e) => setAAreaCode(e.target.value)}
                    placeholder="Ví dụ: 1.1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold disabled:opacity-60"
                  />
                )}
              </div>
            </div>

            {!editingRow && modalEntryMode === 'MULTI' && currentUser.role !== 'MEMBER' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-6 relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder={`Tìm thành viên KV ${aAreaCode}...`}
                      value={memberSearchQuery}
                      onChange={(e) => setMemberSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="sm:col-span-6 flex items-center gap-2">
                    <div className="flex-1">
                      <CustomSelect
                        size="sm"
                        value={aLevel}
                        onChange={(val) => {
                          const nextLv = val as EduTrack;
                          setALevel(nextLv);
                          setSelectedMembersMap((prev) => {
                            const updated: Record<string, EduTrack> = {};
                            Object.keys(prev).forEach((k) => {
                              updated[k] = nextLv;
                            });
                            return updated;
                          });
                        }}
                        options={EDU_TRACK_ORDER.map((lv) => ({
                          value: lv,
                          label: `Level chung: ${EDU_TRACK_LABELS[lv]}`,
                        }))}
                        menuMinWidth={160}
                        ariaLabel="Level chung cho nhóm đang chọn"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Select / Clear Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Đã chọn:{' '}
                    <strong className="text-blue-700 dark:text-blue-300">
                      {Object.keys(selectedMembersMap).length}
                    </strong>{' '}
                    / {filteredModalMemberCandidates.length} thành viên hiển thị
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, EduTrack> = { ...selectedMembersMap };
                        filteredModalMemberCandidates.forEach((m) => {
                          const k = `${normalizeOrgCode(
                            aCompanyCode || m.companyCode
                          )}|${normalizeOrgCode(aAreaCode || m.areaCode)}|${normalizeEduText(
                            m.fullName
                          )}`;
                          const alreadyExists =
                            existingKeysInModalScope.keys.has(k) ||
                            existingKeysInModalScope.memberIds.has(m.id);
                          if (!alreadyExists) {
                            next[m.id] = aLevel;
                          }
                        });
                        setSelectedMembersMap(next);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100 cursor-pointer"
                    >
                      Chọn tất cả chưa có
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMembersMap({})}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-200 cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                {/* Scrollable Checklist */}
                <div className="max-h-[250px] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredModalMemberCandidates.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                      Không tìm thấy thành viên nào thuộc KV {aAreaCode}. Bạn có thể chuyển sang tab{' '}
                      <strong>Nhập tên thủ công</strong> ở trên.
                    </div>
                  ) : (
                    filteredModalMemberCandidates.map((m) => {
                      const k = `${normalizeOrgCode(
                        aCompanyCode || m.companyCode
                      )}|${normalizeOrgCode(aAreaCode || m.areaCode)}|${normalizeEduText(
                        m.fullName
                      )}`;
                      const alreadyExists =
                        existingKeysInModalScope.keys.has(k) ||
                        existingKeysInModalScope.memberIds.has(m.id);
                      const existingLv = existingKeysInModalScope.existingLevelMap.get(k);
                      const isChecked = Object.prototype.hasOwnProperty.call(
                        selectedMembersMap,
                        m.id
                      );
                      const memberLv = selectedMembersMap[m.id] || aLevel;

                      return (
                        <div
                          key={m.id}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2 transition ${
                            alreadyExists
                              ? 'bg-slate-50/80 dark:bg-slate-800/30 opacity-65'
                              : isChecked
                              ? 'bg-blue-50/50 dark:bg-blue-950/25'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={alreadyExists}
                            onClick={() => {
                              setSelectedMembersMap((prev) => {
                                const next = { ...prev };
                                if (Object.prototype.hasOwnProperty.call(next, m.id)) {
                                  delete next[m.id];
                                } else {
                                  next[m.id] = aLevel;
                                }
                                return next;
                              });
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-not-allowed"
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                alreadyExists
                                  ? 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-500'
                                  : isChecked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {(alreadyExists || isChecked) && (
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white truncate">
                                {m.fullName}
                              </div>
                              {(m.unitCode || m.departmentCode) && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  Đội / Tổ: {m.unitCode || m.departmentCode}
                                </div>
                              )}
                            </div>
                          </button>

                          {alreadyExists ? (
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                              Đã có{existingLv ? ` · ${EDU_TRACK_LABELS[existingLv]}` : ''}
                            </span>
                          ) : isChecked ? (
                            <div className="inline-flex items-center gap-1 shrink-0">
                              {EDU_TRACK_ORDER.map((lv) => (
                                <button
                                  key={lv}
                                  type="button"
                                  onClick={() =>
                                    setSelectedMembersMap((prev) => ({
                                      ...prev,
                                      [m.id]: lv,
                                    }))
                                  }
                                  className={`px-2 py-1 rounded-md text-[10px] font-extrabold border transition cursor-pointer ${
                                    memberLv === lv
                                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {EDU_TRACK_LABELS[lv]}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <>
                {memberCandidatesForAssign.length > 0 && !editingRow && (
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Chọn nhanh từ danh sách thành viên KV {aAreaCode} (tùy chọn)
                    </label>
                    <CustomSelect
                      size="sm"
                      value={aMemberId}
                      onChange={(id) => {
                        setAMemberId(id);
                        const found = members.find((m) => m.id === id);
                        if (found) setAStudentName(found.fullName);
                      }}
                      options={[
                        { value: '', label: '-- Nhập thủ công hoặc chọn từ danh sách --' },
                        ...memberCandidatesForAssign.map((m) => ({
                          value: m.id,
                          label: m.fullName,
                          badge: m.unitCode || m.departmentCode,
                        })),
                      ]}
                      searchable
                      ariaLabel="Chọn nhanh thành viên"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Name (Họ tên) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingRow?.cmsProfileId)}
                      placeholder="Nhập họ tên..."
                      value={aStudentName}
                      onChange={(e) => setAStudentName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Level <span className="text-rose-500">*</span>
                    </label>
                    <CustomSelect
                      size="sm"
                      value={aLevel}
                      onChange={(val) => setALevel(val as EduTrack)}
                      options={EDU_TRACK_ORDER.map((lv) => ({
                        value: lv,
                        label: EDU_TRACK_LABELS[lv],
                      }))}
                      menuMinWidth={140}
                      ariaLabel="Chọn Level"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Stage Progress Controls */}
            {editingRow ? (
              <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-extrabold text-blue-800 dark:text-blue-300">
                      Tiến độ Tham gia (GĐ 1–12)
                    </span>
                    <span className="font-mono font-black text-blue-700 dark:text-blue-300 tabular-nums">
                      {LMS_STAGE_NUMBERS.filter((n) => aStagesDraft[n].participated).length}/12
                    </span>
                  </div>
                  <div className="grid grid-cols-12 gap-1">
                    {LMS_STAGE_NUMBERS.map((n) => {
                      const active = aStagesDraft[n].participated;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setAStagesDraft((prev) => {
                              const nextPart = !prev[n].participated;
                              return {
                                ...prev,
                                [n]: {
                                  participated: nextPart,
                                  completed: nextPart ? prev[n].completed : false,
                                },
                              };
                            })
                          }
                          className={`h-8 rounded-lg border text-[11px] font-bold tabular-nums flex items-center justify-center transition cursor-pointer ${
                            active
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                      Tiến độ Hoàn thành (GĐ 1–12)
                    </span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {LMS_STAGE_NUMBERS.filter((n) => aStagesDraft[n].completed).length}/12
                    </span>
                  </div>
                  <div className="grid grid-cols-12 gap-1">
                    {LMS_STAGE_NUMBERS.map((n) => {
                      const active = aStagesDraft[n].completed;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setAStagesDraft((prev) => {
                              const nextComp = !prev[n].completed;
                              return {
                                ...prev,
                                [n]: {
                                  participated: nextComp ? true : prev[n].participated,
                                  completed: nextComp,
                                },
                              };
                            })
                          }
                          className={`h-8 rounded-lg border text-[11px] font-bold tabular-nums flex items-center justify-center transition cursor-pointer ${
                            active
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Giai đoạn khởi tạo (1–12)
                  </label>
                  <CustomSelect
                    size="sm"
                    value={String(aStage)}
                    onChange={(val) => setAStage(Number(val) as LmsStageNumber)}
                    options={LMS_STAGE_NUMBERS.map((n) => ({
                      value: String(n),
                      label: getLmsStageWeekLabel(n),
                    }))}
                    ariaLabel="Chọn giai đoạn khởi tạo"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !aParticipated;
                      setAParticipated(next);
                      if (!next) setACompleted(false);
                    }}
                    className={`min-h-[42px] px-3 rounded-xl border font-bold flex items-center justify-between cursor-pointer ${
                      aParticipated
                        ? 'bg-blue-50 border-blue-300 text-blue-800 dark:bg-blue-950/60 dark:border-blue-700 dark:text-blue-200'
                        : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Tham gia</span>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                        aParticipated
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {aParticipated && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !aCompleted;
                      setACompleted(next);
                      if (next) setAParticipated(true);
                    }}
                    className={`min-h-[42px] px-3 rounded-xl border font-bold flex items-center justify-between cursor-pointer ${
                      aCompleted
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-200'
                        : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Hoàn thành</span>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                        aCompleted
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {aCompleted && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Tự động đồng bộ sang CMS */}
            {!editingRow && currentUser.role !== 'MEMBER' && onSaveCmsProfile && (
              <button
                type="button"
                onClick={() => setSyncToCmsOnAdd((v) => !v)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Tự động lưu hồ sơ sang CMS (nếu chưa có)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Danh sách sẽ tự động nạp sẵn trên Sheet 1 và CMS, không cần chọn lại.
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                    syncToCmsOnAdd
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {syncToCmsOnAdd && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
              </button>
            )}

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Ghi chú {!editingRow && modalEntryMode === 'MULTI' ? '(áp dụng chung)' : ''}
              </label>
              <input
                type="text"
                placeholder="Ghi chú tiến độ 12 giai đoạn..."
                value={aNote}
                onChange={(e) => setANote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="px-4 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={
                  isSavingAssign ||
                  (!editingRow &&
                    modalEntryMode === 'MULTI' &&
                    currentUser.role !== 'MEMBER' &&
                    Object.keys(selectedMembersMap).length === 0)
                }
                className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSavingAssign
                    ? 'Đang lưu...'
                    : !editingRow &&
                      modalEntryMode === 'MULTI' &&
                      currentUser.role !== 'MEMBER'
                    ? `Thêm ${Object.keys(selectedMembersMap).length} thành viên`
                    : 'Lưu thông tin'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* HỘP XÁC NHẬN AN TOÀN KHI TICK NHANH THEO KV & GĐ */}
      {bulkTickConfirm && (
        <div
          onClick={() => !isBulkTicking && setBulkTickConfirm(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
          >
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                Xác nhận tick nhanh hàng loạt
              </h3>
              <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                Bạn sắp đánh dấu{' '}
                <strong
                  className={
                    bulkTickConfirm.field === 'completed'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-blue-700 dark:text-blue-300'
                  }
                >
                  {bulkTickConfirm.field === 'participated'
                    ? 'Đã Tham gia (✓)'
                    : 'Đã Hoàn thành (✓ kèm Tham gia ✓)'}
                </strong>{' '}
                tại <strong>{getLmsStageWeekLabel(bulkTickConfirm.stageNum)}</strong> cho{' '}
                <strong>{bulkTickConfirm.targetRows.length}</strong> nhân sự thuộc{' '}
                <strong>{bulkTickConfirm.areaLabel}</strong>.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <div className="font-bold text-slate-700 dark:text-slate-200">
                Danh sách áp dụng ({bulkTickConfirm.targetRows.length} người):
              </div>
              <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {bulkTickConfirm.targetRows
                  .slice(0, 6)
                  .map((r) => `${r.name} (${EDU_TRACK_LABELS[r.level]})`)
                  .join(', ')}
                {bulkTickConfirm.targetRows.length > 6 &&
                  ` và ${bulkTickConfirm.targetRows.length - 6} người khác...`}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isBulkTicking}
                onClick={() => setBulkTickConfirm(null)}
                className="px-3.5 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isBulkTicking}
                onClick={handleBulkTickConfirmSubmit}
                className={`px-4 py-2 rounded-xl font-extrabold text-white cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 ${
                  bulkTickConfirm.field === 'completed'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-700 hover:bg-blue-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isBulkTicking
                    ? 'Đang cập nhật...'
                    : `Xác nhận tick (${bulkTickConfirm.targetRows.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE ROW ACTION SHEET */}
      {mobileActionRow && (
        <div
          onClick={() => setMobileActionRow(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                  {mobileActionRow.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {mobileActionRow.companyCode} · KV {mobileActionRow.areaCode || '—'} ·{' '}
                  {EDU_TRACK_LABELS[mobileActionRow.level]} · HT {mobileActionRow.completedStagesCount}/12
                </div>
                {mobileActionRow.note && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Ghi chú: {mobileActionRow.note}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileActionRow(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`grid gap-2 pt-1 ${
                mobileActionRow.allAssignments.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionRow;
                  setMobileActionRow(null);
                  openManualModal({ row: target });
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Sửa 12 GĐ / Ghi chú</span>
              </button>
              {mobileActionRow.allAssignments.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = mobileActionRow;
                    setMobileActionRow(null);
                    setConfirmDelete({
                      title:
                        sheetStageFilter !== 'ALL' &&
                        target.stages[sheetStageFilter]?.assignment
                          ? `Xóa trạng thái ${getLmsStageWeekLabel(
                              sheetStageFilter
                            )} của "${target.name}"?`
                          : `Xóa toàn bộ trạng thái 12 GĐ của "${target.name}"?`,
                      onConfirm: () => handleDeleteRowRecords(target),
                    });
                  }}
                  className="h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa bản ghi</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IN-APP DELETE CONFIRMATION */}
      {confirmDelete && (
        <div
          onClick={() => setConfirmDelete(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="font-extrabold text-sm text-slate-900 dark:text-white">
              Xác nhận thao tác xóa
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{confirmDelete.title}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  await confirmDelete.onConfirm();
                  setConfirmDelete(null);
                  onShowNotification('Đã xóa dữ liệu thành công.');
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Xóa ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
