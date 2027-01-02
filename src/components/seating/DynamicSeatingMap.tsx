'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  assignBlocksToZoneSlots,
  SEATING_VIEWBOX,
  STAGE_BOUNDS,
  type SeatBlock,
  type SeatZone,
  type SlotGeometry,
} from './layoutTemplates';

export type { SeatBlock, SeatZone, BookingChannel, BlockStatus } from './layoutTemplates';

export interface DynamicSeatingMapProps {
  blocks: SeatBlock[];
  activeBlockId?: string | null;
  highlightBlockIds?: string[];
  onSelectBlock?: (block: SeatBlock) => void;
  allowSoldOutClick?: boolean;
  showLegend?: boolean;
  noBg?: boolean;
  flush?: boolean;
  gradientIdPrefix?: string;
  className?: string;
}

interface VisualStyle {
  fill: string;
  stroke: string;
  statusText: 'Available' | 'Not Available';
  statusFill: string;
  isDisabled: boolean;
}

const ZONE_ORDER: SeatZone[] = ['left', 'right', 'front'];

function getBlockVisualState(block: SeatBlock): VisualStyle {
  if (block.status === 'sold_out' || block.status === 'blocked') {
    return {
      fill: '#dc2626',
      stroke: '#f87171',
      statusText: 'Not Available',
      statusFill: '#fee2e2',
      isDisabled: true,
    };
  }
  if (block.channel === 'online') {
    return {
      fill: '#16a34a',
      stroke: '#4ade80',
      statusText: 'Available',
      statusFill: '#dcfce7',
      isDisabled: false,
    };
  }
  return {
    fill: '#d97706',
    stroke: '#fbbf24',
    statusText: 'Available',
    statusFill: '#dcfce7',
    isDisabled: false,
  };
}

function formatBlockPrices(prices: number[]): string | null {
  const valid = (prices || []).filter((p) => Number.isFinite(p) && p > 0);
  if (valid.length === 0) return null;
  return valid.map((p) => `₹${p}`).join(' & ');
}

interface FittedSvgTextProps {
  text: string;
  x: number;
  y: number;
  maxWidth: number;
  baseSize: number;
  minSize?: number;
  fill: string;
  fontWeight: number;
  letterSpacing?: number;
}

function FittedSvgText({
  text,
  x,
  y,
  maxWidth,
  baseSize,
  minSize = 7.5,
  fill,
  fontWeight,
  letterSpacing = 0.2,
}: FittedSvgTextProps) {
  const ref = useRef<SVGTextElement | null>(null);
  const [fontSize, setFontSize] = useState(baseSize);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.getComputedTextLength !== 'function') {
      setFontSize(baseSize);
      return;
    }

    el.setAttribute('font-size', String(baseSize));
    const naturalWidth = el.getComputedTextLength();
    if (naturalWidth <= maxWidth || naturalWidth === 0) {
      setFontSize(baseSize);
      return;
    }

    const scaled = Math.max(minSize, Math.floor(((baseSize * maxWidth) / naturalWidth) * 10) / 10);
    setFontSize(scaled);
  }, [text, maxWidth, baseSize, minSize]);

  return (
    <text
      ref={ref}
      x={x}
      y={y}
      textAnchor="middle"
      fill={fill}
      fontSize={fontSize}
      fontWeight={fontWeight}
      letterSpacing={letterSpacing}
      pointerEvents="none"
      style={{ textShadow: '0 1px 3px rgba(0, 0, 0, 0.75)' }}
    >
      {text}
    </text>
  );
}

