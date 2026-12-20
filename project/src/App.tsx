import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Database,
  ExternalLink,
  Globe,
  Loader2,
  LogIn,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { AboutSystemModal } from './components/AboutSystemModal';
import { AdminCloseCaseModal } from './components/AdminCloseCaseModal';
import { AdminEditModal } from './components/AdminEditModal';
import { AdminHubModal } from './components/AdminHubModal';
import { AuthModal } from './components/AuthModal';
import { ChatModal } from './components/ChatModal';
import { FacultyLocationPicker } from './components/FacultyLocationPicker';
import { GuideModal } from './components/GuideModal';
import { ItemCard } from './components/ItemCard';
import { PinActionModal } from './components/PinActionModal';
import { ReportFormModal } from './components/ReportFormModal';
import { FloatingNotifications } from './components/FloatingNotifications';
import { ToastContainer } from './components/ToastContainer';
import { UserProfileModal } from './components/UserProfileModal';
import { getCategoryLabel, ITEM_CATEGORIES, PNRU_LOCATIONS, PNRU_LOGO_PATH } from './constants';
import {
  checkIsAdminUser,
  clearAccessToken,
  db,
  getAccessToken,
  requestGoogleWorkspaceToken,
  signOutAccount,
  subscribeToAuth,
  WORKSPACE_TOKEN_RESTORED_EVENT,
} from './firebase';
import { useLanguage } from './i18n/LanguageContext';
import {
  acceptAdminInvite,
  declineAdminInvite,
  subscribeToApprovedAdmins,
  subscribeToMyAdminInvite,
} from './services/adminService';
import { subscribeToAllChatThreads, subscribeToUserChatThreads } from './services/chatService';
import { WorkspaceAuthExpiredError } from './services/driveService';
import {
  adminClearDemoItems,
  adminDeleteItem,
  seedDemoItems,
  subscribeToAdminItemPins,
  subscribeToLostFoundItems,
  subscribeToMyItemPins,
} from './services/lostFoundService';
import {
  getSavedGoogleSheetConfig,
  syncAllDatabaseToAdminGoogleSheet,
} from './services/sheetsService';
import {
  clearUsageSessionCache,
  recordUserLoginUsage,
  subscribeToUserUsageLogs,
} from './services/usageService';
import {
  buildExternalBrowserUrl,
  detectBrowserEnvironment,
  getShareableCurrentUrl,
  getShareableOrigin,
} from './utils/browserCompat';
import {
  initNotificationAudioUnlock,
  playClaimSuccessChime,
  playMessageNotificationChime,
  playReportSuccessChime,
  requestBrowserNotificationPermission,
  triggerMobileHaptic,
} from './utils/soundEffects';
import {
  ApprovedAdminEmail,
  ChatThread,
  FloatingNotification,
  GoogleSheetConfig,
  ItemCategory,
  ItemStatus,
  LostFoundItem,
  ToastMessage,
  UserItemPin,
  UserUsageRecord,
} from './types';

type StatusFilter = 'all' | ItemStatus;
type CategoryFilter = 'all' | ItemCategory;
type TimeRangeFilter = 'all' | 'today' | 'week' | 'month';

const ITEMS_PER_PAGE = 6;

