import type { Course, DrivingClass, DrivingOption, ModuleId, OutreachOption, StaffRole } from '../types/institute';

export const INSTITUTE_INFO = {
  name: 'Future World Vocational Institute',
  shortName: 'Future World VTC',
  location: 'Mwanza – Kisesa, Tanzania',
  timezone: 'Africa/Dar_es_Salaam',
  currency: 'TZS',
};

export const OFFICIAL_COURSES: Omit<Course, 'updatedAt' | 'updatedBy'>[] = [
  {
    id: 'basic-driving',
    code: 'FW-BD01',
    name: 'Basic Driving',
    feeTzs: 330000,
    theoryFeeTzs: 250000,
    policeFeeTzs: 200000,
    durationLabel: '1 month',
    durationValue: 1,
    durationUnit: 'months',
    requiresDrivingClasses: true,
    description:
      'Road safety, traffic regulations, and practical vehicle operation for driving licence preparation (Theory & practical 330,000, Theory only 250,000, or Police Certificate Update 200,000).',
    status: 'Active',
  },
  {
    id: 'welding',
    code: 'FW-WL02',
    name: 'Welding',
    feeTzs: 500000,
    durationLabel: '6 months',
    durationValue: 6,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'Arc, MIG/TIG metal fabrication, structural joining, and workshop safety standards.',
    status: 'Active',
  },
  {
    id: 'umeme-wa-majumbani',
    code: 'FW-EL03',
    name: 'Umeme wa Majumbani',
    feeTzs: 500000,
    durationLabel: '6 months',
    durationValue: 6,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'Domestic electrical wiring, distribution boards, earthing, and installation troubleshooting.',
    status: 'Active',
  },
  {
    id: 'ufundi-wa-magari-na-udereva',
    code: 'FW-AM04',
    name: 'Ufundi wa Magari na Udereva',
    feeTzs: 750000,
    durationLabel: '7 months',
    durationValue: 7,
    durationUnit: 'months',
    requiresDrivingClasses: true,
    description: 'Combined motor vehicle mechanics, engine diagnostics, maintenance, and practical driving training.',
    status: 'Active',
  },
  {
    id: 'ufundi-wa-pikipiki-na-bajaji',
    code: 'FW-MB05',
    name: 'Ufundi wa Pikipiki na Bajaji',
    feeTzs: 700000,
    durationLabel: '6 months',
    durationValue: 6,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'Two-wheeler and three-wheeler (Bajaji) engine overhaul, transmission, and electrical repair.',
    status: 'Active',
  },
  {
    id: 'tourism-and-tour-guide',
    code: 'FW-TG06',
    name: 'Tourism and Tour Guide',
    feeTzs: 850000,
    durationLabel: '12 months',
    durationValue: 12,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'East African wildlife interpretation, tour operations, hospitality ethics, and itinerary planning.',
    status: 'Active',
  },
  {
    id: 'hotel-management',
    code: 'FW-HM07',
    name: 'Hotel Management',
    feeTzs: 650000,
    durationLabel: '9 months',
    durationValue: 9,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'Front office operations, food & beverage service, housekeeping, and hospitality administration.',
    status: 'Active',
  },
  {
    id: 'mapambo-ususi-na-urembo',
    code: 'FW-CS08',
    name: 'Mapambo, Ususi na Urembo',
    feeTzs: 500000,
    durationLabel: '6 months',
    durationValue: 6,
    durationUnit: 'months',
    requiresDrivingClasses: false,
    description: 'Cosmetology, hair braiding & styling, bridal makeup, skin care, and salon entrepreneurship.',
    status: 'Active',
  },
];

export const OFFICIAL_COURSE_IDS = OFFICIAL_COURSES.map((c) => c.id);