function StageBlock({ prefix }: { prefix: string }) {
  const { x, y, width, height, rx } = STAGE_BOUNDS;
  const cx = x + width / 2;
  const emitters = [160, 180, 200, 220, 240];
  const stageGradId = `${prefix}-stageGrad`;
  const beamGradId = `${prefix}-beamGrad`;
  const stageClipId = `${prefix}-stageClip`;

  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id={stageGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="50%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>
        <linearGradient id={beamGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
          <stop offset="45%" stopColor="#bae6fd" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </linearGradient>
        <clipPath id={stageClipId}>
          <rect x={x} y={y} width={width} height={height} rx={rx} />
        </clipPath>
      </defs>

      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={rx}
        fill={`url(#${stageGradId})`}
        stroke="#fde68a"
        strokeWidth="1.5"
      />

      {/* Overhead Spotlights clipped inside stage bounds */}
      <g clipPath={`url(#${stageClipId})`}>
        <polygon points="160,12 140,145 190,145" fill={`url(#${beamGradId})`} />
        <polygon points="200,12 172,155 228,155" fill={`url(#${beamGradId})`} />
        <polygon points="240,12 210,145 260,145" fill={`url(#${beamGradId})`} />

        <line
          x1={x + 10}
          y1={y + 4}
          x2={x + width - 10}
          y2={y + 4}
          stroke="#0f172a"
          strokeOpacity="0.5"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {emitters.map((ex) => (
          <circle key={ex} cx={ex} cy={14} r={3} fill="#e0f2fe" />
        ))}
      </g>

      <text
        x={cx}
        y={92}
        textAnchor="middle"
        fill="#ffffff"
        fontSize={18}
        fontWeight={800}
        letterSpacing={1.5}
        style={{ textShadow: '0 2px 6px rgba(0, 0, 0, 0.7)' }}
      >
        STAGE
      </text>
      <text
        x={cx}
        y={112}
        textAnchor="middle"
        fill="#fce7f3"
        fontSize={10}
        fontWeight={700}
        letterSpacing={2}
        style={{ textShadow: '0 1px 4px rgba(0, 0, 0, 0.7)' }}
      >
        FRONT
      </text>
    </g>
  );
}

interface BlockShapeProps {
  block: SeatBlock;
  slot: SlotGeometry;
  isActive: boolean;
  dimmed: boolean;
  allowSoldOutClick: boolean;
  onSelect?: (block: SeatBlock) => void;
}

function BlockShape({
  block,
  slot,
  isActive,
  dimmed,
  allowSoldOutClick,
  onSelect,
}: BlockShapeProps) {
  const visual = getBlockVisualState(block);
  const priceText = formatBlockPrices(block.prices);
  const clickable = (!visual.isDisabled || allowSoldOutClick) && typeof onSelect === 'function';

  const handleActivate = () => {
    if (!clickable) return;
    onSelect?.(block);
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGGElement>) => {
    if (!clickable) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.(block);
    }
  };

  return (
    <g
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : -1}
      aria-label={`Block ${block.label || block.code}, ${visual.statusText}${priceText ? `, ${priceText}` : ''}`}
      aria-disabled={visual.isDisabled && !allowSoldOutClick}
      aria-pressed={isActive}
      onClick={handleActivate}
      onKeyDown={handleKeyDown}
      className={
        visual.isDisabled && !allowSoldOutClick
          ? 'cursor-not-allowed transition-opacity duration-200'
          : clickable
            ? 'cursor-pointer transition-opacity duration-200 hover:opacity-90 focus:outline-none'
            : 'transition-opacity duration-200'
      }
      style={{ opacity: dimmed ? 0.48 : 1 }}
    >
      <path
        d={slot.path}
        fill={visual.fill}
        stroke={isActive ? '#ffffff' : visual.stroke}
        strokeWidth={isActive ? 3 : 2}
        strokeLinejoin="round"
      />
      <FittedSvgText
        text={block.label || block.code}
        x={slot.labelX}
        y={slot.codeY}
        maxWidth={slot.maxWidth}
        baseSize={slot.codeFontSize}
        fill="#ffffff"
        fontWeight={900}
      />
      <FittedSvgText
        text={visual.statusText}
        x={slot.labelX}
        y={slot.statusY}
        maxWidth={slot.maxWidth}
        baseSize={slot.statusFontSize}
        fill={visual.statusFill}
        fontWeight={700}
        letterSpacing={0.1}
      />
      {priceText && (
        <FittedSvgText
          text={priceText}
          x={slot.labelX}
          y={slot.priceY}
          maxWidth={slot.maxWidth}
          baseSize={slot.priceFontSize}
          fill="#fef08a"
          fontWeight={800}
          letterSpacing={0.1}
        />
      )}
    </g>
  );
}

