import { ItemCategory } from './types';

export const PNRU_LOGO_PATH = '/assets/aistudio/_________________________________________97f1c9ca.png';

export const PNRU_LOCATIONS: string[] = [
  'วิทยาลัยการฝึกหัดครู',
  'คณะมนุษยศาสตร์และสังคมศาสตร์',
  'คณะวิทยาศาสตร์และเทคโนโลยี',
  'คณะวิทยาการจัดการ',
  'คณะเทคโนโลยีอุตสาหกรรม',
  'บัณฑิตวิทยาลัย',
  'อาคารเรียนรวม',
  'หอสมุด/สำนักวิทยบริการฯ',
  'โรงอาหารกลาง',
  'หอประชุมพิฆเนศวร',
  'ลานจอดรถ/หน้าประตู',
];

export const PNRU_LOCATION_LABELS_EN: Record<string, string> = {
  'วิทยาลัยการฝึกหัดครู': 'College of Teacher Education',
  'คณะมนุษยศาสตร์และสังคมศาสตร์': 'Faculty of Humanities & Social Sciences',
  'คณะวิทยาศาสตร์และเทคโนโลยี': 'Faculty of Science & Technology',
  'คณะวิทยาการจัดการ': 'Faculty of Management Science',
  'คณะเทคโนโลยีอุตสาหกรรม': 'Faculty of Industrial Technology',
  'บัณฑิตวิทยาลัย': 'Graduate School',
  'อาคารเรียนรวม': 'Central Academic Building',
  'หอสมุด/สำนักวิทยบริการฯ': 'University Library (ARIT)',
  'โรงอาหารกลาง': 'Central Cafeteria',
  'หอประชุมพิฆเนศวร': 'Phikhanet Auditorium',
  'ลานจอดรถ/หน้าประตู': 'Campus Parking & Main Gate',
};

export const ITEM_CATEGORIES: { id: ItemCategory; label: string }[] = [
  { id: 'it', label: 'อุปกรณ์ไอที' },
  { id: 'wallet', label: 'บัตร/กระเป๋าสตางค์' },
  { id: 'keys', label: 'กุญแจ' },
  { id: 'personal', label: 'ของใช้ส่วนตัว' },
  { id: 'other', label: 'อื่นๆ' },
];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  it: 'อุปกรณ์ไอที',
  wallet: 'บัตร/กระเป๋าสตางค์',
  keys: 'กุญแจ',
  personal: 'ของใช้ส่วนตัว',
  other: 'อื่นๆ',
};

export const CATEGORY_LABELS_EN: Record<ItemCategory, string> = {
  it: 'IT & Electronics',
  wallet: 'ID Cards & Wallets',
  keys: 'Keys',
  personal: 'Personal Items',
  other: 'Others',
};

export function getCategoryLabel(category: ItemCategory, lang: 'th' | 'en' = 'th'): string {
  return lang === 'en' ? CATEGORY_LABELS_EN[category] : CATEGORY_LABELS[category];
}

export function getLocationLabel(location: string, lang: 'th' | 'en' = 'th'): string {
  if (lang === 'th') return location;
  return PNRU_LOCATION_LABELS_EN[location] || location;
}

export const CHAT_MEETUP_SPOTS: { th: string; en: string }[] = [
  { th: 'เคาน์เตอร์หอสมุดกลาง ชั้น 1', en: 'University Library Lobby (1F)' },
  { th: 'โรงอาหารกลาง (หน้าร้านเครื่องดื่ม)', en: 'Central Cafeteria Entrance' },
  { th: 'โถงชั้น 1 อาคารเรียนรวม', en: 'Central Academic Building (1F)' },
  { th: 'ป้อม รปภ. ประตูหน้า มรภ.พระนคร', en: 'PNRU Main Gate Security Post' },
  { th: 'อาคารวิทยาลัยการฝึกหัดครู', en: 'College of Teacher Education Lobby' },
];

