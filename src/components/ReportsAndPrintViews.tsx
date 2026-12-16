import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, FileSpreadsheet, FileText, PenTool, Printer, Search, X } from 'lucide-react';
import { formatTzs, getTanzaniaNowParts, INSTITUTE_INFO, MONTHS } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { exportTableToExcel, exportTableToPdf, triggerSafePrint, type ExportColumn } from '../utils/exportUtils';
import { InstituteLogo } from './InstituteLogo';
import {
  loadSavedSignature,
  PrintableSignatureFooter,
  SignaturePadModal,
  type DocumentSignatures,
} from './SignaturePadModal';

type ReportType =
  | 'registration'
  | 'course'
  | 'payment'
  | 'outstanding'
  | 'attendance'
  | 'outreach'
  | 'monthly'
  | 'annual';

type PrintListType =
  | 'all-students'
  | 'by-course'
  | 'registration-list'
  | 'payment-list'
  | 'outstanding-list'
  | 'attendance-list'
  | 'outreach-list';

function PrintPreviewModal({
  title,
  subtitle,
  columns,
  rows,
  summaryLines,
  signatures,
  onOpenSign,
  onDownloadPdf,
  onClose,
}: {
  title: string;
  subtitle: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  summaryLines: string[];
  signatures: DocumentSignatures;
  onOpenSign: (slot: 'preparedBy' | 'approvedBy') => void;
  onDownloadPdf: () => void;
  onClose: () => void;
}) {
  const tz = getTanzaniaNowParts();
  const modal = (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 print-modal-root overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden print-container print-modal-surface my-auto">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="text-sm font-bold text-slate-900">Print Preview · {title}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenSign('preparedBy')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-red-300 bg-red-50 text-[#820d14] rounded-lg hover:bg-red-100 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              Sign / Weka Saini
            </button>
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#820d14] text-white rounded-lg hover:bg-red-900 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Save PDF
            </button>
            <button
              type="button"
              onClick={() => triggerSafePrint(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Document
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          <div className="border-b-2 border-[#820d14] pb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div className="flex items-start gap-3">
              <InstituteLogo
                alt="FWVI Logo"
                className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold text-slate-900">{INSTITUTE_INFO.name}</h2>
                <p className="text-xs text-slate-600">{INSTITUTE_INFO.location}</p>
                <h3 className="text-base font-bold text-slate-900 mt-1">{title}</h3>
                <p className="text-xs text-slate-600">{subtitle}</p>
              </div>
            </div>
            <div className="text-xs font-mono-tabular text-slate-600">
              Printed: {tz.dateStr} {tz.timeStr} EAT
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border border-slate-300">
              <thead className="bg-slate-100 border-b border-slate-300 font-semibold text-slate-800">
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} className={`px-3 py-2 border-r border-slate-200 last:border-r-0 ${c.align === 'right' ? 'text-right' : ''}`}>
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3 py-2 border-r border-slate-200 last:border-r-0 ${
                          c.align === 'right' ? 'text-right font-mono-tabular' : ''
                        }`}
                      >
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {summaryLines.length > 0 && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs font-semibold text-slate-800">
              {summaryLines.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}

          <PrintableSignatureFooter signatures={signatures} onOpenSign={onOpenSign} />
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

/**
 * Module 9: Complete Reports (All 8 Required Reports)
 */
export function ReportsView() {
  const { staffProfile } = useAuth();
  const { courses, students, outreachStudents, payments, attendance, studentFinancials, outreachFinancials } = useData();
  const tz = getTanzaniaNowParts();

  const [reportType, setReportType] = useState<ReportType>('registration');
  const [courseFilter, setCourseFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState(String(tz.year));
  const [monthFilter, setMonthFilter] = useState('all');
  const [previewOpen, setPreviewOpen] = useState(false);

  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : undefined;
  const [signatures, setSignatures] = useState<DocumentSignatures>(() => {
    const saved = sigStorageKey ? loadSavedSignature(sigStorageKey) : null;
    return saved ? { preparedBy: saved } : {};
  });
  const [signSlot, setSignSlot] = useState<'preparedBy' | 'approvedBy' | null>(null);

  const years = useMemo(() => {
    const s = new Set<number>([tz.year, 2026, 2027]);
    students.forEach((x) => x.registrationYear && s.add(x.registrationYear));
    payments.forEach((x) => x.paymentYear && s.add(x.paymentYear));
    outreachStudents.forEach((x) => x.registrationYear && s.add(x.registrationYear));
    return Array.from(s).sort((a, b) => b - a);
  }, [students, payments, outreachStudents, tz.year]);

  const dataset = useMemo<{
    title: string;
    columns: ExportColumn[];
    rows: Record<string, string | number>[];
    summaryLines: string[];
  }>(() => {
    const yr = yearFilter === 'all' ? null : Number(yearFilter);
    const mo = monthFilter === 'all' ? null : Number(monthFilter);

    const filterStu = students.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (yr && s.registrationYear !== yr) return false;
      if (mo && s.registrationMonth !== mo) return false;
      return true;
    });

    if (reportType === 'registration') {
      const columns: ExportColumn[] = [
        { header: 'Reg. No.', key: 'regNo' },
        { header: 'Date', key: 'date' },
        { header: 'Full Name', key: 'name' },
        { header: 'Phone', key: 'phone' },
        { header: 'Course', key: 'course' },
        { header: 'Licence Classes', key: 'classes' },
        { header: 'Fee (TZS)', key: 'fee', align: 'right' },
        { header: 'Status', key: 'status' },
      ];
      const rows = filterStu.map((s) => ({
        regNo: s.registrationNumber,
        date: s.registrationDate,
        name: s.fullName,
        phone: s.phone,
        course: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
        classes: s.drivingClasses.length ? s.drivingClasses.join(', ') : '—',
        fee: formatTzs(s.courseFeeTzs),
        status: s.status,
      }));
      const totalFees = filterStu.reduce((a, s) => a + s.courseFeeTzs, 0);
      return {
        title: 'Student Registration Report',
        columns,
        rows,
        summaryLines: [`Total Students Registered: ${filterStu.length}`, `Total Course Fees: ${formatTzs(totalFees)}`],
      };
    }

    if (reportType === 'course') {
      const targetCourses = courseFilter === 'all' ? courses : courses.filter((c) => c.id === courseFilter);
      const courseStats = targetCourses.map((c) => {
        const list = filterStu.filter((s) => s.courseId === c.id);
        const expected = list.reduce((a, s) => a + (studentFinancials[s.id]?.expectedFeeTzs ?? s.courseFeeTzs), 0);
        const discountNum = list.reduce((a, s) => a + (studentFinancials[s.id]?.totalDiscountTzs ?? 0), 0);
        const paid = list.reduce((a, s) => a + (studentFinancials[s.id]?.totalPaidTzs ?? 0), 0);
        return {
          code: c.code,
          name: c.name,
          duration: c.durationLabel,
          unitFee:
            c.theoryFeeTzs !== undefined
              ? `${formatTzs(c.feeTzs)} / ${formatTzs(c.theoryFeeTzs)}${c.policeFeeTzs !== undefined ? ` / ${formatTzs(c.policeFeeTzs)}` : ''}`
              : formatTzs(c.feeTzs),
          count: list.length,
          expected: formatTzs(expected),
          discountNum,
          discount: discountNum > 0 ? formatTzs(discountNum) : '',
          paid: formatTzs(paid),
          balance: formatTzs(Math.max(0, expected - paid - discountNum)),
        };
      });
      const hasCourseDisc = courseStats.some((r) => r.discountNum > 0);
      const columns: ExportColumn[] = [
        { header: 'Code', key: 'code' },
        { header: 'Official Course', key: 'name' },
        { header: 'Duration', key: 'duration' },
        { header: 'Official Fee', key: 'unitFee', align: 'right' },
        { header: 'Students', key: 'count', align: 'right' },
        { header: 'Expected Fees', key: 'expected', align: 'right' },
        ...(hasCourseDisc ? [{ header: 'Discounts', key: 'discount', align: 'right' as const }] : []),
        { header: 'Collected', key: 'paid', align: 'right' },
        { header: 'Outstanding', key: 'balance', align: 'right' },
      ];
      return {
        title: 'Official Courses Report',
        columns,
        rows: courseStats.map(({ discountNum: _dn, ...rest }) => rest),
        summaryLines: [`Official Courses Included: ${courseStats.length}`, `Filtered Enrollments: ${filterStu.length}`],
      };
    }

    if (reportType === 'payment') {
      const courseStudentIds =
        courseFilter === 'all' ? null : new Set(students.filter((s) => s.courseId === courseFilter).map((s) => s.id));
      const filteredPay = payments.filter((p) => {
        if (courseStudentIds && (p.programType !== 'vocational' || !courseStudentIds.has(p.studentId))) return false;
        if (yr && p.paymentYear !== yr) return false;
        if (mo && p.paymentMonth !== mo) return false;
        return true;
      });
      const total = filteredPay.reduce((a, p) => a + p.amountPaidTzs, 0);
      const totalDisc = filteredPay.reduce((a, p) => a + (p.discountTzs ?? 0), 0);
      const hasDisc = totalDisc > 0;
      return {
        title: 'Payment Report',
        columns: [
          { header: 'Receipt No.', key: 'receipt' },
          { header: 'Date', key: 'date' },
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Course / Program', key: 'course' },
          { header: 'Method', key: 'method' },
          { header: 'Amount Paid', key: 'amount', align: 'right' },
          ...(hasDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
          { header: 'Description / Maelezo', key: 'notes' },
        ],
        rows: filteredPay.map((p) => ({
          receipt: p.receiptNumber,
          date: p.paymentDate,
          regNo: p.registrationNumber,
          name: p.studentName,
          course: p.courseOrProgram,
          method: p.paymentMethod,
          amount: formatTzs(p.amountPaidTzs),
          ...(hasDisc ? { discount: (p.discountTzs ?? 0) > 0 ? formatTzs(p.discountTzs ?? 0) : '' } : {}),
          notes: p.notes || '—',
        })),
        summaryLines: [
          `Transactions: ${filteredPay.length}`,
          `Total Revenue Collected: ${formatTzs(total)}`,
          ...(totalDisc > 0 ? [`Total Discounts Granted: ${formatTzs(totalDisc)}`] : []),
        ],
      };
    }

    if (reportType === 'outstanding') {
      const withBalance = filterStu
        .map((s) => ({ s, fin: studentFinancials[s.id] }))
        .filter((x) => (x.fin?.balanceTzs ?? x.s.courseFeeTzs) > 0);
      const totalBal = withBalance.reduce((a, x) => a + (x.fin?.balanceTzs ?? x.s.courseFeeTzs), 0);
      const hasOutDisc = withBalance.some((x) => (x.fin?.totalDiscountTzs ?? 0) > 0);
      return {
        title: 'Outstanding Balance Report',
        columns: [
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Phone', key: 'phone' },
          { header: 'Course', key: 'course' },
          { header: 'Total Fee', key: 'fee', align: 'right' },
          ...(hasOutDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
          { header: 'Paid', key: 'paid', align: 'right' },
          { header: 'Balance', key: 'balance', align: 'right' },
          { header: 'Standing', key: 'standing' },
        ],
        rows: withBalance.map(({ s, fin }) => ({
          regNo: s.registrationNumber,
          name: s.fullName,
          phone: s.phone,
          course: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
          fee: formatTzs(fin?.expectedFeeTzs ?? s.courseFeeTzs),
          ...(hasOutDisc
            ? { discount: (fin?.totalDiscountTzs ?? 0) > 0 ? formatTzs(fin?.totalDiscountTzs ?? 0) : '' }
            : {}),
          paid: formatTzs(fin?.totalPaidTzs ?? 0),
          balance: formatTzs(fin?.balanceTzs ?? s.courseFeeTzs),
          standing: fin?.status ?? 'Not Paid',
        })),
        summaryLines: [`Students with Balances: ${withBalance.length}`, `Total Outstanding: ${formatTzs(totalBal)}`],
      };
    }

    if (reportType === 'attendance') {
      const filteredAtt = attendance.filter((a) => {
        if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
        if (yr && a.year !== yr) return false;
        if (mo && a.month !== mo) return false;
        return true;
      });
      return {
        title: 'Attendance Report',
        columns: [
          { header: 'Date', key: 'date' },
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Course', key: 'course' },
          { header: 'Status', key: 'status' },
          { header: 'Marked By', key: 'marker' },
        ],
        rows: filteredAtt.map((a) => ({
          date: a.date,
          regNo: a.registrationNumber,
          name: a.studentName,
          course: a.courseName,
          status: a.status,
          marker: a.markedByName,
        })),
        summaryLines: [
          `Total Entries: ${filteredAtt.length}`,
          `Present: ${filteredAtt.filter((a) => a.status === 'Present').length} · Absent: ${
            filteredAtt.filter((a) => a.status === 'Absent').length
          }`,
        ],
      };
    }

    if (reportType === 'outreach') {
      const filteredOut = outreachStudents.filter((o) => {
        if (yr && o.registrationYear !== yr) return false;
        if (mo && o.registrationMonth !== mo) return false;
        return true;
      });
      const expected = filteredOut.reduce((a, o) => a + o.feeTzs, 0);
      const paid = filteredOut.reduce((a, o) => a + (outreachFinancials[o.id]?.totalPaidTzs ?? 0), 0);
      const discount = filteredOut.reduce((a, o) => a + (outreachFinancials[o.id]?.totalDiscountTzs ?? 0), 0);
      const hasOutreachDisc = discount > 0;
      return {
        title: 'Outreach Program Report',
        columns: [
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Date', key: 'date' },
          { header: 'Participant', key: 'name' },
          { header: 'Phone', key: 'phone' },
          { header: 'Class Location / Darasa', key: 'trainingLocation' },
          { header: 'Supervising Instructor / Mwalimu', key: 'trainingInstructor' },
          { header: 'Option', key: 'option' },
          { header: 'Licence Classes', key: 'classes' },
          { header: 'Fee', key: 'fee', align: 'right' },
          ...(hasOutreachDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
          { header: 'Paid', key: 'paid', align: 'right' },
          { header: 'Balance', key: 'balance', align: 'right' },
        ],
        rows: filteredOut.map((o) => {
          const fin = outreachFinancials[o.id];
          const disc = fin?.totalDiscountTzs ?? 0;
          return {
            regNo: o.registrationNumber,
            date: o.registrationDate,
            name: o.fullName,
            phone: o.phone,
            trainingLocation: o.trainingLocation || o.address || '—',
            trainingInstructor: o.trainingInstructor || '—',
            option: o.programOption,
            classes: o.drivingClasses.length ? o.drivingClasses.join(', ') : '—',
            fee: formatTzs(o.feeTzs),
            ...(hasOutreachDisc ? { discount: disc > 0 ? formatTzs(disc) : '' } : {}),
            paid: formatTzs(fin?.totalPaidTzs ?? 0),
            balance: formatTzs(fin?.balanceTzs ?? o.feeTzs),
          };
        }),
        summaryLines: [
          `Outreach Participants: ${filteredOut.length}`,
          hasOutreachDisc
            ? `Total Fees: ${formatTzs(expected)} · Discounts: ${formatTzs(discount)} · Collected: ${formatTzs(paid)} · Balance: ${formatTzs(Math.max(0, expected - paid - discount))}`
            : `Total Fees: ${formatTzs(expected)} · Collected: ${formatTzs(paid)} · Balance: ${formatTzs(Math.max(0, expected - paid))}`,
        ],
      };
    }

    if (reportType === 'monthly') {
      const targetYear = yr || tz.year;
      const rows = MONTHS.map((m) => {
        const regs = students.filter(
          (s) => s.registrationYear === targetYear && s.registrationMonth === m.value && (courseFilter === 'all' || s.courseId === courseFilter)
        ).length;
        const outRegs = outreachStudents.filter((o) => o.registrationYear === targetYear && o.registrationMonth === m.value).length;
        const rev = payments
          .filter((p) => p.paymentYear === targetYear && p.paymentMonth === m.value)
          .reduce((a, p) => a + p.amountPaidTzs, 0);
        return {
          month: m.label,
          regs,
          outRegs,
          revenue: formatTzs(rev),
        };
      });
      const annualRev = payments.filter((p) => p.paymentYear === targetYear).reduce((a, p) => a + p.amountPaidTzs, 0);
      return {
        title: `Monthly Breakdown Report (${targetYear})`,
        columns: [
          { header: 'Month', key: 'month' },
          { header: 'Vocational Registrations', key: 'regs', align: 'right' },
          { header: 'Outreach Registrations', key: 'outRegs', align: 'right' },
          { header: 'Total Revenue Collected', key: 'revenue', align: 'right' },
        ],
        rows,
        summaryLines: [`Year ${targetYear} Total Revenue: ${formatTzs(annualRev)}`],
      };
    }

    // Annual Report
    const rows = years.map((y) => {
      const regs = students.filter((s) => s.registrationYear === y && (courseFilter === 'all' || s.courseId === courseFilter)).length;
      const outRegs = outreachStudents.filter((o) => o.registrationYear === y).length;
      const rev = payments.filter((p) => p.paymentYear === y).reduce((a, p) => a + p.amountPaidTzs, 0);
      return {
        year: String(y),
        regs,
        outRegs,
        revenue: formatTzs(rev),
      };
    });
    return {
      title: 'Annual Institute Report',
      columns: [
        { header: 'Year', key: 'year' },
        { header: 'Vocational Students', key: 'regs', align: 'right' },
        { header: 'Outreach Students', key: 'outRegs', align: 'right' },
        { header: 'Annual Revenue Collected', key: 'revenue', align: 'right' },
      ],
      rows,
      summaryLines: [`Years Covered: ${years.join(', ')}`],
    };
  }, [
    reportType,
    courseFilter,
    yearFilter,
    monthFilter,
    courses,
    students,
    outreachStudents,
    payments,
    attendance,
    studentFinancials,
    outreachFinancials,
    tz.year,
    years,
  ]);

  const subtitle = `Filter: ${courseFilter === 'all' ? 'All Courses' : courses.find((c) => c.id === courseFilter)?.name} · Year: ${
    yearFilter === 'all' ? 'All Years' : yearFilter
  } · Month: ${monthFilter === 'all' ? 'All Months' : MONTHS.find((m) => m.value === Number(monthFilter))?.label}`;

  const reportTabs: { id: ReportType; label: string }[] = [
    { id: 'registration', label: '1. Registration Report' },
    { id: 'course', label: '2. Course Report' },
    { id: 'payment', label: '3. Payment Report' },
    { id: 'outstanding', label: '4. Outstanding Balance' },
    { id: 'attendance', label: '5. Attendance Report' },
    { id: 'outreach', label: '6. Outreach Report' },
    { id: 'monthly', label: '7. Monthly Report' },
    { id: 'annual', label: '8. Annual Report' },
  ];

  const handleDownloadPdf = () =>
    exportTableToPdf({
      title: dataset.title,
      subtitle,
      columns: dataset.columns,
      rows: dataset.rows,
      summaryLines: dataset.summaryLines,
      signatures,
      filename: `FWVI_${reportType}_Report.pdf`,
      landscape: dataset.columns.length > 6,
    });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Institute Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">Live Firestore analytical reports with PDF, Excel, Print, Signature &amp; Preview</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSignSlot('preparedBy')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-red-300 bg-red-50 text-[#820d14] rounded-lg hover:bg-red-100 cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            Sign Report / Saini
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Print Preview
          </button>
          <button
            type="button"
            onClick={() => triggerSafePrint(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToExcel({
                sheetName: dataset.title,
                columns: dataset.columns,
                rows: dataset.rows,
                filename: `FWVI_${reportType}_Report.xlsx`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* 8 Report Selector Buttons */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-1.5 no-print">
        {reportTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setReportType(tab.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              reportType === tab.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All 8 Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Years</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Months</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={String(m.value)}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Output Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="p-4 border-b border-slate-200 flex items-center gap-3">
          <InstituteLogo
            alt="FWVI Logo"
            className="hidden print:block w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
          />
          <div>
            <div className="hidden print:block text-xs text-slate-600 mb-0.5">
              {INSTITUTE_INFO.name} · {INSTITUTE_INFO.location} · {tz.dateStr}
            </div>
            <h2 className="text-base font-bold text-slate-900">{dataset.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>
        {dataset.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No records found for this report filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  {dataset.columns.map((c) => (
                    <th key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}>
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dataset.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {dataset.columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-4 py-3 ${c.align === 'right' ? 'text-right font-mono-tabular' : ''}`}
                      >
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {dataset.summaryLines.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-6 text-xs font-semibold text-slate-800">
            {dataset.summaryLines.map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}
        <PrintableSignatureFooter signatures={signatures} onOpenSign={(slot) => setSignSlot(slot)} />
      </div>

      {previewOpen && (
        <PrintPreviewModal
          title={dataset.title}
          subtitle={subtitle}
          columns={dataset.columns}
          rows={dataset.rows}
          summaryLines={dataset.summaryLines}
          signatures={signatures}
          onOpenSign={(slot) => setSignSlot(slot)}
          onDownloadPdf={handleDownloadPdf}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {signSlot && (
        <SignaturePadModal
          title="Sign Report / Weka Saini"
          defaultName={staffProfile?.fullName || ''}
          defaultTitle={staffProfile?.role || ''}
          initialSlot={signSlot}
          storageKey={sigStorageKey}
          onSave={(slot, entry) => setSignatures((prev) => ({ ...prev, [slot]: entry }))}
          onClose={() => setSignSlot(null)}
        />
      )}
    </div>
  );
}

/**
 * Dedicated Print List Module (All 7 Required Printable Lists)
 */
export function PrintListView() {
  const { staffProfile } = useAuth();
  const { courses, students, outreachStudents, payments, attendance, studentFinancials, outreachFinancials } = useData();
  const tz = getTanzaniaNowParts();

  const [listType, setListType] = useState<PrintListType>('all-students');
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [previewOpen, setPreviewOpen] = useState(false);

  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : undefined;
  const [signatures, setSignatures] = useState<DocumentSignatures>(() => {
    const saved = sigStorageKey ? loadSavedSignature(sigStorageKey) : null;
    return saved ? { preparedBy: saved } : {};
  });
  const [signSlot, setSignSlot] = useState<'preparedBy' | 'approvedBy' | null>(null);

  const years = useMemo(() => {
    const s = new Set<number>([tz.year, 2026, 2027]);
    students.forEach((x) => x.registrationYear && s.add(x.registrationYear));
    payments.forEach((x) => x.paymentYear && s.add(x.paymentYear));
    return Array.from(s).sort((a, b) => b - a);
  }, [students, payments, tz.year]);

  const printLists: { id: PrintListType; label: string }[] = [
    { id: 'all-students', label: '1. All Students List' },
    { id: 'by-course', label: '2. Students by Course List' },
    { id: 'registration-list', label: '3. Registration List' },
    { id: 'payment-list', label: '4. Payment List' },
    { id: 'outstanding-list', label: '5. Outstanding Balance List' },
    { id: 'attendance-list', label: '6. Attendance List' },
    { id: 'outreach-list', label: '7. Outreach Students List' },
  ];

  const dataset = useMemo<{
    title: string;
    columns: ExportColumn[];
    rows: Record<string, string | number>[];
    summaryLines: string[];
  }>(() => {
    const q = search.trim().toLowerCase();
    const yr = yearFilter === 'all' ? null : Number(yearFilter);
    const mo = monthFilter === 'all' ? null : Number(monthFilter);

    const matchingStudents = students.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (yr && s.registrationYear !== yr) return false;
      if (mo && s.registrationMonth !== mo) return false;
      if (q && !`${s.fullName} ${s.registrationNumber} ${s.phone} ${s.courseName} ${s.drivingClasses.join(' ')}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (listType === 'all-students' || listType === 'by-course' || listType === 'registration-list') {
      const sorted =
        listType === 'by-course'
          ? [...matchingStudents].sort((a, b) => a.courseName.localeCompare(b.courseName))
          : matchingStudents;
      const titleMap = {
        'all-students': 'All Students List',
        'by-course': 'Students by Course List',
        'registration-list': 'Official Student Registration List',
      };
      return {
        title: titleMap[listType],
        columns: [
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Full Name', key: 'name' },
          { header: 'Phone', key: 'phone' },
          { header: 'Course', key: 'course' },
          { header: 'Licence Classes', key: 'classes' },
          { header: 'Reg. Date', key: 'date' },
          { header: 'Fee', key: 'fee', align: 'right' as const },
          { header: 'Status', key: 'status' },
        ],
        rows: sorted.map((s) => ({
          regNo: s.registrationNumber,
          name: s.fullName,
          phone: s.phone,
          course: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
          classes: s.drivingClasses.length ? s.drivingClasses.join(', ') : '—',
          date: s.registrationDate,
          fee: formatTzs(s.courseFeeTzs),
          status: s.status,
        })),
        summaryLines: [`Total Students Listed: ${sorted.length}`],
      };
    }

    if (listType === 'payment-list') {
      const courseStudentIds =
        courseFilter === 'all' ? null : new Set(students.filter((s) => s.courseId === courseFilter).map((s) => s.id));
      const matchingPay = payments.filter((p) => {
        if (courseStudentIds && (p.programType !== 'vocational' || !courseStudentIds.has(p.studentId))) return false;
        if (yr && p.paymentYear !== yr) return false;
        if (mo && p.paymentMonth !== mo) return false;
        if (q && !`${p.receiptNumber} ${p.studentName} ${p.registrationNumber} ${p.courseOrProgram} ${p.notes || ''}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
      const total = matchingPay.reduce((a, p) => a + p.amountPaidTzs, 0);
      const totalDisc = matchingPay.reduce((a, p) => a + (p.discountTzs ?? 0), 0);
      const hasDisc = totalDisc > 0;
      return {
        title: 'Official Payment List',
        columns: [
          { header: 'Receipt No.', key: 'receipt' },
          { header: 'Date', key: 'date' },
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Course / Program', key: 'course' },
          { header: 'Method', key: 'method' },
          { header: 'Amount Paid', key: 'amount', align: 'right' as const },
          ...(hasDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
          { header: 'Description / Maelezo', key: 'notes' },
        ],
        rows: matchingPay.map((p) => ({
          receipt: p.receiptNumber,
          date: p.paymentDate,
          regNo: p.registrationNumber,
          name: p.studentName,
          course: p.courseOrProgram,
          method: p.paymentMethod,
          amount: formatTzs(p.amountPaidTzs),
          ...(hasDisc ? { discount: (p.discountTzs ?? 0) > 0 ? formatTzs(p.discountTzs ?? 0) : '' } : {}),
          notes: p.notes || '—',
        })),
        summaryLines: [
          `Total Payments: ${matchingPay.length}`,
          `Total Collected: ${formatTzs(total)}`,
          ...(totalDisc > 0 ? [`Total Discounts: ${formatTzs(totalDisc)}`] : []),
        ],
      };
    }

    if (listType === 'outstanding-list') {
      const due = matchingStudents
        .map((s) => ({ s, fin: studentFinancials[s.id] }))
        .filter((x) => (x.fin?.balanceTzs ?? x.s.courseFeeTzs) > 0);
      const totalDue = due.reduce((a, x) => a + (x.fin?.balanceTzs ?? x.s.courseFeeTzs), 0);
      const hasOutDisc = due.some((x) => (x.fin?.totalDiscountTzs ?? 0) > 0);
      return {
        title: 'Outstanding Balance List',
        columns: [
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Phone', key: 'phone' },
          { header: 'Course', key: 'course' },
          { header: 'Course Fee', key: 'fee', align: 'right' as const },
          ...(hasOutDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
          { header: 'Paid', key: 'paid', align: 'right' as const },
          { header: 'Balance', key: 'balance', align: 'right' as const },
        ],
        rows: due.map(({ s, fin }) => ({
          regNo: s.registrationNumber,
          name: s.fullName,
          phone: s.phone,
          course: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
          fee: formatTzs(fin?.expectedFeeTzs ?? s.courseFeeTzs),
          ...(hasOutDisc
            ? { discount: (fin?.totalDiscountTzs ?? 0) > 0 ? formatTzs(fin?.totalDiscountTzs ?? 0) : '' }
            : {}),
          paid: formatTzs(fin?.totalPaidTzs ?? 0),
          balance: formatTzs(fin?.balanceTzs ?? s.courseFeeTzs),
        })),
        summaryLines: [`Students with Outstanding Balances: ${due.length}`, `Total Outstanding: ${formatTzs(totalDue)}`],
      };
    }

    if (listType === 'attendance-list') {
      const rows = matchingStudents.map((s) => {
        const entries = attendance.filter((a) => {
          if (a.studentId !== s.id) return false;
          if (yr && a.year !== yr) return false;
          if (mo && a.month !== mo) return false;
          return true;
        });
        const present = entries.filter((e) => e.status === 'Present').length;
        const absent = entries.filter((e) => e.status === 'Absent').length;
        const late = entries.filter((e) => e.status === 'Late').length;
        return {
          regNo: s.registrationNumber,
          name: s.fullName,
          course: s.courseName,
          sessions: entries.length,
          present,
          late,
          absent,
          rate: entries.length > 0 ? `${Math.round(((present + late) / entries.length) * 100)}%` : '0%',
        };
      });
      return {
        title: 'Official Attendance List',
        columns: [
          { header: 'Reg. No.', key: 'regNo' },
          { header: 'Student Name', key: 'name' },
          { header: 'Course', key: 'course' },
          { header: 'Sessions', key: 'sessions', align: 'right' as const },
          { header: 'Present', key: 'present', align: 'right' as const },
          { header: 'Late', key: 'late', align: 'right' as const },
          { header: 'Absent', key: 'absent', align: 'right' as const },
          { header: 'Rate', key: 'rate', align: 'right' as const },
        ],
        rows,
        summaryLines: [`Students Listed: ${rows.length}`],
      };
    }

    // Outreach Students List
    const matchingOutreach = outreachStudents.filter((o) => {
      if (yr && o.registrationYear !== yr) return false;
      if (mo && o.registrationMonth !== mo) return false;
      if (q && !`${o.fullName} ${o.registrationNumber} ${o.phone} ${o.programOption} ${o.trainingLocation || ''} ${o.trainingInstructor || ''} ${o.address}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const hasOutreachDisc = matchingOutreach.some((o) => (outreachFinancials[o.id]?.totalDiscountTzs ?? 0) > 0);
    return {
      title: 'Outreach Students List',
      columns: [
        { header: 'Reg. No.', key: 'regNo' },
        { header: 'Participant Name', key: 'name' },
        { header: 'Phone', key: 'phone' },
        { header: 'Class Location / Darasa', key: 'trainingLocation' },
        { header: 'Supervising Instructor / Mwalimu', key: 'trainingInstructor' },
        { header: 'Option', key: 'option' },
        { header: 'Licence Classes', key: 'classes' },
        { header: 'Date', key: 'date' },
        { header: 'Fee', key: 'fee', align: 'right' as const },
        ...(hasOutreachDisc ? [{ header: 'Discount', key: 'discount', align: 'right' as const }] : []),
        { header: 'Balance', key: 'balance', align: 'right' as const },
      ],
      rows: matchingOutreach.map((o) => {
        const fin = outreachFinancials[o.id];
        const disc = fin?.totalDiscountTzs ?? 0;
        return {
          regNo: o.registrationNumber,
          name: o.fullName,
          phone: o.phone,
          trainingLocation: o.trainingLocation || o.address || '—',
          trainingInstructor: o.trainingInstructor || '—',
          option: o.programOption,
          classes: o.drivingClasses.length ? o.drivingClasses.join(', ') : '—',
          date: o.registrationDate,
          fee: formatTzs(o.feeTzs),
          ...(hasOutreachDisc ? { discount: disc > 0 ? formatTzs(disc) : '' } : {}),
          balance: formatTzs(fin?.balanceTzs ?? o.feeTzs),
        };
      }),
      summaryLines: [`Outreach Participants Listed: ${matchingOutreach.length}`],
    };
  }, [listType, search, courseFilter, yearFilter, monthFilter, students, outreachStudents, payments, attendance, studentFinancials, outreachFinancials]);

  const subtitle = `Course: ${courseFilter === 'all' ? 'All' : courses.find((c) => c.id === courseFilter)?.name} · Year: ${
    yearFilter === 'all' ? 'All' : yearFilter
  } · Month: ${monthFilter === 'all' ? 'All' : MONTHS.find((m) => m.value === Number(monthFilter))?.label}`;

  const handleDownloadPdf = () =>
    exportTableToPdf({
      title: dataset.title,
      subtitle,
      columns: dataset.columns,
      rows: dataset.rows,
      summaryLines: dataset.summaryLines,
      signatures,
      filename: `FWVI_${listType}.pdf`,
      landscape: true,
    });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Print List Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">Preview, sign, print (simu au kompyuta), or export PDF/Excel for all seven official lists</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSignSlot('preparedBy')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-red-300 bg-red-50 text-[#820d14] rounded-lg hover:bg-red-100 cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            Sign List / Weka Saini
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Print Preview
          </button>
          <button
            type="button"
            onClick={() => triggerSafePrint(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToExcel({
                sheetName: dataset.title,
                columns: dataset.columns,
                rows: dataset.rows,
                filename: `FWVI_${listType}.xlsx`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* 7 List Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-1.5 no-print">
        {printLists.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setListType(item.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              listType === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Search + Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search list..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Years</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Months</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={String(m.value)}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Printable Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="p-4 border-b border-slate-200 flex items-center gap-3">
          <InstituteLogo
            alt="FWVI Logo"
            className="hidden print:block w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
          />
          <div>
            <div className="hidden print:block text-xs text-slate-600 mb-0.5">
              {INSTITUTE_INFO.name} · {INSTITUTE_INFO.location} · {tz.dateStr}
            </div>
            <h2 className="text-base font-bold text-slate-900">{dataset.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>

        {dataset.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No records match the selected list filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  {dataset.columns.map((c) => (
                    <th key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}>
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dataset.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {dataset.columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-4 py-3 ${c.align === 'right' ? 'text-right font-mono-tabular' : ''}`}
                      >
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {dataset.summaryLines.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-800 flex flex-wrap gap-6">
            {dataset.summaryLines.map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}

        <PrintableSignatureFooter signatures={signatures} onOpenSign={(slot) => setSignSlot(slot)} />
      </div>

      {previewOpen && (
        <PrintPreviewModal
          title={dataset.title}
          subtitle={subtitle}
          columns={dataset.columns}
          rows={dataset.rows}
          summaryLines={dataset.summaryLines}
          signatures={signatures}
          onOpenSign={(slot) => setSignSlot(slot)}
          onDownloadPdf={handleDownloadPdf}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {signSlot && (
        <SignaturePadModal
          title="Sign Printable List / Weka Saini"
          defaultName={staffProfile?.fullName || ''}
          defaultTitle={staffProfile?.role || ''}
          initialSlot={signSlot}
          storageKey={sigStorageKey}
          onSave={(slot, entry) => setSignatures((prev) => ({ ...prev, [slot]: entry }))}
          onClose={() => setSignSlot(null)}
        />
      )}
    </div>
  );
}
