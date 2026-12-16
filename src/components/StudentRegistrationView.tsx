import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare, CreditCard, Save, Square, Upload, UserCheck } from 'lucide-react';
import {
  DRIVING_LICENCE_CLASSES,
  EDUCATION_LEVELS,
  ENROLLMENT_TYPES,
  extractYearMonthFromDate,
  formatTzs,
  getCourseRegPrefix,
  getTanzaniaNowParts,
} from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { registerStudentWithTransaction, updateStudentRecord } from '../services/firestoreService';
import type { DrivingClass, DrivingOption, ModuleId, Student, StudentStatus } from '../types/institute';
import { compressImageToDataUrl } from '../utils/exportUtils';

export function StudentRegistrationView({
  editingStudent,
  onCancelEdit,
  onNavigate,
  onSavedStudentForPayment,
}: {
  editingStudent: Student | null;
  onCancelEdit: () => void;
  onNavigate: (moduleId: ModuleId) => void;
  onSavedStudentForPayment: (studentId: string) => void;
}) {
  const { staffProfile, canAccessModule } = useAuth();
  const { courses } = useData();
  const tz = getTanzaniaNowParts();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');
  const [address, setAddress] = useState('Mwanza - Kisesa');
  const [educationLevel, setEducationLevel] = useState(EDUCATION_LEVELS[2]);
  const [courseId, setCourseId] = useState(courses[0]?.id || 'basic-driving');
  const [drivingOption, setDrivingOption] = useState<DrivingOption>('Theory and practical');
  const [enrollmentType, setEnrollmentType] = useState(ENROLLMENT_TYPES[0]);
  const [registrationDate, setRegistrationDate] = useState(tz.dateStr);
  const [drivingClasses, setDrivingClasses] = useState<DrivingClass[]>([]);
  const [status, setStatus] = useState<StudentStatus>('Active');
  const [photoUrl, setPhotoUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<Student | null>(null);

  useEffect(() => {
    if (editingStudent) {
      setFullName(editingStudent.fullName);
      setPhone(editingStudent.phone);
      setEmail(editingStudent.email || '');
      setGender(editingStudent.gender);
      setAddress(editingStudent.address || '');
      setEducationLevel(editingStudent.educationLevel || EDUCATION_LEVELS[2]);
      setCourseId(editingStudent.courseId);
      setDrivingOption(
        editingStudent.drivingOption === 'Theory only' ||
          editingStudent.drivingOption === 'Theory and practical' ||
          editingStudent.drivingOption === 'Police Certificate Update'
          ? editingStudent.drivingOption
          : editingStudent.courseFeeTzs === 200000
          ? 'Police Certificate Update'
          : editingStudent.courseFeeTzs === 250000
          ? 'Theory only'
          : 'Theory and practical'
      );
      setEnrollmentType(editingStudent.enrollmentType || ENROLLMENT_TYPES[0]);
      setRegistrationDate(editingStudent.registrationDate);
      setDrivingClasses(editingStudent.drivingClasses || []);
      setStatus(editingStudent.status);
      setPhotoUrl(editingStudent.photoUrl || '');
      setCreatedResult(null);
      setError(null);
    }
  }, [editingStudent]);

  const selectedCourse = useMemo(() => {
    return courses.find((c) => c.id === courseId) || courses[0];
  }, [courses, courseId]);

  const isDrivingCourse = Boolean(selectedCourse?.requiresDrivingClasses);
  const hasDrivingOption = Boolean(selectedCourse && (selectedCourse.id === 'basic-driving' || selectedCourse.theoryFeeTzs !== undefined));
  const computedCourseFeeTzs = useMemo(() => {
    if (!selectedCourse) return 0;
    if (hasDrivingOption && drivingOption === 'Police Certificate Update') {
      return selectedCourse.policeFeeTzs ?? 200000;
    }
    if (hasDrivingOption && drivingOption === 'Theory only') {
      return selectedCourse.theoryFeeTzs ?? 250000;
    }
    return selectedCourse.feeTzs;
  }, [selectedCourse, hasDrivingOption, drivingOption]);

  // When switching to a non-driving course on new registration, clear driving classes unless user keeps them
  const handleCourseChange = (newCourseId: string) => {
    setCourseId(newCourseId);
    const nextCourse = courses.find((c) => c.id === newCourseId);
    if (!nextCourse?.requiresDrivingClasses) {
      setDrivingClasses([]);
    }
    if (newCourseId === 'basic-driving' || nextCourse?.theoryFeeTzs !== undefined) {
      setDrivingOption('Theory and practical');
    }
  };

  const toggleDrivingClass = (code: DrivingClass) => {
    setDrivingClasses((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process selected photo.');
    }
  };

  const { year: regYearPreview } = extractYearMonthFromDate(registrationDate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffProfile) return;
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (phone.trim().length < 5) {
      setError('Please enter a valid phone number.');
      return;
    }
    if (!selectedCourse) {
      setError('Please select one of the eight official courses.');
      return;
    }
    if (isDrivingCourse && !(hasDrivingOption && drivingOption === 'Police Certificate Update') && drivingClasses.length === 0) {
      setError('Please select at least one driving licence class (A, A2, B, or D) for this driving course.');
      return;
    }

    setSaving(true);
    try {
      if (editingStudent) {
        const unchangedCourseAndOption =
          editingStudent.courseId === selectedCourse.id &&
          (!hasDrivingOption || (editingStudent.drivingOption || 'Theory and practical') === drivingOption);
        await updateStudentRecord(
          editingStudent,
          {
            fullName,
            phone,
            email,
            gender,
            address,
            educationLevel,
            courseId: selectedCourse.id,
            courseName: selectedCourse.name,
            courseFeeTzs: unchangedCourseAndOption ? editingStudent.courseFeeTzs : computedCourseFeeTzs,
            drivingOption: hasDrivingOption ? drivingOption : '',
            enrollmentType,
            drivingClasses: isDrivingCourse ? drivingClasses : [],
            status,
            registrationDate,
            photoUrl,
          },
          staffProfile
        );
        onCancelEdit();
        onNavigate('registration-records');
      } else {
        const created = await registerStudentWithTransaction(
          {
            fullName,
            phone,
            email,
            gender,
            address,
            educationLevel,
            courseId: selectedCourse.id,
            courseName: selectedCourse.name,
            courseFeeTzs: computedCourseFeeTzs,
            drivingOption: hasDrivingOption ? drivingOption : '',
            enrollmentType,
            drivingClasses: isDrivingCourse ? drivingClasses : [],
            status,
            registrationDate,
            photoUrl,
          },
          staffProfile
        );
        setCreatedResult(created);
        setFullName('');
        setPhone('');
        setEmail('');
        setDrivingClasses([]);
        setPhotoUrl('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student registration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {editingStudent ? `Edit Student · ${editingStudent.registrationNumber}` : 'Student Registration'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {editingStudent
              ? 'Update student details, course enrollment, or driving licence classes'
              : `Register a new student with automatic ${regYearPreview} registration numbering`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {editingStudent && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('registration-records')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            View Registration Records
          </button>
        </div>
      </div>

      {createdResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <UserCheck className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-emerald-950">Student Registered Successfully</h2>
              <p className="text-sm text-emerald-900 mt-0.5">
                <span className="font-semibold">{createdResult.fullName}</span> assigned{' '}
                <span className="font-mono-tabular font-bold">{createdResult.registrationNumber}</span> ·{' '}
                {createdResult.courseName} ({formatTzs(createdResult.courseFeeTzs)})
                {createdResult.drivingClasses.length > 0 && ` · Licence Classes: ${createdResult.drivingClasses.join(', ')}`}
              </p>
            </div>
          </div>
          {canAccessModule('payment-form') && (
            <button
              type="button"
              onClick={() => {
                onSavedStudentForPayment(createdResult.id);
                onNavigate('payment-form');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 shrink-0 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Record Fee Payment
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
        {/* Registration Header Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-slate-200">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Registration Number (Per Course)</label>
            <input
              type="text"
              readOnly
              value={
                editingStudent
                  ? editingStudent.registrationNumber
                  : `Auto-assigned (${getCourseRegPrefix(selectedCourse?.id || 'basic-driving', selectedCourse?.code)}-xxxx/${regYearPreview})`
              }
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-slate-100 border border-slate-200 rounded-lg text-slate-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Registration Date *</label>
            <input
              type="date"
              required
              value={registrationDate}
              onChange={(e) => setRegistrationDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Student Status *</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StudentStatus)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="Active">Active</option>
              <option value="Completed">Completed</option>
              <option value="Deferred">Deferred</option>
              <option value="Suspended">Suspended</option>
            </select>
          </div>
        </div>

        {/* Personal Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Juma Hassan Mwita"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
            <input
              type="tel"
              required
              minLength={5}
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+255 7XX XXX XXX"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              maxLength={200}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@email.com (optional)"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as 'Male' | 'Female')}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Education Level *</label>
            <select
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {EDUCATION_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
              {educationLevel && !EDUCATION_LEVELS.includes(educationLevel) && (
                <option value={educationLevel}>{educationLevel}</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address / Residence *</label>
            <input
              type="text"
              required
              maxLength={200}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Kisesa, Magu - Mwanza"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        {/* Official Course & Fee Selection */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={hasDrivingOption ? 'sm:col-span-1' : 'sm:col-span-2'}>
            <label className="block text-xs font-medium text-slate-700 mb-1">Official Vocational Course *</label>
            <select
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {formatTzs(c.feeTzs)}
                  {c.theoryFeeTzs !== undefined ? ` / Theory ${formatTzs(c.theoryFeeTzs)}` : ''}
                  {c.policeFeeTzs !== undefined ? ` / Police Cert ${formatTzs(c.policeFeeTzs)}` : ''} ({c.durationLabel})
                </option>
              ))}
            </select>
          </div>

          {hasDrivingOption && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Driving Option (Kipengele) *</label>
              <select
                value={drivingOption}
                onChange={(e) => setDrivingOption(e.target.value as DrivingOption)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="Theory and practical">
                  Theory and practical — {formatTzs(selectedCourse?.feeTzs ?? 330000)}
                </option>
                <option value="Theory only">
                  Theory only — {formatTzs(selectedCourse?.theoryFeeTzs ?? 250000)}
                </option>
                <option value="Police Certificate Update">
                  Kubadili Cheti / Mfumo wa Polisi — {formatTzs(selectedCourse?.policeFeeTzs ?? 200000)}
                </option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Course Fee (Auto-Retrieved)</label>
            <input
              type="text"
              readOnly
              value={selectedCourse ? formatTzs(computedCourseFeeTzs) : ''}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular font-semibold bg-slate-100 border border-slate-200 rounded-lg text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Enrollment Type *</label>
            <select
              value={enrollmentType}
              onChange={(e) => setEnrollmentType(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {ENROLLMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Multi-Select Driving Licence Classes (Only for driving courses) */}
        {isDrivingCourse ? (
          <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Driving Licence Classes {hasDrivingOption && drivingOption === 'Police Certificate Update' ? '(Optional)' : '(Select One or Multiple) *'}
                </h3>
                <p className="text-xs text-slate-600">
                  {hasDrivingOption && drivingOption === 'Police Certificate Update'
                    ? 'Optionally select the licence classes on the certificate being updated into the Police system.'
                    : 'Check all licence classes the student is training for (e.g. Class A and Class B together).'}
                </p>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-emerald-700">
                Selected: {drivingClasses.length > 0 ? drivingClasses.join(', ') : 'None'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {DRIVING_LICENCE_CLASSES.map((item) => {
                const checked = drivingClasses.includes(item.code);
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => toggleDrivingClass(item.code)}
                    aria-pressed={checked}
                    className={`p-3.5 rounded-lg border text-left transition-colors flex items-start gap-2.5 cursor-pointer ${
                      checked
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-sm font-bold">{item.label}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{item.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">
            Driving licence classes are not required for <span className="font-medium text-slate-700">{selectedCourse?.name}</span>.
          </div>
        )}

        {/* Student Photo Upload */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
            {photoUrl ? (
              <img src={photoUrl} alt="Student portrait" className="w-full h-full object-cover" />
            ) : (
              <span className="text-xs text-slate-400">No Photo</span>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Student Passport Photo (Optional)</label>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              {photoUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoUrl('')}
                  className="px-3 py-2 text-xs text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                >
                  Remove Photo
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">Automatically resized for secure Firestore storage.</p>
          </div>
        </div>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          {editingStudent && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-4 py-2.5 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving
              ? 'Saving Registration...'
              : editingStudent
              ? 'Save Student Updates'
              : 'Complete Student Registration'}
          </button>
        </div>
      </form>
    </div>
  );
}
