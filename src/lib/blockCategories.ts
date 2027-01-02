export interface BlockCategory {
  /** Stable block id used across seats / diagram / bookings (e.g. "A1", "Gallery"). */
  id: string;
  /** Editable display name (e.g. "VIP Left"). */
  name: string;
  enabled: boolean;
  online: boolean;
  counter: boolean;
  /** Built-in categories can't be deleted (only renamed / disabled). */
  builtin: boolean;
  /** Optional dynamic layout metadata (left = Group C, front = Group B, right = Group A). */
  zone?: 'left' | 'front' | 'right';
  code?: string;
  order?: number;
  status?: 'available' | 'sold_out' | 'blocked';
  prices?: number[];
}

/** The venue has exactly 9 block categories. */
export const DEFAULT_BLOCK_IDS = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'];

/** Old default ids that are no longer valid — dropped on load (custom blocks survive). */
const LEGACY_BUILTIN_IDS = ['A', 'B', 'C', 'D', 'D1', 'D2', 'D3', 'Gallery', 'Standing', 'Ground'];

export function isLegacyBuiltin(id: string, builtin: boolean): boolean {
  return builtin && LEGACY_BUILTIN_IDS.includes(id);
}

/** Blocks drawn on the stage diagram preview. */
export const DIAGRAM_BLOCK_IDS = ['C2', 'A2', 'C3', 'C1', 'A1', 'A3', 'B1', 'B2', 'B3'];

const STORAGE_KEY = 'jatra_block_categories_v1';

/**
 * Default channel logic:
 * - Every block starts as COUNTER selling (status OFF = yellow).
 * - When switched ON, the block becomes active for ONLINE selling (status ON = green).
 */
export function defaultBlockCategories(): BlockCategory[] {
  return DEFAULT_BLOCK_IDS.map((id) => ({
    id,
    name: id,
    enabled: false, // status OFF = counter selling (yellow)
    online: false, // active when status is ON (green)
    counter: true, // default selling channel
    builtin: true,
  }));
}

export function normalizeBlockCategory(b: Partial<BlockCategory> & { id: string; name?: string }): BlockCategory {
  const online = b.online === true || (b.enabled === true && b.counter !== true);
  const counter = !online;
  const zone = b.zone === 'left' || b.zone === 'front' || b.zone === 'right' ? b.zone : undefined;
  const status =
    b.status === 'available' || b.status === 'sold_out' || b.status === 'blocked'
      ? b.status
      : undefined;
  return {
    id: b.id,
    name: b.name || b.id,
    enabled: online, // status ON = online selling (green), OFF = counter selling (yellow)
    online,
    counter,
    builtin: b.builtin !== false,
    ...(zone ? { zone } : {}),
    ...(b.code ? { code: b.code } : {}),
    ...(typeof b.order === 'number' ? { order: b.order } : {}),
    ...(status ? { status } : {}),
    ...(Array.isArray(b.prices) ? { prices: b.prices } : {}),
  };
}

export function loadBlockCategories(eventId?: string | null): BlockCategory[] {
  if (typeof window === 'undefined') return defaultBlockCategories();
  const key = eventId ? `${STORAGE_KEY}__${eventId}` : STORAGE_KEY;
  try {
    const raw = window.localStorage.getItem(key) || (eventId ? window.localStorage.getItem(STORAGE_KEY) : null);
    if (!raw) return defaultBlockCategories();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultBlockCategories();
    const valid = (parsed as BlockCategory[]).filter(
      (b) => b && typeof b.id === 'string' && b.id && typeof b.name === 'string' && b.name
    );
    if (!valid.length) return defaultBlockCategories();
    return valid
      .filter((b) => !isLegacyBuiltin(b.id, b.builtin !== false))
      .map(normalizeBlockCategory);
  } catch {
    return defaultBlockCategories();
  }
}

export function saveBlockCategories(list: BlockCategory[], eventId?: string | null): void {
  const key = eventId ? `${STORAGE_KEY}__${eventId}` : STORAGE_KEY;
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* ignore quota / private mode */
  }
}
