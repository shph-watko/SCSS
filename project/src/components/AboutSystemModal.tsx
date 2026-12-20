import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Award,
  Database,
  Globe,
  GraduationCap,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { PNRU_LOGO_PATH } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';

interface AboutSystemModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FEATURES = [
  {
    number: '01',
    icon: Sparkles,
    titleTh: 'แจ้งเรื่องด้วย Google อีเมล, AI และแนบรูปได้ทันที',
    titleEn: 'Google Email Sign-In, AI & Instant Photo Upload',
    descTh:
      'เข้าสู่ระบบด้วย Google อีเมลใดก็ได้ แนบรูปภาพได้ทันทีโดยไม่ต้องกดเชื่อมต่อ Drive (แอดมินหลักจะนำรูปไปเก็บเข้า Google Drive ที่เชื่อมกับ Sheet ให้) พร้อม AI ช่วยจัดหมวดหมู่และตั้ง PIN 4 หลัก',
    descEn:
      'Sign in with any Google email and attach item photos directly without any Drive setup (the Host Admin archives photos into the linked Google Drive & Sheet), while AI categorizes your post.',
  },
  {
    number: '02',
    icon: MessageCircle,
    titleTh: 'แชทเรียลไทม์ แจ้งเตือนเด้งและสถานะ "อ่านแล้ว"',
    titleEn: 'Real-Time Chat, Push Alerts & Read Receipts',
    descTh:
      'ค้นหาและกรองตามคณะ/ช่วงเวลาได้ทันที พร้อมห้องแชทนัดรับ-ส่งคืนที่มีแจ้งเตือนเด้งพร้อมเสียงภายในแอป และแสดงสถานะ "อ่านแล้ว" เมื่อผู้รับเปิดอ่านข้อความ',
    descEn:
      'Search and filter by PNRU location or timeframe, and coordinate meetups via live chat featuring in-app heads-up alerts with sound chimes and live read receipts.',
  },
  {
    number: '03',
    icon: KeyRound,
    titleTh: 'ติดตามสถานะ ปิดเคสด้วย PIN และเสียง Chime',
    titleEn: 'Profile Tracking, Self-Service PIN & Audio Chimes',
    descTh:
      'ติดตามรายการ แชทที่ยังไม่อ่าน และแจ้งเตือนอัปเดตทั้งหมดได้ในแอปและหน้าโปรไฟล์ส่วนตัว ใช้รหัส PIN 4 หลักปิดเคสส่งคืนหรือลบโพสต์ได้เอง พร้อมเสียง Chime นุ่มนวล',
    descEn:
      'Track posts, unread chats, and status updates directly inside the app and Profile, close or delete posts anytime with your 4-digit PIN, and hear subtle confirmation chimes.',
  },
  {
    number: '04',
    icon: Database,
    titleTh: 'ฐานข้อมูลกลาง Google Sheet 4 แท็บและคลัง Drive',
    titleEn: 'Unified 4-Tab Google Sheet & Drive Archive',
    descTh:
      'รวมฐานข้อมูลทั้งระบบไว้ในไฟล์ Google Sheet เดียว (รายการแจ้งเรื่องพร้อมลิงก์รูปภาพ Drive, ประวัติการเข้าใช้, รหัส PIN ผู้ใช้งาน และทีมแอดมิน) พร้อมปุ่มลัดเปิดดูสำหรับแอดมิน',
    descEn:
      'All system data—reports with Drive photo links, sign-in logs, user PIN records, and admin roster—syncs into one 4-tab Google Sheet with quick shortcuts in the Admin Hub.',
  },
  {
    number: '05',
    icon: ShieldCheck,
    titleTh: 'ระบบเชิญทีมแอดมินและยืนยันสิทธิ์ด้วยตนเอง',
    titleEn: 'Admin Team Invitations & Self-Acceptance',
    descTh:
      'แอดมินสามารถเชิญทีมผู้ดูแลเพิ่มผ่านอีเมล Google ได้โดยตรง และผู้ถูกเชิญกดปุ่ม "ยอมรับสิทธิ์แอดมิน" ด้วยตนเอง พร้อมเครื่องมือช่วยเปลี่ยน PIN และตรวจสอบประวัติการใช้งานครบวงจร',
    descEn:
      'Active Admins can invite teammates via Google email with explicit in-app invite acceptance, alongside full PIN recovery, login analytics, and database controls.',
  },
  {
    number: '06',
    icon: Globe,
    titleTh: 'รองรับสองภาษา (TH/EN) ทุกอุปกรณ์',
    titleEn: 'Bilingual Interface (TH/EN) on Any Device',
    descTh:
      'สลับภาษาไทยและภาษาอังกฤษได้ทันทีทั่วทั้งระบบเพื่อรองรับนักศึกษาและบุคลากรต่างชาติ ออกแบบให้ใช้งานสะดวกทั้งบนมือถือ แท็บเล็ต และคอมพิวเตอร์',
    descEn:
      'Switch seamlessly between Thai and English across the entire platform for international students and staff, optimized for mobile browsers and desktop screens.',
  },
];

