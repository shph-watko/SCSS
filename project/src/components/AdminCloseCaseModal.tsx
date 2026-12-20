import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Loader2, ShieldCheck, X } from 'lucide-react';
import { adminCloseCase } from '../services/lostFoundService';
import { LostFoundItem } from '../types';

interface AdminCloseCaseModalProps {
  item: LostFoundItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const AdminCloseCaseModal: React.FC<AdminCloseCaseModalProps> = ({
  item,
  onClose,
  onSuccess,
  onError,
}) => {
  const [returnNote, setReturnNote] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (item) {
      setReturnNote('');
    }
  }, [item]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setIsProcessing(true);

    try {
      await adminCloseCase(item.id, returnNote);
      onSuccess(`ปิดเคส "${item.title}" เป็นส่งคืนแล้วเรียบร้อย`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถปิดเคสได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsProcessing(false);
    }
  };

  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {Boolean(item) && (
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
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-900/15 shadow-2xl overflow-hidden"
          >
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#0A3D26] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#F4CA56] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white">ยืนยันปิดเคส: ส่งคืนแล้ว</h3>
              <p className="text-xs text-emerald-100/90 truncate">{item?.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white cursor-pointer shrink-0"
            aria-label="ปิด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleConfirm}
          className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
        >
          <p className="text-sm text-stone-600 leading-relaxed [text-wrap:pretty]">
            ระบบจะอัปเดตสถานะรายการนี้เป็น{' '}
            <strong className="text-[#0E4D31] whitespace-nowrap">ส่งคืนแล้ว</strong> บนกระดานทันที
          </p>

          <div>
            <label htmlFor="admin-return-note" className="block text-xs font-semibold text-stone-700 mb-1.5">
              หมายเหตุการส่งคืน / จุดรับสิ่งของ (ไม่บังคับ)
            </label>
            <input
              id="admin-return-note"
              type="text"
              maxLength={300}
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="เช่น ส่งคืนเจ้าของแล้ว หรือ ฝากไว้ที่ห้องกิจการนักศึกษา"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
            />
          </div>

          <p className="text-xs text-stone-500 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            ผู้โพสต์จะได้รับการแจ้งเตือนอัปเดตสถานะภายในแอปโดยอัตโนมัติ
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-200 text-stone-700 text-sm font-medium hover:bg-stone-50 cursor-pointer whitespace-nowrap"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>ยืนยันปิดเคส</span>
            </button>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
