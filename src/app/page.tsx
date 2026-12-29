'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Sidebar, { NAV_LABELS } from '@/components/Sidebar';
import Header from '@/components/Header';
import DashboardView from '@/components/DashboardView';
import EventsView from '@/components/EventsView';
import PartiesView from '@/components/PartiesView';
import PartyBookingView from '@/components/PartyBookingView';
import TicketTypesView from '@/components/TicketTypesView';
import SeatCreateSection from '@/components/SeatCreateSection';
import BookingsView from '@/components/BookingsView';
import AdminBookings from '@/components/AdminBookings';
import CounterBookingView from '@/components/CounterBookingView';
import DiagramSettingsView from '@/components/DiagramSettingsView';
import ReportsView from '@/components/ReportsView';
import NoticeBarView from '@/components/NoticeBarView';
import SettingsView from '@/components/SettingsView';
import ScannerMembersView from '@/components/ScannerMembersView';
import ScanHistoryView from '@/components/ScanHistoryView';
import OnlineHistoryView from '@/components/OnlineHistoryView';
import ScannerMemberList from '@/components/ScannerMemberList';
import CreateScannerUserModal from '@/components/CreateScannerUserModal';
import CustomersView from '@/components/customer/CustomersView';

// Modals
import TicketScannerModal from '@/components/TicketScannerModal';
import NewBookingModal from '@/components/NewBookingModal';
import CreateEventModal from '@/components/CreateEventModal';
import AddTicketTypeModal from '@/components/AddTicketTypeModal';
import PrintTicketModal from '@/components/PrintTicketModal';
import EventDetailsModal from '@/components/EventDetailsModal';
import BookingDetailsModal from '@/components/BookingDetailsModal';
import EditBookingModal from '@/components/EditBookingModal';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';

import { NavigationTab, BookingItem, EventItem, TicketType } from '@/types';
import CommitteeApplicationsView from '@/components/CommitteeApplicationsView';
import { moduleForTab } from '@/lib/admin-modules';
import { useAdminSession } from '@/context/AdminSessionContext';
import { useFirestore } from '@/hooks/useFirestore';
import { deleteBooking } from '@/lib/firestore';
import { useAdminPopup } from '@/context/AdminPopupContext';
import { UserPlus, Plus, Building2, MapPin, Calendar, ChevronDown, LayoutGrid, Check, ShieldCheck } from 'lucide-react';

