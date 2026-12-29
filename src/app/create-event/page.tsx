'use client';

import React, { useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CalendarPlus } from 'lucide-react';
import { addEvent } from '@/lib/firestore';
import EventForm, { type EventFormHandle } from '@/components/EventForm';
import { EventItem } from '@/types';
import { useAdminPopup } from '@/context/AdminPopupContext';

function CreateEventContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const partyParam = searchParams.get('partyName') || '';
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const formRef = useRef<EventFormHandle>(null);
  const popup = useAdminPopup();

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/');
    }
  };

  const handleBack = async () => {
    const isDirty = hasUnsavedChanges || Boolean(formRef.current?.isDirty());
    if (!isDirty) {
      goBack();
      return;
    }

    const choice = await popup.promptUnsaved({
      title: 'Unsaved Event Changes',
      subtitle: 'Save Before Going Back?',
      message: 'You have entered event details that have not been saved yet. Save the event now or discard changes?',
      itemTitle: partyParam ? `New Event • ${partyParam}` : 'Create New Event',
      saveText: 'Save & Go Back',
      cancelText: 'Keep Editing',
      discardText: 'Discard & Back',
    });

    if (choice === 'save') {
      await formRef.current?.submit();
    } else if (choice === 'discard') {
      goBack();
    }
  };

  const handleCreate = async (data: Omit<EventItem, 'id'>) => {
    setSaving(true);
    try {
      await addEvent(data);
      await popup.alert({
        title: 'Event Created Successfully!',
        subtitle: 'Published to Jatra Bazaar',
        message: 'The new event and schedule have been created and are now live in the system.',
        type: 'created',
        celebrate: true,
        itemTitle: data.title || data.subtitle || 'New Event',
        itemSubtitle: data.venue || data.address || undefined,
      });
      goBack();
    } catch (err) {
      console.error('Failed to create event:', err);
      await popup.alert({
        title: 'Failed to Create Event',
        subtitle: 'Database Error',
        message: err instanceof Error ? err.message : 'Failed to create event. Please try again.',
        type: 'error',
      });
      throw err;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fc]">
      {/* Top Bar */}
      <div className="bg-[#0f1430] text-white px-6 py-4 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button
            onClick={handleBack}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center">
              <CalendarPlus className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black tracking-wide">Create New Event</h1>
                {hasUnsavedChanges && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-extrabold">
                    Unsaved
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-400 font-semibold">
                {partyParam ? `Scheduling for ${partyParam}` : 'All sections as per database structure'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        <EventForm
          ref={formRef}
          initial={partyParam ? { partyName: partyParam } : null}
          submitting={saving}
          submitLabel={saving ? 'Creating...' : 'Create Event'}
          enableDraft={!partyParam}
          onSubmit={handleCreate}
          onCancel={handleBack}
          onDirtyChange={setHasUnsavedChanges}
        />
      </div>
    </div>
  );
}

export default function CreateEventPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f4f6fc] flex items-center justify-center text-xs font-bold text-slate-400">
          Loading Event Form...
        </div>
      }
    >
      <CreateEventContent />
    </Suspense>
  );
}

