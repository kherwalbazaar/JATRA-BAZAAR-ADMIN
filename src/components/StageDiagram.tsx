'use client';

import React, { useMemo } from 'react';
import { BlockCategory, DIAGRAM_BLOCK_IDS } from '@/lib/blockCategories';
import DynamicSeatingMap, {
  type SeatBlock,
  type SeatZone,
} from '@/components/seating/DynamicSeatingMap';

interface StageDiagramProps {
  /** Blocks to highlight (e.g. ["B1"] or ["All"] for every block). */
  highlightBlocks?: string[];
  /** Currently selected block (highlighted even without highlightBlocks). */
  activeBlock?: string | null;
  /** When provided, blocks become clickable. */
  onBlockClick?: (blockId: string) => void;
  /** Unique prefix so multiple diagrams on a page don't clash on gradient ids. */
  gradientIdPrefix?: string;
  /** Flush to container edges: no rounded corners / borders. */
  flush?: boolean;
  /** When true, removes the outer dark card background and inner SVG background rect for a transparent layout */
  noBg?: boolean;
  /** Optional display names per block id (overrides the drawn label). */
  labels?: Record<string, string>;
  /** Per-block channel text ("Counter" / "Online") shown under the block name. */
  channelLabels?: Record<string, string>;
  /** Per-block seat usage — blocks with every seat booked are drawn red. */
  seatStats?: Record<string, { total: number; booked: number }>;
  /** Block ids that are disabled — drawn dimmed and not clickable. */
  disabledBlocks?: string[];
  /** Optional explicit list of configured blocks for dynamic zone adaptation. */
  blocks?: BlockCategory[];
  /** Optional per-block prices (e.g., { B1: [200, 150] }). */
  blockPrices?: Record<string, number[]>;
  className?: string;
}

/** Aggregates seats per block: { total seats, booked seats }. */
export function buildSeatStats(
  seats: { blockId?: string; status?: string }[]
): Record<string, { total: number; booked: number }> {
  const stats: Record<string, { total: number; booked: number }> = {};
  for (const s of seats) {
    const id = s.blockId ? String(s.blockId).toUpperCase() : '';
    if (!id) continue;
    if (!stats[id]) stats[id] = { total: 0, booked: 0 };
    stats[id].total += 1;
    if (s.status === 'booked') stats[id].booked += 1;
  }
  return stats;
}

/** Aggregates unique sorted seat prices per block (descending, e.g. [200, 150]). */
export function buildBlockPrices(
  seats: { blockId?: string; price?: number }[]
): Record<string, number[]> {
  const map = new Map<string, Set<number>>();
  for (const s of seats) {
    const id = s.blockId ? String(s.blockId).trim().toUpperCase() : '';
    const price = Number(s.price);
    if (!id || !Number.isFinite(price) || price <= 0) continue;
    if (!map.has(id)) map.set(id, new Set());
    map.get(id)!.add(price);
  }
  const result: Record<string, number[]> = {};
  map.forEach((set, id) => {
    result[id] = Array.from(set).sort((a, b) => b - a);
  });
  return result;
}

function inferZoneFromCode(codeOrId: string): SeatZone {
  const clean = String(codeOrId || '').trim().toUpperCase();
  if (clean.startsWith('C')) return 'left';
  if (clean.startsWith('A')) return 'right';
  return 'front';
}

function inferOrder(codeOrId: string, explicitOrder: number | undefined, fallbackIdx: number): number {
  if (typeof explicitOrder === 'number' && Number.isFinite(explicitOrder)) {
    return explicitOrder;
  }
  const match = String(codeOrId || '').trim().match(/(\d+)$/);
  if (match) return Number(match[1]);
  return fallbackIdx + 1;
}

function fallbackPricesForBlock(id: string): number[] {
  const upper = String(id || '').trim().toUpperCase();
  if (upper === 'B1' || upper === 'B') return [200, 150];
  if (upper === 'B2' || upper === 'B3') return [150, 100];
  if (upper === 'C3' || upper === 'A3') return [100, 80];
  return [150, 100];
}

export default function StageDiagram({
  highlightBlocks = [],
  activeBlock = null,
  onBlockClick,
  gradientIdPrefix = 'stage',
  flush = false,
  noBg = false,
  labels,
  channelLabels,
  seatStats,
  disabledBlocks = [],
  blocks,
  blockPrices,
  className = '',
}: StageDiagramProps) {
  const dynamicBlocks = useMemo<SeatBlock[]>(() => {
    const source: BlockCategory[] =
      blocks && blocks.length > 0
        ? blocks
        : DIAGRAM_BLOCK_IDS.map((id, idx) => ({
            id,
            name: labels?.[id] || id,
            enabled: channelLabels?.[id] !== 'Counter',
            online: channelLabels?.[id] !== 'Counter',
            counter: channelLabels?.[id] === 'Counter',
            builtin: true,
            order: idx,
          }));

    return source.map((b, idx) => {
      const id = String(b.id || '').trim();
      const rawLabel = (labels && labels[id]) || b.code || b.name || id;
      const code = String(rawLabel).replace(/^block\s+/i, '').trim() || id;
      const zone =
        b.zone === 'left' || b.zone === 'front' || b.zone === 'right'
          ? b.zone
          : inferZoneFromCode(id || code);

      const stat = seatStats?.[id] || seatStats?.[id.toUpperCase()];
      const isFull = !!stat && stat.total > 0 && stat.booked >= stat.total;
      const isDisabled = disabledBlocks.includes(id);

      const status =
        b.status === 'blocked' || isDisabled
          ? 'blocked'
          : b.status === 'sold_out' || isFull
            ? 'sold_out'
            : 'available';

      const chLabel = channelLabels?.[id];
      const channel = chLabel
        ? chLabel === 'Counter'
          ? 'counter'
          : 'online'
        : b.online
          ? 'online'
          : 'counter';

      const upperId = id.toUpperCase();
      const customPrices = blockPrices?.[id] || blockPrices?.[upperId];
      const prices =
        customPrices?.length
          ? customPrices
          : Array.isArray(b.prices) && b.prices.length > 0
            ? b.prices
            : fallbackPricesForBlock(id);

      return {
        id,
        zone,
        code,
        prices,
        channel,
        status,
        order: inferOrder(id || code, b.order, idx),
      };
    });
  }, [blocks, labels, channelLabels, seatStats, disabledBlocks, blockPrices]);

  return (
    <DynamicSeatingMap
      blocks={dynamicBlocks}
      activeBlockId={activeBlock}
      highlightBlockIds={highlightBlocks}
      onSelectBlock={onBlockClick ? (blk) => onBlockClick(blk.id) : undefined}
      showLegend={!noBg && !flush}
      noBg={noBg}
      flush={flush}
      gradientIdPrefix={gradientIdPrefix}
      className={className}
    />
  );
}
