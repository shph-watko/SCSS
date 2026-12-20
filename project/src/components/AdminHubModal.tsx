import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Crown,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HardDrive,
  KeyRound,
  Loader2,
  MailPlus,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../constants';
import { HOST_ADMIN_EMAIL } from '../firebase';
import {
  declineAdminInvite,
  inviteAdminByEmail,
  revokeApprovedAdmin,
} from '../services/adminService';
import { subscribeToThreadMessages } from '../services/chatService';
import { adminResetItemPin } from '../services/lostFoundService';
import {
  ApprovedAdminEmail,
  ChatMessage,
  ChatThread,
  GoogleSheetConfig,
  LostFoundItem,
  UserItemPin,
  UserUsageRecord,
} from '../types';
import { formatDateTimeThai, formatRelativeTimeThai } from '../utils/imageAndCrypto';

type AdminTab = 'admins' | 'pin' | 'usage' | 'chats' | 'sheet';

interface AdminHubModalProps {
  isOpen: boolean;
  initialTab?: AdminTab;
  isHostAdmin: boolean;
  currentAdminEmail?: string;
  items: LostFoundItem[];
  approvedAdmins: ApprovedAdminEmail[];
  usageLogs: UserUsageRecord[];
  allChatThreads: ChatThread[];
  adminItemPins: Record<string, UserItemPin>;
  sheetConfig: GoogleSheetConfig | null;
  isSyncingSheet: boolean;
  syncPopupBlocked?: boolean;
  demoCount: number;
  onSyncSheet: () => Promise<void>;
  onDismissSyncPopupBlocked?: () => void;
  onLocalAdminAction?: (email: string) => void;
  onClearDemo: () => Promise<void>;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const AdminHubModal: React.FC<AdminHubModalProps> = ({
  isOpen,
  initialTab = 'admins',
  isHostAdmin,
  currentAdminEmail = '',
  items,
  approvedAdmins,
  usageLogs,
  allChatThreads,
  adminItemPins,
  sheetConfig,
  isSyncingSheet,
  syncPopupBlocked = false,
  demoCount,
  onSyncSheet,
  onDismissSyncPopupBlocked,
  onLocalAdminAction,
  onClearDemo,
  onClose,
  onSuccess,
  onError,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    } else {
      setSelectedChatThreadId(null);
    }
  }, [isOpen, initialTab]);

  // Invite / Manage Admins state (Available to all active Admins)
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [isAddingAdmin, setIsAddingAdmin] = useState(false);
  const [busyAdminId, setBusyAdminId] = useState<string | null>(null);
  const [adminError, setAdminError] = useState('');

  // Reset User PIN state
  const [itemSearch, setItemSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [newPin, setNewPin] = useState('');
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [pinMessage, setPinMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Usage Logs filter
  const [usageSearch, setUsageSearch] = useState('');

  // Admin Chat Audit state
  const [chatSearch, setChatSearch] = useState('');
  const [selectedChatThreadId, setSelectedChatThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ChatMessage[]>([]);
  const [isLoadingThreadMsgs, setIsLoadingThreadMsgs] = useState(false);

  // Sheet & Drive sync confirmation + Demo cleanup
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);
  const [isClearingDemo, setIsClearingDemo] = useState(false);

  React.useEffect(() => {
    if (!isOpen || activeTab !== 'chats' || !selectedChatThreadId) {
      setThreadMessages([]);
      setIsLoadingThreadMsgs(false);
      return;
    }
    setIsLoadingThreadMsgs(true);
    const unsub = subscribeToThreadMessages(
      selectedChatThreadId,
      (msgs) => {
        setThreadMessages(msgs);
        setIsLoadingThreadMsgs(false);
      },
      () => {
        setIsLoadingThreadMsgs(false);
      }
    );
    return unsub;
  }, [isOpen, activeTab, selectedChatThreadId]);

  const pendingInvites = useMemo(
    () => approvedAdmins.filter((a) => a.status === 'pending'),
    [approvedAdmins]
  );

  const acceptedAdmins = useMemo(
    () => approvedAdmins.filter((a) => a.status !== 'pending'),
    [approvedAdmins]
  );

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.contact.toLowerCase().includes(q) ||
        (item.authorEmail || '').toLowerCase().includes(q)
    );
  }, [items, itemSearch]);

  const filteredUsageLogs = useMemo(() => {
    const q = usageSearch.trim().toLowerCase();
    if (!q) return usageLogs;
    return usageLogs.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.lastUserAgent || '').toLowerCase().includes(q)
    );
  }, [usageLogs, usageSearch]);

  const filteredChatThreads = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return allChatThreads;
    return allChatThreads.filter(
      (t) =>
        t.itemTitle.toLowerCase().includes(q) ||
        (t.ownerEmail || '').toLowerCase().includes(q) ||
        (t.participantEmail || '').toLowerCase().includes(q) ||
        (t.participantName || '').toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q) ||
        (t.meetupSpot || '').toLowerCase().includes(q)
    );
  }, [allChatThreads, chatSearch]);

  const selectedChatThread = useMemo(() => {
    if (!selectedChatThreadId) return null;
    return allChatThreads.find((t) => t.id === selectedChatThreadId) || null;
  }, [allChatThreads, selectedChatThreadId]);

  const totalLoginCount = useMemo(
    () => usageLogs.reduce((acc, u) => acc + (u.loginCount || 0), 0),
    [usageLogs]
  );

  const activeSelectedItemId = selectedItemId || filteredItems[0]?.id || '';
  const selectedSavedPin = activeSelectedItemId ? adminItemPins[activeSelectedItemId] : undefined;

  const handleInviteAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    if (!newEmail.trim()) {
      setAdminError('กรุณากรอกอีเมล Google ที่ต้องการเชิญเป็นแอดมิน');
      return;
    }

    setIsAddingAdmin(true);
    try {
      const target = newEmail.trim().toLowerCase();
      if (approvedAdmins.some((a) => a.email.toLowerCase() === target && a.status === 'pending')) {
        onLocalAdminAction?.(target);
      }
      await inviteAdminByEmail(newEmail, newDisplayName);
      onSuccess(
        `ส่งคำเชิญแอดมินให้ ${target} แล้ว (รอผู้ถูกเชิญกดยอมรับเมื่อเข้าสู่ระบบ)`
      );
      setNewEmail('');
      setNewDisplayName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถส่งคำเชิญแอดมินได้';
      setAdminError(msg);
      onError(msg);
    } finally {
      setIsAddingAdmin(false);
    }
  };

  const handleCancelInvite = async (admin: ApprovedAdminEmail) => {
    setBusyAdminId(admin.email);
    setAdminError('');
    try {
      onLocalAdminAction?.(admin.email);
      await declineAdminInvite(admin.email);
      onSuccess(`ยกเลิกคำเชิญแอดมินของ ${admin.email} แล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถยกเลิกคำเชิญได้';
      setAdminError(msg);
      onError(msg);
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleRevokeAdmin = async (admin: ApprovedAdminEmail) => {
    setBusyAdminId(admin.email);
    setAdminError('');
    try {
      onLocalAdminAction?.(admin.email);
      await revokeApprovedAdmin(admin.email);
      onSuccess(`ถอดถอนสิทธิ์แอดมินของ ${admin.email} แล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถถอดถอนสิทธิ์ได้';
      setAdminError(msg);
      onError(msg);
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleResetUserPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMessage(null);

    const targetId = selectedItemId || filteredItems[0]?.id || '';
    if (!targetId) {
      setPinMessage({ type: 'error', text: 'กรุณาเลือกรายการที่ต้องการเปลี่ยนรหัส PIN' });
      return;
    }
    if (!/^\d{4}$/.test(newPin.trim())) {
      setPinMessage({ type: 'error', text: 'กรุณากรอกรหัส PIN ใหม่เป็นตัวเลข 4 หลัก' });
      return;
    }

    const targetItem = items.find((i) => i.id === targetId);
    setIsResettingPin(true);
    try {
      await adminResetItemPin(targetId, newPin.trim(), {
        title: targetItem?.title,
        authorUid: targetItem?.authorUid,
        authorEmail: targetItem?.authorEmail,
      });
      const successText = `เปลี่ยนรหัส PIN ของ "${targetItem?.title || targetId}" เป็น ${newPin.trim()} แล้ว`;
      setPinMessage({ type: 'success', text: successText });
      onSuccess(successText);
      setNewPin('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนรหัส PIN ได้';
      setPinMessage({ type: 'error', text: msg });
      onError(msg);
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleClearDemoClick = async () => {
    setIsClearingDemo(true);
    try {
      await onClearDemo();
    } finally {
      setIsClearingDemo(false);
    }
  };

  const handleConfirmedSync = async () => {
    setConfirmSyncOpen(false);
    await onSyncSheet();
  };

  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-900/15 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#0A3D26] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white shrink-0">
              <div className="flex items-center gap-2.5">
                {isHostAdmin ? (
                  <Crown className="w-5 h-5 text-[#F4CA56] shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#F4CA56] shrink-0" />
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white leading-snug">
                    {isHostAdmin ? 'ระบบแอดมินหลัก' : 'ศูนย์จัดการแอดมิน'}
                  </h3>
                  <p className="text-xs text-emerald-100/90 flex flex-wrap items-center gap-x-1 leading-snug">
                    <span className="whitespace-nowrap">แอดมินหลัก:</span>
                    <span className="break-all">{HOST_ADMIN_EMAIL}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="px-5 pt-3 pb-2 border-b border-stone-100 bg-stone-50/70 shrink-0">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('admins')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'admins'
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>เพิ่มแอดมิน</span>
                  {pendingInvites.length > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                        activeTab === 'admins'
                          ? 'bg-[#C89214] text-white'
                          : 'bg-[#9E700B] text-white'
                      }`}
                    >
                      {pendingInvites.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('pin')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'pin'
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>รหัส PIN ผู้ใช้งาน</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('usage')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'usage'
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Activity className="w-4 h-4 shrink-0" />
                  <span>ประวัติการเข้าใช้ ({usageLogs.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('chats')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'chats'
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>แชทผู้ใช้งาน ({allChatThreads.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('sheet')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'sheet'
                      ? 'bg-[#0E4D31] text-white shadow-sm'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Database className="w-4 h-4 shrink-0" />
                  <span>ฐานข้อมูล</span>
                </button>
              </div>
            </div>

            {/* Tab Body */}
            <div className="overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 flex-1">
              {/* TAB 1: Invite / Manage Admins */}
              {activeTab === 'admins' && (
                <div className="space-y-5">
                  {adminError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                      {adminError}
                    </div>
                  )}

                  <form
                    onSubmit={handleInviteAdminEmail}
                    noValidate
                    className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0E4D31]">
                        <MailPlus className="w-4 h-4 text-[#C89214]" />
                        <span>เชิญและเพิ่มแอดมินด้วยอีเมล Google</span>
                      </div>
                      <p className="text-xs text-stone-600 leading-relaxed">
                        กรอกอีเมล Google ของผู้ที่ต้องการเพิ่มเป็นแอดมิน เมื่อผู้ถูกเชิญเข้าสู่ระบบจะเห็นปุ่มให้กด{' '}
                        <strong className="text-[#0E4D31]">&ldquo;ยอมรับสิทธิ์แอดมิน&rdquo;</strong>{' '}
                        ด้วยตนเองจึงจะเปิดใช้งานสิทธิ์แอดมินได้
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="อีเมล เช่น name@gmail.com หรือ @pnru.ac.th"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={newDisplayName}
                        onChange={(e) => setNewDisplayName(e.target.value)}
                        placeholder="ชื่อ/ตำแหน่ง (ไม่บังคับ)"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isAddingAdmin}
                      className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {isAddingAdmin ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserCheck className="w-4 h-4" />
                      )}
                      <span>ส่งคำเชิญเป็นแอดมิน</span>
                    </button>
                  </form>

                  {/* Pending Invitations Waiting for User Acceptance */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs sm:text-sm font-bold text-stone-800">
                      คำเชิญแอดมินที่รอผู้ถูกเชิญกดยอมรับ ({pendingInvites.length})
                    </h4>
                    {pendingInvites.length === 0 ? (
                      <p className="text-xs text-stone-500 p-3.5 rounded-xl border border-dashed border-stone-200 text-center">
                        ไม่มีคำเชิญที่รอกดยอมรับในขณะนี้
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {pendingInvites.map((invite) => {
                          const canCancel =
                            isHostAdmin ||
                            invite.approvedByEmail.toLowerCase() ===
                              currentAdminEmail.toLowerCase();
                          return (
                            <div
                              key={invite.email}
                              className="p-3.5 rounded-xl border border-[#C89214]/40 bg-[#C89214]/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-stone-900 truncate">
                                    {invite.email}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    <span>รอกดยอมรับ</span>
                                  </span>
                                </div>
                                <p className="text-xs text-stone-500 truncate">
                                  {invite.displayName ? `${invite.displayName} · ` : ''}
                                  เชิญโดย {invite.approvedByEmail} (
                                  {formatRelativeTimeThai(invite.createdAt)})
                                </p>
                              </div>
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelInvite(invite)}
                                  disabled={busyAdminId === invite.email}
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                                >
                                  {busyAdminId === invite.email ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <X className="w-3.5 h-3.5" />
                                  )}
                                  <span>ยกเลิกคำเชิญ</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Active Accepted Admins */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs sm:text-sm font-bold text-stone-800">
                      รายชื่อแอดมินที่เปิดใช้งานแล้ว ({acceptedAdmins.length + 1})
                    </h4>
                    <div className="space-y-2">
                      <div className="p-3.5 rounded-xl border border-[#0E4D31]/25 bg-[#0E4D31]/5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-[#0E4D31]">
                            <Crown className="w-4 h-4 text-[#C89214] shrink-0" />
                            <span className="truncate">{HOST_ADMIN_EMAIL}</span>
                          </div>
                          <p className="text-xs text-stone-600 mt-0.5">
                            แอดมินหลัก · ควบคุมระบบทั้งหมดและดูแลทีมแอดมิน
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#0E4D31] text-white text-[11px] font-semibold shrink-0">
                          แอดมินหลัก
                        </span>
                      </div>

                      {acceptedAdmins.map((admin) => (
                        <div
                          key={admin.email}
                          className="p-3.5 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-stone-900">
                              <ShieldCheck className="w-4 h-4 text-[#0E4D31] shrink-0" />
                              <span className="truncate">{admin.email}</span>
                            </div>
                            <p className="text-xs text-stone-500 mt-0.5 truncate">
                              {admin.displayName ? `${admin.displayName} · ` : ''}
                              เชิญโดย {admin.approvedByEmail} · ตอบรับแล้ว (
                              {formatRelativeTimeThai(admin.acceptedAt || admin.createdAt)})
                            </p>
                          </div>
                          {isHostAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRevokeAdmin(admin)}
                              disabled={busyAdminId === admin.email}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {busyAdminId === admin.email ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span>ถอดถอน</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: View & Change User Device/Post 4-Digit PIN */}
              {activeTab === 'pin' && (
                <form onSubmit={handleResetUserPin} noValidate className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#C89214]/10 border border-[#C89214]/35 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#7A5605] leading-snug">
                      <KeyRound className="w-4 h-4 shrink-0" />
                      <span>
                        ฐานข้อมูลรหัส <span className="whitespace-nowrap">PIN 4 หลัก</span> ที่ผู้ใช้ตั้งไว้
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed [text-wrap:pretty]">
                      ตรวจสอบรหัส <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>ที่บันทึกไว้ของแต่ละรายการ หรือกำหนดรหัสใหม่ให้เจ้าของอุปกรณ์ได้ทันที
                    </p>
                  </div>

                  {pinMessage && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-medium ${
                        pinMessage.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-[#0E4D31]'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {pinMessage.text}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      ค้นหารายการ (ชื่อสิ่งของ, สถานที่, อีเมลผู้แจ้ง)
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={itemSearch}
                        onChange={(e) => setItemSearch(e.target.value)}
                        placeholder="พิมพ์ชื่อสิ่งของหรืออีเมลเพื่อค้นหา..."
                        className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      เลือกรายการ ({filteredItems.length} รายการ)
                    </label>
                    {filteredItems.length === 0 ? (
                      <p className="text-xs text-stone-500 p-4 rounded-xl border border-dashed border-stone-200 text-center">
                        ไม่พบรายการที่ตรงกับคำค้นหา
                      </p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-100">
                        {filteredItems.map((item) => {
                          const isSelected = activeSelectedItemId === item.id;
                          const savedPin = adminItemPins[item.id]?.pinCode;
                          const isShown = Boolean(revealedPinIds[item.id]);
                          return (
                            <div
                              key={item.id}
                              onClick={() => setSelectedItemId(item.id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedItemId(item.id);
                                }
                              }}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                isSelected ? 'bg-[#0E4D31]/8' : 'hover:bg-stone-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-stone-900 truncate">
                                  {item.title}
                                </p>
                                <p className="text-xs text-stone-500 truncate">
                                  {CATEGORY_LABELS[item.category]} · {item.location}
                                  {item.authorEmail ? ` · ${item.authorEmail}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {savedPin ? (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#C89214]/15 border border-[#C89214]/35 text-xs font-mono font-bold text-[#7A5605]"
                                  >
                                    <span>{isShown ? savedPin : '••••'}</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRevealedPinIds((prev) => ({
                                          ...prev,
                                          [item.id]: !prev[item.id],
                                        }));
                                      }}
                                      className="p-0.5 rounded hover:bg-[#C89214]/20 cursor-pointer"
                                      aria-label={isShown ? 'ซ่อนรหัส PIN' : 'ดูรหัส PIN'}
                                    >
                                      {isShown ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-stone-400">ไม่มี PIN เดิม</span>
                                )}
                                {isSelected && (
                                  <span className="px-2 py-0.5 rounded-md bg-[#0E4D31] text-white text-[11px] font-semibold">
                                    เลือกอยู่
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {selectedSavedPin?.pinCode && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2 text-xs">
                      <span className="text-stone-600 font-medium">
                        รหัส PIN ที่บันทึกไว้ของรายการที่เลือก:
                      </span>
                      <span className="font-mono font-bold text-sm tracking-[0.2em] text-[#0E4D31]">
                        {selectedSavedPin.pinCode}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 pt-1">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                        รหัส PIN 4 หลักใหม่
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="กรอกเลข 4 หลัก เช่น 5678"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-300 bg-white font-mono text-base tracking-[0.35em] text-center focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isResettingPin || filteredItems.length === 0 || newPin.length !== 4}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {isResettingPin ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <KeyRound className="w-4 h-4" />
                      )}
                      <span>บันทึกรหัส PIN ใหม่</span>
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 3: User Sign-In & Usage Logs */}
              {activeTab === 'usage' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F4F9F5] border border-emerald-900/15">
                      <p className="text-xs text-stone-600 font-medium">จำนวนผู้เข้าใช้งานทั้งหมด</p>
                      <p className="text-2xl font-bold text-[#0E4D31] tabular-nums mt-0.5">
                        {usageLogs.length} <span className="text-xs font-medium text-stone-500">บัญชี</span>
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#C89214]/10 border border-[#C89214]/30">
                      <p className="text-xs text-[#7A5605] font-medium">จำนวนครั้งการเข้าใช้สะสม</p>
                      <p className="text-2xl font-bold text-[#7A5605] tabular-nums mt-0.5">
                        {totalLoginCount} <span className="text-xs font-medium text-stone-600">ครั้ง</span>
                      </p>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={usageSearch}
                      onChange={(e) => setUsageSearch(e.target.value)}
                      placeholder="ค้นหาด้วยอีเมล Google, ชื่อผู้ใช้ หรืออุปกรณ์..."
                      className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                    />
                  </div>

                  {filteredUsageLogs.length === 0 ? (
                    <p className="text-xs text-stone-500 p-6 rounded-xl border border-dashed border-stone-200 text-center">
                      ยังไม่มีประวัติการเข้าสู่ระบบในฐานข้อมูล
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {filteredUsageLogs.map((record) => (
                        <div
                          key={record.uid}
                          className="p-3.5 rounded-xl border border-stone-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {record.photoURL ? (
                              <img
                                src={record.photoURL}
                                alt={record.displayName || record.email}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-full object-cover border border-stone-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center text-xs font-bold shrink-0">
                                {(record.displayName || record.email || 'U').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-stone-900 truncate">
                                {record.displayName || record.email}
                              </p>
                              <p className="text-xs text-stone-600 truncate">{record.email}</p>
                              <p className="text-[11px] text-stone-400 truncate mt-0.5">
                                {record.lastUserAgent || 'Google Email'} · ครั้งแรก{' '}
                                {formatDateTimeThai(record.firstLoginAt, false, 'th')}
                              </p>
                            </div>
                          </div>
                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[#0E4D31] text-xs font-bold tabular-nums">
                              เข้าใช้ {record.loginCount} ครั้ง
                            </span>
                            <span className="text-[11px] text-stone-500 tabular-nums">
                              ล่าสุด {formatRelativeTimeThai(record.lastLoginAt, 'th')}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Admin Chat Audit (Inspect All User Conversations & Participants) */}
              {activeTab === 'chats' && (
                <div className="space-y-4">
                  {selectedChatThread ? (
                    /* Selected Conversation Message Viewer */
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200">
                        <button
                          type="button"
                          onClick={() => setSelectedChatThreadId(null)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-[#0E4D31] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>กลับไปหน้ารายการแชททั้งหมด</span>
                        </button>
                        <span className="text-[11px] font-medium text-stone-500 tabular-nums">
                          อัปเดตล่าสุด {formatDateTimeThai(selectedChatThread.updatedAt, false, 'th')}
                        </span>
                      </div>

                      {/* Conversation Participants Banner */}
                      <div className="p-3.5 rounded-2xl bg-[#F4F9F5] border border-emerald-900/15 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#0E4D31]">
                            {selectedChatThread.itemTitle}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                              selectedChatThread.itemStatus === 'lost'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : selectedChatThread.itemStatus === 'found'
                                  ? 'bg-emerald-50 text-[#0E4D31] border-emerald-200'
                                  : 'bg-sky-50 text-sky-700 border-sky-200'
                            }`}
                          >
                            {selectedChatThread.itemStatus === 'lost'
                              ? 'ของหาย'
                              : selectedChatThread.itemStatus === 'found'
                                ? 'เก็บได้'
                                : 'ส่งคืนแล้ว'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-white border border-stone-200 space-y-0.5">
                            <span className="text-[11px] font-bold text-[#0E4D31] block">
                              คู่สนทนา 1 · เจ้าของประกาศ
                            </span>
                            <p className="font-semibold text-stone-900 truncate">
                              {selectedChatThread.ownerEmail || selectedChatThread.ownerUid}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {selectedChatThread.ownerLastReadAt
                                ? `อ่านล่าสุด: ${formatRelativeTimeThai(selectedChatThread.ownerLastReadAt, 'th')}`
                                : 'ยังไม่ได้เปิดอ่าน'}
                            </p>
                          </div>

                          <div className="p-2.5 rounded-xl bg-white border border-stone-200 space-y-0.5">
                            <span className="text-[11px] font-bold text-[#9E700B] block">
                              คู่สนทนา 2 · ผู้ติดต่อเข้ามา
                            </span>
                            <p className="font-semibold text-stone-900 truncate">
                              {selectedChatThread.participantName || 'ผู้ใช้งาน'}
                              {selectedChatThread.participantEmail
                                ? ` (${selectedChatThread.participantEmail})`
                                : ''}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {selectedChatThread.participantLastReadAt
                                ? `อ่านล่าสุด: ${formatRelativeTimeThai(selectedChatThread.participantLastReadAt, 'th')}`
                                : 'ยังไม่ได้เปิดอ่าน'}
                            </p>
                          </div>
                        </div>

                        {selectedChatThread.meetupSpot && (
                          <div className="text-xs text-[#7A5605] font-medium flex items-center gap-1.5 pt-0.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>จุดนัดรับที่ระบุ: {selectedChatThread.meetupSpot}</span>
                          </div>
                        )}
                      </div>

                      {/* Thread Message History */}
                      <div className="rounded-2xl border border-stone-200 bg-[#F8FAF9] p-3.5 max-h-80 overflow-y-auto space-y-2.5">
                        {isLoadingThreadMsgs ? (
                          <div className="py-10 flex flex-col items-center justify-center gap-2 text-stone-500">
                            <Loader2 className="w-5 h-5 animate-spin text-[#0E4D31]" />
                            <span className="text-xs">กำลังโหลดบทสนทนา...</span>
                          </div>
                        ) : threadMessages.length === 0 ? (
                          <p className="text-xs text-stone-500 text-center py-8">
                            ยังไม่มีประวัติข้อความในห้องแชทนี้
                          </p>
                        ) : (
                          threadMessages.map((msg) => {
                            const isOwnerSender = msg.senderUid === selectedChatThread.ownerUid;
                            return (
                              <div
                                key={msg.id}
                                className={`flex flex-col ${isOwnerSender ? 'items-start' : 'items-end'}`}
                              >
                                <div className="flex items-center gap-1.5 px-1 mb-0.5 text-[11px]">
                                  <span
                                    className={`px-1.5 py-0.2 rounded font-bold ${
                                      isOwnerSender
                                        ? 'bg-[#0E4D31]/12 text-[#0E4D31]'
                                        : 'bg-[#C89214]/15 text-[#7A5605]'
                                    }`}
                                  >
                                    {isOwnerSender ? 'เจ้าของประกาศ' : 'ผู้ติดต่อ'}
                                  </span>
                                  <span className="font-medium text-stone-700 truncate max-w-[200px]">
                                    {msg.senderName || msg.senderEmail || msg.senderUid}
                                  </span>
                                  {msg.senderEmail && msg.senderName && (
                                    <span className="text-stone-400 truncate hidden sm:inline">
                                      ({msg.senderEmail})
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed shadow-xs border ${
                                    isOwnerSender
                                      ? 'bg-white border-emerald-900/15 text-stone-800 rounded-bl-sm'
                                      : 'bg-[#0E4D31] border-[#0E4D31] text-white rounded-br-sm'
                                  }`}
                                >
                                  {msg.meetupSpot && (
                                    <div
                                      className={`mb-1 pb-1 border-b text-[11px] font-semibold flex items-center gap-1 ${
                                        isOwnerSender
                                          ? 'border-stone-100 text-[#0E4D31]'
                                          : 'border-white/20 text-[#F4CA56]'
                                      }`}
                                    >
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      <span>จุดนัดส่งคืน: {msg.meetupSpot}</span>
                                    </div>
                                  )}
                                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                                </div>
                                <span className="text-[10px] text-stone-400 px-1 mt-0.5 tabular-nums">
                                  {formatDateTimeThai(msg.createdAt, false, 'th')}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ) : (
                    /* All User Conversations Overview List */
                    <>
                      <div className="p-3.5 rounded-2xl bg-[#F4F9F5] border border-emerald-900/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0E4D31]">
                            <MessageCircle className="w-4 h-4 text-[#C89214] shrink-0" />
                            <span>ตรวจสอบแชทนัดรับ-ส่งคืนของผู้ใช้งานทั้งหมด</span>
                          </div>
                          <p className="text-xs text-stone-600">
                            ดูได้ว่าใครคุยกับใคร ในประกาศชิ้นไหน และกดเปิดอ่านข้อความทั้งหมดแบบเรียลไทม์
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#0E4D31] text-white text-xs font-bold tabular-nums self-start sm:self-center shrink-0">
                          {allChatThreads.length} ห้องแชท
                        </span>
                      </div>

                      <div className="relative">
                        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={chatSearch}
                          onChange={(e) => setChatSearch(e.target.value)}
                          placeholder="ค้นหาชื่อสิ่งของ, อีเมลเจ้าของประกาศ, ชื่อผู้ติดต่อ หรือข้อความ..."
                          className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                        />
                      </div>

                      {filteredChatThreads.length === 0 ? (
                        <p className="text-xs text-stone-500 p-6 rounded-xl border border-dashed border-stone-200 text-center">
                          ยังไม่มีการสนทนาแชทระหว่างผู้ใช้งานในขณะนี้
                        </p>
                      ) : (
                        <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                          {filteredChatThreads.map((thread) => {
                            const ownerRead = Boolean(
                              thread.ownerLastReadAt &&
                                thread.updatedAt &&
                                thread.ownerLastReadAt.getTime() >= thread.updatedAt.getTime()
                            );
                            const participantRead = Boolean(
                              thread.participantLastReadAt &&
                                thread.updatedAt &&
                                thread.participantLastReadAt.getTime() >= thread.updatedAt.getTime()
                            );

                            return (
                              <button
                                key={thread.id}
                                type="button"
                                onClick={() => setSelectedChatThreadId(thread.id)}
                                className="w-full text-left p-3.5 rounded-xl border border-stone-200 bg-white hover:border-[#0E4D31]/45 hover:bg-[#F7FBF8] transition-colors flex flex-col gap-2 cursor-pointer"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span
                                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${
                                        thread.itemStatus === 'lost'
                                          ? 'bg-red-50 text-red-700 border-red-200'
                                          : thread.itemStatus === 'found'
                                            ? 'bg-emerald-50 text-[#0E4D31] border-emerald-200'
                                            : 'bg-sky-50 text-sky-700 border-sky-200'
                                      }`}
                                    >
                                      {thread.itemStatus === 'lost'
                                        ? 'ของหาย'
                                        : thread.itemStatus === 'found'
                                          ? 'เก็บได้'
                                          : 'ส่งคืนแล้ว'}
                                    </span>
                                    <span className="text-sm font-bold text-stone-900 truncate">
                                      {thread.itemTitle}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-stone-400 tabular-nums shrink-0">
                                    {formatRelativeTimeThai(thread.updatedAt, 'th')}
                                  </span>
                                </div>

                                {/* Who is chatting with whom */}
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs bg-stone-50 px-2.5 py-1.5 rounded-lg border border-stone-100">
                                  <span className="text-[#0E4D31] font-semibold truncate">
                                    เจ้าของ: {thread.ownerEmail || thread.ownerUid}
                                  </span>
                                  <span className="text-stone-400">↔</span>
                                  <span className="text-[#9E700B] font-semibold truncate">
                                    ผู้ติดต่อ: {thread.participantName || 'ผู้ใช้งาน'}
                                    {thread.participantEmail ? ` (${thread.participantEmail})` : ''}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs text-stone-600 truncate flex-1">
                                    ข้อความล่าสุด: {thread.lastMessage}
                                  </p>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#0E4D31]">
                                      <CheckCheck className="w-3 h-3" />
                                      <span>
                                        {ownerRead && participantRead
                                          ? 'อ่านทั้งคู่แล้ว'
                                          : ownerRead
                                            ? 'เจ้าของอ่านแล้ว'
                                            : participantRead
                                              ? 'ผู้ติดต่ออ่านแล้ว'
                                              : 'รอเปิดอ่าน'}
                                      </span>
                                    </span>
                                    <span className="px-2.5 py-1 rounded-lg bg-[#0E4D31] text-white text-xs font-semibold">
                                      ดูแชท
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 5: Central Database (Google Sheet 4 Tabs & Google Drive Shortcuts) */}
              {activeTab === 'sheet' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#0E4D31] leading-snug">
                      <Database className="w-4 h-4 text-[#C89214] shrink-0" />
                      <span>ฐานข้อมูลกลาง (Google Sheet &amp; Google Drive)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed [text-wrap:pretty]">
                      รวบรวมข้อมูลทั้งระบบไว้ในไฟล์ Google Sheet เดียว (ครบ 4 แท็บ) พร้อมคลังรูปภาพความละเอียดสูงบน Google Drive สามารถกดเปิดดูผ่านปุ่มลัดด้านล่างได้ทันที
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <span className="font-semibold text-[#0E4D31]">1. รายการแจ้งเรื่อง</span>
                        <span className="block text-stone-500 mt-0.5">
                          {items.length} รายการ (+ ลิงก์ Drive)
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <span className="font-semibold text-[#0E4D31]">2. ประวัติการเข้าใช้</span>
                        <span className="block text-stone-500 mt-0.5">
                          {usageLogs.length} บัญชี ({totalLoginCount} ครั้ง)
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <span className="font-semibold text-[#0E4D31]">3. รหัส PIN ผู้ใช้งาน</span>
                        <span className="block text-stone-500 mt-0.5">
                          {Object.keys(adminItemPins).length} รายการ
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <span className="font-semibold text-[#0E4D31]">4. ทีมแอดมิน &amp; ลิงก์ไดรฟ์</span>
                        <span className="block text-stone-500 mt-0.5">
                          {acceptedAdmins.length + 1} แอดมิน
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Shortcut Buttons for Google Sheet & Google Drive */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-stone-700">
                      ปุ่มลัดเปิดดูฐานข้อมูลและคลังรูปภาพ
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {sheetConfig?.spreadsheetUrl ? (
                        <a
                          href={sheetConfig.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          <FileSpreadsheet className="w-4 h-4 text-[#F4CA56] shrink-0" />
                          <span>ดูข้อมูลใน Sheet</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
                        </a>
                      ) : isHostAdmin ? (
                        <button
                          type="button"
                          onClick={() => setConfirmSyncOpen(true)}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-4 h-4 text-[#F4CA56] shrink-0" />
                          <span>สร้าง &amp; ดูข้อมูลใน Sheet</span>
                        </button>
                      ) : (
                        <div className="min-h-[48px] px-4 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-stone-500 text-xs font-medium inline-flex items-center justify-center text-center">
                          รอแอดมินหลักสร้างไฟล์ Google Sheet
                        </div>
                      )}

                      {sheetConfig?.driveFolderUrl ? (
                        <a
                          href={sheetConfig.driveFolderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[#0E4D31]/30 bg-[#F4F9F5] hover:bg-[#E7F2EB] text-[#0E4D31] text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          <HardDrive className="w-4 h-4 text-[#C89214] shrink-0" />
                          <span>เปิดคลังภาพ Drive</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />
                        </a>
                      ) : isHostAdmin ? (
                        <button
                          type="button"
                          onClick={() => setConfirmSyncOpen(true)}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[#0E4D31]/30 bg-[#F4F9F5] hover:bg-[#E7F2EB] text-[#0E4D31] text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                        >
                          <HardDrive className="w-4 h-4 text-[#C89214] shrink-0" />
                          <span>สร้าง &amp; เปิดคลังภาพ Drive</span>
                        </button>
                      ) : (
                        <div className="min-h-[48px] px-4 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-stone-500 text-xs font-medium inline-flex items-center justify-center text-center">
                          รอแอดมินหลักเชื่อมต่อคลังภาพ Drive
                        </div>
                      )}
                    </div>
                  </div>

                  {isHostAdmin ? (
                    <div className="flex flex-col gap-2.5">
                      {syncPopupBlocked && (
                        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5">
                          <p className="text-xs sm:text-sm font-bold text-amber-950">
                            เบราว์เซอร์หรือหน้าต่างตัวอย่างบล็อกป๊อปอัปเชื่อมต่อ Google
                          </p>
                          <p className="text-xs text-amber-900 leading-relaxed">
                            กรุณาเปิดแอปในแท็บเบราว์เซอร์เต็มหน้าจอ หรือกดอนุญาตป๊อปอัป (Allow Pop-ups) สำหรับเว็บไซต์นี้ แล้วกดลองเชื่อมต่ออีกครั้ง
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {typeof window !== 'undefined' && (
                              <a
                                href={window.location.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>เปิดในแท็บใหม่เพื่อยืนยันสิทธิ์ Google</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onDismissSyncPopupBlocked?.();
                                void onSyncSheet();
                              }}
                              disabled={isSyncingSheet}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-100/70 text-amber-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                            >
                              ลองเชื่อมต่ออีกครั้ง
                            </button>
                          </div>
                        </div>
                      )}

                      {!confirmSyncOpen ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDismissSyncPopupBlocked?.();
                            setConfirmSyncOpen(true);
                          }}
                          disabled={isSyncingSheet}
                          className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                            sheetConfig
                              ? 'border border-stone-300 bg-white hover:bg-stone-50 text-stone-800'
                              : 'bg-[#0E4D31] hover:bg-[#0B3D27] text-white'
                          }`}
                        >
                          {isSyncingSheet ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <FileSpreadsheet className="w-4 h-4" />
                          )}
                          <span>
                            {isSyncingSheet
                              ? 'กำลังอัปเดตฐานข้อมูลและเก็บรูปลง Drive...'
                              : sheetConfig
                                ? 'อัปเดตฐานข้อมูลลง Sheet & เก็บรูปเข้า Drive'
                                : 'เชื่อมต่อ & สร้าง Google Sheet + คลังรูปภาพ Drive'}
                          </span>
                        </button>
                      ) : (
                        <div className="p-4 rounded-xl border border-[#C89214]/50 bg-amber-50/90 space-y-3">
                          <p className="text-xs sm:text-sm font-semibold text-stone-800">
                            ยืนยันการอัปเดตข้อมูลล่าสุดทั้งหมด ({items.length} รายการ, {usageLogs.length} ผู้ใช้งาน, PIN และแอดมิน) ลงใน Google Sheet และนำรูปภาพทั้งหมดเก็บเข้า Google Drive ของแอดมินหลัก?
                          </p>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmSyncOpen(false)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={handleConfirmedSync}
                              disabled={isSyncingSheet}
                              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>ยืนยันอัปเดตตอนนี้</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 p-3 rounded-xl bg-stone-50 border border-stone-200 leading-relaxed">
                      การเชื่อมต่อบัญชี Google Drive และ Google Sheet สำหรับเก็บรูปภาพทั้งระบบสงวนสิทธิ์ไว้เฉพาะ <strong className="text-[#0E4D31]">แอดมินหลัก</strong> เท่านั้น
                    </p>
                  )}

                  {demoCount > 0 && (
                    <div className="pt-3 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-stone-800">
                          ข้อมูลตัวอย่าง (Demo) ในระบบ: {demoCount} รายการ
                        </p>
                        <p className="text-xs text-stone-500">
                          สามารถลบข้อมูลตัวอย่างทั้งหมดออกได้ในครั้งเดียว
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearDemoClick}
                        disabled={isClearingDemo}
                        className="min-h-[40px] px-4 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {isClearingDemo ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                        <span>ล้างข้อมูลตัวอย่าง ({demoCount})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
