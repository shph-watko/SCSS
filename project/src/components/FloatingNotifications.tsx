import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bell, X } from 'lucide-react';
import { PNRU_LOGO_PATH } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';
import { FloatingNotification } from '../types';

interface FloatingNotificationsProps {
  notifications: FloatingNotification[];
  onDismiss: (id: string) => void;
}

export const FloatingNotifications: React.FC<FloatingNotificationsProps> = ({
  notifications,
  onDismiss,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-live="assertive"
      className="fixed top-2.5 sm:top-3.5 left-1/2 -translate-x-1/2 w-[calc(100%-1.25rem)] max-w-sm z-[95] flex flex-col gap-2 pointer-events-none"
    >
      <AnimatePresence>
        {notifications.map((notif) => {
          const durationSec = Math.max(2, notif.durationMs / 1000);

          return (
            <motion.div
              key={notif.id}
              layout
              initial={prefersReducedMotion ? false : { opacity: 0, y: -96, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -88, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 440, damping: 30 }}
              role="status"
              className="pointer-events-auto relative overflow-hidden rounded-2xl border bg-white/96 border-[#0E4D31]/30 shadow-[0_14px_34px_rgba(9,59,36,0.28)] backdrop-blur-xl"
            >
              <div className="px-3.5 py-3 flex items-center gap-3">
                {/* Unified App Push Notification Badge */}
                <div className="relative w-10 h-10 rounded-xl bg-[#0E4D31] text-[#F4CA56] flex items-center justify-center shrink-0 shadow-xs">
                  <Bell className="w-5 h-5" />
                  <img
                    src={PNRU_LOGO_PATH}
                    alt="PNRU"
                    className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white p-0.5 object-contain ring-1 ring-stone-200"
                    referrerPolicy="no-referrer"
                  />
                </div>

                {/* Minimal Push Content: Strictly What & From Whom */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-bold text-[#0E4D31] truncate">
                      {notif.title}
                    </p>
                    <span className="text-[10px] font-medium text-stone-400 shrink-0">
                      {isEn ? 'now' : 'เมื่อสักครู่'}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-stone-700 truncate mt-0.5">
                    {notif.fromLabel}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(notif.id)}
                  className="p-1.5 -mr-1 rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 transition-colors cursor-pointer shrink-0"
                  aria-label={isEn ? 'Dismiss notification' : 'ปิดการแจ้งเตือน'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Smooth auto-dismiss countdown progress line */}
              {!prefersReducedMotion && (
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: durationSec, ease: 'linear' }}
                  style={{ transformOrigin: 'left' }}
                  className="h-0.5 w-full bg-[#0E4D31]"
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
