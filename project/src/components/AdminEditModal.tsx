import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { ITEM_CATEGORIES, PNRU_LOCATIONS } from '../constants';
import { adminResetItemPin, adminUpdateItem } from '../services/lostFoundService';
import { ItemCategory, ItemStatus, ItemType, LostFoundItem } from '../types';
import { FacultyLocationPicker } from './FacultyLocationPicker';

interface AdminEditModalProps {
  item: LostFoundItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const AdminEditModal: React.FC<AdminEditModalProps> = ({
  item,
  onClose,
  onSuccess,
  onError,
}) => {
  const [type, setType] = useState<ItemType>('lost');
  const [status, setStatus] = useState<ItemStatus>('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('it');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [contact, setContact] = useState('');
  const [newPin, setNewPin] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pinNotice, setPinNotice] = useState('');

  useEffect(() => {
    if (item) {
      setType(item.type);
      setStatus(item.status);
      setTitle(item.title);
      setCategory(item.category);
      setLocation(item.location);
      setDescription(item.description);
      setContact(item.contact);
      setNewPin('');
      setErrorMsg('');
      setPinNotice('');
    }
  }, [item]);

  const handleResetPinOnly = async () => {
    if (!item) return;
    setErrorMsg('');
    setPinNotice('');

    if (!/^\d{4}$/.test(newPin.trim())) {
      setErrorMsg('กรุณากรอกรหัส PIN ใหม่เป็นตัวเลข 4 หลัก');
      return;
    }

    setIsResettingPin(true);
    try {
      await adminResetItemPin(item.id, newPin.trim(), {
        title: title.trim() || item.title,
        authorUid: item.authorUid,
        authorEmail: item.authorEmail,
      });
      setPinNotice(`ตั้งรหัส PIN ใหม่เป็น "${newPin.trim()}" เรียบร้อยแล้ว`);
      onSuccess(`เปลี่ยนรหัส PIN สำหรับ "${item.title}" เป็น ${newPin.trim()} แล้ว`);
      setNewPin('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนรหัส PIN ได้';
      setErrorMsg(msg);
      onError(msg);
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setErrorMsg('');
    setPinNotice('');

    if (!title.trim() || !location.trim() || !contact.trim()) {
      setErrorMsg('กรุณากรอกชื่อสิ่งของ สถานที่ และช่องทางติดต่อให้ครบถ้วน');
      return;
    }

    const trimmedPin = newPin.trim();
    if (trimmedPin.length > 0 && !/^\d{4}$/.test(trimmedPin)) {
      setErrorMsg('หากต้องการเปลี่ยนรหัส PIN กรุณากรอกตัวเลขให้ครบ 4 หลัก');
      return;
    }

    setIsSaving(true);
    try {
      await adminUpdateItem(item.id, {
        type,
        status,
        title,
        category,
        location,
        description,
        contact,
      });
      if (/^\d{4}$/.test(trimmedPin)) {
        await adminResetItemPin(item.id, trimmedPin, {
          title: title.trim() || item.title,
          authorUid: item.authorUid,
          authorEmail: item.authorEmail,
        });
        onSuccess(`อัปเดตข้อมูลและเปลี่ยนรหัส PIN ใหม่ (${trimmedPin}) เรียบร้อยแล้ว`);
      } else {
        onSuccess('อัปเดตข้อมูลโพสต์เรียบร้อยแล้ว');
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถแก้ไขข้อมูลได้';
      setErrorMsg(msg);
      onError(msg);
    } finally {
      setIsSaving(false);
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
            className="w-full sm:max-w-lg max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden"
          >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
          <div className="flex items-center gap-2 text-[#0E4D31]">
            <ShieldCheck className="w-5 h-5 text-[#C89214]" />
            <h3 className="text-base font-bold text-stone-900">
              แก้ไขประกาศ &amp; เปลี่ยนรหัส PIN (แอดมิน)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 cursor-pointer"
            aria-label="ปิด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} noValidate className="overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          {/* Reset Device/Post 4-Digit PIN Section */}
          <div className="p-3.5 rounded-xl bg-[#C89214]/10 border border-[#C89214]/35 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#7A5605] leading-snug">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>
                เปลี่ยนรหัส <span className="whitespace-nowrap">PIN 4 หลัก</span>ของอุปกรณ์ (กรณีผู้แจ้งลืมรหัส)
              </span>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed [text-wrap:pretty]">
              กำหนดรหัส <span className="whitespace-nowrap font-medium">PIN 4 หลัก</span>ใหม่
              เพื่อให้เจ้าของอุปกรณ์ใช้กดส่งคืนหรือลบโพสต์นี้ได้
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="รหัส PIN ใหม่ 4 หลัก"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-stone-300 bg-white text-sm font-mono tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-[#C89214]/40 focus:border-[#C89214]"
              />
              <button
                type="button"
                onClick={handleResetPinOnly}
                disabled={isResettingPin || newPin.length !== 4}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E700B] hover:bg-[#7A5605] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isResettingPin && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>เปลี่ยน PIN ทันที</span>
              </button>
            </div>
            {pinNotice && (
              <p className="text-xs font-semibold text-[#0E4D31]">{pinNotice}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">ประเภท</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ItemType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm bg-white"
              >
                <option value="lost">แจ้งของหาย</option>
                <option value="found">แจ้งเก็บได้</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">สถานะปัจจุบัน</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ItemStatus)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm bg-white"
              >
                <option value="lost">ของหาย</option>
                <option value="found">เก็บได้</option>
                <option value="returned">ส่งคืนแล้ว</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">ชื่อสิ่งของ</label>
            <input
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">หมวดหมู่</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm bg-white"
            >
              {ITEM_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-stone-700">สถานที่ / คณะ</label>
            <FacultyLocationPicker
              mode="select"
              value={location}
              onChange={(selectedLoc) => setLocation(selectedLoc)}
              options={PNRU_LOCATIONS}
              placeholder="กดเพื่อเลือกคณะ หรือกรอกสถานที่เอง"
            />
            <input
              type="text"
              maxLength={120}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="หรือพิมพ์สถานที่เอง..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">รายละเอียด</label>
            <textarea
              rows={3}
              maxLength={800}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">ช่องทางติดต่อ</label>
            <input
              type="text"
              maxLength={120}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0E4D31] hover:bg-[#0B3D27] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>บันทึกการแก้ไข</span>
            </button>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
