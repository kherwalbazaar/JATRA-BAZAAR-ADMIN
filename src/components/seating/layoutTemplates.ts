export type BookingChannel = 'online' | 'counter';
export type BlockStatus = 'available' | 'sold_out' | 'blocked';
export type SeatZone = 'left' | 'front' | 'right';

export interface SeatBlock {
  id: string;
  zone: SeatZone;
  code: string; // e.g., "A1", "B1", "B2", "B3", "C1"
  prices: number[]; // e.g., [200] or [200, 150]
  channel: BookingChannel; // green = online, orange = counter
  status: BlockStatus; // red overrides channel when sold_out/blocked
  order: number; // 1 = nearest to stage/inner, 2 = middle/back, 3 = outer/bottom
  label?: string;
}

export interface SlotGeometry {
  slotKey: string;
  path: string;
  labelX: number;
  codeY: number;
  statusY: number;
  priceY: number;
  maxWidth: number;
  codeFontSize: number;
  statusFontSize: number;
  priceFontSize: number;
}

export interface ZoneBlockAssignment {
  block: SeatBlock;
  slot: SlotGeometry;
}

export const SEATING_VIEWBOX = '0 0 400 420';

export const STAGE_BOUNDS = {
  x: 142,
  y: 10,
  width: 116,
  height: 168,
  rx: 12,
} as const;

/**
 * Converts a space-separated polygon point list into an SVG path string with
 * smooth quadratic-bezier rounded corners.
 */
export function roundedPolygon(pointsStr: string, radius = 10): string {
  const pts = pointsStr
    .trim()
    .split(/\s+/)
    .map((p) => {
      const [x, y] = p.split(',').map(Number);
      return { x, y };
    });

  const n = pts.length;
  if (n < 3) return '';

  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const vPrev = { x: prev.x - curr.x, y: prev.y - curr.y };
    const lenPrev = Math.hypot(vPrev.x, vPrev.y) || 1;
    const vNext = { x: next.x - curr.x, y: next.y - curr.y };
    const lenNext = Math.hypot(vNext.x, vNext.y) || 1;
    const r = Math.min(radius, lenPrev / 2, lenNext / 2);

    const start = {
      x: (curr.x + (vPrev.x / lenPrev) * r).toFixed(1),
      y: (curr.y + (vPrev.y / lenPrev) * r).toFixed(1),
    };
    const end = {
      x: (curr.x + (vNext.x / lenNext) * r).toFixed(1),
      y: (curr.y + (vNext.y / lenNext) * r).toFixed(1),
    };

    d += i === 0 ? `M ${start.x},${start.y} ` : `L ${start.x},${start.y} `;
    d += `Q ${curr.x},${curr.y} ${end.x},${end.y} `;
  }

  return `${d}Z`;
}

/**
 * Templates indexed by zone and block count (1, 2, or 3).
 * Within each array, index 0 corresponds to order=1 (inner/front),
 * index 1 to order=2 (top/rear-left), and index 2 to order=3 (outer/rear-right).
 */
