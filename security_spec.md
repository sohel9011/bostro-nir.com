# Security Specification & Dirty Dozen Verification

## 1. Data Invariants
1. **Admin Authority**: Only `request.auth.token.email == 'sohel901190@gmail.com'` with `request.auth.token.email_verified == true` (or an explicit `/admins/{uid}` record) can mutate catalog (`products`, `categories`, `banners`, `site_settings`, `meta`, `coupons`) or read/list PII (`orders`, `users`, `newsletter`).
2. **Strict PII Isolation**: `orders`, `users`, and `newsletter` documents cannot be listed or read by non-owner, unauthenticated, or unverified users.
3. **Immutable Ownership & Timestamps**: `userId`, `uid`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must match `request.time`.
4. **Total Payload & Array Bounding**: Every string field enforces `.size() <= MAX`, every array enforces `.size() <= MAX`, and document IDs match `^[a-zA-Z0-9_\-]+$` with max 128 chars.
5. **No Self-Privilege Escalation**: Users cannot create `/admins/{uid}` documents or set `approved: true` on reviews during creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Spoofed Unverified Admin**: `{ auth: { email: 'sohel901190@gmail.com', email_verified: false } }` attempting `setDoc('/products/p1', ...)`.
2. **Shadow Field Injection on Order**: Authenticated user creating `/orders/o1` with `{ ..., isAdminDiscount: true }`.
3. **Price / Total Manipulation or Negative Price**: Creating `/products/p1` with `price: -50` or invalid types.
4. **PII Blanket List on Orders**: Authenticated customer calling `getDocs(collection(db, 'orders'))` without `where('userId', '==', uid)`.
5. **Cross-User Order Read**: User A calling `getDoc(doc(db, 'orders', 'userB_order'))`.
6. **Privilege Escalation in Users**: User A writing `/admins/{uidA}` or adding `role: 'admin'` to `/users/{uidA}`.
7. **Unbounded Image Array / DoW**: Admin or attacker attempting to write `images` array with `> 8` items or a `> 2MB` string.
8. **ID Poisoning**: Creating `/products/..%2Fadmin` or a 300-char ID string.
9. **Review Auto-Approval Bypass**: Regular user creating `/reviews/r1` with `approved: true`.
10. **Coupon Enumeration**: Unauthenticated user calling `getDocs(collection(db, 'coupons'))`.
11. **Newsletter Scraping**: Authenticated non-admin user calling `getDocs(collection(db, 'newsletter'))`.
12. **Terminal Order Status Tampering**: Customer updating `/orders/o1` to change `status` from `pending` to `delivered` or altering `total`.
