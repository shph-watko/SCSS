import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { HelpCircle, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ isOpen, onClose }) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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
          aria-labelledby="guide-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-900/15 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <HelpCircle className="w-5 h-5 text-[#F4CA56] shrink-0" />
                <div className="min-w-0">
                  <h2 id="guide-modal-title" className="text-base sm:text-lg font-bold text-white leading-snug">
                    {isEn ? (
                      <>
                        How It Works in{' '}
                        <span className="whitespace-nowrap">3 Self-Service Steps</span>
                      </>
                    ) : (
                      <>
                        วิธีใช้งาน 3 ขั้นตอนแบบ{' '}
                        <span className="whitespace-nowrap">Self-Service</span>
                      </>
                    )}
                  </h2>
                  <p className="text-xs text-emerald-100/90 leading-snug">
                    {isEn
                      ? 'Fast, real-time, and easy self-managed case closure'
                      : 'ใช้งานง่าย รวดเร็ว และปิดเคสได้ด้วยตนเองแบบเรียลไทม์'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label={isEn ? 'Close guide' : 'ปิดวิธีใช้งาน'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-[#EDF6F0] to-[#F7FBF8] border border-[#0E4D31]/15 space-y-2 flex flex-col">
                  <div className="text-xs font-bold text-[#9E700B] leading-snug [text-wrap:balance]">
                    {isEn ? '01. Sign In & Report' : '01. เข้าสู่ระบบ & แจ้งเรื่อง'}
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed [text-wrap:pretty] flex-1">
                    {isEn ? (
                      <>
                        Sign in with <span className="whitespace-nowrap font-medium">Google Email</span> and
                        tap <span className="whitespace-nowrap font-semibold">"+ Report"</span>. AI
                        automatically classifies your item while you set a{' '}
                        <span className="whitespace-nowrap font-medium">4-digit PIN</span>.
                      </>
                    ) : (
                      <>
                        เข้าสู่ระบบด้วย<span className="inline-block font-medium">Google อีเมล</span>{' '}
                        กดปุ่ม <span className="whitespace-nowrap font-semibold">"+ แจ้งเรื่อง"</span>{' '}
                        ระบบ AI จะช่วยจัดหมวดหมู่อัตโนมัติ พร้อมตั้ง{' '}
                        <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-[#EDF6F0] to-[#F7FBF8] border border-[#0E4D31]/15 space-y-2 flex flex-col">
                  <div className="text-xs font-bold text-[#0E4D31] leading-snug [text-wrap:balance]">
                    {isEn ? '02. Search & Live Chat' : '02. ค้นหา & แชทนัดส่งคืน'}
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed [text-wrap:pretty] flex-1">
                    {isEn ? (
                      <>
                        Filter by faculty/building or date, inspect photos full-screen, copy contacts,
                        or open <span className="inline-block font-medium">real-time chat</span> to pick
                        a campus meetup spot.
                      </>
                    ) : (
                      <>
                        ค้นหาจากชื่อสิ่งของ กรองตามคณะ/ช่วงเวลา กดดูรูปเต็มจอ คัดลอกช่องทางติดต่อ หรือเปิด
                        <span className="inline-block font-medium">แชทเรียลไทม์</span>
                        เพื่อนัดจุดรับ-ส่งคืน
                      </>
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-[#EDF6F0] to-[#F7FBF8] border border-[#0E4D31]/15 space-y-2 flex flex-col">
                  <div className="text-xs font-bold text-sky-700 leading-snug [text-wrap:balance]">
                    {isEn ? '03. Track & Close Case' : '03. ติดตาม & ปิดเคสในแอป'}
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed [text-wrap:pretty] flex-1">
                    {isEn ? (
                      <>
                        Follow updates in your Profile with real-time in-app alerts, and enter your{' '}
                        <span className="whitespace-nowrap font-medium">4-digit PIN</span> to mark items
                        Returned or delete posts anytime.
                      </>
                    ) : (
                      <>
                        ติดตามอัปเดตและรับแจ้งเตือนเด้งพร้อมเสียงภายในแอป ใช้{' '}
                        <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>{' '}
                        กดส่งคืนหรือลบโพสต์เองได้ทันที หากลืมรหัสสามารถแจ้งแอดมินหลักช่วยเปลี่ยน PIN ได้
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end border-t border-emerald-900/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isEn ? 'Got It' : 'เข้าใจแล้ว'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
