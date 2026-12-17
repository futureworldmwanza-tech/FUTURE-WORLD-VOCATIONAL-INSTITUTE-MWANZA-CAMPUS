import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import { auth, db, getSecondaryAuth, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  extractYearMonthFromDate,
  getCourseRegPrefix,
  getTanzaniaNowParts,
  INSTITUTE_INFO,
  isAdminOrManager,
  OFFICIAL_COURSES,
  OUTREACH_OPTIONS,
} from '../constants/catalog';
import type {
  ActivityLog,
  AttendanceRecord,
  AttendanceStatus,
  BackupRecord,
  Course,
  DrivingClass,
  DrivingOption,
  InstitutePortalSettings,
  OutreachOption,
  OutreachStudent,
  Payment,
  Receipt,
  SharedGateMeta,
  SharedStaffSlot,
  StaffMember,
  StaffRole,
  StaffStatus,
  Student,
  StudentStatus,
} from '../types/institute';

function makeId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function normalizeStaffKey(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function staffKeyToInternalAuthEmail(staffKey: string, suffix?: string): string {
  const cleanKey = normalizeStaffKey(staffKey);
  return suffix ? `${cleanKey}.${suffix}@staff.fwvi.local` : `${cleanKey}@staff.fwvi.local`;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateRandomSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function getSharedGateMeta(): Promise<SharedGateMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'shared_gate_meta'));
    if (!snap.exists()) return null;
    return snap.data() as SharedGateMeta;
  } catch {
    return null;
  }
}

export async function verifySharedGateForSession(
  uid: string,
  sharedPassword: string,
  meta: SharedGateMeta
): Promise<void> {
  const gateHash = await sha256Hex(`${meta.gateSalt}:${sharedPassword}`);
  await setDoc(doc(db, 'staff_sessions', uid), {
    uid,
    gateVersion: meta.gateVersion,
    gateHash,
    updatedAt: serverTimestamp(),
  });
}

export async function verifyExistingStaffSession(uid: string, gateVersion: number): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'staff_sessions', uid));
    if (!snap.exists()) return false;
    return Number(snap.data().gateVersion) === Number(gateVersion);
  } catch {
    return false;
  }
}

export async function setOrRotateSharedPassword(params: {
  newSharedPassword: string;
  actor: StaffMember;
}): Promise<{ gateVersion: number }> {
  const trimmed = params.newSharedPassword;
  if (trimmed.length < 8) {
    throw new Error('Shared Password lazima iwe na angalau herufi 8.');
  }

  const existingMeta = await getSharedGateMeta();
  const nextVersion = existingMeta ? Number(existingMeta.gateVersion) + 1 : 1;
  const gateSalt = generateRandomSaltHex(16);
  const gateHash = await sha256Hex(`${gateSalt}:${trimmed}`);

  const gateRef = doc(db, 'system_settings', 'shared_gate');
  const metaRef = doc(db, 'system_settings', 'shared_gate_meta');
  const batch = writeBatch(db);

  if (nextVersion === 1) {
    batch.set(gateRef, {
      gateHash,
      gateSalt,
      gateVersion: 1,
      updatedAt: serverTimestamp(),
      updatedBy: params.actor.uid,
    });
    batch.set(metaRef, {
      gateVersion: 1,
      gateSalt,
      updatedAt: serverTimestamp(),
      updatedBy: params.actor.uid,
    });
  } else {
    batch.update(gateRef, {
      gateHash,
      gateSalt,
      gateVersion: nextVersion,
      updatedAt: serverTimestamp(),
      updatedBy: params.actor.uid,
    });
    batch.update(metaRef, {
      gateVersion: nextVersion,
      gateSalt,
      updatedAt: serverTimestamp(),
      updatedBy: params.actor.uid,
    });
  }

  try {
    await batch.commit();
    // Update the SuperAdmin's own active session AFTER shared_gate is committed so rules see the new version.
    await setDoc(doc(db, 'staff_sessions', params.actor.uid), {
      uid: params.actor.uid,
      gateVersion: nextVersion,
      gateHash,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      action: nextVersion === 1 ? 'Initialized College Shared Password' : 'Changed College Shared Password',
      category: 'staff',
      details: `Super Admin updated College Shared Password (version ${nextVersion}). All previous sessions must re-authenticate with the new Shared Password.`,
      targetId: 'shared_gate',
      actorUid: params.actor.uid,
      actorName: params.actor.fullName,
      actorRole: params.actor.role,
    });
    return { gateVersion: nextVersion };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system_settings/shared_gate');
  }
}

export async function resolveStaffAuthIdentifier(staffInput: string): Promise<{ authEmail: string; staffKey: string }> {
  const trimmed = staffInput.trim();
  if (!trimmed) {
    throw new Error('Weka Staff Username / Staff ID.');
  }

  if (trimmed.includes('@')) {
    const localPart = trimmed.split('@')[0] || '';
    return {
      authEmail: trimmed.toLowerCase(),
      staffKey: normalizeStaffKey(localPart) || 'staff',
    };
  }

  const staffKey = normalizeStaffKey(trimmed);
  if (staffKey.length < 2) {
    throw new Error('Staff Username / Staff ID lazima iwe na angalau herufi/namba 2.');
  }

  try {
    const dirSnap = await getDoc(doc(db, 'staff_directory', staffKey));
    if (dirSnap.exists()) {
      const data = dirSnap.data() as { authIdentifier?: string };
      if (data.authIdentifier) {
        return { authEmail: data.authIdentifier.toLowerCase(), staffKey };
      }
    }
  } catch {
    // Fallback below if directory read fails or entry does not exist yet
  }

  if (staffKey === 'phiderisanthony' || staffKey === 'superadmin' || staffKey === 'fwvi_superadmin') {
    return { authEmail: 'phiderisanthony@gmail.com', staffKey };
  }

  return { authEmail: staffKeyToInternalAuthEmail(staffKey), staffKey };
}

export async function upsertStaffDirectoryEntry(params: {
  staffKey: string;
  authIdentifier: string;
  actorUid: string;
}): Promise<void> {
  const cleanKey = normalizeStaffKey(params.staffKey);
  if (cleanKey.length < 2) return;
  await setDoc(doc(db, 'staff_directory', cleanKey), {
    staffKey: cleanKey,
    authIdentifier: params.authIdentifier.trim().toLowerCase(),
    updatedAt: serverTimestamp(),
    updatedBy: params.actorUid,
  });
}