export const ZONE_TEMPLATES: Record<SeatZone, Record<1 | 2 | 3, SlotGeometry[]>> = {
  left: {
    1: [
      {
        slotKey: 'left-1-main',
        path: 'M 22,10 Q 10,10 10,22 L 10,382 Q 10,398 22,384 L 128,200 Q 134,190 134,178 L 134,22 Q 134,10 122,10 Z',
        labelX: 72,
        codeY: 116,
        statusY: 142,
        priceY: 166,
        maxWidth: 108,
        codeFontSize: 30,
        statusFontSize: 13,
        priceFontSize: 14,
      },
    ],
    2: [
      {
        slotKey: 'left-2-lower',
        path: 'M 20,153 L 124,153 Q 134,153 134,163 L 134,178 Q 134,190 128,200 L 22,384 Q 10,398 10,382 L 10,163 Q 10,153 20,153 Z',
        labelX: 58,
        codeY: 202,
        statusY: 226,
        priceY: 250,
        maxWidth: 84,
        codeFontSize: 24,
        statusFontSize: 11,
        priceFontSize: 12,
      },
      {
        slotKey: 'left-2-top',
        path: roundedPolygon('10,10 134,10 134,145 10,145', 10),
        labelX: 72,
        codeY: 64,
        statusY: 88,
        priceY: 112,
        maxWidth: 108,
        codeFontSize: 26,
        statusFontSize: 12,
        priceFontSize: 13,
      },
    ],
    3: [
      {
        slotKey: 'left-3-inner',
        path: roundedPolygon('72,118 134,118 134,186 72,302', 8),
        labelX: 102,
        codeY: 162,
        statusY: 181,
        priceY: 200,
        maxWidth: 50,
        codeFontSize: 18,
        statusFontSize: 9.5,
        priceFontSize: 10,
      },
      {
        slotKey: 'left-3-top',
        path: roundedPolygon('10,10 134,10 134,110 10,110', 8),
        labelX: 72,
        codeY: 50,
        statusY: 71,
        priceY: 92,
        maxWidth: 108,
        codeFontSize: 22,
        statusFontSize: 11,
        priceFontSize: 12,
      },
      {
        slotKey: 'left-3-outer',
        path: roundedPolygon('10,118 64,118 64,312 10,394', 8),
        labelX: 37,
        codeY: 210,
        statusY: 230,
        priceY: 250,
        maxWidth: 48,
        codeFontSize: 17,
        statusFontSize: 9.5,
        priceFontSize: 10,
      },
    ],
  },
  front: {
    1: [
      {
        slotKey: 'front-1-main',
        path: 'M 152,190 L 248,190 Q 256,190 261,198 L 368,386 Q 375,398 360,398 L 40,398 Q 25,398 32,386 L 139,198 Q 144,190 152,190 Z',
        labelX: 200,
        codeY: 282,
        statusY: 312,
        priceY: 340,
        maxWidth: 180,
        codeFontSize: 36,
        statusFontSize: 15,
        priceFontSize: 16,
      },
    ],
    2: [
      {
        slotKey: 'front-2-front',
        path: roundedPolygon('144,190 256,190 316,304 84,304', 10),
        labelX: 200,
        codeY: 236,
        statusY: 260,
        priceY: 284,
        maxWidth: 140,
        codeFontSize: 26,
        statusFontSize: 12,
        priceFontSize: 13,
      },
      {
        slotKey: 'front-2-rear',
        path: roundedPolygon('79,312 321,312 372,402 28,402', 10),
        labelX: 200,
        codeY: 346,
        statusY: 369,
        priceY: 391,
        maxWidth: 220,
        codeFontSize: 24,
        statusFontSize: 11.5,
        priceFontSize: 12.5,
      },
    ],
    3: [
      {
        slotKey: 'front-3-front',
        path: roundedPolygon('144,190 256,190 316,304 84,304', 10),
        labelX: 200,
        codeY: 236,
        statusY: 260,
        priceY: 284,
        maxWidth: 140,
        codeFontSize: 26,
        statusFontSize: 12,
        priceFontSize: 13,
      },
      {
        slotKey: 'front-3-rear-left',
        path: roundedPolygon('79,312 196,312 196,402 28,402', 10),
        labelX: 128,
        codeY: 346,
        statusY: 368,
        priceY: 390,
        maxWidth: 110,
        codeFontSize: 22,
        statusFontSize: 11,
        priceFontSize: 12,
      },
      {
        slotKey: 'front-3-rear-right',
        path: roundedPolygon('204,312 321,312 372,402 204,402', 10),
        labelX: 272,
        codeY: 346,
        statusY: 368,
        priceY: 390,
        maxWidth: 110,
        codeFontSize: 22,
        statusFontSize: 11,
        priceFontSize: 12,
      },
    ],
  },
  right: {
    1: [
      {
        slotKey: 'right-1-main',
        path: 'M 278,10 Q 266,10 266,22 L 266,178 Q 266,190 272,200 L 378,384 Q 390,398 390,382 L 390,22 Q 390,10 378,10 Z',
        labelX: 328,
        codeY: 116,
        statusY: 142,
        priceY: 166,
        maxWidth: 108,
        codeFontSize: 30,
        statusFontSize: 13,
        priceFontSize: 14,
      },
    ],
    2: [
      {
        slotKey: 'right-2-lower',
        path: 'M 276,153 L 380,153 Q 390,153 390,163 L 390,382 Q 390,398 378,384 L 272,200 Q 266,190 266,178 L 266,163 Q 266,153 276,153 Z',
        labelX: 342,
        codeY: 202,
        statusY: 226,
        priceY: 250,
        maxWidth: 84,
        codeFontSize: 24,
        statusFontSize: 11,
        priceFontSize: 12,
      },
      {
        slotKey: 'right-2-top',
        path: roundedPolygon('266,10 390,10 390,145 266,145', 10),
        labelX: 328,
        codeY: 64,
        statusY: 88,
        priceY: 112,
        maxWidth: 108,
        codeFontSize: 26,
        statusFontSize: 12,
        priceFontSize: 13,
      },
    ],
    3: [
      {
        slotKey: 'right-3-inner',
        path: roundedPolygon('266,118 328,118 328,302 266,186', 8),
        labelX: 298,
        codeY: 162,
        statusY: 181,
        priceY: 200,
        maxWidth: 50,
        codeFontSize: 18,
        statusFontSize: 9.5,
        priceFontSize: 10,
      },
      {
        slotKey: 'right-3-top',
        path: roundedPolygon('266,10 390,10 390,110 266,110', 8),
        labelX: 328,
        codeY: 50,
        statusY: 71,
        priceY: 92,
        maxWidth: 108,
        codeFontSize: 22,
        statusFontSize: 11,
        priceFontSize: 12,
      },
      {
        slotKey: 'right-3-outer',
        path: roundedPolygon('336,118 390,118 390,394 336,312', 8),
        labelX: 363,
        codeY: 210,
        statusY: 230,
        priceY: 250,
        maxWidth: 48,
        codeFontSize: 17,
        statusFontSize: 9.5,
        priceFontSize: 10,
      },
    ],
  },
};

