import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Laptop,
  MapPin,
  MessageCircle,
  Package,
  PackageCheck,
  Pencil,
  ShieldCheck,
  Share2,
  Trash2,
  UserRound,
  Wallet,
  ZoomIn,
} from 'lucide-react';
import { getCategoryLabel, getLocationLabel } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';
import { ItemCategory, LostFoundItem } from '../types';
import { formatDateTimeThai, formatRelativeTimeThai } from '../utils/imageAndCrypto';

interface ItemCardProps {
  item: LostFoundItem;
  index?: number;
  isAdmin: boolean;
  isOwner?: boolean;
  chatCount?: number;
  isHighlighted?: boolean;
  onCopyContact: (contact: string) => void;
  onShareItem: (item: LostFoundItem) => void;
  onOpenChat: (item: LostFoundItem) => void;
  onPreviewImage: (imageUrl: string, title: string) => void;
  onRequestPinAction: (item: LostFoundItem, action: 'return' | 'delete') => void;
  onAdminEdit: (item: LostFoundItem) => void;
  onAdminCloseCase: (item: LostFoundItem) => void;
  onAdminDelete: (item: LostFoundItem) => void;
}

function CategoryFallbackIcon({ category }: { category: ItemCategory }) {
  const iconClass = 'w-10 h-10 text-[#0E4D31]/40';
  switch (category) {
    case 'it':
      return <Laptop className={iconClass} />;
    case 'wallet':
      return <Wallet className={iconClass} />;
    case 'keys':
      return <KeyRound className={iconClass} />;
    case 'personal':
      return <UserRound className={iconClass} />;
    default:
      return <Package className={iconClass} />;
  }
}