export async function logActivity(params: {
  action: string;
  category: ActivityLog['category'];
  details: string;
  targetId?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const id = makeId('log');
  const tz = getTanzaniaNowParts();
  const timestampIso = `${tz.dateStr} ${tz.timeStr} EAT`;
  const payload = {
    id,
    action: params.action.slice(0, 120),
    category: params.category,
    details: params.details.slice(0, 500),
    targetId: (params.targetId ?? '').slice(0, 128),
    actorUid: params.actorUid.slice(0, 128),
    actorName: params.actorName.slice(0, 120),
    actorRole: params.actorRole.slice(0, 40),
    timestampIso,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'activity_logs', id), payload);
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

/**
 * Ensures the 8 official courses exist in Firestore without overwriting Admin customizations.
 * Does NOT delete existing valid courses, and preserves any custom fee/duration already stored.
 */
export async function ensureOfficialCourses(actorUid: string): Promise<void> {
  const path = 'courses';
  try {
    const snap = await getDocs(collection(db, path));
    const existingMap = new Map(snap.docs.map((d) => [d.id, d.data() as Course]));
    const missing = OFFICIAL_COURSES.filter((c) => !existingMap.has(c.id));
    const batch = writeBatch(db);
    let hasWrites = false;

    missing.forEach((course) => {
      batch.set(doc(db, path, course.id), {
        ...course,
        updatedAt: serverTimestamp(),
        updatedBy: actorUid,
      });
      hasWrites = true;
    });

    const existingDriving = existingMap.get('basic-driving');
    const officialDriving = OFFICIAL_COURSES.find((c) => c.id === 'basic-driving');
    if (existingDriving && officialDriving) {
      const needsFeeUpgrade = existingDriving.feeTzs === 320000;
      const needsTheoryFee = existingDriving.theoryFeeTzs === undefined;
      const needsPoliceFee = existingDriving.policeFeeTzs === undefined;
      if (needsFeeUpgrade || needsTheoryFee || needsPoliceFee) {
        batch.update(doc(db, path, 'basic-driving'), {
          ...(needsFeeUpgrade ? { feeTzs: officialDriving.feeTzs, description: officialDriving.description } : {}),
          ...(needsTheoryFee ? { theoryFeeTzs: officialDriving.theoryFeeTzs ?? 250000 } : {}),
          ...(needsPoliceFee ? { policeFeeTzs: officialDriving.policeFeeTzs ?? 200000 } : {}),
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        });
        hasWrites = true;
      }
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateCourseDetails(
  course: Omit<Course, 'updatedAt' | 'updatedBy'>,
  actor: StaffMember
): Promise<void> {
  const path = `courses/${course.id}`;
  try {
    await setDoc(
      doc(db, 'courses', course.id),
      {
        ...course,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      },
      { merge: false }
    );
    await logActivity({
      action: 'Updated Course Details',
      category: 'course',
      details: `${course.name} — Fee: TZS ${course.feeTzs.toLocaleString()}, Duration: ${course.durationLabel}, Status: ${course.status}`,
      targetId: course.id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Transaction-safe Student Registration with independent per-course yearly sequence (e.g. FW-BD-0001/YYYY, FW-WL-0001/YYYY).
 * Each vocational course has its own counter so course registration numbers never collide with other courses or Outreach.
 */
export async function registerStudentWithTransaction(
  input: {
    fullName: string;
    phone: string;
    email: string;
    gender: 'Male' | 'Female';
    address: string;
    educationLevel: string;
    courseId: string;
    courseName: string;
    courseFeeTzs: number;
    drivingOption?: DrivingOption | '';
    enrollmentType: string;
    drivingClasses: DrivingClass[];
    status: StudentStatus;
    registrationDate: string;
    photoUrl: string;
  },
  actor: StaffMember
): Promise<Student> {
  const { year, month } = extractYearMonthFromDate(input.registrationDate);
  const safeCourseKey = input.courseId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const counterId = `students_${safeCourseKey}_${year}`;
  const regPrefix = getCourseRegPrefix(input.courseId);
  const studentId = makeId('stu');
  const counterRef = doc(db, 'counters', counterId);
  const studentRef = doc(db, 'students', studentId);

  let createdStudent: Student | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists() ? (Number(counterSnap.data().lastSeq) || 0) + 1 : 1;
      const padded = String(nextSeq).padStart(4, '0');
      const registrationNumber = `${regPrefix}-${padded}/${year}`;

      tx.set(counterRef, {
        type: 'students',
        year,
        lastSeq: nextSeq,
        updatedAt: serverTimestamp(),
      });

      const studentDoc = {
        id: studentId,
        registrationNumber,
        registrationYear: year,
        registrationMonth: month,
        registrationDate: input.registrationDate,
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        gender: input.gender,
        address: input.address.trim(),
        educationLevel: input.educationLevel,
        courseId: input.courseId,
        courseName: input.courseName,
        courseFeeTzs: Number(input.courseFeeTzs),
        drivingOption: (input.drivingOption || '') as DrivingOption | '',
        enrollmentType: input.enrollmentType,
        drivingClasses: Array.from(new Set(input.drivingClasses)),
        status: input.status,
        photoUrl: input.photoUrl || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdByUid: actor.uid,
        createdByName: actor.fullName,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
      };

      tx.set(studentRef, studentDoc);
      createdStudent = studentDoc;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `students/${studentId}`);
  }

  if (!createdStudent) {
    throw new Error('Failed to create student record.');
  }

  const finalStudent = createdStudent as Student;
  await logActivity({
    action: 'Registered Student',
    category: 'student',
    details: `${finalStudent.fullName} (${finalStudent.registrationNumber}) enrolled in ${finalStudent.courseName}${
      finalStudent.drivingOption ? ` · ${finalStudent.drivingOption}` : ''
    }${finalStudent.drivingClasses.length > 0 ? ` [Classes: ${finalStudent.drivingClasses.join(', ')}]` : ''}`,
    targetId: finalStudent.id,
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return finalStudent;
}

export async function updateStudentRecord(
  existing: Student,
  updates: {
    fullName: string;
    phone: string;
    email: string;
    gender: 'Male' | 'Female';
    address: string;
    educationLevel: string;
    courseId: string;
    courseName: string;
    courseFeeTzs: number;
    drivingOption?: DrivingOption | '';
    enrollmentType: string;
    drivingClasses: DrivingClass[];
    status: StudentStatus;
    registrationDate: string;
    photoUrl: string;
  },
  actor: StaffMember
): Promise<void> {
  const { year, month } = extractYearMonthFromDate(updates.registrationDate);
  const path = `students/${existing.id}`;

  try {
    await updateDoc(doc(db, 'students', existing.id), {
      registrationYear: year,
      registrationMonth: month,
      registrationDate: updates.registrationDate,
      fullName: updates.fullName.trim(),
      phone: updates.phone.trim(),
      email: updates.email.trim(),
      gender: updates.gender,
      address: updates.address.trim(),
      educationLevel: updates.educationLevel,
      courseId: updates.courseId,
      courseName: updates.courseName,
      courseFeeTzs: Number(updates.courseFeeTzs),
      drivingOption: updates.drivingOption || '',
      enrollmentType: updates.enrollmentType,
      drivingClasses: Array.from(new Set(updates.drivingClasses)),
      status: updates.status,
      photoUrl: updates.photoUrl || '',
      updatedAt: serverTimestamp(),
      updatedByUid: actor.uid,
      updatedByName: actor.fullName,
    });

    await logActivity({
      action: 'Updated Student Record',
      category: 'student',
      details: `Updated ${updates.fullName} (${existing.registrationNumber}) — Course: ${updates.courseName}, Classes: ${
        updates.drivingClasses.length ? updates.drivingClasses.join(', ') : 'None'
      }, Status: ${updates.status}`,
      targetId: existing.id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudentRecord(student: Student, actor: StaffMember): Promise<void> {
  const path = `students/${student.id}`;
  try {
    await deleteDoc(doc(db, 'students', student.id));
    await logActivity({
      action: 'Deleted Student Record',
      category: 'student',
      details: `Deleted student ${student.fullName} (${student.registrationNumber}) from ${student.courseName}.`,
      targetId: student.id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Transaction-safe Outreach Program Registration with sequence FW-O0001/YYYY.
 */
export async function registerOutreachStudent(
  input: {
    fullName: string;
    phone: string;
    email: string;
    gender: 'Male' | 'Female';
    address: string;
    trainingLocation: string;
    trainingInstructor?: string;
    programOption: OutreachOption;
    drivingClasses: DrivingClass[];
    status: 'Active' | 'Completed' | 'Deferred';
    registrationDate: string;
    notes: string;
  },
  actor: StaffMember
): Promise<OutreachStudent> {
  const { year, month } = extractYearMonthFromDate(input.registrationDate);
  const optionMeta = OUTREACH_OPTIONS[input.programOption];
  const counterId = `outreach_${year}`;
  const outreachId = makeId('out');
  const counterRef = doc(db, 'counters', counterId);
  const outreachRef = doc(db, 'outreach_students', outreachId);

  let created: OutreachStudent | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists() ? (Number(counterSnap.data().lastSeq) || 0) + 1 : 1;
      const padded = String(nextSeq).padStart(4, '0');
      const registrationNumber = `FW-O${padded}/${year}`;

      tx.set(counterRef, {
        type: 'outreach',
        year,
        lastSeq: nextSeq,
        updatedAt: serverTimestamp(),
      });

      const docData = {
        id: outreachId,
        registrationNumber,
        registrationYear: year,
        registrationMonth: month,
        registrationDate: input.registrationDate,
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        gender: input.gender,
        address: input.address.trim(),
        trainingLocation: input.trainingLocation.trim(),
        trainingInstructor: (input.trainingInstructor || '').trim().slice(0, 120),
        programOption: input.programOption,
        feeTzs: optionMeta.feeTzs,
        durationLabel: optionMeta.durationLabel,
        drivingClasses: Array.from(new Set(input.drivingClasses)),
        status: input.status,
        notes: input.notes.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdByUid: actor.uid,
        createdByName: actor.fullName,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
      };

      tx.set(outreachRef, docData);
      created = docData;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `outreach_students/${outreachId}`);
  }

  if (!created) throw new Error('Failed to register outreach student.');
  const finalOutreach = created as OutreachStudent;

  await logActivity({
    action: 'Registered Outreach Participant',
    category: 'outreach',
    details: `${finalOutreach.fullName} (${finalOutreach.registrationNumber}) — ${finalOutreach.programOption} (TZS ${finalOutreach.feeTzs.toLocaleString()})`,
    targetId: finalOutreach.id,
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return finalOutreach;
}

export async function updateOutreachStudent(
  existing: OutreachStudent,
  updates: {
    fullName: string;
    phone: string;
    email: string;
    gender: 'Male' | 'Female';
    address: string;
    trainingLocation: string;
    trainingInstructor?: string;
    programOption: OutreachOption;
    drivingClasses: DrivingClass[];
    status: 'Active' | 'Completed' | 'Deferred';
    registrationDate: string;
    notes: string;
  },
  actor: StaffMember
): Promise<void> {
  const { year, month } = extractYearMonthFromDate(updates.registrationDate);
  const optionMeta = OUTREACH_OPTIONS[updates.programOption];
  const path = `outreach_students/${existing.id}`;

  try {
    await updateDoc(doc(db, 'outreach_students', existing.id), {
      registrationYear: year,
      registrationMonth: month,
      registrationDate: updates.registrationDate,
      fullName: updates.fullName.trim(),
      phone: updates.phone.trim(),
      email: updates.email.trim(),
      gender: updates.gender,
      address: updates.address.trim(),
      trainingLocation: updates.trainingLocation.trim(),
      trainingInstructor: (updates.trainingInstructor || '').trim().slice(0, 120),
      programOption: updates.programOption,
      feeTzs: optionMeta.feeTzs,
      durationLabel: optionMeta.durationLabel,
      drivingClasses: Array.from(new Set(updates.drivingClasses)),
      status: updates.status,
      notes: updates.notes.trim(),
      updatedAt: serverTimestamp(),
      updatedByUid: actor.uid,
      updatedByName: actor.fullName,
    });

    await logActivity({
      action: 'Updated Outreach Participant',
      category: 'outreach',
      details: `Updated ${updates.fullName} (${existing.registrationNumber}) — ${updates.programOption}, Status: ${updates.status}`,
      targetId: existing.id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteOutreachStudent(outreach: OutreachStudent, actor: StaffMember): Promise<void> {
  const path = `outreach_students/${outreach.id}`;
  try {
    await deleteDoc(doc(db, 'outreach_students', outreach.id));
    await logActivity({
      action: 'Deleted Outreach Participant',
      category: 'outreach',
      details: `Deleted outreach participant ${outreach.fullName} (${outreach.registrationNumber}).`,
      targetId: outreach.id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Transaction-safe Payment & Official Receipt issuance (FW-R0001/YYYY).
 * Atomically increments annual receipt counter and writes both /payments/{id} and /receipts/{id}.
 */
export async function recordPaymentWithTransaction(
  input: {
    programType: 'vocational' | 'outreach';
    studentId: string;
    studentName: string;
    registrationNumber: string;
    courseOrProgram: string;
    drivingClasses: DrivingClass[];
    expectedFeeTzs: number;
    previousPaidTzs: number;
    previousDiscountTzs?: number;
    amountPaidTzs: number;
    discountTzs?: number;
    paymentDate: string;
    paymentMethod: string;
    referenceCode: string;
    notes: string;
  },
  actor: StaffMember
): Promise<{ payment: Payment; receipt: Receipt }> {
  const { year, month } = extractYearMonthFromDate(input.paymentDate);
  const counterId = `receipts_${year}`;
  const paymentId = makeId('pay');
  const receiptId = makeId('rcpt');

  const counterRef = doc(db, 'counters', counterId);
  const paymentRef = doc(db, 'payments', paymentId);
  const receiptRef = doc(db, 'receipts', receiptId);

  const discount = Math.max(0, Number(input.discountTzs) || 0);
  const prevDiscount = Math.max(0, Number(input.previousDiscountTzs) || 0);
  const paidNow = Math.max(0, Number(input.amountPaidTzs) || 0);
  const totalPaidToDate = input.previousPaidTzs + paidNow;
  const totalDiscountToDate = prevDiscount + discount;
  const balanceRemaining = Math.max(0, input.expectedFeeTzs - totalPaidToDate - totalDiscountToDate);

  let result: { payment: Payment; receipt: Receipt } | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists() ? (Number(counterSnap.data().lastSeq) || 0) + 1 : 1;
      const padded = String(nextSeq).padStart(4, '0');
      const receiptNumber = `FW-R${padded}/${year}`;

      tx.set(counterRef, {
        type: 'receipts',
        year,
        lastSeq: nextSeq,
        updatedAt: serverTimestamp(),
      });

      const paymentDoc: Payment = {
        id: paymentId,
        receiptNumber,
        paymentYear: year,
        paymentMonth: month,
        paymentDate: input.paymentDate,
        programType: input.programType,
        studentId: input.studentId,
        studentName: input.studentName,
        registrationNumber: input.registrationNumber,
        courseOrProgram: input.courseOrProgram,
        expectedFeeTzs: Number(input.expectedFeeTzs),
        amountPaidTzs: paidNow,
        discountTzs: discount,
        paymentMethod: input.paymentMethod,
        referenceCode: input.referenceCode.trim(),
        notes: input.notes.trim(),
        createdAt: serverTimestamp(),
        recordedByUid: actor.uid,
        recordedByName: actor.fullName,
      };

      const receiptDoc: Receipt = {
        id: receiptId,
        receiptNumber,
        paymentId,
        paymentYear: year,
        paymentDate: input.paymentDate,
        programType: input.programType,
        studentId: input.studentId,
        studentName: input.studentName,
        registrationNumber: input.registrationNumber,
        courseOrProgram: input.courseOrProgram,
        drivingClasses: input.drivingClasses || [],
        expectedFeeTzs: Number(input.expectedFeeTzs),
        amountPaidTzs: paidNow,
        discountTzs: discount,
        totalPaidToDateTzs: totalPaidToDate,
        balanceRemainingTzs: balanceRemaining,
        paymentMethod: input.paymentMethod,
        notes: input.notes.trim(),
        issuedByUid: actor.uid,
        issuedByName: actor.fullName,
        createdAt: serverTimestamp(),
      };

      tx.set(paymentRef, paymentDoc);
      tx.set(receiptRef, receiptDoc);
      result = { payment: paymentDoc, receipt: receiptDoc };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
  }

  if (!result) throw new Error('Payment transaction failed.');
  const finalResult = result as { payment: Payment; receipt: Receipt };

  await logActivity({
    action: 'Recorded Fee Payment & Issued Receipt',
    category: 'payment',
    details: `${finalResult.receipt.receiptNumber} — ${input.studentName} (${input.registrationNumber}) paid TZS ${paidNow.toLocaleString()}${
      discount > 0 ? ` · Discount: TZS ${discount.toLocaleString()}` : ''
    } via ${input.paymentMethod}. Balance: TZS ${balanceRemaining.toLocaleString()}`,
    targetId: finalResult.payment.id,
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return finalResult;
}

export async function saveAttendanceBatch(
  entries: {
    studentId: string;
    studentName: string;
    registrationNumber: string;
    courseId: string;
    courseName: string;
    date: string;
    status: AttendanceStatus;
    notes: string;
    alreadyExists: boolean;
  }[],
  actor: StaffMember
): Promise<void> {
  if (entries.length === 0) return;
  const batch = writeBatch(db);

  entries.forEach((entry) => {
    const { year, month } = extractYearMonthFromDate(entry.date);
    const safeCourse = entry.courseId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeStudent = entry.studentId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const id = `${entry.date}_${safeCourse}_${safeStudent}`;
    const ref = doc(db, 'attendance', id);

    if (entry.alreadyExists) {
      batch.update(ref, {
        status: entry.status,
        notes: entry.notes.trim(),
        markedByUid: actor.uid,
        markedByName: actor.fullName,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        id,
        date: entry.date,
        year,
        month,
        courseId: entry.courseId,
        courseName: entry.courseName,
        studentId: entry.studentId,
        studentName: entry.studentName,
        registrationNumber: entry.registrationNumber,
        status: entry.status,
        notes: entry.notes.trim(),
        markedByUid: actor.uid,
        markedByName: actor.fullName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  });

  try {
    await batch.commit();
    await logActivity({
      action: 'Saved Course Attendance',
      category: 'attendance',
      details: `${entries[0].courseName} on ${entries[0].date}: recorded ${entries.length} student attendance entries`,
      targetId: `${entries[0].date}_${entries[0].courseId}`,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'attendance');
  }
}

/**
 * Staff account creation by Admin / Super Admin using Staff ID / Username + personal password.
 */
export async function createStaffAccountByAdmin(
  params: {
    staffId: string;
    fullName: string;
    phone: string;
    role: StaffRole;
    status: StaffStatus;
    assignedCourses: string[];
    personalPassword: string;
  },
  actor: StaffMember
): Promise<{ uid: string; staffId: string; message: string }> {
  const staffKey = normalizeStaffKey(params.staffId);
  if (staffKey.length < 2 || !/^[a-z0-9_-]{2,60}$/.test(staffKey)) {
    throw new Error('Staff Username / Staff ID lazima iwe na herufi/namba 2–60 (mfano: juma_hassan au FW-REG01).');
  }
  if (!params.personalPassword || params.personalPassword.length < 8) {
    throw new Error('Password binafsi ya staff lazima iwe na angalau herufi 8.');
  }

  // Check if Staff ID is already registered in staff_directory
  const dirRef = doc(db, 'staff_directory', staffKey);
  try {
    const existingDir = await getDoc(dirRef);
    if (existingDir.exists()) {
      throw new Error(`Staff Username / Staff ID "${staffKey}" tayari inatumika. Chagua nyingine.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('tayari inatumika')) {
      throw err;
    }
  }

  const internalEmail = staffKeyToInternalAuthEmail(staffKey);
  const secondaryAuth = getSecondaryAuth();
  let newUid = '';

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, internalEmail, params.personalPassword);
    newUid = cred.user.uid;
    await signOut(secondaryAuth);
  } catch (authErr) {
    const msg = authErr instanceof Error ? authErr.message : String(authErr);
    if (msg.includes('auth/operation-not-allowed')) {
      throw new Error(
        'Email/Password Sign-in bado haijawashwa kwenye Firebase Console (Authentication > Sign-in method > Email/Password).'
      );
    }
    if (msg.includes('auth/email-already-in-use')) {
      throw new Error(`Staff ID "${staffKey}" tayari ipo kwenye mfumo. Chagua Staff ID nyingine.`);
    }
    throw authErr;
  }

  try {
    await setDoc(doc(db, 'staff', newUid), {
      uid: newUid,
      staffId: staffKey,
      fullName: params.fullName.trim(),
      email: internalEmail,
      phone: params.phone.trim(),
      role: params.role,
      status: params.status,
      assignedCourses: params.assignedCourses,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
    });

    await setDoc(dirRef, {
      staffKey,
      authIdentifier: internalEmail,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    if (isAdminOrManager(params.role)) {
      await setDoc(doc(db, 'admins', newUid), {
        uid: newUid,
        email: internalEmail,
        createdAt: serverTimestamp(),
      });
    }

    await logActivity({
      action: 'Created Staff Account',
      category: 'staff',
      details: `Created account for ${params.fullName} (Staff ID: ${staffKey}) with role ${params.role} (${params.status})`,
      targetId: newUid,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });

    return {
      uid: newUid,
      staffId: staffKey,
      message: `Akaunti ya ${params.fullName} (Staff ID: ${staffKey} · Role: ${params.role}) imeundwa. Mpe Staff ID, Password yake binafsi, na Shared Password ya chuo.`,
    };
  } catch (dbErr) {
    handleFirestoreError(dbErr, OperationType.CREATE, `staff/${newUid}`);
  }
}

export async function updateStaffMemberByAdmin(
  target: StaffMember,
  updates: {
    staffId?: string;
    fullName: string;
    phone: string;
    role: StaffRole;
    status: StaffStatus;
    assignedCourses: string[];
  },
  actor: StaffMember
): Promise<void> {
  const path = `staff/${target.uid}`;
  const cleanStaffId = updates.staffId !== undefined ? normalizeStaffKey(updates.staffId) : target.staffId;
  if (updates.staffId !== undefined && (!cleanStaffId || cleanStaffId.length < 2)) {
    throw new Error('Staff Username / Staff ID lazima iwe na angalau herufi 2.');
  }

  if (cleanStaffId) {
    const existingDir = await getDoc(doc(db, 'staff_directory', cleanStaffId));
    if (
      existingDir.exists() &&
      String(existingDir.data().authIdentifier || '').toLowerCase() !== target.email.toLowerCase()
    ) {
      throw new Error(
        `Staff ID "${cleanStaffId}" tayari inatumiwa na akaunti nyingine (${String(existingDir.data().authIdentifier || '')}). Badilisha Staff ID iwe ya kipekee (mfano: ${cleanStaffId}_2) au futa akaunti ya zamani iliyojirudia.`
      );
    }
  }

  try {
    const updatePayload: Record<string, unknown> = {
      fullName: updates.fullName.trim(),
      phone: updates.phone.trim(),
      role: updates.role,
      status: updates.status,
      assignedCourses: updates.assignedCourses,
      updatedAt: serverTimestamp(),
    };
    if (cleanStaffId) {
      updatePayload.staffId = cleanStaffId;
    }

    await updateDoc(doc(db, 'staff', target.uid), updatePayload);

    if (cleanStaffId) {
      await upsertStaffDirectoryEntry({
        staffKey: cleanStaffId,
        authIdentifier: target.email,
        actorUid: actor.uid,
      });
      if (target.staffId && target.staffId !== cleanStaffId) {
        try {
          await deleteDoc(doc(db, 'staff_directory', target.staffId));
        } catch {
          // ignore if old directory entry didn't exist or protected
        }
      }
    }

    if (isAdminOrManager(updates.role) && updates.status === 'Active') {
      const adminSnap = await getDoc(doc(db, 'admins', target.uid));
      if (!adminSnap.exists()) {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          email: target.email,
          createdAt: serverTimestamp(),
        });
      }
    }

    await logActivity({
      action: 'Updated Staff Account',
      category: 'staff',
      details: `Updated ${updates.fullName} (${cleanStaffId || target.email}) — Role: ${updates.role}, Status: ${updates.status}`,
      targetId: target.uid,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Super Admin issues a new personal password for a staff member by creating a fresh credentialed UID
 * mapped to the exact same Staff ID in staff_directory and removing the old inactive UID record.
 * Historical student/payment/receipt records store actor names/IDs as data fields and remain untouched.
 */
export async function resetStaffPasswordBySuperAdmin(params: {
  target: StaffMember;
  newPersonalPassword: string;
  actor: StaffMember;
}): Promise<{ newUid: string; staffId: string }> {
  const { target, newPersonalPassword, actor } = params;
  if (target.uid === actor.uid) {
    throw new Error('Kubadilisha password yako mwenyewe, tumia Change My Staff Password au My Staff Profile.');
  }
  if (!newPersonalPassword || newPersonalPassword.length < 8) {
    throw new Error('Password mpya ya staff lazima iwe na angalau herufi 8.');
  }

  const rawKey = target.staffId || target.email.split('@')[0] || target.fullName;
  const staffKey = normalizeStaffKey(rawKey);
  if (staffKey.length < 2) {
    throw new Error('Weka Staff ID halali kwa mfanyakazi huyu kabla ya kubadilisha password.');
  }

  const suffix = Math.random().toString(36).slice(2, 7);
  const freshAuthEmail = staffKeyToInternalAuthEmail(staffKey, suffix);
  const secondaryAuth = getSecondaryAuth();
  let newUid = '';

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, freshAuthEmail, newPersonalPassword);
    newUid = cred.user.uid;
    await signOut(secondaryAuth);
  } catch (authErr) {
    const msg = authErr instanceof Error ? authErr.message : String(authErr);
    if (msg.includes('auth/operation-not-allowed')) {
      throw new Error('Email/Password Sign-in haijawashwa kwenye Firebase Console.');
    }
    if (msg.includes('auth/weak-password')) {
      throw new Error('Password ni dhaifu sana. Tumia angalau herufi 8.');
    }
    if (msg.includes('auth/too-many-requests')) {
      throw new Error('Maombi mengi kwa wakati mmoja. Subiri sekunde chache kisha jaribu tena.');
    }
    if (msg.includes('auth/network-request-failed')) {
      throw new Error('Hitilafu ya mtandao wakati wa kubadilisha password. Hakikisha intaneti ipo kisha jaribu tena.');
    }
    throw authErr;
  }

  try {
    const safeFullName = (target.fullName || 'Staff Member').trim().slice(0, 120) || 'Staff Member';
    const safePhone = (target.phone || '').trim().slice(0, 40);
    const safeCourses = Array.isArray(target.assignedCourses) ? target.assignedCourses.slice(0, 20) : [];

    await setDoc(doc(db, 'staff', newUid), {
      uid: newUid,
      staffId: staffKey,
      fullName: safeFullName,
      email: freshAuthEmail,
      phone: safePhone,
      role: target.role,
      status: target.status,
      assignedCourses: safeCourses,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
    });

    await upsertStaffDirectoryEntry({
      staffKey,
      authIdentifier: freshAuthEmail,
      actorUid: actor.uid,
    });

    if (isAdminOrManager(target.role) && target.status === 'Active') {
      await setDoc(doc(db, 'admins', newUid), {
        uid: newUid,
        email: freshAuthEmail,
        createdAt: serverTimestamp(),
      });
    }

    // Revoke old UID staff record & session so old password loses all Firestore access immediately
    await deleteDoc(doc(db, 'staff', target.uid));
    try {
      await deleteDoc(doc(db, 'staff_sessions', target.uid));
    } catch {
      // non-fatal if session document did not exist
    }

    await logActivity({
      action: 'Reset Staff Personal Password',
      category: 'staff',
      details: `Super Admin issued a new personal password for ${safeFullName} (Staff ID: ${staffKey}). Previous credential revoked.`,
      targetId: newUid,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });

    return { newUid, staffId: staffKey };
  } catch (dbErr) {
    handleFirestoreError(dbErr, OperationType.WRITE, `staff/${newUid}`);
  }
}

/**
 * Sets one common personal login password across all regular staff members
 * (Manager, Accountant, Registrar, Instructor), explicitly excluding SuperAdmin and Admin accounts.
 */
export async function applyCommonPasswordToRegularStaff(params: {
  commonPassword: string;
  staffMembers: StaffMember[];
  actor: StaffMember;
  onProgress?: (completed: number, total: number, staffName: string) => void;
}): Promise<{ updatedCount: number; skippedAdmins: number; failed: { name: string; reason: string }[] }> {
  const { commonPassword, staffMembers, actor, onProgress } = params;
  if (!commonPassword || commonPassword.length < 8) {
    throw new Error('Common Staff Password lazima iwe na angalau herufi 8.');
  }

  const protectedCount = staffMembers.filter(
    (m) => m.role === 'SuperAdmin' || m.role === 'Admin'
  ).length;

  const targets = staffMembers.filter(
    (m) => m.role !== 'SuperAdmin' && m.role !== 'Admin' && m.uid !== actor.uid
  );

  let updatedCount = 0;
  const failed: { name: string; reason: string }[] = [];

  for (let i = 0; i < targets.length; i++) {
    const member = targets[i];
    onProgress?.(i, targets.length, member.fullName);
    try {
      await resetStaffPasswordBySuperAdmin({
        target: member,
        newPersonalPassword: commonPassword,
        actor,
      });
      updatedCount++;
    } catch (err) {
      failed.push({
        name: `${member.fullName} (${member.staffId || member.role})`,
        reason: err instanceof Error ? err.message : 'Hitilafu isiyojulikana',
      });
    }
    onProgress?.(i + 1, targets.length, member.fullName);
  }

  if (updatedCount > 0) {
    await logActivity({
      action: 'Set Common Staff Password',
      category: 'staff',
      details: `Super Admin applied one common password to ${updatedCount} regular staff member(s). SuperAdmin and Admin passwords remained untouched.`,
      targetId: 'regular_staff_batch',
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  }

  return { updatedCount, skippedAdmins: protectedCount, failed };
}

export async function deleteStaffMemberByAdmin(target: StaffMember, actor: StaffMember): Promise<void> {
  if (target.uid === actor.uid) {
    throw new Error('Huwezi kufuta akaunti yako mwenyewe ukiwa umeingia.');
  }
  const path = `staff/${target.uid}`;
  try {
    await deleteDoc(doc(db, 'staff', target.uid));
    if (target.staffId) {
      const dirRef = doc(db, 'staff_directory', target.staffId);
      try {
        const dirSnap = await getDoc(dirRef);
        if (
          dirSnap.exists() &&
          String(dirSnap.data().authIdentifier || '').toLowerCase() === target.email.toLowerCase()
        ) {
          await deleteDoc(dirRef);
        }
      } catch {
        // ignore if directory entry missing or owned by another record
      }
    }
    await logActivity({
      action: 'Deleted Staff Account',
      category: 'staff',
      details: `Removed staff account ${target.fullName} (${target.staffId || target.email} · ${target.role}).`,
      targetId: target.uid,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteStaffInvite(inviteId: string, email: string, actor: StaffMember): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff_invites', inviteId));
    await logActivity({
      action: 'Revoked Staff Invitation',
      category: 'staff',
      details: `Revoked pre-authorized invitation for ${email}`,
      targetId: inviteId,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_invites/${inviteId}`);
  }
}

export async function triggerStaffPasswordReset(email: string, actor: StaffMember): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
  await logActivity({
    action: 'Sent Password Reset Email',
    category: 'staff',
    details: `Triggered password reset email for ${email.trim()}`,
    targetId: email.trim(),
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });
}

export const DEFAULT_SHARED_STAFF_SLOTS: SharedStaffSlot[] = [
  { id: 'slot_super_admin', fullName: 'Super Admin', role: 'SuperAdmin', pinCode: '', status: 'Active' },
  { id: 'slot_admin', fullName: 'Institute Admin', role: 'Admin', pinCode: '', status: 'Active' },
  { id: 'slot_manager', fullName: 'Institute Manager', role: 'Manager', pinCode: '', status: 'Active' },
  { id: 'slot_accountant', fullName: 'Institute Accountant', role: 'Accountant', pinCode: '', status: 'Active' },
  { id: 'slot_registrar', fullName: 'Institute Registrar', role: 'Registrar', pinCode: '', status: 'Active' },
  { id: 'slot_instructor', fullName: 'Lead Instructor', role: 'Instructor', pinCode: '', status: 'Active' },
];

export function normalizeSharedProfiles(raw?: SharedStaffSlot[] | null): SharedStaffSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_SHARED_STAFF_SLOTS;

  const existing = [...raw];
  const hasSuperAdmin = existing.some((s) => s.role === 'SuperAdmin');
  const prevManager = existing.find((s) => s.role === 'Manager');
  const prevAdmin = existing.find((s) => s.role === 'Admin');

  const mapped = existing.map((s) => {
    if (!hasSuperAdmin && s.role === 'Manager' && s.fullName === 'Super Admin / Manager') {
      return { ...s, fullName: 'Institute Manager' };
    }
    if (!hasSuperAdmin && s.role === 'Admin' && (s.fullName === 'Super Admin / Manager' || s.fullName === 'Super Admin / Admin')) {
      return { ...s, fullName: 'Institute Admin' };
    }
    return s;
  });

  if (!hasSuperAdmin) {
    mapped.unshift({
      id: 'slot_super_admin',
      fullName: 'Super Admin',
      role: 'SuperAdmin',
      pinCode: prevManager?.pinCode || prevAdmin?.pinCode || '',
      status: 'Active',
    });
  }

  for (const def of DEFAULT_SHARED_STAFF_SLOTS) {
    if (!mapped.some((s) => s.role === def.role)) {
      mapped.push({ ...def });
    }
  }

  const order: Record<StaffRole, number> = {
    SuperAdmin: 0,
    Admin: 1,
    Manager: 2,
    Accountant: 3,
    Registrar: 4,
    Instructor: 5,
  };

  return mapped.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
}

export async function saveInstitutePortalSettings(
  input: {
    sharedModeEnabled: boolean;
    sharedCollegeEmail: string;
    sharedProfiles: SharedStaffSlot[];
    logoDataUrl?: string;
    phone?: string;
    email?: string;
  },
  actor: StaffMember
): Promise<void> {
  const path = 'system_settings/institute';
  try {
    await setDoc(doc(db, 'system_settings', 'institute'), {
      name: INSTITUTE_INFO.name,
      location: INSTITUTE_INFO.location,
      timezone: INSTITUTE_INFO.timezone,
      phone: (input.phone ?? actor.phone ?? '').slice(0, 40),
      email: (input.email ?? input.sharedCollegeEmail ?? actor.email ?? '').trim().toLowerCase().slice(0, 200),
      logoDataUrl: (input.logoDataUrl ?? '').slice(0, 120000),
      sharedModeEnabled: Boolean(input.sharedModeEnabled),
      sharedCollegeEmail: input.sharedCollegeEmail.trim().toLowerCase().slice(0, 200),
      sharedProfiles: input.sharedProfiles.slice(0, 15).map((s) => ({
        id: s.id,
        fullName: s.fullName.trim().slice(0, 120) || s.role,
        role: s.role,
        pinCode: s.pinCode.trim().slice(0, 32),
        status: s.status === 'Inactive' ? 'Inactive' : 'Active',
      })),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    await logActivity({
      action: 'Updated Shared College Email Settings',
      category: 'staff',
      details: `Shared college login ${input.sharedModeEnabled ? 'enabled' : 'disabled'} for ${input.sharedCollegeEmail.trim().toLowerCase() || 'institute account'} (${input.sharedProfiles.length} role profiles).`,
      targetId: 'institute',
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function getInstitutePortalSettings(): Promise<InstitutePortalSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'institute'));
    if (!snap.exists()) return null;
    return snap.data() as InstitutePortalSettings;
  } catch {
    return null;
  }
}

export interface BackupBundle {
  metadata: {
    institute: string;
    location: string;
    exportedAt: string;
    exportedBy: string;
    version: string;
    counts: Record<string, number>;
  };
  collections: {
    courses: Record<string, unknown>[];
    students: Record<string, unknown>[];
    outreach_students: Record<string, unknown>[];
    payments: Record<string, unknown>[];
    receipts: Record<string, unknown>[];
    attendance: Record<string, unknown>[];
    counters: Record<string, unknown>[];
    staff: Record<string, unknown>[];
    activity_logs: Record<string, unknown>[];
  };
}

function serializeDocs(docs: { id: string; data: () => Record<string, unknown> }[]): Record<string, unknown>[] {
  return docs.map((d) => {
    const raw = d.data();
    const cleaned: Record<string, unknown> = { _docId: d.id };
    Object.entries(raw).forEach(([k, v]) => {
      if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
        cleaned[k] = (v as { toDate: () => Date }).toDate().toISOString();
      } else {
        cleaned[k] = v;
      }
    });
    return cleaned;
  });
}

export async function createFullSystemBackup(actor: StaffMember): Promise<BackupBundle> {
  const tz = getTanzaniaNowParts();
  const colNames = [
    'courses',
    'students',
    'outreach_students',
    'payments',
    'receipts',
    'attendance',
    'counters',
    'staff',
    'activity_logs',
  ] as const;

  const collectionsData: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const name of colNames) {
    try {
      const snap = await getDocs(collection(db, name));
      const rows = serializeDocs(snap.docs);
      collectionsData[name] = rows;
      counts[name] = rows.length;
      totalRecords += rows.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, name);
    }
  }

  const bundle: BackupBundle = {
    metadata: {
      institute: INSTITUTE_INFO.name,
      location: INSTITUTE_INFO.location,
      exportedAt: `${tz.dateStr} ${tz.timeStr} EAT`,
      exportedBy: `${actor.fullName} (${actor.email})`,
      version: '1.0',
      counts,
    },
    collections: collectionsData as BackupBundle['collections'],
  };

  const backupId = makeId('bak');
  const backupRecord: BackupRecord = {
    id: backupId,
    createdByUid: actor.uid,
    createdByName: actor.fullName,
    format: 'json',
    recordCount: totalRecords,
    summary: `Students: ${counts.students}, Outreach: ${counts.outreach_students}, Payments: ${counts.payments}, Attendance: ${counts.attendance}`,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'backups', backupId), backupRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `backups/${backupId}`);
  }

  await logActivity({
    action: 'Created System Data Backup',
    category: 'backup',
    details: `Exported ${totalRecords} records (${backupRecord.summary})`,
    targetId: backupId,
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return bundle;
}

export async function restoreSystemBackup(
  bundle: BackupBundle,
  mode: 'missing-only' | 'upsert',
  actor: StaffMember
): Promise<{ restored: number; skipped: number; details: Record<string, number> }> {
  const restorableCollections = ['courses', 'students', 'outreach_students', 'payments', 'receipts', 'attendance', 'counters'] as const;

  let restored = 0;
  let skipped = 0;
  const details: Record<string, number> = {};

  for (const colName of restorableCollections) {
    const incomingRows = bundle.collections[colName] || [];
    const existingSnap = await getDocs(collection(db, colName));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    let colRestored = 0;

    // Firestore batch max 500 writes
    const chunks: Record<string, unknown>[][] = [];
    for (let i = 0; i < incomingRows.length; i += 400) {
      chunks.push(incomingRows.slice(i, i + 400));
    }

    for (const chunk of chunks) {
      const batch = writeBatch(db);
      let ops = 0;

      for (const rawRow of chunk) {
        const docId = String(rawRow._docId || rawRow.id || '');
        if (!docId) {
          skipped++;
          continue;
        }
        const isExisting = existingIds.has(docId);
        if (mode === 'missing-only' && isExisting) {
          skipped++;
          continue;
        }

        const clean: Record<string, unknown> = {};
        Object.entries(rawRow).forEach(([k, v]) => {
          if (k !== '_docId') clean[k] = v;
        });

        if (isExisting) {
          // Preserve immutable fields on existing records
          delete clean.createdAt;
          delete clean.createdByUid;
          delete clean.createdByName;
          if (colName === 'courses') {
            clean.updatedBy = actor.uid;
            clean.updatedAt = serverTimestamp();
          } else if (colName === 'students' || colName === 'outreach_students') {
            clean.updatedByUid = actor.uid;
            clean.updatedByName = actor.fullName;
            clean.updatedAt = serverTimestamp();
          } else if (colName === 'attendance') {
            clean.markedByUid = actor.uid;
            clean.updatedAt = serverTimestamp();
          } else if (colName === 'counters') {
            clean.updatedAt = serverTimestamp();
          }
          batch.update(doc(db, colName, docId), clean);
        } else {
          if (colName !== 'courses') {
            clean.createdAt = serverTimestamp();
          }
          if (colName === 'courses' || colName === 'counters' || colName === 'students' || colName === 'outreach_students' || colName === 'attendance') {
            clean.updatedAt = serverTimestamp();
          }
          if (colName === 'courses') {
            clean.updatedBy = actor.uid;
          }
          if (colName === 'students' || colName === 'outreach_students') {
            clean.createdByUid = actor.uid;
            clean.createdByName = actor.fullName;
            clean.updatedByUid = actor.uid;
            clean.updatedByName = actor.fullName;
          }
          if (colName === 'payments') {
            clean.recordedByUid = actor.uid;
          }
          if (colName === 'receipts') {
            clean.issuedByUid = actor.uid;
          }
          if (colName === 'attendance') {
            clean.markedByUid = actor.uid;
          }
          batch.set(doc(db, colName, docId), clean);
        }
        ops++;
        colRestored++;
        restored++;
      }

      if (ops > 0) {
        await batch.commit();
      }
    }

    details[colName] = colRestored;
  }

  await logActivity({
    action: 'Restored System Backup',
    category: 'backup',
    details: `Mode: ${mode}. Restored ${restored} records, skipped ${skipped} existing records.`,
    targetId: 'restore',
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return { restored, skipped, details };
}

export interface ParsedSpreadsheetStudent {
  registrationNumber?: string;
  registrationDate?: string;
  fullName: string;
  phone: string;
  email?: string;
  gender?: string;
  address?: string;
  educationLevel?: string;
  courseName?: string;
  drivingOption?: string;
  drivingClasses?: string;
  feeTzs?: number;
  status?: string;
}

function normalizeDateString(raw: unknown, fallbackDate: string): string {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slashMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (slashMatch) {
    const [, a, b, y] = slashMatch;
    const m = Number(b) <= 12 ? b.padStart(2, '0') : a.padStart(2, '0');
    const d = Number(b) <= 12 ? a.padStart(2, '0') : b.padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return fallbackDate;
}

export async function importStudentsFromSpreadsheet(
  rows: ParsedSpreadsheetStudent[],
  actor: StaffMember
): Promise<{ imported: number; skipped: number }> {
  const tz = getTanzaniaNowParts();
  const existingSnap = await getDocs(collection(db, 'students'));
  const existingRegNos = new Set<string>();
  const maxSeqByCourseYear = new Map<string, { courseId: string; year: number; seq: number }>();

  existingSnap.docs.forEach((d) => {
    const data = d.data() as Student;
    if (data.registrationNumber) {
      existingRegNos.add(data.registrationNumber.trim().toUpperCase());
      const mNew = data.registrationNumber.match(/^FW-[A-Z0-9]{2,8}-(\d{4})\/(\d{4})$/);
      if (mNew && data.courseId) {
        const seq = Number(mNew[1]);
        const yr = Number(mNew[2]);
        const key = `${data.courseId}_${yr}`;
        const prev = maxSeqByCourseYear.get(key)?.seq || 0;
        maxSeqByCourseYear.set(key, { courseId: data.courseId, year: yr, seq: Math.max(prev, seq) });
      }
    }
  });

  const validDriving = new Set<DrivingClass>(['A', 'A2', 'B', 'D']);
  let imported = 0;
  let skipped = 0;
  const toCreate: Student[] = [];

  rows.forEach((raw, idx) => {
    const fullName = String(raw.fullName || '').trim().slice(0, 120);
    if (fullName.length < 2) {
      skipped++;
      return;
    }

    const regDate = normalizeDateString(raw.registrationDate, tz.dateStr);
    const { year, month } = extractYearMonthFromDate(regDate);
    const safeYear = year >= 2020 && year <= 2100 ? year : tz.year;
    const safeMonth = month >= 1 && month <= 12 ? month : tz.month;

    const courseQuery = String(raw.courseName || '').trim().toLowerCase();
    const matchedCourse =
      OFFICIAL_COURSES.find(
        (c) => c.name.toLowerCase() === courseQuery || c.id.toLowerCase() === courseQuery || c.code.toLowerCase() === courseQuery
      ) ||
      OFFICIAL_COURSES.find((c) => courseQuery && c.name.toLowerCase().includes(courseQuery)) ||
      OFFICIAL_COURSES[0];

    let regNo = String(raw.registrationNumber || '').trim().toUpperCase();
    const isValidExistingFormat = /^FW-(S\d{4}|[A-Z0-9]{2,8}-\d{4})\/\d{4}$/.test(regNo);
    if (!isValidExistingFormat) {
      const key = `${matchedCourse.id}_${safeYear}`;
      const nextSeq = (maxSeqByCourseYear.get(key)?.seq || 0) + 1;
      maxSeqByCourseYear.set(key, { courseId: matchedCourse.id, year: safeYear, seq: nextSeq });
      regNo = `${getCourseRegPrefix(matchedCourse.id, matchedCourse.code)}-${String(nextSeq).padStart(4, '0')}/${safeYear}`;
    } else if (existingRegNos.has(regNo)) {
      skipped++;
      return;
    }
    existingRegNos.add(regNo);

    const phoneRaw = String(raw.phone || '').trim().slice(0, 40);
    const phone = phoneRaw.length >= 5 ? phoneRaw : '0000000000';

    const gender: 'Male' | 'Female' = String(raw.gender || '').trim().toLowerCase().startsWith('f') ? 'Female' : 'Male';
    const rawStatus = String(raw.status || '').trim();
    const status: StudentStatus =
      rawStatus === 'Completed' || rawStatus === 'Deferred' || rawStatus === 'Suspended' ? rawStatus : 'Active';

    const classes = String(raw.drivingClasses || '')
      .split(/[,;\s]+/)
      .map((x) => x.trim().toUpperCase() as DrivingClass)
      .filter((x) => validDriving.has(x));

    const optRaw = String(raw.drivingOption || '').trim().toLowerCase();
    const drivingOption: DrivingOption | '' = optRaw.includes('police')
      ? 'Police Certificate Update'
      : optRaw === 'theory only'
      ? 'Theory only'
      : optRaw.includes('practical')
      ? 'Theory and practical'
      : '';

    const parsedFee = Number(raw.feeTzs);
    const courseFeeTzs =
      !Number.isNaN(parsedFee) && parsedFee > 0 && parsedFee <= 50000000
        ? parsedFee
        : drivingOption === 'Police Certificate Update' && matchedCourse.policeFeeTzs !== undefined
        ? matchedCourse.policeFeeTzs
        : drivingOption === 'Theory only' && matchedCourse.theoryFeeTzs !== undefined
        ? matchedCourse.theoryFeeTzs
        : matchedCourse.feeTzs;

    const studentId = `stu_imp_${Date.now()}_${idx}`;
    toCreate.push({
      id: studentId,
      registrationNumber: regNo,
      registrationYear: safeYear,
      registrationMonth: safeMonth,
      registrationDate: regDate,
      fullName,
      phone,
      email: String(raw.email || '').trim().slice(0, 200),
      gender,
      address: String(raw.address || 'Mwanza - Kisesa').trim().slice(0, 200),
      educationLevel: String(raw.educationLevel || 'Ordinary Level').trim().slice(0, 60),
      courseId: matchedCourse.id,
      courseName: matchedCourse.name,
      courseFeeTzs,
      drivingOption,
      enrollmentType: 'Full-Time (Regular)',
      drivingClasses: Array.from(new Set(classes)),
      status,
      photoUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdByUid: actor.uid,
      createdByName: actor.fullName,
      updatedByUid: actor.uid,
      updatedByName: actor.fullName,
    });
  });

  for (let i = 0; i < toCreate.length; i += 400) {
    const batch = writeBatch(db);
    toCreate.slice(i, i + 400).forEach((stu) => {
      batch.set(doc(db, 'students', stu.id), stu);
      imported++;
    });
    await batch.commit();
  }

  for (const { courseId, year, seq } of maxSeqByCourseYear.values()) {
    const safeCourseKey = courseId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const counterRef = doc(db, 'counters', `students_${safeCourseKey}_${year}`);
    const snap = await getDoc(counterRef);
    const prev = snap.exists() ? Number(snap.data().lastSeq) || 0 : 0;
    if (seq > prev) {
      await setDoc(counterRef, {
        type: 'students',
        year,
        lastSeq: seq,
        updatedAt: serverTimestamp(),
      });
    }
  }

  await logActivity({
    action: 'Imported Students from Spreadsheet',
    category: 'backup',
    details: `Imported ${imported} students from Excel/CSV (${skipped} skipped).`,
    targetId: 'import_students',
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
  });

  return { imported, skipped };
}
