import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  DatabaseBackup,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  KeyRound,
  PenTool,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import {
  formatRoleLabel,
  getTanzaniaNowParts,
  isAdminOrManager,
  isSuperAdminUser,
  ROLE_DESCRIPTIONS,
} from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { db } from '../lib/firebase';
import {
  createFullSystemBackup,
  createStaffAccountByAdmin,
  DEFAULT_SHARED_STAFF_SLOTS,
  deleteStaffInvite,
  importStudentsFromSpreadsheet,
  logActivity,
  normalizeSharedProfiles,
  restoreSystemBackup,
  saveInstitutePortalSettings,
  triggerStaffPasswordReset,
  updateStaffMemberByAdmin,
  type BackupBundle,
  type ParsedSpreadsheetStudent,
} from '../services/firestoreService';
import type { SharedStaffSlot, StaffMember, StaffRole, StaffStatus } from '../types/institute';
import { compressLogoToDataUrl, exportWorkbookSheetsToExcel } from '../utils/exportUtils';
import { InstituteLogo, setCachedInstituteLogo } from './InstituteLogo';
import { loadSavedSignature, saveStaffSignature, SignaturePadModal, type SignatureEntry } from './SignaturePadModal';

const ALL_ROLES: StaffRole[] = ['SuperAdmin', 'Admin', 'Manager', 'Accountant', 'Registrar', 'Instructor'];

