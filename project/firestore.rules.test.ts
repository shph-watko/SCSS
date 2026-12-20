/**
 * Security Rules Verification Spec for PNRU Lost & Found
 * Maps each of the "Dirty Dozen" adversarial payloads to expected Firestore rules behavior.
 */
export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete';
  targetPath: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Orphaned Item Creation (missing item_pins batch write)',
    operation: 'create',
    targetPath: 'lost_found_items/item_orphan_1',
    payload: {
      type: 'lost',
      status: 'lost',
      title: 'iPad Air',
      category: 'it',
      location: 'อาคารเรียนรวม',
      description: 'สีเงิน',
      contact: 'Line: test01',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existsAfter(/databases/$(database)/documents/item_pins/$(itemId))',
  },
  {
    id: 2,
    name: 'Shadow / Ghost Field Injection (isAdmin / pin field)',
    operation: 'create',
    targetPath: 'lost_found_items/item_shadow_2',
    payload: {
      type: 'lost',
      status: 'lost',
      title: 'Wallet',
      category: 'wallet',
      location: 'โรงอาหารกลาง',
      description: 'Brown leather',
      contact: '0812345678',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'data.keys().hasOnly([...]) inside isValidLostFoundItem',
  },
  {
    id: 3,
    name: 'Oversized Document ID Poisoning',
    operation: 'create',
    targetPath: `lost_found_items/${'x'.repeat(160)}`,
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(itemId) checks id.size() <= 128',
  },
  {
    id: 4,
    name: 'Image Payload Exhaustion (Denial of Wallet)',
    operation: 'create',
    targetPath: 'lost_found_items/item_huge_img_4',
    payload: {
      imageUrl: 'data:image/jpeg;base64,' + 'A'.repeat(460000),
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'data.imageUrl.size() <= 450000',
  },
  {
    id: 5,
    name: 'Spoofed Timestamp (client timestamp != request.time)',
    operation: 'create',
    targetPath: 'lost_found_items/item_time_5',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 6,
    name: 'Reading Secret PIN Hashes',
    operation: 'get',
    targetPath: 'item_pins/item_1',
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'match /item_pins/{itemId} { allow read: if false; }',
  },
  {
    id: 7,
    name: 'Unauthorized Status Flip without PIN verification batch',
    operation: 'update',
    targetPath: 'lost_found_items/item_1',
    payload: {
      status: 'returned',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existsAfter(.../pin_verifications/$(itemId)) && pinHash match',
  },
  {
    id: 8,
    name: 'Wrong PIN Hash Attack',
    operation: 'create',
    targetPath: 'pin_verifications/item_1',
    payload: {
      action: 'return',
      pinHash: '0'.repeat(64),
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().pinHash == get(.../item_pins/$(itemId)).data.pinHash',
  },
  {
    id: 9,
    name: 'Unauthorized Delete without PIN proof',
    operation: 'delete',
    targetPath: 'lost_found_items/item_1',
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existsAfter(.../pin_verifications/$(itemId)) && action == "delete"',
  },
  {
    id: 10,
    name: 'Terminal State Re-opening (returned -> lost)',
    operation: 'update',
    targetPath: 'lost_found_items/item_returned',
    payload: {
      status: 'lost',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "existing().status != 'returned' && incoming().status == 'returned'",
  },
  {
    id: 11,
    name: 'Immutable Field Tampering during close-case update',
    operation: 'update',
    targetPath: 'lost_found_items/item_1',
    payload: {
      status: 'returned',
      contact: 'attacker_line_id',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "incoming().diff(existing()).affectedKeys().hasOnly(['status', 'updatedAt'])",
  },
  {
    id: 12,
    name: 'Invalid Category Enum',
    operation: 'create',
    targetPath: 'lost_found_items/item_bad_enum_12',
    payload: {
      category: 'invalid_category',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "data.category in ['it', 'wallet', 'keys', 'personal', 'other']",
  },
];
