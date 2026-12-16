import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, FileSpreadsheet, FileText, PenTool, Printer, Save, Search } from 'lucide-react';
import { getTanzaniaNowParts, INSTITUTE_INFO, isAdminOrManager } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { saveAttendanceBatch } from '../services/firestoreService';
import type { AttendanceStatus, ModuleId } from '../types/institute';
import { exportTableToExcel, exportTableToPdf, triggerSafePrint } from '../utils/exportUtils';
import { InstituteLogo } from './InstituteLogo';
import {
  loadSavedSignature,
  PrintableSignatureFooter,
  SignaturePadModal,
  type DocumentSignatures,
} from './SignaturePadModal';

const STATUS_OPTIONS: AttendanceStatus[] = ['Present', 'Absent', 'Late', 'Excused'];

export function AttendanceMarkView({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const { staffProfile } = useAuth();
  const { courses, students, attendance } = useData();
  const tz = getTanzaniaNowParts();

  const [selectedDate, setSelectedDate] = useState(tz.dateStr);
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || 'basic-driving');
  const [search, setSearch] = useState('');
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];

  const courseStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => s.courseId === selectedCourseId && s.status === 'Active')
      .filter((s) => !q || `${s.fullName} ${s.registrationNumber}`.toLowerCase().includes(q));
  }, [students, selectedCourseId, search]);

  const existingMap = useMemo(() => {
    const map = new Map<string, { status: AttendanceStatus; notes: string }>();
    attendance
      .filter((a) => a.date === selectedDate && a.courseId === selectedCourseId)
      .forEach((a) => map.set(a.studentId, { status: a.status, notes: a.notes || '' }));
    return map;
  }, [attendance, selectedDate, selectedCourseId]);

  useEffect(() => {
    const nextStatuses: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = {};
    courseStudents.forEach((s) => {
      const ex = existingMap.get(s.id);
      nextStatuses[s.id] = ex?.status ?? 'Present';
      nextNotes[s.id] = ex?.notes ?? '';
    });
    setDraftStatuses(nextStatuses);
    setDraftNotes(nextNotes);
  }, [courseStudents, existingMap]);

  const markAll = (status: AttendanceStatus) => {
    const updated: Record<string, AttendanceStatus> = {};
    courseStudents.forEach((s) => {
      updated[s.id] = status;
    });
    setDraftStatuses((prev) => ({ ...prev, ...updated }));
  };

  const handleSave = async () => {
    if (!staffProfile || !selectedCourse || courseStudents.length === 0) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await saveAttendanceBatch(
        courseStudents.map((s) => ({
          studentId: s.id,
          studentName: s.fullName,
          registrationNumber: s.registrationNumber,
          courseId: selectedCourse.id,
          courseName: selectedCourse.name,
          date: selectedDate,
          status: draftStatuses[s.id] || 'Present',
          notes: draftNotes[s.id] || '',
          alreadyExists: existingMap.has(s.id),
        })),
        staffProfile
      );
      setMessage(`Saved attendance for ${courseStudents.length} students in ${selectedCourse.name} on ${selectedDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Mark Attendance</h1>
          <p className="text-sm text-slate-500 mt-0.5">Record daily class attendance by official vocational course</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('attendance-records')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            Attendance Records
          </button>
          <button
            type="button"
            onClick={() => onNavigate('attendance-list')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            Attendance Summary List
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Attendance Date</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Official Course</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Search Student</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or FW-S number"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="text-xs font-medium text-slate-700">
            Active Students in {selectedCourse?.name}: <span className="font-mono-tabular font-bold">{courseStudents.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => markAll('Present')}
              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              Mark All Present
            </button>
            <button
              type="button"
              onClick={() => markAll('Absent')}
              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              Mark All Absent
            </button>
          </div>
        </div>

        {courseStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No active students found in {selectedCourse?.name}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Reg. No.</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {courseStudents.map((s) => {
                  const currentStatus = draftStatuses[s.id] || 'Present';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {s.registrationNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{s.fullName}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setDraftStatuses((prev) => ({ ...prev, [s.id]: opt }))}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                currentStatus === opt
                                  ? opt === 'Present'
                                    ? 'bg-emerald-700 border-emerald-700 text-white'
                                    : opt === 'Absent'
                                    ? 'bg-red-700 border-red-700 text-white'
                                    : opt === 'Late'
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'bg-slate-800 border-slate-800 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={draftNotes[s.id] || ''}
                          onChange={(e) => setDraftNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                          placeholder="Optional note..."
                          className="w-full min-w-[160px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {error && <div className="m-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
        {message && (
          <div className="m-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {message}
          </div>
        )}

        {courseStudents.length > 0 && (
          <div className="p-4 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Attendance...' : 'Save Attendance Sheet'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function AttendanceRecordsView({ onNavigate }: { onNavigate: (moduleId: ModuleId) => void }) {
  const { staffProfile, canAccessModule } = useAuth();
  const { courses, attendance } = useData();
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const canEdit = isAdminOrManager(staffProfile?.role) || staffProfile?.role === 'Instructor';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendance.filter((a) => {
      if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
      if (dateFilter && a.date !== dateFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (q && !`${a.studentName} ${a.registrationNumber} ${a.courseName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [attendance, search, courseFilter, dateFilter, statusFilter]);

  const handleQuickStatusUpdate = async (recId: string, newStatus: AttendanceStatus) => {
    const rec = attendance.find((a) => a.id === recId);
    if (!rec || !staffProfile || !canEdit) return;
    await saveAttendanceBatch(
      [
        {
          studentId: rec.studentId,
          studentName: rec.studentName,
          registrationNumber: rec.registrationNumber,
          courseId: rec.courseId,
          courseName: rec.courseName,
          date: rec.date,
          status: newStatus,
          notes: rec.notes || '',
          alreadyExists: true,
        },
      ],
      staffProfile
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance Records</h1>
          <p className="text-sm text-slate-500 mt-0.5">{filtered.length} recorded attendance entries</p>
        </div>
        {canAccessModule('attendance') && (
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
          >
            <CalendarCheck className="w-4 h-4" />
            Mark Today&apos;s Attendance
          </button>
        )}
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
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No attendance records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Reg. No.</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">{rec.date}</td>
                    <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {rec.registrationNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{rec.studentName}</td>
                    <td className="px-4 py-3 text-slate-700">{rec.courseName}</td>
                    <td className="px-4 py-3">
                      {canEdit ? (
                        <select
                          value={rec.status}
                          onChange={(e) => handleQuickStatusUpdate(rec.id, e.target.value as AttendanceStatus)}
                          className="px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md"
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-800">{rec.status}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{rec.markedByName}</td>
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

export function AttendanceListView() {
  const { staffProfile } = useAuth();
  const { courses, students, attendance } = useData();
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : undefined;
  const [signatures, setSignatures] = useState<DocumentSignatures>(() => {
    const saved = sigStorageKey ? loadSavedSignature(sigStorageKey) : null;
    return saved ? { preparedBy: saved } : {};
  });
  const [signSlot, setSignSlot] = useState<'preparedBy' | 'approvedBy' | null>(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => courseFilter === 'all' || s.courseId === courseFilter)
      .filter((s) => !q || `${s.fullName} ${s.registrationNumber} ${s.courseName}`.toLowerCase().includes(q))
      .map((s) => {
        const entries = attendance.filter((a) => {
          if (a.studentId !== s.id) return false;
          if (fromDate && a.date < fromDate) return false;
          if (toDate && a.date > toDate) return false;
          return true;
        });
        const present = entries.filter((e) => e.status === 'Present').length;
        const late = entries.filter((e) => e.status === 'Late').length;
        const absent = entries.filter((e) => e.status === 'Absent').length;
        const excused = entries.filter((e) => e.status === 'Excused').length;
        const total = entries.length;
        const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;

        return {
          id: s.id,
          registrationNumber: s.registrationNumber,
          fullName: s.fullName,
          courseName: s.courseName,
          total,
          present,
          late,
          absent,
          excused,
          rate: `${rate}%`,
        };
      });
  }, [students, attendance, search, courseFilter, fromDate, toDate]);

  const exportCols = [
    { header: 'Reg. No.', key: 'registrationNumber' },
    { header: 'Student Name', key: 'fullName' },
    { header: 'Course', key: 'courseName' },
    { header: 'Sessions', key: 'total', align: 'right' as const },
    { header: 'Present', key: 'present', align: 'right' as const },
    { header: 'Late', key: 'late', align: 'right' as const },
    { header: 'Absent', key: 'absent', align: 'right' as const },
    { header: 'Excused', key: 'excused', align: 'right' as const },
    { header: 'Attendance Rate', key: 'rate', align: 'right' as const },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance List &amp; Summary</h1>
          <p className="text-sm text-slate-500 mt-0.5">Per-student attendance summary and printable register</p>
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
                title: 'Student Attendance Summary List',
                columns: exportCols,
                rows,
                signatures,
                filename: 'FWVI_Attendance_List.pdf',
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
                sheetName: 'Attendance Summary',
                columns: exportCols,
                rows,
                filename: 'FWVI_Attendance_List.xlsx',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student..."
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
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
          title="From Date"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
          title="To Date"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="hidden print:flex items-center gap-3 p-4 border-b-2 border-[#820d14]">
          <InstituteLogo
            alt="FWVI Logo"
            className="w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
          />
          <div>
            <h2 className="text-lg font-bold text-slate-900">{INSTITUTE_INFO.name} — Attendance Summary List</h2>
            <p className="text-xs text-slate-600">{INSTITUTE_INFO.location}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Reg. No.</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3 text-right">Sessions</th>
                <th className="px-4 py-3 text-right">Present</th>
                <th className="px-4 py-3 text-right">Late</th>
                <th className="px-4 py-3 text-right">Absent</th>
                <th className="px-4 py-3 text-right">Excused</th>
                <th className="px-4 py-3 text-right">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900">{r.registrationNumber}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{r.fullName}</td>
                  <td className="px-4 py-3 text-slate-700">{r.courseName}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">{r.total}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-emerald-700">{r.present}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-amber-700">{r.late}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-red-700">{r.absent}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-slate-600">{r.excused}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900">{r.rate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PrintableSignatureFooter signatures={signatures} onOpenSign={(slot) => setSignSlot(slot)} />
      </div>

      {signSlot && (
        <SignaturePadModal
          title="Sign Attendance List / Saini"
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