/**
 * Reusable dynamic event seating block map.
 * Automatically adapts left (C), front (B), and right (A) zone geometry
 * for 0..3 blocks per zone inside a responsive 400x420 viewBox.
 */
export default function DynamicSeatingMap({
  blocks,
  activeBlockId = null,
  highlightBlockIds = [],
  onSelectBlock,
  allowSoldOutClick = false,
  showLegend = true,
  noBg = false,
  flush = false,
  gradientIdPrefix,
  className = '',
}: DynamicSeatingMapProps) {
  const autoId = useId();
  const prefix = (gradientIdPrefix || `dsm-${autoId}`).replace(/[^a-zA-Z0-9_-]/g, '');

  const assignments = useMemo(() => {
    const byZone: Record<SeatZone, SeatBlock[]> = {
      left: [],
      front: [],
      right: [],
    };

    for (const block of blocks || []) {
      if (block && byZone[block.zone]) {
        byZone[block.zone].push(block);
      }
    }

    return ZONE_ORDER.flatMap((zone) => assignBlocksToZoneSlots(zone, byZone[zone]));
  }, [blocks]);

  const normalizedActive = activeBlockId ? String(activeBlockId).trim().toUpperCase() : null;
  const normalizedHighlights = useMemo(
    () => new Set((highlightBlockIds || []).map((b) => String(b).trim().toUpperCase())),
    [highlightBlockIds]
  );
  const highlightAll = normalizedHighlights.has('ALL');
  const hasAnySelection = Boolean(normalizedActive || (normalizedHighlights.size > 0 && !highlightAll));

  const svgElement = (
    <svg
      viewBox={SEATING_VIEWBOX}
      className="w-full h-auto max-h-full select-none block"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Event Seating Block Layout"
    >
      {!noBg && <rect width="400" height="420" fill="#0f172a" rx="16" />}

      <StageBlock prefix={prefix} />

      {assignments.map(({ block, slot }) => {
        const upperId = String(block.id).trim().toUpperCase();
        const upperCode = String(block.code).trim().toUpperCase();
        const isActive = Boolean(
          highlightAll ||
            (normalizedActive && (upperId === normalizedActive || upperCode === normalizedActive)) ||
            normalizedHighlights.has(upperId) ||
            normalizedHighlights.has(upperCode)
        );
        const dimmed = Boolean(hasAnySelection && !isActive);

        return (
          <BlockShape
            key={block.id || `${block.zone}-${block.code}`}
            block={block}
            slot={slot}
            isActive={isActive}
            dimmed={dimmed}
            allowSoldOutClick={allowSoldOutClick}
            onSelect={onSelectBlock}
          />
        );
      })}
    </svg>
  );

  if (noBg) {
    return <div className={`p-0 bg-transparent ${className}`.trim()}>{svgElement}</div>;
  }

  return (
    <div
      className={`${
        flush
          ? 'w-full bg-[#0e1525] p-3 shadow-md'
          : 'w-full bg-[#0e1525] border border-slate-800 rounded-3xl p-4 shadow-md'
      } ${className}`.trim()}
    >
      {showLegend && (
        <div className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2 mb-3 flex items-center justify-around text-xs font-bold text-slate-200">
          <span className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-[#16a34a] inline-block" />
            <span>Online</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-[#d97706] inline-block" />
            <span>Counter</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-[#dc2626] inline-block" />
            <span>Not Available</span>
          </span>
        </div>
      )}

      <div className="rounded-2xl overflow-hidden bg-[#0f172a] border border-slate-800/80">
        {svgElement}
      </div>
    </div>
  );
}
