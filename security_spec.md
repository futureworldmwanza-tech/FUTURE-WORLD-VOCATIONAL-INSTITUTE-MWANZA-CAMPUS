# Future World Vocational Institute — Security Specification

## 1. Data Invariants
1. **Closed Staff System**: Unauthenticated users have zero read/write access to any Firestore collection.
2. **Active Staff Enforcement**: Only users with an active `/staff/{uid}` record (`status == 'Active'`) or verified bootstrap Admin can read or operate within permitted scopes. Inactive or suspended staff immediately lose all database access.
3. **Role-Based Access Control (RBAC)**:
   - `SuperAdmin` (Top Authority): Full read/write across all collections, oversees `Admin` & all 6 management roles, password resets, course updates, and system backup/restore.
   - `Admin` / `Manager`: Full operational read/write across student/course/payment/attendance/outreach collections, including student deletion.
   - `Accountant`: Read students/outreach/courses; create/read payments & receipts; increment receipt counter; create activity logs. Cannot alter staff, courses, or student personal profiles.
   - `Registrar`: Read courses; create/update students and outreach_students; increment student/outreach counters; create activity logs. Cannot create payments or manage staff.
   - `Instructor`: Read courses and students; create/update attendance records; create activity logs. Cannot create payments, register students, or manage staff.
4. **Privilege Escalation Prevention**: Users cannot assign or modify their own `role` or `status`, or write to `/admins/{uid}` after `/system_settings/bootstrap` exists.
5. **Immutable Audit & Financial Receipts**: `activity_logs` and `receipts` cannot be updated or deleted by any staff member (including Admin for `activity_logs`, preserving audit integrity).
6. **Verified Identity**: All writes require `request.auth != null`, valid document IDs (`^[a-zA-Z0-9_\-]+$`), strict schema validation (`hasAll`/`hasOnly` and type/size checks), and `request.time` server timestamp integrity.
7. **Independent Course Numbering & Driving Fees**: Each vocational course maintains its own annual registration counter (`FW-<COURSE>-0001/YYYY`) separate from Outreach (`FW-O0001/YYYY`), and `basic-driving` supports `Theory and practical` (`330,000`), `Theory only` (`250,000`), and `Police Certificate Update` (`200,000`).

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Student Read**: `getDocs(collection(db, 'students'))` with `auth == null` -> DENIED.
2. **Unauthenticated Staff List**: `getDocs(collection(db, 'staff'))` with `auth == null` -> DENIED.
3. **Self-Privilege Escalation on Staff**: `updateDoc(doc(db, 'staff', uid), { role: 'Admin' })` by Registrar -> DENIED.
4. **Ghost Field Injection (Shadow Update)**: `setDoc(doc(db, 'students', id), { ...validStudent, isFree: true })` -> DENIED (`hasOnly` check).
5. **Fake Timestamp Injection**: `setDoc(doc(db, 'payments', id), { ...validPayment, createdAt: pastTimestamp })` -> DENIED (`createdAt == request.time`).
6. **Instructor Recording Payment**: `setDoc(doc(db, 'payments', id), validPayment)` as Instructor -> DENIED.
7. **Accountant Registering Student**: `setDoc(doc(db, 'students', id), validStudent)` as Accountant -> DENIED.
8. **Registrar Deleting Payment**: `deleteDoc(doc(db, 'payments', id))` as Registrar -> DENIED.
9. **Deactivated Staff Access**: Any read/write by user whose `/staff/{uid}.status == 'Inactive'` -> DENIED.
10. **Activity Log Tampering**: `deleteDoc(doc(db, 'activity_logs', id))` or `updateDoc(...)` even by Admin -> DENIED.
11. **ID Poisoning**: `setDoc(doc(db, 'students', 'bad/id$123'), validStudent)` -> DENIED (`isValidId`).
12. **Oversized String / Denial of Wallet**: `setDoc(doc(db, 'students', id), { ...validStudent, fullName: 'A'.repeat(500) })` -> DENIED (`.size() <= 120`).