export const OUTREACH_OPTIONS: Record<OutreachOption, { feeTzs: number; durationLabel: string; description: string }> = {
  'Theory only': {
    feeTzs: 150000,
    durationLabel: '1 week',
    description: 'Outreach intensive classroom theory sessions (1 week).',
  },
  'Theory and practical': {
    feeTzs: 250000,
    durationLabel: '3 weeks',
    description: 'Outreach classroom theory combined with supervised field/practical sessions (3 weeks).',
  },
};

export const DRIVING_OPTIONS: { value: DrivingOption; label: string; defaultFeeTzs: number }[] = [
  { value: 'Theory and practical', label: 'Theory & practical (Nadharia na Vitendo)', defaultFeeTzs: 330000 },
  { value: 'Theory only', label: 'Theory only (Nadharia Pekee)', defaultFeeTzs: 250000 },
  {
    value: 'Police Certificate Update',
    label: 'Police Certificate Update (Kubadili Cheti / Mfumo wa Polisi)',
    defaultFeeTzs: 200000,
  },
];

const COURSE_REG_PREFIXES: Record<string, string> = {
  'basic-driving': 'FW-BD',
  welding: 'FW-WL',
  'umeme-wa-majumbani': 'FW-EL',
  'ufundi-wa-magari-na-udereva': 'FW-AM',
  'ufundi-wa-pikipiki-na-bajaji': 'FW-MB',
  'tourism-and-tour-guide': 'FW-TG',
  'hotel-management': 'FW-HM',
  'mapambo-ususi-na-urembo': 'FW-CS',
};

