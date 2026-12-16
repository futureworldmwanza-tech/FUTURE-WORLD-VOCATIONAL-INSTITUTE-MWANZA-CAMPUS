import React, { useEffect, useState } from 'react';
import { BookOpen, Edit3, Save } from 'lucide-react';
import { formatTzs, isAdminOrManager } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { updateCourseDetails } from '../services/firestoreService';
import type { Course, ModuleId } from '../types/institute';

export function CoursesView({
  onEditCourse,
  onNavigate,
}: {
  onEditCourse: (course: Course) => void;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const { staffProfile } = useAuth();
  const { courses, students, studentFinancials } = useData();
  const isAdmin = isAdminOrManager(staffProfile?.role);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Official Vocational Courses (8 Courses)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Official curriculum, tuition fees, durations, and live student counts for Future World Vocational Institute
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('course-form')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
          >
            <Edit3 className="w-4 h-4" />
            Manage Course Fees &amp; Durations
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {courses.map((course, idx) => {
          const enrolled = students.filter((s) => s.courseId === course.id);
          const activeCount = enrolled.filter((s) => s.status === 'Active').length;
          const totalCollected = enrolled.reduce((acc, s) => acc + (studentFinancials[s.id]?.totalPaidTzs ?? 0), 0);

          return (
            <div key={course.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono-tabular text-slate-500">
                      {String(idx + 1).padStart(2, '0')}. {course.code} · {course.status}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5">{course.name}</h2>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-emerald-700 font-mono-tabular">
                      {formatTzs(course.feeTzs)}
                    </div>
                    {course.theoryFeeTzs !== undefined && (
                      <div className="text-[11px] font-medium text-slate-700 font-mono-tabular">
                        Theory only: {formatTzs(course.theoryFeeTzs)}
                      </div>
                    )}
                    {course.policeFeeTzs !== undefined && (
                      <div className="text-[11px] font-medium text-slate-700 font-mono-tabular">
                        Police Cert Update: {formatTzs(course.policeFeeTzs)}
                      </div>
                    )}
                    <div className="text-xs text-slate-500">{course.durationLabel}</div>
                  </div>
                </div>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{course.description}</p>
                {course.requiresDrivingClasses && (
                  <p className="text-xs font-medium text-slate-700 mt-2">
                    Driving Licence Classes Supported: A, A2, B, D (Multi-Select)
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-600">
                  Enrolled: <span className="font-mono-tabular font-semibold text-slate-900">{enrolled.length}</span> (Active:{' '}
                  <span className="font-mono-tabular">{activeCount}</span>) · Collected:{' '}
                  <span className="font-mono-tabular font-semibold text-emerald-700">{formatTzs(totalCollected)}</span>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onEditCourse(course)}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-emerald-700 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Fee / Duration
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CourseFormView({
  selectedCourse,
  onSelectCourse,
  onNavigate,
}: {
  selectedCourse: Course | null;
  onSelectCourse: (course: Course) => void;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const { staffProfile } = useAuth();
  const { courses } = useData();
  const isAdmin = isAdminOrManager(staffProfile?.role);

  const current = selectedCourse || courses[0];
  const [courseId, setCourseId] = useState(current.id);
  const [feeTzs, setFeeTzs] = useState(String(current.feeTzs));
  const [theoryFeeTzs, setTheoryFeeTzs] = useState(
    current.theoryFeeTzs !== undefined ? String(current.theoryFeeTzs) : ''
  );
  const [policeFeeTzs, setPoliceFeeTzs] = useState(
    current.policeFeeTzs !== undefined ? String(current.policeFeeTzs) : ''
  );
  const [durationValue, setDurationValue] = useState(String(current.durationValue));
  const [durationUnit, setDurationUnit] = useState<'months' | 'weeks'>(current.durationUnit);
  const [requiresDrivingClasses, setRequiresDrivingClasses] = useState(current.requiresDrivingClasses);
  const [description, setDescription] = useState(current.description);
  const [status, setStatus] = useState<'Active' | 'Inactive'>(current.status);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const target = courses.find((c) => c.id === (selectedCourse?.id || courseId)) || courses[0];
    if (target) {
      setCourseId(target.id);
      setFeeTzs(String(target.feeTzs));
      setTheoryFeeTzs(target.theoryFeeTzs !== undefined ? String(target.theoryFeeTzs) : '');
      setPoliceFeeTzs(target.policeFeeTzs !== undefined ? String(target.policeFeeTzs) : '');
      setDurationValue(String(target.durationValue));
      setDurationUnit(target.durationUnit);
      setRequiresDrivingClasses(target.requiresDrivingClasses);
      setDescription(target.description);
      setStatus(target.status);
    }
  }, [selectedCourse, courses, courseId]);

  const handleChooseCourse = (id: string) => {
    setCourseId(id);
    const found = courses.find((c) => c.id === id);
    if (found) {
      onSelectCourse(found);
      setFeeTzs(String(found.feeTzs));
      setTheoryFeeTzs(found.theoryFeeTzs !== undefined ? String(found.theoryFeeTzs) : '');
      setPoliceFeeTzs(found.policeFeeTzs !== undefined ? String(found.policeFeeTzs) : '');
      setDurationValue(String(found.durationValue));
      setDurationUnit(found.durationUnit);
      setRequiresDrivingClasses(found.requiresDrivingClasses);
      setDescription(found.description);
      setStatus(found.status);
    }
    setMessage(null);
    setError(null);
  };

  const activeCourseObj = courses.find((c) => c.id === courseId) || courses[0];
  const supportsTheoryOption = activeCourseObj.id === 'basic-driving' || activeCourseObj.theoryFeeTzs !== undefined;
  const supportsPoliceOption = activeCourseObj.id === 'basic-driving' || activeCourseObj.policeFeeTzs !== undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffProfile || !isAdmin) return;
    setError(null);
    setMessage(null);

    const parsedFee = Number(feeTzs);
    const parsedTheoryFee = supportsTheoryOption && theoryFeeTzs.trim() !== '' ? Number(theoryFeeTzs) : undefined;
    const parsedPoliceFee = supportsPoliceOption && policeFeeTzs.trim() !== '' ? Number(policeFeeTzs) : undefined;
    const parsedDur = Number(durationValue);
    if (Number.isNaN(parsedFee) || parsedFee < 0) {
      setError('Enter a valid tuition fee in TZS.');
      return;
    }
    if (parsedTheoryFee !== undefined && (Number.isNaN(parsedTheoryFee) || parsedTheoryFee < 0)) {
      setError('Enter a valid Theory Only fee in TZS.');
      return;
    }
    if (parsedPoliceFee !== undefined && (Number.isNaN(parsedPoliceFee) || parsedPoliceFee < 0)) {
      setError('Enter a valid Police Certificate Update fee in TZS.');
      return;
    }
    if (Number.isNaN(parsedDur) || parsedDur < 1) {
      setError('Duration must be at least 1.');
      return;
    }

    const durationLabel = `${parsedDur} ${parsedDur === 1 ? durationUnit.slice(0, -1) : durationUnit}`;

    setSaving(true);
    try {
      await updateCourseDetails(
        {
          id: activeCourseObj.id,
          code: activeCourseObj.code,
          name: activeCourseObj.name,
          feeTzs: parsedFee,
          ...(parsedTheoryFee !== undefined ? { theoryFeeTzs: parsedTheoryFee } : {}),
          ...(parsedPoliceFee !== undefined ? { policeFeeTzs: parsedPoliceFee } : {}),
          durationLabel,
          durationValue: parsedDur,
          durationUnit,
          requiresDrivingClasses,
          description: description.trim(),
          status,
        },
        staffProfile
      );
      setMessage(
        `Updated ${activeCourseObj.name} (${formatTzs(parsedFee)}${
          parsedTheoryFee !== undefined ? ` / Theory only: ${formatTzs(parsedTheoryFee)}` : ''
        }${
          parsedPoliceFee !== undefined ? ` / Police Cert Update: ${formatTzs(parsedPoliceFee)}` : ''
        } · ${durationLabel}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update course.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Course Form</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Administer fees, durations, and configuration for the eight official vocational courses
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('courses')}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer self-start sm:self-auto"
        >
          <BookOpen className="w-4 h-4" />
          Back to Courses
        </button>
      </div>

      {!isAdmin && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">
          Only an authorized Administrator can modify official course fees and durations.
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Select Official Course</label>
          <select
            value={courseId}
            onChange={(e) => handleChooseCourse(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code}) — Current: {formatTzs(c.feeTzs)} · {c.durationLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {supportsTheoryOption ? 'Theory & Practical Fee (TZS) *' : 'Tuition Fee (TZS) *'}
            </label>
            <input
              type="number"
              required
              min={0}
              disabled={!isAdmin}
              value={feeTzs}
              onChange={(e) => setFeeTzs(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          {supportsTheoryOption && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Theory Only Fee (TZS) *</label>
              <input
                type="number"
                required
                min={0}
                disabled={!isAdmin}
                value={theoryFeeTzs}
                onChange={(e) => setTheoryFeeTzs(e.target.value)}
                placeholder="250000"
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
          )}

          {supportsPoliceOption && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Police Certificate Update Fee (TZS) *
              </label>
              <input
                type="number"
                required
                min={0}
                disabled={!isAdmin}
                value={policeFeeTzs}
                onChange={(e) => setPoliceFeeTzs(e.target.value)}
                placeholder="200000"
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Duration Value *</label>
            <input
              type="number"
              required
              min={1}
              max={120}
              disabled={!isAdmin}
              value={durationValue}
              onChange={(e) => setDurationValue(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Duration Unit *</label>
            <select
              disabled={!isAdmin}
              value={durationUnit}
              onChange={(e) => setDurationUnit(e.target.value as 'months' | 'weeks')}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            >
              <option value="months">Months</option>
              <option value="weeks">Weeks</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Course Status</label>
            <select
              disabled={!isAdmin}
              value={status}
              onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={requiresDrivingClasses}
                onChange={(e) => setRequiresDrivingClasses(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900"
              />
              Requires Driving Licence Class Selection (A, A2, B, D)
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Course Description</label>
          <textarea
            rows={3}
            disabled={!isAdmin}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
          />
        </div>

        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
        {message && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{message}</div>
        )}

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Updating Course...' : 'Save Course Updates'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