export default function App() {
  const { lang, setLang } = useLanguage();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();
  const [items, setItems] = useState<LostFoundItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [retrySubKey, setRetrySubKey] = useState(0);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [timeRangeFilter, setTimeRangeFilter] = useState<TimeRangeFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);

  // UI overlays & top-bar info modals
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [userThreads, setUserThreads] = useState<ChatThread[]>([]);
  const [chatModalState, setChatModalState] = useState<{
    item: LostFoundItem | null;
    thread: ChatThread | null;
  } | null>(null);
  const [pinModalState, setPinModalState] = useState<{
    item: LostFoundItem | null;
    action: 'return' | 'delete' | null;
  }>({ item: null, action: null });
  const [adminEditItem, setAdminEditItem] = useState<LostFoundItem | null>(null);
  const [adminCloseItem, setAdminCloseItem] = useState<LostFoundItem | null>(null);
  const [adminDeleteConfirmItem, setAdminDeleteConfirmItem] = useState<LostFoundItem | null>(null);
  const [isAdminDeleting, setIsAdminDeleting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);

  // Firebase Auth, Host Admin & Multi-Admin RBAC & Google Sheet State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isHostAdmin, setIsHostAdmin] = useState(false);
  const [sheetConfig, setSheetConfig] = useState<GoogleSheetConfig | null>(null);
  const [isSyncingAdminSheet, setIsSyncingAdminSheet] = useState(false);
  const [syncPopupBlocked, setSyncPopupBlocked] = useState(false);
  const [approvedAdmins, setApprovedAdmins] = useState<ApprovedAdminEmail[]>([]);
  const [hasLoadedApprovedAdmins, setHasLoadedApprovedAdmins] = useState(false);
  const [usageLogs, setUsageLogs] = useState<UserUsageRecord[]>([]);
  const [allChatThreads, setAllChatThreads] = useState<ChatThread[]>([]);
  const [adminItemPins, setAdminItemPins] = useState<Record<string, UserItemPin>>({});
  const [myAdminInvite, setMyAdminInvite] = useState<ApprovedAdminEmail | null>(null);
  const [isRespondingInvite, setIsRespondingInvite] = useState(false);
  const [isAdminHubOpen, setIsAdminHubOpen] = useState(false);
  const [hasLoadedUserThreads, setHasLoadedUserThreads] = useState(false);
  const seenChatUpdatesRef = useRef<Map<string, number> | null>(null);
  const notifiedAdminInviteKeyRef = useRef<string | null>(null);
  const notifiedInitialUnreadRef = useRef<string | null>(null);
  const prevMyItemsMetaRef = useRef<Map<string, { status: ItemStatus; updatedMs: number }> | null>(null);
  const prevMyPinsRef = useRef<Map<string, { pinCode: string; updatedMs: number }> | null>(null);
  const prevIsAdminRef = useRef<boolean | null>(null);
  const prevApprovedAdminsRef = useRef<Map<string, ApprovedAdminEmail> | null>(null);
  const localAdminActionTimestampsRef = useRef<Map<string, number>>(new Map());
  const wasAwayRef = useRef<boolean>(typeof document !== 'undefined' ? document.hidden : false);
  const awaySinceRef = useRef<number>(0);
  const missedChatWhileAwayRef = useRef<boolean>(false);
  const missedAdminInviteWhileAwayRef = useRef<boolean>(false);
  const missedAdminResponsesWhileAwayRef = useRef<
    Array<{ type: 'accepted' | 'declined'; email: string }>
  >([]);
  const lastReturnTriggerAtRef = useRef<number>(0);
  const lastReturnReminderAtRef = useRef<number>(0);
  const blurredAtRef = useRef<number>(0);
  const floatingTimerMapRef = useRef<Map<string, number>>(new Map());
  const recentNotifRef = useRef<{ key: string; at: number } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isCheckingNetwork, setIsCheckingNetwork] = useState(false);
  const browserEnv = useMemo(() => detectBrowserEnvironment(), []);
  const [dismissedInAppBanner, setDismissedInAppBanner] = useState(false);
  const externalBrowserUrl = useMemo(() => {
    if (!browserEnv.isInApp) return null;
    return buildExternalBrowserUrl(getShareableCurrentUrl(), browserEnv.inAppName);
  }, [browserEnv.isInApp, browserEnv.inAppName]);

  // Toast & floating auto-dismissing notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [floatingNotifications, setFloatingNotifications] = useState<FloatingNotification[]>([]);

  const addToast = useCallback(
    (type: ToastMessage['type'], message: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissFloatingNotification = useCallback((id: string) => {
    const timerId = floatingTimerMapRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      floatingTimerMapRef.current.delete(id);
    }
    setFloatingNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const addFloatingNotification = useCallback(
    (payload: Omit<FloatingNotification, 'id'>) => {
      const dedupeKey = `${payload.title}::${payload.fromLabel}`;
      const now = Date.now();
      if (
        recentNotifRef.current &&
        recentNotifRef.current.key === dedupeKey &&
        now - recentNotifRef.current.at < 1200
      ) {
        return;
      }
      recentNotifRef.current = { key: dedupeKey, at: now };

      const id = `notif_${now}_${Math.random().toString(36).slice(2, 6)}`;
      setFloatingNotifications((prev) => [...prev.slice(-2), { ...payload, id }]);
      playMessageNotificationChime();
      triggerMobileHaptic();
      try {
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          document.hidden
        ) {
          new Notification(payload.title, {
            body: payload.fromLabel,
            icon: PNRU_LOGO_PATH,
            tag: id,
          });
        }
      } catch {
        // Ignore restricted browser Notification contexts
      }
      const timerId = window.setTimeout(() => {
        floatingTimerMapRef.current.delete(id);
        setFloatingNotifications((prev) => prev.filter((n) => n.id !== id));
      }, payload.durationMs);
      floatingTimerMapRef.current.set(id, timerId);
    },
    []
  );

  const readStoredInviteSnapshot = useCallback(
    (uid: string): Map<string, ApprovedAdminEmail> | null => {
      if (typeof window === 'undefined' || !uid) return null;
      try {
        const raw = window.localStorage.getItem(`pnru_lf_tracked_admin_invites_${uid}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Record<
          string,
          { email?: string; status?: 'pending' | 'accepted'; approvedByUid?: string }
        >;
        const map = new Map<string, ApprovedAdminEmail>();
        for (const [k, v] of Object.entries(parsed)) {
          if (!v || !v.status) continue;
          map.set(k, {
            email: v.email || k,
            displayName: '',
            role: 'admin',
            approvedByUid: v.approvedByUid || '',
            approvedByEmail: '',
            status: v.status,
            acceptedAt: null,
            createdAt: null,
          });
        }
        return map;
      } catch {
        return null;
      }
    },
    []
  );

  const writeStoredInviteSnapshot = useCallback(
    (uid: string, map: Map<string, ApprovedAdminEmail>) => {
      if (typeof window === 'undefined' || !uid) return;
      try {
        const serialized: Record<
          string,
          { email: string; status: 'pending' | 'accepted'; approvedByUid: string }
        > = {};
        for (const [k, v] of map.entries()) {
          serialized[k] = {
            email: v.email,
            status: v.status === 'pending' ? 'pending' : 'accepted',
            approvedByUid: v.approvedByUid,
          };
        }
        window.localStorage.setItem(
          `pnru_lf_tracked_admin_invites_${uid}`,
          JSON.stringify(serialized)
        );
      } catch {
        // Ignore restricted storage errors
      }
    },
    []
  );

  const markLocalAdminAction = useCallback(
    (email: string) => {
      const normalized = email.trim().toLowerCase();
      if (!normalized) return;
      localAdminActionTimestampsRef.current.set(normalized, Date.now());
      if (authUser?.uid) {
        const stored = readStoredInviteSnapshot(authUser.uid);
        if (stored && stored.delete(normalized)) {
          writeStoredInviteSnapshot(authUser.uid, stored);
        }
      }
    },
    [authUser?.uid, readStoredInviteSnapshot, writeStoredInviteSnapshot]
  );

  // Unlock Web Audio on first user interaction so incoming chimes play cleanly
  useEffect(() => {
    const cleanupAudio = initNotificationAudioUnlock();
    return () => {
      cleanupAudio();
      for (const timerId of floatingTimerMapRef.current.values()) {
        window.clearTimeout(timerId);
      }
      floatingTimerMapRef.current.clear();
    };
  }, []);

  // Notify Host Admin when returning from top-level Google Workspace redirect consent
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleTokenRestored = () => {
      setSyncPopupBlocked(false);
      addToast(
        'success',
        isEn
          ? 'Google Drive & Sheets authorization connected. Tap Sync now in Admin Hub.'
          : 'เชื่อมต่อสิทธิ์ Google Drive และ Sheets แล้ว สามารถกดอัปเดตฐานข้อมูลในหน้าแอดมินได้เลย'
      );
    };
    window.addEventListener(WORKSPACE_TOKEN_RESTORED_EVENT, handleTokenRestored);
    return () => {
      window.removeEventListener(WORKSPACE_TOKEN_RESTORED_EVENT, handleTokenRestored);
    };
  }, [addToast, isEn]);

  // Enforce Internet / Wi-Fi connectivity for real-time campus board access (with mobile handoff retry)
  const verifyConnectivity = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      return false;
    }

    const pingHealth = async (): Promise<boolean> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch('/api/health', {
          cache: 'no-store',
          signal: controller.signal,
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        clearTimeout(timeout);
      }
    };

    setIsCheckingNetwork(true);
    try {
      let ok = await pingHealth();
      if (!ok && typeof navigator !== 'undefined' && navigator.onLine) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        ok = await pingHealth();
      }
      setIsOnline(ok);
      return ok;
    } finally {
      setIsCheckingNetwork(false);
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      verifyConnectivity();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    verifyConnectivity();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [verifyConnectivity]);

  // Subscribe to real-time Firestore collection only when online
  useEffect(() => {
    if (!isOnline) {
      return;
    }
    setIsLoading(true);
    setFirestoreError(null);
    const unsubscribe = subscribeToLostFoundItems(
      (liveItems) => {
        setItems(liveItems);
        setFirestoreError(null);
        setIsLoading(false);
      },
      () => {
        setFirestoreError(
          isEn
            ? 'Unable to connect to real-time data. Please check your internet connection.'
            : 'ไม่สามารถเชื่อมต่อข้อมูลเรียลไทม์ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือลองใหม่อีกครั้ง'
        );
        setIsLoading(false);
      }
    );
    return unsubscribe;
  }, [isOnline, retrySubKey, isEn]);

  // Subscribe to Firebase Auth state, Host Admin & Admin status
  useEffect(() => {
    return subscribeToAuth(async (user, adminStatus, hostStatus) => {
      setAuthUser(user);
      setIsAdmin(adminStatus);
      setIsHostAdmin(hostStatus);
      if (user) {
        void recordUserLoginUsage(user);
      } else {
        clearUsageSessionCache();
      }
      if (user && adminStatus) {
        const cfg = await getSavedGoogleSheetConfig();
        setSheetConfig(cfg);
      } else {
        setSheetConfig(null);
        setIsAdminHubOpen(false);
      }
      if (!user) {
        setMyAdminInvite(null);
      }
    });
  }, []);

  const isEditingPinLocallyRef = useRef(false);
  isEditingPinLocallyRef.current = Boolean(isReportModalOpen || adminEditItem);
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;

  // Subscribe to user's private real-time handover chat threads & personal PIN updates
  useEffect(() => {
    seenChatUpdatesRef.current = null;
    notifiedInitialUnreadRef.current = null;
    notifiedAdminInviteKeyRef.current = null;
    prevMyItemsMetaRef.current = null;
    prevMyPinsRef.current = null;
    prevIsAdminRef.current = null;
    missedChatWhileAwayRef.current = false;
    missedAdminInviteWhileAwayRef.current = false;
    setHasLoadedUserThreads(false);
    if (!authUser?.uid || !authUser.email || !isOnline) {
      setUserThreads([]);
      return;
    }
    const unsubThreads = subscribeToUserChatThreads(authUser.uid, (threads) => {
      setUserThreads(threads);
      setHasLoadedUserThreads(true);
    });
    const unsubMyPins = subscribeToMyItemPins(authUser.uid, (pinsMap) => {
      const nextMap = new Map<string, { pinCode: string; updatedMs: number }>();
      for (const [id, pinRow] of Object.entries(pinsMap)) {
        nextMap.set(id, {
          pinCode: pinRow.pinCode,
          updatedMs: pinRow.updatedAt?.getTime() ?? 0,
        });
      }
      if (prevMyPinsRef.current === null) {
        prevMyPinsRef.current = nextMap;
        return;
      }
      const prevMap = prevMyPinsRef.current;
      if (!isEditingPinLocallyRef.current) {
        let hasRemotePinChange = false;
        for (const [id, nextVal] of nextMap.entries()) {
          const prevVal = prevMap.get(id);
          if (
            prevVal &&
            (nextVal.pinCode !== prevVal.pinCode || nextVal.updatedMs > prevVal.updatedMs)
          ) {
            hasRemotePinChange = true;
            break;
          }
        }
        if (hasRemotePinChange) {
          addFloatingNotification({
            kind: 'admin',
            title: isEnRef.current ? '4-Digit PIN Updated' : 'แจ้งเตือนเปลี่ยนรหัส PIN 4 หลัก',
            fromLabel: isEnRef.current ? 'From: Admin / System' : 'จาก: แอดมิน / ระบบ',
            durationMs: 5000,
          });
        }
      }
      prevMyPinsRef.current = nextMap;
    });

    return () => {
      unsubThreads();
      unsubMyPins();
    };
  }, [authUser?.uid, authUser?.email, isOnline, addFloatingNotification]);

  // Real-time role & admin invite sync for signed-in non-host users
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !authUser.email || isHostAdmin || !isOnline) {
      setMyAdminInvite(null);
      return;
    }
    const emailLower = authUser.email.toLowerCase();
    const unsubApproval = onSnapshot(
      doc(db, 'approved_admin_emails', emailLower),
      async () => {
        const roles = await checkIsAdminUser(authUser);
        setIsAdmin(roles.isAdmin);
        setIsHostAdmin(roles.isHostAdmin);
        if (roles.isAdmin) {
          const cfg = await getSavedGoogleSheetConfig();
          setSheetConfig(cfg);
        } else {
          setSheetConfig(null);
          setIsAdminHubOpen(false);
        }
      },
      () => {
        // ignore transient permission error if revoked
      }
    );
    const unsubMyInvite = subscribeToMyAdminInvite(emailLower, setMyAdminInvite);
    return () => {
      unsubApproval();
      unsubMyInvite();
    };
  }, [authUser?.uid, authUser?.email, authUser?.emailVerified, isHostAdmin, isOnline]);

  // All active Admins can view & invite fellow admins in real time
  useEffect(() => {
    prevApprovedAdminsRef.current = null;
    missedAdminResponsesWhileAwayRef.current = [];
    setHasLoadedApprovedAdmins(false);
    if (!isAdmin || !isOnline) {
      setApprovedAdmins([]);
      return;
    }
    return subscribeToApprovedAdmins((rows) => {
      setApprovedAdmins(rows);
      setHasLoadedApprovedAdmins(true);
    });
  }, [isAdmin, isOnline]);

  // Admin real-time subscriptions for user usage history, protected item PINs & chat audit
  useEffect(() => {
    if (!isAdmin || !isOnline) {
      setUsageLogs([]);
      setAdminItemPins({});
      setAllChatThreads([]);
      return;
    }
    const unsubUsage = subscribeToUserUsageLogs(setUsageLogs);
    const unsubPins = subscribeToAdminItemPins(setAdminItemPins);
    const unsubAllChats = subscribeToAllChatThreads(setAllChatThreads);
    return () => {
      unsubUsage();
      unsubPins();
      unsubAllChats();
    };
  }, [isAdmin, isOnline]);

  // Live Dashboard Stats
  const stats = useMemo(() => {
    let lost = 0;
    let found = 0;
    let returned = 0;
    let demoCount = 0;
    for (const item of items) {
      if (item.status === 'lost') lost++;
      else if (item.status === 'found') found++;
      else if (item.status === 'returned') returned++;
      if (item.isDemo) demoCount++;
    }
    return { lost, found, returned, total: items.length, demoCount };
  }, [items]);

  // Counts per PNRU Faculty / Campus Unit
  const locationCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const loc of PNRU_LOCATIONS) {
      const locLower = loc.toLowerCase();
      counts[loc] = items.filter((item) =>
        item.location.toLowerCase().includes(locLower)
      ).length;
    }
    return counts;
  }, [items]);

  const activeLocationCount = useMemo(() => {
    if (locationFilter === 'all') return undefined;
    const locLower = locationFilter.toLowerCase();
    return items.filter((item) => item.location.toLowerCase().includes(locLower)).length;
  }, [items, locationFilter]);

  const matchesTimeRange = useCallback((itemDate: Date | null, range: TimeRangeFilter): boolean => {
    if (range === 'all') return true;
    const targetTime = (itemDate ?? new Date()).getTime();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (range === 'today') {
      return targetTime >= startOfToday;
    }
    if (range === 'week') {
      return targetTime >= startOfToday - 6 * 24 * 60 * 60 * 1000;
    }
    if (range === 'month') {
      return targetTime >= startOfToday - 29 * 24 * 60 * 60 * 1000;
    }
    return true;
  }, []);

  const timeRangeCounts = useMemo(() => {
    return {
      all: items.length,
      today: items.filter((item) => matchesTimeRange(item.createdAt, 'today')).length,
      week: items.filter((item) => matchesTimeRange(item.createdAt, 'week')).length,
      month: items.filter((item) => matchesTimeRange(item.createdAt, 'month')).length,
    };
  }, [items, matchesTimeRange]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (locationFilter !== 'all') {
        if (!item.location.toLowerCase().includes(locationFilter.toLowerCase())) {
          return false;
        }
      }
      if (!matchesTimeRange(item.createdAt, timeRangeFilter)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.contact.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, statusFilter, categoryFilter, locationFilter, timeRangeFilter, matchesTimeRange]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    locationFilter !== 'all' ||
    timeRangeFilter !== 'all';

  const resetAllFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setLocationFilter('all');
    setTimeRangeFilter('all');
  }, []);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));

  // Reset to page 1 when filters/search change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, categoryFilter, locationFilter, timeRangeFilter]);

  // Clamp page if items are deleted
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredItems.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredItems, currentPage]);

  // Check URL ?item=<id> and jump to matching page
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('item');
    if (sharedId) {
      setHighlightedItemId(sharedId);
    }
  }, []);

  useEffect(() => {
    if (!highlightedItemId || isLoading) return;
    const idx = filteredItems.findIndex((item) => item.id === highlightedItemId);
    if (idx >= 0) {
      const targetPage = Math.floor(idx / ITEMS_PER_PAGE) + 1;
      if (currentPage !== targetPage) {
        setCurrentPage(targetPage);
        return;
      }
    }
    const el = document.getElementById(`item-${highlightedItemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedItemId, isLoading, filteredItems, currentPage]);

  const handlePageChange = (page: number) => {
    const next = Math.min(Math.max(1, page), totalPages);
    setCurrentPage(next);
    document.getElementById('board')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleLogin = async () => {
    requestBrowserNotificationPermission();
    setIsAuthModalOpen(true);
  };

  const handleLogout = async () => {
    await signOutAccount();
    setChatModalState(null);
    addToast('info', isEn ? 'Signed out' : 'ออกจากระบบแล้ว');
  };

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below for mobile WebViews / restricted contexts
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyContact = async (contact: string) => {
    const copied = await copyToClipboard(contact);
    if (copied) {
      addToast('success', isEn ? 'Contact copied to clipboard' : 'คัดลอกช่องทางติดต่อแล้ว');
    } else {
      addToast('info', `${isEn ? 'Contact: ' : 'ช่องทางติดต่อ: '}${contact}`);
    }
  };

  const handleSharePage = async () => {
    const url = getShareableOrigin() + window.location.pathname;
    try {
      if (navigator.share) {
        await navigator.share({
          title: isEn
            ? 'PNRU Lost & Found — Phranakhon Rajabhat University'
            : 'PNRU Lost & Found — มหาวิทยาลัยราชภัฏพระนคร',
          text: isEn
            ? 'Real-time Campus Lost & Found Board at PNRU'
            : 'กระดานแจ้งของหาย-เก็บได้ มรภ.พระนคร อัปเดตเรียลไทม์',
          url,
        });
        return;
      }
    } catch {
      // User dismissed share or WebView blocked share; fall back to copy
    }
    const copied = await copyToClipboard(url);
    if (copied) {
      addToast(
        'success',
        isEn ? 'Website link copied for sharing' : 'คัดลอกลิงก์หน้าเว็บสำหรับแชร์ต่อแล้ว'
      );
    } else {
      addToast('error', isEn ? 'Could not copy link' : 'ไม่สามารถคัดลอกลิงก์ได้');
    }
  };

  const handleShareItem = async (item: LostFoundItem) => {
    const url = `${getShareableOrigin()}${window.location.pathname}?item=${encodeURIComponent(item.id)}`;
    const prefix =
      item.status === 'lost'
        ? isEn
          ? '[Lost]'
          : '[ของหาย]'
        : item.status === 'found'
          ? isEn
            ? '[Found]'
            : '[เก็บได้]'
          : isEn
            ? '[Returned]'
            : '[ส่งคืนแล้ว]';
    const shareText = `${prefix} ${item.title} (${item.location}) — PNRU Lost & Found`;
    try {
      if (navigator.share) {
        await navigator.share({ title: shareText, text: shareText, url });
        return;
      }
    } catch {
      // Fall back to clipboard copy
    }
    const copied = await copyToClipboard(`${shareText}\n${url}`);
    if (copied) {
      addToast(
        'success',
        isEn
          ? 'Post link copied for sharing'
          : 'คัดลอกลิงก์โพสต์สำหรับส่งต่อในกลุ่มไลน์/เฟซบุ๊กแล้ว'
      );
    } else {
      addToast('error', isEn ? 'Could not share post' : 'ไม่สามารถแชร์โพสต์ได้');
    }
  };

  const handleLoadDemo = async () => {
    if (!authUser || !isAdmin) {
      addToast(
        'error',
        isEn
          ? 'Admin access required to load demo data.'
          : 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถโหลดข้อมูลตัวอย่างได้'
      );
      if (!authUser) await handleLogin();
      return;
    }
    setIsSeedingDemo(true);
    try {
      const count = await seedDemoItems();
      addToast(
        'success',
        isEn
          ? `Loaded ${count} demo items (Test PIN for closing/deleting: 1234)`
          : `โหลดข้อมูลตัวอย่าง ${count} รายการแล้ว (รหัส PIN สำหรับทดสอบปิดเคส/ลบ คือ 1234)`
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not load demo data'
            : 'ไม่สามารถโหลดข้อมูลตัวอย่างได้'
      );
    } finally {
      setIsSeedingDemo(false);
    }
  };

  const handleAdminCloseCase = (item: LostFoundItem) => {
    setAdminCloseItem(item);
  };

  const handleConfirmAdminDelete = async () => {
    if (!adminDeleteConfirmItem) return;
    setIsAdminDeleting(true);
    try {
      await adminDeleteItem(adminDeleteConfirmItem.id);
      addToast(
        'success',
        isEn ? 'Post deleted (Admin permission)' : 'ลบโพสต์เรียบร้อยแล้ว (สิทธิ์ผู้ดูแลระบบ)'
      );
      setAdminDeleteConfirmItem(null);
    } catch {
      addToast('error', isEn ? 'Could not delete post' : 'ไม่สามารถลบโพสต์ได้');
    } finally {
      setIsAdminDeleting(false);
    }
  };

  const handleAdminClearDemo = async () => {
    try {
      const count = await adminClearDemoItems(items);
      addToast(
        'success',
        isEn ? `Cleared ${count} demo items` : `ล้างข้อมูลตัวอย่างทั้งหมด (${count} รายการ) แล้ว`
      );
    } catch {
      addToast('error', isEn ? 'Could not clear demo items' : 'ไม่สามารถล้างข้อมูลตัวอย่างได้');
    }
  };

  const handleAdminSyncSheet = async () => {
    if (!isHostAdmin) {
      addToast(
        'error',
        isEn
          ? 'Only the Host Admin can connect or update Google Drive & Sheets.'
          : 'เฉพาะแอดมินหลักเท่านั้นที่สามารถเชื่อมต่อและอัปเดต Google Drive และ Sheet ได้'
      );
      return;
    }
    setSyncPopupBlocked(false);
    setIsSyncingAdminSheet(true);
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await requestGoogleWorkspaceToken(lang);
        if (res.redirected) return;
        if (res.popupBlocked || res.errorMessage) {
          if (res.popupBlocked) {
            setSyncPopupBlocked(true);
          }
          addToast(
            res.popupBlocked ? 'info' : 'error',
            res.errorMessage ||
              (isEn
                ? 'Google permission window did not complete. Please allow popups or open in a new browser tab.'
                : 'หน้าต่างยืนยันสิทธิ์ Google ไม่สำเร็จ กรุณาอนุญาตป๊อปอัปหรือเปิดในแท็บใหม่')
          );
          return;
        }
        token = res.accessToken;
      }
      if (!token) {
        addToast(
          'error',
          isEn
            ? 'Google Sheets & Drive permission was not granted. Please try connecting again.'
            : 'ไม่สามารถรับสิทธิ์ Google Sheets และ Drive ได้ กรุณาลองกดเชื่อมต่อใหม่อีกครั้ง'
        );
        return;
      }
      const updatedConfig = await syncAllDatabaseToAdminGoogleSheet({
        accessToken: token,
        items,
        usageLogs,
        adminItemPins,
        approvedAdmins,
        existingConfig: sheetConfig,
      });
      setSheetConfig(updatedConfig);
      setSyncPopupBlocked(false);
      addToast(
        'success',
        isEn
          ? `Synced all databases (${items.length} reports, ${usageLogs.length} users, PINs & Drive links) to Google Sheet`
          : `บันทึกฐานข้อมูลทั้งหมด (${items.length} รายการ, ผู้ใช้งาน ${usageLogs.length} บัญชี, รหัส PIN และลิงก์ Drive) ลง Google Sheet แล้ว`
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthExpiredError) {
        clearAccessToken();
        addToast(
          'info',
          isEn
            ? 'Google Sheets / Drive permissions expired. Reconnecting Google...'
            : 'สิทธิ์ Google Sheet / Drive หมดอายุ กรุณากดยืนยันสิทธิ์ Google ใหม่อีกครั้ง'
        );
        try {
          const retryRes = await requestGoogleWorkspaceToken(lang);
          if (retryRes.popupBlocked) {
            setSyncPopupBlocked(true);
            if (retryRes.errorMessage) {
              addToast('info', retryRes.errorMessage);
            }
          }
        } catch (retryErr) {
          addToast(
            'error',
            retryErr instanceof Error
              ? retryErr.message
              : isEn
                ? 'Could not reconnect Google Drive & Sheets'
                : 'ไม่สามารถเชื่อมต่อสิทธิ์ Google ใหม่ได้'
          );
        }
        return;
      }
      addToast(
        'error',
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not sync Google Sheet & Drive'
            : 'ไม่สามารถอัปเดตฐานข้อมูลลง Google Sheet และ Drive ได้'
      );
    } finally {
      setIsSyncingAdminSheet(false);
    }
  };

  const handleAcceptAdminInvite = async () => {
    if (!authUser || !myAdminInvite?.email) return;
    setIsRespondingInvite(true);
    try {
      await acceptAdminInvite(myAdminInvite.email);
      const roles = await checkIsAdminUser(authUser);
      setIsAdmin(roles.isAdmin);
      setIsHostAdmin(roles.isHostAdmin);
      if (roles.isAdmin) {
        const cfg = await getSavedGoogleSheetConfig();
        setSheetConfig(cfg);
      }
      addToast(
        'success',
        isEn
          ? 'Admin invitation accepted. Admin Hub is now unlocked.'
          : 'ตอบรับสิทธิ์แอดมินเรียบร้อยแล้ว สามารถใช้งานระบบแอดมินได้ทันที'
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not accept admin invitation'
            : 'ไม่สามารถตอบรับคำเชิญแอดมินได้'
      );
    } finally {
      setIsRespondingInvite(false);
    }
  };

  const handleDeclineAdminInvite = async () => {
    if (!myAdminInvite?.email) return;
    setIsRespondingInvite(true);
    try {
      await declineAdminInvite(myAdminInvite.email);
      setMyAdminInvite(null);
      addToast(
        'info',
        isEn ? 'Admin invitation declined' : 'ปฏิเสธคำเชิญแอดมินแล้ว'
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not decline admin invitation'
            : 'ไม่สามารถปฏิเสธคำเชิญแอดมินได้'
      );
    } finally {
      setIsRespondingInvite(false);
    }
  };

  const myLiveReportCount = useMemo(() => {
    if (!authUser?.uid) return 0;
    return items.filter((item) => item.authorUid === authUser.uid).length;
  }, [items, authUser?.uid]);

  const chatCountsByItemId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const thread of userThreads) {
      counts[thread.itemId] = (counts[thread.itemId] || 0) + 1;
    }
    return counts;
  }, [userThreads]);

  const unreadChatThreads = useMemo(() => {
    if (!authUser?.uid) return [];
    return userThreads.filter((thread) => {
      if (!thread.lastSenderUid || thread.lastSenderUid === authUser.uid) return false;
      const updatedMs = thread.updatedAt?.getTime() ?? 0;
      if (!updatedMs) return false;
      const isOwner = thread.ownerUid === authUser.uid;
      const lastReadMs = isOwner
        ? (thread.ownerLastReadAt?.getTime() ?? 0)
        : (thread.participantLastReadAt?.getTime() ?? 0);
      return updatedMs > lastReadMs;
    });
  }, [userThreads, authUser?.uid]);

  const unreadSenderSummary = useMemo(() => {
    if (!authUser?.uid || unreadChatThreads.length === 0) return '';
    const senderNames = Array.from(
      new Set(
        unreadChatThreads.map((t) =>
          authUser.uid === t.ownerUid
            ? t.participantName || t.participantEmail || (isEn ? 'Contact User' : 'ผู้ติดต่อ')
            : t.ownerEmail || (isEn ? 'Post Owner' : 'เจ้าของประกาศ')
        )
      )
    );
    return senderNames.length <= 1
      ? senderNames[0]
      : isEn
        ? `${senderNames[0]} and ${senderNames.length - 1} more`
        : `${senderNames[0]} และอีก ${senderNames.length - 1} คน`;
  }, [unreadChatThreads, authUser?.uid, isEn]);

  // Trigger floating auto-dismissing chat alert + chime on new incoming chat messages
  useEffect(() => {
    if (!authUser?.uid || !hasLoadedUserThreads) return;
    const currentMap = new Map<string, number>();
    for (const thread of userThreads) {
      currentMap.set(thread.id, thread.updatedAt?.getTime() ?? 0);
    }

    if (seenChatUpdatesRef.current === null) {
      seenChatUpdatesRef.current = currentMap;
      return;
    }

    const prevMap = seenChatUpdatesRef.current;
    const isCurrentlyAway =
      typeof document !== 'undefined' && (document.hidden || !document.hasFocus());

    for (const thread of userThreads) {
      const prevTs = prevMap.get(thread.id) ?? 0;
      const nextTs = thread.updatedAt?.getTime() ?? 0;
      const isOwner = thread.ownerUid === authUser.uid;
      const lastReadMs = isOwner
        ? (thread.ownerLastReadAt?.getTime() ?? 0)
        : (thread.participantLastReadAt?.getTime() ?? 0);
      const isUnread = nextTs > lastReadMs;
      const isIncoming = Boolean(thread.lastSenderUid && thread.lastSenderUid !== authUser.uid);
      const isViewingThread = Boolean(
        chatModalState &&
          (chatModalState.thread?.id === thread.id ||
            (chatModalState.item?.id === thread.itemId &&
              (thread.ownerUid === authUser.uid || thread.participantUid === authUser.uid)))
      );

      if (nextTs > prevTs && isIncoming && isUnread && !isViewingThread) {
        if (isCurrentlyAway) {
          missedChatWhileAwayRef.current = true;
        }
        const senderLabel = isOwner
          ? thread.participantName || thread.participantEmail || (isEn ? 'Contact User' : 'ผู้ติดต่อ')
          : thread.ownerEmail || (isEn ? 'Post Owner' : 'เจ้าของประกาศ');
        addFloatingNotification({
          kind: 'chat',
          title: isEn ? 'Chat Notification' : 'แจ้งเตือนจากแชท',
          fromLabel: isEn ? `From: ${senderLabel}` : `จาก: ${senderLabel}`,
          durationMs: 5000,
        });
      }
    }

    seenChatUpdatesRef.current = currentMap;
  }, [userThreads, hasLoadedUserThreads, authUser?.uid, chatModalState, addFloatingNotification, isEn]);

  // Show a floating unread chat summary once upon sign-in if unread threads already exist
  useEffect(() => {
    if (!authUser?.uid || !hasLoadedUserThreads || unreadChatThreads.length === 0 || chatModalState) {
      return;
    }
    if (notifiedInitialUnreadRef.current === authUser.uid) return;
    notifiedInitialUnreadRef.current = authUser.uid;

    if (typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) {
      missedChatWhileAwayRef.current = true;
    }

    addFloatingNotification({
      kind: 'chat',
      title: isEn ? 'Unread Chat Notification' : 'แจ้งเตือนข้อความแชทที่ยังไม่อ่าน',
      fromLabel: isEn ? `From: ${unreadSenderSummary}` : `จาก: ${unreadSenderSummary}`,
      durationMs: 5500,
    });
  }, [
    authUser?.uid,
    hasLoadedUserThreads,
    unreadChatThreads.length,
    unreadSenderSummary,
    chatModalState,
    addFloatingNotification,
    isEn,
  ]);

  // Show floating push alert + chime whenever invited by Admin (including re-invites)
  useEffect(() => {
    if (!authUser?.uid || isAdmin || myAdminInvite?.status !== 'pending') {
      notifiedAdminInviteKeyRef.current = null;
      missedAdminInviteWhileAwayRef.current = false;
      return;
    }
    const ts = myAdminInvite.createdAt?.getTime() ?? 0;
    const basePrefix = `${authUser.uid}:${myAdminInvite.email}:`;
    const key = `${basePrefix}${ts}`;
    if (
      notifiedAdminInviteKeyRef.current === key ||
      (ts > 0 && notifiedAdminInviteKeyRef.current === `${basePrefix}0`)
    ) {
      notifiedAdminInviteKeyRef.current = key;
      return;
    }
    notifiedAdminInviteKeyRef.current = key;

    if (typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) {
      missedAdminInviteWhileAwayRef.current = true;
    }

    addFloatingNotification({
      kind: 'admin',
      title: isEn ? 'Admin Invitation Notification' : 'แจ้งเตือนคำเชิญเป็นแอดมิน',
      fromLabel: isEn
        ? `From: Admin (${myAdminInvite.approvedByEmail})`
        : `จาก: แอดมิน (${myAdminInvite.approvedByEmail})`,
      durationMs: 6500,
    });
  }, [authUser?.uid, isAdmin, myAdminInvite, addFloatingNotification, isEn]);

  // Notify Host Admin (and inviter) when an invited user accepts or declines the admin invitation
  useEffect(() => {
    if (!authUser?.uid || !isAdmin || !hasLoadedApprovedAdmins || !isOnline) {
      return;
    }

    const nextMap = new Map<string, ApprovedAdminEmail>();
    for (const row of approvedAdmins) {
      nextMap.set(row.email.toLowerCase(), row);
    }

    let prevMap = prevApprovedAdminsRef.current;
    if (prevMap === null) {
      const storedMap = readStoredInviteSnapshot(authUser.uid);
      if (storedMap === null) {
        prevApprovedAdminsRef.current = nextMap;
        writeStoredInviteSnapshot(authUser.uid, nextMap);
        return;
      }
      prevMap = storedMap;
    }

    const isCurrentlyHidden = typeof document !== 'undefined' && document.hidden;
    const now = Date.now();

    // Detect pending -> accepted transitions
    for (const [emailLower, curr] of nextMap.entries()) {
      const prev = prevMap.get(emailLower);
      if (
        prev &&
        prev.status === 'pending' &&
        curr.status === 'accepted' &&
        (isHostAdmin || prev.approvedByUid === authUser.uid)
      ) {
        if (isCurrentlyHidden) {
          missedAdminResponsesWhileAwayRef.current.push({
            type: 'accepted',
            email: curr.email,
          });
        }
        addFloatingNotification({
          kind: 'admin',
          title: isEn ? 'Admin Invite Accepted' : 'แจ้งเตือนตอบรับคำเชิญแอดมิน',
          fromLabel: isEn ? `From: ${curr.email}` : `จาก: ${curr.email}`,
          durationMs: 6000,
        });
      }
    }

    // Detect pending invites removed remotely by invited user declining
    for (const [emailLower, prev] of prevMap.entries()) {
      if (!nextMap.has(emailLower) && prev.status === 'pending') {
        const localAt = localAdminActionTimestampsRef.current.get(emailLower) ?? 0;
        const wasLocalAction = now - localAt < 15000;
        if (wasLocalAction) {
          localAdminActionTimestampsRef.current.delete(emailLower);
          continue;
        }
        if (isHostAdmin || prev.approvedByUid === authUser.uid) {
          if (isCurrentlyHidden) {
            missedAdminResponsesWhileAwayRef.current.push({
              type: 'declined',
              email: prev.email,
            });
          }
          addFloatingNotification({
            kind: 'admin',
            title: isEn ? 'Admin Invite Declined' : 'แจ้งเตือนปฏิเสธคำเชิญแอดมิน',
            fromLabel: isEn ? `From: ${prev.email}` : `จาก: ${prev.email}`,
            durationMs: 6000,
          });
        }
      }
    }

    prevApprovedAdminsRef.current = nextMap;
    writeStoredInviteSnapshot(authUser.uid, nextMap);
  }, [
    approvedAdmins,
    hasLoadedApprovedAdmins,
    authUser?.uid,
    isAdmin,
    isHostAdmin,
    isOnline,
    readStoredInviteSnapshot,
    writeStoredInviteSnapshot,
    addFloatingNotification,
    isEn,
  ]);

  // Re-trigger unread chat / invite / admin response push alerts when the user returns to the app
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const markHiddenLeave = () => {
      wasAwayRef.current = true;
      if (!awaySinceRef.current) {
        awaySinceRef.current = Date.now();
      }
    };

    const markWindowBlur = () => {
      if (!blurredAtRef.current) {
        blurredAtRef.current = Date.now();
      }
    };

    const handleReturnToApp = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const hiddenAwayDuration = awaySinceRef.current ? now - awaySinceRef.current : 0;
      const blurAwayDuration = blurredAtRef.current ? now - blurredAtRef.current : 0;
      const hasMissedEvent =
        missedChatWhileAwayRef.current ||
        missedAdminInviteWhileAwayRef.current ||
        missedAdminResponsesWhileAwayRef.current.length > 0;
      const wasAway = wasAwayRef.current || hasMissedEvent || blurAwayDuration >= 6000;
      const awayDuration = Math.max(hiddenAwayDuration, blurAwayDuration);

      wasAwayRef.current = false;
      awaySinceRef.current = 0;
      blurredAtRef.current = 0;

      if (!wasAway) return;
      if (now - lastReturnTriggerAtRef.current < 1500) return;

      let triggered = false;
      const canPassiveRemind = now - lastReturnReminderAtRef.current >= 20000;

      if (
        authUser?.uid &&
        !chatModalState &&
        unreadChatThreads.length > 0 &&
        (missedChatWhileAwayRef.current || (awayDuration >= 3000 && canPassiveRemind))
      ) {
        missedChatWhileAwayRef.current = false;
        lastReturnReminderAtRef.current = now;
        triggered = true;
        addFloatingNotification({
          kind: 'chat',
          title: isEn ? 'Unread Chat Notification' : 'แจ้งเตือนข้อความแชทที่ยังไม่อ่าน',
          fromLabel: isEn ? `From: ${unreadSenderSummary}` : `จาก: ${unreadSenderSummary}`,
          durationMs: 5500,
        });
      }

      if (
        authUser?.uid &&
        !isAdmin &&
        myAdminInvite?.status === 'pending' &&
        (missedAdminInviteWhileAwayRef.current || (awayDuration >= 3000 && canPassiveRemind))
      ) {
        missedAdminInviteWhileAwayRef.current = false;
        lastReturnReminderAtRef.current = now;
        triggered = true;
        addFloatingNotification({
          kind: 'admin',
          title: isEn ? 'Admin Invitation Notification' : 'แจ้งเตือนคำเชิญเป็นแอดมิน',
          fromLabel: isEn
            ? `From: Admin (${myAdminInvite.approvedByEmail})`
            : `จาก: แอดมิน (${myAdminInvite.approvedByEmail})`,
          durationMs: 6500,
        });
      }

      if (authUser?.uid && isAdmin && missedAdminResponsesWhileAwayRef.current.length > 0) {
        const queued = missedAdminResponsesWhileAwayRef.current.splice(0, 3);
        triggered = true;
        for (const item of queued) {
          addFloatingNotification({
            kind: 'admin',
            title:
              item.type === 'accepted'
                ? isEn
                  ? 'Admin Invite Accepted'
                  : 'แจ้งเตือนตอบรับคำเชิญแอดมิน'
                : isEn
                  ? 'Admin Invite Declined'
                  : 'แจ้งเตือนปฏิเสธคำเชิญแอดมิน',
            fromLabel: isEn ? `From: ${item.email}` : `จาก: ${item.email}`,
            durationMs: 6000,
          });
        }
      }

      if (triggered) {
        lastReturnTriggerAtRef.current = now;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markHiddenLeave();
      } else {
        handleReturnToApp();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', markWindowBlur);
    window.addEventListener('pagehide', markHiddenLeave);
    window.addEventListener('focus', handleReturnToApp);
    window.addEventListener('pageshow', handleReturnToApp);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', markWindowBlur);
      window.removeEventListener('pagehide', markHiddenLeave);
      window.removeEventListener('focus', handleReturnToApp);
      window.removeEventListener('pageshow', handleReturnToApp);
    };
  }, [
    authUser?.uid,
    chatModalState,
    unreadChatThreads.length,
    unreadSenderSummary,
    isAdmin,
    myAdminInvite,
    addFloatingNotification,
    isEn,
  ]);

  // Show floating push alert + chime if user's admin access changes remotely
  useEffect(() => {
    if (!authUser?.uid || !isOnline) {
      prevIsAdminRef.current = null;
      return;
    }
    if (prevIsAdminRef.current === null) {
      prevIsAdminRef.current = isAdmin;
      return;
    }
    if (prevIsAdminRef.current === true && isAdmin === false) {
      addFloatingNotification({
        kind: 'admin',
        title: isEn ? 'Admin Access Updated' : 'แจ้งเตือนอัปเดตสิทธิ์แอดมิน',
        fromLabel: isEn ? 'From: Host Admin' : 'จาก: แอดมินหลัก',
        durationMs: 5000,
      });
    }
    prevIsAdminRef.current = isAdmin;
  }, [authUser?.uid, isAdmin, isOnline, addFloatingNotification, isEn]);

  // Show floating push alert + chime when user's post is updated, closed, or deleted remotely
  useEffect(() => {
    if (!authUser?.uid || isLoading) return;
    const myItems = items.filter((i) => i.authorUid === authUser.uid);
    const nextMap = new Map<string, { status: ItemStatus; updatedMs: number }>();
    for (const item of myItems) {
      nextMap.set(item.id, {
        status: item.status,
        updatedMs: item.updatedAt?.getTime() ?? 0,
      });
    }

    if (prevMyItemsMetaRef.current === null) {
      prevMyItemsMetaRef.current = nextMap;
      return;
    }

    const prevMap = prevMyItemsMetaRef.current;
    const changedLocally = Boolean(
      pinModalState.item || adminCloseItem || adminEditItem || adminDeleteConfirmItem
    );
    if (!changedLocally) {
      let alerted = false;
      for (const item of myItems) {
        const prev = prevMap.get(item.id);
        if (!prev) continue;
        if (prev.status !== item.status) {
          addFloatingNotification({
            kind: 'admin',
            title: isEn ? 'Status Update Notification' : 'แจ้งเตือนอัปเดตสถานะ',
            fromLabel: isEn ? 'From: Admin / System' : 'จาก: แอดมิน / ระบบ',
            durationMs: 5000,
          });
          alerted = true;
        } else if (item.updatedAt && item.updatedAt.getTime() > prev.updatedMs) {
          addFloatingNotification({
            kind: 'admin',
            title: isEn ? 'Report Details Updated' : 'แจ้งเตือนอัปเดตรายการของคุณ',
            fromLabel: isEn ? 'From: Admin / System' : 'จาก: แอดมิน / ระบบ',
            durationMs: 5000,
          });
          alerted = true;
        }
      }
      if (!alerted) {
        for (const oldId of prevMap.keys()) {
          if (!nextMap.has(oldId)) {
            addFloatingNotification({
              kind: 'admin',
              title: isEn ? 'Report Removed Notification' : 'แจ้งเตือนลบรายการ',
              fromLabel: isEn ? 'From: Admin / System' : 'จาก: แอดมิน / ระบบ',
              durationMs: 5000,
            });
            break;
          }
        }
      }
    }

    prevMyItemsMetaRef.current = nextMap;
  }, [
    items,
    authUser?.uid,
    isLoading,
    pinModalState.item,
    adminCloseItem,
    adminEditItem,
    adminDeleteConfirmItem,
    addFloatingNotification,
    isEn,
  ]);

  const handleOpenItemChat = useCallback((item: LostFoundItem) => {
    requestBrowserNotificationPermission();
    setChatModalState({ item, thread: null });
  }, []);

  const handleOpenThreadFromProfile = useCallback(
    (thread: ChatThread) => {
      requestBrowserNotificationPermission();
      const matchedItem = items.find((i) => i.id === thread.itemId) || null;
      setChatModalState({ item: matchedItem, thread });
    },
    [items]
  );

  const handleViewItemFromProfile = useCallback(
    (itemId: string) => {
      setIsProfileOpen(false);
      resetAllFilters();
      setHighlightedItemId(itemId);
    },
    [resetAllFilters]
  );

  const startIndex = filteredItems.length === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
  const endIndex = Math.min(currentPage * ITEMS_PER_PAGE, filteredItems.length);

  if (!isOnline) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0A3D26] via-[#0E4D31] to-[#145C3C] text-stone-900 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-emerald-900/15 shadow-2xl p-6 sm:p-8 text-center space-y-5">
          <div className="flex items-center justify-center gap-3">
            <img
              src={PNRU_LOGO_PATH}
              alt={
                isEn
                  ? 'Phranakhon Rajabhat University Emblem'
                  : 'ตราสัญลักษณ์มหาวิทยาลัยราชภัฏพระนคร'
              }
              className="h-12 w-12 object-contain"
              referrerPolicy="no-referrer"
            />
            <span className="text-lg font-bold text-[#0E4D31] whitespace-nowrap">
              PNRU Lost &amp; Found
            </span>
          </div>

          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
            <WifiOff className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-stone-900 leading-snug [text-wrap:balance]">
              {isEn ? (
                <>
                  Internet or <span className="whitespace-nowrap">Wi-Fi</span> Connection Required
                </>
              ) : (
                <>
                  กรุณาเชื่อมต่ออินเทอร์เน็ตหรือ{' '}
                  <span className="whitespace-nowrap">Wi-Fi</span>
                </>
              )}
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed [text-wrap:pretty]">
              {isEn ? (
                <>
                  <span className="whitespace-nowrap font-medium">PNRU Lost &amp; Found</span>{' '}
                  requires an active internet connection to sync lost &amp; found posts and live
                  handover chat in real time.
                </>
              ) : (
                <>
                  ระบบ <span className="whitespace-nowrap font-medium">PNRU Lost &amp; Found</span>{' '}
                  จำเป็นต้องใช้อินเทอร์เน็ตหรือ <span className="whitespace-nowrap">Wi-Fi</span>{' '}
                  เพื่อดึงข้อมูลของหาย-เก็บได้และอัปเดตสถานะแบบเรียลไทม์ตลอดเวลา
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={verifyConnectivity}
            disabled={isCheckingNetwork}
            className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {isCheckingNetwork && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {isCheckingNetwork
                ? isEn
                  ? 'Checking connection...'
                  : 'กำลังตรวจสอบการเชื่อมต่อ...'
                : isEn
                  ? 'Try Connecting Again'
                  : 'ลองเชื่อมต่ออีกครั้ง'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col text-stone-900">
      {/* Top Bar (Rich PNRU Deep Forest Green + Gold Hairline Border) */}
      <header className="sticky top-0 z-30 h-16 bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 shadow-md shadow-emerald-950/15">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 md:gap-4 lg:gap-8">
          {/* Zone 1: Brand + University Crest */}
          <a
            href="#top"
            className="group flex items-center gap-2 sm:gap-3 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] rounded-lg"
          >
            <div className="relative h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-white/95 p-0.5 shadow-sm flex items-center justify-center shrink-0 ring-2 ring-[#D4A017]/75 transition-transform duration-500 ease-out group-hover:rotate-12 group-hover:scale-105">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full bg-[#F4CA56]/25 ring-1 ring-[#F4CA56]/60 motion-safe:animate-pulse"
              />
              <img
                src={PNRU_LOGO_PATH}
                alt={
                  isEn
                    ? 'Phranakhon Rajabhat University Emblem'
                    : 'ตราสัญลักษณ์มหาวิทยาลัยราชภัฏพระนคร'
                }
                className="relative h-8 w-8 sm:h-9 sm:w-9 object-contain transition-transform duration-500 ease-out group-hover:rotate-6"
                referrerPolicy="no-referrer"
              />
            </div>
            <span className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-white whitespace-nowrap">
              PNRU Lost &amp; Found
            </span>
          </a>

          {/* Zone 2: Clean Typography Nav Links */}
          <nav className="hidden md:flex items-center gap-3.5 lg:gap-6 text-xs lg:text-sm font-medium text-emerald-100">
            <a
              href="#board"
              className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#F6D365]/70"
            >
              {isEn ? 'Board' : 'กระดานแจ้งเรื่อง'}
            </a>
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#F6D365]/70 cursor-pointer"
            >
              {isEn ? 'How It Works' : 'วิธีใช้งาน'}
            </button>
            <button
              type="button"
              onClick={() => setIsAboutOpen(true)}
              className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#F6D365]/70 cursor-pointer"
            >
              {isEn ? 'About' : 'เกี่ยวกับระบบนี้'}
            </button>
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#F6D365]/70 cursor-pointer"
            >
              {isEn ? 'My Profile' : 'โปรไฟล์ของฉัน'}
            </button>
            <button
              type="button"
              onClick={() => setLang(isEn ? 'th' : 'en')}
              className="inline-flex items-center gap-1 hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#F6D365]/70 cursor-pointer"
              aria-label={isEn ? 'Switch language to Thai' : 'Switch language to English'}
            >
              <Globe className="w-3.5 h-3.5 text-[#F6D365] shrink-0" />
              <span>{isEn ? 'ไทย' : 'EN'}</span>
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#D4A017] hover:bg-[#C08E0E] text-[#09331F] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-md shadow-black/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isEn ? 'Report' : 'แจ้งเรื่อง'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* In-App Browser Helper Banner (shown only inside LINE, Facebook, IG, Google App, etc.) */}
        {browserEnv.isInApp && !dismissedInAppBanner && (
          <div className="rounded-2xl border border-[#D4A017]/50 bg-amber-50/95 px-4 py-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#0E4D31] leading-snug">
                {isEn
                  ? `Opened inside ${browserEnv.inAppName || 'an in-app browser'}`
                  : `กำลังเปิดผ่านเบราว์เซอร์ภายในแอป ${browserEnv.inAppName || ''}`}
              </p>
              <p className="text-xs text-stone-700 leading-relaxed [text-wrap:pretty]">
                {browserEnv.isIOS
                  ? isEn
                    ? 'For smooth Google Sign-In & photo uploads, tap the Share/Menu icon and choose "Open in Safari" (or copy the link below).'
                    : 'เพื่อให้เข้าสู่ระบบ Google และอัปโหลดรูปภาพได้สมบูรณ์ แนะนำให้แตะเมนู (⋯ หรือไอคอนเข็มทิศ/แชร์) แล้วเลือก "เปิดใน Safari" หรือคัดลอกลิงก์ไปเปิดใน Chrome/Safari'
                  : isEn
                    ? 'For the best experience and smooth Google Sign-In, open this page directly in Chrome or your default browser.'
                    : 'เพื่อให้เข้าสู่ระบบ Google และใช้งานทุกฟีเจอร์ได้ลื่นไหล แนะนำให้เปิดผ่านแอป Chrome หรือเบราว์เซอร์หลักของเครื่อง'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {externalBrowserUrl && (
                <a
                  href={externalBrowserUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {browserEnv.isIOS
                      ? isEn
                        ? 'Open in Safari'
                        : 'เปิดในเบราว์เซอร์'
                      : isEn
                        ? 'Open in Browser'
                        : 'เปิดในเบราว์เซอร์'}
                  </span>
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(getShareableCurrentUrl());
                  addToast(
                    ok ? 'success' : 'error',
                    ok
                      ? isEn
                        ? 'Link copied — paste in Chrome or Safari'
                        : 'คัดลอกลิงก์แล้ว — วางเปิดใน Chrome หรือ Safari ได้เลย'
                      : isEn
                        ? 'Could not copy link'
                        : 'ไม่สามารถคัดลอกลิงก์ได้'
                  );
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-emerald-900/20 bg-white hover:bg-emerald-50 text-[#0E4D31] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Copy Link' : 'คัดลอกลิงก์'}</span>
              </button>
              <button
                type="button"
                onClick={() => setDismissedInAppBanner(true)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-amber-100 hover:text-stone-800 cursor-pointer"
                aria-label={isEn ? 'Dismiss notice' : 'ปิดคำแนะนำ'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Hero & Live Campus Dashboard */}
        <section className="rounded-3xl overflow-hidden border border-emerald-900/15 bg-white shadow-[0_8px_28px_rgba(14,77,49,0.08)]">
          {/* Rich Emerald Hero Header */}
          <div className="bg-gradient-to-br from-[#0A3D26] via-[#0E5134] to-[#156944] px-5 py-5 sm:px-8 sm:py-8 text-white">
            {/* Dedicated Mobile Quick Navigation Strip (cleanly separated from subtitle) */}
            <div className="flex md:hidden items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-white/15">
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar text-xs font-semibold text-emerald-100">
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(true)}
                  className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer"
                >
                  {isEn ? 'Guide' : 'วิธีใช้งาน'}
                </button>
                <span aria-hidden="true" className="text-emerald-200/40 shrink-0">·</span>
                <button
                  type="button"
                  onClick={() => setIsAboutOpen(true)}
                  className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer"
                >
                  {isEn ? 'About' : 'เกี่ยวกับระบบนี้'}
                </button>
                <span aria-hidden="true" className="text-emerald-200/40 shrink-0">·</span>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(true)}
                  className="hover:text-[#F6D365] transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer"
                >
                  {isEn ? 'Profile' : 'โปรไฟล์ของฉัน'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLang(isEn ? 'th' : 'en')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 text-xs font-bold text-[#F6D365] hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={isEn ? 'Switch language to Thai' : 'Switch language to English'}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'ไทย' : 'EN'}</span>
              </button>
            </div>

            <div className="flex flex-col gap-5 w-full">
              <div className="space-y-3.5 w-full">
                <div className="w-full flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="text-xs sm:text-sm font-semibold text-[#F4CA56] tracking-wide flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
                    <span className="whitespace-nowrap">
                      {isEn ? 'Phranakhon Rajabhat University' : 'มหาวิทยาลัยราชภัฏพระนคร'}
                    </span>
                    <span aria-hidden="true" className="text-[#F4CA56]/60">·</span>
                    <span className="whitespace-nowrap">Smart Campus Self-Service</span>
                  </p>

                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white/12 border border-[#F4CA56]/45 text-[11px] sm:text-xs font-semibold text-white tracking-wide shadow-sm">
                    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                      <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80" />
                      <span className="motion-safe:animate-pulse relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                    </span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#F4CA56] shrink-0" />
                    <span className="whitespace-nowrap">Verified Smart Campus Platform</span>
                  </span>
                </div>

                <h1 className="w-full max-w-none text-2xl sm:text-3xl lg:text-[2.125rem] font-bold text-white leading-snug tracking-tight [text-wrap:wrap]">
                  {isEn ? (
                    <>Campus Lost &amp; Found Reporting Board</>
                  ) : (
                    <>ระบบแจ้งของหายและของเก็บได้ภายในมหาวิทยาลัย</>
                  )}
                </h1>

                <p className="w-full max-w-none text-sm sm:text-base text-emerald-100/90 leading-relaxed [text-wrap:wrap]">
                  {isEn ? (
                    <>
                      Sign in with <span className="whitespace-nowrap font-medium text-white">any Google email</span>{' '}
                      for AI auto-categorization, coordinate meetups via{' '}
                      <span className="whitespace-nowrap font-medium text-white">live chat</span>, and close
                      returned cases yourself with a{' '}
                      <span className="whitespace-nowrap font-medium text-white">4-digit PIN</span>.
                    </>
                  ) : (
                    <>
                      เข้าสู่ระบบด้วย <span className="whitespace-nowrap font-medium text-white">Google อีเมล</span>{' '}
                      ใดก็ได้ก่อนแจ้งเรื่องเพื่อให้{' '}
                      <span className="whitespace-nowrap font-medium text-white">AI</span>{' '}
                      ช่วยจัดหมวดหมู่อัตโนมัติ พร้อมแชทนัดรับและปิดเคสส่งคืนได้เองด้วยรหัส{' '}
                      <span className="whitespace-nowrap font-medium text-white">PIN 4 หลัก</span>{' '}
                      แบบเรียลไทม์
                    </>
                  )}
                </p>
              </div>

              {/* Utility & Auth Controls */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-0.5">
                {!authUser ? (
                  <button
                    type="button"
                    onClick={handleLogin}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-emerald-50 text-[#0E4D31] text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{isEn ? 'Sign In' : 'เข้าสู่ระบบ'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsProfileOpen(true)}
                      title={
                        isEn
                          ? 'Open private profile, tracking, chats & sign out'
                          : 'เปิดหน้าโปรไฟล์ ติดตามสถานะ แชท และออกจากระบบ'
                      }
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap max-w-full ${
                        isHostAdmin || isAdmin
                          ? 'bg-[#D4A017]/25 hover:bg-[#D4A017]/35 border-[#F4CA56]/60 text-[#FFF5D6]'
                          : 'bg-white/12 hover:bg-white/22 border-white/25 text-white'
                      }`}
                    >
                      {isHostAdmin ? (
                        <Crown className="w-4 h-4 text-[#F4CA56] shrink-0" />
                      ) : isAdmin ? (
                        <ShieldCheck className="w-4 h-4 text-[#F4CA56] shrink-0" />
                      ) : (
                        <UserCheck className="w-4 h-4 text-emerald-200 shrink-0" />
                      )}
                      <span className="truncate max-w-[130px] sm:max-w-[170px]">{authUser.email}</span>
                      <span aria-hidden="true" className="opacity-60">·</span>
                      <span>{isEn ? 'Profile' : 'โปรไฟล์'}</span>
                      {myLiveReportCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[11px] font-bold tabular-nums shrink-0">
                          {myLiveReportCount}
                        </span>
                      )}
                      {unreadChatThreads.length > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-[#D4A017] text-[#09331F] text-[11px] font-extrabold inline-flex items-center gap-1 tabular-nums shrink-0"
                          title={isEn ? 'Unread chats' : 'ข้อความแชทใหม่'}
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>{unreadChatThreads.length}</span>
                        </span>
                      )}
                      {!isAdmin && myAdminInvite?.status === 'pending' && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-[#D4A017] text-[#09331F] text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                          title={isEn ? 'Pending admin invite' : 'มีคำเชิญแอดมินรอตอบรับ'}
                        >
                          <ShieldCheck className="w-3 h-3" />
                        </span>
                      )}
                    </button>
                  </>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsAdminHubOpen(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D4A017] hover:bg-[#C08E0E] text-[#09331F] text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-black/15 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isHostAdmin ? (
                      <Crown className="w-4 h-4 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {isHostAdmin
                        ? isEn
                          ? 'Host Admin'
                          : 'แอดมินหลัก'
                        : isEn
                          ? 'Admin Hub'
                          : 'ระบบแอดมิน'}
                    </span>
                    {approvedAdmins.filter((a) => a.status === 'pending').length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#0A3D26] text-white text-[11px] font-bold tabular-nums">
                        {approvedAdmins.filter((a) => a.status === 'pending').length}
                      </span>
                    )}
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    disabled={isSeedingDemo}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-white/25 bg-white/12 hover:bg-white/22 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {isSeedingDemo ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Database className="w-4 h-4 text-[#F4CA56]" />
                    )}
                    <span>{isEn ? 'Load Demo' : 'โหลดข้อมูลตัวอย่าง'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSharePage}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Share' : 'แชร์ลิงก์เว็บ'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Real-Time Live Stats Bar */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-5 p-3.5 sm:p-6 bg-gradient-to-b from-[#F4F9F5] to-white">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'lost' ? 'all' : 'lost')}
              className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'lost'
                  ? 'bg-red-50 border-red-400 shadow-sm ring-2 ring-red-200'
                  : 'bg-white border-emerald-900/10 hover:border-red-300 hover:bg-red-50/40'
              }`}
            >
              <div className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-semibold text-red-700 mb-1 whitespace-nowrap">
                <AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{isEn ? 'Lost' : 'ของหาย'}</span>
              </div>
              <div className="text-xl sm:text-3xl font-bold text-stone-900 tabular-nums">
                <motion.span
                  key={`lost-${stats.lost}`}
                  initial={prefersReducedMotion ? false : { scale: 0.75, y: -5, opacity: 0.55 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 520, damping: 16, mass: 0.75 }
                  }
                  className="inline-block origin-bottom-left"
                >
                  {stats.lost}
                </motion.span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'found' ? 'all' : 'found')}
              className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'found'
                  ? 'bg-emerald-50 border-[#0E4D31] shadow-sm ring-2 ring-[#0E4D31]/20'
                  : 'bg-white border-emerald-900/10 hover:border-[#0E4D31]/50 hover:bg-emerald-50/50'
              }`}
            >
              <div className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-semibold text-[#0E4D31] mb-1 whitespace-nowrap">
                <PackageCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{isEn ? 'Found' : 'เก็บได้'}</span>
              </div>
              <div className="text-xl sm:text-3xl font-bold text-[#0E4D31] tabular-nums">
                <motion.span
                  key={`found-${stats.found}`}
                  initial={prefersReducedMotion ? false : { scale: 0.75, y: -5, opacity: 0.55 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 520, damping: 16, mass: 0.75 }
                  }
                  className="inline-block origin-bottom-left"
                >
                  {stats.found}
                </motion.span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'returned' ? 'all' : 'returned')}
              className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'returned'
                  ? 'bg-sky-50 border-sky-400 shadow-sm ring-2 ring-sky-200'
                  : 'bg-white border-emerald-900/10 hover:border-sky-300 hover:bg-sky-50/50'
              }`}
            >
              <div className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-semibold text-sky-700 mb-1 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{isEn ? 'Returned' : 'ส่งคืนแล้ว'}</span>
              </div>
              <div className="text-xl sm:text-3xl font-bold text-stone-900 tabular-nums">
                <motion.span
                  key={`returned-${stats.returned}`}
                  initial={prefersReducedMotion ? false : { scale: 0.75, y: -5, opacity: 0.55 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 520, damping: 16, mass: 0.75 }
                  }
                  className="inline-block origin-bottom-left"
                >
                  {stats.returned}
                </motion.span>
              </div>
            </button>
          </div>
        </section>

        {/* Search & Filter Controls */}
        <section id="board" className="bg-white/95 rounded-2xl border border-emerald-900/12 p-4 shadow-[0_2px_10px_rgba(14,77,49,0.05)] space-y-3.5">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0E4D31]/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEn
                    ? 'Search item name, details, or PNRU location...'
                    : 'ค้นหาชื่อสิ่งของ, รายละเอียด หรือสถานที่ใน มรภ.พระนคร...'
                }
                className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-[#F6FAF7] border border-emerald-900/15 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 cursor-pointer"
                  aria-label={isEn ? 'Clear search' : 'ล้างคำค้นหา'}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Status Segmented Tabs */}
            <div className="flex items-center gap-1 p-1 bg-[#E1EDE5] rounded-xl overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: 'all', label: isEn ? 'All' : 'ทั้งหมด', count: stats.total },
                  { id: 'lost', label: isEn ? 'Lost' : 'ของหาย', count: stats.lost },
                  { id: 'found', label: isEn ? 'Found' : 'เก็บได้', count: stats.found },
                  { id: 'returned', label: isEn ? 'Returned' : 'ส่งคืนแล้ว', count: stats.returned },
                ] as { id: StatusFilter; label: string; count: number }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    statusFilter === tab.id
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'text-[#0E4D31]/80 hover:text-[#0E4D31] hover:bg-white/60'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter + Click-to-Open Scrollable Faculty/Unit Picker */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 lg:flex-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all'
                    ? 'bg-[#0E4D31] text-white border-[#0E4D31] shadow-sm'
                    : 'bg-[#F4F8F5] text-[#0E4D31] border-emerald-900/15 hover:bg-[#E5F0E9]'
                }`}
              >
                {isEn ? 'All Categories' : 'ทุกหมวดหมู่'}
              </button>
              {ITEM_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-[#0E4D31] text-white border-[#0E4D31] shadow-sm'
                      : 'bg-[#F4F8F5] text-[#0E4D31] border-emerald-900/15 hover:bg-[#E5F0E9]'
                  }`}
                >
                  {getCategoryLabel(cat.id, lang)}
                </button>
              ))}
            </div>

            <div className="w-full lg:w-[340px] shrink-0">
              <FacultyLocationPicker
                mode="filter"
                value={locationFilter}
                onChange={setLocationFilter}
                options={PNRU_LOCATIONS}
                counts={locationCounts}
                activeCountOverride={activeLocationCount}
              />
            </div>
          </div>

          {/* Time Range Filter + Result Count & Reset */}
          <div className="pt-3 border-t border-emerald-900/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E4D31] whitespace-nowrap shrink-0">
                <Calendar className="w-3.5 h-3.5 text-[#C89214]" />
                <span>{isEn ? 'Timeframe:' : 'ช่วงเวลา:'}</span>
              </span>
              {(
                [
                  { id: 'all', label: isEn ? 'All Time' : 'ทุกช่วงเวลา', count: timeRangeCounts.all },
                  { id: 'today', label: isEn ? 'Today' : 'วันนี้', count: timeRangeCounts.today },
                  { id: 'week', label: isEn ? 'This Week' : 'สัปดาห์นี้', count: timeRangeCounts.week },
                  { id: 'month', label: isEn ? 'This Month' : 'เดือนนี้', count: timeRangeCounts.month },
                ] as { id: TimeRangeFilter; label: string; count: number }[]
              ).map((range) => (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => setTimeRangeFilter(range.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    timeRangeFilter === range.id
                      ? 'bg-[#0E4D31] text-white border-[#0E4D31] shadow-sm'
                      : 'bg-[#F6FAF7] text-stone-700 border-emerald-900/15 hover:bg-[#E5F0E9] hover:text-[#0E4D31]'
                  }`}
                >
                  {range.label} ({range.count})
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <span className="text-xs font-medium text-stone-500 tabular-nums whitespace-nowrap">
                {isEn
                  ? `Showing ${filteredItems.length} items`
                  : `แสดง ${filteredItems.length} รายการ`}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-600 hover:text-stone-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Clear Filters' : 'ล้างตัวกรอง'}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Lost & Found Grid (Max 6 items per page + Pagination) */}
        <section aria-live="polite" className="space-y-6">
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="bg-white rounded-2xl border border-stone-200 overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-stone-200" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 bg-stone-200 rounded w-1/3" />
                    <div className="h-5 bg-stone-200 rounded w-4/5" />
                    <div className="h-4 bg-stone-200 rounded w-1/2" />
                    <div className="h-10 bg-stone-200 rounded-xl w-full mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : firestoreError && items.length === 0 ? (
            <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-sm sm:text-base font-semibold text-stone-800">
                {firestoreError}
              </p>
              <button
                type="button"
                onClick={() => setRetrySubKey((k) => k + 1)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{isEn ? 'Reconnect' : 'เชื่อมต่อข้อมูลใหม่อีกครั้ง'}</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-8 sm:p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center mx-auto">
                <PackageCheck className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-lg font-bold text-stone-900">
                  {isEn
                    ? 'No lost or found reports yet'
                    : 'ยังไม่มีรายการแจ้งของหายหรือของเก็บได้ในระบบ'}
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {isEn ? (
                    <>
                      Sign in to post a new item, or load demo data to try out all features (Demo PIN:{' '}
                      <span className="font-mono font-bold">1234</span>).
                    </>
                  ) : (
                    <>
                      เข้าสู่ระบบแล้วเริ่มต้นแจ้งเรื่องใหม่ หรือกดโหลดข้อมูลตัวอย่าง (Demo) เพื่อทดลองใช้งานได้ทันที (PIN ตัวอย่าง:{' '}
                      <span className="font-mono font-bold">1234</span>)
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(true)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isEn ? 'Create First Report' : 'แจ้งเรื่องแรก'}</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    disabled={isSeedingDemo}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#C89214] bg-[#C89214]/15 hover:bg-[#C89214]/25 text-[#7A5605] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSeedingDemo ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Database className="w-4 h-4" />
                    )}
                    <span>{isEn ? 'Load Demo Data' : 'โหลดข้อมูลตัวอย่าง (Demo)'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3">
              <p className="text-base font-semibold text-stone-800">
                {isEn
                  ? 'No items match your search or selected filters'
                  : 'ไม่พบรายการที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก'}
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                {isEn ? 'Show All Items' : 'แสดงรายการทั้งหมด'}
              </button>
            </div>
          ) : (
            <>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`page-${currentPage}-${statusFilter}-${categoryFilter}-${locationFilter}-${timeRangeFilter}`}
                  initial={false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.12 }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
                >
                  {paginatedItems.map((item, idx) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      index={idx}
                      isAdmin={isAdmin}
                      isOwner={Boolean(authUser?.uid && authUser.uid === item.authorUid)}
                      chatCount={chatCountsByItemId[item.id] || 0}
                      isHighlighted={highlightedItemId === item.id}
                      onCopyContact={handleCopyContact}
                      onShareItem={handleShareItem}
                      onOpenChat={handleOpenItemChat}
                      onPreviewImage={(url, title) => setLightboxImage({ url, title })}
                      onRequestPinAction={(targetItem, action) =>
                        setPinModalState({ item: targetItem, action })
                      }
                      onAdminEdit={(targetItem) => setAdminEditItem(targetItem)}
                      onAdminCloseCase={handleAdminCloseCase}
                      onAdminDelete={(targetItem) => setAdminDeleteConfirmItem(targetItem)}
                    />
                  ))}
                </motion.div>
              </AnimatePresence>

              {/* Pagination Controls (Shown whenever total filtered items exceed 6) */}
              {totalPages > 1 && (
                <div className="bg-white rounded-2xl border border-stone-200/90 px-4 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <p className="text-xs sm:text-sm text-stone-600 tabular-nums">
                    {isEn ? (
                      <>
                        Page <strong className="text-stone-900">{currentPage}</strong> of{' '}
                        <strong className="text-stone-900">{totalPages}</strong>
                      </>
                    ) : (
                      <>
                        หน้า <strong className="text-stone-900">{currentPage}</strong> จาก{' '}
                        <strong className="text-stone-900">{totalPages}</strong>
                      </>
                    )}
                  </p>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 text-stone-700 text-xs sm:text-sm font-medium inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>{isEn ? 'Prev' : 'ก่อนหน้า'}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => handlePageChange(pageNum)}
                          className={`min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                            currentPage === pageNum
                              ? 'bg-[#0E4D31] text-white shadow-sm'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                          }`}
                          aria-current={currentPage === pageNum ? 'page' : undefined}
                        >
                          {pageNum}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 text-stone-700 text-xs sm:text-sm font-medium inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>{isEn ? 'Next' : 'ถัดไป'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {/* Official PNRU Deep Green Footer */}
      <footer className="bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#0B4229] border-t-2 border-[#D4A017]/80 text-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4 text-center sm:text-left">
            <div className="h-13 w-13 rounded-full bg-white/95 p-1 shadow-sm flex items-center justify-center shrink-0 ring-2 ring-[#D4A017]/70">
              <img
                src={PNRU_LOGO_PATH}
                alt={
                  isEn
                    ? 'Phranakhon Rajabhat University Emblem'
                    : 'ตราสัญลักษณ์มหาวิทยาลัยราชภัฏพระนคร'
                }
                className="h-11 w-11 object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#F4CA56] flex flex-wrap items-center justify-center sm:justify-start gap-x-1.5 gap-y-0.5 leading-snug">
                <span className="whitespace-nowrap">PNRU Lost &amp; Found</span>
                <span aria-hidden="true" className="opacity-70">—</span>
                <span className="whitespace-nowrap">
                  {isEn ? 'Phranakhon Rajabhat University' : 'มหาวิทยาลัยราชภัฏพระนคร'}
                </span>
              </p>
              <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed [text-wrap:pretty]">
                {isEn ? (
                  <>
                    <span className="inline-block">
                      Developed by{' '}
                      <strong className="text-white whitespace-nowrap">Thitiwat Rattanamunee</strong>{' '}
                      &amp;{' '}
                      <strong className="text-white whitespace-nowrap">Naphatsawan Chaisorn</strong>
                    </span>
                    <span className="hidden md:inline mx-1.5" aria-hidden="true">·</span>
                    <br className="md:hidden" />
                    <span className="inline-block">
                      English Education, College of Teacher Education, PNRU
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-block">
                      พัฒนาระบบโดย{' '}
                      <strong className="text-white whitespace-nowrap">ฐิติวัฒน์ รัตนมุณี</strong>{' '}
                      และ{' '}
                      <strong className="text-white whitespace-nowrap">นภัสวรรณ ชัยสอน</strong>
                    </span>
                    <span className="hidden md:inline mx-1.5" aria-hidden="true">·</span>
                    <br className="md:hidden" />
                    <span className="inline-flex flex-wrap items-center justify-center sm:justify-start gap-x-1.5">
                      <span className="whitespace-nowrap">สาขาวิชาภาษาอังกฤษ</span>
                      <span className="whitespace-nowrap">วิทยาลัยการฝึกหัดครู</span>
                      <span className="whitespace-nowrap">มหาวิทยาลัยราชภัฏพระนคร</span>
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <p className="text-xs text-emerald-200/75 whitespace-nowrap shrink-0">
            Smart Campus Platform
          </p>
        </div>
      </footer>

      {/* Mobile Ergonomic Floating Action Button */}
      <button
        type="button"
        onClick={() => setIsReportModalOpen(true)}
        className="sm:hidden fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 z-40 h-14 px-5 rounded-full bg-[#0E4D31] hover:bg-[#0B3D27] active:scale-95 text-white border-2 border-[#D4A017]/70 font-semibold text-sm flex items-center gap-2 shadow-xl shadow-emerald-950/30 transition-transform cursor-pointer"
        aria-label={isEn ? 'Report lost or found item' : 'แจ้งเรื่องของหายหรือเก็บได้'}
      >
        <Plus className="w-5 h-5 text-[#F4CA56]" />
        <span>{isEn ? 'Report' : 'แจ้งเรื่อง'}</span>
      </button>

      {/* Report Modal (Sign-in Required) */}
      <ReportFormModal
        isOpen={isReportModalOpen}
        authUser={authUser}
        isSigningIn={false}
        onSignIn={handleLogin}
        onClose={() => setIsReportModalOpen(false)}
        onSuccess={(msg) => {
          playReportSuccessChime();
          addToast('success', msg);
        }}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Self-Service 4-Digit PIN Modal */}
      <PinActionModal
        item={pinModalState.item}
        action={pinModalState.action}
        onClose={() => setPinModalState({ item: null, action: null })}
        onSuccess={(msg) => {
          if (pinModalState.action === 'return') {
            playClaimSuccessChime();
          }
          addToast('success', msg);
        }}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Admin Close Case Modal */}
      <AdminCloseCaseModal
        item={adminCloseItem}
        onClose={() => setAdminCloseItem(null)}
        onSuccess={(msg) => {
          playClaimSuccessChime();
          addToast('success', msg);
        }}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Admin Edit & PIN Reset Modal */}
      <AdminEditModal
        item={adminEditItem}
        onClose={() => setAdminEditItem(null)}
        onSuccess={(msg) => addToast('success', msg)}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Unified Admin Hub Modal (Invite Admins, PIN Database, Usage Logs, Database Shortcuts) */}
      {isAdmin && (
        <AdminHubModal
          isOpen={isAdminHubOpen}
          isHostAdmin={isHostAdmin}
          currentAdminEmail={authUser?.email || ''}
          items={items}
          approvedAdmins={approvedAdmins}
          usageLogs={usageLogs}
          allChatThreads={allChatThreads}
          adminItemPins={adminItemPins}
          sheetConfig={sheetConfig}
          isSyncingSheet={isSyncingAdminSheet}
          syncPopupBlocked={syncPopupBlocked}
          demoCount={stats.demoCount}
          onSyncSheet={handleAdminSyncSheet}
          onDismissSyncPopupBlocked={() => setSyncPopupBlocked(false)}
          onLocalAdminAction={markLocalAdminAction}
          onClearDemo={handleAdminClearDemo}
          onClose={() => setIsAdminHubOpen(false)}
          onSuccess={(msg) => addToast('success', msg)}
          onError={(msg) => addToast('error', msg)}
        />
      )}

      {/* Admin Delete Confirmation Modal */}
      <AnimatePresence>
        {adminDeleteConfirmItem && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => !isAdminDeleting && setAdminDeleteConfirmItem(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 350, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-md w-full bg-white rounded-2xl border border-stone-200 p-5 shadow-2xl space-y-4"
            >
              <h3 className="text-base font-bold text-stone-900">
                {isEn ? 'Confirm Delete Post (Admin)' : 'ยืนยันการลบประกาศ (ผู้ดูแลระบบ)'}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                {isEn
                  ? `Permanently delete "${adminDeleteConfirmItem.title}" from the system?`
                  : `คุณต้องการลบประกาศ "${adminDeleteConfirmItem.title}" ออกจากระบบถาวรหรือไม่?`}
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAdminDeleteConfirmItem(null)}
                  disabled={isAdminDeleting}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'ยกเลิก'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAdminDelete}
                  disabled={isAdminDeleting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isAdminDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isEn ? 'Delete Permanently' : 'ยืนยันลบถาวร'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Screen Image Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxImage(null)}
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 350, damping: 28 }}
              className="relative max-w-4xl w-full flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="self-end mb-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label={isEn ? 'Close enlarged image' : 'ปิดภาพขยาย'}
              >
                <X className="w-6 h-6" />
              </button>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                referrerPolicy="no-referrer"
                className="max-h-[80dvh] w-auto rounded-2xl object-contain shadow-2xl"
              />
              <p className="mt-3 text-sm font-medium text-white/90 text-center">
                {lightboxImage.title}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Bar Modals: Usage Guide, About System, Private User Profile & Real-Time Handover Chat */}
      <GuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
      <AboutSystemModal isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />
      <UserProfileModal
        isOpen={isProfileOpen}
        authUser={authUser}
        isAdmin={isAdmin}
        isHostAdmin={isHostAdmin}
        isSigningIn={false}
        liveItems={items}
        userThreads={userThreads}
        onSignIn={handleLogin}
        onSignOut={handleLogout}
        onClose={() => setIsProfileOpen(false)}
        onOpenReportModal={() => setIsReportModalOpen(true)}
        onViewItemOnBoard={handleViewItemFromProfile}
        onOpenChatThread={handleOpenThreadFromProfile}
        onRequestPinAction={(targetItem, action) =>
          setPinModalState({ item: targetItem, action })
        }
        onAdminCloseCase={handleAdminCloseCase}
        onAdminDelete={(targetItem) => setAdminDeleteConfirmItem(targetItem)}
        myAdminInvite={myAdminInvite}
        isRespondingInvite={isRespondingInvite}
        onAcceptAdminInvite={handleAcceptAdminInvite}
        onDeclineAdminInvite={handleDeclineAdminInvite}
        onTestNotification={() => {
          requestBrowserNotificationPermission();
          addFloatingNotification({
            kind: 'chat',
            title: isEn ? 'Notification from System' : 'แจ้งเตือนจากระบบ',
            fromLabel: isEn ? 'From: PNRU Lost & Found' : 'จาก: PNRU Lost & Found',
            durationMs: 4500,
          });
        }}
      />
      <ChatModal
        isOpen={Boolean(chatModalState)}
        item={chatModalState?.item ?? null}
        initialThread={chatModalState?.thread ?? null}
        authUser={authUser}
        isSigningIn={false}
        userThreads={userThreads}
        onSignIn={handleLogin}
        onClose={() => setChatModalState(null)}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Sign In / Register Modal (Any Email + Google) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(msg) => addToast('success', msg)}
        onError={(msg) => addToast('error', msg)}
      />

      {/* Floating Auto-Dismissing Push Notifications (Source & Sender only, with audio chime) */}
      <FloatingNotifications
        notifications={floatingNotifications}
        onDismiss={dismissFloatingNotification}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
