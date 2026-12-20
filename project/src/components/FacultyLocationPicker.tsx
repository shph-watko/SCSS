import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Building2, Check, ChevronDown, MapPin, PenLine, Search, X } from 'lucide-react';
import { getLocationLabel } from '../constants';
import { useLanguage } from '../i18n/LanguageContext';

interface FacultyLocationPickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  mode?: 'filter' | 'select';
  counts?: Record<string, number>;
  activeCountOverride?: number;
  allowCustom?: boolean;
  placeholder?: string;
}

export const FacultyLocationPicker: React.FC<FacultyLocationPickerProps> = ({
  id,
  value,
  onChange,
  options,
  mode = 'select',
  counts,
  activeCountOverride,
  allowCustom = true,
  placeholder,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isCustomInputMode, setIsCustomInputMode] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsCustomInputMode(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setIsCustomInputMode(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isCustomInputMode) {
      setTimeout(() => customInputRef.current?.focus(), 40);
    }
  }, [isCustomInputMode]);

  const filteredOptions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const thMatch = opt.toLowerCase().includes(q);
      const enMatch = getLocationLabel(opt, 'en').toLowerCase().includes(q);
      return thMatch || enMatch;
    });
  }, [options, searchTerm]);

  const trimmedSearch = searchTerm.trim();
  const hasExactPresetMatch = options.some(
    (opt) =>
      opt.toLowerCase() === trimmedSearch.toLowerCase() ||
      getLocationLabel(opt, 'en').toLowerCase() === trimmedSearch.toLowerCase()
  );
  const canApplySearchAsCustom = allowCustom && Boolean(trimmedSearch) && !hasExactPresetMatch;

  const isFilteredActive = mode === 'filter' ? value !== 'all' : Boolean(value);
  const activeCount =
    mode === 'filter' && value !== 'all'
      ? activeCountOverride ?? (counts ? counts[value] ?? 0 : undefined)
      : undefined;

  const defaultSelectPlaceholder = isEn
    ? 'Select faculty / campus location'
    : 'กดเพื่อเลือกคณะ หรือกรอกสถานที่เอง';

  const displayLabel =
    mode === 'filter'
      ? value === 'all'
        ? isEn
          ? 'Faculty / Location: All'
          : 'คณะ / สถานที่ใน มรภ.พระนคร: ทั้งหมด'
        : getLocationLabel(value, lang)
      : value
        ? getLocationLabel(value, lang)
        : placeholder || defaultSelectPlaceholder;

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setIsOpen(false);
    setSearchTerm('');
    setIsCustomInputMode(false);
    setCustomInput('');
  };

  const handleApplyCustomInput = () => {
    const cleaned = customInput.trim().slice(0, 120);
    if (!cleaned) return;
    handleSelect(cleaned);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="flex items-center gap-2">
        <button
          id={id}
          type="button"
          onClick={() => {
            setIsOpen((prev) => {
              const next = !prev;
              if (!next) setIsCustomInputMode(false);
              return next;
            });
          }}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-sm flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
            isOpen
              ? 'border-[#0E4D31] ring-2 ring-[#0E4D31]/20 bg-white text-stone-900'
              : isFilteredActive
                ? 'border-[#0E4D31]/50 bg-[#EEF6F1] text-[#0E4D31] font-semibold hover:bg-[#E4F0E8]'
                : 'border-emerald-900/15 bg-[#F6FAF7] hover:bg-white text-stone-700'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Building2
              className={`w-4 h-4 shrink-0 ${
                isFilteredActive ? 'text-[#0E4D31]' : 'text-[#C89214]'
              }`}
            />
            <span className="truncate">{displayLabel}</span>
            {typeof activeCount === 'number' && (
              <span className="px-1.5 py-0.5 rounded bg-[#0E4D31] text-white text-[11px] font-bold tabular-nums shrink-0">
                {activeCount}
              </span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-stone-500 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-[#0E4D31]' : ''
            }`}
          />
        </button>

        {mode === 'filter' && value !== 'all' && (
          <button
            type="button"
            onClick={() => handleSelect('all')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-emerald-900/15 bg-white hover:bg-stone-50 text-stone-500 hover:text-stone-800 transition-colors cursor-pointer shrink-0"
            aria-label={isEn ? 'Clear location filter' : 'ล้างตัวกรองคณะ/สถานที่'}
            title={isEn ? 'Clear location filter' : 'ล้างตัวกรองคณะ/สถานที่'}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 mt-1.5 z-40 rounded-2xl border border-emerald-900/15 bg-white shadow-xl shadow-emerald-950/15 overflow-hidden"
          >
            {/* Quick Search / Direct Custom Typing inside dropdown */}
            <div className="p-2 border-b border-stone-100 bg-[#F7FAF8]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={120}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canApplySearchAsCustom) {
                      e.preventDefault();
                      handleSelect(trimmedSearch);
                    }
                  }}
                  placeholder={
                    isEn
                      ? allowCustom
                        ? 'Search faculty or type custom location...'
                        : 'Search faculty or building...'
                      : allowCustom
                        ? 'ค้นหาคณะ หรือพิมพ์สถานที่เอง...'
                        : 'พิมพ์ชื่อคณะหรืออาคารเพื่อค้นหาเร็ว...'
                  }
                  className="w-full min-h-[36px] pl-8 pr-8 py-1.5 rounded-lg border border-stone-200 bg-white text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-[#0E4D31]"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                    aria-label={isEn ? 'Clear search' : 'ล้างคำค้นหาคณะ'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Faculty / Unit List + Custom Input Option */}
            <div
              role="listbox"
              aria-label={isEn ? 'PNRU Faculties and Campus Locations' : 'รายการคณะและหน่วยงานภายใน มรภ.พระนคร'}
              className="max-h-64 overflow-y-auto overscroll-contain divide-y divide-stone-100 p-1.5"
            >
              {mode === 'filter' && !trimmedSearch && !isCustomInputMode && (
                <button
                  type="button"
                  role="option"
                  aria-selected={value === 'all'}
                  onClick={() => handleSelect('all')}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    value === 'all'
                      ? 'bg-[#C89214]/15 text-[#7A5605] font-bold'
                      : 'text-stone-700 hover:bg-[#F3F8F5]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Building2 className="w-4 h-4 text-[#C89214] shrink-0" />
                    <span className="truncate">
                      {isEn ? 'All Faculties & Campus Areas' : 'ทุกคณะ / ทุกสถานที่ (แสดงทั้งหมด)'}
                    </span>
                  </span>
                  {value === 'all' && <Check className="w-4 h-4 text-[#9E700B] shrink-0" />}
                </button>
              )}

              {/* Quick Custom Location Action when typing a non-preset place */}
              {canApplySearchAsCustom && (
                <button
                  type="button"
                  onClick={() => handleSelect(trimmedSearch)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2 bg-[#EEF6F1] hover:bg-[#E1EFE6] text-[#0E4D31] font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <PenLine className="w-4 h-4 text-[#0E4D31] shrink-0" />
                    <span className="truncate">
                      {mode === 'filter'
                        ? isEn
                          ? `Filter by: "${trimmedSearch}"`
                          : `กรองตามสถานที่: "${trimmedSearch}"`
                        : isEn
                          ? `Use custom location: "${trimmedSearch}"`
                          : `ใช้สถานที่ที่พิมพ์เอง: "${trimmedSearch}"`}
                    </span>
                  </span>
                  <span className="text-xs font-bold text-[#9E700B] shrink-0">
                    {isEn ? 'Apply' : 'เลือก'}
                  </span>
                </button>
              )}

              {filteredOptions.length === 0 && !canApplySearchAsCustom ? (
                <p className="px-3 py-6 text-center text-xs text-stone-500">
                  {isEn ? 'No matching faculty or location found' : 'ไม่พบคณะหรือหน่วยงานที่ค้นหา'}
                </p>
              ) : (
                filteredOptions.map((loc) => {
                  const isSelected = value === loc;
                  const count = counts ? counts[loc] || 0 : undefined;
                  const locDisplay = getLocationLabel(loc, lang);
                  return (
                    <button
                      key={loc}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(loc)}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#0E4D31] text-white font-semibold'
                          : 'text-stone-800 hover:bg-[#EDF5EF] hover:text-[#0E4D31]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <MapPin
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-[#F4CA56]' : 'text-[#C89214]'
                          }`}
                        />
                        <span className="truncate">{locDisplay}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {typeof count === 'number' && count > 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[#0E4D31]/10 text-[#0E4D31]'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                        {isSelected && <Check className="w-4 h-4 text-[#F4CA56]" />}
                      </span>
                    </button>
                  );
                })
              )}

              {/* Dedicated Custom Location Trigger / Inline Form */}
              {allowCustom && (
                <div className="pt-1">
                  {!isCustomInputMode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomInput(
                          value && value !== 'all' && !options.includes(value) ? value : trimmedSearch
                        );
                        setIsCustomInputMode(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2 text-[#0E4D31] bg-[#F7FAF8] hover:bg-[#EDF5EF] font-semibold transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <PenLine className="w-4 h-4 text-[#C89214] shrink-0" />
                        <span className="truncate">
                          {isEn
                            ? 'Other / Enter custom location'
                            : 'อื่นๆ / กรอกสถานที่เอง (หากไม่มีในรายการ)'}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-[#F4F9F5] border border-emerald-900/15 space-y-2">
                      <label className="block text-xs font-semibold text-[#0E4D31]">
                        {mode === 'filter'
                          ? isEn
                            ? 'Type building or place name to filter'
                            : 'พิมพ์ชื่อสถานที่หรืออาคารที่ต้องการค้นหา'
                          : isEn
                            ? 'Enter custom place (e.g. Bldg 15, Sports Field, Room 304)'
                            : 'ระบุสถานที่เอง (เช่น ตึก 15, สนามฟุตบอล, ห้อง 304)'}
                      </label>
                      <input
                        ref={customInputRef}
                        type="text"
                        maxLength={120}
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCustomInput();
                          }
                        }}
                        placeholder={isEn ? 'Type location name...' : 'พิมพ์ชื่อสถานที่...'}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#0E4D31]/25 focus:border-[#0E4D31]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsCustomInputMode(false)}
                          className="min-h-[36px] px-3 py-1 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-600 hover:bg-stone-50 cursor-pointer"
                        >
                          {isEn ? 'Cancel' : 'ยกเลิก'}
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyCustomInput}
                          disabled={!customInput.trim()}
                          className="min-h-[36px] px-3.5 py-1 rounded-lg bg-[#0E4D31] hover:bg-[#0B3D27] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          {mode === 'filter'
                            ? isEn
                              ? 'Filter'
                              : 'กรองสถานที่นี้'
                            : isEn
                              ? 'Use location'
                              : 'ใช้สถานที่นี้'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
