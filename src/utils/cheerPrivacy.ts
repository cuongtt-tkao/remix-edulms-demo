import {
  CheerAuthorDisplayMode,
  CheerPageConfig,
  DEFAULT_CHEER_PAGE_CONFIG,
  SystemAppearanceConfig,
} from '../types/edulms';

export const resolveCheerPageConfig = (
  appearanceConfig?: SystemAppearanceConfig | null
): CheerPageConfig => {
  if (appearanceConfig?.cheerConfig) {
    return {
      ...DEFAULT_CHEER_PAGE_CONFIG,
      ...appearanceConfig.cheerConfig,
    };
  }
  if (appearanceConfig?.homeWidgets?.cheerHideAuthor) {
    return {
      ...DEFAULT_CHEER_PAGE_CONFIG,
      authorDisplayMode: 'HIDDEN',
      hideAuthorLocation: true,
    };
  }
  return { ...DEFAULT_CHEER_PAGE_CONFIG };
};

export const formatAbbreviatedCheerName = (fullName?: string): string => {
  const clean = (fullName || '').trim();
  if (!clean) return 'T. V.';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T. V.';
  return parts
    .map((part) => {
      const firstChar = Array.from(part)[0] || '';
      return `${firstChar.toLocaleUpperCase('vi-VN')}.`;
    })
    .join(' ');
};

export const getCheerAuthorMonogram = (fullName?: string): string => {
  const clean = (fullName || '').trim();
  if (!clean) return 'TV';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join('').toLocaleUpperCase('vi-VN');
  }
  const first = Array.from(parts[0])[0] || '';
  const last = Array.from(parts[parts.length - 1])[0] || '';
  return `${first}${last}`.toLocaleUpperCase('vi-VN');
};

export interface FormattedCheerAuthor {
  effectiveMode: CheerAuthorDisplayMode;
  displayName: string;
  avatarMode: 'IMAGE' | 'MONOGRAM' | 'SHIELD';
  avatarUrl?: string;
  monogram: string;
  showLocation: boolean;
  companyCode: string;
  areaCode: string;
  locationText: string;
}

export const formatCheerAuthorDisplay = (
  params: {
    name?: string;
    avatarUrl?: string;
    companyCode?: string;
    areaCode?: string;
    isComment?: boolean;
  },
  config: CheerPageConfig
): FormattedCheerAuthor => {
  const effectiveMode: CheerAuthorDisplayMode =
    params.isComment && !config.applyToComments ? 'FULL' : config.authorDisplayMode;

  const isMasked = effectiveMode !== 'FULL';
  const showLocation = !(isMasked && config.hideAuthorLocation);
  const monogram = getCheerAuthorMonogram(params.name);

  let displayName = (params.name || '').trim() || 'Thành viên';
  let avatarMode: 'IMAGE' | 'MONOGRAM' | 'SHIELD' = params.avatarUrl ? 'IMAGE' : 'MONOGRAM';

  if (effectiveMode === 'ABBREVIATED') {
    displayName = formatAbbreviatedCheerName(params.name);
    avatarMode = 'MONOGRAM';
  } else if (effectiveMode === 'HIDDEN') {
    displayName = 'Thành viên ẩn danh';
    avatarMode = 'SHIELD';
  }

  const companyCode = showLocation ? (params.companyCode || '').trim() : '';
  const areaCode = showLocation ? (params.areaCode || '').trim() : '';
  const locationParts = [companyCode, areaCode ? `KV ${areaCode}` : ''].filter(Boolean);

  return {
    effectiveMode,
    displayName,
    avatarMode,
    avatarUrl: avatarMode === 'IMAGE' ? params.avatarUrl : undefined,
    monogram,
    showLocation,
    companyCode,
    areaCode,
    locationText: locationParts.join(' · '),
  };
};
