'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { EventItem, TicketType, BookingItem, GateInfo, CounterBooth, KPIStats, Seat } from '@/types';
import * as fs from '@/lib/firestore';
import { getAugmentedTicketTypes } from '@/lib/ticketSales';
import { getEventExpiryInfo } from '@/lib/utils';

// ─── Local cache (localStorage) — database data stored locally ────
const CACHE_NS = 'jatra_cache_';
const SELECTED_EVENT_STORAGE_KEY = 'jatra_selected_event_id';

function cacheRead<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_NS + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function cacheWrite(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_NS + key, JSON.stringify(value));
  } catch {
    /* quota exceeded — ignore */
  }
}

function getStoredEventId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const direct = window.localStorage.getItem(SELECTED_EVENT_STORAGE_KEY);
    if (direct) return direct;
  } catch {
    /* ignore */
  }
  return cacheRead<string>('selected_event_id');
}

function setStoredEventId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELECTED_EVENT_STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
  cacheWrite('selected_event_id', id);
}

function clearStoredEventId(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SELECTED_EVENT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.removeItem(CACHE_NS + 'selected_event_id');
  } catch {
    /* ignore */
  }
}

function isEventUpcoming(e?: EventItem | null): boolean {
  if (!e) return false;
  const expiry = getEventExpiryInfo(e);
  return !expiry.isExpired && e.status !== 'completed';
}

function resolveSelectedEvent(
  evts: EventItem[],
  current: EventItem | null,
  preferredId?: string | null
): EventItem | null {
  if (!evts || evts.length === 0) return null;

  // 1. Explicit preferredId requested
  const targetId = preferredId || current?.id;
  if (preferredId) {
    const found = evts.find(
      (e) => e.id === preferredId || e.showId === preferredId || e.eventId === preferredId
    );
    if (found) return found;
  }

  // 2. Already active in current React memory
  if (current) {
    const found = evts.find(
      (e) => e.id === current.id || e.showId === current.id || e.eventId === current.id
    );
    if (found) return found;
  }

  // 3. User explicitly picked this event in this browser tab/session
  if (typeof window !== 'undefined') {
    try {
      const sessionPicked = window.sessionStorage.getItem('jatra_user_picked_event_id');
      if (sessionPicked) {
        const found = evts.find(
          (e) => e.id === sessionPicked || e.showId === sessionPicked || e.eventId === sessionPicked
        );
        if (found) return found;
      }
    } catch {}
  }

  // 4. Stored event from localStorage, if it is still upcoming
  const storedId = getStoredEventId();
  if (storedId) {
    const found = evts.find(
      (e) => e.id === storedId || e.showId === storedId || e.eventId === storedId
    );
    if (found && isEventUpcoming(found)) return found;
  }

  // 5. Default priority: Always auto-select an upcoming event (nearest upcoming date first)
  const upcomingList = evts
    .filter((e) => isEventUpcoming(e))
    .sort((a, b) => {
      const tA = a.date ? new Date(a.date).getTime() : 0;
      const tB = b.date ? new Date(b.date).getTime() : 0;
      return tA - tB;
    });
  if (upcomingList.length > 0) {
    return upcomingList[0];
  }

  // 6. If no upcoming event, check if stored event exists (even if past)
  if (storedId) {
    const found = evts.find(
      (e) => e.id === storedId || e.showId === storedId || e.eventId === storedId
    );
    if (found) return found;
  }

  // 7. Active status
  const activeEvt = evts.find((e) => e.status === 'active');
  if (activeEvt) return activeEvt;

  // 8. Fallback to first event
  return evts[0];
}

export interface FirestoreState {
  events: EventItem[];
  currentEvent: EventItem | null;
  ticketTypes: TicketType[];
  bookings: BookingItem[];
  gates: GateInfo[];
  counters: CounterBooth[];
  kpis: KPIStats;
  loading: boolean;
  isLiveConnected: boolean;
  error: string | null;
  isOfflineMode: boolean;
  isSeeding: boolean;
  isSyncing: boolean;
  isConnectionLost: boolean;
  lastUpdated: Date | null;

