import React, { useMemo, useState } from 'react';
import { CheckSquare, CreditCard, Edit3, Save, Search, Square, Trash2, UserCheck, X } from 'lucide-react';
import {
  DRIVING_LICENCE_CLASSES,
  extractYearMonthFromDate,
  formatTzs,
  getTanzaniaNowParts,
  isAdminOrManager,
  OUTREACH_OPTIONS,
  PAYMENT_METHODS,
} from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  deleteOutreachStudent,
  recordPaymentWithTransaction,
  registerOutreachStudent,
  updateOutreachStudent,
} from '../services/firestoreService';
import type { DrivingClass, ModuleId, OutreachOption, OutreachStudent, Receipt } from '../types/institute';
import { ReceiptModal } from './ReceiptModal';

export function OutreachProgramView({
  onNavigate,
  onSelectOutreachForPayment,
}: {
  onNavigate: (moduleId: ModuleId) => void;
  onSelectOutreachForPayment: (outreachId: string) => void;
}) {
  const { staffProfile, canAccessModule } = useAuth();
  const { outreachStudents, outreachFinancials, payments, staffList } = useData();
  const tz = getTanzaniaNowParts();

  const isAdmin = isAdminOrManager(staffProfile?.role);
  const canRegister = isAdmin || staffProfile?.role === 'Registrar';
  const canPay = canAccessModule('payment-form');

  const [editing, setEditing] = useState<OutreachStudent | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deletingOutreach, setDeletingOutreach] = useState<OutreachStudent | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');
  const [address, setAddress] = useState('Mwanza - Kisesa');
  const [trainingLocation, setTrainingLocation] = useState('');
  const [trainingInstructor, setTrainingInstructor] = useState('');
  const [programOption, setProgramOption] = useState<OutreachOption>('Theory only');
  const [drivingClasses, setDrivingClasses] = useState<DrivingClass[]>([]);
  const [status, setStatus] = useState<'Active' | 'Completed' | 'Deferred'>('Active');
  const [registrationDate, setRegistrationDate] = useState(tz.dateStr);
  const [notes, setNotes] = useState('');

  // Optional initial payment right in Outreach form (with separated CRDB Bank & NMB Bank)
  const [initialAmountStr, setInitialAmountStr] = useState('');
  const [initialDiscountStr, setInitialDiscountStr] = useState('0');
  const [initialMethod, setInitialMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [initialRef, setInitialRef] = useState('');
  const [initialPayNotes, setInitialPayNotes] = useState('');
  const [issuedReceipt, setIssuedReceipt] = useState<Receipt | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [optionFilter, setOptionFilter] = useState<'all' | OutreachOption>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');

  const resetForm = () => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setGender('Male');
    setAddress('Mwanza - Kisesa');
    setTrainingLocation('');
    setTrainingInstructor('');
    setProgramOption('Theory only');
    setDrivingClasses([]);
    setStatus('Active');
    setRegistrationDate(tz.dateStr);
    setNotes('');
    setInitialAmountStr('');
    setInitialDiscountStr('0');
    setInitialMethod(PAYMENT_METHODS[0]);
    setInitialRef('');
    setInitialPayNotes('');
    setError(null);
  };

  const startEdit = (item: OutreachStudent) => {
    setEditing(item);
    setFullName(item.fullName);
    setPhone(item.phone);
    setEmail(item.email || '');
    setGender(item.gender);
    setAddress(item.address || '');
    setTrainingLocation(item.trainingLocation || '');
    setTrainingInstructor(item.trainingInstructor || '');
    setProgramOption(item.programOption);
    setDrivingClasses(item.drivingClasses || []);
    setStatus(item.status);
    setRegistrationDate(item.registrationDate);
    setNotes(item.notes || '');
    setShowForm(true);
    setError(null);
  };

  const toggleClass = (code: DrivingClass) => {
    setDrivingClasses((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const outreachPaymentsByStudent = useMemo(() => {
    const map: Record<string, string[]> = {};
    payments
      .filter((p) => p.programType === 'outreach')
      .forEach((p) => {
        if (!map[p.studentId]) map[p.studentId] = [];
        if (!map[p.studentId].includes(p.paymentMethod)) {
          map[p.studentId].push(p.paymentMethod);
        }
      });
    return map;
  }, [payments]);

  const outreachTotalsByMethod = useMemo(() => {
    const map: Record<string, number> = {};
    PAYMENT_METHODS.forEach((m) => {
      map[m] = 0;
    });
    payments
      .filter((p) => p.programType === 'outreach')
      .forEach((p) => {
        map[p.paymentMethod] = (map[p.paymentMethod] || 0) + (Number(p.amountPaidTzs) || 0);
      });
    return map;
  }, [payments]);

  const { year: previewYear } = extractYearMonthFromDate(registrationDate);
  const selectedMeta = OUTREACH_OPTIONS[programOption];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffProfile || !canRegister) return;
    setError(null);

    const initPaid = initialAmountStr.trim() === '' ? 0 : Number(initialAmountStr);
    const initDisc = initialDiscountStr.trim() === '' ? 0 : Number(initialDiscountStr);
    if (!editing && canPay && (initPaid > 0 || initDisc > 0)) {
      if (Number.isNaN(initPaid) || initPaid < 0 || Number.isNaN(initDisc) || initDisc < 0) {
        setError('Enter valid positive numbers for initial payment and discount.');
        return;
      }
      if (initPaid + initDisc > selectedMeta.feeTzs) {
        setError(`Initial payment + discount cannot exceed ${formatTzs(selectedMeta.feeTzs)}.`);
        return;
      }
      if (initDisc > 0 && !initialPayNotes.trim()) {
        setError('Please enter Payment Description / Maelezo explaining the discount.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editing) {
        await updateOutreachStudent(
          editing,
          { fullName, phone, email, gender, address, trainingLocation, trainingInstructor, programOption, drivingClasses, status, registrationDate, notes },
          staffProfile
        );
      } else {
        const created = await registerOutreachStudent(
          { fullName, phone, email, gender, address, trainingLocation, trainingInstructor, programOption, drivingClasses, status, registrationDate, notes },
          staffProfile
        );
        if (canPay && (initPaid > 0 || initDisc > 0)) {
          const { receipt } = await recordPaymentWithTransaction(
            {
              programType: 'outreach',
              studentId: created.id,
              studentName: created.fullName,
              registrationNumber: created.registrationNumber,
              courseOrProgram: `Outreach (${created.programOption})`,
              drivingClasses: created.drivingClasses,
              expectedFeeTzs: created.feeTzs,
              previousPaidTzs: 0,
              previousDiscountTzs: 0,
              amountPaidTzs: initPaid,
              discountTzs: initDisc,
              paymentDate: registrationDate,
              paymentMethod: initialMethod,
              referenceCode: initialRef,
              notes: initialPayNotes,
            },
            staffProfile
          );
          setIssuedReceipt(receipt);
        }
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save outreach registration.');
    } finally {
      setSaving(false);
    }
  };

  const instructorSuggestions = useMemo(() => {
    const names = new Set<string>();
    staffList.filter((s) => s.role === 'Instructor' && s.status === 'Active').forEach((s) => names.add(s.fullName));
    outreachStudents.forEach((o) => {
      if (o.trainingInstructor) names.add(o.trainingInstructor);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [staffList, outreachStudents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return outreachStudents.filter((o) => {
      if (optionFilter !== 'all' && o.programOption !== optionFilter) return false;
      if (methodFilter !== 'all') {
        const methods = outreachPaymentsByStudent[o.id] || [];
        if (!methods.includes(methodFilter)) return false;
      }
      if (q && !`${o.fullName} ${o.registrationNumber} ${o.phone} ${o.programOption} ${o.trainingLocation || ''} ${o.trainingInstructor || ''} ${o.address}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [outreachStudents, search, optionFilter, methodFilter, outreachPaymentsByStudent]);

  const hasAnyOutreachDiscount = filtered.some((o) => (outreachFinancials[o.id]?.totalDiscountTzs ?? 0) > 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Outreach Program (Separate Division)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theory only ({formatTzs(OUTREACH_OPTIONS['Theory only'].feeTzs)} · {OUTREACH_OPTIONS['Theory only'].durationLabel}) and Theory and practical (
            {formatTzs(OUTREACH_OPTIONS['Theory and practical'].feeTzs)} · {OUTREACH_OPTIONS['Theory and practical'].durationLabel})
          </p>
        </div>
        {canRegister && (
          <button
            type="button"
            onClick={() => {
              if (showForm && !editing) {
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
          >
            <UserCheck className="w-4 h-4" />
            {showForm ? 'Close Outreach Form' : 'Register Outreach Participant'}
          </button>
        )}
      </div>

      {/* Outreach Options Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['Theory only', 'Theory and practical'] as OutreachOption[]).map((opt) => {
          const meta = OUTREACH_OPTIONS[opt];
          const count = outreachStudents.filter((s) => s.programOption === opt).length;
          return (
            <div key={opt} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-emerald-700">Outreach Option</div>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">{opt}</h2>
                <p className="text-xs text-slate-500 mt-1">{meta.description}</p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-bold font-mono-tabular text-slate-900">{formatTzs(meta.feeTzs)}</div>
                <div className="text-xs text-slate-500">
                  {meta.durationLabel} · {count} enrolled
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Separated Payment Channels Summary (CRDB Bank & NMB Bank strictly separate) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="text-xs font-semibold text-slate-700 mb-3">
          Outreach Collections by Payment Channel (CRDB Bank &amp; NMB Bank Separated)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {PAYMENT_METHODS.map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => setMethodFilter((prev) => (prev === method ? 'all' : method))}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                methodFilter === method
                  ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-600 truncate" title={method}>
                {method}
              </div>
              <div className="text-xs font-bold font-mono-tabular text-slate-900 mt-0.5">
                {formatTzs(outreachTotalsByMethod[method] || 0)}
              </div>
            </button>
          ))}
        </div>
      </div>

      {showForm && canRegister && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              {editing ? `Edit Outreach Participant · ${editing.registrationNumber}` : 'New Outreach Registration'}
            </h2>
            <span className="text-xs font-mono-tabular text-slate-500">
              {editing ? editing.registrationNumber : `Auto FW-Oxxxx/${previewYear}`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Registration Date *</label>
              <input
                type="date"
                required
                value={registrationDate}
                onChange={(e) => setRegistrationDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Outreach Option *</label>
              <select
                value={programOption}
                onChange={(e) => setProgramOption(e.target.value as OutreachOption)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Theory only">
                  Theory only — {formatTzs(OUTREACH_OPTIONS['Theory only'].feeTzs)} ({OUTREACH_OPTIONS['Theory only'].durationLabel})
                </option>
                <option value="Theory and practical">
                  Theory and practical — {formatTzs(OUTREACH_OPTIONS['Theory and practical'].feeTzs)} ({OUTREACH_OPTIONS['Theory and practical'].durationLabel})
                </option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee &amp; Duration</label>
              <input
                type="text"
                readOnly
                value={`${formatTzs(selectedMeta.feeTzs)} · ${selectedMeta.durationLabel}`}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-slate-100 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender / Status</label>
              <div className="flex gap-2">
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female')}
                  className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Active' | 'Completed' | 'Deferred')}
                  className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="Active">Active</option>
                  <option value="Completed">Completed</option>
                  <option value="Deferred">Deferred</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Participant Home Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Makazi ya mwanafunzi"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Training Class Location / Mahali pa Darasa *
              </label>
              <input
                type="text"
                required
                value={trainingLocation}
                onChange={(e) => setTrainingLocation(e.target.value)}
                placeholder="Mfano: Ukumbi wa Kisesa / Igoma Center"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Supervising Instructor / Mwalimu wa Darasa *
              </label>
              <input
                type="text"
                required
                list="outreach-instructor-suggestions"
                maxLength={120}
                value={trainingInstructor}
                onChange={(e) => setTrainingInstructor(e.target.value)}
                placeholder="Jina la mwalimu aliyesimamia darasa"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
              <datalist id="outreach-instructor-suggestions">
                {instructorSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Maelezo mengine (remarks)"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Driving Licence Classes (Optional — Multi-Select)
            </label>
            <div className="flex flex-wrap gap-2">
              {DRIVING_LICENCE_CLASSES.map((cls) => {
                const checked = drivingClasses.includes(cls.code);
                return (
                  <button
                    key={cls.code}
                    type="button"
                    onClick={() => toggleClass(cls.code)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      checked
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    {cls.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!editing && canPay && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Initial Outreach Payment (Optional — CRDB Bank &amp; NMB Bank Separated)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={initialMethod}
                    onChange={(e) => setInitialMethod(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (TZS)</label>
                  <input
                    type="number"
                    min={0}
                    max={selectedMeta.feeTzs}
                    value={initialAmountStr}
                    onChange={(e) => setInitialAmountStr(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Discount / Punguzo (TZS)</label>
                  <input
                    type="number"
                    min={0}
                    max={selectedMeta.feeTzs}
                    value={initialDiscountStr}
                    onChange={(e) => setInitialDiscountStr(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ref Code</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={initialRef}
                    onChange={(e) => setInitialRef(e.target.value)}
                    placeholder="CRDB / NMB / Mobile ref"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description / Maelezo</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={initialPayNotes}
                    onChange={(e) => setInitialPayNotes(e.target.value)}
                    placeholder="Maelezo ya malipo/punguzo"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : editing ? 'Update Participant' : 'Register Participant'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search outreach student or FW-O number..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={optionFilter}
          onChange={(e) => setOptionFilter(e.target.value as 'all' | OutreachOption)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Outreach Options</option>
          <option value="Theory only">Theory only</option>
          <option value="Theory and practical">Theory and practical</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Payment Channels (CRDB / NMB Separate)</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No Outreach Program participants recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Reg. No.</th>
                  <th className="px-4 py-3">Participant</th>
                  <th className="px-4 py-3">Location &amp; Instructor / Darasa &amp; Mwalimu</th>
                  <th className="px-4 py-3">Option &amp; Duration</th>
                  <th className="px-4 py-3">Payment Channel</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">
                    {hasAnyOutreachDiscount ? 'Fee / Disc / Paid / Bal' : 'Fee / Paid / Bal'}
                  </th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => {
                  const fin = outreachFinancials[item.id];
                  const bal = fin?.balanceTzs ?? item.feeTzs;
                  const methods = outreachPaymentsByStudent[item.id] || [];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900">
                        {item.registrationNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.fullName}</div>
                        <div className="text-xs font-mono-tabular text-slate-500">{item.phone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div className="font-medium text-slate-800">{item.trainingLocation || item.address || '—'}</div>
                        {item.trainingInstructor && (
                          <div className="text-slate-500 mt-0.5">Mwl: {item.trainingInstructor}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-900">{item.programOption}</div>
                        <div className="text-xs text-slate-500">
                          {item.durationLabel}
                          {item.drivingClasses.length > 0 ? ` · Classes: ${item.drivingClasses.join(', ')}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {methods.length > 0 ? methods.join(', ') : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{item.registrationDate}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-xs whitespace-nowrap">
                        <div>{formatTzs(item.feeTzs)}</div>
                        {(fin?.totalDiscountTzs ?? 0) > 0 && (
                          <div className="text-amber-700">Disc: {formatTzs(fin?.totalDiscountTzs ?? 0)}</div>
                        )}
                        <div className="text-emerald-700">Paid: {formatTzs(fin?.totalPaidTzs ?? 0)}</div>
                        <div className={bal === 0 ? 'text-slate-500' : 'text-red-700'}>Bal: {formatTzs(bal)}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">{item.status}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canRegister && (
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Edit outreach participant"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canPay && bal > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectOutreachForPayment(item.id);
                                onNavigate('payment-form');
                              }}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                              title="Record outreach payment"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingOutreach(item);
                              }}
                              className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Delete outreach participant / Futa mwanafunzi"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deletingOutreach && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Delete Outreach Participant / Futa Mwanafunzi</h2>
                <p className="text-xs text-slate-500 mt-0.5">Hatua hii itaondoa usajili huu wa Outreach.</p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingOutreach(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 space-y-1">
              <div className="font-bold">{deletingOutreach.fullName}</div>
              <div className="font-mono-tabular">
                {deletingOutreach.registrationNumber} · {deletingOutreach.programOption}
              </div>
            </div>

            {deleteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{deleteError}</div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingOutreach(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={async () => {
                  if (!staffProfile || !isAdmin) return;
                  setDeletingBusy(true);
                  setDeleteError(null);
                  try {
                    await deleteOutreachStudent(deletingOutreach, staffProfile);
                    setDeletingOutreach(null);
                  } catch (err) {
                    setDeleteError(err instanceof Error ? err.message : 'Imeshindikana kufuta mwanafunzi.');
                  } finally {
                    setDeletingBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingBusy ? 'Deleting...' : 'Confirm Delete / Futa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {issuedReceipt && <ReceiptModal receipt={issuedReceipt} onClose={() => setIssuedReceipt(null)} />}
    </div>
  );
}
