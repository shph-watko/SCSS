import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AuthCodedError, signInWithGoogle } from '../firebase';
import { useLanguage } from '../i18n/LanguageContext';
import {
  buildExternalBrowserUrl,
  detectBrowserEnvironment,
  getShareableCurrentUrl,
} from '../utils/browserCompat';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onError,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();

  const [isSubmittingGoogle, setIsSubmittingGoogle] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const browserEnv = useMemo(() => detectBrowserEnvironment(), []);
  const externalBrowserUrl = useMemo(() => {
    if (!browserEnv.isInApp) return null;
    return buildExternalBrowserUrl(getShareableCurrentUrl(), browserEnv.inAppName);
  }, [browserEnv.isInApp, browserEnv.inAppName]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingGoogle) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmittingGoogle, onClose]);

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setIsSubmittingGoogle(true);
    try {
      const res = await signInWithGoogle(lang);
      if (res.redirected) return;
      if (res.errorMessage || !res.user) {
        const msg =
          res.errorMessage ||
          (isEn ? 'Google Sign-In failed.' : 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ');
        if (res.errorCode !== 'auth/popup-closed-by-user' && res.errorCode !== 'auth/cancelled-popup-request') {
          setErrorMsg(msg);
        }
        onError(msg);
        return;
      }
      onSuccess(
        isEn
          ? `Signed in with Google (${res.user.email || 'Google Account'})`
          : `เข้าสู่ระบบด้วย ${res.user.email || 'บัญชี Google'} สำเร็จ`
      );
      onClose();
    } catch (err) {
      const coded = err as AuthCodedError;
      const msg =
        err instanceof Error
          ? err.message
          : isEn
            ? 'Google Sign-In failed.'
            : 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ';
      if (coded?.code !== 'auth/popup-closed-by-user') {
        setErrorMsg(msg);
      }
      onError(msg);
    } finally {
      setIsSubmittingGoogle(false);
    }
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
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-900/15 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#0A3D26] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <LogIn className="w-5 h-5 text-[#F4CA56] shrink-0" />
                <div className="min-w-0">
                  <h2 id="auth-modal-title" className="text-base sm:text-lg font-bold text-white leading-tight">
                    {isEn ? 'Sign In with Google Email' : 'เข้าสู่ระบบด้วย Google อีเมล'}
                  </h2>
                  <p className="text-xs text-emerald-100/90 truncate">
                    {isEn
                      ? 'Any Google email supported (@gmail.com, @pnru.ac.th, etc.)'
                      : 'รองรับอีเมล Google ทุกโดเมน (@gmail.com, @pnru.ac.th ฯลฯ)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white cursor-pointer shrink-0"
                aria-label={isEn ? 'Close sign in dialog' : 'ปิดหน้าต่างเข้าสู่ระบบ'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
              {browserEnv.isInApp && externalBrowserUrl && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                  <p className="leading-relaxed font-medium">
                    {isEn
                      ? `Opened inside ${browserEnv.inAppName || 'an in-app browser'}. Open in Chrome or Safari for smooth Google Sign-In:`
                      : `เปิดผ่านแอป ${browserEnv.inAppName || 'เบราว์เซอร์ภายในแอป'} อาจติดบล็อกป๊อปอัป Google กรุณาเปิดใน Chrome หรือ Safari:`}
                  </p>
                  <a
                    href={externalBrowserUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E4D31] text-white font-semibold hover:bg-[#0B3D27]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Open in Chrome / Safari' : 'เปิดในเบราว์เซอร์ (Chrome / Safari)'}</span>
                  </a>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2 font-medium leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Primary Google Email Sign-In Card */}
              <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#F2F8F4] to-white border border-emerald-900/15 space-y-4">
                <div className="space-y-1.5 text-center">
                  <p className="text-sm sm:text-base font-bold text-[#0E4D31]">
                    {isEn
                      ? 'One-Tap Google Account Sign-In'
                      : 'เข้าสู่ระบบอย่างรวดเร็วด้วยบัญชี Google'}
                  </p>
                  <p className="text-xs text-stone-600 leading-relaxed [text-wrap:pretty]">
                    {isEn
                      ? 'Use @gmail.com, @pnru.ac.th, or any email linked to Google—no separate password needed.'
                      : 'ใช้อีเมล @gmail.com, @pnru.ac.th หรืออีเมลใดก็ได้ที่ผูกกับ Google ไม่ต้องจำรหัสผ่านใหม่'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSubmittingGoogle}
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-white hover:bg-emerald-50/70 active:scale-[0.99] border-2 border-[#0E4D31]/30 shadow-sm text-sm sm:text-base font-bold text-stone-800 inline-flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingGoogle ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#0E4D31]" />
                  ) : (
                    <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  )}
                  <span>
                    {isEn
                      ? 'Continue with Google Email'
                      : 'เข้าสู่ระบบด้วย Google อีเมล'}
                  </span>
                </button>
              </div>

              {/* Usage & PIN Storage Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0E4D31] shrink-0 mt-0.5" />
                  <span className="text-stone-600 leading-relaxed">
                    {isEn
                      ? 'Usage history & profile tracking are securely saved to your account.'
                      : 'บันทึกประวัติการเข้าใช้งานและรายการแจ้งของคุณไว้อย่างปลอดภัย'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 flex items-start gap-2">
                  <KeyRound className="w-4 h-4 text-[#C89214] shrink-0 mt-0.5" />
                  <span className="text-stone-600 leading-relaxed">
                    {isEn
                      ? 'Your 4-digit item PINs are stored safely in your private profile.'
                      : 'รหัส PIN 4 หลักที่คุณตั้งไว้จะถูกเก็บไว้ในฐานข้อมูลส่วนตัว'}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
