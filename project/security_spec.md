# Security Specification — PNRU Lost & Found

## 1. Data Invariants
1. **Atomic PIN Provisioning**: A `lost_found_items/{itemId}` document cannot be created unless a matching `item_pins/{itemId}` document with a 64-character lowercase hex SHA-256 `pinHash` is created atomically in the same write batch (`existsAfter`).
2. **Non-Readable Secret Isolation**: Both `item_pins/{itemId}` and `pin_verifications/{itemId}` strictly enforce `allow read: if false;` so no client can ever inspect or scrape PIN hashes.
3. **PIN-Gated State Mutation & Deletion**: Transitioning `status` to `'returned'` or deleting a `lost_found_items/{itemId}` document requires an atomic `pin_verifications/{itemId}` write in the same batch whose `pinHash` equals `get(/databases/$(database)/documents/item_pins/$(itemId)).data.pinHash` and whose `createdAt == request.time`.
4. **Terminal State Locking**: Once `lost_found_items/{itemId}.status == 'returned'`, no further updates are permitted.
5. **Strict Field & Volumetric Bounds**: All strings enforce explicit `.size()` bounds; `imageUrl` is bounded to `<= 450000` bytes; `createdAt` and `updatedAt` must equal `request.time`.
6. **Path Variable Hardening**: Every single-document target checks `isValidId(itemId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Orphaned Item Creation**: Creating `lost_found_items/item1` without creating `item_pins/item1` in the same batch -> `PERMISSION_DENIED`.
2. **Shadow / Ghost Field Injection**: Creating `lost_found_items/item1` with an extra `isAdmin: true` or `pin: "1234"` field -> `PERMISSION_DENIED`.
3. **Oversized Document ID Poisoning**: Creating `lost_found_items/<200-char-invalid-id>` -> `PERMISSION_DENIED`.
4. **Image Payload Exhaustion (Denial of Wallet)**: Creating `lost_found_items/item1` with `imageUrl` > 450,000 chars -> `PERMISSION_DENIED`.
5. **Spoofed Timestamp**: Creating `lost_found_items/item1` with client-forged `createdAt` != `request.time` -> `PERMISSION_DENIED`.
6. **Reading Secret PIN Hashes**: Calling `getDoc` or `getDocs` on `item_pins` or `pin_verifications` -> `PERMISSION_DENIED`.
7. **Unauthorized Status Flip (No PIN Proof)**: Updating `lost_found_items/item1` to `status: 'returned'` without a matching `pin_verifications/item1` batch write -> `PERMISSION_DENIED`.
8. **Wrong PIN Hash Attack**: Writing `pin_verifications/item1` with a mismatched `pinHash` -> `PERMISSION_DENIED`.
9. **Unauthorized Delete (No PIN Proof)**: Calling `deleteDoc` on `lost_found_items/item1` without a matching `pin_verifications/item1` batch write -> `PERMISSION_DENIED`.
10. **Terminal State Re-opening**: Updating a `lost_found_items/item1` document that already has `status == 'returned'` back to `'lost'` or `'found'` -> `PERMISSION_DENIED`.
11. **Immutable Field Tampering**: Updating `title`, `contact`, `type`, or `createdAt` during a close-case update -> `PERMISSION_DENIED`.
12. **Invalid Status/Category Enum**: Creating an item with `category: 'weapon'` or `status: 'returned'` on initial creation -> `PERMISSION_DENIED`.
