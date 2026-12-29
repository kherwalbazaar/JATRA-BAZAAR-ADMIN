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

export default function NoticeBarView() {
  const { alert: adminAlert, confirm: adminConfirm } = useAdminPopup();

  const [config, setConfig] = useState<NoticeBarConfig>(DEFAULT_NOTICE_BAR_CONFIG);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [isDefault, setIsDefault] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Add notice form
  const [newText, setNewText] = useState('');
  const [newLink, setNewLink] = useState('');
  const [newActive, setNewActive] = useState(true);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editLink, setEditLink] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/notice-bar', {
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

  const activeItems = useMemo(
    () => config.items.filter((item) => item.isActive && item.text.trim().length > 0),
    [config.items]
  );

  const persistConfig = async (nextConfig: NoticeBarConfig, successTitle = 'Notice Bar Published!') => {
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
        await adminAlert({
          type: 'error',
          title: 'Failed to Save Notice Bar',
          message: data?.error || 'Could not save notice bar configuration.',
        });
        return false;
      }
      const savedConfig: NoticeBarConfig = data.config;
      setConfig(savedConfig);
      setSavedSnapshot(JSON.stringify(savedConfig));
      setIsDefault(false);
      setUpdatedAt(data.updatedAt || savedConfig.updatedAt || new Date().toISOString());
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3500);
      await adminAlert({
        type: 'updated',
        title: successTitle,
        subtitle: 'Live on Homepage',
        message: 'Notice bar settings have been saved to the database and synced to the customer homepage.',
      });
      return true;
    } catch {
      await adminAlert({
        type: 'error',
        title: 'Network Error',
        message: 'Could not reach the server to save notice bar settings.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddNotice = (e: React.FormEvent) => {
    e.preventDefault();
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

    setConfig((prev) => ({
      ...prev,
      items: [...prev.items, item].map((entry, idx) => ({ ...entry, order: idx })),
    }));
    setNewText('');
    setNewLink('');
    setNewActive(true);
  };

  const handleStartEdit = (item: NoticeItem) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditLink(item.linkUrl || '');
    setErrorMsg('');
  };

  const handleSaveEdit = (id: string) => {
    const cleanText = editText.trim();
    if (!cleanText) return;

    const rawLink = editLink.trim();
    if (rawLink && !sanitizeNoticeLink(rawLink)) {
      setErrorMsg('Link URL must start with "/", "http://", or "https://".');
      return;
    }
    setErrorMsg('');

    setConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id
          ? {
              ...item,
              text: cleanText.slice(0, 240),
              linkUrl: sanitizeNoticeLink(rawLink),
            }
          : item
      ),
    }));
    setEditingId(null);
  };

  const handleToggleItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, isActive: !item.isActive } : item
      ),
    }));
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= config.items.length) return;
    setConfig((prev) => {
      const next = [...prev.items];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return {
        ...prev,
        items: next.map((item, idx) => ({ ...item, order: idx })),
      };
    });
  };

  const handleDeleteItem = async (item: NoticeItem) => {
    const ok = await adminConfirm({
      type: 'delete',
      title: 'Delete Notice?',
      subtitle: 'Remove Announcement',
      message: 'Remove this notice from the homepage notice bar?',
      itemTitle: item.text,
      itemSubtitle: item.linkUrl ? `Link: ${item.linkUrl}` : 'No link attached',
      confirmText: 'Delete Notice',
    });
    if (!ok) return;

    setConfig((prev) => ({
      ...prev,
      items: prev.items
        .filter((entry) => entry.id !== item.id)
        .map((entry, idx) => ({ ...entry, order: idx })),
    }));
    if (editingId === item.id) setEditingId(null);
  };

  const handleResetDefaults = async () => {
    const ok = await adminConfirm({
      type: 'warning',
      title: 'Reset to Default Notices?',
      subtitle: 'Restore Defaults',
      message: 'This will replace the current draft notices with the 4 default announcements. Click Save & Publish afterward to update the live site.',
      confirmText: 'Reset Draft',
    });
    if (!ok) return;

    setConfig({
      ...DEFAULT_NOTICE_BAR_CONFIG,
      items: DEFAULT_NOTICE_BAR_CONFIG.items.map((item) => ({ ...item })),
    });
    setEditingId(null);
  };

  const previewItems = useMemo(() => {
    if (!config.enabled || activeItems.length === 0) return [];
    const repeatCount = Math.max(1, Math.ceil(4 / activeItems.length));
    return Array.from({ length: repeatCount }, () => activeItems).flat();
  }, [config.enabled, activeItems]);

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
            Manage the running announcement ticker shown directly below the hero banner slider on Jatra Bazaar.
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
            onClick={() => persistConfig(config)}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4f39f6] hover:bg-[#432ee0] text-white text-xs font-bold shadow-md shadow-indigo-600/25 transition-all active:scale-95 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : 'Save & Publish'}</span>
          </button>
        </div>
      </div>

      {/* Status alerts */}
      {savedBanner && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>Notice bar saved to database and published to the homepage!</span>
        </div>
      )}

      {hasUnsavedChanges && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold">
          <span>You have unsaved changes. Click &ldquo;Save &amp; Publish&rdquo; to push them live.</span>
          <button
            type="button"
            onClick={() => persistConfig(config)}
            disabled={saving}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex-shrink-0"
          >
            Publish Now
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
                Default Preset (Not saved to DB yet)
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
            No active notices. Add or enable at least one notice to show the bar below the slider.
          </div>
        ) : (
          <div className="admin-notice-wrap relative flex items-center w-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 border border-amber-500/70 rounded-xl shadow-xs overflow-hidden">
            <div className="flex-shrink-0 z-10 flex items-center gap-1.5 bg-red-600 text-white pl-3 pr-4 py-2 text-[11px] font-black uppercase tracking-wider shadow-md rounded-r-full">
              <Megaphone className="w-3.5 h-3.5" />
              <span>{config.badgeLabel || 'Notice'}</span>
            </div>
            <div className="relative flex-1 overflow-hidden">
              <div
                className="admin-notice-track py-1.5"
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
          </div>
        )}
      </div>

      {/* Display Configuration */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-black text-slate-900">Bar Display Settings</h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200/70">
            <div className="pr-3">
              <span className="text-xs font-bold text-slate-800 block">Show Below Slider</span>
              <span className="text-[10px] text-slate-500 font-medium">
                Master toggle for homepage visibility
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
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
                  { label: 'Fast', val: 14 },
                  { label: 'Normal', val: 24 },
                  { label: 'Slow', val: 38 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, speedSeconds: preset.val }))}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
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
              min={10}
              max={60}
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
            disabled={!newText.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add to List</span>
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
            Use arrows to change scroll order
          </span>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
          </div>
        ) : config.items.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl text-xs font-semibold text-slate-400">
            No notices added yet. Use the form above to add your first announcement.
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
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={!editText.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-xs font-bold text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Apply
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
                          disabled={idx === 0}
                          title="Move up"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, 1)}
                          disabled={idx === config.items.length - 1}
                          title="Move down"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleItem(item.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                            item.isActive
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {item.isActive ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          title="Edit notice"
                          className="p-1.5 rounded-lg border border-slate-200 text-indigo-600 hover:bg-indigo-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          title="Delete notice"
                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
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
          animation: admin-notice-scroll 24s linear infinite;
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