export const AboutSystemModal: React.FC<AboutSystemModalProps> = ({ isOpen, onClose }) => {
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-3xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-900/15 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#093B24] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-full bg-white/95 p-0.5 shadow-sm flex items-center justify-center shrink-0 ring-2 ring-[#D4A017]/75">
                  <img
                    src={PNRU_LOGO_PATH}
                    alt={
                      isEn
                        ? 'Phranakhon Rajabhat University Emblem'
                        : 'ตราสัญลักษณ์มหาวิทยาลัยราชภัฏพระนคร'
                    }
                    className="h-8 w-8 object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0">
                  <h2 id="about-modal-title" className="text-base sm:text-lg font-bold text-white leading-snug">
                    {isEn ? 'About This System' : 'เกี่ยวกับระบบนี้'}
                  </h2>
                  <p className="text-xs text-[#F4CA56] font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                    <span className="whitespace-nowrap">
                      {isEn ? 'Phranakhon Rajabhat University' : 'มหาวิทยาลัยราชภัฏพระนคร'}
                    </span>
                    <span aria-hidden="true" className="opacity-70">·</span>
                    <span className="whitespace-nowrap">Smart Campus Innovation</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label={isEn ? 'Close about dialog' : 'ปิดหน้าต่างเกี่ยวกับระบบ'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto overscroll-contain p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-6 flex-1">
              {/* Hero Intro */}
              <div className="rounded-2xl bg-gradient-to-br from-[#EDF6F0] via-[#F5FAF7] to-white border border-emerald-900/12 p-5 space-y-2.5">
                <h3 className="text-lg sm:text-xl font-bold text-[#0E4D31] leading-snug [text-wrap:balance]">
                  {isEn ? (
                    <>
                      <span className="whitespace-nowrap">PNRU Lost &amp; Found:</span>{' '}
                      <span className="inline-block">A Student-Built Real-Time</span>{' '}
                      <span className="inline-block">Lost &amp; Found Innovation</span>
                    </>
                  ) : (
                    <>
                      <span className="whitespace-nowrap">PNRU Lost &amp; Found:</span>{' '}
                      <span className="inline-block">นวัตกรรมแจ้งของหาย-เก็บได้</span>{' '}
                      <span className="inline-block">จากไอเดียนักศึกษาราชภัฏพระนคร</span>
                    </>
                  )}
                </h3>
                <p className="text-sm sm:text-[15px] text-stone-700 leading-relaxed [text-wrap:pretty]">
                  {isEn ? (
                    <>
                      Everyday lost-property challenges on campus inspired{' '}
                      <strong className="text-[#0E4D31] whitespace-nowrap">PNRU Lost &amp; Found</strong>, a
                      real-time lost and found board built specifically for students and staff of{' '}
                      <span className="inline-block font-medium text-stone-800">
                        Phranakhon Rajabhat University
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      ปัญหาการทำสิ่งของสูญหายภายในรั้วมหาวิทยาลัยคือจุดเริ่มต้นของ{' '}
                      <strong className="text-[#0E4D31] whitespace-nowrap">PNRU Lost &amp; Found</strong>{' '}
                      ระบบแจ้งของหายและแจ้งเก็บได้แบบเรียลไทม์ที่ออกแบบมาเพื่อนักศึกษาและบุคลากรของ{' '}
                      <span className="inline-block font-medium text-stone-800">
                        มหาวิทยาลัยราชภัฏพระนคร
                      </span>
                      โดยเฉพาะ
                    </>
                  )}
                </p>
              </div>

              {/* Behind the Intent: Developers & Advisors */}
              <section className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-[#C89214] shrink-0" />
                  <h4 className="text-base sm:text-lg font-bold text-stone-900 leading-snug">
                    {isEn ? (
                      <>
                        <span>Behind the Project: </span>
                        <span className="inline-block">Development Team &amp; Faculty Advisors</span>
                      </>
                    ) : (
                      <>
                        <span>เบื้องหลังความตั้งใจ: </span>
                        <span className="inline-block">ทีมผู้พัฒนาและอาจารย์ที่ปรึกษา</span>
                      </>
                    )}
                  </h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
                  <div className="rounded-2xl border border-emerald-900/12 bg-white p-4 sm:p-5 space-y-2.5 shadow-[0_2px_8px_rgba(14,77,49,0.04)] flex flex-col">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#0E4D31]">
                      <Users className="w-4 h-4 text-[#C89214] shrink-0" />
                      <span>{isEn ? 'Student Creators' : 'ทีมผู้พัฒนานวัตกรรม'}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#9E700B]">
                      <span className="whitespace-nowrap">
                        {isEn ? 'Thitiwat Rattanamunee' : 'ฐิติวัฒน์ รัตนมุณี'}
                      </span>
                      <span aria-hidden="true" className="text-[#C89214]/60">·</span>
                      <span className="whitespace-nowrap">
                        {isEn ? 'Naphatsawan Chaisorn' : 'นภัสวรรณ ชัยสอน'}
                      </span>
                    </div>
                    <p className="text-sm text-stone-600 leading-relaxed [text-wrap:pretty] flex-1">
                      {isEn ? (
                        <>
                          Created by{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            Thitiwat Rattanamunee
                          </strong>{' '}
                          and{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            Naphatsawan Chaisorn
                          </strong>
                          ,{' '}
                          <span className="inline-block">English Education students</span> at the{' '}
                          <span className="inline-block">College of Teacher Education</span>,{' '}
                          <span className="inline-block">Phranakhon Rajabhat University</span>, for the
                          course{' '}
                          <strong className="text-[#0E4D31] inline-block">
                            Technology and Creative Innovation
                          </strong>
                          —turning classroom ideas into a practical tool that helps everyone on campus.
                        </>
                      ) : (
                        <>
                          แอปพลิเคชันนี้เป็นผลงานการสร้างสรรค์ของ{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            ฐิติวัฒน์ รัตนมุณี
                          </strong>{' '}
                          และ{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            นภัสวรรณ ชัยสอน
                          </strong>{' '}
                          นักศึกษา<span className="inline-block">สาขาวิชาภาษาอังกฤษ</span>{' '}
                          <span className="inline-block">วิทยาลัยการฝึกหัดครู</span>{' '}
                          <span className="inline-block">มหาวิทยาลัยราชภัฏพระนคร</span>{' '}
                          ซึ่งเป็นส่วนหนึ่งของรายวิชา{' '}
                          <strong className="text-[#0E4D31] inline-block">
                            เทคโนโลยีและการสร้างสรรค์นวัตกรรม
                          </strong>{' '}
                          ทั้งสองตั้งใจผสานทักษะด้านการศึกษาเข้ากับเทคโนโลยีสมัยใหม่
                          เพื่อเปลี่ยนแนวคิดในห้องเรียนให้กลายเป็นเครื่องมือที่ช่วยเหลือทุกคนในมหาวิทยาลัยได้จริง
                        </>
                      )}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-emerald-900/12 bg-white p-4 sm:p-5 space-y-2.5 shadow-[0_2px_8px_rgba(14,77,49,0.04)] flex flex-col">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#0E4D31]">
                      <Award className="w-4 h-4 text-[#C89214] shrink-0" />
                      <span>
                        {isEn
                          ? 'Advisors & Course Lecturers'
                          : 'อาจารย์ที่ปรึกษาและผู้รับผิดชอบรายวิชา'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#9E700B]">
                      <span className="whitespace-nowrap">
                        {isEn ? 'Ajarn Apisit Uppakij' : 'อาจารย์อภิสิทธิ์ อุปกิจ'}
                      </span>
                      <span aria-hidden="true" className="text-[#C89214]/60">·</span>
                      <span className="whitespace-nowrap">
                        {isEn ? 'Ajarn Chayakorn Satsue' : 'อาจารย์ชยกร สัตย์ซื่อ'}
                      </span>
                    </div>
                    <p className="text-sm text-stone-600 leading-relaxed [text-wrap:pretty] flex-1">
                      {isEn ? (
                        <>
                          Guided throughout development by{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            Ajarn Apisit Uppakij
                          </strong>{' '}
                          and{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            Ajarn Chayakorn Satsue
                          </strong>
                          , project advisors and course lecturers whose mentorship helped bring this
                          application to campus-ready completion.
                        </>
                      ) : (
                        <>
                          ตลอดการพัฒนา ผลงานชิ้นนี้ได้รับการดูแลและให้คำปรึกษาอย่างใกล้ชิดจาก{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            อาจารย์อภิสิทธิ์ อุปกิจ
                          </strong>{' '}
                          และ{' '}
                          <strong className="text-stone-900 whitespace-nowrap">
                            อาจารย์ชยกร สัตย์ซื่อ
                          </strong>{' '}
                          <span className="inline-block">อาจารย์ที่ปรึกษา</span>และ
                          <span className="inline-block">ผู้รับผิดชอบรายวิชา</span>{' '}
                          ที่คอยชี้แนะและผลักดันจนแอปพลิเคชันสมบูรณ์และพร้อมใช้งาน
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </section>

              {/* Key Features */}
              <section className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#C89214] shrink-0" />
                  <h4 className="text-base sm:text-lg font-bold text-stone-900">
                    {isEn ? 'Key Features Built for Everyone' : 'ฟีเจอร์เด่นที่ออกแบบมาเพื่อทุกคน'}
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {FEATURES.map((feat) => {
                    const Icon = feat.icon;
                    return (
                      <div
                        key={feat.number}
                        className="rounded-2xl border border-emerald-900/12 bg-[#FAFDFB] p-4 space-y-2 flex flex-col"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-[#0E4D31] text-[#F4CA56] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </span>
                            <h5 className="text-sm font-bold text-[#0E4D31] leading-snug [text-wrap:balance]">
                              {isEn ? feat.titleEn : feat.titleTh}
                            </h5>
                          </div>
                          <span className="text-xs font-mono font-bold text-[#9E700B] shrink-0 tabular-nums pt-0.5">
                            {feat.number}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-stone-600 leading-relaxed [text-wrap:pretty] flex-1">
                          {isEn ? feat.descEn : feat.descTh}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Footer Action */}
              <div className="pt-2 flex items-center justify-end border-t border-emerald-900/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isEn ? 'Close' : 'ปิดหน้าต่าง'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
