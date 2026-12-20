import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  PackageCheck,
  Send,
  UserRound,
  X,
} from 'lucide-react';
import { CHAT_MEETUP_SPOTS } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';
import {
  buildParticipantThreadId,
  markChatThreadAsRead,
  sendChatMessage,
  subscribeToThreadMessages,
} from '../services/chatService';
import { ChatMessage, ChatThread, LostFoundItem } from '../types';
import { formatDateTimeThai, formatRelativeTimeThai } from '../utils/imageAndCrypto';
import { playMessageNotificationChime } from '../utils/soundEffects';

interface ChatModalProps {
  isOpen: boolean;
  item: LostFoundItem | null;
  initialThread?: ChatThread | null;
  authUser: User | null;
  isSigningIn: boolean;
  userThreads: ChatThread[];
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  isOpen,
  item,
  initialThread = null,
  authUser,
  isSigningIn,
  userThreads,
  onSignIn,
  onClose,
  onError,
}) => {
  const { lang } = useLanguage();
  const prefersReducedMotion = useReducedMotion();
  const isEn = lang === 'en';

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [selectedSpot, setSelectedSpot] = useState('');
  const [showSpotPicker, setShowSpotPicker] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastMarkedReadRef = useRef<string>('');
  const lastSeenMsgIdRef = useRef<string | null>(null);

  const targetItemId = item?.id ?? initialThread?.itemId ?? '';
  const targetOwnerUid = item?.authorUid ?? initialThread?.ownerUid ?? '';
  const isOwner = Boolean(authUser?.uid && targetOwnerUid && authUser.uid === targetOwnerUid);

  // All threads linked to this item for the signed-in user
  const itemThreads = useMemo(() => {
    if (!targetItemId) return [];
    return userThreads.filter((t) => t.itemId === targetItemId);
  }, [userThreads, targetItemId]);

  // Determine active threadId cleanly
  useEffect(() => {
    if (!isOpen || !authUser?.uid || !targetItemId) {
      setSelectedThreadId(null);
      return;
    }

    if (initialThread) {
      setSelectedThreadId(initialThread.id);
      return;
    }

    if (isOwner) {
      // Owner views incoming threads (auto-select first if only 1 thread exists)
      if (itemThreads.length === 1) {
        setSelectedThreadId(itemThreads[0].id);
      } else if (!selectedThreadId || !itemThreads.some((t) => t.id === selectedThreadId)) {
        setSelectedThreadId(itemThreads[0]?.id ?? null);
      }
    } else {
      setSelectedThreadId(buildParticipantThreadId(targetItemId, authUser.uid));
    }
  }, [isOpen, authUser?.uid, targetItemId, initialThread, isOwner, itemThreads, selectedThreadId]);

  const activeThread = useMemo(() => {
    if (!selectedThreadId) return null;
    return (
      userThreads.find((t) => t.id === selectedThreadId) ||
      (initialThread && initialThread.id === selectedThreadId ? initialThread : null)
    );
  }, [userThreads, selectedThreadId, initialThread]);

  const canSubscribeMessages = Boolean(activeThread && !activeThread.isPendingSync);

  // Subscribe to real-time messages once the thread document is confirmed on server
  useEffect(() => {
    if (!isOpen || !authUser?.uid || !selectedThreadId || !canSubscribeMessages) {
      setMessages([]);
      setIsLoadingMessages(false);
      setMessagesError(null);
      return;
    }

    lastSeenMsgIdRef.current = null;
    setIsLoadingMessages(true);
    setMessagesError(null);
    const unsub = subscribeToThreadMessages(
      selectedThreadId,
      (liveMsgs) => {
        const latestMsg = liveMsgs[liveMsgs.length - 1];
        if (lastSeenMsgIdRef.current !== null && latestMsg && latestMsg.id !== lastSeenMsgIdRef.current) {
          if (latestMsg.senderUid !== authUser.uid) {
            playMessageNotificationChime();
          }
        }
        lastSeenMsgIdRef.current = latestMsg?.id ?? '';
        setMessages(liveMsgs);
        setMessagesError(null);
        setIsLoadingMessages(false);
      },
      () => {
        setIsLoadingMessages(false);
        setMessagesError(
          isEn
            ? 'Unable to load chat history for this thread right now.'
            : 'ไม่สามารถโหลดประวัติแชทของรายการนี้ได้ในขณะนี้'
        );
      }
    );
    return unsub;
  }, [isOpen, authUser?.uid, selectedThreadId, canSubscribeMessages, isEn]);

  // Automatically mark thread as read when opened or when new incoming messages arrive
  useEffect(() => {
    if (!isOpen || !authUser?.uid || !activeThread || activeThread.isPendingSync) return;
    const role: 'owner' | 'participant' =
      authUser.uid === activeThread.ownerUid ? 'owner' : 'participant';
    const myLastRead =
      role === 'owner' ? activeThread.ownerLastReadAt : activeThread.participantLastReadAt;
    const latestTs =
      messages.length > 0
        ? messages[messages.length - 1].createdAt?.getTime() ?? activeThread.updatedAt?.getTime() ?? 0
        : activeThread.updatedAt?.getTime() ?? 0;

    const latestFromPartner =
      messages.length > 0
        ? messages[messages.length - 1].senderUid !== authUser.uid
        : activeThread.lastSenderUid !== authUser.uid;

    const needsReadMark =
      latestFromPartner && (!myLastRead || latestTs > myLastRead.getTime());

    const dedupeKey = `${activeThread.id}_${role}_${latestTs}`;
    if (needsReadMark && lastMarkedReadRef.current !== dedupeKey) {
      lastMarkedReadRef.current = dedupeKey;
      void markChatThreadAsRead(activeThread.id, role);
    }
  }, [isOpen, authUser?.uid, activeThread, messages]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (isOpen && messages.length > 0) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 60);
    }
  }, [isOpen, messages.length]);

  useEffect(() => {
    if (!isOpen) {
      setDraftText('');
      setSelectedSpot('');
      setShowSpotPicker(false);
      lastMarkedReadRef.current = '';
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const contextTitle = item?.title ?? initialThread?.itemTitle ?? '';
  const contextType = item?.type ?? initialThread?.itemType ?? 'lost';
  const contextStatus = item?.status ?? initialThread?.itemStatus ?? 'lost';
  const contextOwnerEmail = item?.authorEmail ?? initialThread?.ownerEmail ?? '';

  const partnerLastReadAt = useMemo(() => {
    if (!activeThread || !authUser) return null;
    return authUser.uid === activeThread.ownerUid
      ? activeThread.participantLastReadAt ?? null
      : activeThread.ownerLastReadAt ?? null;
  }, [activeThread, authUser]);

  const quickPhrases = isEn
    ? contextType === 'lost'
      ? [
          'Hi! I may have found your item.',
          'Where can we meet on campus?',
          "I'm at the meetup point now.",
        ]
      : [
          'Hi! I believe this item is mine.',
          'Can we arrange a handover spot?',
          'Thank you! On my way now.',
        ]
    : contextType === 'lost'
      ? [
          'สวัสดีครับ/ค่ะ น่าจะเจอของชิ้นนี้ครับ/ค่ะ',
          'สะดวกนัดรับคืนที่จุดไหนในมอดีครับ/คะ?',
          'ตอนนี้อยู่ที่จุดนัดรับแล้วครับ/ค่ะ',
        ]
      : [
          'สวัสดีครับ/ค่ะ คิดว่าของชิ้นนี้เป็นของฉัน',
          'ขอนัดจุดรับสิ่งของคืนภายในมอครับ/ค่ะ',
          'ขอบคุณมากครับ/ค่ะ กำลังเดินไปรับครับ/ค่ะ',
        ];

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!authUser || !selectedThreadId || !targetItemId) return;
    const cleanText = draftText.trim();
    if (!cleanText && !selectedSpot.trim()) return;

    const finalText =
      cleanText ||
      (isEn
        ? `Suggested handover spot: ${selectedSpot.trim()}`
        : `ขอนัดจุดส่งคืนที่: ${selectedSpot.trim()}`);

    setIsSending(true);
    try {
      await sendChatMessage({
        item: {
          id: targetItemId,
          title: contextTitle || 'Lost & Found Item',
          type: contextType,
          status: contextStatus,
          authorUid: targetOwnerUid,
          authorEmail: contextOwnerEmail,
        },
        threadId: selectedThreadId,
        existingThread: activeThread,
        text: finalText,
        meetupSpot: selectedSpot.trim() || undefined,
      });

      setDraftText('');
      setSelectedSpot('');
      setShowSpotPicker(false);
    } catch (err) {
      onError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : isEn
            ? 'Failed to send message. Please check your connection.'
            : 'ไม่สามารถส่งข้อความได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'
      );
    } finally {
      setIsSending(false);
    }
  };

  const partnerLabel = useMemo(() => {
    if (!authUser) return '';
    if (activeThread) {
      if (authUser.uid === activeThread.ownerUid) {
        return (
          activeThread.participantName ||
          activeThread.participantEmail ||
          (isEn ? 'Campus Responder' : 'ผู้ติดต่อเข้ามา')
        );
      }
      return activeThread.ownerEmail || (isEn ? 'Post Owner' : 'เจ้าของประกาศ');
    }
    return contextOwnerEmail || (isEn ? 'Post Owner' : 'เจ้าของประกาศ');
  }, [authUser, activeThread, contextOwnerEmail, isEn]);

  return (
    <AnimatePresence>
      {isOpen && (item || initialThread) && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chat-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl h-[88dvh] sm:h-[82dvh] max-h-[760px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-emerald-900/15 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {isOwner && itemThreads.length > 1 && selectedThreadId && (
                  <button
                    type="button"
                    onClick={() => setSelectedThreadId(null)}
                    className="sm:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/10 text-white cursor-pointer shrink-0"
                    aria-label={isEn ? 'Back to conversations' : 'กลับไปหน้ารายการแชท'}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <div className="w-10 h-10 rounded-xl bg-white/12 ring-1 ring-[#D4A017]/60 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5 text-[#F4CA56]" />
                </div>
                <div className="min-w-0">
                  <h2 id="chat-modal-title" className="text-sm sm:text-base font-bold text-white leading-snug">
                    {isEn ? 'Handover Chat' : 'แชทนัดรับ-ส่งคืนสิ่งของ (เรียลไทม์)'}
                  </h2>
                  <p className="text-xs text-emerald-100/90 flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{contextTitle}</span>
                    {partnerLabel && (
                      <>
                        <span aria-hidden="true" className="opacity-60 shrink-0">·</span>
                        <span className="truncate max-w-[140px] sm:max-w-[200px] shrink-0">
                          {partnerLabel}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label={isEn ? 'Close chat' : 'ปิดหน้าต่างแชท'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!authUser ? (
              /* Auth Gate */
              <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-sm">
                  <h3 className="text-base font-bold text-stone-900">
                    {isEn ? 'Sign in to start real-time chat' : 'เข้าสู่ระบบเพื่อแชทนัดรับ-ส่งคืนสิ่งของ'}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {isEn
                      ? 'Sign in with any Google email account to message the owner or finder privately and arrange a safe campus handover.'
                      : 'เข้าสู่ระบบด้วย Google อีเมล (รองรับทุกโดเมน) เพื่อส่งข้อความคุยแบบส่วนตัวและนัดหมายจุดส่งคืนสิ่งของอย่างปลอดภัย'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isEn ? 'Sign In with Google Email' : 'เข้าสู่ระบบด้วย Google อีเมล'}</span>
                </button>
              </div>
            ) : isOwner && itemThreads.length === 0 && !activeThread ? (
              /* Post owner with no incoming messages yet */
              <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center space-y-4 bg-[#F7FAF8]">
                <div className="w-14 h-14 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center">
                  <MessageCircle className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-base font-bold text-stone-900">
                    {isEn ? 'No incoming messages yet' : 'ยังไม่มีผู้ทักแชทเข้ามาสำหรับโพสต์นี้'}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {isEn
                      ? 'You are the owner of this post. Whenever a student or staff member messages you about this item, their private conversation will appear here in real time.'
                      : 'คุณเป็นผู้แจ้งประกาศรายการนี้ เมื่อมีผู้พบสิ่งของหรือเจ้าของทักแชทเข้ามา ข้อความโต้ตอบแบบส่วนตัวจะแสดงที่นี่แบบเรียลไทม์ทันทีครับ'}
                  </p>
                </div>
              </div>
            ) : (
              /* Active Chat Workspace */
              <div className="flex-1 flex flex-col min-h-0 bg-[#F4F8F5]">
                {/* Owner Conversation Switcher Strip when multiple people messaged about this item */}
                {isOwner && itemThreads.length > 0 && (
                  <div className="px-3.5 py-2 bg-white border-b border-emerald-900/10 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
                    <span className="text-[11px] font-semibold text-stone-500 whitespace-nowrap shrink-0">
                      {isEn ? `Conversations (${itemThreads.length}):` : `ผู้ติดต่อ (${itemThreads.length}):`}
                    </span>
                    {itemThreads.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedThreadId(t.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          selectedThreadId === t.id
                            ? 'bg-[#0E4D31] text-white border-[#0E4D31]'
                            : 'bg-[#F6FAF7] text-stone-700 border-stone-200 hover:bg-emerald-50'
                        }`}
                      >
                        <UserRound className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[140px]">
                          {t.participantName || t.participantEmail || (isEn ? 'Responder' : 'ผู้ติดต่อ')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Item Status & Pinned Campus Meetup Spot Bar */}
                <div className="px-4 py-2.5 bg-white/95 border-b border-emerald-900/10 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold shrink-0 ${
                        contextStatus === 'lost'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : contextStatus === 'found'
                            ? 'bg-emerald-50 text-[#0E4D31] border-emerald-200'
                            : 'bg-sky-50 text-sky-700 border-sky-200'
                      }`}
                    >
                      {contextStatus === 'lost' ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : contextStatus === 'found' ? (
                        <PackageCheck className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {contextStatus === 'lost'
                          ? isEn
                            ? 'Lost'
                            : 'ของหาย'
                          : contextStatus === 'found'
                            ? isEn
                              ? 'Found'
                              : 'เก็บได้'
                            : isEn
                              ? 'Returned'
                              : 'ส่งคืนแล้ว'}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-stone-600 whitespace-nowrap">
                      <Lock className="w-3 h-3 text-[#C89214] shrink-0" />
                      <span>{isEn ? 'Private 1-on-1 chat' : 'แชทส่วนตัว 1:1'}</span>
                    </span>
                  </div>

                  {activeThread?.meetupSpot && (
                    <span className="inline-flex items-center gap-1 text-[#0E4D31] font-semibold truncate max-w-full">
                      <MapPin className="w-3.5 h-3.5 text-[#C89214] shrink-0" />
                      <span className="truncate">
                        {isEn ? 'Meetup: ' : 'จุดนัดรับ: '}
                        {activeThread.meetupSpot}
                      </span>
                    </span>
                  )}
                </div>

                {/* Live Messages Stream */}
                <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
                  {isLoadingMessages ? (
                    <div className="h-full flex flex-col items-center justify-center gap-2 text-stone-500">
                      <Loader2 className="w-6 h-6 animate-spin text-[#0E4D31]" />
                      <span className="text-xs sm:text-sm">
                        {isEn ? 'Loading real-time messages...' : 'กำลังเชื่อมต่อข้อความเรียลไทม์...'}
                      </span>
                    </div>
                  ) : messagesError ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <p className="text-xs sm:text-sm font-medium text-stone-700 max-w-sm">
                        {messagesError}
                      </p>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-emerald-900/15 text-[#0E4D31] flex items-center justify-center shadow-sm">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <div className="space-y-1 max-w-sm">
                        <p className="text-sm font-bold text-stone-800">
                          {isEn
                            ? 'Start coordinating the handover'
                            : 'เริ่มต้นพูดคุยเพื่อนัดหมายส่งคืนสิ่งของ'}
                        </p>
                        <p className="text-xs text-stone-500 leading-relaxed [text-wrap:pretty]">
                          {isEn ? (
                            <>
                              Confirm item details, agree on a safe campus spot, and send messages in{' '}
                              <span className="whitespace-nowrap">real time</span>.
                            </>
                          ) : (
                            <>
                              ยืนยันจุดสังเกตของสิ่งของ และเลือกจุดนัดส่งคืนที่สะดวกภายใน{' '}
                              <span className="inline-block font-medium text-stone-700">
                                มหาวิทยาลัยราชภัฏพระนคร
                              </span>
                              ได้ทันที
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMe = msg.senderUid === authUser.uid;
                      const isReadByPartner = Boolean(
                        isMe &&
                          partnerLastReadAt &&
                          msg.createdAt &&
                          msg.createdAt.getTime() <= partnerLastReadAt.getTime()
                      );
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[11px] text-stone-500 px-1 mb-0.5 truncate max-w-[80%]">
                            {isMe
                              ? isEn
                                ? 'You'
                                : 'คุณ'
                              : msg.senderName || msg.senderEmail || (isEn ? 'User' : 'คู่สนทนา')}
                          </span>
                          <div
                            className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                              isMe
                                ? 'bg-[#0E4D31] text-white rounded-br-sm'
                                : 'bg-white text-stone-800 border border-emerald-900/12 rounded-bl-sm'
                            }`}
                          >
                            {msg.meetupSpot && (
                              <div
                                className={`mb-1.5 pb-1.5 border-b text-xs font-semibold flex items-center gap-1 ${
                                  isMe
                                    ? 'border-white/20 text-[#F4CA56]'
                                    : 'border-stone-100 text-[#0E4D31]'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isEn ? 'Meetup spot: ' : 'จุดนัดส่งคืน: '}
                                  {msg.meetupSpot}
                                </span>
                              </div>
                            )}
                            <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                          </div>
                          <div className="flex items-center gap-1.5 px-1 mt-1 text-[10px] tabular-nums">
                            <span
                              className="text-stone-400"
                              title={formatDateTimeThai(msg.createdAt, false, lang)}
                            >
                              {formatRelativeTimeThai(msg.createdAt, lang)}
                            </span>
                            {isMe && (
                              <span
                                className={`inline-flex items-center gap-0.5 font-semibold ${
                                  isReadByPartner ? 'text-[#0E4D31]' : 'text-stone-400'
                                }`}
                              >
                                {isReadByPartner ? (
                                  <>
                                    <CheckCheck className="w-3 h-3 shrink-0" />
                                    <span>{isEn ? 'Read' : 'อ่านแล้ว'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="w-3 h-3 shrink-0" />
                                    <span>{isEn ? 'Sent' : 'ส่งแล้ว'}</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Quick Starter Chips & Campus Meetup Spot Picker */}
                <div className="bg-white border-t border-emerald-900/12 px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2 shrink-0">
                  {/* Optional Campus Meetup Spot Drawer */}
                  {showSpotPicker && (
                    <div className="p-2.5 rounded-xl bg-[#F4F9F5] border border-emerald-900/15 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0E4D31] flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#C89214]" />
                          <span>
                            {isEn ? 'Choose or type campus meetup spot' : 'เลือกหรือพิมพ์จุดนัดรับ-คืนใน มรภ.พระนคร'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowSpotPicker(false)}
                          className="text-xs text-stone-500 hover:text-stone-800 cursor-pointer"
                        >
                          {isEn ? 'Hide' : 'ซ่อน'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CHAT_MEETUP_SPOTS.map((spot) => {
                          const label = isEn ? spot.en : spot.th;
                          const isChosen = selectedSpot === label;
                          return (
                            <button
                              key={spot.th}
                              type="button"
                              onClick={() => setSelectedSpot(isChosen ? '' : label)}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                isChosen
                                  ? 'bg-[#0E4D31] text-white border-[#0E4D31]'
                                  : 'bg-white text-stone-700 border-stone-200 hover:bg-emerald-50'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        maxLength={160}
                        value={selectedSpot}
                        onChange={(e) => setSelectedSpot(e.target.value)}
                        placeholder={
                          isEn
                            ? 'Or type a custom spot (e.g. Building 3, 2F)...'
                            : 'หรือพิมพ์จุดนัดหมายเอง (เช่น หน้าตึก 3 ชั้น 2)...'
                        }
                        className="w-full min-h-[36px] px-3 py-1 rounded-lg border border-stone-300 bg-white text-xs text-stone-900 focus:outline-none focus:border-[#0E4D31]"
                      />
                    </div>
                  )}

                  {/* Quick reply helpers */}
                  {messages.length === 0 && !draftText && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {quickPhrases.map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => setDraftText(phrase)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#EEF6F1] hover:bg-[#E1EFE6] text-[#0E4D31] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          {phrase}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedSpot && !showSpotPicker && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#EEF6F1] text-xs text-[#0E4D31] font-medium">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#C89214] shrink-0" />
                        <span className="truncate">
                          {isEn ? 'Meetup spot attached: ' : 'แนบจุดนัดรับ: '}
                          {selectedSpot}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSpot('')}
                        className="text-stone-500 hover:text-stone-800 cursor-pointer shrink-0"
                        aria-label="Clear meetup spot"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Message Input Form */}
                  <form onSubmit={handleSend} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSpotPicker((prev) => !prev)}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                        showSpotPicker || selectedSpot
                          ? 'bg-[#EEF6F1] border-[#0E4D31]/40 text-[#0E4D31]'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                      title={isEn ? 'Attach handover meetup spot' : 'แนบจุดนัดรับ-ส่งคืน'}
                    >
                      <MapPin className="w-4 h-4 text-[#C89214] shrink-0" />
                      <span className="hidden sm:inline">
                        {isEn ? 'Meetup Spot' : 'นัดจุดคืน'}
                      </span>
                    </button>

                    <input
                      type="text"
                      maxLength={500}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Type a message to arrange return...'
                          : 'พิมพ์ข้อความโต้ตอบหรือนัดจุดส่งคืน...'
                      }
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-[#F9FBFA] focus:bg-white text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                    />

                    <button
                      type="submit"
                      disabled={isSending || (!draftText.trim() && !selectedSpot.trim())}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer shrink-0"
                    >
                      {isSending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline">{isEn ? 'Send' : 'ส่ง'}</span>
                    </button>
                  </form>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