export const ItemCard: React.FC<ItemCardProps> = ({
  item,
  index = 0,
  isAdmin,
  isOwner = false,
  chatCount = 0,
  isHighlighted,
  onCopyContact,
  onShareItem,
  onOpenChat,
  onPreviewImage,
  onRequestPinAction,
  onAdminEdit,
  onAdminCloseCase,
  onAdminDelete,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [imgError, setImgError] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const isReturned = item.status === 'returned';

  const statusBadge = (() => {
    if (item.status === 'lost') {
      return {
        label: isEn ? 'Lost' : 'ของหาย',
        classes: 'bg-red-50 text-red-700 border-red-200',
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (item.status === 'found') {
      return {
        label: isEn ? 'Found' : 'เก็บได้',
        classes: 'bg-emerald-50 text-[#0E4D31] border-emerald-200',
        icon: <PackageCheck className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    return {
      label: isEn ? 'Returned' : 'ส่งคืนแล้ว',
      classes: 'bg-sky-50 text-sky-700 border-sky-200',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
    };
  })();

  const [useFallbackUrl, setUseFallbackUrl] = useState(false);
  const displayImageUrl = !useFallbackUrl
    ? item.driveImageUrl || item.imageUrl
    : item.imageUrl !== item.driveImageUrl
      ? item.imageUrl
      : undefined;
  const hasValidImage = Boolean(displayImageUrl) && !imgError;
  const categoryLabel = getCategoryLabel(item.category, lang);
  const locationLabel = getLocationLabel(item.location, lang);

  const staggerDelay = prefersReducedMotion
    ? 0
    : Math.min((index % 3) * 0.09 + Math.floor(index / 3) * 0.06, 0.28);

  const chatButtonLabel = isOwner
    ? isEn
      ? chatCount > 0
        ? `Handover Chat (${chatCount})`
        : 'Handover Chat'
      : chatCount > 0
        ? `แชทผู้ติดต่อ (${chatCount})`
        : 'แชทนัดส่งคืน'
    : isEn
      ? chatCount > 0
        ? 'Continue Chat'
        : 'Chat / Arrange Return'
      : chatCount > 0
        ? 'เปิดแชทต่อ'
        : 'แชทนัดรับ-ส่งคืน';

  return (
    <motion.article
      id={`item-${item.id}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 36, scale: 0.96 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.1, margin: '0px 0px -24px 0px' }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10, scale: 0.98 }}
      transition={{
        duration: 0.52,
        delay: staggerDelay,
        ease: [0.16, 1, 0.3, 1],
      }}
      whileHover={
        prefersReducedMotion
          ? undefined
          : { y: -5, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }
      }
      whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
      className={`group flex flex-col bg-white rounded-2xl border transition-shadow duration-200 overflow-hidden will-change-transform ${
        isHighlighted
          ? 'ring-2 ring-[#D4A017] border-[#D4A017] shadow-lg shadow-amber-900/10'
          : 'border-emerald-900/12 hover:border-[#0E4D31]/40 shadow-[0_2px_10px_rgba(14,77,49,0.06)] hover:shadow-xl hover:shadow-emerald-950/12'
      } ${isReturned ? 'opacity-80 hover:opacity-100 bg-[#F4F8F5]' : ''}`}
    >
      {/* Photo Area (4:3) */}
      <div className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden">
        {hasValidImage ? (
          <button
            type="button"
            onClick={() => onPreviewImage(displayImageUrl!, item.title)}
            className="w-full h-full block relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D31] cursor-zoom-in"
            aria-label={isEn ? `Zoom image ${item.title}` : `ขยายดูภาพ ${item.title}`}
          >
            <img
              src={displayImageUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => {
                if (!useFallbackUrl && item.driveImageUrl && item.imageUrl) {
                  setUseFallbackUrl(true);
                } else {
                  setImgError(true);
                }
              }}
              className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                isReturned ? 'grayscale-[25%]' : ''
              }`}
              loading="lazy"
            />
            <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-sm text-white text-xs font-medium opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              <ZoomIn className="w-3.5 h-3.5" />
              {isEn ? 'Zoom' : 'ขยายภาพ'}
            </span>
          </button>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#DCEBE2] via-[#EBF4EE] to-[#D4E6DC] px-4 text-center">
            <CategoryFallbackIcon category={item.category} />
            <span className="mt-2 text-xs font-medium text-[#0E4D31]/70 flex flex-wrap items-center justify-center gap-x-1">
              <span className="whitespace-nowrap">{categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{isEn ? 'No photo' : 'ไม่มีภาพประกอบ'}</span>
            </span>
          </div>
        )}

        {/* Status Badge (Top-Left) */}
        <div className="absolute top-3 left-3">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold shadow-sm backdrop-blur-sm ${statusBadge.classes}`}
          >
            {statusBadge.icon}
            <span>{statusBadge.label}</span>
          </span>
        </div>

        {/* Share Quick Button (Top-Right) */}
        <button
          type="button"
          onClick={() => onShareItem(item)}
          className="absolute top-2.5 right-2.5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/90 hover:bg-white text-stone-700 border border-stone-200/80 shadow-sm transition-colors cursor-pointer"
          title={isEn ? 'Share post' : 'แชร์โพสต์นี้'}
          aria-label={isEn ? 'Share post' : 'แชร์โพสต์นี้'}
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Card Body */}
      <div className="flex-1 flex flex-col p-4 sm:p-5">
        {/* Clean Unboxed Metadata & Automatic Date/Time */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 mb-1">
          <span className="font-medium text-stone-600 whitespace-nowrap">{categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{formatRelativeTimeThai(item.createdAt, lang)}</span>
          {item.isDemo && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#9E700B] font-medium whitespace-nowrap">
                {isEn ? 'Demo (PIN: 1234)' : 'ตัวอย่าง (PIN: 1234)'}
              </span>
            </>
          )}
        </div>
        <div className="flex items-start gap-1.5 text-xs text-stone-500 tabular-nums mb-2">
          <Clock className="w-3.5 h-3.5 text-[#0E4D31]/70 shrink-0 mt-0.5" />
          <span className="leading-snug">
            {isEn ? 'Reported ' : 'แจ้งเมื่อ '}
            <span className="whitespace-nowrap">
              {formatDateTimeThai(item.createdAt, false, lang)}
            </span>
          </span>
        </div>

        <h3 className="text-base sm:text-[17px] font-semibold text-stone-900 leading-snug mb-2 line-clamp-2 [text-wrap:balance]">
          {item.title}
        </h3>

        <div className="flex items-start gap-1.5 text-sm font-medium text-[#0E4D31] mb-2.5">
          <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[#C89214]" />
          <span className="leading-snug [text-wrap:pretty]">{locationLabel}</span>
        </div>

        <p className="text-sm text-stone-600 leading-relaxed line-clamp-3 mb-4 flex-1 [text-wrap:pretty]">
          {item.description || (isEn ? 'No additional details' : 'ไม่มีรายละเอียดเพิ่มเติม')}
        </p>

        {isReturned && item.returnNote && (
          <p className="text-xs text-[#0E4D31] font-medium mb-3 line-clamp-2 [text-wrap:pretty]">
            {isEn ? 'Return note: ' : 'หมายเหตุส่งคืน: '}
            {item.returnNote}
          </p>
        )}

        {/* Fast Contact & Real-Time Handover Chat */}
        <div className="pt-3 border-t border-emerald-900/10 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onCopyContact(item.contact)}
              className={`flex-1 min-w-[130px] min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isReturned
                  ? 'bg-emerald-50/70 text-[#0E4D31]/80 hover:bg-emerald-100'
                  : 'bg-[#0E4D31] text-white hover:bg-[#0B3D27] shadow-sm shadow-emerald-950/10'
              }`}
              title={item.contact}
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.contact}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenChat(item)}
              className={`flex-1 min-w-[140px] min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                chatCount > 0
                  ? 'border-[#D4A017] bg-[#FFF8E5] hover:bg-[#FDF0CC] text-[#7A5605]'
                  : 'border-[#0E4D31]/25 bg-[#F4F9F5] hover:bg-[#E7F2EB] text-[#0E4D31]'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{chatButtonLabel}</span>
            </button>
          </div>

          {/* Admin Full-Control Bar vs Self-Service PIN Controls */}
          {isAdmin ? (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-[#9E700B]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn ? 'Admin Controls (No PIN needed)' : 'สิทธิ์ผู้ดูแลระบบ (ไม่ต้องใช้ PIN)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {!isReturned && (
                  <button
                    type="button"
                    onClick={() => onAdminCloseCase(item)}
                    className="flex-1 min-w-[110px] min-h-[38px] px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#0E4D31] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{isEn ? 'Close Case' : 'ปิดเคสทันที'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAdminEdit(item)}
                  className="flex-1 sm:flex-initial min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Edit / PIN' : 'แก้ไข / รหัส PIN'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdminDelete(item)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Delete' : 'ลบ'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {!isReturned ? (
                <button
                  type="button"
                  onClick={() => onRequestPinAction(item, 'return')}
                  className="flex-1 min-w-[168px] min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-[#0E4D31] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Mark Returned (PIN)' : 'ส่งคืนเจ้าของแล้ว (ปิดเคส)'}</span>
                </button>
              ) : (
                <span className="flex-1 min-w-[140px] min-h-[40px] px-3 py-1.5 rounded-xl bg-sky-50/70 text-sky-700 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Returned & Closed' : 'ปิดเคสส่งคืนสำเร็จ'}</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => onRequestPinAction(item, 'delete')}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-200 hover:border-red-200 hover:bg-red-50 text-stone-500 hover:text-red-700 text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                aria-label={isEn ? 'Delete post' : 'ลบโพสต์'}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Delete' : 'ลบโพสต์'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
};