function numericSuffix(value: string): number {
  const match = String(value || '').trim().match(/(\d+)$/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

/**
 * Sorts a zone's blocks by `order` ascending (1 -> inner/front, 2 -> top/rear-left,
 * 3 -> outer/rear-right) and pairs them with the zone template matching count 1..3.
 */
export function assignBlocksToZoneSlots(
  zone: SeatZone,
  zoneBlocks: SeatBlock[]
): ZoneBlockAssignment[] {
  const valid = (zoneBlocks || []).filter(Boolean);
  if (valid.length === 0) return [];

  const sorted = [...valid].sort((a, b) => {
    const orderDiff = (a.order ?? 99) - (b.order ?? 99);
    if (orderDiff !== 0) return orderDiff;
    const suffixDiff = numericSuffix(a.code || a.id) - numericSuffix(b.code || b.id);
    if (Number.isFinite(suffixDiff) && suffixDiff !== 0) return suffixDiff;
    return String(a.code || a.id).localeCompare(String(b.code || b.id));
  });

  const capped = sorted.slice(0, 3);
  const count = capped.length as 1 | 2 | 3;
  const slots = ZONE_TEMPLATES[zone][count];

  return capped.map((block, index) => ({
    block,
    slot: slots[index],
  }));
}

/**
 * Sample hybrid configuration:
 * 1 Left (C1) + 3 Front (B1, B2, B3) + 1 Right (A1).
 */
export const MOCK_HYBRID_SEATING_BLOCKS: SeatBlock[] = [
  {
    id: 'C1',
    zone: 'left',
    code: 'C1',
    prices: [150, 100],
    channel: 'counter',
    status: 'available',
    order: 1,
  },
  {
    id: 'B1',
    zone: 'front',
    code: 'B1',
    prices: [200, 150],
    channel: 'online',
    status: 'available',
    order: 1,
  },
  {
    id: 'B2',
    zone: 'front',
    code: 'B2',
    prices: [150, 100],
    channel: 'online',
    status: 'available',
    order: 2,
  },
  {
    id: 'B3',
    zone: 'front',
    code: 'B3',
    prices: [150, 100],
    channel: 'counter',
    status: 'sold_out',
    order: 3,
  },
  {
    id: 'A1',
    zone: 'right',
    code: 'A1',
    prices: [150, 100],
    channel: 'counter',
    status: 'available',
    order: 1,
  },
];