export function getCourseRegPrefix(courseId: string, courseCode?: string): string {
  if (COURSE_REG_PREFIXES[courseId]) {
    return COURSE_REG_PREFIXES[courseId];
  }
  const matched = OFFICIAL_COURSES.find((c) => c.id === courseId);
  if (matched && COURSE_REG_PREFIXES[matched.id]) {
    return COURSE_REG_PREFIXES[matched.id];
  }
  const clean = (courseCode || courseId).replace(/^FW-/i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
  return `FW-${clean || 'ST'}`;
}

export const DRIVING_LICENCE_CLASSES: { code: DrivingClass; label: string; description: string }[] = [
  { code: 'A', label: 'Class A', description: 'Heavy / Standard Motorcycles' },
  { code: 'A2', label: 'Class A2', description: 'Light Motorcycles & Three-Wheelers (Bajaji)' },
  { code: 'B', label: 'Class B', description: 'Light Motor Vehicles & Saloon Cars' },
  { code: 'D', label: 'Class D', description: 'Commercial & Passenger Vehicles' },
];

export const EDUCATION_LEVELS = [
  'Below Primary',
  'Primary',
  'Ordinary Level',
  'Advanced Level',
  'Diploma',
  'Degree',
  'Masters',
  'PhD',
];

export const ENROLLMENT_TYPES = [
  'Full-Time (Regular)',
  'Part-Time',
  'Morning Session',
  'Afternoon Session',
  'Weekend Intensive',
  'Sponsored',
];

export const PAYMENT_METHODS = [
  'Cash',
  'M-Pesa',
  'Tigo Pesa (Mixx by Yas)',
  'Airtel Money',
  'HaloPesa',
  'CRDB Bank',
  'NMB Bank',
];

export const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export const ROLE_PERMISSIONS: Record<StaffRole, ModuleId[]> = {
  SuperAdmin: [
    'dashboard',
    'student-registration',
    'registration-records',
    'courses',
    'course-form',
    'attendance',
    'attendance-records',
    'attendance-list',
    'payments',
    'payment-form',
    'payment-records',
    'payment-list',
    'reports',
    'outreach',
    'print-list',
    'staff-management',
    'activity-logs',
    'backup-restore',
    'profile',
  ],
  Admin: [
    'dashboard',
    'student-registration',
    'registration-records',
    'courses',
    'course-form',
    'attendance',
    'attendance-records',
    'attendance-list',
    'payments',
    'payment-form',
    'payment-records',
    'payment-list',
    'reports',
    'outreach',
    'print-list',
    'staff-management',
    'activity-logs',
    'backup-restore',
    'profile',
  ],
  Manager: [
    'dashboard',
    'student-registration',
    'registration-records',
    'courses',
    'course-form',
    'attendance',
    'attendance-records',
    'attendance-list',
    'payments',
    'payment-form',
    'payment-records',
    'payment-list',
    'reports',
    'outreach',
    'print-list',
    'activity-logs',
    'backup-restore',
    'profile',
  ],
  Accountant: [
    'dashboard',
    'payments',
    'payment-form',
    'payment-records',
    'payment-list',
    'reports',
    'print-list',
    'outreach',
    'courses',
    'profile',
  ],
  Registrar: [
    'dashboard',
    'student-registration',
    'registration-records',
    'courses',
    'outreach',
    'reports',
    'print-list',
    'profile',
  ],
  Instructor: [
    'dashboard',
    'attendance',
    'attendance-records',
    'attendance-list',
    'registration-records',
    'courses',
    'reports',
    'print-list',
    'profile',
  ],
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  SuperAdmin:
    'Super Admin (Juu Kabisa) — Msimamizi Mkuu wa mfumo: anasimamia Admin na management wote 6, kureset nenosiri, kozi, kufuta taarifa, activity logs, na backup/restore.',
  Admin:
    'Admin (Chini ya Super Admin) — Anaendesha usajili, ameongezewa uwezo wa kufuta wanafunzi, kozi, malipo, mahudhurio, ripoti, na uchapishaji.',
  Manager: 'Manager — Usimamizi wa chuo, ufuatiliaji wa wanafunzi, malipo, mahudhurio, na ripoti za uendeshaji.',
  Accountant: 'Accountant — Malipo, risiti rasmi, punguzo, na ripoti za fedha.',
  Registrar: 'Registrar — Usajili wa wanafunzi wa chuoni, rekodi za usajili, na Outreach Program.',
  Instructor: 'Instructor — Kuchukua mahudhurio ya kila siku na orodha ya wanafunzi darasani.',
};

export function isAdminOrManager(role?: StaffRole | null): boolean {
  return role === 'SuperAdmin' || role === 'Admin' || role === 'Manager';
}

export function isSuperAdminUser(
  role?: StaffRole | null,
  accountEmail?: string | null,
  hasActiveSharedSlot?: boolean
): boolean {
  if (role === 'SuperAdmin') return true;
  if (
    !hasActiveSharedSlot &&
    (role === 'Admin' || role === 'Manager') &&
    (accountEmail || '').trim().toLowerCase() === 'phiderisanthony@gmail.com'
  ) {
    return true;
  }
  return false;
}

export function formatRoleLabel(role?: StaffRole | null): string {
  if (role === 'SuperAdmin') return 'Super Admin';
  return role || '';
}

/**
 * Tanzania local time utilities (Africa/Dar_es_Salaam, UTC+3)
 */
export function getTanzaniaNowParts(): { dateStr: string; year: number; month: number; day: number; timeStr: string } {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Dar_es_Salaam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Dar_es_Salaam',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const dateStr = dateFmt.format(now); // YYYY-MM-DD
  const [y, m, d] = dateStr.split('-').map(Number);
  return {
    dateStr,
    year: y,
    month: m,
    day: d,
    timeStr: timeFmt.format(now),
  };
}

export function formatTzs(amount: number): string {
  return `TZS ${Math.round(Number(amount) || 0).toLocaleString('en-US')}`;
}

export function inviteKeyFromEmail(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function extractYearMonthFromDate(dateStr: string): { year: number; month: number } {
  const parts = dateStr.split('-').map(Number);
  if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { year: parts[0], month: parts[1] };
  }
  const tz = getTanzaniaNowParts();
  return { year: tz.year, month: tz.month };
}
