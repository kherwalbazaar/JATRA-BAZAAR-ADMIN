'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Plus,
  Save,
  Trash2,
  Edit3,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  RotateCcw,
  Loader2,
  Link2,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import {
  DEFAULT_NOTICE_BAR_CONFIG,
  sanitizeNoticeLink,
  type NoticeBarConfig,
  type NoticeItem,
} from '@/lib/notice-bar';
import { useAdminPopup } from '@/context/AdminPopupContext';

const EMOJI_SUGGESTIONS = ['🎟️', '🔥', '🎭', '📢', '⚡', '📞', '✨', '🚨'];
const QUICK_LINKS = [
  { label: 'Events', value: '/events' },
  { label: 'Parties', value: '/parties' },
  { label: 'Support', value: '/support' },
];

interface NoticeBarViewProps {
  onRegisterUnsavedGuard?: (
    guard: { isDirty: () => boolean; save: () => Promise<boolean>; title?: string; itemTitle?: string } | null
  ) => void;
}

export default function NoticeBarView({ onRegisterUnsavedGuard }: NoticeBarViewProps = {}) {
  const { alert: adminAlert, confirm: adminConfirm } = useAdminPopup();

  const [config, setConfig] = useState<NoticeBarConfig>(DEFAULT_NOTICE_BAR_CONFIG);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [isDefault, setIsDefault] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Add notice form
  const [newText, setNewText] = useState('');
  const [newLink, setNewLink] = useState('');
  const [newActive, setNewActive] = useState(true);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editLink, setEditLink] = useState('');

  const showSuccessToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/notice-bar?t=${Date.now()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Failed to load notice bar configuration.');
        return;
      }
      const nextConfig: NoticeBarConfig = data.config || DEFAULT_NOTICE_BAR_CONFIG;
      setConfig(nextConfig);
      setSavedSnapshot(JSON.stringify(nextConfig));
      setIsDefault(Boolean(data.isDefault));
      setUpdatedAt(data.updatedAt || nextConfig.updatedAt || null);
    } catch {
      setErrorMsg('Network error while loading notice bar settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedSnapshot) return false;
    return JSON.stringify(config) !== savedSnapshot;
  }, [config, savedSnapshot]);

  const isDirtyNow = hasUnsavedChanges || editingId !== null;

  useEffect(() => {
    if (!isDirtyNow) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirtyNow]);

  const activeItems = useMemo(
    () => config.items.filter((item) => item.isActive && item.text.trim().length > 0),
    [config.items]
  );

  const persistConfig = async (
    nextConfig: NoticeBarConfig,
    toastMessage = 'Saved to database and synced to homepage.'
  ): Promise<boolean> => {
    const previousConfig = config;
    setConfig(nextConfig);
    setSaving(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/notice-bar', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextConfig),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setConfig(previousConfig);
        const message = data?.error || 'Could not save notice bar configuration.';
        setErrorMsg(message);
        await adminAlert({
          type: 'error',
          title: 'Database Save Failed',
          message,
        });
        return false;
      }

      const savedConfig: NoticeBarConfig = data.config;
      setConfig(savedConfig);
      setSavedSnapshot(JSON.stringify(savedConfig));
      setIsDefault(false);
      setUpdatedAt(data.updatedAt || savedConfig.updatedAt || new Date().toISOString());
      showSuccessToast(toastMessage);
      return true;
    } catch {
      setConfig(previousConfig);
      setErrorMsg('Network error while saving to database.');
      await adminAlert({
        type: 'error',
        title: 'Network Error',
        message: 'Could not reach the server to save notice bar changes.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const cleanText = newText.trim();
    if (!cleanText) return;

    const rawLink = newLink.trim();
    if (rawLink && !sanitizeNoticeLink(rawLink)) {
      setErrorMsg('Link URL must start with "/", "http://", or "https://".');
      return;
    }
    setErrorMsg('');

    const item: NoticeItem = {
      id: `notice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: cleanText.slice(0, 240),
      linkUrl: sanitizeNoticeLink(rawLink),
      isActive: newActive,
      order: config.items.length,
    };

    const nextConfig: NoticeBarConfig = {
      ...config,
      items: [...config.items, item].map((entry, idx) => ({ ...entry, order: idx })),
    };

    const ok = await persistConfig(nextConfig, 'Notice added and saved to database.');
    if (ok) {
      setNewText('');
      setNewLink('');
      setNewActive(true);
    }
  };

  const handleStartEdit = (item: NoticeItem) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditLink(item.linkUrl || '');
    setErrorMsg('');
  };

  const handleSaveEdit = async (id: string) => {
    if (saving) return;
    const cleanText = editText.trim();
    if (!cleanText) return;

    const rawLink = editLink.trim();
    if (rawLink && !sanitizeNoticeLink(rawLink)) {
      setErrorMsg('Link URL must start with "/", "http://", or "https://".');
      return;
    }
    setErrorMsg('');

    const nextConfig: NoticeBarConfig = {
      ...config,
      items: config.items.map((item) =>
        item.id === id
          ? {
              ...item,
              text: cleanText.slice(0, 240),
              linkUrl: sanitizeNoticeLink(rawLink),
            }
          : item
      ),
    };

    const ok = await persistConfig(nextConfig, 'Notice updated in database.');
    if (ok) {
      setEditingId(null);
    }
  };

  const handleToggleItem = async (id: string) => {
    if (saving) return;
    const target = config.items.find((item) => item.id === id);
    const nextConfig: NoticeBarConfig = {
      ...config,
      items: config.items.map((item) =>
        item.id === id ? { ...item, isActive: !item.isActive } : item
      ),
    };
    await persistConfig(
      nextConfig,
      target?.isActive ? 'Notice paused in database.' : 'Notice enabled in database.'
    );
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    if (saving) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= config.items.length) return;
    const next = [...config.items];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    const nextConfig: NoticeBarConfig = {
      ...config,
      items: next.map((item, idx) => ({ ...item, order: idx })),
    };
    await persistConfig(nextConfig, 'Notice order saved to database.');
  };

  const handleDeleteItem = async (item: NoticeItem) => {
    if (saving) return;
    const ok = await adminConfirm({
      type: 'delete',
      title: 'Delete Notice?',
      subtitle: 'Permanent Database Delete',
      message: 'This notice will be permanently removed from the database and homepage.',
      itemTitle: item.text,
      itemSubtitle: item.linkUrl ? `Link: ${item.linkUrl}` : 'No link attached',
      confirmText: 'Delete Notice',
    });
    if (!ok) return;

    const nextConfig: NoticeBarConfig = {
      ...config,
      items: config.items
        .filter((entry) => entry.id !== item.id)
        .map((entry, idx) => ({ ...entry, order: idx })),
    };

    const saved = await persistConfig(nextConfig, 'Notice deleted from database.');
    if (saved && editingId === item.id) {
      setEditingId(null);
    }
  };

  const handleToggleVisibility = async () => {
    if (saving) return;
    const nextEnabled = !config.enabled;
    const nextConfig: NoticeBarConfig = {
      ...config,
      enabled: nextEnabled,
    };
    await persistConfig(
      nextConfig,
      nextEnabled ? 'Notice bar is now visible on homepage.' : 'Notice bar is now hidden on homepage.'
    );
  };

  const handleResetDefaults = async () => {
    if (saving) return;
    const ok = await adminConfirm({
      type: 'warning',
      title: 'Reset to Default Notices?',
      subtitle: 'Restore Defaults in Database',
      message: 'This will replace the current notices in the database with the 4 default announcements.',
      confirmText: 'Reset & Save',
    });
    if (!ok) return;

    const nextConfig: NoticeBarConfig = {
      ...DEFAULT_NOTICE_BAR_CONFIG,
      items: DEFAULT_NOTICE_BAR_CONFIG.items.map((item) => ({ ...item })),
    };
    const saved = await persistConfig(nextConfig, 'Default notices restored in database.');
    if (saved) setEditingId(null);
  };

  const previewItems = useMemo(() => {
    if (!config.enabled || activeItems.length === 0) return [];
    const repeatCount = Math.max(1, Math.ceil(4 / activeItems.length));
    return Array.from({ length: repeatCount }, () => activeItems).flat();
  }, [config.enabled, activeItems]);

  useEffect(() => {
    if (!onRegisterUnsavedGuard) return;
    onRegisterUnsavedGuard({
      isDirty: () => isDirtyNow,
      save: () => persistConfig(config, 'Notice bar settings saved to database.'),
      title: 'Unsaved Notice Bar Changes',
      itemTitle: 'Homepage Notice Bar',
    });
    return () => onRegisterUnsavedGuard(null);
  });

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </span>
            <span>Homepage Notice Bar</span>
          </h2>
          <p className="text-xs text-slate-500 font-semibold mt-1">
            All additions, edits, reordering, pauses, and deletions save directly to the database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadConfig}
            disabled={loading || saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Reload
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={loading || saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={() => persistConfig(config, 'Display settings saved to database.')}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4f39f6] hover:bg-[#432ee0] text-white text-xs font-bold shadow-md shadow-indigo-600/25 transition-all active:scale-95 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : 'Save Settings'}</span>
          </button>
        </div>
      </div>

      {/* Status alerts */}
      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {hasUnsavedChanges && !saving && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold">
          <span>Display settings modified. Click &ldquo;Save Settings&rdquo; to update badge label or speed.</span>
          <button
            type="button"
            onClick={() => persistConfig(config, 'Display settings saved to database.')}
            disabled={saving}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex-shrink-0"
          >
            Save Now
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* Live Preview Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-black text-slate-900">Live Homepage Preview</h3>
            {isDefault && (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                Default Preset
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-400">
            <span>
              Active: <strong className="text-slate-700">{activeItems.length}</strong> / {config.items.length}
            </span>
            {updatedAt && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Updated {new Date(updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="h-10 rounded-xl bg-slate-100 animate-pulse" />
        ) : !config.enabled ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-3 px-4 text-xs font-semibold text-slate-500 flex items-center gap-2">
            <EyeOff className="w-4 h-4 text-slate-400" />
            <span>Notice bar is currently hidden on the homepage.</span>
          </div>
        ) : activeItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 py-3 px-4 text-xs font-semibold text-amber-800">
            No active notices. Add or enable a notice below to show the bar below the slider.
          </div>
        ) : (
          <div className="admin-notice-wrap relative flex items-center h-9 w-full rounded-xl shadow-xs overflow-hidden">
            <div
              className="flex-shrink-0 h-9 z-10 flex items-center justify-center bg-red-600 text-white px-3"
              title={config.badgeLabel || 'Notice'}
            >
              <Megaphone className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 h-9 flex items-center bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 border-y border-r border-amber-500/70 rounded-r-xl overflow-hidden">
              <div className="relative flex-1 h-full flex items-center overflow-hidden">
                <div
                  className="admin-notice-track flex items-center"
                  style={{ animationDuration: `${config.speedSeconds}s` }}
                >
                  {[0, 1].map((copy) => (
                    <div key={copy} className="flex items-center" aria-hidden={copy === 1}>
                      {previewItems.map((item, idx) => (
                        <span
                          key={`${copy}-${item.id}-${idx}`}
                          className="inline-flex items-center gap-3 px-5 text-[12px] font-bold text-slate-900 whitespace-nowrap"
                        >
                          <span>{item.text}</span>
                          {item.linkUrl && (
                            <span className="text-[10px] font-extrabold text-indigo-700 underline">
                              ({item.linkUrl})
                            </span>
                          )}
                          <span className="text-red-600 text-[10px]">★</span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex-shrink-0 h-full z-10 flex items-center justify-center bg-transparent px-2.5">
                <span className="w-6 h-6 rounded-full bg-rose-100 text-red-600 flex items-center justify-center">
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Display Configuration */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900">Bar Display Settings</h3>
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={() => persistConfig(config, 'Display settings saved to database.')}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Display Settings
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200/70">
            <div className="pr-3">
              <span className="text-xs font-bold text-slate-800 block">Show Below Slider</span>
              <span className="text-[10px] text-slate-500 font-medium">
                Saves immediately to database
              </span>
            </div>
            <button
              type="button"
              disabled={saving || loading}
              onClick={handleToggleVisibility}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 ${
                config.enabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {config.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {config.enabled ? 'Visible' : 'Hidden'}
            </button>
          </div>

          <div>
            <label htmlFor="notice-badge-label" className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
              Badge Label
            </label>
            <input
              id="notice-badge-label"
              type="text"
              maxLength={24}
              value={config.badgeLabel}
              onChange={(e) => setConfig((prev) => ({ ...prev, badgeLabel: e.target.value }))}
              placeholder="Notice"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="notice-speed" className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Scroll Duration ({config.speedSeconds}s)
              </label>
              <div className="flex items-center gap-1">
                {[
                  { label: 'Fast', val: 55 },
                  { label: 'Normal', val: 90 },
                  { label: 'Slow', val: 130 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      persistConfig(
                        { ...config, speedSeconds: preset.val },
                        `Scroll speed set to ${preset.label} (${preset.val}s) in database.`
                      )
                    }
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold disabled:opacity-50 ${
                      config.speedSeconds === preset.val
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="notice-speed"
              type="range"
              min={30}
              max={180}
              value={config.speedSeconds}
              onChange={(e) => setConfig((prev) => ({ ...prev, speedSeconds: Number(e.target.value) }))}
              className="w-full accent-indigo-600 cursor-pointer mt-2"
            />
          </div>
        </div>
      </div>

      {/* Add Notice Form */}
      <form onSubmit={handleAddNotice} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">Add New Notice</h3>
          <span className="text-[11px] font-semibold text-slate-400">Max 240 characters</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7">
            <label htmlFor="new-notice-text" className="text-[11px] font-bold text-slate-600 block mb-1">
              Announcement Text *
            </label>
            <input
              id="new-notice-text"
              type="text"
              maxLength={240}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="e.g. 🎟️ Book tickets online & get instant QR code entry"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
            />
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[10px] font-bold text-slate-400">Quick Emoji:</span>
              {EMOJI_SUGGESTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setNewText((prev) => `${emoji} ${prev}`.trimStart())}
                  className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-xs transition-colors"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-5">
            <label htmlFor="new-notice-link" className="text-[11px] font-bold text-slate-600 block mb-1">
              Optional Click Link
            </label>
            <div className="relative">
              <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="new-notice-link"
                type="text"
                value={newLink}
                onChange={(e) => setNewLink(e.target.value)}
                placeholder="/events or https://..."
                className="w-full h-10 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[10px] font-bold text-slate-400">Quick Route:</span>
              {QUICK_LINKS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setNewLink(item.value)}
                  className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-[10px] font-bold text-slate-600 transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newActive}
              onChange={(e) => setNewActive(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
            />
            <span>Active immediately</span>
          </label>

          <button
            type="submit"
            disabled={!newText.trim() || saving || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold transition-all"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Add &amp; Save Notice</span>
          </button>
        </div>
      </form>

      {/* Existing Notices List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">
            Notice Queue ({config.items.length})
          </h3>
          <span className="text-[11px] font-semibold text-slate-400">
            Every edit or delete saves straight to database
          </span>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
          </div>
        ) : config.items.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl text-xs font-semibold text-slate-400">
            No notices in database. Use the form above to add an announcement.
          </div>
        ) : (
          <div className="space-y-2.5">
            {config.items.map((item, idx) => {
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3.5 transition-all ${
                    item.isActive
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50/80 border-slate-200/70 opacity-75'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <input
                          type="text"
                          maxLength={240}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="md:col-span-8 h-9 px-3 rounded-xl border border-indigo-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                        <input
                          type="text"
                          value={editLink}
                          onChange={(e) => setEditLink(e.target.value)}
                          placeholder="Optional link (/events or https://...)"
                          className="md:col-span-4 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={!editText.trim() || saving}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-xs font-bold text-white"
                        >
                          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          Save Edit
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-black flex items-center justify-center flex-shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-bold text-slate-900 break-words">{item.text}</p>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-200/70 text-slate-600'
                              }`}
                            >
                              {item.isActive ? 'Active' : 'Paused'}
                            </span>
                            {item.linkUrl && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                                <Link2 className="w-3 h-3" />
                                {item.linkUrl}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, -1)}
                          disabled={idx === 0 || saving}
                          title="Move up"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, 1)}
                          disabled={idx === config.items.length - 1 || saving}
                          title="Move down"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleItem(item.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-50 ${
                            item.isActive
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {item.isActive ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleStartEdit(item)}
                          title="Edit notice"
                          className="p-1.5 rounded-lg border border-slate-200 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDeleteItem(item)}
                          title="Delete notice"
                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <style jsx>{`
        .admin-notice-track {
          display: inline-flex;
          width: max-content;
          animation: admin-notice-scroll 90s linear infinite;
          will-change: transform;
        }
        .admin-notice-wrap:hover .admin-notice-track {
          animation-play-state: paused;
        }
        @keyframes admin-notice-scroll {
          from {
            transform: translateX(0);
          }
          to {
            transform: translateX(-50%);
          }
        }
      `}</style>
    </div>
  );
}