export const DEMO_ITEMS_DATA = [
  {
    id: 'demo_pnru_ipad',
    type: 'lost' as const,
    status: 'lost' as const,
    title: 'iPad Air สีเงิน พร้อม Apple Pencil และซองผ้าสีเขียว',
    category: 'it' as const,
    location: 'อาคารเรียนรวม',
    description:
      'ลืมไว้บริเวณโต๊ะเลกเชอร์ชั้น 3 ห้อง 304 หลังเรียนคาบเช้า หน้าจอล็อกมีรูปแมว ใครเก็บได้รบกวนติดต่อกลับด้วยนะคะ',
    contact: 'Line: pim.pnru / โทร 089-412-8830',
    imageUrl: '/src/assets/images/demo_ipad_pencil_1797166615367.jpg',
  },
  {
    id: 'demo_pnru_wallet',
    type: 'found' as const,
    status: 'found' as const,
    title: 'กระเป๋าใส่บัตรหนังสีน้ำตาลเข้ม (มีบัตรนักศึกษา)',
    category: 'wallet' as const,
    location: 'หอสมุด/สำนักวิทยบริการฯ',
    description:
      'พบวางอยู่บนโต๊ะอ่านหนังสือโซนเงียบ ชั้น 2 ด้านในมีบัตรนักศึกษา มรภ.พระนคร และบัตรเดบิต ตอนนี้ฝากไว้ที่เคาน์เตอร์บรรณารักษ์ครับ',
    contact: 'IG: @ton_ed_pnru หรือติดต่อเคาน์เตอร์ชั้น 1 หอสมุด',
    imageUrl: '/src/assets/images/demo_student_wallet_1797166615330.jpg',
  },
  {
    id: 'demo_pnru_key',
    type: 'found' as const,
    status: 'found' as const,
    title: 'กุญแจรถยนต์ Honda พร้อมสายคล้องคอสีเขียวเข้ม',
    category: 'keys' as const,
    location: 'โรงอาหารกลาง',
    description:
      'เก็บได้ที่โต๊ะโซนร้านน้ำฝั่งทางออก ใกล้จุดคืนจาน มีกุญแจหอพักติดอยู่ด้วย 1 ดอก สามารถนัดรับที่หน้าโรงอาหารได้เลยค่ะ',
    contact: 'Line: fern.mgt66 / โทร 092-774-1095',
    imageUrl: '/src/assets/images/demo_car_key_1797166615123.jpg',
  },
  {
    id: 'demo_pnru_earbuds',
    type: 'lost' as const,
    status: 'lost' as const,
    title: 'หูฟังไร้สาย เคสซิลิโคนสีเขียวมะกอก มีตะขอเกี่ยว',
    category: 'it' as const,
    location: 'วิทยาลัยการฝึกหัดครู',
    description:
      'น่าจะหล่นแถวม้านั่งหินอ่อนหน้าตึกวิทยาลัยการฝึกหัดครู ช่วงเวลาประมาณ 13.30 น. ภายในเคสมีสติกเกอร์ตัวอักษร T ติดอยู่ครับ',
    contact: 'Line: earth_eng67',
    imageUrl: '/src/assets/images/demo_earbuds_case_1797166615132.jpg',
  },
  {
    id: 'demo_pnru_tumbler',
    type: 'found' as const,
    status: 'returned' as const,
    title: 'กระบอกน้ำเก็บอุณหภูมิสีครีม (ส่งคืนเจ้าของเรียบร้อยแล้ว)',
    category: 'personal' as const,
    location: 'หอประชุมพิฆเนศวร',
    description:
      'พบวางลืมไว้บริเวณโถงหน้าหอประชุมพิฆเนศวรหลังจบกิจกรรมปฐมนิเทศ — เจ้าของมารับคืนแล้วครับ',
    contact: 'Line: campus.helper',
    imageUrl: '/src/assets/images/demo_flask_tumbler_1797166616325.jpg',
  },
];
