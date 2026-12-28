'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BlockCategory,
  defaultBlockCategories,
  isLegacyBuiltin,
  loadBlockCategories,
  normalizeBlockCategory,
  saveBlockCategories as cacheBlockCategories,
} from '@/lib/blockCategories';
import * as fs from '@/lib/firestore';
import {
  sbFetchBlockCategories,
  sbUpdateBlockChannel,
  sbUpdateBlockName,
  sbSaveAllBlockCategories,
  sbSubscribeBlockCategories,
} from '@/lib/supabase-db';

const SAVE_DEBOUNCE_MS = 150;

/**
 * Block categories with Supabase as the primary single source of truth.
 * - Live subscription to Supabase Realtime (postgres_changes & broadcast).
 * - Real-time channel toggling persists immediately to Supabase `public.block_categories`.
 * - Automatic optimistic UI with rollback on network/database failure.
 * - Dual-writes to Firestore and caches in localStorage as fallback.
 */
export function useBlockCategories(eventId?: string | null) {
  const cleanEventId = String(eventId || '').trim() || null;
  const [blocks, setBlocksState] = useState<BlockCategory[]>(() => {
    const cached = loadBlockCategories(cleanEventId);
    return cached.length ? cached : defaultBlockCategories();
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<BlockCategory[]>(blocks);
  latest.current = blocks;
  const hasPerEventDoc = useRef<boolean>(false);

  // Refresh global fallback from Supabase (or settings row when scoped to an event)
  const refreshFromSupabase = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const remote = await sbFetchBlockCategories();
      const cleaned = remote
        .filter((b) => !isLegacyBuiltin(b.id, b.builtin))
        .map(normalizeBlockCategory);

      if (cleaned.length > 0 && (!cleanEventId || !hasPerEventDoc.current)) {
        setBlocksState(cleaned);
        cacheBlockCategories(cleaned, cleanEventId);
        setError(null);
        if (!cleanEventId) {
          fs.saveBlockCategories(cleaned).catch(() => {});
        }
      } else if (isInitial && !cleanEventId) {
        const defaults = defaultBlockCategories();
        await sbSaveAllBlockCategories(defaults);
        setBlocksState(defaults);
        cacheBlockCategories(defaults, cleanEventId);
      }
    } catch (err: any) {
      console.warn('[useBlockCategories] Supabase fetch warning, using cache/fallback:', err?.message || err);
      if (isInitial && !hasPerEventDoc.current) {
        const cached = loadBlockCategories(cleanEventId);
        setBlocksState(cached.length ? cached : defaultBlockCategories());
        setError('Connected using local cache. Check Supabase connection.');
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [cleanEventId]);

  useEffect(() => {
    let active = true;
    hasPerEventDoc.current = false;

    const cached = loadBlockCategories(cleanEventId);
    setBlocksState(cached.length ? cached : defaultBlockCategories());

    // 1. Subscribe to per-event Firestore settings doc (or global collection when unscoped)
    const unsubFs = fs.listenBlockCategoriesForEvent(cleanEventId, (remote, isPerEvent) => {
      if (!active) return;
      const cleaned = remote
        .filter((b) => !isLegacyBuiltin(b.id, b.builtin))
        .map(normalizeBlockCategory);

      if (cleanEventId) {
        if (isPerEvent && cleaned.length > 0) {
          hasPerEventDoc.current = true;
          setBlocksState(cleaned);
          cacheBlockCategories(cleaned, cleanEventId);
          setLoading(false);
          setError(null);
        } else {
          hasPerEventDoc.current = false;
          refreshFromSupabase(true);
        }
      } else if (cleaned.length && !latest.current.length) {
        setBlocksState(cleaned);
        cacheBlockCategories(cleaned, null);
      }
    });

    // 2. Global Supabase load + realtime fallback
    refreshFromSupabase(true);
    const unsubSb = sbSubscribeBlockCategories(() => {
      if (active && (!cleanEventId || !hasPerEventDoc.current)) {
        refreshFromSupabase(false);
      }
    });

    const onFocus = () => {
      if (active && (!cleanEventId || !hasPerEventDoc.current)) {
        refreshFromSupabase(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      active = false;
      unsubSb();
      unsubFs();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [cleanEventId, refreshFromSupabase]);

  /**
   * Dedicated channel switch action for an individual block category.
   * - Optimistically updates UI.
   * - Persists per-event (settings/blockCategories__<eventId>) when eventId is set,
   *   or global block_categories otherwise.
   */
  const setBlockChannel = useCallback(
    async (id: string, mode: 'online' | 'counter'): Promise<{ success: boolean; error?: string }> => {
      const prevBlocks = latest.current;
      const isOnline = mode === 'online';

      setUpdatingId(id);
      setError(null);

      const optimistic = prevBlocks.map((b) =>
        b.id === id
          ? {
              ...b,
              online: isOnline,
              counter: !isOnline,
              enabled: isOnline,
            }
          : b
      );
      setBlocksState(optimistic);
      cacheBlockCategories(optimistic, cleanEventId);

      try {
        if (cleanEventId) {
          hasPerEventDoc.current = true;
          await fs.saveBlockCategoriesForEvent(cleanEventId, optimistic);
        } else {
          const res = await sbUpdateBlockChannel(id, mode);
          if (!res.success) {
            throw new Error(res.error || 'Failed to update selling channel in Supabase');
          }
          fs.saveBlockCategories(optimistic).catch((err) => {
            console.warn('[useBlockCategories] Firestore dual-write notice:', err);
          });
        }

        setUpdatingId(null);
        return { success: true };
      } catch (err: any) {
        const errMsg = err?.message || 'Database update failed';
        console.error(`[useBlockCategories] Failed to update block ${id}:`, errMsg);

        setBlocksState(prevBlocks);
        cacheBlockCategories(prevBlocks, cleanEventId);
        setUpdatingId(null);
        setError(`Failed to update ${id}: ${errMsg}. Reverted to previous status.`);

        return { success: false, error: errMsg };
      }
    },
    [cleanEventId]
  );

  /**
   * Update a block's display name with per-event persistence.
   */
  const setBlockName = useCallback(async (id: string, name: string): Promise<void> => {
    const next = latest.current.map((b) => (b.id === id ? { ...b, name } : b));
    setBlocksState(next);
    cacheBlockCategories(next, cleanEventId);

    if (cleanEventId) {
      hasPerEventDoc.current = true;
      await fs.saveBlockCategoriesForEvent(cleanEventId, next);
    } else {
      await sbUpdateBlockName(id, name);
      fs.saveBlockCategories(next).catch(() => {});
    }
  }, [cleanEventId]);

  /**
   * Persist complete block set edits (batch).
   */
  const setBlocks = useCallback((next: BlockCategory[], immediate = false) => {
    setBlocksState(next);
    cacheBlockCategories(next, cleanEventId);

    if (saveTimer.current) clearTimeout(saveTimer.current);

    const persist = () => {
      if (cleanEventId) {
        hasPerEventDoc.current = true;
        fs.saveBlockCategoriesForEvent(cleanEventId, latest.current).catch((err) =>
          console.warn('[useBlockCategories] saveBlockCategoriesForEvent error:', err)
        );
      } else {
        sbSaveAllBlockCategories(latest.current).catch((err) =>
          console.warn('[useBlockCategories] sbSaveAllBlockCategories error:', err)
        );
        fs.saveBlockCategories(latest.current).catch((err) =>
          console.warn('[useBlockCategories] saveBlockCategories error:', err)
        );
      }
    };

    if (immediate) {
      persist();
      return;
    }
    saveTimer.current = setTimeout(persist, SAVE_DEBOUNCE_MS);
  }, [cleanEventId]);

  const labels = useMemo(() => Object.fromEntries(blocks.map((b) => [b.id, b.name])), [blocks]);

  /** "Counter" when the block sells at the counter, otherwise "Online". */
  const channelLabels = useMemo(
    () => Object.fromEntries(blocks.map((b) => [b.id, b.counter ? 'Counter' : 'Online'])),
    [blocks]
  );

  // A block is unavailable (dimmed) only when it sells on neither channel.
  const disabledBlocks = useMemo(
    () => blocks.filter((b) => !b.online && !b.counter).map((b) => b.id),
    [blocks]
  );

  const onlineBlocks = useMemo(() => blocks.filter((b) => b.online).map((b) => b.id), [blocks]);
  const counterBlocks = useMemo(() => blocks.filter((b) => b.counter).map((b) => b.id), [blocks]);
  const isOnlineBlock = useCallback((id: string) => blocks.some((b) => b.id === id && b.online), [blocks]);
  const isCounterBlock = useCallback((id: string) => blocks.some((b) => b.id === id && b.counter), [blocks]);

  return {
    blocks,
    setBlocks,
    labels,
    channelLabels,
    disabledBlocks,
    onlineBlocks,
    counterBlocks,
    isOnlineBlock,
    isCounterBlock,
    loading,
    error,
    updatingId,
    setBlockChannel,
    setBlockName,
    reload: refreshFromSupabase,
  };
}
