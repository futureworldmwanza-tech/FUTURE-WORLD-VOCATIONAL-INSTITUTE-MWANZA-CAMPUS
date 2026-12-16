import React, { useMemo, useState } from 'react';
import { CreditCard, Edit3, Eye, Search, Trash2, UserPlus, X } from 'lucide-react';
import { formatTzs, isAdminOrManager, MONTHS } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { deleteStudentRecord } from '../services/firestoreService';
import type { ModuleId, Student } from '../types/institute';

export function RegistrationRecordsView({
  onEditStudent,
  onNavigate,
  onSelectStudentForPayment,
}: {
  onEditStudent: (student: Student) => void;
  onNavigate: (moduleId: ModuleId) => void;
  onSelectStudentForPayment: (studentId: string) => void;
}) {
  const { staffProfile, canAccessModule } = useAuth();
  const { courses, students, studentFinancials } = useData();

  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewingStudent, setViewingStudent] = useState<Student | null>(null);
  const [deletingStudent, setDeletingStudent] = useState<Student | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isAdmin = isAdminOrManager(staffProfile?.role);
  const canEdit = isAdmin || staffProfile?.role === 'Registrar';
  const canPay = canAccessModule('payment-form');

  const handleConfirmDelete = async () => {
    if (!deletingStudent || !staffProfile || !isAdmin) return;
    setDeletingBusy(true);
    setDeleteError(null);
    try {
      await deleteStudentRecord(deletingStudent, staffProfile);
      if (viewingStudent?.id === deletingStudent.id) {
        setViewingStudent(null);
      }
      setDeletingStudent(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Imeshindikana kufuta mwanafunzi.');
    } finally {
      setDeletingBusy(false);
    }
  };

  const years = useMemo(() => {
    const set = new Set<number>();
    students.forEach((s) => s.registrationYear && set.add(s.registrationYear));
    return Array.from(set).sort((a, b) => b - a);
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (yearFilter !== 'all' && s.registrationYear !== Number(yearFilter)) return false;
      if (monthFilter !== 'all' && s.registrationMonth !== Number(monthFilter)) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.fullName} ${s.registrationNumber} ${s.phone} ${s.courseName} ${s.drivingClasses.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, search, courseFilter, yearFilter, monthFilter, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Registration Records</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filtered.length} of {students.length} regular vocational students
          </p>
        </div>
        {canAccessModule('student-registration') && (
          <button
            type="button"
            onClick={() => onNavigate('student-registration')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" />
            New Student Registration
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, Reg No. (FW-BD / FW-S), phone, licence class..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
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

        <div className="flex gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Months</option>
            {MONTHS.map((m) => (
              <option key={m.value} value={String(m.value)}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Status</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Deferred">Deferred</option>
            <option value="Suspended">Suspended</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No student registration records match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Reg. No.</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Course &amp; Licence Classes</th>
                  <th className="px-4 py-3">Reg. Date</th>
                  <th className="px-4 py-3 text-right">Fee / Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((student) => {
                  const fin = studentFinancials[student.id];
                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {student.registrationNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{student.fullName}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {student.phone} · {student.gender}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-900">
                          {student.courseName}
                          {student.drivingOption ? ` · ${student.drivingOption}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {student.drivingClasses.length > 0
                            ? `Licence Classes: ${student.drivingClasses.join(', ')}`
                            : student.enrollmentType}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {student.registrationDate}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="font-mono-tabular text-slate-900">{formatTzs(student.courseFeeTzs)}</div>
                        {(fin?.totalDiscountTzs ?? 0) > 0 && (
                          <div className="text-[11px] font-mono-tabular text-amber-700">
                            Disc: {formatTzs(fin?.totalDiscountTzs ?? 0)}
                          </div>
                        )}
                        <div
                          className={`text-xs font-mono-tabular ${
                            (fin?.balanceTzs ?? student.courseFeeTzs) === 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          Bal: {formatTzs(fin?.balanceTzs ?? student.courseFeeTzs)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-700">
                        <div>{student.status}</div>
                        <div className="text-[11px] text-slate-500">{fin?.status ?? 'Not Paid'}</div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingStudent(student)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="View full student profile"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEditStudent(student)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Edit student"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canPay && (fin?.balanceTzs ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectStudentForPayment(student.id);
                                onNavigate('payment-form');
                              }}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                              title="Record payment"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingStudent(student);
                              }}
                              className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Delete student / Futa mwanafunzi"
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

      {/* Student Profile Modal */}
      {viewingStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3">
                {viewingStudent.photoUrl ? (
                  <img
                    src={viewingStudent.photoUrl}
                    alt={viewingStudent.fullName}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-sm font-bold text-slate-600">
                    {viewingStudent.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{viewingStudent.fullName}</h2>
                  <p className="text-xs font-mono-tabular text-slate-600">
                    {viewingStudent.registrationNumber} · Registered {viewingStudent.registrationDate}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingStudent(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">
                  {viewingStudent.courseName}
                  {viewingStudent.drivingOption ? ` (${viewingStudent.drivingOption})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Driving Licence Classes</dt>
                <dd className="font-medium text-slate-900">
                  {viewingStudent.drivingClasses.length > 0 ? viewingStudent.drivingClasses.join(', ') : 'Not Applicable'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-mono-tabular text-slate-900">{viewingStudent.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="text-slate-900">{viewingStudent.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Gender &amp; Education</dt>
                <dd className="text-slate-900">
                  {viewingStudent.gender} · {viewingStudent.educationLevel}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="text-slate-900">{viewingStudent.address}</dd>
              </div>
              <div>
                {(studentFinancials[viewingStudent.id]?.totalDiscountTzs ?? 0) > 0 ? (
                  <>
                    <dt className="text-xs text-slate-500">Course Fee / Discount / Paid / Balance</dt>
                    <dd className="font-mono-tabular text-slate-900">
                      {formatTzs(viewingStudent.courseFeeTzs)} /{' '}
                      {formatTzs(studentFinancials[viewingStudent.id]?.totalDiscountTzs ?? 0)} /{' '}
                      {formatTzs(studentFinancials[viewingStudent.id]?.totalPaidTzs ?? 0)} /{' '}
                      {formatTzs(studentFinancials[viewingStudent.id]?.balanceTzs ?? viewingStudent.courseFeeTzs)}
                    </dd>
                  </>
                ) : (
                  <>
                    <dt className="text-xs text-slate-500">Course Fee / Paid / Balance</dt>
                    <dd className="font-mono-tabular text-slate-900">
                      {formatTzs(viewingStudent.courseFeeTzs)} /{' '}
                      {formatTzs(studentFinancials[viewingStudent.id]?.totalPaidTzs ?? 0)} /{' '}
                      {formatTzs(studentFinancials[viewingStudent.id]?.balanceTzs ?? viewingStudent.courseFeeTzs)}
                    </dd>
                  </>
                )}
              </div>
              <div>
                <dt className="text-xs text-slate-500">Registered By</dt>
                <dd className="text-slate-900">{viewingStudent.createdByName}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Delete Student Confirmation Modal (Admin Only) */}
      {deletingStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Delete Student / Futa Mwanafunzi</h2>
                <p className="text-xs text-slate-500 mt-0.5">Hatua hii itaondoa taarifa za usajili wa mwanafunzi huyu.</p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 space-y-1">
              <div className="font-bold">{deletingStudent.fullName}</div>
              <div className="font-mono-tabular">
                {deletingStudent.registrationNumber} · {deletingStudent.courseName}
              </div>
              <div className="text-[11px] text-red-700 pt-1">
                Kumbukumbu ya malipo/risiti zilizokwisha tolewa hazifutwi ili kulinda hesabu za fedha.
              </div>
            </div>

            {deleteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{deleteError}</div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingStudent(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingBusy ? 'Deleting...' : 'Confirm Delete / Futa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
