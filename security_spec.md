# Security Specification: Lucky Draw RBAC & Authorization

## 1. Data Invariants
1. Unauthenticated users cannot read or write any documents in Firestore.
2. An authorized user with role `employee` can ONLY read their own document in `/authorizedUsers/{userEmail}` to inspect their own authorization and role. They CANNOT list the `/authorizedUsers` collection or inspect any other user's email or role.
3. Only an authorized user with role `admin` can list, create, update, or delete documents in `/authorizedUsers`.
4. Role values in `authorizedUsers` must be strictly `"admin"` or `"employee"`.
5. Non-admins cannot modify or delete draw records.

## 2. The "Dirty Dozen" Malicious Payloads
1. **Unauthenticated Read of User Whitelist**: Anonymous query to `/authorizedUsers`. Expected: PERMISSION_DENIED.
2. **Employee Listing All Authorized Emails**: Employee auth token calling `list /authorizedUsers`. Expected: PERMISSION_DENIED.
3. **Employee Reading Another User's Auth Doc**: Authenticated user `employee@company.com` doing `get /authorizedUsers/ceo@company.com`. Expected: PERMISSION_DENIED.
4. **Self-Promotion to Admin**: Employee authenticated user sending `update /authorizedUsers/employee@company.com` with `{ role: "admin" }`. Expected: PERMISSION_DENIED.
5. **Arbitrary User Insertion**: Unauthenticated client calling `create /authorizedUsers/attacker@evil.com`. Expected: PERMISSION_DENIED.
6. **Ghost Field Poisoning**: Malicious admin or user payload with `{ email: "test@co.com", role: "admin", backdoor: true }`. Expected: Rejected by strict schema check.
7. **Invalid Role Value**: Payload with `{ email: "test@co.com", role: "super_god_admin" }`. Expected: Rejected by role validation.
8. **Oversized Email / Denial-of-Wallet Attack**: Payload with a 10KB string for email or ID. Expected: Rejected by length bounds.
9. **Employee Tampering with Draw History**: Employee calling `delete /drawRecords/draw_123` or `update /drawRecords/draw_123`. Expected: PERMISSION_DENIED.
10. **Orphaned User Record**: Document ID not matching the normalized email. Expected: Rejected by ID and email parity guard.
11. **Spoofed Admin Header / Client Claim**: Client passing fake custom claims `{ admin: true }`. Expected: Ignored; rules inspect verified Firestore `authorizedUsers` records.
12. **Malicious Mass Clear of Whitelist**: Non-admin calling batch delete on `authorizedUsers`. Expected: PERMISSION_DENIED.
