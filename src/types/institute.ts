export type StaffRole = 'SuperAdmin' | 'Admin' | 'Manager' | 'Accountant' | 'Registrar' | 'Instructor';

export type StaffStatus = 'Active' | 'Inactive' | 'Suspended';

export type DrivingClass = 'A' | 'A2' | 'B' | 'D';

export type StudentStatus = 'Active' | 'Completed' | 'Deferred' | 'Suspended';

export type OutreachOption = 'Theory only' | 'Theory and practical';

export type DrivingOption = 'Theory only' | 'Theory and practical' | 'Police Certificate Update';

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';

export type PaymentStatusLabel = 'Paid' | 'Partially Paid' | 'Not Paid';

export type ModuleId =
  | 'dashboard'
  | 'student-registration'
  | 'registration-records'
  | 'courses'
  | 'course-form'
  | 'attendance'
  | 'attendance-records'
  | 'attendance-list'
  | 'payments'
  | 'payment-form'
  | 'payment-records'
  | 'payment-list'
  | 'reports'
  | 'outreach'
  | 'print-list'
  | 'staff-management'
  | 'activity-logs'
  | 'backup-restore'
  | 'profile';

export interface StaffMember {
  uid: string;
  staffId?: string;
  fullName: string;
  email: string;
  phone: string;
  role: StaffRole;
  status: StaffStatus;
  assignedCourses: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  lastLoginAt?: string;
}

export interface SharedGateMeta {
  gateVersion: number;
  gateSalt: string;
  updatedAt?: unknown;
  updatedBy: string;
}

export interface StaffInvite {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: StaffRole;
  status: 'Active' | 'Inactive';
  assignedCourses: string[];
  claimed: boolean;
  claimedUid: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  feeTzs: number;
  theoryFeeTzs?: number;
  policeFeeTzs?: number;
  durationLabel: string;
  durationValue: number;
  durationUnit: 'months' | 'weeks';
  requiresDrivingClasses: boolean;
  description: string;
  status: 'Active' | 'Inactive';
  updatedAt?: unknown;
  updatedBy: string;
}

export interface Student {
  id: string;
  registrationNumber: string;
  registrationYear: number;
  registrationMonth: number;
  registrationDate: string;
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
  photoUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
}

export interface SharedStaffSlot {
  id: string;
  fullName: string;
  role: StaffRole;
  pinCode: string;
  status: 'Active' | 'Inactive';
}

export interface InstitutePortalSettings {
  name: string;
  location: string;
  timezone: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
  sharedModeEnabled?: boolean;
  sharedCollegeEmail?: string;
  sharedProfiles?: SharedStaffSlot[];
  updatedAt?: unknown;
  updatedBy: string;
}

export interface OutreachStudent {
  id: string;
  registrationNumber: string;
  registrationYear: number;
  registrationMonth: number;
  registrationDate: string;
  fullName: string;
  phone: string;
  email: string;
  gender: 'Male' | 'Female';
  address: string;
  trainingLocation?: string;
  trainingInstructor?: string;
  programOption: OutreachOption;
  feeTzs: number;
  durationLabel: string;
  drivingClasses: DrivingClass[];
  status: 'Active' | 'Completed' | 'Deferred';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
}

export interface Payment {
  id: string;
  receiptNumber: string;
  paymentYear: number;
  paymentMonth: number;
  paymentDate: string;
  programType: 'vocational' | 'outreach';
  studentId: string;
  studentName: string;
  registrationNumber: string;
  courseOrProgram: string;
  expectedFeeTzs: number;
  amountPaidTzs: number;
  discountTzs?: number;
  paymentMethod: string;
  referenceCode: string;
  notes: string;
  createdAt?: unknown;
  recordedByUid: string;
  recordedByName: string;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  paymentId: string;
  paymentYear: number;
  paymentDate: string;
  programType: 'vocational' | 'outreach';
  studentId: string;
  studentName: string;
  registrationNumber: string;
  courseOrProgram: string;
  drivingClasses: DrivingClass[];
  expectedFeeTzs: number;
  amountPaidTzs: number;
  discountTzs?: number;
  totalPaidToDateTzs: number;
  balanceRemainingTzs: number;
  paymentMethod: string;
  notes?: string;
  issuedByUid: string;
  issuedByName: string;
  createdAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  year: number;
  month: number;
  courseId: string;
  courseName: string;
  studentId: string;
  studentName: string;
  registrationNumber: string;
  status: AttendanceStatus;
  notes: string;
  markedByUid: string;
  markedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityLog {
  id: string;
  action: string;
  category: 'auth' | 'student' | 'payment' | 'attendance' | 'course' | 'staff' | 'system' | 'backup' | 'outreach';
  details: string;
  targetId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  timestampIso: string;
  createdAt?: unknown;
}

export interface BackupRecord {
  id: string;
  createdByUid: string;
  createdByName: string;
  format: 'json' | 'xlsx';
  recordCount: number;
  summary: string;
  createdAt?: unknown;
}

export interface StudentFinancialSummary {
  studentId: string;
  expectedFeeTzs: number;
  totalPaidTzs: number;
  totalDiscountTzs: number;
  netFeeTzs: number;
  balanceTzs: number;
  status: PaymentStatusLabel;
  paymentCount: number;
}