  setCurrentEvent: (event: EventItem) => void;
  addEvent: (event: Omit<EventItem, 'id'>) => Promise<string>;
  updateEvent: (event: EventItem) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
  addBooking: (
    booking: Omit<BookingItem, 'id'> & { eventId: string },
    seatGroups?: { block: string; seats: string[] }[]
  ) => Promise<string>;
  cancelBooking: (booking: BookingItem) => Promise<void>;
  checkInTicket: (bookingId: string) => Promise<void>;
  updateQuota: (typeId: string, delta: number) => Promise<void>;
  incrementGate: (gateId: string) => Promise<void>;
  decrementGate: (gateId: string) => Promise<void>;
  resetGate: (gateId: string) => Promise<void>;
  addTicketType: (type: Omit<TicketType, 'id'> & { eventId: string }) => Promise<string>;
  updateTicketType: (typeId: string, data: Partial<TicketType>) => Promise<void>;
  deleteTicketType: (typeId: string) => Promise<void>;
  seats: Seat[];
  createSeatRow: (params: {
    eventId: string;
    blockId: string;
    rowId: string;
    totalSeats: number;
    price?: number;
    committeeId?: string;
    committeeName?: string;
  }) => Promise<number>;
  deleteSeatRow: (params: { eventId: string; blockId: string; rowId: string }) => Promise<void>;
  trimSeatRow: (params: {
    eventId: string;
    blockId: string;
    rowId: string;
    totalSeats: number;
  }) => Promise<{ deleted: number; keptBooked: number }>;
  updateSeatRow: (params: {
    eventId: string;
    blockId: string;
    rowId: string;
    price?: number;
  }) => Promise<number>;
  seedDatabase: () => Promise<void>;
  retryConnection: () => void;
  syncAllFromSupabase: () => Promise<{ bookingsCount: number; ticketsCount: number; seatsCount: number }>;
}

function computeKPIs(
  bookings: BookingItem[],
  gates: GateInfo[],
  event: EventItem | null
): KPIStats {
  const totalCapacity = event?.totalCapacity ?? 0;
  const totalTicketsSold = bookings.reduce((s, b) => s + b.quantity, 0);
  const ticketsRemaining = Math.max(0, totalCapacity - totalTicketsSold);
  const totalCollection = bookings.reduce((s, b) => s + b.amount, 0);
  const peopleEntered = gates.reduce((s, g) => s + g.entered, 0);

  const now = new Date();
  const todayStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const todayBookings = bookings.filter((b) => b.date === todayStr);
  const todayCollection = todayBookings.reduce((s, b) => s + b.amount, 0);

  const onlineCollection = bookings.filter((b) => b.source === 'Online').reduce((s, b) => s + b.amount, 0);
  const offlineCollection = bookings.filter((b) => b.source === 'Counter').reduce((s, b) => s + b.amount, 0);
  const cashCollection = bookings.filter((b) => b.paymentMethod === 'Cash').reduce((s, b) => s + b.amount, 0);
  const upiCollection = bookings.filter((b) => b.paymentMethod === 'UPI').reduce((s, b) => s + b.amount, 0);

  return {
    totalTicketsSold,
    totalCollection,
    ticketsRemaining,
    totalCapacity,
    peopleEntered,
    todayCollection,
    todayPercentageOfTotal: totalCollection > 0 ? Math.round((todayCollection / totalCollection) * 1000) / 10 : 0,
    onlineCollection,
    offlineCollection,
    cashCollection,
    upiCollection,
    averageTicketValue: totalTicketsSold > 0 ? Math.round((totalCollection / totalTicketsSold) * 100) / 100 : 0,
    scannedTodayPercentage: totalTicketsSold > 0 ? Math.round((peopleEntered / totalTicketsSold) * 1000) / 10 : 0,
  };
}

function dedupeSeats(list: Seat[]): Seat[] {
  if (!Array.isArray(list)) return [];
  const map = new Map<string, Seat>();
  const locMap = new Map<string, string>();
  for (const s of list) {
    if (!s) continue;
    const b = String(s.blockId || '').trim().toUpperCase();
    const r = String(s.rowId || '').trim().toUpperCase();
    const n = Number(s.seatNumber) || 0;
    const key = s.id ? s.id : `${b}-${r}-${n}`;
    const locKey = `${b}|${r}|${n}`;
    if (b && r && n > 0 && locMap.has(locKey)) {
      continue;
    }
    if (!map.has(key)) {
      map.set(key, s);
      if (b && r && n > 0) locMap.set(locKey, key);
    }
  }
  return Array.from(map.values());
}

