import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  PackageCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { getCategoryLabel, ITEM_CATEGORIES, PNRU_LOCATIONS } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';
import { createLostFoundItem } from '../services/lostFoundService';
import { ItemCategory, ItemType } from '../types';
import {
  compressImageFile,
  formatDateTimeThai,
  formatFileSize,
} from '../utils/imageAndCrypto';
import { FacultyLocationPicker } from './FacultyLocationPicker';

interface ReportFormModalProps {
  isOpen: boolean;
  authUser: User | null;
  isSigningIn: boolean;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const ReportFormModal: React.FC<ReportFormModalProps> = ({
  isOpen,
  authUser,
  isSigningIn,
  onSignIn,
  onClose,
  onSuccess,
  onError,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [type, setType] = useState<ItemType>('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('it');
  const [hasManualCategory, setHasManualCategory] = useState(false);
  const [isAiCategorizing, setIsAiCategorizing] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<{
    category: ItemCategory;
    reason: string;
  } | null>(null);
  const [aiError, setAiError] = useState('');

  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [contact, setContact] = useState('');
  const [pin, setPin] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageStats, setImageStats] = useState<string>('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [currentDateTime, setCurrentDateTime] = useState<Date>(() => new Date());

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live automatic date & time display while modal is open
  useEffect(() => {
    if (!isOpen) return;
    setCurrentDateTime(new Date());
    const timer = setInterval(() => {
      setCurrentDateTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  // Automatic AI categorization when user types item title
  useEffect(() => {
    if (!isOpen || !authUser) return;

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setIsAiCategorizing(false);
      setAiSuggestion(null);
      setAiError('');
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsAiCategorizing(true);
      setAiError('');
      try {
        const res = await fetch('/api/ai/categorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: trimmedTitle,
            description: description.trim().slice(0, 300),
          }),
          signal: controller.signal,
        });

        const data = (await res.json().catch(() => ({}))) as {
          category?: ItemCategory;
          reason?: string;
          error?: string;
        };

        if (!res.ok || !data.category) {
          throw new Error(
            data.error ||
              (isEn ? 'Auto-categorization unavailable' : 'ไม่สามารถจัดหมวดหมู่อัตโนมัติได้')
          );
        }

        setAiSuggestion({
          category: data.category,
          reason: data.reason || '',
        });

        if (!hasManualCategory) {
          setCategory(data.category);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setAiError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Could not connect to AI'
              : 'ไม่สามารถเชื่อมต่อ AI ได้'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsAiCategorizing(false);
        }
      }
    }, 600);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [title, description, isOpen, authUser, hasManualCategory, isEn]);

  const resetForm = () => {
    setType('lost');
    setTitle('');
    setCategory('it');
    setHasManualCategory(false);
    setAiSuggestion(null);
    setAiError('');
    setIsAiCategorizing(false);
    setLocation('');
    setDescription('');
    setContact('');
    setPin('');
    setImageDataUrl('');
    setImageStats('');
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError(isEn ? 'Please choose an image file only' : 'กรุณาเลือกไฟล์รูปภาพเท่านั้น');
      return;
    }

    setIsCompressing(true);
    setFormError('');
    try {
      const result = await compressImageFile(file);
      setImageDataUrl(result.dataUrl);
      setImageStats(
        isEn
          ? `Ready: ${result.width}×${result.height}px (${formatFileSize(result.compressedBytes)})`
          : `แนบรูปภาพเรียบร้อย ${result.width}×${result.height}px (${formatFileSize(result.compressedBytes)})`
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not prepare image'
            : 'ไม่สามารถเตรียมรูปภาพได้'
      );
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!navigator.onLine) {
      setFormError(
        isEn
          ? 'Please connect to the internet or Wi-Fi before submitting.'
          : 'กรุณาเชื่อมต่ออินเทอร์เน็ตหรือ Wi-Fi ก่อนส่งประกาศ'
      );
      return;
    }
    if (!authUser) {
      setFormError(
        isEn
          ? 'Please sign in before posting.'
          : 'กรุณาเข้าสู่ระบบก่อนส่งประกาศ'
      );
      return;
    }
    if (!title.trim()) {
      setFormError(isEn ? 'Please enter the item name.' : 'กรุณากรอกชื่อสิ่งของ');
      return;
    }
    if (!location.trim()) {
      setFormError(
        isEn
          ? 'Please select or enter a PNRU campus location.'
          : 'กรุณาเลือกหรือระบุสถานที่ภายใน มรภ.พระนคร'
      );
      return;
    }
    if (!contact.trim()) {
      setFormError(
        isEn
          ? 'Please enter contact details (e.g. Line ID, phone, or IG).'
          : 'กรุณาระบุช่องทางติดต่อ (เช่น Line ID, เบอร์โทร หรือ IG)'
      );
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setFormError(
        isEn
          ? 'Please set a 4-digit numeric PIN (e.g. 1234).'
          : 'กรุณาตั้งรหัส PIN เป็นตัวเลข 4 หลัก (เช่น 1234)'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await createLostFoundItem({
        type,
        title,
        category,
        location,
        description,
        contact,
        imageUrl: imageDataUrl || undefined,
        pin,
      });

      onSuccess(
        type === 'lost'
          ? isEn
            ? 'Lost item report posted successfully.'
            : 'บันทึกประกาศแจ้งของหายเรียบร้อยแล้ว'
          : isEn
            ? 'Found item report posted successfully.'
            : 'บันทึกประกาศแจ้งเก็บได้เรียบร้อยแล้ว'
      );
      resetForm();
      onClose();
    } catch (err) {
      let friendlyMsg = isEn
        ? 'Could not save report. Please try again.'
        : 'เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง';
      if (err instanceof Error && !err.message.trim().startsWith('{')) {
        friendlyMsg = err.message;
      }
      setFormError(friendlyMsg);
      onError(friendlyMsg);
    } finally {
      setIsSubmitting(false);
    }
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
          aria-labelledby="report-modal-title"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-emerald-900/15"
          >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#0A3D26] via-[#0E4D31] to-[#135D3C] border-b-2 border-[#D4A017]/80 text-white shrink-0">
          <div>
            <h2 id="report-modal-title" className="text-lg font-bold text-white">
              {isEn ? 'Report Lost / Found Item' : 'แจ้งของหาย / แจ้งเก็บได้'}
            </h2>
            <p className="text-xs text-emerald-100/90 mt-0.5">
              {isEn
                ? 'Sign in first — AI will automatically categorize your item.'
                : 'ต้องเข้าสู่ระบบก่อนแจ้งเรื่อง และระบบจะช่วยจัดหมวดหมู่อัตโนมัติด้วย AI'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-emerald-100 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            aria-label={isEn ? 'Close modal' : 'ปิดหน้าต่าง'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Gate when user has not signed in yet */}
        {!authUser ? (
          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#0E4D31]/10 text-[#0E4D31] flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-sm mx-auto">
              <h3 className="text-base font-bold text-stone-900">
                {isEn ? 'Sign in required to post' : 'กรุณาเข้าสู่ระบบก่อนแจ้งเรื่อง'}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                {isEn
                  ? 'Sign in with any Google email account to confirm your identity, then fill out the form and upload a photo.'
                  : 'เข้าสู่ระบบด้วย Google อีเมล (รองรับทุกโดเมน) เพื่อยืนยันตัวตนผู้แจ้ง จากนั้นจึงสามารถกรอกข้อมูลและแนบรูปภาพได้ทันที'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center justify-center gap-2.5 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] shadow-sm text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isEn ? 'Sign In with Google Email' : 'เข้าสู่ระบบด้วย Google อีเมล'}</span>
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
          /* Scrollable Form */
          <form
            onSubmit={handleSubmit}
            noValidate
            className="overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 flex-1"
          >
            {/* Signed-in reporter & automatic timestamp notice */}
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs font-medium text-[#0E4D31] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <span className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isEn ? 'Reporter: ' : 'ผู้แจ้ง: '}
                  {authUser.email}
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-[#0E4D31]/90 tabular-nums shrink-0 whitespace-nowrap">
                <Clock className="w-3.5 h-3.5 text-[#C89214] shrink-0" />
                <span>
                  {isEn ? 'Reported at: ' : 'วันที่และเวลาแจ้ง: '}
                  {formatDateTimeThai(currentDateTime, true, lang)}
                </span>
              </span>
            </div>

            {formError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Type Segmented Selector */}
            <div>
              <label className="block text-sm font-semibold text-stone-800 mb-2">
                {isEn ? 'Report Type' : 'ประเภทการแจ้ง'} <span className="text-red-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setType('lost')}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    type === 'lost'
                      ? 'bg-red-50 border-red-400 text-red-800 shadow-sm'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <AlertCircle className="w-4 h-4" />
                  <span>{isEn ? 'Lost Item' : 'แจ้งของหาย'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setType('found')}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    type === 'found'
                      ? 'bg-emerald-50 border-[#0E4D31] text-[#0E4D31] shadow-sm'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>{isEn ? 'Found Item' : 'แจ้งเก็บได้'}</span>
                </button>
              </div>
            </div>

            {/* Item Title & AI Auto-Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="item-title" className="block text-sm font-semibold text-stone-800 mb-1.5">
                  {isEn ? 'Item Name' : 'ชื่อสิ่งของ'} <span className="text-red-600">*</span>
                </label>
                <input
                  id="item-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isEn
                      ? 'e.g. Silver iPad Air, Brown wallet, Car key'
                      : 'เช่น iPad Air สีเงิน, กระเป๋าสตางค์สีน้ำตาล, กุญแจรถ'
                  }
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-sm font-semibold text-stone-800">
                    {isEn ? 'Category' : 'หมวดหมู่สิ่งของ'}
                  </label>
                  <div className="flex items-center gap-1.5 text-xs">
                    {isAiCategorizing ? (
                      <span className="inline-flex items-center gap-1 text-[#0E4D31] font-medium">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{isEn ? 'AI categorizing...' : 'AI กำลังจัดหมวดหมู่อัตโนมัติ...'}</span>
                      </span>
                    ) : aiSuggestion ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHasManualCategory(false);
                          setCategory(aiSuggestion.category);
                        }}
                        className="inline-flex items-center gap-1 text-[#9E700B] hover:text-[#7A5605] font-medium cursor-pointer"
                        title={
                          aiSuggestion.reason ||
                          (isEn ? 'Apply AI suggested category' : 'ใช้หมวดหมู่ที่ AI แนะนำ')
                        }
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {isEn ? 'AI Match: ' : 'AI จัดหมวด: '}
                          {getCategoryLabel(aiSuggestion.category, lang)}
                          {aiSuggestion.reason ? ` (${aiSuggestion.reason})` : ''}
                        </span>
                      </button>
                    ) : aiError ? (
                      <span className="text-stone-400">{aiError}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-stone-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {isEn
                            ? 'Type item name for AI category suggestion'
                            : 'พิมพ์ชื่อสิ่งของเพื่อจัดหมวดหมู่อัตโนมัติ'}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {ITEM_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setHasManualCategory(true);
                        setCategory(cat.id);
                      }}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        category === cat.id
                          ? 'bg-[#0E4D31] text-white border-[#0E4D31]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {getCategoryLabel(cat.id, lang)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scrollable Click-to-Open Faculty / Campus Location Picker */}
            <div className="space-y-2">
              <label htmlFor="item-location-picker" className="block text-sm font-semibold text-stone-800">
                {isEn
                  ? 'Faculty / Department or PNRU Campus Location'
                  : 'คณะ / หน่วยงาน หรือสถานที่ใน มรภ.พระนคร'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <FacultyLocationPicker
                id="item-location-picker"
                mode="select"
                value={location}
                onChange={(selectedLoc) => setLocation(selectedLoc)}
                options={PNRU_LOCATIONS}
                placeholder={
                  isEn
                    ? 'Tap to choose faculty or enter custom spot'
                    : 'กดเพื่อเลือกคณะ หรือกรอกสถานที่เอง'
                }
              />
              <input
                id="item-location"
                type="text"
                maxLength={120}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={
                  isEn
                    ? 'Or type specific location (e.g. Building 15, Room 304)'
                    : 'หรือพิมพ์/เพิ่มเติมสถานที่เอง (เช่น ตึก 15, ห้อง 304 ชั้น 3)'
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
              />
            </div>

            {/* Description */}
            <div>
              <label htmlFor="item-desc" className="block text-sm font-semibold text-stone-800 mb-1.5">
                {isEn ? 'Additional Details' : 'รายละเอียดเพิ่มเติม'}
              </label>
              <textarea
                id="item-desc"
                rows={3}
                maxLength={800}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isEn
                    ? 'Color, distinctive marks, time lost/found...'
                    : 'ระบุสี ตำหนิ จุดสังเกต หรือช่วงเวลาที่ทำหาย/เก็บได้...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31] resize-none"
              />
            </div>

            {/* Contact */}
            <div>
              <label htmlFor="item-contact" className="block text-sm font-semibold text-stone-800 mb-1.5">
                {isEn ? 'Contact Information' : 'ช่องทางติดต่อกลับ'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="item-contact"
                type="text"
                maxLength={120}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={
                  isEn
                    ? 'e.g. Line: your.id, Tel: 08x-xxx-xxxx, IG: @yourname'
                    : 'เช่น Line: your.id, โทร 08x-xxx-xxxx, IG: @yourname'
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
              />
            </div>

            {/* Direct Item Photo Upload (No Drive login required for reporters) */}
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-stone-800">
                {isEn
                  ? 'Item Photo (Optional)'
                  : 'รูปภาพสิ่งของ (ไม่บังคับ)'}
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {!imageDataUrl ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isCompressing}
                  className="w-full min-h-[96px] border-2 border-dashed border-stone-300 hover:border-[#0E4D31] rounded-xl bg-stone-50/70 hover:bg-emerald-50/30 flex flex-col items-center justify-center gap-1.5 p-4 text-stone-600 transition-colors cursor-pointer"
                >
                  {isCompressing ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin text-[#0E4D31]" />
                      <span className="text-xs font-medium">
                        {isEn ? 'Preparing image...' : 'กำลังเตรียมรูปภาพ...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[#0E4D31] font-medium text-sm">
                        <Camera className="w-4 h-4" />
                        <ImagePlus className="w-4 h-4" />
                        <span>
                          {isEn ? 'Take Photo or Choose Image' : 'ถ่ายรูป หรือ เลือกรูปจากเครื่อง'}
                        </span>
                      </div>
                      <span className="text-xs text-stone-500 text-center">
                        {isEn
                          ? 'Supports camera or photo library — attach directly.'
                          : 'รองรับการถ่ายรูปจากกล้องหรือเลือกรูปจากคลังภาพ (แนบได้ทันที)'}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <div className="rounded-xl border border-stone-200 p-3 bg-stone-50 space-y-2">
                  <div className="relative aspect-[16/10] rounded-lg overflow-hidden bg-stone-200">
                    <img
                      src={imageDataUrl}
                      alt={isEn ? 'Item photo preview' : 'ตัวอย่างรูปสิ่งของ'}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImageDataUrl('');
                        setImageStats('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="absolute top-2 right-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-black/65 text-white hover:bg-black/80 cursor-pointer"
                      aria-label={isEn ? 'Remove photo' : 'ลบรูปภาพ'}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-stone-600">{imageStats}</p>
                </div>
              )}
            </div>

            {/* 4-Digit Self-Service PIN */}
            <div className="p-4 rounded-xl bg-[#0E4D31]/5 border border-[#0E4D31]/15">
              <label
                htmlFor="item-pin"
                className="flex items-center gap-2 text-sm font-semibold text-[#0E4D31] mb-1 leading-snug"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {isEn ? (
                    <>
                      Set <span className="whitespace-nowrap">4-Digit</span> Self-Service PIN
                    </>
                  ) : (
                    <>
                      ตั้งรหัส <span className="whitespace-nowrap">PIN 4 หลัก</span>สำหรับจัดการโพสต์เอง
                    </>
                  )}
                </span>
                <span className="text-red-600">*</span>
              </label>
              <p className="text-xs text-stone-600 mb-3 leading-relaxed [text-wrap:pretty]">
                {isEn ? (
                  <>
                    Keep this <span className="whitespace-nowrap font-medium">4-digit code</span> to
                    mark the item as Returned or delete your post without waiting for an admin.
                  </>
                ) : (
                  <>
                    เก็บตัวเลข 4 หลักนี้ไว้ใช้กด{' '}
                    <span className="inline-block font-medium text-stone-800">
                      "ส่งคืนเจ้าของแล้ว (ปิดเคส)"
                    </span>{' '}
                    หรือ <span className="whitespace-nowrap font-medium text-stone-800">"ลบโพสต์"</span>{' '}
                    ด้วยตนเองโดยไม่ต้องรอแอดมิน
                  </>
                )}
              </p>
              <input
                id="item-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={isEn ? '4 digits e.g. 1234' : 'กรอกเลข 4 หลัก เช่น 1234'}
                className="w-full sm:w-48 min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white font-mono text-base tracking-[0.35em] text-center focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/30 focus:border-[#0E4D31]"
              />
            </div>

            {/* Submit Footer */}
            <div className="pt-2 pb-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-stone-200 text-stone-700 text-sm font-medium hover:bg-stone-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isEn ? 'Cancel' : 'ยกเลิก'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isCompressing}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'กำลังบันทึก...'
                    : isEn
                      ? 'Post Now'
                      : 'โพสต์ประกาศทันที'}
                </span>
              </button>
            </div>
          </form>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
