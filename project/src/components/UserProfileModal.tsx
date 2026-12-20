import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { getCategoryLabel, getLocationLabel } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';
import { fetchMyItemPins, fetchMyLostFoundItems } from '../services/lostFoundService';
import { ApprovedAdminEmail, ChatThread, ItemStatus, LostFoundItem, UserItemPin } from '../types';
import { formatDateTimeThai, formatRelativeTimeThai } from '../utils/imageAndCrypto';

interface UserProfileModalProps {
  isOpen: boolean;
  authUser: User | null;
  isAdmin: boolean;
  isHostAdmin: boolean;
  isSigningIn: boolean;
  liveItems: LostFoundItem[];
  userThreads: ChatThread[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
  onOpenReportModal: () => void;
  onViewItemOnBoard: (itemId: string) => void;
  onOpenChatThread: (thread: ChatThread) => void;
  onRequestPinAction: (item: LostFoundItem, action: 'return' | 'delete') => void;
  onAdminCloseCase: (item: LostFoundItem) => void;
  onAdminDelete: (item: LostFoundItem) => void;
  myAdminInvite?: ApprovedAdminEmail | null;
  isRespondingInvite?: boolean;
  onAcceptAdminInvite?: () => void;
  onDeclineAdminInvite?: () => void;
  onTestNotification?: () => void;
}

type ProfileTab = 'tracking' | 'history' | 'chats';
type HistoryFilter = 'all' | ItemStatus;

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  authUser,
  isAdmin,
  isHostAdmin,
  isSigningIn,
  liveItems,
  userThreads,
  onSignIn,
  onSignOut,
  onClose,
  onOpenReportModal,
  onViewItemOnBoard,
  onOpenChatThread,
  onRequestPinAction,
  onAdminCloseCase,
  onAdminDelete,
  myAdminInvite,
  isRespondingInvite = false,
  onAcceptAdminInvite,
  onDeclineAdminInvite,
  onTestNotification,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ProfileTab>('tracking');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [fetchedItems, setFetchedItems] = useState<LostFoundItem[]>([]);
  const [myPins, setMyPins] = useState<Record<string, UserItemPin>>({});
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [avatarError, setAvatarError] = useState(false);