export function useFirestore(): FirestoreState {
  // Initialize with empty arrays - real data loads from Firestore
  const [events, setEvents] = useState<EventItem[]>([]);
  const [currentEvent, setCurrentEvent] = useState<EventItem | null>(null);
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [gates, setGates] = useState<GateInfo[]>([]);
  const [counters, setCounters] = useState<CounterBooth[]>([]);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [kpis, setKpis] = useState<KPIStats>(() => computeKPIs([], [], null));

  // Connection & live status
  const [loading, setLoading] = useState(true);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnectionLost, setIsConnectionLost] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocalActionRef = useRef(false);

  const unsubRefs = useRef<(() => void)[]>([]);

  // Hydrate events from local storage instantly (live listeners then refresh)
  useEffect(() => {
    const cached = cacheRead<EventItem[]>('events');
    if (cached && cached.length) {
      setEvents(cached);
      setCurrentEvent((prev) => resolveSelectedEvent(cached, prev));
    }
  }, []);

  const cleanup = useCallback(() => {
    unsubRefs.current.forEach((unsub) => unsub());
    unsubRefs.current = [];
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  // 0. Keep "Create New Event" form format stored in Firestore & backfill any online bookings/seats from Supabase
  useEffect(() => {
    fs.saveEventFormFormat().catch((err) => {
      console.warn('Failed to sync event form format:', err);
    });
    fs.syncAllFromSupabase().catch((err) => {
      console.warn('Initial Supabase sync notice:', err);
    });
  }, []);

  // 1. Call Firebase in background to fetch & stream live events
  useEffect(() => {
    if (isOfflineMode) {
      setLoading(false);
      return;
    }

    let unsub: (() => void) | null = null;
    let isCancelled = false;

    // Safety timeout: if Firestore real-time listener doesn't respond in 4.5 seconds,
    // attempt a direct getDocs fetch. UI is already visible so the user is never blocked.
    const timer = setTimeout(async () => {
      if (isCancelled) return;
      try {
        const directEvents = await fs.getEventsOnce();
        if (isCancelled) return;
        if (directEvents.length > 0) {
          setEvents(directEvents);
          cacheWrite('events', directEvents);
          setCurrentEvent((prev) => resolveSelectedEvent(directEvents, prev));
          setIsLiveConnected(true);
          setIsConnectionLost(false);
          setError(null);
        }
      } catch (err: unknown) {
        if (isCancelled) return;
        const msg = err instanceof Error ? err.message : 'Timeout connecting to Firebase';
        console.warn('Direct fetch notice:', msg);
        setError('Firebase connection pending. Using cached data.');
        setIsConnectionLost(true);
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }, 4500);

    try {
      unsub = fs.listenEvents(
        (evts) => {
          if (isCancelled) return;
          clearTimeout(timer);
          setLoading(false);
          setIsLiveConnected(true);
          setIsConnectionLost(false);
          setError(null);
          
          // Clear retry timer when connection is restored
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
          }

          // Show syncing briefly, then "up to date" — only for external changes
          if (isLocalActionRef.current) {
            isLocalActionRef.current = false;
          } else {
            setIsSyncing(true);
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
            syncTimerRef.current = setTimeout(() => {
              setIsSyncing(false);
              setLastUpdated(new Date());
            }, 500);
          }
          setLastUpdated(new Date());

          cacheWrite('events', evts);
          if (evts.length > 0) {
            setEvents(evts);
            // Auto-select or preserve currently selected event
            setCurrentEvent((prev) => resolveSelectedEvent(evts, prev));
          }
        },
        (err) => {
          if (isCancelled) return;
          clearTimeout(timer);
          console.error('Firestore events listener error:', err);
          setError(err.message || 'Firebase connection failed');
          setIsConnectionLost(true);
          setIsLiveConnected(false);
          setLoading(false);
          
          // Auto-retry connection every 5 seconds when connection is lost
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            console.log('Auto-retrying connection...');
            setRetryCount(c => c + 1);
          }, 5000);
        }
      );

      unsubRefs.current.push(unsub);
    } catch (err: unknown) {
      if (!isCancelled) {
        clearTimeout(timer);
        console.error('Events listener sync error:', err);
        const msg = err instanceof Error ? err.message : 'Firebase initialization failed';
        setError(msg);
        setLoading(false);
      }
    }

    return () => {
      isCancelled = true;
      clearTimeout(timer);
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (unsub) {
        unsub();
        unsubRefs.current = unsubRefs.current.filter((u) => u !== unsub);
      }
    };
  }, [retryCount, isOfflineMode]);

  // 2. Call Firebase in background to stream sub-collections (ticket types, bookings, gates, counters)
  useEffect(() => {
    cleanup();
    if (!currentEvent?.id || isOfflineMode) return;

    const eid = currentEvent.id;

    // Hydrate sub-collections from local storage instantly (or reset to empty for zero-flicker isolation)
    const cachedTypes = cacheRead<TicketType[]>(`ticketTypes_${eid}`);
    setTicketTypes(cachedTypes || []);
    const cachedBookings = cacheRead<BookingItem[]>(`bookings_${eid}`);
    setBookings(cachedBookings || []);
    const cachedGates = cacheRead<GateInfo[]>(`gates_${eid}`);
    setGates(cachedGates || []);
    const cachedCounters = cacheRead<CounterBooth[]>(`counters_${eid}`);
    setCounters(cachedCounters || []);
    const cachedSeats = cacheRead<Seat[]>(`seats_${eid}`);
    setSeats(cachedSeats ? dedupeSeats(cachedSeats) : []);

    const unsubs: (() => void)[] = [];

    try {
      unsubs.push(
        fs.listenTicketTypes(
          eid,
          (types) => {
            setTicketTypes(types);
            cacheWrite(`ticketTypes_${eid}`, types);
            setIsLiveConnected(true);
            setIsConnectionLost(false);
            if (isLocalActionRef.current) {
              isLocalActionRef.current = false;
            } else {
              setIsSyncing(true);
              if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                setIsSyncing(false);
                setLastUpdated(new Date());
              }, 500);
            }
            setLastUpdated(new Date());
          },
          (err) => {
            console.warn('TicketTypes listener error:', err);
            setIsConnectionLost(true);
          }
        )
      );
    } catch (err) {
      console.error('TicketTypes listener error:', err);
      setIsConnectionLost(true);
    }

    try {
      unsubs.push(
        fs.listenBookings(
          eid,
          (bks) => {
            setBookings(bks);
            cacheWrite(`bookings_${eid}`, bks);
            setIsLiveConnected(true);
            setIsConnectionLost(false);
            if (isLocalActionRef.current) {
              isLocalActionRef.current = false;
            } else {
              setIsSyncing(true);
              if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                setIsSyncing(false);
                setLastUpdated(new Date());
              }, 500);
            }
            setLastUpdated(new Date());
          },
          (err) => {
            console.warn('Bookings listener error:', err);
            setIsConnectionLost(true);
          }
        )
      );
    } catch (err) {
      console.error('Bookings listener error:', err);
      setIsConnectionLost(true);
    }

    try {
      unsubs.push(
        fs.listenGates(
          eid,
          (gts) => {
            setGates(gts);
            cacheWrite(`gates_${eid}`, gts);
            setIsLiveConnected(true);
            setIsConnectionLost(false);
            if (isLocalActionRef.current) {
              isLocalActionRef.current = false;
            } else {
              setIsSyncing(true);
              if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                setIsSyncing(false);
                setLastUpdated(new Date());
              }, 500);
            }
            setLastUpdated(new Date());
          },
          (err) => {
            console.warn('Gates listener error:', err);
            setIsConnectionLost(true);
          }
        )
      );
    } catch (err) {
      console.error('Gates listener error:', err);
      setIsConnectionLost(true);
    }

    try {
      unsubs.push(
        fs.listenCounters(
          eid,
          (cnts) => {
            setCounters(cnts);
            cacheWrite(`counters_${eid}`, cnts);
            setIsLiveConnected(true);
            setIsConnectionLost(false);
            if (isLocalActionRef.current) {
              isLocalActionRef.current = false;
            } else {
              setIsSyncing(true);
              if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                setIsSyncing(false);
                setLastUpdated(new Date());
              }, 500);
            }
            setLastUpdated(new Date());
          },
          (err) => {
            console.warn('Counters listener error:', err);
            setIsConnectionLost(true);
          }
        )
      );
    } catch (err) {
      console.error('Counters listener error:', err);
      setIsConnectionLost(true);
    }

    try {
      unsubs.push(
        fs.listenSeats(
          eid,
          (sts) => {
            const clean = dedupeSeats(sts);
            setSeats(clean);
            cacheWrite(`seats_${eid}`, clean);
            setIsLiveConnected(true);
            setIsConnectionLost(false);
            setLastUpdated(new Date());
          },
          (err) => {
            console.warn('Seats listener error:', err);
            setIsConnectionLost(true);
          }
        )
      );
    } catch (err) {
      console.error('Seats listener error:', err);
      setIsConnectionLost(true);
    }

    unsubRefs.current.push(...unsubs);

    return () => {
      unsubs.forEach((u) => u());
      unsubRefs.current = unsubRefs.current.filter((u) => !unsubs.includes(u));
    };
  }, [currentEvent?.id, isOfflineMode, cleanup]);

  // Recompute KPIs whenever bookings/gates/event change
  useEffect(() => {
    setKpis(computeKPIs(bookings, gates, currentEvent));
  }, [bookings, gates, currentEvent]);

  // Retry connection to Firestore
  const seedDatabase = useCallback(async () => {
    setIsSeeding(true);
    setError(null);
    try {
      const freshEvents = await fs.getEventsOnce();
      if (freshEvents.length > 0) {
        setEvents(freshEvents);
        cacheWrite('events', freshEvents);
        setCurrentEvent((prev) => resolveSelectedEvent(freshEvents, prev));
      }
      setIsOfflineMode(false);
      setIsLiveConnected(true);
      setError(null);
    } catch (err: unknown) {
      console.error('Failed to connect to Firestore:', err);
      const msg = err instanceof Error ? err.message : 'Failed to connect to Firestore';
      setError(msg);
    } finally {
      setIsSeeding(false);
      setLoading(false);
    }
  }, []);

  // Retry connection
  const retryConnection = useCallback(() => {
    setLoading(true);
    setError(null);
    setIsOfflineMode(false);
    setRetryCount((c) => c + 1);
  }, []);

  const handleSetCurrentEvent = useCallback((event: EventItem) => {
    setStoredEventId(event.id);
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('jatra_user_picked_event_id', event.id);
      }
    } catch {}
    setCurrentEvent(event);
    fs.setActiveEventSetting({ id: event.id, title: event.title }).catch((err) => {
      console.warn('setActiveEventSetting notice:', err);
    });
  }, []);

  const handleAddEvent = useCallback(async (event: Omit<EventItem, 'id'>) => {
    if (isOfflineMode || !isLiveConnected) {
      const newId = `EVT-LOC-${Date.now()}`;
      const newEvt: EventItem = { ...event, id: newId };
      setEvents((prev) => {
        const next = [newEvt, ...prev];
        cacheWrite('events', next);
        return next;
      });
      setStoredEventId(newId);
      setCurrentEvent(newEvt);
      setLastUpdated(new Date());
      return newId;
    }
    isLocalActionRef.current = true;
    const id = await fs.addEvent(event);
    setStoredEventId(id);
    fs.setActiveEventSetting({ id, title: event.title }).catch(() => {});
    
    // Immediately fetch fresh data from database
    try {
      const freshEvents = await fs.getEventsOnce();
      setEvents(freshEvents);
      cacheWrite('events', freshEvents);
      setCurrentEvent((prev) => resolveSelectedEvent(freshEvents, prev, id));
    } catch (err) {
      console.error('Failed to fetch fresh events after add:', err);
    }
    
    setLastUpdated(new Date());
    return id;
  }, [isOfflineMode, isLiveConnected]);

  const handleDeleteEvent = useCallback(async (eventId: string) => {
    // Always try to delete from Firestore, even if connection status is uncertain
    console.log('handleDeleteEvent called with eventId:', eventId);
    console.log('Connection status - isLiveConnected:', isLiveConnected, 'isOfflineMode:', isOfflineMode);
    
    try {
      isLocalActionRef.current = true;
      console.log('Calling fs.deleteEvent...');
      await fs.deleteEvent(eventId);
      console.log('fs.deleteEvent completed successfully');
      
      if (getStoredEventId() === eventId) {
        clearStoredEventId();
      }

      // Immediately fetch fresh data from database to confirm deletion
      console.log('Fetching fresh data from database...');
      const freshEvents = await fs.getEventsOnce();
      console.log('Fresh events fetched:', freshEvents.length);
      
      // Update local state with fresh data
      setEvents(freshEvents);
      cacheWrite('events', freshEvents);
      setCurrentEvent((prev) =>
        resolveSelectedEvent(freshEvents, prev?.id === eventId ? null : prev)
      );
      
      console.log('Local state updated with fresh data');
    } catch (err) {
      console.error('Failed to delete event from Firestore:', err);
      // If Firestore delete fails, still update local state
      setEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        cacheWrite('events', next);
        return next;
      });
      if (currentEvent?.id === eventId) {
        clearStoredEventId();
        setCurrentEvent(null);
      }
      throw err; // Re-throw so caller knows deletion failed
    }
    // Trigger instant sync feedback
    setLastUpdated(new Date());
  }, [currentEvent, isLiveConnected, isOfflineMode]);

  const handleUpdateEvent = useCallback(async (event: EventItem) => {
    if (isOfflineMode || !isLiveConnected) {
      setEvents((prev) => {
        const next = prev.map((e) => (e.id === event.id ? event : e));
        cacheWrite('events', next);
        return next;
      });
      if (currentEvent?.id === event.id) {
        setCurrentEvent(event);
      }
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.updateEvent(event.id, event);
    
    // Immediately fetch fresh data from database
    try {
      const freshEvents = await fs.getEventsOnce();
      setEvents(freshEvents);
      cacheWrite('events', freshEvents);
      setCurrentEvent((prev) => {
        if (prev) {
          const matched = freshEvents.find((e) => e.id === prev.id);
          if (matched) return matched;
        }
        return freshEvents.find((e) => e.status === 'active') ?? freshEvents[0];
      });
    } catch (err) {
      console.error('Failed to fetch fresh events after update:', err);
    }
    
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected, currentEvent]);

  const handleAddBooking = useCallback(async (
    booking: Omit<BookingItem, 'id'> & { eventId: string },
    seatGroups?: { block: string; seats: string[] }[]
  ) => {
    if (isOfflineMode || !isLiveConnected) {
      const newId = `BK-${Date.now()}`;
      const newBooking: BookingItem = { ...booking, id: newId };
      setBookings((prev) => [newBooking, ...prev]);
      setLastUpdated(new Date());
      return newId;
    }
    isLocalActionRef.current = true;
    const id = await fs.addBooking(booking, seatGroups);
    setLastUpdated(new Date());
    return id;
  }, [isOfflineMode, isLiveConnected]);

  const handleCancelBooking = useCallback(async (booking: BookingItem) => {
    if (isOfflineMode || !isLiveConnected) {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === booking.id ? { ...b, status: 'Cancelled' as const, bookingStatus: 'Cancelled' } : b
        )
      );
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.cancelBookingWithRelease(booking);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected]);

  const handleCheckInTicket = useCallback(async (bookingId: string) => {
    if (isOfflineMode || !isLiveConnected) {
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, status: 'Checked-in' as const } : b))
      );
      const booking = bookings.find((b) => b.id === bookingId);
      if (booking) {
        setGates((prev) =>
          prev.map((g) => {
            if (g.name.includes(booking.assignedGate) || g.id.includes(booking.assignedGate.toUpperCase().replace(' ', '-'))) {
              const newEntered = g.entered + booking.quantity;
              return {
                ...g,
                entered: newEntered,
                percentage: Math.round((newEntered / g.capacity) * 100),
                status: newEntered >= g.capacity ? 'full' : newEntered >= g.capacity * 0.8 ? 'congested' : 'normal',
              };
            }
            return g;
          })
        );
      }
      setLastUpdated(new Date());
      return;
    }

    isLocalActionRef.current = true;
    await fs.checkInBooking(bookingId);
    const booking = bookings.find((b) => b.id === bookingId);
    if (booking) {
      const gate = gates.find(
        (g) => g.name.includes(booking.assignedGate) || g.id.includes(booking.assignedGate.toUpperCase().replace(' ', '-'))
      );
      if (gate) {
        await fs.incrementGateEntry(gate.id, booking.quantity);
      }
    }
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected, bookings, gates]);

  const handleUpdateQuota = useCallback(async (typeId: string, delta: number) => {
    if (isOfflineMode || !isLiveConnected) {
      setTicketTypes((prev) =>
        prev.map((t) => (t.id === typeId ? { ...t, totalQuota: Math.max(t.sold, t.totalQuota + delta) } : t))
      );
      setLastUpdated(new Date());
      return;
    }
    const type = ticketTypes.find((t) => t.id === typeId);
    if (type) {
      isLocalActionRef.current = true;
      await fs.updateTicketType(typeId, { totalQuota: Math.max(type.sold, type.totalQuota + delta) });
      setLastUpdated(new Date());
    }
  }, [isOfflineMode, isLiveConnected, ticketTypes]);

  const handleIncrementGate = useCallback(async (gateId: string) => {
    if (isOfflineMode || !isLiveConnected) {
      setGates((prev) =>
        prev.map((g) => {
          if (g.id === gateId) {
            const newEntered = g.entered + 1;
            return {
              ...g,
              entered: newEntered,
              percentage: Math.round((newEntered / g.capacity) * 100),
              status: newEntered >= g.capacity ? 'full' : newEntered >= g.capacity * 0.8 ? 'congested' : 'normal',
            };
          }
          return g;
        })
      );
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.incrementGateEntry(gateId, 1);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected]);

  const handleDecrementGate = useCallback(async (gateId: string) => {
    if (isOfflineMode || !isLiveConnected) {
      setGates((prev) =>
        prev.map((g) => {
          if (g.id === gateId) {
            const newEntered = Math.max(0, g.entered - 1);
            return {
              ...g,
              entered: newEntered,
              percentage: Math.round((newEntered / g.capacity) * 100),
              status: newEntered >= g.capacity ? 'full' : newEntered >= g.capacity * 0.8 ? 'congested' : 'normal',
            };
          }
          return g;
        })
      );
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.incrementGateEntry(gateId, -1);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected]);

  const handleResetGate = useCallback(async (gateId: string) => {
    if (isOfflineMode || !isLiveConnected) {
      setGates((prev) =>
        prev.map((g) => (g.id === gateId ? { ...g, entered: 0, percentage: 0, status: 'normal' as const } : g))
      );
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.resetGate(gateId);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected]);

  const handleAddTicketType = useCallback(async (type: Omit<TicketType, 'id'> & { eventId: string }) => {
    const cacheKey = `ticketTypes_${type.eventId}`;
    if (isOfflineMode || !isLiveConnected) {
      const newId = `TT-LOC-${Date.now()}`;
      const newType: TicketType = { ...type, id: newId };
      setTicketTypes((prev) => {
        const next = [...prev, newType];
        cacheWrite(cacheKey, next);
        return next;
      });
      setLastUpdated(new Date());
      return newId;
    }
    isLocalActionRef.current = true;
    const id = await fs.addTicketType(type);

    // Store also in local + show immediately in list (live listener will confirm)
    const newType: TicketType = { ...type, id };
    setTicketTypes((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      const next = [...prev, newType];
      cacheWrite(cacheKey, next);
      return next;
    });

    setLastUpdated(new Date());
    return id;
  }, [isOfflineMode, isLiveConnected]);

  const handleUpdateTicketType = useCallback(async (typeId: string, data: Partial<TicketType>) => {
    const cacheKey = `ticketTypes_${currentEvent?.id ?? 'all'}`;
    setTicketTypes((prev) => {
      const next = prev.map((t) => (t.id === typeId ? { ...t, ...data } : t));
      cacheWrite(cacheKey, next);
      return next;
    });
    if (isOfflineMode || !isLiveConnected) {
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.updateTicketType(typeId, data);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected, currentEvent?.id]);

  const handleDeleteTicketType = useCallback(async (typeId: string) => {
    const cacheKey = `ticketTypes_${currentEvent?.id ?? 'all'}`;
    setTicketTypes((prev) => {
      const next = prev.filter((t) => t.id !== typeId);
      cacheWrite(cacheKey, next);
      return next;
    });
    if (isOfflineMode || !isLiveConnected) {
      setLastUpdated(new Date());
      return;
    }
    isLocalActionRef.current = true;
    await fs.deleteTicketType(typeId);
    setLastUpdated(new Date());
  }, [isOfflineMode, isLiveConnected]);

  const handleCreateSeatRow = useCallback(
    async (params: {
      eventId: string;
      blockId: string;
      rowId: string;
      totalSeats: number;
      price?: number;
      committeeId?: string;
      committeeName?: string;
    }) => {
      if (isOfflineMode || !isLiveConnected) {
        throw new Error('Offline — connect to create seats.');
      }
      isLocalActionRef.current = true;
      const count = await fs.createSeatRow(params);
      setLastUpdated(new Date());
      return count;
    },
    [isOfflineMode, isLiveConnected]
  );

  const handleDeleteSeatRow = useCallback(
    async (params: { eventId: string; blockId: string; rowId: string }) => {
      if (isOfflineMode || !isLiveConnected) {
        throw new Error('Offline — connect to delete seats.');
      }
      isLocalActionRef.current = true;
      await fs.deleteSeatRow(params);
      setLastUpdated(new Date());
    },
    [isOfflineMode, isLiveConnected]
  );

  const handleUpdateSeatRow = useCallback(
    async (params: { eventId: string; blockId: string; rowId: string; price?: number }) => {
      if (isOfflineMode || !isLiveConnected) {
        throw new Error('Offline — connect to update seats.');
      }
      isLocalActionRef.current = true;
      const updated = await fs.updateSeatRow(params);
      setLastUpdated(new Date());
      return updated;
    },
    [isOfflineMode, isLiveConnected]
  );

  const handleTrimSeatRow = useCallback(
    async (params: { eventId: string; blockId: string; rowId: string; totalSeats: number }) => {
      if (isOfflineMode || !isLiveConnected) {
        throw new Error('Offline — connect to change seat count.');
      }
      isLocalActionRef.current = true;
      const result = await fs.trimSeatRow(params);
      setLastUpdated(new Date());
      return result;
    },
    [isOfflineMode, isLiveConnected]
  );

  // Compute real sold units dynamically across ticket types from live bookings and seats
  const augmentedTicketTypes = useMemo(() => {
    return getAugmentedTicketTypes(ticketTypes, bookings, seats, currentEvent?.id);
  }, [ticketTypes, bookings, seats, currentEvent?.id]);

  return {
    events,
    currentEvent,
    ticketTypes: augmentedTicketTypes,
    bookings,
    gates,
    counters,
    kpis,
    loading,
    isLiveConnected,
    error,
    isOfflineMode,
    isSeeding,
    isSyncing,
    isConnectionLost,
    lastUpdated,
    setCurrentEvent: handleSetCurrentEvent,
    addEvent: handleAddEvent,
    updateEvent: handleUpdateEvent,
    deleteEvent: handleDeleteEvent,
    addBooking: handleAddBooking,
    cancelBooking: handleCancelBooking,
    checkInTicket: handleCheckInTicket,
    updateQuota: handleUpdateQuota,
    incrementGate: handleIncrementGate,
    decrementGate: handleDecrementGate,
    resetGate: handleResetGate,
    addTicketType: handleAddTicketType,
    updateTicketType: handleUpdateTicketType,
    deleteTicketType: handleDeleteTicketType,
    seats,
    createSeatRow: handleCreateSeatRow,
    deleteSeatRow: handleDeleteSeatRow,
    updateSeatRow: handleUpdateSeatRow,
    trimSeatRow: handleTrimSeatRow,
    seedDatabase,
    retryConnection,
    syncAllFromSupabase: fs.syncAllFromSupabase,
  };
}
