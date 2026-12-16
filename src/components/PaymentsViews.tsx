import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, FileSpreadsheet, FileText, PenTool, Printer, ReceiptText, Search } from 'lucide-react';
import {
  extractYearMonthFromDate,
  formatTzs,
  getTanzaniaNowParts,
  INSTITUTE_INFO,
  MONTHS,
  PAYMENT_METHODS,
} from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { recordPaymentWithTransaction } from '../services/firestoreService';
import type { ModuleId, Receipt } from '../types/institute';
import { exportTableToExcel, exportTableToPdf, triggerSafePrint } from '../utils/exportUtils';
import { InstituteLogo } from './InstituteLogo';
import { ReceiptModal } from './ReceiptModal';
import {
  loadSavedSignature,
  PrintableSignatureFooter,
  SignaturePadModal,
  type DocumentSignatures,
} from './SignaturePadModal';

/**
 * Module 8: Payments Overview (Financial standing + Paid / Partially Paid / Not Paid)
 */
export function PaymentsOverviewView({
  onNavigate,
  onSelectStudentForPayment,
}: {
  onNavigate: (moduleId: ModuleId) => void;
  onSelectStudentForPayment: (studentId: string, programType: 'vocational' | 'outreach') => void;
}) {
  const { canAccessModule } = useAuth();
  const { courses, students, outreachStudents, studentFinancials, outreachFinancials, payments } = useData();

  const [programFilter, setProgramFilter] = useState<'all' | 'vocational' | 'outreach'>('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Partially Paid' | 'Not Paid'>('all');
  const [search, setSearch] = useState('');

  const canCollect = canAccessModule('payment-form');

  const combinedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: {
      id: string;
      programType: 'vocational' | 'outreach';
      registrationNumber: string;
      fullName: string;
      courseOrProgram: string;
      courseId: string;
      drivingClasses: string;
      expectedFeeTzs: number;
      discountTzs: number;
      paidTzs: number;
      balanceTzs: number;
      status: 'Paid' | 'Partially Paid' | 'Not Paid';
    }[] = [];

    if (programFilter !== 'outreach') {
      students.forEach((s) => {
        if (courseFilter !== 'all' && s.courseId !== courseFilter) return;
        const fin = studentFinancials[s.id] ?? {
          expectedFeeTzs: s.courseFeeTzs,
          totalPaidTzs: 0,
          totalDiscountTzs: 0,
          netFeeTzs: s.courseFeeTzs,
          balanceTzs: s.courseFeeTzs,
          status: 'Not Paid' as const,
        };
        list.push({
          id: s.id,
          programType: 'vocational',
          registrationNumber: s.registrationNumber,
          fullName: s.fullName,
          courseOrProgram: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
          courseId: s.courseId,
          drivingClasses: s.drivingClasses.join(', '),
          expectedFeeTzs: fin.expectedFeeTzs,
          discountTzs: fin.totalDiscountTzs,
          paidTzs: fin.totalPaidTzs,
          balanceTzs: fin.balanceTzs,
          status: fin.status,
        });
      });
    }

    if (programFilter !== 'vocational' && courseFilter === 'all') {
      outreachStudents.forEach((o) => {
        const fin = outreachFinancials[o.id] ?? {
          expectedFeeTzs: o.feeTzs,
          totalPaidTzs: 0,
          totalDiscountTzs: 0,
          netFeeTzs: o.feeTzs,
          balanceTzs: o.feeTzs,
          status: 'Not Paid' as const,
        };
        list.push({
          id: o.id,
          programType: 'outreach',
          registrationNumber: o.registrationNumber,
          fullName: o.fullName,
          courseOrProgram: `Outreach · ${o.programOption}`,
          courseId: 'outreach',
          drivingClasses: o.drivingClasses.join(', '),
          expectedFeeTzs: fin.expectedFeeTzs,
          discountTzs: fin.totalDiscountTzs,
          paidTzs: fin.totalPaidTzs,
          balanceTzs: fin.balanceTzs,
          status: fin.status,
        });
      });
    }

    return list.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q && !`${row.fullName} ${row.registrationNumber} ${row.courseOrProgram}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, outreachStudents, studentFinancials, outreachFinancials, programFilter, courseFilter, statusFilter, search]);

  const totals = useMemo(() => {
    return combinedRows.reduce(
      (acc, r) => {
        acc.expected += r.expectedFeeTzs;
        acc.discount += r.discountTzs;
        acc.paid += r.paidTzs;
        acc.balance += r.balanceTzs;
        if (r.status === 'Paid') acc.paidCount++;
        else if (r.status === 'Partially Paid') acc.partialCount++;
        else acc.unpaidCount++;
        return acc;
      },
      { expected: 0, discount: 0, paid: 0, balance: 0, paidCount: 0, partialCount: 0, unpaidCount: 0 }
    );
  }, [combinedRows]);

  const hasAnyDiscount = combinedRows.some((r) => r.discountTzs > 0);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payments &amp; Fee Balances</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track Paid, Partially Paid, and Not Paid students · {payments.length} total receipts issued
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCollect && (
            <button
              type="button"
              onClick={() => onNavigate('payment-form')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Record New Payment
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('payment-records')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            Payment Records
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payment-list')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            Payment List
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Expected Fees</div>
          <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">{formatTzs(totals.expected)}</div>
          {totals.discount > 0 && (
            <div className="text-[11px] text-amber-700 font-mono-tabular mt-0.5">
              Discounts: {formatTzs(totals.discount)}
            </div>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Collected</div>
          <div className="mt-1 text-lg font-bold text-emerald-700 font-mono-tabular">{formatTzs(totals.paid)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Outstanding Balance</div>
          <div className="mt-1 text-lg font-bold text-red-700 font-mono-tabular">{formatTzs(totals.balance)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Paid / Partial / Unpaid</div>
          <div className="mt-1 text-lg font-bold text-slate-900 font-mono-tabular">
            {totals.paidCount} / {totals.partialCount} / {totals.unpaidCount}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student or reg. no..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value as 'all' | 'vocational' | 'outreach')}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">Vocational + Outreach</option>
          <option value="vocational">Regular Vocational Courses</option>
          <option value="outreach">Outreach Program Only</option>
        </select>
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'Paid' | 'Partially Paid' | 'Not Paid')}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Payment Status</option>
          <option value="Paid">Paid</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Not Paid">Not Paid</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {combinedRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No student accounts match these filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Reg. No.</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course / Program</th>
                  <th className="px-4 py-3 text-right">Total Fee</th>
                  {hasAnyDiscount && <th className="px-4 py-3 text-right">Discount</th>}
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  {canCollect && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {combinedRows.map((row) => (
                  <tr key={`${row.programType}_${row.id}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {row.registrationNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{row.fullName}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{row.courseOrProgram}</div>
                      {row.drivingClasses && <div className="text-xs text-slate-500">Classes: {row.drivingClasses}</div>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{formatTzs(row.expectedFeeTzs)}</td>
                    {hasAnyDiscount && (
                      <td className="px-4 py-3 text-right font-mono-tabular text-amber-700">
                        {row.discountTzs > 0 ? formatTzs(row.discountTzs) : ''}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-mono-tabular text-emerald-700">{formatTzs(row.paidTzs)}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-red-700">
                      {formatTzs(row.balanceTzs)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      <span
                        className={
                          row.status === 'Paid'
                            ? 'text-emerald-700'
                            : row.status === 'Partially Paid'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    {canCollect && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {row.balanceTzs > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectStudentForPayment(row.id, row.programType);
                              onNavigate('payment-form');
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer"
                          >
                            Collect Payment
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Cleared</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Module 12: Payment Form (Collect full or partial payment, issue FW-Rxxxx/YYYY receipt)
 */
export function PaymentFormView({
  preselectedStudentId,
  preselectedProgramType,
  onNavigate,
}: {
  preselectedStudentId: string | null;
  preselectedProgramType: 'vocational' | 'outreach';
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const { staffProfile } = useAuth();
  const { students, outreachStudents, studentFinancials, outreachFinancials } = useData();
  const tz = getTanzaniaNowParts();

  const [programType, setProgramType] = useState<'vocational' | 'outreach'>(preselectedProgramType || 'vocational');
  const [studentId, setStudentId] = useState(preselectedStudentId || '');
  const [paymentDate, setPaymentDate] = useState(tz.dateStr);
  const [amountStr, setAmountStr] = useState('');
  const [discountStr, setDiscountStr] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [referenceCode, setReferenceCode] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuedReceipt, setIssuedReceipt] = useState<Receipt | null>(null);

  useEffect(() => {
    if (preselectedStudentId) {
      setProgramType(preselectedProgramType);
      setStudentId(preselectedStudentId);
    }
  }, [preselectedStudentId, preselectedProgramType]);

  const studentOptions = useMemo(() => {
    if (programType === 'vocational') {
      return students.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        registrationNumber: s.registrationNumber,
        courseOrProgram: s.drivingOption ? `${s.courseName} (${s.drivingOption})` : s.courseName,
        drivingClasses: s.drivingClasses,
        expectedFeeTzs: s.courseFeeTzs,
        paidTzs: studentFinancials[s.id]?.totalPaidTzs ?? 0,
        discountTzs: studentFinancials[s.id]?.totalDiscountTzs ?? 0,
        balanceTzs: studentFinancials[s.id]?.balanceTzs ?? s.courseFeeTzs,
      }));
    }
    return outreachStudents.map((o) => ({
      id: o.id,
      fullName: o.fullName,
      registrationNumber: o.registrationNumber,
      courseOrProgram: `Outreach (${o.programOption})`,
      drivingClasses: o.drivingClasses,
      expectedFeeTzs: o.feeTzs,
      paidTzs: outreachFinancials[o.id]?.totalPaidTzs ?? 0,
      discountTzs: outreachFinancials[o.id]?.totalDiscountTzs ?? 0,
      balanceTzs: outreachFinancials[o.id]?.balanceTzs ?? o.feeTzs,
    }));
  }, [programType, students, outreachStudents, studentFinancials, outreachFinancials]);

  const selectedStudent = useMemo(
    () => studentOptions.find((s) => s.id === studentId) || studentOptions[0] || null,
    [studentOptions, studentId]
  );

  const { year: paymentYearPreview } = extractYearMonthFromDate(paymentDate);
  const parsedAmountPreview = Math.max(0, Number(amountStr) || 0);
  const parsedDiscountPreview = Math.max(0, Number(discountStr) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffProfile || !selectedStudent) return;
    setError(null);

    const amount = amountStr.trim() === '' ? 0 : Number(amountStr);
    const discount = discountStr.trim() === '' ? 0 : Number(discountStr);
    if (Number.isNaN(amount) || amount < 0) {
      setError('Enter a valid payment amount (0 TZS or more).');
      return;
    }
    if (Number.isNaN(discount) || discount < 0) {
      setError('Enter a valid discount / punguzo amount (0 TZS or more).');
      return;
    }
    if (amount + discount <= 0) {
      setError('Enter a payment amount or a fee discount greater than 0 TZS.');
      return;
    }
    if (discount > 0 && !notes.trim()) {
      setError('Please enter Description / Maelezo explaining why the discount (punguzo) was granted.');
      return;
    }
    if (selectedStudent.balanceTzs > 0 && amount + discount > selectedStudent.balanceTzs) {
      setError(`Payment + Discount exceeds remaining balance of ${formatTzs(selectedStudent.balanceTzs)}.`);
      return;
    }

    setSaving(true);
    try {
      const { receipt } = await recordPaymentWithTransaction(
        {
          programType,
          studentId: selectedStudent.id,
          studentName: selectedStudent.fullName,
          registrationNumber: selectedStudent.registrationNumber,
          courseOrProgram: selectedStudent.courseOrProgram,
          drivingClasses: selectedStudent.drivingClasses,
          expectedFeeTzs: selectedStudent.expectedFeeTzs,
          previousPaidTzs: selectedStudent.paidTzs,
          previousDiscountTzs: selectedStudent.discountTzs,
          amountPaidTzs: amount,
          discountTzs: discount,
          paymentDate,
          paymentMethod,
          referenceCode,
          notes,
        },
        staffProfile
      );
      setIssuedReceipt(receipt);
      setAmountStr('');
      setDiscountStr('0');
      setReferenceCode('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payment Form</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Record full or partial tuition payments and issue transaction-safe {paymentYearPreview} receipts
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('payment-records')}
          className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer self-start sm:self-auto"
        >
          View Payment Records
        </button>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Program Category</label>
            <select
              value={programType}
              onChange={(e) => {
                setProgramType(e.target.value as 'vocational' | 'outreach');
                setStudentId('');
              }}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="vocational">Regular Vocational Courses</option>
              <option value="outreach">Outreach Program</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Receipt Number</label>
            <input
              type="text"
              readOnly
              value={`Auto-assigned (FW-Rxxxx/${paymentYearPreview})`}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-slate-100 border border-slate-200 rounded-lg text-slate-700"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Select Student *</label>
          <select
            required
            value={selectedStudent?.id || ''}
            onChange={(e) => setStudentId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
          >
            {studentOptions.length === 0 && <option value="">No registered students found</option>}
            {studentOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.registrationNumber} — {s.fullName} ({s.courseOrProgram}) · Balance: {formatTzs(s.balanceTzs)}
              </option>
            ))}
          </select>
        </div>

        {selectedStudent && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <div className="text-xs text-slate-500">Course Fee (Auto)</div>
              <div className="font-mono-tabular font-bold text-slate-900">{formatTzs(selectedStudent.expectedFeeTzs)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Already Paid</div>
              <div className="font-mono-tabular font-bold text-emerald-700">{formatTzs(selectedStudent.paidTzs)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Discounts (Punguzo)</div>
              <div className="font-mono-tabular font-bold text-amber-700">{formatTzs(selectedStudent.discountTzs)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Remaining Balance</div>
              <div className="font-mono-tabular font-bold text-red-700">{formatTzs(selectedStudent.balanceTzs)}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (TZS) *</label>
            <input
              type="number"
              min={0}
              max={selectedStudent ? Math.max(selectedStudent.balanceTzs, 0) : 50000000}
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="e.g. 150000"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
            />
            {selectedStudent && selectedStudent.balanceTzs > 0 && (
              <button
                type="button"
                onClick={() => {
                  const rem = Math.max(0, selectedStudent.balanceTzs - parsedDiscountPreview);
                  setAmountStr(String(rem));
                }}
                className="mt-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Fill Balance ({formatTzs(Math.max(0, selectedStudent.balanceTzs - parsedDiscountPreview))})
              </button>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Discount / Punguzo (TZS)</label>
            <input
              type="number"
              min={0}
              max={selectedStudent ? Math.max(selectedStudent.balanceTzs, 0) : 50000000}
              value={discountStr}
              onChange={(e) => setDiscountStr(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
            />
            {selectedStudent && (
              <div className="mt-1 text-[11px] text-slate-500 font-mono-tabular">
                New Bal:{' '}
                {formatTzs(Math.max(0, selectedStudent.balanceTzs - parsedAmountPreview - parsedDiscountPreview))}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method *</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Transaction / Reference Code</label>
            <input
              type="text"
              maxLength={80}
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
              placeholder="Mobile money / CRDB / NMB slip ref (optional)"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Description / Maelezo {parsedDiscountPreview > 0 ? '*' : ''}
            </label>
            <input
              type="text"
              required={parsedDiscountPreview > 0}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. First installment, au sababu ya punguzo la ada..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || !selectedStudent || selectedStudent.balanceTzs <= 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <ReceiptText className="w-4 h-4" />
            {saving ? 'Processing Payment...' : 'Save Payment & Generate Receipt'}
          </button>
        </div>
      </form>

      {issuedReceipt && <ReceiptModal receipt={issuedReceipt} onClose={() => setIssuedReceipt(null)} />}
    </div>
  );
}

/**
 * Module 10: Payment Records (Search by student or receipt number, print individual receipts)
 */
export function PaymentRecordsView({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const { canAccessModule } = useAuth();
  const { payments, receipts, students, outreachStudents } = useData();

  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);

  const years = useMemo(() => {
    const s = new Set<number>();
    payments.forEach((p) => p.paymentYear && s.add(p.paymentYear));
    return Array.from(s).sort((a, b) => b - a);
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (yearFilter !== 'all' && p.paymentYear !== Number(yearFilter)) return false;
      if (monthFilter !== 'all' && p.paymentMonth !== Number(monthFilter)) return false;
      if (q) {
        const hay = `${p.receiptNumber} ${p.studentName} ${p.registrationNumber} ${p.courseOrProgram} ${p.paymentMethod} ${p.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, search, yearFilter, monthFilter]);

  const totalAmount = filtered.reduce((acc, p) => acc + (Number(p.amountPaidTzs) || 0), 0);
  const totalDiscount = filtered.reduce((acc, p) => acc + (Number(p.discountTzs) || 0), 0);
  const hasAnyDiscount = totalDiscount > 0;

  const openReceiptForPayment = (paymentId: string) => {
    const found = receipts.find((r) => r.paymentId === paymentId);
    if (found) {
      setSelectedReceipt(found);
      return;
    }
    const p = payments.find((item) => item.id === paymentId);
    if (!p) return;
    const stu = students.find((s) => s.id === p.studentId);
    const out = outreachStudents.find((o) => o.id === p.studentId);
    const disc = Number(p.discountTzs) || 0;
    setSelectedReceipt({
      id: p.id,
      receiptNumber: p.receiptNumber,
      paymentId: p.id,
      paymentYear: p.paymentYear,
      paymentDate: p.paymentDate,
      programType: p.programType,
      studentId: p.studentId,
      studentName: p.studentName,
      registrationNumber: p.registrationNumber,
      courseOrProgram: p.courseOrProgram,
      drivingClasses: stu?.drivingClasses || out?.drivingClasses || [],
      expectedFeeTzs: p.expectedFeeTzs,
      amountPaidTzs: p.amountPaidTzs,
      discountTzs: disc,
      totalPaidToDateTzs: p.amountPaidTzs,
      balanceRemainingTzs: Math.max(0, p.expectedFeeTzs - p.amountPaidTzs - disc),
      paymentMethod: p.paymentMethod,
      notes: p.notes || '',
      issuedByUid: p.recordedByUid,
      issuedByName: p.recordedByName,
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payment Records &amp; Receipts</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filtered.length} transactions · Collected:{' '}
            <span className="font-mono-tabular font-semibold text-emerald-700">{formatTzs(totalAmount)}</span>
            {totalDiscount > 0 && (
              <>
                {' '}
                · Discounts:{' '}
                <span className="font-mono-tabular font-semibold text-amber-700">{formatTzs(totalDiscount)}</span>
              </>
            )}
          </p>
        </div>
        {canAccessModule('payment-form') && (
          <button
            type="button"
            onClick={() => onNavigate('payment-form')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer self-start sm:self-auto"
          >
            <CreditCard className="w-4 h-4" />
            Record Payment
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search FW-R receipt number or student..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No payment records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Receipt No.</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course / Program</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount Paid</th>
                  {hasAnyDiscount && <th className="px-4 py-3 text-right">Discount</th>}
                  <th className="px-4 py-3">Description / Maelezo</th>
                  <th className="px-4 py-3">Recorded By</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                      {p.receiptNumber}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {p.paymentDate}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.studentName}</div>
                      <div className="text-xs font-mono-tabular text-slate-500">{p.registrationNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.courseOrProgram}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{p.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700 whitespace-nowrap">
                      {formatTzs(p.amountPaidTzs)}
                    </td>
                    {hasAnyDiscount && (
                      <td className="px-4 py-3 text-right font-mono-tabular text-amber-700 whitespace-nowrap">
                        {(p.discountTzs ?? 0) > 0 ? formatTzs(p.discountTzs ?? 0) : ''}
                      </td>
                    )}
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[220px] truncate" title={p.notes || ''}>
                      {p.notes || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.recordedByName}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openReceiptForPayment(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedReceipt && <ReceiptModal receipt={selectedReceipt} onClose={() => setSelectedReceipt(null)} />}
    </div>
  );
}

/**
 * Module 11: Payment List (Exportable/Printable summary table of all payments)
 */
export function PaymentListView() {
  const { staffProfile } = useAuth();
  const { payments } = useData();
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : undefined;
  const [signatures, setSignatures] = useState<DocumentSignatures>(() => {
    const saved = sigStorageKey ? loadSavedSignature(sigStorageKey) : null;
    return saved ? { preparedBy: saved } : {};
  });
  const [signSlot, setSignSlot] = useState<'preparedBy' | 'approvedBy' | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.paymentMethod !== methodFilter) return false;
      if (q && !`${p.receiptNumber} ${p.studentName} ${p.registrationNumber} ${p.courseOrProgram}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [payments, search, methodFilter]);

  const totalAmount = filtered.reduce((acc, p) => acc + (Number(p.amountPaidTzs) || 0), 0);
  const totalDiscount = filtered.reduce((acc, p) => acc + (Number(p.discountTzs) || 0), 0);
  const hasAnyDiscount = totalDiscount > 0;

  const exportCols = [
    { header: 'Receipt No.', key: 'receiptNumber' },
    { header: 'Date', key: 'paymentDate' },
    { header: 'Reg. No.', key: 'registrationNumber' },
    { header: 'Student Name', key: 'studentName' },
    { header: 'Course / Program', key: 'courseOrProgram' },
    { header: 'Method', key: 'paymentMethod' },
    { header: 'Amount (TZS)', key: 'amountFormatted', align: 'right' as const },
    ...(hasAnyDiscount ? [{ header: 'Discount (TZS)', key: 'discountFormatted', align: 'right' as const }] : []),
    { header: 'Description / Maelezo', key: 'notes' },
  ];

  const exportRows = filtered.map((p) => ({
    receiptNumber: p.receiptNumber,
    paymentDate: p.paymentDate,
    registrationNumber: p.registrationNumber,
    studentName: p.studentName,
    courseOrProgram: p.courseOrProgram,
    paymentMethod: p.paymentMethod,
    amountFormatted: formatTzs(p.amountPaidTzs),
    ...(hasAnyDiscount
      ? { discountFormatted: (p.discountTzs ?? 0) > 0 ? formatTzs(p.discountTzs ?? 0) : '' }
      : {}),
    notes: p.notes || '—',
  }));

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payment List</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filtered.length} payments · Total: <span className="font-mono-tabular font-semibold text-emerald-700">{formatTzs(totalAmount)}</span>
          </p>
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
            onClick={() => triggerSafePrint(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToPdf({
                title: 'Payment List',
                columns: exportCols,
                rows: exportRows,
                summaryLines: [
                  `Total Transactions: ${filtered.length}`,
                  `Total Amount Collected: ${formatTzs(totalAmount)}`,
                  ...(totalDiscount > 0 ? [`Total Discounts Granted: ${formatTzs(totalDiscount)}`] : []),
                ],
                signatures,
                filename: 'FWVI_Payment_List.pdf',
                landscape: true,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToExcel({
                sheetName: 'Payments',
                columns: exportCols,
                rows: exportRows,
                filename: 'FWVI_Payment_List.xlsx',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt, student, or course..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Payment Methods</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="hidden print:flex items-center gap-3 p-4 border-b-2 border-[#820d14]">
          <InstituteLogo
            alt="FWVI Logo"
            className="w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
          />
          <div>
            <h2 className="text-lg font-bold text-slate-900">{INSTITUTE_INFO.name} — Payment List</h2>
            <p className="text-xs text-slate-600">{INSTITUTE_INFO.location} · Total: {formatTzs(totalAmount)}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Receipt No.</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Reg. No.</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Course / Program</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount Paid</th>
                {hasAnyDiscount && <th className="px-4 py-3 text-right">Discount</th>}
                <th className="px-4 py-3">Description / Maelezo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900">{p.receiptNumber}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{p.paymentDate}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700">{p.registrationNumber}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{p.studentName}</td>
                  <td className="px-4 py-3 text-slate-700">{p.courseOrProgram}</td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{p.paymentMethod}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700 whitespace-nowrap">
                    {formatTzs(p.amountPaidTzs)}
                  </td>
                  {hasAnyDiscount && (
                    <td className="px-4 py-3 text-right font-mono-tabular text-amber-700 whitespace-nowrap">
                      {(p.discountTzs ?? 0) > 0 ? formatTzs(p.discountTzs ?? 0) : ''}
                    </td>
                  )}
                  <td className="px-4 py-3 text-xs text-slate-600 max-w-[220px] truncate" title={p.notes || ''}>
                    {p.notes || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PrintableSignatureFooter signatures={signatures} onOpenSign={(slot) => setSignSlot(slot)} />
      </div>

      {signSlot && (
        <SignaturePadModal
          title="Sign Payment List / Saini"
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