export function StaffManagementView({
  preselectedRole,
  onClearPreselectedRole,
}: {
  preselectedRole?: StaffRole | null;
  onClearPreselectedRole?: () => void;
} = {}) {
  const { staffProfile, accountProfile, activeSharedSlot, portalSettings, reloadPortalSettings } = useAuth();
  const { staffList, staffInvites, courses } = useData();

  const [showAdd, setShowAdd] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);

  const [mode, setMode] = useState<'email-password' | 'google-invite'>('email-password');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('Registrar');
  const [status, setStatus] = useState<StaffStatus>('Active');
  const [tempPassword, setTempPassword] = useState('');
  const [assignedCourses, setAssignedCourses] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sharedModeEnabled, setSharedModeEnabled] = useState<boolean>(portalSettings?.sharedModeEnabled ?? false);
  const [sharedCollegeEmail, setSharedCollegeEmail] = useState<string>(
    portalSettings?.sharedCollegeEmail || accountProfile?.email || staffProfile?.email || ''
  );
  const [sharedProfiles, setSharedProfiles] = useState<SharedStaffSlot[]>(
    normalizeSharedProfiles(portalSettings?.sharedProfiles)
  );
  const [logoDataUrl, setLogoDataUrl] = useState<string>(portalSettings?.logoDataUrl || '');
  const [savingPortal, setSavingPortal] = useState(false);

  useEffect(() => {
    if (portalSettings) {
      setSharedModeEnabled(Boolean(portalSettings.sharedModeEnabled));
      setSharedCollegeEmail(portalSettings.sharedCollegeEmail || accountProfile?.email || '');
      setLogoDataUrl(portalSettings.logoDataUrl || '');
      setSharedProfiles(normalizeSharedProfiles(portalSettings.sharedProfiles));
    }
  }, [portalSettings, accountProfile?.email]);

  useEffect(() => {
    if (preselectedRole) {
      setEditingStaff(null);
      setRole(preselectedRole);
      setShowAdd(true);
      onClearPreselectedRole?.();
    }
  }, [preselectedRole, onClearPreselectedRole]);

  const isSuperAdmin = isSuperAdminUser(staffProfile?.role, accountProfile?.email, Boolean(activeSharedSlot));
  const canManageStaff = Boolean(staffProfile && (isSuperAdmin || staffProfile.role === 'Admin'));
  if (!canManageStaff || !staffProfile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-red-700">
        Access Denied: Sehemu hii inasimamiwa na <strong>Super Admin / Admin</strong> pekee ili kusimamia wafanyakazi.
      </div>
    );
  }

  const handleSlotChange = (index: number, patch: Partial<SharedStaffSlot>) => {
    setSharedProfiles((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      const compressed = await compressLogoToDataUrl(file, 256);
      setLogoDataUrl(compressed);
      setMessage('Logo imewekwa tayari. Bofya "Save Institute & Shared Email Settings" ili kusambaza kwenye vifaa vyote.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kupakia picha ya logo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSavePortalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingPortal(true);
    try {
      await saveInstitutePortalSettings(
        {
          sharedModeEnabled,
          sharedCollegeEmail,
          sharedProfiles,
          logoDataUrl,
          phone: accountProfile?.phone || staffProfile.phone,
        },
        staffProfile
      );
      setCachedInstituteLogo(logoDataUrl || null);
      await reloadPortalSettings();
      setMessage(
        sharedModeEnabled
          ? `Shared College Email Portal & Official Logo saved for ${sharedCollegeEmail}. Unified Super Admin / Manager and staff roles can sign in from any phone or computer.`
          : 'Institute logo & portal settings saved. Individual staff login mode active.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shared college email settings.');
    } finally {
      setSavingPortal(false);
    }
  };

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPhone('');
    setRole('Registrar');
    setStatus('Active');
    setTempPassword('');
    setAssignedCourses([]);
    setEditingStaff(null);
  };

  const openEdit = (member: StaffMember) => {
    setEditingStaff(member);
    setFullName(member.fullName);
    setEmail(member.email);
    setPhone(member.phone);
    setRole(member.role);
    setStatus(member.status);
    setAssignedCourses(member.assignedCourses || []);
    setShowAdd(false);
    setError(null);
    setMessage(null);
  };

  const toggleCourseAssign = (courseId: string) => {
    setAssignedCourses((prev) => (prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const res = await createStaffAccountByAdmin(
        {
          mode,
          fullName,
          email,
          phone,
          role,
          status,
          assignedCourses,
          temporaryPassword: tempPassword,
          sendVerification: true,
        },
        staffProfile
      );
      setMessage(res.message);
      resetForm();
      setShowAdd(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    if (editingStaff.uid === staffProfile.uid && status !== 'Active') {
      setError('You cannot deactivate your own active Administrator account.');
      return;
    }
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      await updateStaffMemberByAdmin(
        editingStaff,
        { fullName, phone, role, status, assignedCourses },
        staffProfile
      );
      setMessage(`Updated ${fullName} (${role} · ${status}).`);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReset = async (targetEmail: string) => {
    setError(null);
    setMessage(null);
    try {
      await triggerStaffPasswordReset(targetEmail, staffProfile);
      setMessage(`Password reset email sent to ${targetEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send password reset email.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Staff Accounts &amp; Role Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Super Admin governance: manage Admin &amp; staff roles, activate/deactivate access, and reset forgotten passwords
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleSendReset(accountProfile?.email || staffProfile.email)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Reset My Admin Password
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowAdd((v) => !v);
              setError(null);
              setMessage(null);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {showAdd ? 'Close Add Staff Form' : 'Add New Staff Account'}
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900">{message}</div>
      )}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
      )}

      {/* Shared College Email Portal (Email Moja ya Chuo kwa Wote) */}
      <form onSubmit={handleSavePortalSettings} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#820d14]" />
              Shared College Email Login (Email Moja ya Chuo kwa Wote)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ruhusu management wote 6 (Super Admin, Admin, Manager, Accountant, Registrar, Instructor) kuingia kutoka simu au kompyuta yoyote kwa kutumia email moja ya chuo, kisha kila mmoja achague sehemu yake.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={sharedModeEnabled}
              onChange={(e) => setSharedModeEnabled(e.target.checked)}
              className="rounded border-slate-300"
            />
            Enable Shared Login Mode
          </label>
        </div>

        {/* Official Institute Logo Upload (Synced Across All Devices) */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <InstituteLogo
              srcOverride={logoDataUrl || undefined}
              alt="Official Institute Logo Preview"
              className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div>
              <div className="text-xs font-bold text-slate-900">
                Official Institute Logo / Logo Halisi ya Chuo
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pakia picha halisi ya logo ya Future World Vocational Institute (PNG/JPG). Itaonekana kwenye mfumo, risiti, na PDF kwenye simu na kompyuta zote.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload Official Logo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoFileUpload} className="hidden" />
            </label>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => setLogoDataUrl('')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-600 bg-white rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Use Default FWVI Badge
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Official College Login Email (Email ya Chuo) *
            </label>
            <input
              type="email"
              required={sharedModeEnabled}
              value={sharedCollegeEmail}
              onChange={(e) => setSharedCollegeEmail(e.target.value)}
              placeholder="e.g. info@futureworld.ac.tz or admin email"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Account hii lazima iwe Active Admin hapa chini (kama account yako ya sasa au Admin account ya chuo).
            </p>
          </div>
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 leading-relaxed">
            <strong>Mpangilio wa Management 6:</strong> Juu kabisa ni <strong>Super Admin</strong> (msimamizi mkuu), akifuatiwa na <strong>Admin</strong> (chini ya Super Admin, ana uwezo wa kufuta wanafunzi), kisha <strong>Manager</strong>, <strong>Accountant</strong>, <strong>Registrar</strong>, na <strong>Instructor</strong>.
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Role / Sehemu</th>
                <th className="px-3 py-2.5">Staff / Profile Name</th>
                <th className="px-3 py-2.5">Access PIN / Code (Optional)</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sharedProfiles.map((slot, idx) => (
                <tr key={slot.id}>
                  <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                    {slot.role === 'SuperAdmin'
                      ? '1. Super Admin (Juu)'
                      : slot.role === 'Admin'
                      ? '2. Admin (Chini ya Super Admin)'
                      : slot.role}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      required
                      value={slot.fullName}
                      onChange={(e) => handleSlotChange(idx, { fullName: e.target.value })}
                      className="w-full min-w-[160px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={slot.pinCode}
                      onChange={(e) => handleSlotChange(idx, { pinCode: e.target.value })}
                      placeholder={
                        slot.role === 'SuperAdmin'
                          ? 'Super Admin PIN (optional)'
                          : slot.role === 'Admin'
                          ? 'Admin PIN (optional)'
                          : 'PIN (optional)'
                      }
                      className="w-full min-w-[140px] px-2.5 py-1.5 font-mono-tabular bg-white border border-slate-300 rounded-md text-xs"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={slot.status}
                      onChange={(e) => handleSlotChange(idx, { status: e.target.value as 'Active' | 'Inactive' })}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-2">
          <button
            type="button"
            onClick={() => setSharedProfiles(DEFAULT_SHARED_STAFF_SLOTS)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset All 6 Management Roles
          </button>
          <button
            type="submit"
            disabled={savingPortal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingPortal ? 'Saving Settings...' : 'Save Shared College Email Settings'}
          </button>
        </div>
      </form>

      {/* Add Staff Form */}
      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Provision New Staff Account</h2>
            <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('email-password')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  mode === 'email-password' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Email &amp; Password
              </button>
              <button
                type="button"
                onClick={() => setMode('google-invite')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  mode === 'google-invite' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Pre-Authorize Google Sign-In
              </button>
            </div>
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
                placeholder="Staff full name"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@institute.ac.tz"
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
                placeholder="+255 7XX XXX XXX"
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {formatRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account Status *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StaffStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            {mode === 'email-password' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Temporary Password (min 8) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Initial password"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <span className="font-semibold text-slate-900">{role} Permissions:</span> {ROLE_DESCRIPTIONS[role]}
          </p>

          {role === 'Instructor' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">Assigned Courses (Instructor)</label>
              <div className="flex flex-wrap gap-2">
                {courses.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCourseAssign(c.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      assignedCourses.includes(c.id)
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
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
              {saving ? 'Provisioning...' : mode === 'email-password' ? 'Create Staff Account' : 'Save Google Pre-Authorization'}
            </button>
          </div>
        </form>
      )}

      {/* Edit Staff Form */}
      {editingStaff && (
        <form onSubmit={handleUpdate} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Edit Staff Member · {editingStaff.email}</h2>
            <button
              type="button"
              onClick={() => setEditingStaff(null)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {formatRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StaffStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Suspended">Suspended</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingStaff(null)}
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
              {saving ? 'Saving...' : 'Save Staff Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Active Staff Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <UserCog className="w-4 h-4 text-slate-600" />
          <h2 className="text-sm font-bold text-slate-900">Provisioned Staff Accounts ({staffList.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Staff Name</th>
                <th className="px-4 py-3">Email &amp; Phone</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Sign-In</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffList.map((member) => (
                <tr key={member.uid} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium text-slate-900">{member.fullName}</td>
                  <td className="px-4 py-3">
                    <div className="text-slate-800">{member.email}</div>
                    <div className="text-xs font-mono-tabular text-slate-500">{member.phone || '—'}</div>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{formatRoleLabel(member.role)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-semibold ${
                        member.status === 'Active'
                          ? 'text-emerald-700'
                          : member.status === 'Inactive'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {member.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono-tabular text-slate-500">{member.lastLoginAt || 'Never'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(member)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        title="Edit role / status"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendReset(member.email)}
                        className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                        title="Send password reset email"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Google Pre-Authorizations */}
      {staffInvites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Google Sign-In Pre-Authorizations ({staffInvites.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Staff Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3 text-right">Revoke</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staffInvites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{inv.fullName}</td>
                    <td className="px-4 py-3 text-slate-700">{inv.email}</td>
                    <td className="px-4 py-3 text-slate-700">{formatRoleLabel(inv.role)}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                      {inv.claimed ? 'Claimed & Linked' : `Pending (${inv.status})`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!inv.claimed && (
                        <button
                          type="button"
                          onClick={() => deleteStaffInvite(inv.id, inv.email, staffProfile)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                          title="Revoke pre-authorization"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityLogsView() {
  const { activityLogs } = useData();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (category !== 'all' && log.category !== category) return false;
      if (q && !`${log.action} ${log.details} ${log.actorName} ${log.actorRole}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activityLogs, search, category]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-slate-700" />
            Activity &amp; Audit Logs
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Immutable audit trail of staff logins, registrations, payments, attendance, and administrative changes
          </p>
        </div>
        <span className="text-xs font-mono-tabular text-slate-600">{filtered.length} entries</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, action, or details..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Categories</option>
          <option value="auth">Authentication</option>
          <option value="student">Student Registration</option>
          <option value="payment">Payments &amp; Receipts</option>
          <option value="attendance">Attendance</option>
          <option value="course">Courses</option>
          <option value="outreach">Outreach Program</option>
          <option value="staff">Staff Management</option>
          <option value="backup">Backup &amp; Restore</option>
          <option value="system">System</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No activity logs match your filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Timestamp (EAT)</th>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {log.timestampIso}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{log.actorName}</div>
                      <div className="text-xs text-slate-500">{log.actorRole}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 capitalize">{log.category}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-md">{log.details}</td>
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

export function BackupRestoreView() {
  const { staffProfile } = useAuth();
  const { backups, courses, students, outreachStudents, payments, attendance } = useData();

  const [exporting, setExporting] = useState(false);
  const [parsedBackup, setParsedBackup] = useState<BackupBundle | null>(null);
  const [parsedExcelRows, setParsedExcelRows] = useState<ParsedSpreadsheetStudent[] | null>(null);
  const [excelFileName, setExcelFileName] = useState<string>('');
  const [restoreMode, setRestoreMode] = useState<'missing-only' | 'upsert'>('missing-only');
  const [confirmWord, setConfirmWord] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!staffProfile || !isAdminOrManager(staffProfile.role)) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-red-700">
        Access Denied: Only Administrators / Managers can perform Data Backup and Restore.
      </div>
    );
  }

  const handleDownloadJsonBackup = async () => {
    setExporting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const bundle = await createFullSystemBackup(staffProfile);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const tz = getTanzaniaNowParts();
      a.href = url;
      a.download = `FWVI_Full_Backup_${tz.dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(`Backup succeeded: exported ${Object.values(bundle.metadata.counts).reduce((a, b) => a + b, 0)} Firestore records.`);
    } catch (err) {
      setErrorMsg(`Backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadExcelWorkbook = () => {
    const tz = getTanzaniaNowParts();
    exportWorkbookSheetsToExcel(
      [
        { name: 'Courses', rows: courses.map((c) => ({ Code: c.code, Name: c.name, FeeTZS: c.feeTzs, Duration: c.durationLabel, Status: c.status })) },
        {
          name: 'Students',
          rows: students.map((s) => ({
            RegNo: s.registrationNumber,
            Date: s.registrationDate,
            FullName: s.fullName,
            Phone: s.phone,
            Course: s.courseName,
            DrivingOption: s.drivingOption || '',
            FeeTZS: s.courseFeeTzs,
            DrivingClasses: s.drivingClasses.join(', '),
            Status: s.status,
          })),
        },
        {
          name: 'Outreach',
          rows: outreachStudents.map((o) => ({
            RegNo: o.registrationNumber,
            Date: o.registrationDate,
            FullName: o.fullName,
            Phone: o.phone,
            TrainingLocation: o.trainingLocation || '',
            TrainingInstructor: o.trainingInstructor || '',
            Option: o.programOption,
            FeeTZS: o.feeTzs,
            Status: o.status,
          })),
        },
        {
          name: 'Payments',
          rows: payments.map((p) => ({
            ReceiptNo: p.receiptNumber,
            Date: p.paymentDate,
            Student: p.studentName,
            RegNo: p.registrationNumber,
            Course: p.courseOrProgram,
            AmountTZS: p.amountPaidTzs,
            DiscountTZS: p.discountTzs ?? 0,
            Method: p.paymentMethod,
            Notes: p.notes || '',
          })),
        },
        {
          name: 'Attendance',
          rows: attendance.map((a) => ({
            Date: a.date,
            RegNo: a.registrationNumber,
            Student: a.studentName,
            Course: a.courseName,
            Status: a.status,
          })),
        },
      ],
      `FWVI_Workbook_Backup_${tz.dateStr}.xlsx`
    );
    setStatusMsg('Excel workbook backup downloaded.');
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupBundle;
      if (!parsed.metadata || !parsed.collections || !Array.isArray(parsed.collections.students)) {
        throw new Error('Invalid Future World Vocational Institute backup JSON structure.');
      }
      setParsedBackup(parsed);
      setParsedExcelRows(null);
      setConfirmWord('');
    } catch (err) {
      setParsedBackup(null);
      setErrorMsg(err instanceof Error ? err.message : 'Could not parse backup JSON file.');
    }
  };

  const handleSelectExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName =
        wb.SheetNames.find((n) => n.toLowerCase().includes('student')) || wb.SheetNames[0];
      const sheet = wb.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      const mapped: ParsedSpreadsheetStudent[] = rawRows
        .map((row) => {
          const norm: Record<string, unknown> = {};
          Object.entries(row).forEach(([k, v]) => {
            norm[k.toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
          });
          const fullName = String(
            norm.fullname || norm.studentname || norm.name || norm.jinakamili || norm.jina || ''
          ).trim();
          const phone = String(
            norm.phone || norm.phonenumber || norm.simu || norm.nambayasimu || norm.mobile || ''
          ).trim();
          return {
            registrationNumber: String(
              norm.regno || norm.registrationnumber || norm.regnumber || norm.fw || ''
            ).trim(),
            registrationDate: String(
              norm.date || norm.registrationdate || norm.regdate || norm.tarehe || ''
            ).trim(),
            fullName,
            phone,
            email: String(norm.email || '').trim(),
            gender: String(norm.gender || norm.sex || norm.jinsia || '').trim(),
            address: String(norm.address || norm.makazi || norm.location || '').trim(),
            educationLevel: String(norm.educationlevel || norm.education || norm.elimu || '').trim(),
            courseName: String(norm.course || norm.coursename || norm.kozi || '').trim(),
            drivingOption: String(norm.drivingoption || norm.option || '').trim(),
            drivingClasses: String(norm.drivingclasses || norm.classes || norm.class || '').trim(),
            feeTzs: Number(norm.feetzs || norm.coursefeetzs || norm.fee || norm.ada || 0) || undefined,
            status: String(norm.status || '').trim(),
          };
        })
        .filter((r) => r.fullName.length >= 2);

      if (mapped.length === 0) {
        throw new Error('No valid student rows found in spreadsheet. Ensure columns include FullName (or Name) and Course.');
      }

      setParsedExcelRows(mapped);
      setExcelFileName(file.name);
      setParsedBackup(null);
      setConfirmWord('');
    } catch (err) {
      setParsedExcelRows(null);
      setErrorMsg(err instanceof Error ? err.message : 'Could not parse Excel/CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRestore = async () => {
    if (confirmWord.trim().toUpperCase() !== 'RESTORE') return;
    setRestoring(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (parsedBackup) {
        const result = await restoreSystemBackup(parsedBackup, restoreMode, staffProfile);
        setStatusMsg(`Restore succeeded: restored ${result.restored} records, skipped ${result.skipped} existing records.`);
        setParsedBackup(null);
        setConfirmWord('');
      } else if (parsedExcelRows && parsedExcelRows.length > 0) {
        const result = await importStudentsFromSpreadsheet(parsedExcelRows, staffProfile);
        setStatusMsg(`Spreadsheet import complete: imported ${result.imported} students (${result.skipped} skipped/duplicates).`);
        setParsedExcelRows(null);
        setConfirmWord('');
      }
    } catch (err) {
      setErrorMsg(`Restore failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <DatabaseBackup className="w-5 h-5 text-slate-700" />
          Data Backup &amp; Safe Restore
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Export full Firestore database backups and safely restore missing records without deleting live data
        </p>
      </div>

      {statusMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900">{statusMsg}</div>
      )}
      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Create Backup */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">1. Create &amp; Download Backup</h2>
          <p className="text-sm text-slate-600">
            Reads live collections (courses, students, outreach, payments, receipts, attendance, counters, staff, activity logs) directly from Firestore and downloads a complete backup file.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadJsonBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Exporting Firestore...' : 'Download Full JSON Backup'}
            </button>
            <button
              type="button"
              onClick={handleDownloadExcelWorkbook}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Multi-Sheet Excel
            </button>
          </div>
        </div>

        {/* Safe Restore */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">2. Safe Backup Restoration &amp; Student Import</h2>
          <p className="text-sm text-slate-600">
            Upload a previously exported JSON backup file OR an Excel/CSV student list exported from an earlier link. Default Safe Mode adds only missing documents and never overwrites or deletes existing live records.
          </p>

          <div className="flex flex-wrap gap-2.5">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              Select JSON Backup File
              <input type="file" accept="application/json,.json" onChange={handleSelectBackupFile} className="hidden" />
            </label>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 border border-emerald-600 bg-emerald-50 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100 cursor-pointer">
              <FileSpreadsheet className="w-4 h-4" />
              Import Students from Excel / CSV
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSelectExcelFile} className="hidden" />
            </label>
          </div>

          {parsedBackup && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3 text-xs">
              <div className="font-semibold text-slate-900">
                Backup Validated · Exported {parsedBackup.metadata.exportedAt} by {parsedBackup.metadata.exportedBy}
              </div>
              <div className="text-slate-600">
                Students: {parsedBackup.collections.students?.length ?? 0} · Outreach:{' '}
                {parsedBackup.collections.outreach_students?.length ?? 0} · Payments:{' '}
                {parsedBackup.collections.payments?.length ?? 0} · Attendance:{' '}
                {parsedBackup.collections.attendance?.length ?? 0}
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Restore Mode</label>
                <select
                  value={restoreMode}
                  onChange={(e) => setRestoreMode(e.target.value as 'missing-only' | 'upsert')}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                >
                  <option value="missing-only">Safe Mode: Restore Missing Records Only (Preserve All Live Records)</option>
                  <option value="upsert">Merge &amp; Update Matching IDs + Add Missing</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Type RESTORE to confirm</label>
                <input
                  type="text"
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="RESTORE"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                />
              </div>

              <button
                type="button"
                disabled={restoring || confirmWord.trim().toUpperCase() !== 'RESTORE'}
                onClick={handleRestore}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {restoring ? 'Restoring...' : 'Execute Safe Restore'}
              </button>
            </div>
          )}

          {parsedExcelRows && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3 text-xs">
              <div className="font-semibold text-emerald-950">
                Spreadsheet Ready ({excelFileName}) · {parsedExcelRows.length} students detected
              </div>
              <div className="text-emerald-900">
                Sample: {parsedExcelRows.slice(0, 3).map((r) => r.fullName).join(', ')}
                {parsedExcelRows.length > 3 ? ` (+${parsedExcelRows.length - 3} more)` : ''}
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Type RESTORE to confirm import</label>
                <input
                  type="text"
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="RESTORE"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                />
              </div>
              <button
                type="button"
                disabled={restoring || confirmWord.trim().toUpperCase() !== 'RESTORE'}
                onClick={handleRestore}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {restoring ? 'Importing Students...' : `Import ${parsedExcelRows.length} Students`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Backup Audit History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">Backup History ({backups.length})</h2>
        </div>
        {backups.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">No backups recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Backup ID</th>
                  <th className="px-4 py-3">Created By</th>
                  <th className="px-4 py-3 text-right">Records</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-900">{b.id}</td>
                    <td className="px-4 py-3 text-slate-700">{b.createdByName}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{b.recordCount}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{b.summary}</td>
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

export function ProfileView() {
  const { staffProfile, sendPasswordReset, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(staffProfile?.fullName || '');
  const [phone, setPhone] = useState(staffProfile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const sigStorageKey = staffProfile ? `${staffProfile.uid}_${staffProfile.role}` : '';
  const [savedSignature, setSavedSignature] = useState<SignatureEntry | null>(() =>
    sigStorageKey ? loadSavedSignature(sigStorageKey) : null
  );
  const [signOpen, setSignOpen] = useState(false);

  if (!staffProfile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await updateDoc(doc(db, 'staff', staffProfile.uid), {
        fullName: fullName.trim(),
        phone: phone.trim(),
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        action: 'Updated Own Profile',
        category: 'staff',
        details: `${fullName.trim()} updated profile contact details.`,
        targetId: staffProfile.uid,
        actorUid: staffProfile.uid,
        actorName: fullName.trim(),
        actorRole: staffProfile.role,
      });
      await refreshProfile();
      setMsg('Profile updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    await sendPasswordReset(staffProfile.email);
    setMsg(`Password reset link sent to ${staffProfile.email}.`);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h1 className="text-xl font-bold text-slate-900">My Staff Profile</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Role: <span className="font-semibold text-slate-800">{formatRoleLabel(staffProfile.role)}</span> · Status:{' '}
          <span className="font-semibold text-emerald-700">{staffProfile.status}</span>
        </p>
        <p className="text-xs text-slate-600 mt-2">{ROLE_DESCRIPTIONS[staffProfile.role]}</p>
      </div>

      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Staff Email</label>
          <input
            type="text"
            readOnly
            value={staffProfile.email}
            className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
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
          <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg"
          />
        </div>

        {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}

        <div className="flex flex-wrap justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Send Password Reset Email
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Digital Signature Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">My Official Signature (Saini Yangu)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chora saini yako kwa kidole kwenye simu au mouse kwenye kompyuta itumike kiotomatiki kwenye list, ripoti, na risiti.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSignOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            {savedSignature ? 'Update Signature' : 'Draw Signature / Weka Saini'}
          </button>
        </div>

        {savedSignature ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={savedSignature.dataUrl}
                alt="My saved signature"
                className="h-14 max-w-[200px] bg-white border border-slate-200 rounded px-2 py-1 object-contain"
              />
              <div className="text-xs">
                <div className="font-semibold text-slate-900">{savedSignature.signerName}</div>
                <div className="text-slate-600">{savedSignature.signerTitle}</div>
                <div className="text-slate-400">Saved: {savedSignature.signedAt}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                saveStaffSignature(sigStorageKey, null);
                setSavedSignature(null);
              }}
              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
            >
              Remove Saved Signature
            </button>
          </div>
        ) : (
          <div className="p-4 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
            No signature saved on this device yet. Click &quot;Draw Signature / Weka Saini&quot; to sign with touch or mouse.
          </div>
        )}
      </div>

      {signOpen && (
        <SignaturePadModal
          title="Save My Signature / Hifadhi Saini Yangu"
          defaultName={staffProfile.fullName}
          defaultTitle={staffProfile.role}
          initialSlot="preparedBy"
          allowSlotSwitch={false}
          storageKey={sigStorageKey}
          onSave={(_, entry) => setSavedSignature(entry)}
          onClose={() => setSignOpen(false)}
        />
      )}
    </div>
  );
}