  const loadPersonalHistory = useCallback(async () => {
    if (!authUser?.uid) {
      setFetchedItems([]);
      setMyPins({});
      return;
    }
    setIsLoadingHistory(true);
    setLoadError('');
    try {
      const [data, pinsMap] = await Promise.all([
        fetchMyLostFoundItems(authUser.uid),
        fetchMyItemPins(authUser.uid),
      ]);
      setFetchedItems(data);
      setMyPins(pinsMap);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not load your private report history'
            : 'ไม่สามารถโหลดประวัติการแจ้งส่วนตัวได้'
      );
    } finally {
      setIsLoadingHistory(false);
    }
  }, [authUser?.uid, isEn]);

  const handleCopyPin = async (itemId: string, pinCode: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(pinCode);
        setCopiedPinId(itemId);
        setTimeout(() => setCopiedPinId((prev) => (prev === itemId ? null : prev)), 1800);
      }
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setAvatarError(false);
    if (authUser?.uid) {
      loadPersonalHistory();
    }
  }, [isOpen, authUser?.uid, loadPersonalHistory]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const myItems = useMemo(() => {
    if (!authUser?.uid) return [];
    const liveMyItems = liveItems.filter((item) => item.authorUid === authUser.uid);
    const mergedMap = new Map<string, LostFoundItem>();
    for (const item of fetchedItems) {
      mergedMap.set(item.id, item);
    }
    for (const item of liveMyItems) {
      mergedMap.set(item.id, item);
    }
    const liveIds = new Set(liveItems.map((i) => i.id));
    const oldestLiveTs =
      liveItems.length > 0
        ? Math.min(...liveItems.map((i) => i.createdAt?.getTime() ?? Date.now()))
        : 0;

    const merged = Array.from(mergedMap.values()).filter((item) => {
      const ts = item.createdAt?.getTime() ?? Date.now();
      if (ts >= oldestLiveTs && liveItems.length > 0 && !liveIds.has(item.id)) {
        return false;
      }
      return true;
    });

    merged.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    return merged;
  }, [authUser?.uid, fetchedItems, liveItems]);

  const personalStats = useMemo(() => {
    let lost = 0;
    let found = 0;
    let returned = 0;
    for (const item of myItems) {
      if (item.status === 'lost') lost++;
      else if (item.status === 'found') found++;
      else if (item.status === 'returned') returned++;
    }
    return {
      total: myItems.length,
      active: lost + found,
      lost,
      found,
      returned,
    };
  }, [myItems]);

  const unreadThreadIds = useMemo(() => {
    const ids = new Set<string>();
    if (!authUser?.uid) return ids;
    for (const thread of userThreads) {
      if (!thread.lastSenderUid || thread.lastSenderUid === authUser.uid) continue;
      const myLastRead =
        thread.ownerUid === authUser.uid
          ? thread.ownerLastReadAt
          : thread.participantLastReadAt;
      const updatedMs = thread.updatedAt?.getTime() ?? 0;
      if (!myLastRead || updatedMs > myLastRead.getTime()) {
        ids.add(thread.id);
      }
    }
    return ids;
  }, [userThreads, authUser?.uid]);

  const displayedItems = useMemo(() => {
    if (activeTab === 'tracking') {
      return myItems.filter((item) => item.status !== 'returned');
    }
    if (historyFilter === 'all') return myItems;
    return myItems.filter((item) => item.status === historyFilter);
  }, [myItems, activeTab, historyFilter]);

  const renderStatusMeta = (item: LostFoundItem) => {
    if (item.status === 'lost') {
      return {
        label: isEn ? 'Searching (Lost)' : 'กำลังประกาศตามหา (ของหาย)',
        badgeClass: 'bg-red-50 text-red-700 border-red-200',
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (item.status === 'found') {
      return {
        label: isEn ? 'Waiting for Owner (Found)' : 'กำลังรอเจ้าของมารับ (เก็บได้)',
        badgeClass: 'bg-emerald-50 text-[#0E4D31] border-emerald-200',
        icon: <PackageCheck className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    return {
      label: isEn ? 'Returned & Closed' : 'ส่งคืนสำเร็จแล้ว (ปิดเคส)',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
    };
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-profile-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-3xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-emerald-900/15 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {authUser?.photoURL && !avatarError ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="h-11 w-11 rounded-full object-cover ring-2 ring-[#D4A017]/80 bg-white shrink-0"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-full bg-white/15 ring-2 ring-[#D4A017]/70 flex items-center justify-center shrink-0">
                    {isHostAdmin ? (
                      <Crown className="w-5 h-5 text-[#F4CA56]" />
                    ) : isAdmin ? (
                      <ShieldCheck className="w-5 h-5 text-[#F4CA56]" />
                    ) : (
                      <UserCheck className="w-5 h-5 text-emerald-100" />
                    )}
                  </div>
                )}

                <div className="min-w-0">
                  <h2
                    id="user-profile-modal-title"
                    className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-1"
                  >
                    {authUser
                      ? authUser.displayName || (isEn ? 'My Profile' : 'โปรไฟล์ของฉัน')
                      : isEn
                        ? 'Private Profile & Report History'
                        : 'โปรไฟล์ส่วนตัวและประวัติการแจ้ง'}
                  </h2>
                  <p className="text-xs text-emerald-100/90 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                    {authUser ? (
                      <>
                        <span className="truncate max-w-[180px] sm:max-w-[260px]">
                          {authUser.email || ''}
                        </span>
                        <span aria-hidden="true" className="opacity-60">·</span>
                        <span className="whitespace-nowrap font-semibold text-[#F4CA56]">
                          {isHostAdmin
                            ? isEn
                              ? 'Host Admin'
                              : 'แอดมินหลัก'
                            : isAdmin
                              ? isEn
                                ? 'Admin'
                                : 'แอดมิน'
                              : isEn
                                ? 'Member'
                                : 'ผู้ใช้งานทั่วไป'}
                        </span>
                      </>
                    ) : isEn ? (
                      'Private tracking & report history'
                    ) : (
                      'ติดตามสถานะและประวัติการแจ้งแบบส่วนตัว'
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label={isEn ? 'Close profile' : 'ปิดหน้าต่างโปรไฟล์'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!authUser ? (
              <div className="p-6 sm:p-10 text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center mx-auto">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base sm:text-lg font-bold text-stone-900">
                    {isEn
                      ? 'Sign in to view your private profile'
                      : 'เข้าสู่ระบบเพื่อดูประวัติส่วนตัวของคุณ'}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {isEn
                      ? 'Track only the lost & found items you reported and manage your handover chats privately in one place.'
                      : 'ระบบจะรวบรวมเฉพาะรายการของหายและของเก็บได้ที่คุณเป็นผู้แจ้งไว้ในบัญชีนี้ เพื่อให้คุณติดตามสถานะและคุยแชทส่วนตัวได้อย่างสะดวก'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={isSigningIn}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {isEn ? 'Sign In with Google Email' : 'เข้าสู่ระบบด้วย Google อีเมล'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 cursor-pointer"
                  >
                    {isEn ? 'Close' : 'ปิดหน้าต่าง'}
                  </button>
                </div>
              </div>
            ) : (
              <>
              <div className="overflow-y-auto overscroll-contain p-4 sm:p-6 pb-6 space-y-5 flex-1">
                {/* Pending Admin Invitation (if floating alert already faded) */}
                {!isAdmin && myAdminInvite?.status === 'pending' && onAcceptAdminInvite && onDeclineAdminInvite && (
                  <div className="rounded-xl border border-[#D4A017]/60 bg-gradient-to-r from-[#FFF9E6] via-white to-[#F4F9F5] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ShieldCheck className="w-5 h-5 text-[#9E700B] shrink-0 mt-0.5" />
                      <div className="min-w-0 text-xs">
                        <p className="font-bold text-[#0E4D31]">
                          {isEn
                            ? 'Pending Admin Invitation'
                            : 'คุณได้รับคำเชิญให้เป็นแอดมินของระบบ'}
                        </p>
                        <p className="text-stone-600 truncate">
                          {isEn
                            ? `Invited by ${myAdminInvite.approvedByEmail}`
                            : `เชิญโดย ${myAdminInvite.approvedByEmail}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={onDeclineAdminInvite}
                        disabled={isRespondingInvite}
                        className="min-h-[36px] px-3 py-1 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {isEn ? 'Decline' : 'ปฏิเสธ'}
                      </button>
                      <button
                        type="button"
                        onClick={onAcceptAdminInvite}
                        disabled={isRespondingInvite}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {isRespondingInvite ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>{isEn ? 'Accept' : 'ยอมรับสิทธิ์'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Privacy Notice & Actions */}
                <div className="px-3.5 py-3 rounded-xl bg-[#F4F9F5] border border-emerald-900/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start sm:items-center gap-2 text-xs text-[#0E4D31] font-medium">
                    <Lock className="w-4 h-4 text-[#C89214] shrink-0 mt-0.5 sm:mt-0" />
                    <span className="leading-relaxed [text-wrap:pretty]">
                      {isEn
                        ? 'Private space: only reports and chats linked to your account appear here.'
                        : 'ข้อมูลในหน้านี้เป็นพื้นที่ส่วนตัว แสดงเฉพาะรายการที่คุณเป็นผู้แจ้งเท่านั้น'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                    {onTestNotification && (
                      <button
                        type="button"
                        onClick={onTestNotification}
                        className="min-h-[38px] px-3 py-1 rounded-lg border border-[#D4A017]/50 bg-[#FFF9E6] hover:bg-[#FFF2CC] text-[#7A5605] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Bell className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'Test Alert & Sound' : 'ทดสอบเสียงแจ้งเตือน'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={loadPersonalHistory}
                      disabled={isLoadingHistory}
                      className="min-h-[38px] px-3 py-1 rounded-lg border border-emerald-900/15 bg-white hover:bg-emerald-50 text-[#0E4D31] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${isLoadingHistory ? 'animate-spin' : ''}`}
                      />
                      <span>{isEn ? 'Refresh' : 'รีเฟรช'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenReportModal();
                      }}
                      className="min-h-[38px] px-3 py-1 rounded-lg bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'New Report' : 'แจ้งเรื่องใหม่'}</span>
                    </button>
                  </div>
                </div>

                {/* Personal KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 flex flex-col justify-between gap-1">
                    <span className="block text-[11px] sm:text-xs font-medium text-stone-500 whitespace-nowrap">
                      {isEn ? 'My Reports' : 'ทั้งหมดของฉัน'}
                    </span>
                    <span className="text-xl font-bold text-stone-900 tabular-nums">
                      {personalStats.total}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-red-50/70 border border-red-200/80 flex flex-col justify-between gap-1">
                    <span className="block text-[11px] sm:text-xs font-medium text-red-700 whitespace-nowrap">
                      {isEn ? 'Active Lost' : 'กำลังตามหา (หาย)'}
                    </span>
                    <span className="text-xl font-bold text-red-800 tabular-nums">
                      {personalStats.lost}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-col justify-between gap-1">
                    <span className="block text-[11px] sm:text-xs font-medium text-[#0E4D31] whitespace-nowrap">
                      {isEn ? 'Found / Holding' : 'รอส่งคืน (เก็บได้)'}
                    </span>
                    <span className="text-xl font-bold text-[#0E4D31] tabular-nums">
                      {personalStats.found}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 flex flex-col justify-between gap-1">
                    <span className="block text-[11px] sm:text-xs font-medium text-sky-700 whitespace-nowrap">
                      {isEn ? 'Returned' : 'ส่งคืนสำเร็จแล้ว'}
                    </span>
                    <span className="text-xl font-bold text-sky-900 tabular-nums">
                      {personalStats.returned}
                    </span>
                  </div>
                </div>

                {/* Tracking vs History vs My Chats Tabs */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1 p-1 bg-[#E1EDE5] rounded-xl overflow-x-auto no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setActiveTab('tracking')}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                          activeTab === 'tracking'
                            ? 'bg-[#0E4D31] text-white shadow-sm'
                            : 'text-[#0E4D31]/80 hover:text-[#0E4D31] hover:bg-white/60'
                        }`}
                      >
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>
                          {isEn
                            ? `Tracking (${personalStats.active})`
                            : `ติดตามสถานะ (${personalStats.active})`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                          activeTab === 'history'
                            ? 'bg-[#0E4D31] text-white shadow-sm'
                            : 'text-[#0E4D31]/80 hover:text-[#0E4D31] hover:bg-white/60'
                        }`}
                      >
                        <History className="w-4 h-4 shrink-0" />
                        <span>
                          {isEn
                            ? `History (${personalStats.total})`
                            : `ประวัติการแจ้ง (${personalStats.total})`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('chats')}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                          activeTab === 'chats'
                            ? 'bg-[#0E4D31] text-white shadow-sm'
                            : 'text-[#0E4D31]/80 hover:text-[#0E4D31] hover:bg-white/60'
                        }`}
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>
                          {isEn
                            ? `My Chats (${userThreads.length})`
                            : `แชทนัดรับของ (${userThreads.length})`}
                        </span>
                        {unreadThreadIds.size > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-red-500 text-white text-[10px] font-bold">
                            {unreadThreadIds.size}
                          </span>
                        )}
                      </button>
                    </div>

                    {activeTab === 'history' && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {(
                          [
                            { id: 'all', label: isEn ? 'All' : 'ทั้งหมด' },
                            { id: 'lost', label: isEn ? 'Lost' : 'ของหาย' },
                            { id: 'found', label: isEn ? 'Found' : 'เก็บได้' },
                            { id: 'returned', label: isEn ? 'Returned' : 'ส่งคืนแล้ว' },
                          ] as { id: HistoryFilter; label: string }[]
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setHistoryFilter(f.id)}
                            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              historyFilter === f.id
                                ? 'bg-[#0E4D31] text-white border-[#0E4D31]'
                                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {loadError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                      {loadError}
                    </div>
                  )}

                  {activeTab === 'chats' ? (
                    /* Private Handover Chat Threads List */
                    userThreads.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 text-center space-y-2">
                        <MessageCircle className="w-8 h-8 text-[#0E4D31]/50 mx-auto" />
                        <p className="text-sm font-bold text-stone-800">
                          {isEn ? 'No handover chats yet' : 'ยังไม่มีประวัติการแชทนัดส่งคืน'}
                        </p>
                        <p className="text-xs text-stone-500">
                          {isEn
                            ? 'Open any item on the board and tap "Chat / Arrange Return" to coordinate with the owner or finder.'
                            : 'กดปุ่ม "แชทนัดรับ-ส่งคืน" บนการ์ดสิ่งของเพื่อพูดคุยและนัดหมายจุดส่งคืนแบบเรียลไทม์'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {userThreads.map((thread) => {
                          const isPostOwner = thread.ownerUid === authUser.uid;
                          const isUnread = unreadThreadIds.has(thread.id);
                          const counterpart = isPostOwner
                            ? thread.participantName ||
                              thread.participantEmail ||
                              (isEn ? 'Responder' : 'ผู้ติดต่อ')
                            : thread.ownerEmail || (isEn ? 'Post Owner' : 'เจ้าของประกาศ');

                          return (
                            <button
                              key={thread.id}
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenChatThread(thread);
                              }}
                              className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                                isUnread
                                  ? 'border-[#0E4D31]/40 bg-[#EFF7F2] hover:bg-[#E4F2EA] shadow-sm'
                                  : 'border-emerald-900/15 bg-white hover:bg-[#F5FAF7]'
                              }`}
                            >
                              <div className="min-w-0 space-y-1 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  {isUnread && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500 text-white text-[10px] font-bold">
                                      {isEn ? 'New' : 'ข้อความใหม่'}
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 rounded-md border font-semibold ${
                                      thread.itemStatus === 'lost'
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : thread.itemStatus === 'found'
                                          ? 'bg-emerald-50 text-[#0E4D31] border-emerald-200'
                                          : 'bg-sky-50 text-sky-700 border-sky-200'
                                    }`}
                                  >
                                    {thread.itemStatus === 'lost'
                                      ? isEn
                                        ? 'Lost'
                                        : 'ของหาย'
                                      : thread.itemStatus === 'found'
                                        ? isEn
                                          ? 'Found'
                                          : 'เก็บได้'
                                        : isEn
                                          ? 'Returned'
                                          : 'ส่งคืนแล้ว'}
                                  </span>
                                  <span className="font-semibold text-[#0E4D31] truncate">
                                    {counterpart}
                                  </span>
                                </div>

                                <h4 className="text-sm font-bold text-stone-900 truncate">
                                  {thread.itemTitle}
                                </h4>
                                <p className="text-xs text-stone-600 truncate">
                                  {thread.lastSenderUid === authUser.uid
                                    ? isEn
                                      ? `You: ${thread.lastMessage}`
                                      : `คุณ: ${thread.lastMessage}`
                                    : thread.lastMessage}
                                </p>
                                {thread.meetupSpot && (
                                  <p className="text-xs text-[#9E700B] font-medium inline-flex items-center gap-1">
                                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{thread.meetupSpot}</span>
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-col items-end gap-1.5 shrink-0">
                                <span className="text-[11px] text-stone-400 tabular-nums">
                                  {formatRelativeTimeThai(thread.updatedAt, lang)}
                                </span>
                                <span className="px-2.5 py-1 rounded-lg bg-[#0E4D31] text-white text-xs font-semibold">
                                  {isEn ? 'Open Chat' : 'เปิดแชท'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : isLoadingHistory && myItems.length === 0 ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-500">
                      <Loader2 className="w-6 h-6 animate-spin text-[#0E4D31]" />
                      <span className="text-sm">
                        {isEn ? 'Loading your private history...' : 'กำลังโหลดข้อมูลส่วนตัวของคุณ...'}
                      </span>
                    </div>
                  ) : myItems.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center mx-auto">
                        <Package className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-stone-900">
                          {isEn
                            ? 'You have no lost & found reports yet'
                            : 'คุณยังไม่มีประวัติการแจ้งของหายหรือเก็บได้'}
                        </p>
                        <p className="text-xs text-stone-500">
                          {isEn
                            ? 'Any item you report with this account will appear here for live status tracking.'
                            : 'เมื่อคุณแจ้งเรื่องด้วยบัญชีนี้ รายการทั้งหมดจะมาแสดงให้ติดตามสถานะที่นี่โดยอัตโนมัติ'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenReportModal();
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isEn ? 'Create your first report' : 'แจ้งเรื่องแรกของคุณ'}</span>
                      </button>
                    </div>
                  ) : displayedItems.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-stone-200 bg-[#F7FAF8] text-center space-y-3">
                      <CheckCircle2 className="w-8 h-8 text-[#0E4D31] mx-auto" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-stone-900">
                          {activeTab === 'tracking'
                            ? isEn
                              ? 'No active cases right now'
                              : 'ไม่มีรายการที่กำลังรอติดตามในขณะนี้'
                            : isEn
                              ? 'No reports match this status'
                              : 'ไม่พบรายการในหมวดสถานะนี้'}
                        </p>
                        <p className="text-xs text-stone-500">
                          {activeTab === 'tracking'
                            ? isEn
                              ? 'All of your reported items have been returned and closed.'
                              : 'รายการทั้งหมดของคุณได้รับการส่งคืนหรือปิดเคสเรียบร้อยแล้ว'
                            : isEn
                              ? 'Try switching status filters.'
                              : 'ลองเปลี่ยนตัวกรองสถานะเพื่อดูรายการอื่น'}
                        </p>
                      </div>
                      {activeTab === 'tracking' && personalStats.returned > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('history')}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl border border-emerald-900/20 bg-white hover:bg-emerald-50 text-[#0E4D31] text-xs font-semibold cursor-pointer"
                        >
                          {isEn
                            ? `View returned history (${personalStats.returned})`
                            : `ดูประวัติที่ส่งคืนสำเร็จ (${personalStats.returned})`}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {displayedItems.map((item) => {
                        const statusMeta = renderStatusMeta(item);
                        const isReturned = item.status === 'returned';
                        return (
                          <div
                            key={item.id}
                            className={`rounded-2xl border p-4 transition-colors space-y-3 ${
                              isReturned
                                ? 'bg-[#F7FAF8] border-stone-200'
                                : 'bg-white border-emerald-900/15 shadow-sm'
                            }`}
                          >
                            <div className="flex items-start gap-3.5">
                              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden shrink-0 flex items-center justify-center">
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Package className="w-6 h-6 text-[#0E4D31]/40" />
                                )}
                              </div>

                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.icon}
                                    <span>{statusMeta.label}</span>
                                  </span>
                                  {item.isDemo && (
                                    <span className="text-[11px] font-medium text-[#9E700B]">
                                      {isEn ? 'Demo' : 'ข้อมูลตัวอย่าง'}
                                    </span>
                                  )}
                                </div>

                                <h4 className="text-sm sm:text-base font-bold text-stone-900 leading-snug line-clamp-1">
                                  {item.title}
                                </h4>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
                                  <span>{getCategoryLabel(item.category, lang)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 text-[#0E4D31] font-medium">
                                    <MapPin className="w-3.5 h-3.5 text-[#C89214] shrink-0" />
                                    <span className="truncate max-w-[210px] sm:max-w-xs">
                                      {getLocationLabel(item.location, lang)}
                                    </span>
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500 tabular-nums">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5 text-[#0E4D31]/70 shrink-0" />
                                    <span>
                                      {isEn ? 'Reported ' : 'แจ้งเมื่อ '}
                                      {formatDateTimeThai(item.createdAt, false, lang)} (
                                      {formatRelativeTimeThai(item.createdAt, lang)})
                                    </span>
                                  </span>
                                </div>

                                {myPins[item.id]?.pinCode && (
                                  <div className="pt-1 flex flex-wrap items-center gap-2">
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#C89214]/12 border border-[#C89214]/35 text-xs">
                                      <KeyRound className="w-3.5 h-3.5 text-[#9E700B] shrink-0" />
                                      <span className="font-semibold text-[#7A5605]">
                                        {isEn ? 'Saved PIN:' : 'รหัส PIN ที่ตั้งไว้:'}
                                      </span>
                                      <span className="font-mono font-bold tracking-[0.2em] text-stone-900">
                                        {revealedPinIds[item.id] ? myPins[item.id].pinCode : '••••'}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRevealedPinIds((prev) => ({
                                            ...prev,
                                            [item.id]: !prev[item.id],
                                          }))
                                        }
                                        className="ml-0.5 p-1 rounded-md text-[#7A5605] hover:bg-[#C89214]/20 cursor-pointer"
                                        aria-label={
                                          revealedPinIds[item.id]
                                            ? isEn
                                              ? 'Hide PIN'
                                              : 'ซ่อนรหัส PIN'
                                            : isEn
                                              ? 'Show PIN'
                                              : 'ดูรหัส PIN'
                                        }
                                      >
                                        {revealedPinIds[item.id] ? (
                                          <EyeOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <Eye className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                      {revealedPinIds[item.id] && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyPin(item.id, myPins[item.id].pinCode)
                                          }
                                          className="p-1 rounded-md text-[#0E4D31] hover:bg-[#0E4D31]/10 cursor-pointer"
                                          aria-label={isEn ? 'Copy PIN' : 'คัดลอก PIN'}
                                        >
                                          <Copy className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {copiedPinId === item.id && (
                                        <span className="text-[11px] font-semibold text-[#0E4D31]">
                                          {isEn ? 'Copied' : 'คัดลอกแล้ว'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* 3-Step Visual Status Progress Bar */}
                            <div className="pt-2.5 border-t border-stone-100">
                              <div className="grid grid-cols-3 gap-2 text-[11px] sm:text-xs">
                                <div className="flex flex-col sm:flex-row items-center text-center sm:text-left gap-1 sm:gap-1.5 text-[#0E4D31] font-semibold">
                                  <span className="w-5 h-5 rounded-full bg-[#0E4D31] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                    1
                                  </span>
                                  <span className="leading-tight">
                                    {isEn ? 'Reported' : 'รับแจ้งเรื่องแล้ว'}
                                  </span>
                                </div>
                                <div
                                  className={`flex flex-col sm:flex-row items-center text-center sm:text-left gap-1 sm:gap-1.5 font-semibold ${
                                    isReturned ? 'text-[#0E4D31]' : 'text-[#9E700B]'
                                  }`}
                                >
                                  <span
                                    className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                      isReturned
                                        ? 'bg-[#0E4D31] text-white'
                                        : 'bg-[#D4A017] text-[#09331F]'
                                    }`}
                                  >
                                    2
                                  </span>
                                  <span className="leading-tight">
                                    {item.type === 'lost'
                                      ? isEn
                                        ? 'Searching'
                                        : 'กำลังตามหา'
                                      : isEn
                                        ? 'Holding'
                                        : 'ประกาศรอรับคืน'}
                                  </span>
                                </div>
                                <div
                                  className={`flex flex-col sm:flex-row items-center text-center sm:text-left gap-1 sm:gap-1.5 font-semibold ${
                                    isReturned ? 'text-sky-700' : 'text-stone-400'
                                  }`}
                                >
                                  <span
                                    className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                      isReturned
                                        ? 'bg-sky-600 text-white'
                                        : 'bg-stone-200 text-stone-500'
                                    }`}
                                  >
                                    3
                                  </span>
                                  <span className="leading-tight">
                                    {isEn ? 'Returned' : 'ส่งคืนสำเร็จ'}
                                  </span>
                                </div>
                              </div>

                              {isReturned && (
                                <div className="mt-2 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200/80 text-xs text-sky-900 space-y-0.5">
                                  <p className="font-semibold">
                                    {isEn ? 'Closed on ' : 'ปิดเคสเมื่อ '}
                                    {formatDateTimeThai(item.updatedAt, false, lang)}
                                  </p>
                                  {item.returnNote && (
                                    <p className="text-sky-800">
                                      {isEn ? 'Note: ' : 'หมายเหตุ: '}
                                      {item.returnNote}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Quick Actions */}
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => onViewItemOnBoard(item.id)}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{isEn ? 'View on Board' : 'ดูบนกระดาน'}</span>
                              </button>

                              {!isReturned && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    if (isAdmin) {
                                      onAdminCloseCase(item);
                                    } else {
                                      onRequestPinAction(item, 'return');
                                    }
                                  }}
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#0E4D31] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>
                                    {isAdmin
                                      ? isEn
                                        ? 'Close Case'
                                        : 'ปิดเคสส่งคืน'
                                      : isEn
                                        ? 'Close (PIN)'
                                        : 'ปิดเคส (ใช้ PIN)'}
                                  </span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  if (isAdmin) {
                                    onAdminDelete(item);
                                  } else {
                                    onRequestPinAction(item, 'delete');
                                  }
                                }}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isEn ? 'Delete' : 'ลบโพสต์'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Profile Footer with Sign Out */}
              <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#F7FAF8] border-t border-emerald-900/12 flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await onSignOut();
                    onClose();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-red-200 bg-red-50/80 hover:bg-red-100 text-red-700 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Sign Out' : 'ออกจากระบบ'}</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isEn ? 'Close' : 'ปิดหน้าต่าง'}
                </button>
              </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
