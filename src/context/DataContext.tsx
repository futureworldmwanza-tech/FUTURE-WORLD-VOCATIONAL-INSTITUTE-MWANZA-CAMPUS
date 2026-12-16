import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isAdminOrManager, OFFICIAL_COURSE_IDS, OFFICIAL_COURSES } from '../constants/catalog';
import { useAuth } from './AuthContext';
import type {
  ActivityLog,
  AttendanceRecord,
  BackupRecord,
  Course,
  OutreachStudent,
  Payment,
  Receipt,
  StaffInvite,
  StaffMember,
  Student,
  StudentFinancialSummary,
} from '../types/institute';

interface DataContextValue {
  courses: Course[];
  students: Student[];
  outreachStudents: OutreachStudent[];
  payments: Payment[];
  receipts: Receipt[];
  attendance: AttendanceRecord[];
  staffList: StaffMember[];
  staffInvites: StaffInvite[];
  activityLogs: ActivityLog[];
  backups: BackupRecord[];
  dataLoading: boolean;
  studentFinancials: Record<string, StudentFinancialSummary>;
  outreachFinancials: Record<string, StudentFinancialSummary>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, staffProfile, needsMemberSelection } = useAuth();

  const [rawCourses, setRawCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [outreachStudents, setOutreachStudents] = useState<OutreachStudent[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const isActive = Boolean(firebaseUser && staffProfile && staffProfile.status === 'Active' && !needsMemberSelection);
  const role = staffProfile?.role;

  useEffect(() => {
    if (!isActive || !role) {
      setRawCourses([]);
      setStudents([]);
      setOutreachStudents([]);
      setPayments([]);
      setReceipts([]);
      setAttendance([]);
      setStaffList([]);
      setStaffInvites([]);
      setActivityLogs([]);
      setBackups([]);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'courses'),
        (snap) => {
          setRawCourses(snap.docs.map((d) => ({ ...(d.data() as Course), id: d.id })));
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'courses')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'students'),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as Student), id: d.id }));
          list.sort((a, b) => (b.registrationDate || '').localeCompare(a.registrationDate || ''));
          setStudents(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'outreach_students'),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as OutreachStudent), id: d.id }));
          list.sort((a, b) => (b.registrationDate || '').localeCompare(a.registrationDate || ''));
          setOutreachStudents(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'outreach_students')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'attendance'),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as AttendanceRecord), id: d.id }));
          list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          setAttendance(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      )
    );

    if (isAdminOrManager(role) || role === 'Accountant' || role === 'Registrar') {
      unsubs.push(
        onSnapshot(
          collection(db, 'payments'),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as Payment), id: d.id }));
            list.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
            setPayments(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'receipts'),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as Receipt), id: d.id }));
            list.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
            setReceipts(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'receipts')
        )
      );
    }

    if (isAdminOrManager(role)) {
      unsubs.push(
        onSnapshot(
          collection(db, 'staff'),
          (snap) => {
            setStaffList(snap.docs.map((d) => ({ ...(d.data() as StaffMember), uid: d.id })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'activity_logs'),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as ActivityLog), id: d.id }));
            list.sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''));
            setActivityLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activity_logs')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'staff_invites'),
          (snap) => {
            setStaffInvites(snap.docs.map((d) => ({ ...(d.data() as StaffInvite), id: d.id })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'staff_invites')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'backups'),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as BackupRecord), id: d.id }));
            list.sort((a, b) => b.id.localeCompare(a.id));
            setBackups(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'backups')
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [isActive, role]);

  // Always present exactly the 8 official courses in canonical order, merging live Firestore fees/durations if edited by Admin
  const courses = useMemo<Course[]>(() => {
    const map = new Map(rawCourses.map((c) => [c.id, c]));
    return OFFICIAL_COURSES.map((official) => {
      const stored = map.get(official.id);
      if (stored && OFFICIAL_COURSE_IDS.includes(stored.id)) {
        if (official.id === 'basic-driving') {
          return {
            ...stored,
            feeTzs: stored.feeTzs === 320000 ? official.feeTzs : stored.feeTzs,
            theoryFeeTzs: stored.theoryFeeTzs ?? official.theoryFeeTzs,
            policeFeeTzs: stored.policeFeeTzs ?? official.policeFeeTzs,
          };
        }
        return stored;
      }
      return {
        ...official,
        updatedBy: 'system',
      };
    });
  }, [rawCourses]);

  const studentFinancials = useMemo<Record<string, StudentFinancialSummary>>(() => {
    const paidByStudent = new Map<string, { sum: number; discount: number; count: number }>();
    payments
      .filter((p) => p.programType === 'vocational')
      .forEach((p) => {
        const prev = paidByStudent.get(p.studentId) ?? { sum: 0, discount: 0, count: 0 };
        paidByStudent.set(p.studentId, {
          sum: prev.sum + (Number(p.amountPaidTzs) || 0),
          discount: prev.discount + (Number(p.discountTzs) || 0),
          count: prev.count + 1,
        });
      });

    const out: Record<string, StudentFinancialSummary> = {};
    students.forEach((s) => {
      const fee = Number(s.courseFeeTzs) || 0;
      const info = paidByStudent.get(s.id) ?? { sum: 0, discount: 0, count: 0 };
      const netFee = Math.max(0, fee - info.discount);
      const balance = Math.max(0, fee - info.sum - info.discount);
      const settled = info.sum + info.discount;
      const status = settled >= fee && fee > 0 ? 'Paid' : settled > 0 ? 'Partially Paid' : 'Not Paid';
      out[s.id] = {
        studentId: s.id,
        expectedFeeTzs: fee,
        totalPaidTzs: info.sum,
        totalDiscountTzs: info.discount,
        netFeeTzs: netFee,
        balanceTzs: balance,
        status,
        paymentCount: info.count,
      };
    });
    return out;
  }, [students, payments]);

  const outreachFinancials = useMemo<Record<string, StudentFinancialSummary>>(() => {
    const paidByStudent = new Map<string, { sum: number; discount: number; count: number }>();
    payments
      .filter((p) => p.programType === 'outreach')
      .forEach((p) => {
        const prev = paidByStudent.get(p.studentId) ?? { sum: 0, discount: 0, count: 0 };
        paidByStudent.set(p.studentId, {
          sum: prev.sum + (Number(p.amountPaidTzs) || 0),
          discount: prev.discount + (Number(p.discountTzs) || 0),
          count: prev.count + 1,
        });
      });

    const out: Record<string, StudentFinancialSummary> = {};
    outreachStudents.forEach((s) => {
      const fee = Number(s.feeTzs) || 0;
      const info = paidByStudent.get(s.id) ?? { sum: 0, discount: 0, count: 0 };
      const netFee = Math.max(0, fee - info.discount);
      const balance = Math.max(0, fee - info.sum - info.discount);
      const settled = info.sum + info.discount;
      const status = settled >= fee && fee > 0 ? 'Paid' : settled > 0 ? 'Partially Paid' : 'Not Paid';
      out[s.id] = {
        studentId: s.id,
        expectedFeeTzs: fee,
        totalPaidTzs: info.sum,
        totalDiscountTzs: info.discount,
        netFeeTzs: netFee,
        balanceTzs: balance,
        status,
        paymentCount: info.count,
      };
    });
    return out;
  }, [outreachStudents, payments]);

  return (
    <DataContext.Provider
      value={{
        courses,
        students,
        outreachStudents,
        payments,
        receipts,
        attendance,
        staffList,
        staffInvites,
        activityLogs,
        backups,
        dataLoading,
        studentFinancials,
        outreachFinancials,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