function AdminDashboard({ allowedTabs }: { allowedTabs: Set<NavigationTab> }) {
  const { session, setViewAs } = useAdminSession();
  const router = useRouter();
  const { confirm: adminConfirm, alert: adminAlert, promptUnsaved } = useAdminPopup();
  const {
    events: eventsList,
    currentEvent,
    ticketTypes,
    bookings,
    gates,
    kpis,
    loading,
    isLiveConnected,
    error,
    isOfflineMode,
    isSeeding,
    isSyncing,
    isConnectionLost,
    lastUpdated,
    setCurrentEvent,
    addEvent,
    updateEvent,
    deleteEvent,
    addBooking,
    cancelBooking,
    checkInTicket,
    updateQuota,
    addTicketType,
    updateTicketType,
    deleteTicketType,
    seats,
    createSeatRow,
    deleteSeatRow,
    trimSeatRow,
    seedDatabase,
    retryConnection,
  } = useFirestore();

  const ALL_VALID_TABS: NavigationTab[] = [
    'dashboard',
    'events',
    'parties',
    'tickets-types',
    'create-seat',
    'diagram',
    'counter-booking',
    'party-booking',
    'committee-applications',
    'bookings',
    'active-tickets',
    'cancelled-tickets',
    'cancellation-history',
    'refunds',
    'tickets',
    'scanner-members',
    'scan-history',
    'online-history',
    'payments',
    'customers',
    'notice-bar',
    'settings',
    'logs',
  ];

  const resolveInitialTab = (): NavigationTab => {
    if (typeof window === 'undefined') return 'dashboard';
    try {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab && ALL_VALID_TABS.includes(urlTab as NavigationTab) && allowedTabs.has(urlTab as NavigationTab)) {
        return urlTab as NavigationTab;
      }
      const sessTab = sessionStorage.getItem('jatra_active_tab');
      if (sessTab && ALL_VALID_TABS.includes(sessTab as NavigationTab) && allowedTabs.has(sessTab as NavigationTab)) {
        return sessTab as NavigationTab;
      }
      const localTab = localStorage.getItem('jatra_active_tab');
      if (localTab && ALL_VALID_TABS.includes(localTab as NavigationTab) && allowedTabs.has(localTab as NavigationTab)) {
        return localTab as NavigationTab;
      }
    } catch {
      /* ignore */
    }
    if (allowedTabs.has('dashboard')) return 'dashboard';
    const firstAllowed = ALL_VALID_TABS.find((t) => allowedTabs.has(t));
    return firstAllowed || 'dashboard';
  };

  // UI State (active tab persisted in URL + storage so refresh & Back keep the same page)
  const [currentTab, setCurrentTabState] = useState<NavigationTab>(resolveInitialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const unsavedGuardRef = useRef<{
    isDirty: () => boolean;
    save: () => Promise<boolean>;
    title?: string;
    itemTitle?: string;
  } | null>(null);

  const syncTabUrlAndStorage = (tab: NavigationTab) => {
    try {
      sessionStorage.setItem('jatra_active_tab', tab);
      localStorage.setItem('jatra_active_tab', tab);
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (tab === 'dashboard') url.searchParams.delete('tab');
        else url.searchParams.set('tab', tab);
        const nextHref = `${url.pathname}${url.search}${url.hash}`;
        if (nextHref !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
          window.history.replaceState(null, '', nextHref);
        }
      } catch {
        /* ignore */
      }
    }
  };

  const setCurrentTab = (tab: NavigationTab) => {
    setCurrentTabState(tab);
    syncTabUrlAndStorage(tab);
  };

  const handleTabChange = async (nextTab: NavigationTab) => {
    if (nextTab === currentTab) return;
    const guard = unsavedGuardRef.current;
    if (guard && guard.isDirty()) {
      const choice = await promptUnsaved({
        title: guard.title || 'Unsaved Changes',
        subtitle: 'Save Before Leaving?',
        message: 'You have unsaved changes in this section. Save them now or discard before switching tabs?',
        itemTitle: guard.itemTitle,
        saveText: 'Save & Switch',
        cancelText: 'Keep Editing',
        discardText: 'Discard & Switch',
      });
      if (choice === 'cancel') return;
      if (choice === 'save') {
        const ok = await guard.save();
        if (!ok) return;
      }
    }
    setCurrentTab(nextTab);
  };

  // Ensure URL/storage matches restored initial tab on mount
  useEffect(() => {
    syncTabUrlAndStorage(currentTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switching into or out of a committee view changes which tabs are open, so
  // land on Dashboard instead of leaving the panel on a now-closed section.
  const lastViewAsRef = useRef<string | null>(session?.viewingAs?.id || null);
  useEffect(() => {
    const viewId = session?.viewingAs?.id || null;
    if (lastViewAsRef.current === viewId) return;
    lastViewAsRef.current = viewId;
    if (!allowedTabs.has(currentTab) && allowedTabs.has('dashboard')) setCurrentTab('dashboard');
  }, [allowedTabs, currentTab, session?.viewingAs?.id]);

  // Sidebar hide/show state persisted across sessions
  useEffect(() => {
    try {
      if (localStorage.getItem('jatra_sidebar_collapsed') === '1') {
        setSidebarCollapsed(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('jatra_sidebar_collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Modal Visibility States
  const [scannerOpen, setScannerOpen] = useState(false);
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const [seatFormOpen, setSeatFormOpen] = useState(false);
  const [counterSelection, setCounterSelection] = useState<{ block: string; seats: string[] }[] | null>(null);
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [addTicketTypeOpen, setAddTicketTypeOpen] = useState(false);
  const [printTicketTarget, setPrintTicketTarget] = useState<BookingItem | null>(null);
  const [editBookingTarget, setEditBookingTarget] = useState<BookingItem | null>(null);
  const [deleteBookingTarget, setDeleteBookingTarget] = useState<BookingItem | null>(null);

  const handleDeleteBooking = async () => {
    const b = deleteBookingTarget;
    if (!b) return;
    try {
      await deleteBooking({ id: b.id, ticketNumber: b.ticketNumber, eventId: b.eventId, showId: b.showId, block: b.block, seats: b.seats });
      setDeleteBookingTarget(null);
      await adminAlert({
        title: 'Ticket Deleted',
        subtitle: 'Database Updated',
        message: `Ticket ${b.ticketNumber} for ${b.customerName} has been deleted and seats released.`,
        type: 'deleted',
        itemTitle: `${b.customerName} (${b.ticketNumber})`,
        itemSubtitle: `Amount: ₹${b.amount} • Seats: ${(b.seats || []).join(', ') || 'N/A'}`,
      });
    } catch (e: any) {
      console.error('Failed to delete booking:', e);
      setDeleteBookingTarget(null);
      await adminAlert({
        title: 'Failed to Delete Ticket',
        message: e?.message || 'Failed to delete booking from database.',
        type: 'error',
      });
    }
  };
  const [bookingDetailsTarget, setBookingDetailsTarget] = useState<BookingItem | null>(null);
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [selectedEventForModal, setSelectedEventForModal] = useState<EventItem | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);

  // Group events by committee for switcher and role-based views
  const eventsByCommittee = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    eventsList.forEach((evt) => {
      const cName = evt.committeeName?.trim() || evt.organizer?.trim() || 'General Committee';
      if (!map.has(cName)) map.set(cName, []);
      map.get(cName)!.push(evt);
    });
    return map;
  }, [eventsList]);

  // Handlers: Add Booking (from POS Counter or Online)
  const handleAddBooking = async (
    newBooking: BookingItem,
    seatGroups?: { block: string; seats: string[] }[]
  ) => {
    if (!currentEvent) return;
    await addBooking(
      {
        ...newBooking,
        eventId: currentEvent.id,
      },
      seatGroups
    );
  };

  // Handlers: Check-in ticket scan
  const handleCheckInTicket = async (ticketNumber: string) => {
    const booking = bookings.find((b) => b.ticketNumber === ticketNumber);
    if (booking) {
      await checkInTicket(booking.id);
    }
  };

  // Handlers: Add Event
  const handleAddEvent = async (newEvent: EventItem) => {
    try {
      const newId = await addEvent(newEvent);
      await adminAlert({
        title: 'Event Created Successfully!',
        subtitle: 'Published Live',
        message: `Event "${newEvent.title || newEvent.eventTitle}" is now live and saved in the database.`,
        type: 'created',
        itemTitle: newEvent.title || newEvent.eventTitle,
        itemSubtitle: `Venue: ${newEvent.venue || newEvent.address || 'N/A'} • Date: ${newEvent.date || 'N/A'}`,
        celebrate: true,
      });
      return newId;
    } catch (err: any) {
      await adminAlert({
        title: 'Failed to Create Event',
        message: err?.message || 'Could not save event to database.',
        type: 'error',
      });
    }
  };

  // Handlers: Add Ticket Category
  const [editingTicketType, setEditingTicketType] = useState<TicketType | null>(null);

  const handleAddTicketType = async (newType: TicketType) => {
    if (!currentEvent) return;
    try {
      await addTicketType({
        ...newType,
        eventId: currentEvent.id,
      });
      await adminAlert({
        title: 'Ticket Category Added!',
        subtitle: 'New Tier Active',
        message: `Category "${newType.name}" added to ${currentEvent.title || 'event'}.`,
        type: 'created',
        itemTitle: newType.name,
        itemSubtitle: `Price: ₹${newType.price || 0} • Quota: ${newType.totalQuota || 0}`,
        celebrate: true,
      });
    } catch (err: any) {
      await adminAlert({
        title: 'Failed to Add Category',
        message: err?.message || 'Could not add ticket category.',
        type: 'error',
      });
    }
  };

  const handleUpdateTicketType = async (typeId: string, data: Partial<TicketType>) => {
    try {
      await updateTicketType(typeId, data);
      setEditingTicketType(null);
      await adminAlert({
        title: 'Ticket Category Updated!',
        subtitle: 'Changes Saved',
        message: 'The ticket category details and pricing have been updated.',
        type: 'updated',
        itemTitle: data.name,
      });
    } catch (err: any) {
      await adminAlert({
        title: 'Update Failed',
        message: err?.message || 'Failed to update category.',
        type: 'error',
      });
    }
  };

  const handleDeleteTicketType = async (type: TicketType) => {
    const ok = await adminConfirm({
      title: 'Delete Category?',
      subtitle: 'Permanent Action',
      message: `Are you sure you want to delete category "${type.name}"? This cannot be undone.`,
      type: 'delete',
      itemTitle: type.name,
      itemSubtitle: `Price: ₹${type.price || 0} • Sold: ${type.sold || 0}`,
      confirmText: 'Yes, Delete',
    });
    if (!ok) return;

    try {
      await deleteTicketType(type.id);
      await adminAlert({
        title: 'Category Deleted',
        subtitle: 'Removed from Database',
        message: `Ticket category "${type.name}" was successfully removed.`,
        type: 'deleted',
        itemTitle: type.name,
      });
    } catch (err: any) {
      await adminAlert({
        title: 'Delete Failed',
        message: err?.message || 'Could not delete ticket category.',
        type: 'error',
      });
    }
  };

  // Remove rows from their donor tiers when another category takes them over.
  const handleReassignRows = async (transfers: { fromTypeId: string; rows: string[] }[]) => {
    for (const { fromTypeId, rows } of transfers) {
      const donor = ticketTypes.find((t) => t.id === fromTypeId);
      if (!donor) continue;
      const moved = new Set(rows.map((r) => r.toUpperCase()));
      const remaining = (donor.rows || []).filter((r) => !moved.has(r.toUpperCase()));
      await updateTicketType(fromTypeId, { rows: remaining });
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#f4f6fc] text-slate-800 antialiased font-sans">
      {/* 1. Left Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onTabChange={handleTabChange}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        allowedTabs={allowedTabs}
        accountLabel={session?.committee?.committeeName || session?.user?.name}
        accountSubLabel={
          session?.viewingAs
            ? 'Committee view'
            : session?.role === 'super_admin'
              ? 'Super Admin'
              : 'Committee Access'
        }
      />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto max-h-screen">
        {error && !isLiveConnected && (
          <div className={`border-b px-6 py-2 flex items-center justify-between text-xs ${
            isConnectionLost 
              ? 'bg-red-50 border-red-200 text-red-800' 
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full animate-pulse ${isConnectionLost ? 'bg-red-500' : 'bg-amber-500'}`} />
              <span>{isConnectionLost ? 'Connection lost - Reconnecting...' : `Firebase connection failed (${error})`}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={seedDatabase}
                disabled={isSeeding}
                className={`${
                  isConnectionLost 
                    ? 'bg-red-600 hover:bg-red-700' 
                    : 'bg-amber-600 hover:bg-amber-700'
                } text-white font-bold px-2.5 py-1 rounded text-xs transition disabled:opacity-60`}
              >
                {isSeeding ? 'Connecting...' : '⚡ Connect to Firebase'}
              </button>
              <button
                onClick={retryConnection}
                className="underline hover:text-red-950 font-semibold"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Sticky Top Header */}
        <Header
          sectionTitle={NAV_LABELS[currentTab] || currentTab}
          currentEvent={currentEvent}
          eventsList={eventsList}
          onSelectEvent={setCurrentEvent}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenScanner={() => setScannerOpen(true)}
          onOpenNewBooking={() => setNewBookingOpen(true)}
          isLiveConnected={isLiveConnected}
          isLoading={loading}
          isSyncing={isSyncing}
          isConnectionLost={isConnectionLost}
          lastUpdated={lastUpdated}
          onRefresh={retryConnection}
        />

        {session?.viewingAs && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2 bg-amber-400 border-b border-amber-500/50">
            <ShieldCheck className="w-4 h-4 text-[#0c102a] flex-shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-[#0c102a]">
              Viewing as {session.viewingAs.committeeName}
            </span>
            <span className="text-[11px] font-bold text-[#0c102a]/70">
              Menus and actions follow this committee&apos;s grants. Nothing about your account changed.
            </span>
            <button
              type="button"
              onClick={() => setViewAs(null)}
              className="ml-auto text-[11px] font-black uppercase tracking-wider text-[#0c102a] bg-white/70 hover:bg-white px-2.5 py-1 rounded-lg transition-colors"
            >
              Exit committee view
            </button>
          </div>
        )}

        {/* View Routing */}
        {!allowedTabs.has(currentTab) ? (
          <div className="flex-1 grid place-items-center p-8 text-center">
            <div>
              <p className="text-sm font-black text-slate-900">Not part of your assigned modules</p>
              <p className="mt-1.5 text-[12px] text-slate-500 max-w-sm">
                Ask a Super Admin to grant {NAV_LABELS[currentTab] || currentTab}, then reload this page.
              </p>
            </div>
          </div>
        ) : (
        <div className={`flex-1 flex flex-col ${currentTab === 'dashboard' ? 'bg-white' : ''}`}>
          {currentTab === 'dashboard' && (
            <DashboardView
              currentEvent={currentEvent}
              kpis={kpis}
              ticketTypes={ticketTypes}
              gates={gates}
              recentBookings={bookings}
              onNavigateTab={setCurrentTab}
              onOpenCreateEvent={() => router.push('/create-event')}
              onOpenAddTicketType={() => {
                setEditingTicketType(null);
                setAddTicketTypeOpen(true);
              }}
              onOpenNewBooking={() => setNewBookingOpen(true)}
              onOpenScanner={() => setScannerOpen(true)}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
            />
          )}

          {currentTab === 'events' && (
            <EventsView
              eventsList={eventsList}
              currentEvent={currentEvent}
              onSelectEvent={setCurrentEvent}
              onOpenCreateEvent={() => router.push('/create-event')}
              onViewEventDetails={(evt) => router.push(`/event-details?id=${encodeURIComponent(evt.id)}`)}
              onEditEvent={(evt) => {
                router.push(`/edit-event?id=${encodeURIComponent(evt.id)}`);
              }}
              onDeleteEvent={deleteEvent}
            />
          )}

          {currentTab === 'parties' && (
            <PartiesView
              events={eventsList}
              onSelectEvent={setCurrentEvent}
              onNavigateToEvents={() => setCurrentTab('events')}
            />
          )}

          {currentTab === 'party-booking' && <PartyBookingView events={eventsList} />}

          {currentTab === 'committee-applications' && <CommitteeApplicationsView />}

          {currentTab === 'tickets-types' && (
            <TicketTypesView
              currentEvent={currentEvent}
              ticketTypes={ticketTypes}
              seats={seats}
              onOpenAddTicketType={() => {
                setEditingTicketType(null);
                setAddTicketTypeOpen(true);
              }}
              onEditTicketType={(type) => {
                setEditingTicketType(type);
                setAddTicketTypeOpen(true);
              }}
              onDeleteTicketType={handleDeleteTicketType}
              onUpdateQuota={updateQuota}
              peopleEntered={kpis.peopleEntered}
            />
          )}

          {currentTab === 'create-seat' && (
            <div className="px-6 pt-6 pb-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-slate-900 leading-tight">Create Seat</h2>
                  {currentEvent ? (
                    <p className="text-xs font-medium text-slate-500 mt-1">
                      Managing layout & seats for{' '}
                      <span className="font-bold text-indigo-700">{currentEvent.title}</span>
                      {currentEvent.partyName && (
                        <span className="text-amber-800 font-semibold"> • 🎭 {currentEvent.partyName}</span>
                      )}
                      {currentEvent.date && (
                        <span className="text-slate-600 font-semibold"> • 📅 {currentEvent.date}</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-xs font-semibold text-amber-600 mt-1">
                      ⚠️ No event selected. Please select an event from the top header to manage seats.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSeatFormOpen(true)}
                  disabled={!currentEvent}
                  className="flex items-center gap-2 bg-[#4f39f6] hover:bg-[#432ee0] disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-xl font-bold text-xs shadow-md shadow-indigo-600/30 transition-all active:scale-95 flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Seat</span>
                </button>
              </div>

              {/* Live Seat Statistics Strip (Compact) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {/* Total Seats */}
                <div className="bg-white rounded-xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block leading-tight truncate">Total Seats</span>
                    <h3 className="text-sm font-black text-slate-900 leading-tight">{seats.length}</h3>
                  </div>
                </div>

                {/* Available */}
                <div className="bg-white rounded-xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-emerald-600 uppercase tracking-wider block leading-tight truncate">Available</span>
                    <h3 className="text-sm font-black text-emerald-600 leading-tight">
                      {seats.filter((s) => s.status === 'available').length}
                    </h3>
                  </div>
                </div>

                {/* Booked / Sold */}
                <div className="bg-white rounded-xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center flex-shrink-0">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-rose-600 uppercase tracking-wider block leading-tight truncate">Booked / Sold</span>
                    <h3 className="text-sm font-black text-rose-600 leading-tight">
                      {seats.filter((s) => s.status === 'booked' || s.status === 'sold').length}
                    </h3>
                  </div>
                </div>

                {/* Reserved */}
                <div className="bg-white rounded-xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-amber-600 uppercase tracking-wider block leading-tight truncate">Reserved</span>
                    <h3 className="text-sm font-black text-amber-600 leading-tight">
                      {seats.filter((s) => s.status === 'reserved').length}
                    </h3>
                  </div>
                </div>

                {/* Blocked */}
                <div className="bg-white rounded-xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs flex items-center gap-2 col-span-2 sm:col-span-1">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block leading-tight truncate">Blocked</span>
                    <h3 className="text-sm font-black text-slate-700 leading-tight">
                      {seats.filter((s) => s.status === 'blocked' || s.status === 'locked').length}
                    </h3>
                  </div>
                </div>
              </div>

              <SeatCreateSection
                currentEventId={currentEvent?.id}
                committeeId={currentEvent?.committeeId}
                committeeName={currentEvent?.committeeName}
                seats={seats}
                ticketTypes={ticketTypes}
                isOpen={seatFormOpen}
                onClose={() => setSeatFormOpen(false)}
                onOpenRequest={() => setSeatFormOpen(true)}
                onCreateSeatRow={createSeatRow}
                onDeleteSeatRow={deleteSeatRow}
                onTrimSeatRow={trimSeatRow}
              />
            </div>
          )}

          {currentTab === 'counter-booking' && (
            <CounterBookingView
              currentEvent={currentEvent}
              bookings={bookings}
              ticketTypes={ticketTypes}
              seats={seats}
              onOpenNewBooking={(selection) => {
                setCounterSelection(selection && selection.length ? selection : null);
                setNewBookingOpen(true);
              }}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onCancelBooking={async (b) => {
                const ok = await adminConfirm({
                  title: 'Cancel Booking?',
                  subtitle: 'Release Booked Seats',
                  message: `Are you sure you want to cancel booking ${b.ticketNumber} for ${b.customerName}?`,
                  type: 'delete',
                  itemTitle: `${b.customerName} (${b.ticketNumber})`,
                  itemSubtitle: `Amount: ₹${b.amount} • Seats: ${(b.seats || []).join(', ') || 'N/A'}`,
                  confirmText: 'Yes, Cancel Booking',
                });
                if (!ok) return;

                try {
                  await cancelBooking(b);
                  await adminAlert({
                    title: 'Booking Cancelled',
                    subtitle: 'Seats Released',
                    message: `Booking ${b.ticketNumber} has been cancelled and seats released.`,
                    type: 'deleted',
                  });
                } catch (err) {
                  console.error('Cancel booking failed:', err);
                  await adminAlert({
                    title: 'Cancellation Failed',
                    message: 'Failed to cancel booking. Please try again.',
                    type: 'error',
                  });
                }
              }}
            />
          )}

          {currentTab === 'diagram' && (
            <DiagramSettingsView
              seats={seats}
              eventId={currentEvent?.id}
              eventTitle={currentEvent?.title}
              partyName={currentEvent?.partyName}
            />
          )}

          {currentTab === 'bookings' && (
            <AdminBookings
              currentShowId={currentEvent?.id}
              initialBookings={bookings}
              onOpenNewBooking={() => setCurrentTab('counter-booking')}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onEditBooking={(b) => setEditBookingTarget(b)}
              onDeleteBooking={(b) => setDeleteBookingTarget(b)}
            />
          )}

          {currentTab === 'active-tickets' && (
            <AdminBookings
              preset="active"
              currentShowId={currentEvent?.id}
              initialBookings={bookings}
              onOpenNewBooking={() => setCurrentTab('counter-booking')}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onEditBooking={(b) => setEditBookingTarget(b)}
              onDeleteBooking={(b) => setDeleteBookingTarget(b)}
            />
          )}

          {currentTab === 'cancelled-tickets' && (
            <AdminBookings
              preset="cancelled"
              currentShowId={currentEvent?.id}
              initialBookings={bookings}
              onOpenNewBooking={() => setCurrentTab('counter-booking')}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onEditBooking={(b) => setEditBookingTarget(b)}
              onDeleteBooking={(b) => setDeleteBookingTarget(b)}
            />
          )}

          {currentTab === 'cancellation-history' && (
            <AdminBookings
              preset="cancellation-history"
              currentShowId={currentEvent?.id}
              initialBookings={bookings}
              onOpenNewBooking={() => setCurrentTab('counter-booking')}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onEditBooking={(b) => setEditBookingTarget(b)}
              onDeleteBooking={(b) => setDeleteBookingTarget(b)}
            />
          )}

          {currentTab === 'refunds' && (
            <AdminBookings
              preset="refunds"
              currentShowId={currentEvent?.id}
              initialBookings={bookings}
              onOpenNewBooking={() => setCurrentTab('counter-booking')}
              onSelectBooking={(b) => setBookingDetailsTarget(b)}
              onPrintTicket={(b) => setPrintTicketTarget(b)}
              onEditBooking={(b) => setEditBookingTarget(b)}
              onDeleteBooking={(b) => setDeleteBookingTarget(b)}
            />
          )}

          {currentTab === 'tickets' && (
            <div className="p-6 flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-end mb-5">
                <button
                  onClick={() => setCreateUserOpen(true)}
                  className="bg-[#4f39f6] hover:bg-[#432ee0] text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Create User
                </button>
              </div>

              <ScannerMemberList />
            </div>
          )}

          {currentTab === 'scanner-members' && <ScannerMembersView />}

          {currentTab === 'scan-history' && <ScanHistoryView />}

          {currentTab === 'online-history' && (
            <OnlineHistoryView events={eventsList} ticketTypes={ticketTypes} />
          )}

          {currentTab === 'payments' && (
            <ReportsView
              currentEvent={currentEvent}
              kpis={kpis}
              ticketTypes={ticketTypes}
              bookings={bookings}
              seats={seats}
            />
          )}

          {currentTab === 'customers' && (
            <CustomersView />
          )}

          {currentTab === 'notice-bar' && (
            <NoticeBarView onRegisterUnsavedGuard={(guard) => { unsavedGuardRef.current = guard; }} />
          )}

          {(currentTab === 'settings' || currentTab === 'logs') && (
            <SettingsView currentEvent={currentEvent} />
          )}
        </div>
        )}
      </div>

      {/* Global Interactive Modals */}
      <TicketScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        bookings={bookings}
        currentEvent={currentEvent}
        onCheckInTicket={handleCheckInTicket}
      />

      <NewBookingModal
        isOpen={newBookingOpen}
        onClose={() => {
          setNewBookingOpen(false);
          setCounterSelection(null);
        }}
        currentEvent={currentEvent}
        ticketTypes={ticketTypes}
        seats={seats}
        counterSelection={counterSelection}
        onAddBooking={handleAddBooking}
        onBooked={() => setCounterSelection(null)}
        onPrintDirect={(b) => setPrintTicketTarget(b)}
      />

      <CreateEventModal
        isOpen={createEventOpen}
        onClose={() => {
          setCreateEventOpen(false);
          setEditingEvent(null);
        }}
        onAddEvent={handleAddEvent}
        onUpdateEvent={updateEvent}
        editingEvent={editingEvent}
      />

      <AddTicketTypeModal
        isOpen={addTicketTypeOpen}
        onClose={() => {
          setAddTicketTypeOpen(false);
          setEditingTicketType(null);
        }}
        onAddTicketType={handleAddTicketType}
        onUpdateTicketType={handleUpdateTicketType}
        editingType={editingTicketType}
        committeeNames={Array.from(
          new Set(eventsList.map((e) => (e.committeeName || '').trim()).filter(Boolean))
        )}
        seats={seats}
        existingTypes={ticketTypes}
        onReassignRows={handleReassignRows}
      />

      <BookingDetailsModal
        isOpen={!!bookingDetailsTarget}
        booking={bookingDetailsTarget}
        onClose={() => setBookingDetailsTarget(null)}
        onPrintBooking={(b) => setPrintTicketTarget(b)}
      />

      <PrintTicketModal
        booking={printTicketTarget}
        currentEvent={currentEvent}
        onClose={() => setPrintTicketTarget(null)}
      />

      <EditBookingModal
        isOpen={!!editBookingTarget}
        booking={editBookingTarget}
        onClose={() => setEditBookingTarget(null)}
        onSaved={() => setEditBookingTarget(null)}
      />

      <ConfirmDeleteModal
        isOpen={!!deleteBookingTarget}
        booking={deleteBookingTarget}
        onClose={() => setDeleteBookingTarget(null)}
        onConfirm={handleDeleteBooking}
      />

      <EventDetailsModal
        event={selectedEventForModal}
        onClose={() => setSelectedEventForModal(null)}
      />

      <CreateScannerUserModal
        isOpen={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        gates={gates}
      />
    </div>
  );
}

/**
 * Renders the dashboard only for a session the server considers entitled to it.
 * The proxy already demands a signed-in cookie and every API call re-checks the
 * grant, so this decides what a signed-in-but-not-approved committee sees.
 */
export default function AdminGate() {
  const { loading, session, refresh } = useAdminSession();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!session.canEnterDashboard) {
      router.replace('/committee-status');
    }
  }, [loading, session, router]);

  // Permission changes apply on the next request; re-reading the session on tab
  // focus means a Super Admin widening (or cutting) access needs no re-login.
  useEffect(() => {
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  if (loading || !session || !session.canEnterDashboard) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#f4f6fc]">
        <div className="text-center">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" />
          <p className="mt-3 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {loading ? 'Verifying access' : 'Redirecting'}
          </p>
        </div>
      </div>
    );
  }

  return <AdminDashboard allowedTabs={new Set(session.allowedTabs)} />;
}
