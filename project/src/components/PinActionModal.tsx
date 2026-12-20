import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, KeyRound, Loader2, Trash2, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  closeCaseWithPin,
  deleteItemWithPin,
  InvalidPinError,
} from '../services/lostFoundService';
import { LostFoundItem } from '../types';

interface PinActionModalProps {
  item: LostFoundItem | null;
  action: 'return' | 'delete' | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const PinActionModal: React.FC<PinActionModalProps> = ({
  item,
  action,
  onClose,
  onSuccess,
  onError,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [pin, setPin] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [pinError, setPinError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (item && action) {
      setPin('');
      setReturnNote('');
      setPinError('');
    }
  }, [item, action]);

  const prefersReducedMotion = useReducedMotion();

  const isDelete = action === 'delete';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    if (!/^\d{4}$/.test(pin.trim())) {
      setPinError(
        isEn ? 'Please enter a 4-digit numeric PIN.' : 'กรุณากรอกรหัส PIN ตัวเลข 4 หลัก'
      );
      return;
    }

    setIsProcessing(true);
    try {
      if (isDelete && item) {
        await deleteItemWithPin(item.id, pin);
        onSuccess(
          isEn ? 'Post deleted successfully.' : 'ลบโพสต์ออกจากระบบเรียบร้อยแล้ว'
        );
      } else if (item) {
        await closeCaseWithPin(item.id, pin, returnNote);
        onSuccess(
          isEn
            ? 'Status updated to "Returned".'
            : 'อัปเดตสถานะเป็น "ส่งคืนแล้ว" เรียบร้อยแล้ว'
        );
      }
      setPin('');
      setReturnNote('');
      onClose();
    } catch (err) {
      if (err instanceof InvalidPinError) {
        setPinError(err.message);
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : isEn
              ? 'Action could not be completed.'
              : 'ไม่สามารถดำเนินการได้';
        setPinError(msg);
        onError(msg);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <AnimatePresence>
      {item && action && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => {
            setPin('');
            setPinError('');
            onClose();
          }}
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
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-stone-200 shadow-2xl overflow-hidden"
          >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-stone-300" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDelete ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-[#0E4D31]'
              }`}
            >
              {isDelete ? <Trash2 className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-stone-900">
                {isDelete
                  ? isEn
                    ? 'Confirm Delete Post'
                    : 'ยืนยันการลบโพสต์'
                  : isEn
                    ? 'Close Case: Item Returned'
                    : 'ปิดเคส: ส่งคืนเจ้าของแล้ว'}
              </h3>
              <p className="text-xs text-stone-500 truncate max-w-[240px]">{item?.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin('');
              setPinError('');
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 cursor-pointer shrink-0"
            aria-label={isEn ? 'Close' : 'ปิด'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleConfirm}
          className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
        >
          <p className="text-sm text-stone-600 leading-relaxed [text-wrap:pretty]">
            {isDelete ? (
              isEn ? (
                <>
                  Enter the <span className="whitespace-nowrap font-medium">4-digit PIN</span> set by
                  the author to permanently delete this post.
                </>
              ) : (
                <>
                  กรอกรหัส <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>
                  ที่ผู้โพสต์ตั้งไว้เพื่อยืนยันการลบประกาศนี้ (ไม่สามารถกู้คืนได้)
                </>
              )
            ) : isEn ? (
              <>
                Enter the <span className="whitespace-nowrap font-medium">4-digit PIN</span> set by
                the author to mark this item as &ldquo;Returned&rdquo; in real time.
              </>
            ) : (
              <>
                กรอกรหัส <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>
                ที่ผู้โพสต์ตั้งไว้เพื่อเปลี่ยนสถานะเป็น &quot;ส่งคืนแล้ว&quot; แบบเรียลไทม์
              </>
            )}
          </p>

          {item?.isDemo && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#C89214]/10 border border-[#C89214]/30 text-xs text-[#7A5605] font-medium">
              {isEn ? 'Demo Hint: PIN is ' : 'คำใบ้สำหรับการสาธิต (Demo Mode): รหัส PIN คือ '}
              <span className="font-mono font-bold">1234</span>
            </div>
          )}

          {!isDelete && (
            <div>
              <label htmlFor="pin-return-note" className="block text-xs font-semibold text-stone-700 mb-1.5">
                {isEn
                  ? 'Return Note / Meetup Spot (Optional)'
                  : 'หมายเหตุการส่งคืน / จุดนัดรับ (ไม่บังคับ)'}
              </label>
              <input
                id="pin-return-note"
                type="text"
                maxLength={300}
                value={returnNote}
                onChange={(e) => setReturnNote(e.target.value)}
                placeholder={
                  isEn
                    ? 'e.g. Returned to owner or left at service desk'
                    : 'เช่น ส่งคืนเจ้าของแล้ว หรือ ฝากไว้ที่จุดบริการ'
                }
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
              />
            </div>
          )}

          <div>
            <label htmlFor="verify-pin-input" className="block text-xs font-semibold text-stone-700 mb-1.5">
              {isEn ? '4-Digit PIN' : 'รหัส PIN 4 หลัก'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="verify-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPinError('');
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="••••"
                className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 font-mono text-lg tracking-[0.45em] text-center focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
              />
            </div>
            {pinError && (
              <p className="mt-2 text-xs font-medium text-red-600" role="alert">
                {pinError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setPinError('');
                onClose();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-200 text-stone-700 text-sm font-medium hover:bg-stone-50 cursor-pointer"
            >
              {isEn ? 'Cancel' : 'ยกเลิก'}
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className={`min-h-[44px] px-5 py-2 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                isDelete
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#0E4D31] hover:bg-[#0B3D27]'
              }`}
            >
              {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {isDelete
                  ? isEn
                    ? 'Confirm Delete'
                    : 'ยืนยันลบโพสต์'
                  : isEn
                    ? 'Confirm Close Case'
                    : 'ยืนยันปิดเคส'}
              </span>
            </button>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
