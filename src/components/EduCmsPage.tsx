import React, { useState, useMemo, useEffect } from 'react';
import {
  BookMarked,
  Users,
  Award,
  FileText,
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  CheckCircle2,
  X,
  Lock,
  BookOpen,
  ExternalLink,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Calendar,
} from 'lucide-react';
import {
  EduCmsProfile,
  EduCmsStage,
  EDU_CMS_STAGE_LABELS,
  EduCurriculumTemplate,
  EduTopicAssignment,
  EduWeeklyTopic,
  EDU_TRACK_ORDER,
  EduTrack,
  Member,
  UserAccount,
  Company,
  Area,
  getRoleLevel,
} from '../types/edulms';
import { CustomSelect } from './CustomSelect';
import {
  canModifyEduRecord,
  canViewEduRecord,
  getScopedAreaOptions,
  getScopedCompanyOptions,
  getScopedMemberOptions,
  isAdminRole,
  normalizeOrgCode,
} from '../utils/rbac';
import { formatEduPercent, normalizeEduText } from '../utils/eduAnalytics';

interface EduCmsPageProps {
  currentUser: UserAccount | null;
  cmsProfiles: EduCmsProfile[];
  topics: EduWeeklyTopic[];
  assignments?: EduTopicAssignment[];
  curriculumTemplates?: EduCurriculumTemplate[];
  templatesRulesMissing?: boolean;
  companies: Company[];
  areas: Area[];
  members?: Member[];
  initialSubTab?: 'PROGRESSION' | 'NGV' | 'TEMPLATES';
  onSaveCmsProfile: (profile: Omit<EduCmsProfile, 'id'>, existingId?: string) => Promise<void>;
  onDeleteCmsProfile: (profileId: string) => Promise<void>;
  onSaveTopic?: (topic: Omit<EduWeeklyTopic, 'id'>, existingId?: string) => Promise<void>;
  onSaveAssignment?: (
    assignment: Omit<EduTopicAssignment, 'id'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteAssignment?: (assignmentId: string) => Promise<void>;
  onSaveCurriculumTemplate?: (
    template: Omit<EduCurriculumTemplate, 'id'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteCurriculumTemplate?: (templateId: string) => Promise<void>;
  onNavigateToLmsTopics?: () => void;
  onOpenAuthModal: () => void;
  onShowNotification: (msg: string) => void;
}

type CmsAudienceGroup = 'td' | 'ntd';
type AttendanceSlotKey = 'c1' | 'c2' | 'visit';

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

const LEVEL_CELL_STYLES: Record<EduCmsStage, string> = {
  TD_MOI:
    'bg-amber-50/90 text-amber-800 border-amber-200/90 hover:bg-amber-100/80 dark:bg-amber-950/45 dark:text-amber-200 dark:border-amber-800/70 dark:hover:bg-amber-900/60',
  TD_I:
    'bg-sky-50/90 text-sky-800 border-sky-200/90 hover:bg-sky-100/80 dark:bg-sky-950/45 dark:text-sky-200 dark:border-sky-800/70 dark:hover:bg-sky-900/60',
  TD_II:
    'bg-emerald-50/90 text-emerald-800 border-emerald-200/90 hover:bg-emerald-100/80 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70 dark:hover:bg-emerald-900/60',
  NGV:
    'bg-indigo-50/90 text-indigo-800 border-indigo-200/90 hover:bg-indigo-100/80 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/70 dark:hover:bg-indigo-900/60',
};

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return getCurrentMonthKey();
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = new Date(y, m + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function parseMonthNumber(monthKey: string): { year: number; month: number } {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

function sanitizeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 128);
}

function getCmsTopicDocId(monthKey: string, group: CmsAudienceGroup, slot: 'c1' | 'c2'): string {
  return sanitizeFirestoreId(`cms_topic_${monthKey}_${group}_${slot}`);
}

function getCmsAttendanceTopicId(
  monthKey: string,
  group: CmsAudienceGroup,
  slot: AttendanceSlotKey
): string {
  return sanitizeFirestoreId(`cms_${monthKey}_${group}_${slot}`);
}

export const EduCmsPage: React.FC<EduCmsPageProps> = ({
  currentUser,
  cmsProfiles,
  topics,
  assignments = [],
  curriculumTemplates = [],
  templatesRulesMissing = false,
  companies,
  areas,
  members = [],
  initialSubTab = 'PROGRESSION',
  onSaveCmsProfile,
  onDeleteCmsProfile,
  onSaveTopic,
  onSaveAssignment,
  onSaveCurriculumTemplate,
  onDeleteCurriculumTemplate,
  onNavigateToLmsTopics,
  onOpenAuthModal,
  onShowNotification,
}) => {
  const roleLevel = getRoleLevel(currentUser?.role);
  const canManageTemplates = roleLevel >= 4; // Cấp 4 (TS, NQ) trở lên
  const isAdmin = isAdminRole(currentUser?.role);

  const [subTab, setSubTab] = useState<'PROGRESSION' | 'NGV' | 'TEMPLATES'>(() =>
    initialSubTab === 'TEMPLATES' && !canManageTemplates ? 'PROGRESSION' : initialSubTab
  );

  useEffect(() => {
    if (initialSubTab === 'TEMPLATES' && !canManageTemplates) {
      setSubTab('PROGRESSION');
    } else {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, canManageTemplates]);

  useEffect(() => {
    if (subTab === 'TEMPLATES' && !canManageTemplates) {
      setSubTab('PROGRESSION');
    }
  }, [subTab, canManageTemplates]);

  // ---------- Monthly Attendance State & Filters ----------
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'TD_MOI' | 'TD_I' | 'TD_II'>('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [savingCellKeys, setSavingCellKeys] = useState<Record<string, boolean>>({});
  const [openLevelMenuProfileId, setOpenLevelMenuProfileId] = useState<string | null>(null);
  const [mobileActionProfile, setMobileActionProfile] = useState<EduCmsProfile | null>(null);

  useEffect(() => {
    if (!openLevelMenuProfileId) return;
    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest?.('[data-cms-popover]')) {
        setOpenLevelMenuProfileId(null);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpenLevelMenuProfileId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openLevelMenuProfileId]);

  // ---------- Monthly 2 Topics Editor Modal ----------
  const [isTopicsModalOpen, setIsTopicsModalOpen] = useState(false);
  const [draftTopic1Title, setDraftTopic1Title] = useState('');
  const [draftTopic2Title, setDraftTopic2Title] = useState('');
  const [isSavingMonthTopics, setIsSavingMonthTopics] = useState(false);

  // ---------- Profile Modal (Multi-select KV + Single/Edit) ----------
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [modalEntryMode, setModalEntryMode] = useState<'MULTI' | 'SINGLE'>('MULTI');
  const [pFullName, setPFullName] = useState('');
  const [pCompanyCode, setPCompanyCode] = useState(
    currentUser?.companyCode || companies[0]?.code || ''
  );
  const [pAreaCode, setPAreaCode] = useState(
    currentUser?.areaCode || areas[0]?.code || ''
  );
  const [pStage, setPStage] = useState<EduCmsStage>('TD_MOI');
  const [pNgvName, setPNgvName] = useState('');
  const [pSpecialty, setPSpecialty] = useState('');
  const [pNote, setPNote] = useState('');
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Record<string, boolean>>({});
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // ---------- Master Curriculum Template Library State (Level 4+ · TĐM → TĐ-II & NTĐ) ----------
  const [templateGroupFilter, setTemplateGroupFilter] = useState<'ALL' | 'TD_GROUP' | 'NGV'>('ALL');
  const [tplSearchQuery, setTplSearchQuery] = useState('');
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplGroup, setTplGroup] = useState<'TD_GROUP' | 'NGV'>('TD_GROUP');
  const [tplOriginalTrack, setTplOriginalTrack] = useState<EduTrack>('TD_MOI');
  const [tplLessonCode, setTplLessonCode] = useState('');
  const [tplTitle, setTplTitle] = useState('');
  const [tplSummary, setTplSummary] = useState('');
  const [tplObjectives, setTplObjectives] = useState('');
  const [tplCurriculum, setTplCurriculum] = useState('');
  const [tplRefs, setTplRefs] = useState('');
  const [showTemplateAdvanced, setShowTemplateAdvanced] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  const templateCounts = useMemo(() => {
    let tdCount = 0;
    let ntdCount = 0;
    curriculumTemplates.forEach((t) => {
      if (t.track === 'NGV') ntdCount += 1;
      else tdCount += 1;
    });
    return { all: curriculumTemplates.length, td: tdCount, ntd: ntdCount };
  }, [curriculumTemplates]);

  const sortedTemplates = useMemo(() => {
    const q = normalizeEduText(tplSearchQuery);
    return [...curriculumTemplates]
      .filter((t) => {
        if (templateGroupFilter === 'NGV' && t.track !== 'NGV') return false;
        if (templateGroupFilter === 'TD_GROUP' && t.track === 'NGV') return false;
        if (q) {
          const hay = `${t.lessonCode || ''} ${t.title} ${t.summary || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aIsNtd = a.track === 'NGV' ? 1 : 0;
        const bIsNtd = b.track === 'NGV' ? 1 : 0;
        if (aIsNtd !== bIsNtd) return aIsNtd - bIsNtd;
        const codeCmp = (a.lessonCode || '').localeCompare(b.lessonCode || '', 'vi', {
          numeric: true,
        });
        if (codeCmp !== 0) return codeCmp;
        const trackOrderA = EDU_TRACK_ORDER.indexOf(a.track);
        const trackOrderB = EDU_TRACK_ORDER.indexOf(b.track);
        if (trackOrderA !== trackOrderB) return trackOrderA - trackOrderB;
        return a.title.localeCompare(b.title, 'vi');
      });
  }, [curriculumTemplates, templateGroupFilter, tplSearchQuery]);

  const startCreateTemplate = () => {
    if (!canManageTemplates) return;
    setEditingTemplateId(null);
    const defaultGroup: 'TD_GROUP' | 'NGV' =
      templateGroupFilter === 'NGV' ? 'NGV' : 'TD_GROUP';
    setTplGroup(defaultGroup);
    setTplOriginalTrack(defaultGroup === 'NGV' ? 'NGV' : 'TD_MOI');
    setTplLessonCode('');
    setTplTitle('');
    setTplSummary('');
    setTplObjectives('');
    setTplCurriculum('');
    setTplRefs('');
    setShowTemplateAdvanced(false);
    setIsTemplateModalOpen(true);
  };

  const openTemplateModal = (tpl: EduCurriculumTemplate) => {
    setEditingTemplateId(tpl.id);
    const group: 'TD_GROUP' | 'NGV' = tpl.track === 'NGV' ? 'NGV' : 'TD_GROUP';
    setTplGroup(group);
    setTplOriginalTrack(tpl.track);
    setTplLessonCode(tpl.lessonCode || '');
    setTplTitle(tpl.title || '');
    setTplSummary(tpl.summary || '');
    setTplObjectives(tpl.learningObjectives || '');
    setTplCurriculum(tpl.curriculumContent || '');
    setTplRefs(tpl.referenceLinks || '');
    setShowTemplateAdvanced(
      Boolean(
        tpl.summary?.trim() ||
          tpl.learningObjectives?.trim() ||
          tpl.referenceLinks?.trim()
      )
    );
    setIsTemplateModalOpen(true);
  };

  const handleSaveTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTemplates || !onSaveCurriculumTemplate || !currentUser) return;
    if (!tplTitle.trim()) {
      onShowNotification('Vui lòng nhập Tên Giáo trình / Bài học.');
      return;
    }
    setIsSavingTemplate(true);
    try {
      const nowIso = new Date().toISOString();
      const existing = editingTemplateId
        ? curriculumTemplates.find((t) => t.id === editingTemplateId) || null
        : null;
      const resolvedTrack: EduTrack =
        tplGroup === 'NGV'
          ? 'NGV'
          : existing && tplOriginalTrack !== 'NGV'
          ? tplOriginalTrack
          : 'TD_MOI';

      await onSaveCurriculumTemplate(
        {
          track: resolvedTrack,
          lessonCode: tplLessonCode.trim().slice(0, 30),
          title: tplTitle.trim().slice(0, 200),
          summary: tplSummary.trim().slice(0, 1000),
          learningObjectives: tplObjectives.trim().slice(0, 1000),
          curriculumContent: tplCurriculum.trim().slice(0, 20000),
          referenceLinks: tplRefs.trim().slice(0, 1000),
          createdBy: existing?.createdBy || currentUser.fullName.slice(0, 100),
          updatedBy: currentUser.fullName.slice(0, 100),
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        },
        existing?.id
      );
      setIsTemplateModalOpen(false);
      onShowNotification(
        existing
          ? 'Đã cập nhật Giáo trình mẫu trong Kho!'
          : 'Đã thêm Giáo trình mới vào Kho chuẩn!'
      );
    } catch (err: any) {
      onShowNotification(`Lỗi lưu giáo trình: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setIsSavingTemplate(false);
    }
  };

  // ---------- RBAC Scoped Filters & Personnel Lists ----------
  const scopedFilterCompanies = useMemo(
    () => getScopedCompanyOptions(currentUser, companies, members),
    [currentUser, companies, members]
  );

  const scopedFilterAreas = useMemo(
    () =>
      getScopedAreaOptions(
        currentUser,
        areas,
        companyFilter === 'ALL' ? '' : companyFilter,
        members
      ),
    [currentUser, areas, companyFilter, members]
  );

  useEffect(() => {
    if (
      companyFilter !== 'ALL' &&
      !scopedFilterCompanies.some(
        (c) => normalizeOrgCode(c.code) === normalizeOrgCode(companyFilter)
      )
    ) {
      setCompanyFilter('ALL');
      setAreaFilter('ALL');
    }
  }, [scopedFilterCompanies, companyFilter]);

  useEffect(() => {
    if (
      areaFilter !== 'ALL' &&
      !scopedFilterAreas.some((a) => normalizeOrgCode(a.code) === normalizeOrgCode(areaFilter))
    ) {
      setAreaFilter('ALL');
    }
  }, [scopedFilterAreas, areaFilter]);

  const scopedCmsProfiles = useMemo(
    () => cmsProfiles.filter((p) => canViewEduRecord(currentUser, p)),
    [cmsProfiles, currentUser]
  );

  const tdGroupList = useMemo(
    () => scopedCmsProfiles.filter((p) => p.stage !== 'NGV'),
    [scopedCmsProfiles]
  );
  const ntdList = useMemo(
    () => scopedCmsProfiles.filter((p) => p.stage === 'NGV'),
    [scopedCmsProfiles]
  );

  const orgScopedTdGroup = useMemo(() => {
    return tdGroupList.filter((p) => {
      if (
        companyFilter !== 'ALL' &&
        normalizeOrgCode(p.companyCode) !== normalizeOrgCode(companyFilter)
      ) {
        return false;
      }
      if (
        areaFilter !== 'ALL' &&
        normalizeOrgCode(p.areaCode) !== normalizeOrgCode(areaFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [tdGroupList, companyFilter, areaFilter]);

  const filteredTdGroup = useMemo(() => {
    return orgScopedTdGroup
      .filter((p) => {
        if (stageFilter !== 'ALL' && p.stage !== stageFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          return (
            p.fullName.toLowerCase().includes(q) ||
            p.areaCode.toLowerCase().includes(q) ||
            p.companyCode.toLowerCase().includes(q) ||
            (p.note || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort(
        (a, b) =>
          (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true }) ||
          a.fullName.localeCompare(b.fullName, 'vi')
      );
  }, [orgScopedTdGroup, stageFilter, searchQuery]);

  const filteredNtdGroup = useMemo(() => {
    return ntdList
      .filter((p) => {
        if (
          companyFilter !== 'ALL' &&
          normalizeOrgCode(p.companyCode) !== normalizeOrgCode(companyFilter)
        ) {
          return false;
        }
        if (
          areaFilter !== 'ALL' &&
          normalizeOrgCode(p.areaCode) !== normalizeOrgCode(areaFilter)
        ) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          return (
            p.fullName.toLowerCase().includes(q) ||
            p.areaCode.toLowerCase().includes(q) ||
            p.companyCode.toLowerCase().includes(q) ||
            (p.specialty || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort(
        (a, b) =>
          (a.areaCode || '').localeCompare(b.areaCode || '', 'vi', { numeric: true }) ||
          a.fullName.localeCompare(b.fullName, 'vi')
      );
  }, [ntdList, companyFilter, areaFilter, searchQuery]);

  const activeAudienceGroup: CmsAudienceGroup = subTab === 'NGV' ? 'ntd' : 'td';
  const displayedProfiles = subTab === 'NGV' ? filteredNtdGroup : filteredTdGroup;
  const { year: selectedYearNum, month: selectedMonthNum } = parseMonthNumber(selectedMonth);

  // ---------- Monthly 2 Topics Resolution ----------
  const monthTopicRecords = useMemo(() => {
    const id1 = getCmsTopicDocId(selectedMonth, activeAudienceGroup, 'c1');
    const id2 = getCmsTopicDocId(selectedMonth, activeAudienceGroup, 'c2');
    const isNtd = activeAudienceGroup === 'ntd';

    const t1 =
      topics.find((t) => t.id === id1) ||
      topics.find(
        (t) =>
          t.weekLabel === selectedMonth &&
          t.weekNumber === 1 &&
          (isNtd ? t.track === 'NGV' : t.track !== 'NGV')
      ) ||
      null;
    const t2 =
      topics.find((t) => t.id === id2) ||
      topics.find(
        (t) =>
          t.weekLabel === selectedMonth &&
          t.weekNumber === 2 &&
          (isNtd ? t.track === 'NGV' : t.track !== 'NGV')
      ) ||
      null;

    const rawTitle1 = (t1?.topicTitle || '').trim();
    const rawTitle2 = (t2?.topicTitle || '').trim();

    return {
      id1,
      id2,
      t1,
      t2,
      subtitle1: rawTitle1 && rawTitle1.toLowerCase() !== 'chủ đề 1' ? rawTitle1 : '',
      subtitle2: rawTitle2 && rawTitle2.toLowerCase() !== 'chủ đề 2' ? rawTitle2 : '',
      display1: rawTitle1 || 'Chủ đề 1',
      display2: rawTitle2 || 'Chủ đề 2',
    };
  }, [topics, selectedMonth, activeAudienceGroup]);

  const openMonthTopicsModal = () => {
    if (!canManageTemplates) return;
    setDraftTopic1Title(monthTopicRecords.subtitle1);
    setDraftTopic2Title(monthTopicRecords.subtitle2);
    setIsTopicsModalOpen(true);
  };

  const handleSaveMonthTopicsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTemplates || !onSaveTopic || !currentUser) return;
    setIsSavingMonthTopics(true);
    try {
      const nowIso = new Date().toISOString();
      const trackForTopic: EduTrack = activeAudienceGroup === 'ntd' ? 'NGV' : 'TD_MOI';
      const title1 = (draftTopic1Title.trim() || 'Chủ đề 1').slice(0, 200);
      const title2 = (draftTopic2Title.trim() || 'Chủ đề 2').slice(0, 200);
      const startDate = `${selectedMonth}-01`;
      const endDate = `${selectedMonth}-28`;

      await Promise.all([
        onSaveTopic(
          {
            weekNumber: 1,
            year: selectedYearNum,
            weekLabel: selectedMonth,
            startDate,
            endDate,
            track: trackForTopic,
            companyCode: 'ALL',
            areaCode: 'ALL',
            topicTitle: title1,
            summary: monthTopicRecords.t1?.summary || '',
            curriculumContent: monthTopicRecords.t1?.curriculumContent || '',
            createdBy: monthTopicRecords.t1?.createdBy || currentUser.fullName.slice(0, 100),
            createdAt: monthTopicRecords.t1?.createdAt || nowIso,
            updatedAt: nowIso,
          },
          monthTopicRecords.t1?.id || monthTopicRecords.id1
        ),
        onSaveTopic(
          {
            weekNumber: 2,
            year: selectedYearNum,
            weekLabel: selectedMonth,
            startDate,
            endDate,
            track: trackForTopic,
            companyCode: 'ALL',
            areaCode: 'ALL',
            topicTitle: title2,
            summary: monthTopicRecords.t2?.summary || '',
            curriculumContent: monthTopicRecords.t2?.curriculumContent || '',
            createdBy: monthTopicRecords.t2?.createdBy || currentUser.fullName.slice(0, 100),
            createdAt: monthTopicRecords.t2?.createdAt || nowIso,
            updatedAt: nowIso,
          },
          monthTopicRecords.t2?.id || monthTopicRecords.id2
        ),
      ]);
      setIsTopicsModalOpen(false);
      onShowNotification(`Đã cập nhật tên 2 chủ đề CMS tháng ${selectedMonthNum}!`);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('permission')) {
        onShowNotification(
          'Chưa có quyền ghi edu_topics trên Firestore Rules cho cấp 4+. Admin hãy Publish lại file firestore.rules.'
        );
      } else {
        onShowNotification(`Lỗi lưu tên chủ đề tháng: ${msg || 'Thử lại sau'}`);
      }
    } finally {
      setIsSavingMonthTopics(false);
    }
  };

  // ---------- Attendance Lookup & Toggle (Chủ đề 1, Chủ đề 2, Thăm viếng) ----------
  const slotTopicIds = useMemo(
    () => ({
      c1: getCmsAttendanceTopicId(selectedMonth, activeAudienceGroup, 'c1'),
      c2: getCmsAttendanceTopicId(selectedMonth, activeAudienceGroup, 'c2'),
      visit: getCmsAttendanceTopicId(selectedMonth, activeAudienceGroup, 'visit'),
    }),
    [selectedMonth, activeAudienceGroup]
  );

  const rowAttendanceMap = useMemo(() => {
    const map = new Map<
      string,
      {
        c1: boolean;
        c2: boolean;
        visit: boolean;
        c1Assign?: EduTopicAssignment;
        c2Assign?: EduTopicAssignment;
        visitAssign?: EduTopicAssignment;
      }
    >();

    const relevantAssigns = assignments.filter(
      (a) =>
        a.topicId === slotTopicIds.c1 ||
        a.topicId === slotTopicIds.c2 ||
        a.topicId === slotTopicIds.visit
    );

    const findMatch = (p: EduCmsProfile, targetTopicId: string): EduTopicAssignment | undefined => {
      const pName = normalizeEduText(p.fullName);
      const pArea = normalizeOrgCode(p.areaCode || 'Chung');
      const pComp = normalizeOrgCode(p.companyCode);
      const candidates = relevantAssigns.filter((a) => {
        if (a.topicId !== targetTopicId) return false;
        if (a.cmsProfileId && a.cmsProfileId === p.id) return true;
        const sameName = normalizeEduText(a.studentName) === pName;
        const sameArea = normalizeOrgCode(a.areaCode) === pArea;
        const sameComp = !pComp || !a.companyCode || normalizeOrgCode(a.companyCode) === pComp;
        return sameName && sameArea && sameComp;
      });
      if (candidates.length === 0) return undefined;
      return [...candidates].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
    };

    const isPresent = (a?: EduTopicAssignment): boolean =>
      Boolean(
        a &&
          (a.participated === true ||
            a.completed === true ||
            a.status === 'IN_PROGRESS' ||
            a.status === 'COMPLETED')
      );

    displayedProfiles.forEach((p) => {
      const c1Assign = findMatch(p, slotTopicIds.c1);
      const c2Assign = findMatch(p, slotTopicIds.c2);
      const visitAssign = findMatch(p, slotTopicIds.visit);
      map.set(p.id, {
        c1: isPresent(c1Assign),
        c2: isPresent(c2Assign),
        visit: Boolean(
          visitAssign &&
            (isPresent(visitAssign) || visitAssign.note?.trim().toUpperCase() === 'O')
        ),
        c1Assign,
        c2Assign,
        visitAssign,
      });
    });

    return map;
  }, [assignments, displayedProfiles, slotTopicIds]);

  const liveCounts = useMemo(() => {
    let c1Count = 0;
    let c2Count = 0;
    let visitCount = 0;
    displayedProfiles.forEach((p) => {
      const st = rowAttendanceMap.get(p.id);
      if (st?.c1) c1Count += 1;
      if (st?.c2) c2Count += 1;
      if (st?.visit) visitCount += 1;
    });
    const total = displayedProfiles.length;
    const calcPct = (n: number): number | null =>
      total > 0 ? Math.round((n / total) * 1000) / 10 : null;
    return {
      total,
      c1: c1Count,
      c2: c2Count,
      visit: visitCount,
      c1Rate: calcPct(c1Count),
      c2Rate: calcPct(c2Count),
      visitRate: calcPct(visitCount),
    };
  }, [displayedProfiles, rowAttendanceMap]);

  const canModifyProfile = (p: EduCmsProfile): boolean =>
    canModifyEduRecord(currentUser, p);

  const handleToggleAttendanceCell = async (p: EduCmsProfile, slot: AttendanceSlotKey) => {
    if (!currentUser || !onSaveAssignment || !canModifyProfile(p)) {
      onShowNotification('Bạn không có quyền điểm danh cho nhân sự này.');
      return;
    }
    const lockKey = `${p.id}_${slot}_${selectedMonth}_${activeAudienceGroup}`;
    if (savingCellKeys[lockKey]) return;

    const currentRowState = rowAttendanceMap.get(p.id);
    const curVal =
      slot === 'c1'
        ? Boolean(currentRowState?.c1)
        : slot === 'c2'
        ? Boolean(currentRowState?.c2)
        : Boolean(currentRowState?.visit);
    const nextVal = !curVal;

    const existing =
      slot === 'c1'
        ? currentRowState?.c1Assign
        : slot === 'c2'
        ? currentRowState?.c2Assign
        : currentRowState?.visitAssign;

    const topicId = slotTopicIds[slot];
    const deterministicId = sanitizeFirestoreId(
      `cmsasg_${selectedMonth}_${activeAudienceGroup}_${slot}_${p.id}`
    );
    const nowIso = new Date().toISOString();
    const safeArea = (existing?.areaCode || p.areaCode || currentUser.areaCode || 'Chung')
      .trim()
      .slice(0, 40);
    const safeCompany = (existing?.companyCode || p.companyCode || currentUser.companyCode || 'HT')
      .trim()
      .slice(0, 30);
    const safeTitle =
      slot === 'c1'
        ? monthTopicRecords.display1
        : slot === 'c2'
        ? monthTopicRecords.display2
        : 'Thăm viếng';

    setSavingCellKeys((prev) => ({ ...prev, [lockKey]: true }));
    try {
      await onSaveAssignment(
        {
          topicId,
          track: p.stage,
          weekLabel: selectedMonth,
          topicTitle: safeTitle.slice(0, 200),
          companyCode: safeCompany,
          areaCode: safeArea,
          cmsProfileId: existing?.cmsProfileId || p.id,
          studentName: (existing?.studentName || p.fullName).trim().slice(0, 120),
          assignedByUid: existing?.assignedByUid || currentUser.id,
          assignedByName: (existing?.assignedByName || currentUser.fullName).slice(0, 100),
          status: nextVal ? 'IN_PROGRESS' : 'REGISTERED',
          participated: nextVal,
          completed: false,
          note: slot === 'visit' ? (nextVal ? 'O' : '') : nextVal ? 'Tham dự' : '',
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        },
        existing?.id || deterministicId
      );
    } catch (err: any) {
      onShowNotification(`Lỗi lưu điểm danh: ${err?.message || 'Vui lòng thử lại'}`);
    } finally {
      setSavingCellKeys((prev) => {
        const next = { ...prev };
        delete next[lockKey];
        return next;
      });
    }
  };

  const handleChangeProfileLevel = async (p: EduCmsProfile, nextStage: EduCmsStage) => {
    setOpenLevelMenuProfileId(null);
    if (!currentUser || !canModifyProfile(p) || p.stage === nextStage) return;
    const lockKey = `${p.id}_level`;
    if (savingCellKeys[lockKey]) return;
    setSavingCellKeys((prev) => ({ ...prev, [lockKey]: true }));
    try {
      await onSaveCmsProfile(
        {
          fullName: p.fullName,
          companyCode: p.companyCode,
          areaCode: p.areaCode,
          stage: nextStage,
          ngvName: nextStage === 'NGV' ? p.fullName : p.ngvName || '',
          specialty: p.specialty || '',
          currentTopicId: p.currentTopicId,
          currentTopicTitle: p.currentTopicTitle,
          note: p.note || '',
          ownerUid: p.ownerUid,
          updatedBy: currentUser.fullName.slice(0, 100),
          createdAt: p.createdAt,
          updatedAt: new Date().toISOString(),
        },
        p.id
      );
      onShowNotification(`Đã đổi Level "${p.fullName}" sang ${EDU_CMS_STAGE_LABELS[nextStage]}.`);
    } catch (err: any) {
      onShowNotification(`Lỗi đổi Level: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setSavingCellKeys((prev) => {
        const next = { ...prev };
        delete next[lockKey];
        return next;
      });
    }
  };

  // ---------- Profile Create / Edit Modal Helpers ----------
  const scopedCompanyOptions = useMemo(
    () => getScopedCompanyOptions(currentUser, companies, members),
    [currentUser, companies, members]
  );

  const scopedAreaOptions = useMemo(
    () => getScopedAreaOptions(currentUser, areas, pCompanyCode, members),
    [currentUser, areas, pCompanyCode, members]
  );

  const scopedMembersForModal = useMemo(
    () =>
      members.filter((m) =>
        canViewEduRecord(currentUser, {
          companyCode: m.companyCode,
          areaCode: m.areaCode,
          memberId: m.id,
        })
      ),
    [members, currentUser]
  );

  const modalMemberCandidates = useMemo(
    () => getScopedMemberOptions(scopedMembersForModal, pCompanyCode, pAreaCode),
    [scopedMembersForModal, pCompanyCode, pAreaCode]
  );

  const filteredModalMemberCandidates = useMemo(() => {
    const q = normalizeEduText(memberSearchQuery);
    if (!q) return modalMemberCandidates;
    return modalMemberCandidates.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q) ||
        (m.areaCode || '').toLowerCase().includes(q)
    );
  }, [modalMemberCandidates, memberSearchQuery]);

  const existingCmsStageMap = useMemo(() => {
    const map = new Map<string, EduCmsStage>();
    cmsProfiles.forEach((p) => {
      const k = `${normalizeOrgCode(p.companyCode)}|${normalizeOrgCode(
        p.areaCode
      )}|${normalizeEduText(p.fullName)}`;
      if (!map.has(k)) {
        map.set(k, p.stage);
      }
    });
    return map;
  }, [cmsProfiles]);

  const openCreateModal = (defaultStage: EduCmsStage) => {
    setEditingProfileId(null);
    setPFullName('');
    const prefComp =
      companyFilter !== 'ALL'
        ? companyFilter
        : currentUser?.companyCode || scopedCompanyOptions[0]?.code || companies[0]?.code || '';
    const defComp =
      scopedCompanyOptions.find((c) => normalizeOrgCode(c.code) === normalizeOrgCode(prefComp))
        ?.code ||
      scopedCompanyOptions[0]?.code ||
      prefComp;
    const defAreas = getScopedAreaOptions(currentUser, areas, defComp, members);
    const prefArea =
      areaFilter !== 'ALL' ? areaFilter : currentUser?.areaCode || defAreas[0]?.code || '';
    const defArea =
      defAreas.find((a) => normalizeOrgCode(a.code) === normalizeOrgCode(prefArea))?.code ||
      defAreas[0]?.code ||
      prefArea ||
      areas[0]?.code ||
      '';
    setPCompanyCode(defComp);
    setPAreaCode(defArea);
    setPStage(defaultStage);
    setPNgvName('');
    setPSpecialty('');
    setPNote('');
    setMemberSearchQuery('');
    setSelectedMemberIds({});
    setModalEntryMode(currentUser?.role !== 'MEMBER' ? 'MULTI' : 'SINGLE');
    setIsModalOpen(true);
  };

  const openEditModal = (p: EduCmsProfile) => {
    setEditingProfileId(p.id);
    setModalEntryMode('SINGLE');
    setPFullName(p.fullName);
    setPCompanyCode(p.companyCode);
    setPAreaCode(p.areaCode);
    setPStage(p.stage);
    setPNgvName(p.ngvName || '');
    setPSpecialty(p.specialty || '');
    setPNote(p.note || '');
    setSelectedMemberIds({});
    setIsModalOpen(true);
  };

  const handleSaveProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (!editingProfileId && modalEntryMode === 'MULTI' && currentUser.role !== 'MEMBER') {
      const chosenIds = Object.keys(selectedMemberIds).filter((id) => selectedMemberIds[id]);
      if (chosenIds.length === 0) {
        onShowNotification('Vui lòng tích chọn ít nhất 1 thành viên trong danh sách.');
        return;
      }
      const chosenMembers = chosenIds
        .map((id) => members.find((m) => m.id === id))
        .filter((m): m is Member => Boolean(m));

      if (chosenMembers.length === 0) {
        onShowNotification('Không tìm thấy thông tin thành viên đã chọn.');
        return;
      }

      setIsSavingProfile(true);
      try {
        const nowIso = new Date().toISOString();
        await Promise.all(
          chosenMembers.map((m) => {
            const comp = (pCompanyCode || m.companyCode || currentUser.companyCode || 'HT').slice(
              0,
              30
            );
            const area = (pAreaCode || m.areaCode || currentUser.areaCode || 'Chung')
              .trim()
              .slice(0, 40);
            const fullName = m.fullName.trim().slice(0, 120);
            return onSaveCmsProfile({
              fullName,
              companyCode: comp,
              areaCode: area,
              stage: pStage,
              ngvName: (pStage === 'NGV' ? fullName : pNgvName.trim()).slice(0, 120),
              specialty: pSpecialty.trim().slice(0, 200),
              note: pNote.trim().slice(0, 500),
              ownerUid: currentUser.id,
              updatedBy: currentUser.fullName.slice(0, 100),
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          })
        );
        setIsModalOpen(false);
        setSelectedMemberIds({});
        onShowNotification(
          `Đã thêm ${chosenMembers.length} nhân sự (${EDU_CMS_STAGE_LABELS[pStage]}) vào CMS!`
        );
      } catch (err: any) {
        onShowNotification(`Lỗi lưu CMS hàng loạt: ${err?.message || 'Thử lại sau'}`);
      } finally {
        setIsSavingProfile(false);
      }
      return;
    }

    if (!pFullName.trim()) {
      onShowNotification('Vui lòng nhập họ tên.');
      return;
    }
    setIsSavingProfile(true);
    try {
      const existing = editingProfileId
        ? cmsProfiles.find((x) => x.id === editingProfileId)
        : null;
      const nowIso = new Date().toISOString();
      const safeName = pFullName.trim().slice(0, 120);
      await onSaveCmsProfile(
        {
          fullName: safeName,
          companyCode: pCompanyCode.slice(0, 30),
          areaCode: pAreaCode.trim().slice(0, 40),
          stage: pStage,
          ngvName: (pStage === 'NGV' ? safeName : pNgvName.trim()).slice(0, 120),
          specialty: pSpecialty.trim().slice(0, 200),
          currentTopicId: existing?.currentTopicId,
          currentTopicTitle: existing?.currentTopicTitle,
          note: pNote.trim().slice(0, 500),
          ownerUid: existing?.ownerUid || currentUser.id,
          updatedBy: currentUser.fullName.slice(0, 100),
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        },
        editingProfileId || undefined
      );
      setIsModalOpen(false);
      onShowNotification(
        editingProfileId ? 'Đã cập nhật hồ sơ CMS!' : 'Đã thêm nhân sự CMS mới!'
      );
    } catch (err: any) {
      onShowNotification(`Lỗi lưu CMS: ${err?.message || 'Thử lại sau'}`);
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 max-w-md mx-auto text-center shadow-sm border border-slate-200 dark:border-slate-800 my-10">
        <div className="w-16 h-16 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8" />
        </div>
        <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">
          Đăng nhập để truy cập Edu CMS
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          Điểm danh giáo dục trực tiếp hàng tháng cho nhóm <strong>TĐM – TĐ2</strong> và <strong>NTĐ</strong>.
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

  const templatesForCurrentAudience = curriculumTemplates.filter((t) =>
    activeAudienceGroup === 'ntd' ? t.track === 'NGV' : t.track !== 'NGV'
  );

  return (
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Compact Header, Audience Switcher & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2 min-w-0 mr-auto">
            <BookMarked className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
            <span className="truncate">Điểm danh Edu CMS</span>
          </h1>

          {subTab !== 'TEMPLATES' && canManageTemplates && onSaveTopic && (
            <button
              type="button"
              onClick={openMonthTopicsModal}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Tên 2 chủ đề T{selectedMonthNum}</span>
            </button>
          )}

          {subTab !== 'TEMPLATES' && currentUser.role !== 'MEMBER' && (
            <button
              type="button"
              onClick={() => openCreateModal(subTab === 'NGV' ? 'NGV' : 'TD_MOI')}
              className="px-3 h-9 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{subTab === 'NGV' ? 'Thêm NTĐ' : 'Thêm TĐ'}</span>
            </button>
          )}

          {subTab === 'TEMPLATES' && canManageTemplates && (
            <button
              type="button"
              onClick={startCreateTemplate}
              className="px-3 sm:px-3.5 h-9 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo Giáo trình</span>
            </button>
          )}
        </div>

        {/* Sub-tab Switcher: 2 tabs for level <4, 3 tabs for level >=4 */}
        <div
          className={`grid gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 ${
            canManageTemplates ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => setSubTab('PROGRESSION')}
            className={`h-9 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              subTab === 'PROGRESSION'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="truncate tabular-nums">TĐM – TĐ2 ({tdGroupList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('NGV')}
            className={`h-9 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              subTab === 'NGV'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="truncate tabular-nums">NTĐ ({ntdList.length})</span>
          </button>

          {canManageTemplates && (
            <button
              type="button"
              onClick={() => setSubTab('TEMPLATES')}
              className={`h-9 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                subTab === 'TEMPLATES'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate sm:hidden tabular-nums">
                Giáo trình ({curriculumTemplates.length})
              </span>
              <span className="truncate hidden sm:inline tabular-nums">
                Kho Giáo trình ({curriculumTemplates.length})
              </span>
            </button>
          )}
        </div>

        {/* Filters */}
        {subTab !== 'TEMPLATES' ? (
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs">
            {/* Month Stepper + Input */}
            <div className="col-span-2 sm:col-span-3 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                title="Tháng trước"
                aria-label="Tháng trước"
                className="w-8 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="relative flex-1 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none hidden sm:block" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                  aria-label="Chọn tháng điểm danh CMS"
                  className="w-full h-9 px-2.5 sm:pl-8 pr-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                title="Tháng sau"
                aria-label="Tháng sau"
                className="w-8 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Search */}
            <div
              className={`col-span-2 relative ${
                subTab === 'PROGRESSION' ? 'sm:col-span-3' : 'sm:col-span-5'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm họ tên, khu vực..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {/* Level filter for TĐM - TĐ2 */}
            {subTab === 'PROGRESSION' && (
              <div className="col-span-2 sm:col-span-2">
                <CustomSelect
                  size="sm"
                  value={stageFilter}
                  onChange={(val) => setStageFilter(val as 'ALL' | 'TD_MOI' | 'TD_I' | 'TD_II')}
                  options={[
                    { value: 'ALL', label: 'Tất cả Level' },
                    { value: 'TD_MOI', label: 'TĐM' },
                    { value: 'TD_I', label: 'TĐ-I' },
                    { value: 'TD_II', label: 'TĐ-II' },
                  ]}
                  ariaLabel="Lọc theo Level"
                />
              </div>
            )}

            {/* Sion filter */}
            <div className="col-span-1 sm:col-span-2">
              <CustomSelect
                size="sm"
                value={companyFilter}
                onChange={(nextComp) => {
                  setCompanyFilter(nextComp);
                  setAreaFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: 'Tất cả Sion' },
                  ...scopedFilterCompanies.map((c) => ({
                    value: c.code,
                    label: c.name,
                    badge: c.code,
                  })),
                ]}
                ariaLabel="Lọc Sion"
              />
            </div>

            {/* Area filter */}
            <div className="col-span-1 sm:col-span-2">
              <CustomSelect
                size="sm"
                value={areaFilter}
                onChange={setAreaFilter}
                options={[
                  { value: 'ALL', label: 'Tất cả KV' },
                  ...scopedFilterAreas.map((a) => ({
                    value: a.code,
                    label: `KV ${a.code}`,
                    badge: a.companyCode,
                  })),
                ]}
                ariaLabel="Lọc Khu vực"
              />
            </div>
          </div>
        ) : (
          /* Filters for Curriculum Templates (Level 4+ only) */
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 shrink-0">
              {(
                [
                  { id: 'ALL', label: `Tất cả (${templateCounts.all})` },
                  { id: 'TD_GROUP', label: `TĐM → TĐ-II (${templateCounts.td})` },
                  { id: 'NGV', label: `NTĐ (${templateCounts.ntd})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTemplateGroupFilter(tab.id)}
                  className={`h-8 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                    templateGroupFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã bài, tên giáo trình..."
                value={tplSearchQuery}
                onChange={(e) => setTplSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {onNavigateToLmsTopics && (
              <button
                type="button"
                onClick={onNavigateToLmsTopics}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở LMS</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* ATTENDANCE WORKSPACE: TĐM – TĐ2  &  NTĐ                               */}
      {/* ===================================================================== */}
      {subTab !== 'TEMPLATES' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
          {/* Modernized 2-Part Top Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-12 rounded-t-[15px] overflow-hidden border-b border-slate-200/80 dark:border-slate-800">
            <div className="sm:col-span-5 bg-amber-50/90 dark:bg-amber-950/35 px-3 py-2.5 flex items-center justify-center text-center border-b sm:border-b-0 sm:border-r border-slate-200/80 dark:border-slate-800">
              <span className="text-[13px] sm:text-sm font-black tracking-wide text-amber-900 dark:text-amber-200 uppercase">
                ĐIỂM DANH CMS
              </span>
            </div>
            <div className="sm:col-span-7 bg-gradient-to-r from-sky-50 to-indigo-50/90 dark:from-sky-950/40 dark:to-indigo-950/45 px-3 py-2.5 flex items-center justify-center text-center">
              <span className="text-[13px] sm:text-sm font-black tracking-wide text-indigo-900 dark:text-indigo-200 uppercase tabular-nums">
                THÁNG {selectedMonthNum} - DÀNH CHO{' '}
                {subTab === 'NGV' ? 'NTĐ' : 'TĐM - TĐ2'}
              </span>
            </div>
          </div>

          {displayedProfiles.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
              <p>
                Chưa có nhân sự nào khớp bộ lọc trong danh sách{' '}
                <strong>{subTab === 'NGV' ? 'NTĐ' : 'TĐM – TĐ2'}</strong>.
              </p>
              {currentUser.role !== 'MEMBER' && (
                <button
                  type="button"
                  onClick={() => openCreateModal(subTab === 'NGV' ? 'NGV' : 'TD_MOI')}
                  className="px-4 h-9 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{subTab === 'NGV' ? 'Thêm NTĐ đầu tiên' : 'Thêm TĐ đầu tiên'}</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* MOBILE COMPACT 1-LINE TABLE (< md) — STICKY HEADER + NO HORIZONTAL SCROLL */}
              <div className="md:hidden">
                <div className="sticky top-16 z-20 bg-white dark:bg-slate-900 shadow-xs border-b border-slate-200/80 dark:border-slate-800">
                  {/* Mobile Soft Summary Strip */}
                  <div className="bg-rose-50/95 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-b border-rose-200/70 dark:border-rose-900/60 px-2 py-1 flex items-center justify-between gap-1 text-[10px] font-extrabold tabular-nums">
                    <span className="whitespace-nowrap shrink-0">SL: {liveCounts.total}</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="whitespace-nowrap">
                        CĐ1: {liveCounts.c1} ({formatEduPercent(liveCounts.c1Rate)})
                      </span>
                      <span className="whitespace-nowrap">
                        CĐ2: {liveCounts.c2} ({formatEduPercent(liveCounts.c2Rate)})
                      </span>
                      <span className="whitespace-nowrap">
                        Thăm: {liveCounts.visit} ({formatEduPercent(liveCounts.visitRate)})
                      </span>
                    </div>
                  </div>

                  {/* Sticky Topic Titles Bar on Mobile — rõ tên Chủ đề 1 & Chủ đề 2 khi cuộn */}
                  <div className="bg-slate-50/95 dark:bg-slate-800/85 border-b border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                    <div className="min-w-0 flex-1 space-y-0.5 leading-snug">
                      <div className="truncate">
                        <strong className="text-rose-700 dark:text-rose-300">CĐ1:</strong>{' '}
                        <span className="font-semibold">
                          {monthTopicRecords.subtitle1 || 'Chủ đề 1'}
                        </span>
                      </div>
                      <div className="truncate">
                        <strong className="text-rose-700 dark:text-rose-300">CĐ2:</strong>{' '}
                        <span className="font-semibold">
                          {monthTopicRecords.subtitle2 || 'Chủ đề 2'}
                        </span>
                      </div>
                    </div>
                    {canManageTemplates && onSaveTopic && (
                      <button
                        type="button"
                        onClick={openMonthTopicsModal}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer shrink-0"
                        aria-label="Sửa tên 2 chủ đề tháng"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Sticky Mobile Column Header */}
                  <table className="w-full table-fixed border-collapse text-[10px]">
                    <colgroup>
                      <col />
                      <col className="w-[34px]" />
                      <col className="w-[42px]" />
                      <col className="w-[38px]" />
                      <col className="w-[38px]" />
                      <col className="w-[42px]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-100/95 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                        <th className="py-1.5 pl-2.5 pr-1 text-left">Họ tên</th>
                        <th className="py-1.5 px-0.5 text-center border-l border-slate-200/70 dark:border-slate-700/70">
                          KV
                        </th>
                        <th className="py-1.5 px-0.5 text-center border-l border-slate-200/70 dark:border-slate-700/70 text-indigo-800 dark:text-indigo-200">
                          Lv
                        </th>
                        <th
                          className="py-1.5 px-0.5 text-center border-l border-slate-200/70 dark:border-slate-700/70 text-rose-800 dark:text-rose-200"
                          title={monthTopicRecords.display1}
                        >
                          CĐ1
                        </th>
                        <th
                          className="py-1.5 px-0.5 text-center border-l border-slate-200/70 dark:border-slate-700/70 text-rose-800 dark:text-rose-200"
                          title={monthTopicRecords.display2}
                        >
                          CĐ2
                        </th>
                        <th className="py-1.5 px-0.5 text-center border-l border-slate-200/70 dark:border-slate-700/70 text-amber-800 dark:text-amber-200">
                          Thăm
                        </th>
                      </tr>
                    </thead>
                  </table>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                  <colgroup>
                    <col />
                    <col className="w-[34px]" />
                    <col className="w-[42px]" />
                    <col className="w-[38px]" />
                    <col className="w-[38px]" />
                    <col className="w-[42px]" />
                  </colgroup>
                  <tbody>
                    {displayedProfiles.map((p, idx) => {
                      const canEdit = canModifyProfile(p);
                      const att = rowAttendanceMap.get(p.id);
                      const isC1 = Boolean(att?.c1);
                      const isC2 = Boolean(att?.c2);
                      const isVisited = Boolean(att?.visit);
                      const savingC1 = Boolean(
                        savingCellKeys[`${p.id}_c1_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const savingC2 = Boolean(
                        savingCellKeys[`${p.id}_c2_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const savingVisit = Boolean(
                        savingCellKeys[`${p.id}_visit_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const isLevelOpen = openLevelMenuProfileId === p.id;
                      const openUpwards =
                        idx >= displayedProfiles.length - 3 && displayedProfiles.length > 4;

                      return (
                        <tr
                          key={p.id}
                          className="border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          {/* Họ tên (1 dòng; chạm để Sửa/Xóa nếu có quyền) */}
                          <td className="py-1.5 pl-2.5 pr-1 min-w-0">
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => setMobileActionProfile(p)}
                                className="w-full min-w-0 flex items-center gap-1 text-left cursor-pointer active:opacity-70"
                                aria-label={`Thao tác với ${p.fullName}`}
                              >
                                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                  {idx + 1}.
                                </span>
                                <span className="text-[11.5px] font-semibold text-slate-900 dark:text-white truncate">
                                  {p.fullName}
                                </span>
                              </button>
                            ) : (
                              <div className="w-full min-w-0 flex items-center gap-1">
                                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                  {idx + 1}.
                                </span>
                                <span className="text-[11.5px] font-semibold text-slate-900 dark:text-white truncate">
                                  {p.fullName}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* KV */}
                          <td className="py-1.5 px-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                            <span
                              className={`inline-flex items-center justify-center max-w-full px-1 py-0.5 rounded-full text-[9.5px] font-bold border whitespace-nowrap truncate tabular-nums ${getAreaBadgeClass(
                                p.areaCode
                              )}`}
                            >
                              {p.areaCode || '—'}
                            </span>
                          </td>

                          {/* Lv */}
                          <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60 relative">
                            <div data-cms-popover className="relative">
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  canEdit &&
                                  setOpenLevelMenuProfileId((cur) => (cur === p.id ? null : p.id))
                                }
                                className={`w-full h-7 px-0.5 rounded-md border flex items-center justify-center text-[9.5px] font-bold whitespace-nowrap transition ${
                                  LEVEL_CELL_STYLES[p.stage]
                                } ${canEdit ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                {EDU_CMS_STAGE_LABELS[p.stage]}
                              </button>

                              {isLevelOpen && (
                                <div
                                  className={`absolute right-0 ${
                                    openUpwards ? 'bottom-full mb-1' : 'top-full mt-1'
                                  } z-30 w-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-left`}
                                >
                                  {(['TD_MOI', 'TD_I', 'TD_II', 'NGV'] as EduCmsStage[]).map(
                                    (st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => handleChangeProfileLevel(p, st)}
                                        className={`w-full px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                          p.stage === st
                                            ? 'text-blue-700 dark:text-blue-300'
                                            : 'text-slate-700 dark:text-slate-200'
                                        }`}
                                      >
                                        <span>{EDU_CMS_STAGE_LABELS[st]}</span>
                                        {p.stage === st && <Check className="w-3 h-3" />}
                                      </button>
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* CĐ1 */}
                          <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                            <button
                              type="button"
                              disabled={!canEdit || savingC1 || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'c1')}
                              aria-label={`Chủ đề 1 (${monthTopicRecords.display1}) - ${p.fullName}`}
                              aria-pressed={isC1}
                              className={`w-7 h-7 mx-auto rounded-lg border flex items-center justify-center transition ${
                                isC1
                                  ? 'bg-emerald-50 border-emerald-300/90 text-emerald-700 dark:bg-emerald-950/65 dark:border-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-50/70 border-slate-200/80 text-transparent dark:bg-slate-800/50 dark:border-slate-700/80'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer active:scale-95'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              {isC1 && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                            </button>
                          </td>

                          {/* CĐ2 */}
                          <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                            <button
                              type="button"
                              disabled={!canEdit || savingC2 || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'c2')}
                              aria-label={`Chủ đề 2 (${monthTopicRecords.display2}) - ${p.fullName}`}
                              aria-pressed={isC2}
                              className={`w-7 h-7 mx-auto rounded-lg border flex items-center justify-center transition ${
                                isC2
                                  ? 'bg-emerald-50 border-emerald-300/90 text-emerald-700 dark:bg-emerald-950/65 dark:border-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-50/70 border-slate-200/80 text-transparent dark:bg-slate-800/50 dark:border-slate-700/80'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer active:scale-95'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              {isC2 && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                            </button>
                          </td>

                          {/* Thăm */}
                          <td className="p-0.5 text-center border-l border-slate-200/50 dark:border-slate-800/60">
                            <button
                              type="button"
                              disabled={!canEdit || savingVisit || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'visit')}
                              aria-label={`Thăm viếng - ${p.fullName}`}
                              aria-pressed={isVisited}
                              className={`w-7 h-7 mx-auto rounded-full border flex items-center justify-center text-[11px] font-black transition ${
                                isVisited
                                  ? 'bg-blue-50 border-blue-300/90 text-blue-700 dark:bg-blue-950/65 dark:border-blue-700 dark:text-blue-300'
                                  : 'bg-slate-50/70 border-slate-200/80 text-transparent dark:bg-slate-800/50 dark:border-slate-700/80'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer active:scale-95'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              {isVisited ? 'O' : ''}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* DESKTOP SPREADSHEET TABLE (>= md) — MODERN HARMONIZED SAAS PALETTE */}
              <div className="hidden md:block overflow-x-auto xl:overflow-x-clip">
                <table className="w-full border-collapse text-xs">
                  <thead className="xl:sticky xl:top-16 xl:z-20 bg-white dark:bg-slate-900 shadow-2xs">
                    {/* Column Header Row */}
                    <tr className="text-center font-bold border-b border-slate-200/80 dark:border-slate-800">
                      <th className="w-12 py-2.5 px-2 bg-slate-50/95 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-r border-slate-200/70 dark:border-slate-800">
                        STT
                      </th>
                      <th className="min-w-[200px] py-2.5 px-3 text-left bg-slate-50/95 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-r border-slate-200/70 dark:border-slate-800">
                        HỌ TÊN
                      </th>
                      <th className="w-24 py-2.5 px-2 bg-slate-50/95 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-r border-slate-200/70 dark:border-slate-800">
                        Khu vực
                      </th>
                      <th className="w-28 py-2.5 px-2 bg-indigo-50/65 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-200 border-r border-slate-200/70 dark:border-slate-800">
                        LEVER
                      </th>
                      <th className="w-40 py-2 px-2.5 bg-rose-50/65 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100 border-r border-slate-200/70 dark:border-slate-800">
                        <div className="flex items-center justify-center gap-1">
                          <div className="leading-tight">
                            <div className="font-extrabold">Chủ đề 1</div>
                            {monthTopicRecords.subtitle1 && (
                              <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 line-clamp-2 mt-0.5">
                                {monthTopicRecords.subtitle1}
                              </div>
                            )}
                          </div>
                          {canManageTemplates && onSaveTopic && (
                            <button
                              type="button"
                              onClick={openMonthTopicsModal}
                              title="Đổi tên Chủ đề 1"
                              className="p-1 rounded-md text-rose-500 hover:text-rose-900 hover:bg-white/80 dark:text-rose-300 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="w-40 py-2 px-2.5 bg-rose-50/65 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100 border-r border-slate-200/70 dark:border-slate-800">
                        <div className="flex items-center justify-center gap-1">
                          <div className="leading-tight">
                            <div className="font-extrabold">Chủ đề 2</div>
                            {monthTopicRecords.subtitle2 && (
                              <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 line-clamp-2 mt-0.5">
                                {monthTopicRecords.subtitle2}
                              </div>
                            )}
                          </div>
                          {canManageTemplates && onSaveTopic && (
                            <button
                              type="button"
                              onClick={openMonthTopicsModal}
                              title="Đổi tên Chủ đề 2"
                              className="p-1 rounded-md text-rose-500 hover:text-rose-900 hover:bg-white/80 dark:text-rose-300 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="w-32 py-2.5 px-2 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-extrabold">
                        THĂM VIẾNG
                      </th>
                    </tr>

                    {/* Live Soft Rose Counter Summary Bar */}
                    <tr className="bg-rose-50/85 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 text-xs font-extrabold tabular-nums border-b border-rose-200/70 dark:border-rose-900/60">
                      <th className="py-1.5 px-2 text-center border-r border-rose-200/60 dark:border-rose-900/50">
                        {liveCounts.total}
                      </th>
                      <th className="py-1.5 px-3 text-left text-[11px] font-bold text-rose-700 dark:text-rose-300 border-r border-rose-200/60 dark:border-rose-900/50">
                        Tổng: {liveCounts.total} nhân sự
                      </th>
                      <th className="py-1.5 px-2 border-r border-rose-200/60 dark:border-rose-900/50" />
                      <th className="py-1.5 px-2 border-r border-rose-200/60 dark:border-rose-900/50" />
                      <th className="py-1.5 px-2 text-center text-emerald-700 dark:text-emerald-300 border-r border-rose-200/60 dark:border-rose-900/50 whitespace-nowrap">
                        {liveCounts.c1}/{liveCounts.total} ({formatEduPercent(liveCounts.c1Rate)})
                      </th>
                      <th className="py-1.5 px-2 text-center text-emerald-700 dark:text-emerald-300 border-r border-rose-200/60 dark:border-rose-900/50 whitespace-nowrap">
                        {liveCounts.c2}/{liveCounts.total} ({formatEduPercent(liveCounts.c2Rate)})
                      </th>
                      <th className="py-1.5 px-2 text-center text-blue-700 dark:text-blue-300 whitespace-nowrap">
                        {liveCounts.visit}/{liveCounts.total} ({formatEduPercent(liveCounts.visitRate)})
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {displayedProfiles.map((p, idx) => {
                      const canEdit = canModifyProfile(p);
                      const att = rowAttendanceMap.get(p.id);
                      const isC1 = Boolean(att?.c1);
                      const isC2 = Boolean(att?.c2);
                      const isVisited = Boolean(att?.visit);
                      const savingC1 = Boolean(
                        savingCellKeys[`${p.id}_c1_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const savingC2 = Boolean(
                        savingCellKeys[`${p.id}_c2_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const savingVisit = Boolean(
                        savingCellKeys[`${p.id}_visit_${selectedMonth}_${activeAudienceGroup}`]
                      );
                      const isLevelOpen = openLevelMenuProfileId === p.id;

                      return (
                        <tr
                          key={p.id}
                          className="border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/85 dark:hover:bg-slate-800/35 transition-colors group"
                        >
                          {/* STT */}
                          <td className="py-1.5 px-2 text-center font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-800/25 border-r border-slate-200/60 dark:border-slate-800/70 tabular-nums">
                            {idx + 1}
                          </td>

                          {/* HỌ TÊN + hover/touch action buttons */}
                          <td className="py-1.5 px-3 border-r border-slate-200/60 dark:border-slate-800/70">
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span
                                className="font-semibold text-[13px] text-slate-900 dark:text-white truncate"
                                title={
                                  p.note
                                    ? `${p.fullName} (${p.companyCode} · KV ${p.areaCode}) — ${p.note}`
                                    : `${p.fullName} (${p.companyCode} · KV ${p.areaCode})`
                                }
                              >
                                {p.fullName}
                              </span>

                              {canEdit && (
                                <div className="flex items-center gap-0.5 opacity-55 group-hover:opacity-100 transition-opacity shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(p)}
                                    className="p-1 rounded-md text-slate-400 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                                    title="Chỉnh sửa hồ sơ"
                                    aria-label={`Chỉnh sửa ${p.fullName}`}
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDelete({
                                        title: `Xóa hồ sơ "${p.fullName}" khỏi CMS?`,
                                        onConfirm: () => onDeleteCmsProfile(p.id),
                                      })
                                    }
                                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer"
                                    title="Xóa hồ sơ"
                                    aria-label={`Xóa ${p.fullName}`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Khu vực */}
                          <td className="py-1.5 px-2 text-center border-r border-slate-200/60 dark:border-slate-800/70">
                            <span
                              className={`inline-flex items-center justify-center min-w-[54px] px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap tabular-nums ${getAreaBadgeClass(
                                p.areaCode
                              )}`}
                              title={`${p.companyCode} · KV ${p.areaCode}`}
                            >
                              {p.areaCode || '—'}
                            </span>
                          </td>

                          {/* LEVER (soft rounded inner chip dropdown) */}
                          <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70 relative">
                            <div
                              data-cms-popover
                              className="relative h-full"
                            >
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  canEdit &&
                                  setOpenLevelMenuProfileId((cur) => (cur === p.id ? null : p.id))
                                }
                                className={`w-full h-7 px-2 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-bold transition ${
                                  LEVEL_CELL_STYLES[p.stage]
                                } ${canEdit ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                <span className="whitespace-nowrap">
                                  {EDU_CMS_STAGE_LABELS[p.stage]}
                                </span>
                                {canEdit && <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />}
                              </button>

                              {isLevelOpen && (
                                <div className="absolute left-0 top-full mt-1 z-30 w-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-left">
                                  {(['TD_MOI', 'TD_I', 'TD_II', 'NGV'] as EduCmsStage[]).map(
                                    (st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => handleChangeProfileLevel(p, st)}
                                        className={`w-full px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                          p.stage === st
                                            ? 'text-blue-700 dark:text-blue-300'
                                            : 'text-slate-700 dark:text-slate-200'
                                        }`}
                                      >
                                        <span>{EDU_CMS_STAGE_LABELS[st]}</span>
                                        {p.stage === st && <Check className="w-3 h-3" />}
                                      </button>
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Chủ đề 1 */}
                          <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70">
                            <button
                              type="button"
                              disabled={!canEdit || savingC1 || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'c1')}
                              aria-label={`Chủ đề 1 (${monthTopicRecords.display1}) - ${p.fullName}`}
                              aria-pressed={isC1}
                              className={`w-full h-7 px-2.5 rounded-lg border flex items-center justify-between text-[11px] font-bold transition ${
                                isC1
                                  ? 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200/90 text-emerald-700 dark:bg-emerald-950/55 dark:hover:bg-emerald-900/65 dark:border-emerald-800/80 dark:text-emerald-300'
                                  : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200/70 text-slate-400 dark:bg-slate-800/45 dark:hover:bg-slate-800 dark:border-slate-700/70 dark:text-slate-500'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              <span className="flex-1 flex items-center justify-center gap-1">
                                {isC1 && <Check className="w-3 h-3 stroke-[2.75] shrink-0" />}
                                <span>{isC1 ? 'Tham dự' : '—'}</span>
                              </span>
                              <ChevronDown
                                className={`w-3 h-3 shrink-0 ${
                                  isC1 ? 'text-emerald-600/80 dark:text-emerald-400' : 'text-slate-400/80'
                                }`}
                              />
                            </button>
                          </td>

                          {/* Chủ đề 2 */}
                          <td className="p-1.5 border-r border-slate-200/60 dark:border-slate-800/70">
                            <button
                              type="button"
                              disabled={!canEdit || savingC2 || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'c2')}
                              aria-label={`Chủ đề 2 (${monthTopicRecords.display2}) - ${p.fullName}`}
                              aria-pressed={isC2}
                              className={`w-full h-7 px-2.5 rounded-lg border flex items-center justify-between text-[11px] font-bold transition ${
                                isC2
                                  ? 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200/90 text-emerald-700 dark:bg-emerald-950/55 dark:hover:bg-emerald-900/65 dark:border-emerald-800/80 dark:text-emerald-300'
                                  : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200/70 text-slate-400 dark:bg-slate-800/45 dark:hover:bg-slate-800 dark:border-slate-700/70 dark:text-slate-500'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              <span className="flex-1 flex items-center justify-center gap-1">
                                {isC2 && <Check className="w-3 h-3 stroke-[2.75] shrink-0" />}
                                <span>{isC2 ? 'Tham dự' : '—'}</span>
                              </span>
                              <ChevronDown
                                className={`w-3 h-3 shrink-0 ${
                                  isC2 ? 'text-emerald-600/80 dark:text-emerald-400' : 'text-slate-400/80'
                                }`}
                              />
                            </button>
                          </td>

                          {/* THĂM VIẾNG */}
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              disabled={!canEdit || savingVisit || !onSaveAssignment}
                              onClick={() => handleToggleAttendanceCell(p, 'visit')}
                              aria-label={`Thăm viếng - ${p.fullName}`}
                              aria-pressed={isVisited}
                              className={`w-full h-7 px-2.5 rounded-full border flex items-center justify-between text-[11px] font-extrabold transition ${
                                isVisited
                                  ? 'bg-blue-50 hover:bg-blue-100/80 border-blue-200/90 text-blue-700 dark:bg-blue-950/55 dark:hover:bg-blue-900/65 dark:border-blue-800/80 dark:text-blue-300'
                                  : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200/70 text-slate-400 dark:bg-slate-800/45 dark:hover:bg-slate-800 dark:border-slate-700/70 dark:text-slate-500'
                              } ${
                                canEdit && onSaveAssignment
                                  ? 'cursor-pointer'
                                  : 'cursor-default opacity-80'
                              }`}
                            >
                              <span className="flex-1 text-center">
                                {isVisited ? 'O' : '—'}
                              </span>
                              <ChevronDown
                                className={`w-3 h-3 shrink-0 ${
                                  isVisited ? 'text-blue-600/80 dark:text-blue-400' : 'text-slate-400/80'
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
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: KHO GIÁO TRÌNH MẪU (CHỈ HIỂN THỊ CHO CẤP 4 TRỞ LÊN)         */}
      {/* ===================================================================== */}
      {subTab === 'TEMPLATES' && canManageTemplates && (
        <div className="space-y-3">
          {templatesRulesMissing && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  Kho Giáo trình mẫu đang chờ cập nhật Firestore Rules trên database (default)
                </div>
                <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                  Admin hãy vào <strong>Firebase Console</strong> → project <strong>gen-lang-client-0471372305</strong> →{' '}
                  <strong>Firestore Database</strong> → chọn đúng database <strong>(default)</strong> → tab <strong>Rules</strong> → dán toàn bộ nội dung file <code>firestore.rules</code> mới nhất và bấm <strong>Publish</strong>.
                </p>
              </div>
            </div>
          )}

          {sortedTemplates.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
              <p>
                {curriculumTemplates.length === 0
                  ? 'Kho Giáo trình mẫu chưa có bài học nào.'
                  : 'Không tìm thấy giáo trình mẫu phù hợp bộ lọc.'}
              </p>
              <button
                type="button"
                onClick={startCreateTemplate}
                className="px-4 h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo Giáo trình mẫu đầu tiên</span>
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Compact Hairline List */}
              <div className="md:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {sortedTemplates.map((tpl) => {
                  const isNtd = tpl.track === 'NGV';
                  const hasContent = Boolean(tpl.curriculumContent?.trim());
                  const previewText = tpl.summary?.trim() || tpl.curriculumContent?.trim() || '';
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => openTemplateModal(tpl)}
                      className="p-3 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px] truncate">
                          <span
                            className={`font-bold ${
                              isNtd
                                ? 'text-indigo-700 dark:text-indigo-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isNtd ? 'NTĐ' : 'TĐM → TĐ-II'}
                          </span>
                          {tpl.lessonCode && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                {tpl.lessonCode}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              hasContent
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {hasContent ? 'Đầy đủ' : 'Nháp'}
                          </span>
                        </div>
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {tpl.title}
                        </div>
                        {previewText && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {previewText}
                          </div>
                        )}
                      </div>

                      <div
                        className="flex items-center shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openTemplateModal(tpl)}
                          className="min-h-[40px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                          aria-label={`Chỉnh sửa ${tpl.title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {onDeleteCurriculumTemplate && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                title: `Xóa giáo trình mẫu "${tpl.title}" khỏi Kho?`,
                                onConfirm: () => onDeleteCurriculumTemplate(tpl.id),
                              })
                            }
                            className="min-h-[40px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label={`Xóa ${tpl.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Scannable Grid */}
              <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                {sortedTemplates.map((tpl) => {
                  const isNtd = tpl.track === 'NGV';
                  const hasContent = Boolean(tpl.curriculumContent?.trim());
                  const previewText = tpl.summary?.trim() || tpl.curriculumContent?.trim() || '';
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => openTemplateModal(tpl)}
                      className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-600 transition flex flex-col justify-between gap-2.5 cursor-pointer"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0 truncate">
                            <span
                              className={`font-bold ${
                                isNtd
                                  ? 'text-indigo-700 dark:text-indigo-300'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {isNtd ? 'NTĐ' : 'TĐM → TĐ-II'}
                            </span>
                            {tpl.lessonCode && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-semibold text-slate-600 dark:text-slate-300">
                                  {tpl.lessonCode}
                                </span>
                              </>
                            )}
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              hasContent
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {hasContent ? 'Đầy đủ' : 'Nháp'}
                          </span>
                        </div>

                        <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                          {tpl.title}
                        </h3>

                        {previewText ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {previewText}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                            Chưa có nội dung chi tiết
                          </p>
                        )}
                      </div>

                      <div
                        className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openTemplateModal(tpl)}
                          className="font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                        >
                          Mở biên soạn
                        </button>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openTemplateModal(tpl)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                            title="Chỉnh sửa"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {onDeleteCurriculumTemplate && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  title: `Xóa giáo trình mẫu "${tpl.title}" khỏi Kho?`,
                                  onConfirm: () => onDeleteCurriculumTemplate(tpl.id),
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer"
                              title="Xóa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL: EDIT MONTHLY 2 TOPICS (CHỦ ĐỀ 1 & CHỦ ĐỀ 2) */}
      {isTopicsModalOpen && canManageTemplates && (
        <div
          onClick={() => setIsTopicsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveMonthTopicsSubmit}
            className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                  Đặt tên 2 Chủ đề CMS — Tháng {selectedMonthNum}/{selectedYearNum}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Đối tượng: <strong>{subTab === 'NGV' ? 'NTĐ' : 'TĐM – TĐ2'}</strong> (bỏ trống sẽ dùng mặc định Chủ đề 1, Chủ đề 2)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsTopicsModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Chủ đề 1
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={draftTopic1Title}
                  onChange={(e) => setDraftTopic1Title(e.target.value)}
                  placeholder="VD: Ví dụ về cây vả"
                  className="w-full px-3.5 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                />
                {templatesForCurrentAudience.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {templatesForCurrentAudience.slice(0, 5).map((tpl) => (
                      <button
                        key={`c1_${tpl.id}`}
                        type="button"
                        onClick={() => setDraftTopic1Title(tpl.title)}
                        className="px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 text-[10px] font-semibold border border-amber-200 dark:border-amber-800/60 cursor-pointer truncate max-w-[180px]"
                        title={`Chọn làm Chủ đề 1: ${tpl.title}`}
                      >
                        + {tpl.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Chủ đề 2
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={draftTopic2Title}
                  onChange={(e) => setDraftTopic2Title(e.target.value)}
                  placeholder="VD: Ngự đến trên đám mây"
                  className="w-full px-3.5 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                />
                {templatesForCurrentAudience.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {templatesForCurrentAudience.slice(0, 5).map((tpl) => (
                      <button
                        key={`c2_${tpl.id}`}
                        type="button"
                        onClick={() => setDraftTopic2Title(tpl.title)}
                        className="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-blue-800 dark:text-blue-200 text-[10px] font-semibold border border-blue-200 dark:border-blue-800/60 cursor-pointer truncate max-w-[180px]"
                        title={`Chọn làm Chủ đề 2: ${tpl.title}`}
                      >
                        + {tpl.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsTopicsModalOpen(false)}
                className="h-9 px-3.5 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSavingMonthTopics}
                className="h-9 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingMonthTopics ? 'Đang lưu...' : 'Lưu chủ đề'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE / EDIT CURRICULUM TEMPLATE (LEVEL 4+ ONLY) */}
      {isTemplateModalOpen && canManageTemplates && (
        <div
          onClick={() => setIsTemplateModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveTemplateSubmit}
            className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs"
          >
            {/* Sticky Modal Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  {editingTemplateId ? 'Chỉnh sửa Giáo trình mẫu' : 'Tạo Giáo trình mẫu mới'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
              {/* Row 1: 2-option Level Selector + Lesson Code */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Level đối tượng
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    {(
                      [
                        { id: 'TD_GROUP', label: 'TĐM → TĐ-II' },
                        { id: 'NGV', label: 'NTĐ' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTplGroup(opt.id)}
                        className={`h-8 px-3 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                          tplGroup === opt.id
                            ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Mã bài (tùy chọn)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={tplLessonCode}
                    onChange={(e) => setTplLessonCode(e.target.value)}
                    placeholder="VD: Bài 01"
                    className="w-full px-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Row 2: Title */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tên Giáo trình / Bài học <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={tplTitle}
                  onChange={(e) => setTplTitle(e.target.value)}
                  placeholder="VD: Đức tin và Sự cầu nguyện trong đời sống"
                  className="w-full px-3.5 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                />
              </div>

              {/* Row 3: Curriculum Content */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Nội dung Giáo trình chi tiết</span>
                </label>
                <textarea
                  rows={6}
                  maxLength={20000}
                  value={tplCurriculum}
                  onChange={(e) => setTplCurriculum(e.target.value)}
                  placeholder="I. Lời dẫn nhập&#10;II. Nội dung trọng tâm & Kinh Thánh nền tảng&#10;III. Câu hỏi thảo luận & Thực hành trong tuần..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 leading-relaxed text-xs sm:text-sm text-slate-900 dark:text-white"
                />
              </div>

              {/* Row 4: Collapsible Optional Fields */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowTemplateAdvanced((prev) => !prev)}
                  className="w-full min-h-[38px] flex items-center justify-between gap-2 text-left text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <span>
                    Tóm tắt, Mục tiêu &amp; Link tham khảo (tùy chọn)
                    {(tplSummary.trim() || tplObjectives.trim() || tplRefs.trim()) && (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        {' '}
                        · Đã nhập
                      </span>
                    )}
                  </span>
                  {showTemplateAdvanced ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  )}
                </button>

                {showTemplateAdvanced && (
                  <div className="mt-2.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Tóm tắt trọng tâm
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={tplSummary}
                          onChange={(e) => setTplSummary(e.target.value)}
                          placeholder="Ý chính của bài học..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Mục tiêu học tập
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={tplObjectives}
                          onChange={(e) => setTplObjectives(e.target.value)}
                          placeholder="Sau bài học, TĐ nắm vững điều gì..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Tài liệu / Link tham khảo
                      </label>
                      <input
                        type="text"
                        maxLength={1000}
                        value={tplRefs}
                        onChange={(e) => setTplRefs(e.target.value)}
                        placeholder="Link slide, video hoặc tên sách tham khảo..."
                        className="w-full px-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0">
              <div>
                {editingTemplateId && onDeleteCurriculumTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = editingTemplateId;
                      const targetTitle = tplTitle;
                      setConfirmDelete({
                        title: `Xóa giáo trình mẫu "${targetTitle}" khỏi Kho?`,
                        onConfirm: async () => {
                          await onDeleteCurriculumTemplate(targetId);
                          setIsTemplateModalOpen(false);
                        },
                      });
                    }}
                    className="h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setIsTemplateModalOpen(false)}
                  className="h-9 px-3.5 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingTemplate}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSavingTemplate
                      ? 'Đang lưu...'
                      : editingTemplateId
                      ? 'Cập nhật'
                      : 'Lưu Giáo trình'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE / EDIT CMS PROFILE (MULTI-SELECT KV + SINGLE) */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProfileSubmit}
            className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                {editingProfileId
                  ? 'Chỉnh sửa Hồ sơ CMS'
                  : modalEntryMode === 'MULTI'
                  ? 'Chọn nhiều thành viên thêm vào CMS'
                  : pStage === 'NGV'
                  ? 'Thêm NTĐ Mới'
                  : 'Thêm Học viên (TĐM → TĐ-II)'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingProfileId && currentUser.role !== 'MEMBER' && (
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
                  Chọn nhiều từ KV ({modalMemberCandidates.length})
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
                  Nhập thủ công (1 người)
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sion / Công ty
                </label>
                <CustomSelect
                  size="sm"
                  disabled={!isAdmin && scopedCompanyOptions.length <= 1}
                  value={pCompanyCode}
                  onChange={(nextC) => {
                    setPCompanyCode(nextC);
                    const allowedAreas = getScopedAreaOptions(currentUser, areas, nextC, members);
                    if (allowedAreas[0]?.code) setPAreaCode(allowedAreas[0].code);
                    setSelectedMemberIds({});
                  }}
                  options={scopedCompanyOptions.map((c) => ({
                    value: c.code,
                    label: c.name,
                    badge: c.code,
                  }))}
                  menuMinWidth={180}
                  ariaLabel="Chọn Công ty"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Khu vực (KV)
                </label>
                {scopedAreaOptions.length > 0 ? (
                  <CustomSelect
                    size="sm"
                    disabled={
                      !isAdmin &&
                      currentUser.role !== 'MANAGER' &&
                      currentUser.role !== 'SION_LEADER' &&
                      scopedAreaOptions.length <= 1
                    }
                    value={pAreaCode}
                    onChange={(nextA) => {
                      setPAreaCode(nextA);
                      setSelectedMemberIds({});
                    }}
                    options={scopedAreaOptions.map((a) => ({
                      value: a.code,
                      label: `KV ${a.code}`,
                      description: a.name,
                    }))}
                    menuMinWidth={180}
                    ariaLabel="Chọn Khu vực"
                  />
                ) : (
                  <input
                    type="text"
                    disabled={currentUser.role === 'UNI_LEADER'}
                    value={pAreaCode}
                    onChange={(e) => setPAreaCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold disabled:opacity-60"
                  />
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Level / Giai đoạn
                </label>
                <CustomSelect
                  size="sm"
                  value={pStage}
                  onChange={(val) => setPStage(val as EduCmsStage)}
                  options={[
                    { value: 'TD_MOI', label: 'TĐM' },
                    { value: 'TD_I', label: 'TĐ-I' },
                    { value: 'TD_II', label: 'TĐ-II' },
                    { value: 'NGV', label: 'NTĐ' },
                  ]}
                  menuMinWidth={150}
                  align="right"
                  ariaLabel="Chọn Level"
                />
              </div>
            </div>

            {!editingProfileId && modalEntryMode === 'MULTI' && currentUser.role !== 'MEMBER' ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder={`Tìm thành viên trong KV ${pAreaCode || '...'}...`}
                    value={memberSearchQuery}
                    onChange={(e) => setMemberSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Đã chọn:{' '}
                    <strong className="text-blue-700 dark:text-blue-300">
                      {Object.values(selectedMemberIds).filter(Boolean).length}
                    </strong>{' '}
                    / {filteredModalMemberCandidates.length} thành viên hiển thị
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = { ...selectedMemberIds };
                        filteredModalMemberCandidates.forEach((m) => {
                          const k = `${normalizeOrgCode(
                            pCompanyCode || m.companyCode
                          )}|${normalizeOrgCode(pAreaCode || m.areaCode)}|${normalizeEduText(
                            m.fullName
                          )}`;
                          if (!existingCmsStageMap.has(k)) {
                            next[m.id] = true;
                          }
                        });
                        setSelectedMemberIds(next);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100 cursor-pointer"
                    >
                      Chọn tất cả chưa có
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMemberIds({})}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-200 cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                <div className="max-h-[240px] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredModalMemberCandidates.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                      Không tìm thấy thành viên nào thuộc KV {pAreaCode || 'đang chọn'}. Bạn có thể chuyển sang tab{' '}
                      <strong>Nhập thủ công</strong>.
                    </div>
                  ) : (
                    filteredModalMemberCandidates.map((m) => {
                      const k = `${normalizeOrgCode(
                        pCompanyCode || m.companyCode
                      )}|${normalizeOrgCode(pAreaCode || m.areaCode)}|${normalizeEduText(
                        m.fullName
                      )}`;
                      const existingStage = existingCmsStageMap.get(k);
                      const alreadyExists = Boolean(existingStage);
                      const isChecked = Boolean(selectedMemberIds[m.id]);

                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={alreadyExists}
                          onClick={() =>
                            setSelectedMemberIds((prev) => ({
                              ...prev,
                              [m.id]: !prev[m.id],
                            }))
                          }
                          className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                            alreadyExists
                              ? 'bg-slate-50/80 dark:bg-slate-800/30 opacity-65 cursor-not-allowed'
                              : isChecked
                              ? 'bg-blue-50/60 dark:bg-blue-950/30 cursor-pointer'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isChecked
                                  ? 'bg-blue-700 border-blue-700 text-white'
                                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3" />}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white truncate">
                                {m.fullName}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                {m.companyCode} · KV {m.areaCode}
                                {m.unitCode ? ` · Uni ${m.unitCode}` : ''}
                              </div>
                            </div>
                          </div>

                          {existingStage ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold shrink-0">
                              Đã có ({EDU_CMS_STAGE_LABELS[existingStage]})
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 shrink-0">
                              → {EDU_CMS_STAGE_LABELS[pStage]}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Họ và Tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={pFullName}
                  onChange={(e) => setPFullName(e.target.value)}
                  placeholder={pStage === 'NGV' ? 'Họ tên NTĐ...' : 'Họ tên TĐ...'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                />
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                maxLength={500}
                value={pNote}
                onChange={(e) => setPNote(e.target.value)}
                placeholder="Ghi chú thêm nếu có..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSavingProfile
                    ? 'Đang lưu...'
                    : !editingProfileId && modalEntryMode === 'MULTI'
                    ? `Lưu (${Object.values(selectedMemberIds).filter(Boolean).length} người)`
                    : 'Lưu Hồ Sơ'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MOBILE MEMBER ACTION SHEET */}
      {mobileActionProfile && (
        <div
          onClick={() => setMobileActionProfile(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                  {mobileActionProfile.fullName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {mobileActionProfile.companyCode} · KV {mobileActionProfile.areaCode || '—'} ·{' '}
                  {EDU_CMS_STAGE_LABELS[mobileActionProfile.stage]}
                </div>
                {mobileActionProfile.note && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Ghi chú: {mobileActionProfile.note}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileActionProfile(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionProfile;
                  setMobileActionProfile(null);
                  openEditModal(target);
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Sửa hồ sơ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = mobileActionProfile;
                  setMobileActionProfile(null);
                  setConfirmDelete({
                    title: `Xóa hồ sơ "${target.fullName}" khỏi CMS?`,
                    onConfirm: () => onDeleteCmsProfile(target.id),
                  });
                }}
                className="h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa hồ sơ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP DELETE CONFIRM */}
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
