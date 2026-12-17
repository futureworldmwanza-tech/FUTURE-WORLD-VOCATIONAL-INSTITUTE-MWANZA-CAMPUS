import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CreditCard,
  FileText,
  Printer,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  formatRoleLabel,
  formatTzs,
  getTanzaniaNowParts,
  INSTITUTE_INFO,
  isSuperAdminUser,
  MONTHS,
  OUTREACH_OPTIONS,
} from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import type { ModuleId, StaffRole } from '../types/institute';

export function DashboardView({
  onNavigate,
  onAssignManagementRole,
}: {
  onNavigate: (moduleId: ModuleId) => void;
  onAssignManagementRole?: (role: StaffRole) => void;
}) {
  const { staffProfile, accountProfile, activeSharedSlot, portalSettings, canAccessModule } = useAuth();
  const { courses, students, outreachStudents, payments, staffList, studentFinancials, outreachFinancials, dataLoading } =
    useData();

  const tz = getTanzaniaNowParts();
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const availableYears = useMemo(() => {
    const years = new Set<number>([tz.year, 2026, 2027]);
    students.forEach((s) => s.registrationYear && years.add(s.registrationYear));
    outreachStudents.forEach((o) => o.registrationYear && years.add(o.registrationYear));
    payments.forEach((p) => p.paymentYear && years.add(p.paymentYear));
    return Array.from(years).sort((a, b) => b - a);
  }, [students, outreachStudents, payments, tz.year]);

  const effectiveYear = selectedYear === 'all' ? tz.year : Number(selectedYear);
  const effectiveMonth = selectedMonth === 'all' ? tz.month : Number(selectedMonth);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (selectedCourseId !== 'all' && s.courseId !== selectedCourseId) return false;
      if (selectedYear !== 'all' && s.registrationYear !== Number(selectedYear)) return false;
      if (selectedMonth !== 'all' && s.registrationMonth !== Number(selectedMonth)) return false;
      return true;
    });
  }, [students, selectedCourseId, selectedYear, selectedMonth]);

  const filteredStudentIds = useMemo(() => new Set(filteredStudents.map((s) => s.id)), [filteredStudents]);
  const courseStudentIds = useMemo(() => {
    if (selectedCourseId === 'all') return null;
    return new Set(students.filter((s) => s.courseId === selectedCourseId).map((s) => s.id));
  }, [students, selectedCourseId]);

  const metrics = useMemo(() => {
    let totalExpectedFees = 0;
    let totalPaymentsForFilteredStudents = 0;
    let totalDiscountsForFilteredStudents = 0;
    let fullyPaidCount = 0;
    let partiallyPaidCount = 0;
    let unpaidCount = 0;

    filteredStudents.forEach((s) => {
      const fin = studentFinancials[s.id] ?? {
        expectedFeeTzs: Number(s.courseFeeTzs) || 0,
        totalPaidTzs: 0,
        totalDiscountTzs: 0,
        netFeeTzs: Number(s.courseFeeTzs) || 0,
        balanceTzs: Number(s.courseFeeTzs) || 0,
        status: 'Not Paid' as const,
      };
      totalExpectedFees += fin.expectedFeeTzs;
      totalPaymentsForFilteredStudents += fin.totalPaidTzs;
      totalDiscountsForFilteredStudents += fin.totalDiscountTzs;

      if (fin.status === 'Paid') fullyPaidCount++;
      else if (fin.status === 'Partially Paid') partiallyPaidCount++;
      else unpaidCount++;
    });

    // Period-based payment collections from actual payment transactions
    const periodPayments = payments.filter((p) => {
      if (p.programType !== 'vocational') return false;
      if (courseStudentIds && !courseStudentIds.has(p.studentId)) return false;
      if (selectedYear !== 'all' && p.paymentYear !== Number(selectedYear)) return false;
      if (selectedMonth !== 'all' && p.paymentMonth !== Number(selectedMonth)) return false;
      return true;
    });

    const periodCollected = periodPayments.reduce((acc, p) => acc + (Number(p.amountPaidTzs) || 0), 0);

    // Monthly Registrations (for effectiveYear & effectiveMonth, respecting course filter)
    const monthlyRegistrations = students.filter((s) => {
      if (selectedCourseId !== 'all' && s.courseId !== selectedCourseId) return false;
      return s.registrationYear === effectiveYear && s.registrationMonth === effectiveMonth;
    }).length;

    // Monthly Revenue (all payments in effectiveYear & effectiveMonth, respecting course filter)
    const monthlyRevenue = payments
      .filter((p) => {
        if (courseStudentIds && (p.programType !== 'vocational' || !courseStudentIds.has(p.studentId))) return false;
        return p.paymentYear === effectiveYear && p.paymentMonth === effectiveMonth;
      })
      .reduce((acc, p) => acc + (Number(p.amountPaidTzs) || 0), 0);

    // Annual Revenue (all payments in effectiveYear, respecting course filter)
    const annualRevenue = payments
      .filter((p) => {
        if (courseStudentIds && (p.programType !== 'vocational' || !courseStudentIds.has(p.studentId))) return false;
        return p.paymentYear === effectiveYear;
      })
      .reduce((acc, p) => acc + (Number(p.amountPaidTzs) || 0), 0);

    const outstandingBalance = Math.max(
      0,
      totalExpectedFees - totalPaymentsForFilteredStudents - totalDiscountsForFilteredStudents
    );

    return {
      totalStudents: filteredStudents.length,
      totalCourses: courses.length,
      totalExpectedFees,
      totalDiscounts: totalDiscountsForFilteredStudents,
      paymentsReceived: totalPaymentsForFilteredStudents,
      periodCollected,
      outstandingBalance,
      fullyPaidCount,
      partiallyPaidCount,
      unpaidCount,
      monthlyRegistrations,
      monthlyRevenue,
      annualRevenue,
    };
  }, [
    filteredStudents,
    studentFinancials,
    payments,
    courseStudentIds,
    selectedYear,
    selectedMonth,
    selectedCourseId,
    effectiveYear,
    effectiveMonth,
    courses.length,
  ]);

  const outreachStats = useMemo(() => {
    const filteredOutreach = outreachStudents.filter((o) => {
      if (selectedYear !== 'all' && o.registrationYear !== Number(selectedYear)) return false;
      if (selectedMonth !== 'all' && o.registrationMonth !== Number(selectedMonth)) return false;
      return true;
    });

    let theoryOnly = 0;
    let theoryAndPractical = 0;
    let expected = 0;
    let paid = 0;
    let discount = 0;

    filteredOutreach.forEach((o) => {
      if (o.programOption === 'Theory only') theoryOnly++;
      else theoryAndPractical++;
      const fin = outreachFinancials[o.id];
      expected += fin?.expectedFeeTzs ?? o.feeTzs;
      paid += fin?.totalPaidTzs ?? 0;
      discount += fin?.totalDiscountTzs ?? 0;
    });

    return {
      total: filteredOutreach.length,
      theoryOnly,
      theoryAndPractical,
      expected,
      paid,
      discount,
      balance: Math.max(0, expected - paid - discount),
    };
  }, [outreachStudents, outreachFinancials, selectedYear, selectedMonth]);

  const studentsByCourse = useMemo(() => {
    return courses.map((course) => {
      const enrolled = filteredStudents.filter((s) => s.courseId === course.id);
      let expected = 0;
      let paid = 0;
      let discount = 0;
      enrolled.forEach((s) => {
        const fin = studentFinancials[s.id];
        expected += fin?.expectedFeeTzs ?? s.courseFeeTzs;
        paid += fin?.totalPaidTzs ?? 0;
        discount += fin?.totalDiscountTzs ?? 0;
      });
      return {
        course,
        count: enrolled.length,
        expected,
        paid,
        discount,
        balance: Math.max(0, expected - paid - discount),
      };
    });
  }, [courses, filteredStudents, studentFinancials]);

  const canManageStaff =
    isSuperAdminUser(staffProfile?.role, accountProfile?.email, Boolean(activeSharedSlot)) ||
    canAccessModule('staff-management');

  const managementSeats = useMemo(() => {
    const seats: { role: StaffRole; title: string; subtitle: string; badge: string }[] = [
      {
        role: 'SuperAdmin',
        title: '1. Super Admin',
        subtitle: 'Msimamizi Mkuu (Juu Kabisa) — Anasimamia Admin & wote, Reset Password, Mipangilio ya Chuo',
        badge: 'Top Authority',
      },
      {
        role: 'Admin',
        title: '2. Admin',
        subtitle: 'Chini ya Super Admin — Anaendesha shughuli zote na ana uwezo wa kufuta wanafunzi',
        badge: 'Delete Students + Ops',
      },
      {
        role: 'Manager',
        title: '3. Manager',
        subtitle: 'Usimamizi wa chuo, ripoti za uendeshaji, ufuatiliaji wa wanafunzi na malipo',
        badge: 'Management',
      },
      {
        role: 'Accountant',
        title: '4. Accountant',
        subtitle: 'Malipo, risiti rasmi (CRDB/NMB), punguzo la ada na ripoti za fedha',
        badge: 'Finance',
      },
      {
        role: 'Registrar',
        title: '5. Registrar',
        subtitle: 'Usajili wa wanafunzi wa chuoni, rekodi za usajili na Outreach Program',
        badge: 'Admissions',
      },
      {
        role: 'Instructor',
        title: '6. Instructor',
        subtitle: 'Kuchukua mahudhurio ya kila siku na orodha ya wanafunzi darasani',
        badge: 'Attendance',
      },
    ];

    const sharedSlotsList = portalSettings?.sharedProfiles || [];

    return seats.map((seat) => {
      const activeAccounts = staffList.filter((m) => {
        if (m.status !== 'Active') return false;
        if (seat.role === 'SuperAdmin') {
          return m.role === 'SuperAdmin' || (m.email.toLowerCase() === 'phiderisanthony@gmail.com' && m.role === 'Admin');
        }
        if (seat.role === 'Admin' && m.email.toLowerCase() === 'phiderisanthony@gmail.com') {
          return false;
        }
        return m.role === seat.role;
      });

      const sharedMatch = sharedSlotsList.find((s) => s.role === seat.role && s.status === 'Active');

      return {
        ...seat,
        accounts: activeAccounts,
        sharedName: portalSettings?.sharedModeEnabled ? sharedMatch?.fullName : undefined,
      };
    });
  }, [staffList, portalSettings]);

  const effectiveMonthLabel = MONTHS.find((m) => m.value === effectiveMonth)?.label ?? String(effectiveMonth);

  const handleResetFilters = () => {
    setSelectedCourseId('all');
    setSelectedYear('all');
    setSelectedMonth('all');
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            {INSTITUTE_INFO.location} · Local Date: {tz.dateStr} (EAT)
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
            {INSTITUTE_INFO.name} Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Signed in as <span className="font-medium text-slate-800">{staffProfile?.fullName}</span> ({formatRoleLabel(staffProfile?.role)}) · Live Firestore totals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canAccessModule('student-registration') && (
            <button
              type="button"
              onClick={() => onNavigate('student-registration')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Register Student
            </button>
          )}
          {canAccessModule('payment-form') && (
            <button
              type="button"
              onClick={() => onNavigate('payment-form')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Record Payment
            </button>
          )}
          {canAccessModule('attendance') && (
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              Mark Attendance
            </button>
          )}
          {canAccessModule('print-list') && (
            <button
              type="button"
              onClick={() => onNavigate('print-list')}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Lists
            </button>
          )}
          {canAccessModule('staff-management') && (
            <button
              type="button"
              onClick={() => onNavigate('staff-management')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 transition-colors cursor-pointer"
            >
              <UserCog className="w-4 h-4" />
              Staff Management
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">Filter by Course</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">All 8 Official Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="w-full md:w-40">
          <label className="block text-xs font-medium text-slate-600 mb-1">Filter by Year</label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">All Years</option>
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div className="w-full md:w-44">
          <label className="block text-xs font-medium text-slate-600 mb-1">Filter by Month</label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">All Months</option>
            {MONTHS.map((m) => (
              <option key={m.value} value={String(m.value)}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleResetFilters}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset (All Years)
        </button>
      </div>

      {dataLoading && students.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse h-28" />
          ))}
        </div>
      ) : (
        <>
          {/* Primary Financial & Student KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Students</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-tabular">
                {metrics.totalStudents.toLocaleString()}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Total Official Courses: <span className="font-semibold text-slate-800">{metrics.totalCourses}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Expected Fees</span>
                <BookOpen className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-tabular">
                {formatTzs(metrics.totalExpectedFees)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                {metrics.totalDiscounts > 0
                  ? `Discounts (Punguzo): ${formatTzs(metrics.totalDiscounts)}`
                  : `Based on ${metrics.totalStudents} filtered enrollments`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Payments Received</span>
                <CreditCard className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 font-mono-tabular">
                {formatTzs(metrics.paymentsReceived)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                {metrics.totalExpectedFees > 0
                  ? `${Math.round((metrics.paymentsReceived / metrics.totalExpectedFees) * 100)}% collection rate`
                  : 'No fees billed in current filter'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Outstanding Balance</span>
                <FileText className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-red-700 font-mono-tabular">
                {formatTzs(metrics.outstandingBalance)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Expected Fees minus Payments &amp; Discounts
              </div>
            </div>
          </div>

          {/* Payment Standing + Period Revenue Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-bold text-slate-900">Student Fee Payment Status</h2>
              <p className="text-xs text-slate-500 mt-0.5">Breakdown across filtered regular vocational students</p>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="text-xs font-medium text-emerald-800">Fully Paid</div>
                  <div className="mt-1 text-xl font-bold text-emerald-900 font-mono-tabular">
                    {metrics.fullyPaidCount}
                  </div>
                </div>
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="text-xs font-medium text-amber-800">Partially Paid</div>
                  <div className="mt-1 text-xl font-bold text-amber-900 font-mono-tabular">
                    {metrics.partiallyPaidCount}
                  </div>
                </div>
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg">
                  <div className="text-xs font-medium text-red-800">Unpaid</div>
                  <div className="mt-1 text-xl font-bold text-red-900 font-mono-tabular">
                    {metrics.unpaidCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-bold text-slate-900">Period Registrations &amp; Revenue</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {effectiveMonthLabel} {effectiveYear} &amp; Annual {effectiveYear} (Tanzania EAT)
              </p>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs font-medium text-slate-600">Monthly Registrations</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 font-mono-tabular">
                    {metrics.monthlyRegistrations}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {effectiveMonthLabel} {effectiveYear}
                  </div>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs font-medium text-slate-600">Monthly Revenue</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700 font-mono-tabular">
                    {formatTzs(metrics.monthlyRevenue)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {effectiveMonthLabel} {effectiveYear}
                  </div>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs font-medium text-slate-600">Annual Revenue</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">
                    {formatTzs(metrics.annualRevenue)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Year {effectiveYear}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Separate Outreach Program Statistics */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  Outreach Program Statistics (Separate Program)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Theory only ({formatTzs(OUTREACH_OPTIONS['Theory only'].feeTzs)} · 1 week) &amp; Theory and practical (
                  {formatTzs(OUTREACH_OPTIONS['Theory and practical'].feeTzs)} · 3 weeks)
                </p>
              </div>
              {canAccessModule('outreach') && (
                <button
                  type="button"
                  onClick={() => onNavigate('outreach')}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer self-start sm:self-auto"
                >
                  Open Outreach Program →
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Outreach Students</div>
                <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">{outreachStats.total}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Theory Only</div>
                <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">{outreachStats.theoryOnly}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Theory &amp; Practical</div>
                <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">
                  {outreachStats.theoryAndPractical}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Outreach Fees</div>
                <div className="mt-1 text-sm font-bold text-slate-900 font-mono-tabular">
                  {formatTzs(outreachStats.expected)}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Outreach Paid</div>
                <div className="mt-1 text-sm font-bold text-emerald-700 font-mono-tabular">
                  {formatTzs(outreachStats.paid)}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Outreach Balance</div>
                <div className="mt-1 text-sm font-bold text-red-700 font-mono-tabular">
                  {formatTzs(outreachStats.balance)}
                </div>
              </div>
            </div>
          </div>

          {/* Students by Official Course Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Students by Official Course (8 Courses)</h2>
                <p className="text-xs text-slate-500">
                  Live enrollment counts, fees, payments, and balances per official vocational course
                </p>
              </div>
              {canAccessModule('courses') && (
                <button
                  type="button"
                  onClick={() => onNavigate('courses')}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer self-start sm:self-auto"
                >
                  View Course Catalog →
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Course Name</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3 text-right">Official Fee</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Expected Fees</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {studentsByCourse.map(({ course, count, expected, paid, balance }) => (
                    <tr key={course.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{course.name}</div>
                        <div className="text-xs text-slate-500">
                          {course.code}
                          {course.requiresDrivingClasses ? ' · Licence Classes A, A2, B, D' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{course.durationLabel}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                        {formatTzs(course.feeTzs)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                        {count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                        {formatTzs(expected)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-emerald-700 whitespace-nowrap">
                        {formatTzs(paid)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-red-700 whitespace-nowrap">
                        {formatTzs(balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {/* 6 Management Hierarchy Panel (Super Admin on top, Admin below, 4 remaining seats ready to assign) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#820d14]" />
                  Institute Management (Nafasi 6 za Uongozi)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Juu ni <strong>Super Admin</strong>, akifuatiwa na <strong>Admin</strong> (mwenye uwezo wa kufuta wanafunzi), kisha nafasi 4 zilizobaki tayari kuingizwa.
                </p>
              </div>
              {canManageStaff && (
                <button
                  type="button"
                  onClick={() => onNavigate('staff-management')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 cursor-pointer self-start sm:self-auto"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  Open Staff Management
                </button>
              )}
            </div>

            {/* Top Hierarchy: #1 Super Admin & #2 Admin */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {managementSeats.slice(0, 2).map((seat) => {
                const isTop = seat.role === 'SuperAdmin';
                const assignedNames = seat.accounts.map((a) => a.fullName);
                const displayText =
                  assignedNames.length > 0
                    ? assignedNames.join(', ')
                    : seat.sharedName
                    ? `${seat.sharedName} (Email ya Chuo)`
                    : 'Bado hajaingizwa — Tayari kuingizwa';
                const isAssigned = assignedNames.length > 0 || Boolean(seat.sharedName);

                return (
                  <div
                    key={seat.role}
                    className={`p-4 rounded-xl border ${
                      isTop ? 'bg-red-50/70 border-red-300' : 'bg-slate-50 border-slate-300'
                    } flex flex-col justify-between gap-3`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-sm font-bold ${isTop ? 'text-[#820d14]' : 'text-slate-900'}`}>
                          {seat.title}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isTop ? 'bg-[#820d14] text-white' : 'bg-slate-800 text-white'
                          }`}
                        >
                          {seat.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{seat.subtitle}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                      <span
                        className={`text-xs font-semibold truncate ${
                          isAssigned ? 'text-emerald-800' : 'text-amber-700'
                        }`}
                      >
                        {displayText}
                      </span>
                      {canManageStaff && (
                        <button
                          type="button"
                          onClick={() =>
                            onAssignManagementRole
                              ? onAssignManagementRole(seat.role)
                              : onNavigate('staff-management')
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-slate-800 rounded-md hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          {isAssigned ? 'Simamia / Ongeza' : 'Ingiza Mtu'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Remaining 4 Seats Ready to Enter/Assign */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {managementSeats.slice(2).map((seat) => {
                const assignedNames = seat.accounts.map((a) => a.fullName);
                const displayText =
                  assignedNames.length > 0
                    ? assignedNames.join(', ')
                    : seat.sharedName
                    ? `${seat.sharedName} (Email ya Chuo)`
                    : 'Bado hajaingizwa';
                const isAssigned = assignedNames.length > 0 || Boolean(seat.sharedName);

                return (
                  <div
                    key={seat.role}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-900">{seat.title}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {seat.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">{seat.subtitle}</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-medium truncate ${
                          isAssigned ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {displayText}
                      </span>
                      {canManageStaff && (
                        <button
                          type="button"
                          onClick={() =>
                            onAssignManagementRole
                              ? onAssignManagementRole(seat.role)
                              : onNavigate('staff-management')
                          }
                          className="px-2 py-1 text-[11px] font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          {isAssigned ? 'Ongeza' : 'Ingiza'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
