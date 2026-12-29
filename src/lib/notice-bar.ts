export interface NoticeItem {
  id: string;
  text: string;
  linkUrl: string;
  isActive: boolean;
  order: number;
}

export interface NoticeBarConfig {
  enabled: boolean;
  badgeLabel: string;
  speedSeconds: number;
  items: NoticeItem[];
  updatedAt?: string;
}

export const DEFAULT_NOTICE_ITEMS: NoticeItem[] = [
  {
    id: 'default-1',
    text: '🎟️ Book tickets online & get instant QR code entry',
    linkUrl: '',
    isActive: true,
    order: 0,
  },
  {
    id: 'default-2',
    text: "🔥 Limited seats available — book before it's full!",
    linkUrl: '',
    isActive: true,
    order: 1,
  },
  {
    id: 'default-3',
    text: "🎭 Tonight's Jatra show starts at 11:00 PM",
    linkUrl: '',
    isActive: true,
    order: 2,
  },
  {
    id: 'default-4',
    text: '📞 Need help? Reach out to our support team anytime',
    linkUrl: '/support',
    isActive: true,
    order: 3,
  },
];

export const DEFAULT_NOTICE_BAR_CONFIG: NoticeBarConfig = {
  enabled: true,
  badgeLabel: 'Notice',
  speedSeconds: 90,
  items: DEFAULT_NOTICE_ITEMS,
};

/** Allow only safe internal paths (/...) or http(s) URLs. */
export function sanitizeNoticeLink(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value.slice(0, 300);
  if (/^https?:\/\//i.test(value)) return value.slice(0, 500);
  return '';
}

export function shapeNoticeBarConfig(raw: unknown, fallBackToDefaults = true): NoticeBarConfig {
  if (!raw || typeof raw !== 'object') {
    return fallBackToDefaults
      ? {
          ...DEFAULT_NOTICE_BAR_CONFIG,
          items: DEFAULT_NOTICE_ITEMS.map((item) => ({ ...item })),
        }
      : {
          enabled: true,
          badgeLabel: 'Notice',
          speedSeconds: 90,
          items: [],
        };
  }

  const record = raw as Record<string, unknown>;
  const badgeLabel = String(record.badgeLabel ?? 'Notice').trim().slice(0, 24) || 'Notice';
  const parsedSpeed = Number(record.speedSeconds);
  const speedSeconds = Number.isFinite(parsedSpeed)
    ? Math.min(180, Math.max(30, Math.round(parsedSpeed)))
    : 90;

  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items: NoticeItem[] = rawItems
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const text = String(item.text ?? '').trim().slice(0, 240);
      if (!text) return null;
      return {
        id: String(item.id || `notice-${Date.now()}-${idx}`).trim().slice(0, 80),
        text,
        linkUrl: sanitizeNoticeLink(item.linkUrl),
        isActive: item.isActive !== false,
        order: idx,
      };
    })
    .filter((item): item is NoticeItem => item !== null)
    .map((item, idx) => ({ ...item, order: idx }));

  return {
    enabled: record.enabled !== false,
    badgeLabel,
    speedSeconds,
    items,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
  };
}
