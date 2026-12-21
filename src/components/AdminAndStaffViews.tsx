import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  DatabaseBackup,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  PenTool,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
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
import { checkFirebaseAuthorizedHost, db, isBuiltinFirebaseHost } from '../lib/firebase';
import {
  applyCommonPasswordToRegularStaff,
  createFullSystemBackup,
  createStaffAccountByAdmin,
  deleteStaffInvite,
  deleteStaffMemberByAdmin,
  importStudentsFromSpreadsheet,
  logActivity,
  normalizeSharedProfiles,
  resetStaffPasswordBySuperAdmin,
  restoreSystemBackup,
  saveInstitutePortalSettings,
  setOrRotateSharedPassword,
  updateStaffMemberByAdmin,
  type BackupBundle,
  type ParsedSpreadsheetStudent,
} from '../services/firestoreService';
import type { StaffMember, StaffRole, StaffStatus } from '../types/institute';
import { compressLogoToDataUrl, exportWorkbookSheetsToExcel } from '../utils/exportUtils';
import { InstituteLogo, setCachedInstituteLogo } from './InstituteLogo';
import { loadSavedSignature, saveStaffSignature, SignaturePadModal, type SignatureEntry } from './SignaturePadModal';

const ALL_ROLES: StaffRole[] = ['SuperAdmin', 'Admin', 'Manager', 'Accountant', 'Registrar', 'Instructor'];

export function StaffManagementView({
  preselectedRole,
  onClearPreselectedRole,
  onNavigateToDashboard,
}: {
  preselectedRole?: StaffRole | null;
  onClearPreselectedRole?: () => void;
  onNavigateToDashboard?: () => void;
} = {}) {
  const {
    firebaseUser,
    staffProfile,
    accountProfile,
    portalSettings,
    sharedGateMeta,
    changeOwnPassword,
    reloadSharedGateMeta,
    reloadPortalSettings,
  } = useAuth();
  const hasPasswordProvider = Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'password'));
  const hasGoogleProvider = Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'google.com'));
  const [hostAuthorizedForGoogle, setHostAuthorizedForGoogle] = useState<boolean>(() =>
    isBuiltinFirebaseHost()
  );
  useEffect(() => {
    let active = true;
    checkFirebaseAuthorizedHost()
      .then((authorized) => {
        if (active) setHostAuthorizedForGoogle(authorized);
      })
      .catch(() => {
        if (active) setHostAuthorizedForGoogle(isBuiltinFirebaseHost());
      });
    return () => {
      active = false;
    };
  }, []);
  const canGoogleReauth = hasGoogleProvider && hostAuthorizedForGoogle;
  const { staffList, staffInvites, courses } = useData();

  const [showAdd, setShowAdd] = useState(false);
  const [showOwnPwd, setShowOwnPwd] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [resettingStaff, setResettingStaff] = useState<StaffMember | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const [staffIdInput, setStaffIdInput] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('Registrar');
  const [status, setStatus] = useState<StaffStatus>('Active');
  const [personalPassword, setPersonalPassword] = useState('');
  const [showPersonalPassword, setShowPersonalPassword] = useState(false);
  const [assignedCourses, setAssignedCourses] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Own personal password change state
  const [ownCurrentPwd, setOwnCurrentPwd] = useState('');
  const [ownNewPwd, setOwnNewPwd] = useState('');
  const [ownConfirmPwd, setOwnConfirmPwd] = useState('');
  const [showOwnNewPwd, setShowOwnNewPwd] = useState(false);
  const [savingOwnPwd, setSavingOwnPwd] = useState(false);

  // Super Admin Shared Password state
  const [newSharedPassword, setNewSharedPassword] = useState('');
  const [confirmSharedPassword, setConfirmSharedPassword] = useState('');
  const [showSharedPwd, setShowSharedPwd] = useState(false);
  const [savingSharedPwd, setSavingSharedPwd] = useState(false);

  // Common Password for all regular staff (excluding SuperAdmin & Admin)
  const [commonStaffPwd, setCommonStaffPwd] = useState('');
  const [confirmCommonStaffPwd, setConfirmCommonStaffPwd] = useState('');
  const [showCommonStaffPwd, setShowCommonStaffPwd] = useState(false);
  const [savingCommonStaffPwd, setSavingCommonStaffPwd] = useState(false);
  const [commonStaffProgress, setCommonStaffProgress] = useState<string | null>(null);
  const [sessionCommonStaffPwd, setSessionCommonStaffPwd] = useState('');

  // Super Admin reset staff personal password state
  const [resetStaffPassword, setResetStaffPassword] = useState('');
  const [confirmResetStaffPassword, setConfirmResetStaffPassword] = useState('');
  const [savingResetStaff, setSavingResetStaff] = useState(false);

  // Official Logo settings
  const [logoDataUrl, setLogoDataUrl] = useState<string>(portalSettings?.logoDataUrl || '');
  const [savingPortal, setSavingPortal] = useState(false);

  useEffect(() => {
    if (portalSettings) {
      setLogoDataUrl(portalSettings.logoDataUrl || '');
    }
  }, [portalSettings]);

  const isSuperAdmin = isSuperAdminUser(staffProfile?.role, accountProfile?.email, false);
  const assignableRoles = useMemo(
    () => (isSuperAdmin ? ALL_ROLES : ALL_ROLES.filter((r) => r !== 'SuperAdmin')),
    [isSuperAdmin]
  );
  const regularStaffCount = useMemo(
    () => staffList.filter((m) => m.role !== 'SuperAdmin' && m.role !== 'Admin' && m.uid !== staffProfile?.uid).length,
    [staffList, staffProfile?.uid]
  );
  const protectedAdminCount = useMemo(
    () => staffList.filter((m) => m.role === 'SuperAdmin' || m.role === 'Admin').length,
    [staffList]
  );

  useEffect(() => {
    if (preselectedRole) {
      setEditingStaff(null);
      setResettingStaff(null);
      setRole(!isSuperAdmin && preselectedRole === 'SuperAdmin' ? 'Admin' : preselectedRole);
      setShowAdd(true);
      onClearPreselectedRole?.();
    }
  }, [preselectedRole, onClearPreselectedRole, isSuperAdmin]);

  const canManageStaff = Boolean(staffProfile && (isSuperAdmin || staffProfile.role === 'Admin'));
  if (!canManageStaff || !staffProfile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-red-700">
        Access Denied: Sehemu hii inasimamiwa na <strong>Super Admin / Admin</strong> pekee ili kusimamia wafanyakazi.
      </div>
    );
  }

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      const compressed = await compressLogoToDataUrl(file, 256);
      setLogoDataUrl(compressed);
      setMessage('Logo imewekwa tayari. Bofya "Save Official Institute Logo" ili kusambaza kwenye vifaa vyote.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kupakia picha ya logo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveLogoSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingPortal(true);
    try {
      await saveInstitutePortalSettings(
        {
          sharedModeEnabled: false,
          sharedCollegeEmail: portalSettings?.sharedCollegeEmail || '',
          sharedProfiles: normalizeSharedProfiles(portalSettings?.sharedProfiles),
          logoDataUrl,
          phone: accountProfile?.phone || staffProfile.phone,
        },
        staffProfile
      );
      setCachedInstituteLogo(logoDataUrl || null);
      await reloadPortalSettings();
      setMessage('Official Institute Logo imehifadhiwa na kusambazwa kwenye vifaa vyote.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kuhifadhi logo ya chuo.');
    } finally {
      setSavingPortal(false);
    }
  };

  const handleSaveSharedPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!isSuperAdmin) {
      setError('Ni Super Admin pekee anayeweza kubadilisha Shared Password.');
      return;
    }
    if (newSharedPassword.length < 8) {
      setError('Shared Password lazima iwe na angalau herufi 8.');
      return;
    }
    if (newSharedPassword !== confirmSharedPassword) {
      setError('Shared Password na uthibitisho wake hazilingani.');
      return;
    }

    setSavingSharedPwd(true);
    try {
      const { gateVersion } = await setOrRotateSharedPassword({
        newSharedPassword,
        actor: staffProfile,
      });
      await reloadSharedGateMeta();
      setNewSharedPassword('');
      setConfirmSharedPassword('');
      setMessage(
        `Shared Password ya chuo imebadilishwa (Toleo #${gateVersion}). Password ya zamani haiwezi kutumika tena na staff wote watahitajika kuingiza Shared Password mpya.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kubadilisha Shared Password.');
    } finally {
      setSavingSharedPwd(false);
    }
  };

  const handleSaveCommonStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!isSuperAdmin) {
      setError('Ni Super Admin pekee anayeweza kuweka Common Staff Password.');
      return;
    }
    if (commonStaffPwd.length < 8) {
      setError('Common Staff Password lazima iwe na angalau herufi 8.');
      return;
    }
    if (commonStaffPwd !== confirmCommonStaffPwd) {
      setError('Common Staff Password na uthibitisho wake hazilingani.');
      return;
    }

    setSessionCommonStaffPwd(commonStaffPwd);

    if (regularStaffCount === 0) {
      setCommonStaffPwd('');
      setConfirmCommonStaffPwd('');
      setMessage(
        'Common Staff Password imehifadhiwa kwa staff wapya watakaoongezwa (bado hakuna Manager, Accountant, Registrar, au Instructor aliyesajiliwa). Super Admin na Admin hawajabadilishwa.'
      );
      return;
    }

    setSavingCommonStaffPwd(true);
    setCommonStaffProgress(`Inaanza (0/${regularStaffCount})...`);
    try {
      const res = await applyCommonPasswordToRegularStaff({
        commonPassword: commonStaffPwd,
        staffMembers: staffList,
        actor: staffProfile,
        onProgress: (completed, total, staffName) => {
          setCommonStaffProgress(`Inasasisha (${completed}/${total}): ${staffName}`);
        },
      });
      setCommonStaffPwd('');
      setConfirmCommonStaffPwd('');
      if (res.failed.length === 0) {
        setMessage(
          `Common Staff Password imewashwa kwa staff ${res.updatedCount} (Manager, Accountant, Registrar, Instructor). Akaunti ${res.skippedAdmins} za Super Admin & Admin zimebaki na password zake binafsi.`
        );
      } else {
        setMessage(
          `Staff ${res.updatedCount} wamesasishwa; ${res.failed.length} walishindwa (${res.failed.map((f) => f.name).join(', ')}).`
        );
        setError(res.failed.map((f) => `${f.name}: ${f.reason}`).join(' | '));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kuweka Common Staff Password.');
    } finally {
      setSavingCommonStaffPwd(false);
      setCommonStaffProgress(null);
    }
  };

  const resetForm = () => {
    setStaffIdInput('');
    setFullName('');
    setPhone('');
    setRole('Registrar');
    setStatus('Active');
    setPersonalPassword('');
    setAssignedCourses([]);
    setEditingStaff(null);
  };

  const openEdit = (member: StaffMember) => {
    if (!isSuperAdmin && member.role === 'SuperAdmin') {
      setError('Ni Super Admin pekee anayeweza kuhariri akaunti ya Super Admin.');
      return;
    }
    setResettingStaff(null);
    setEditingStaff(member);
    setStaffIdInput(member.staffId || '');
    setFullName(member.fullName);
    setPhone(member.phone);
    setRole(member.role);
    setStatus(member.status);
    setAssignedCourses(member.assignedCourses || []);
    setShowAdd(false);
    setError(null);
    setMessage(null);
  };

  const openResetPassword = (member: StaffMember) => {
    if (!isSuperAdmin) {
      setError('Ni Super Admin pekee anayeweza kurekebisha password za staff.');
      return;
    }
    if (member.uid === staffProfile.uid) {
      setError('Kubadilisha password yako mwenyewe, nenda kwenye My Staff Profile > Change My Password.');
      return;
    }
    setEditingStaff(null);
    setShowAdd(false);
    setResettingStaff(member);
    setResetStaffPassword('');
    setConfirmResetStaffPassword('');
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
    if (!isSuperAdmin && role === 'SuperAdmin') {
      setError('Ni Super Admin pekee anayeweza kuunda akaunti ya Super Admin.');
      return;
    }
    setSaving(true);
    try {
      const res = await createStaffAccountByAdmin(
        {
          staffId: staffIdInput,
          fullName,
          phone,
          role,
          status,
          assignedCourses,
          personalPassword,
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
      setError('Huwezi kuzima akaunti yako mwenyewe ukiwa umeingia.');
      return;
    }
    if (!isSuperAdmin && (editingStaff.role === 'SuperAdmin' || role === 'SuperAdmin')) {
      setError('Ni Super Admin pekee anayeweza kuhariri au kutoa cheo cha Super Admin.');
      return;
    }
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      await updateStaffMemberByAdmin(
        editingStaff,
        {
          staffId: staffIdInput.trim() ? staffIdInput : undefined,
          fullName,
          phone,
          role,
          status,
          assignedCourses,
        },
        staffProfile
      );
      setMessage(`Taarifa za ${fullName} (${role} · ${status}) zimehifadhiwa.`);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetStaffPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resettingStaff || !isSuperAdmin) return;
    setError(null);
    setMessage(null);
    if (resetStaffPassword.length < 8) {
      setError('Password mpya lazima iwe na angalau herufi 8.');
      return;
    }
    if (resetStaffPassword !== confirmResetStaffPassword) {
      setError('Password mpya na uthibitisho wake hazilingani.');
      return;
    }

    setSavingResetStaff(true);
    try {
      const res = await resetStaffPasswordBySuperAdmin({
        target: resettingStaff,
        newPersonalPassword: resetStaffPassword,
        actor: staffProfile,
      });
      setMessage(
        `Password binafsi ya ${resettingStaff.fullName} (Staff ID: ${res.staffId}) imebadilishwa. Password ya zamani imefutwa.`
      );
      setResettingStaff(null);
      setResetStaffPassword('');
      setConfirmResetStaffPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kubadilisha password ya staff.');
    } finally {
      setSavingResetStaff(false);
    }
  };

  const handleChangeOwnPwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (ownNewPwd.length < 8) {
      setError('Password yako mpya lazima iwe na angalau herufi 8.');
      return;
    }
    if (ownNewPwd !== ownConfirmPwd) {
      setError('Password mpya na uthibitisho wake hazilingani.');
      return;
    }
    setSavingOwnPwd(true);
    try {
      await changeOwnPassword(ownCurrentPwd, ownNewPwd);
      setOwnCurrentPwd('');
      setOwnNewPwd('');
      setOwnConfirmPwd('');
      setShowOwnPwd(false);
      setMessage('Password yako binafsi ya staff imebadilishwa kikamilifu.');
    } catch (err) {
      const msgText = err instanceof Error ? err.message : String(err);
      if (msgText.includes('wrong-password') || msgText.includes('invalid-credential')) {
        setError('Password ya sasa uliyoingiza si sahihi.');
      } else {
        setError(msgText || 'Imeshindikana kubadilisha password yako.');
      }
    } finally {
      setSavingOwnPwd(false);
    }
  };

  const handleDeleteStaff = async (member: StaffMember) => {
    if (!isSuperAdmin || member.uid === staffProfile.uid) return;
    setError(null);
    setMessage(null);
    setDeletingUid(member.uid);
    try {
      await deleteStaffMemberByAdmin(member, staffProfile);
      if (editingStaff?.uid === member.uid) setEditingStaff(null);
      if (resettingStaff?.uid === member.uid) setResettingStaff(null);
      setConfirmDeleteUid(null);
      setMessage(`Akaunti ya ${member.fullName} (${member.staffId || member.email}) imefutwa.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kufuta akaunti ya staff.');
    } finally {
      setDeletingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Staff Accounts &amp; Role Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Usimamizi wa akaunti za staff (Staff ID &amp; Password binafsi), roles 6 za chuo, na Shared Password ya chuo
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onNavigateToDashboard && (
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-emerald-600 bg-emerald-50 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100 cursor-pointer"
            >
              ← Rudi Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowAdd(false);
              setEditingStaff(null);
              setResettingStaff(null);
              setShowOwnPwd((v) => !v);
              setError(null);
              setMessage(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {showOwnPwd ? 'Close My Password' : 'Change My Staff Password'}
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setResettingStaff(null);
              setShowOwnPwd(false);
              setShowAdd((v) => !v);
              setError(null);
              setMessage(null);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {showAdd ? 'Close Add Staff Form' : 'Add Staff & Set Password'}
          </button>
        </div>
      </div>

      {showOwnPwd && (
        <form onSubmit={handleChangeOwnPwdSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Change My Personal Staff Password ({staffProfile.staffId || staffProfile.email})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {!hasPasswordProvider
                  ? 'Weka password yako binafsi kwa mara ya kwanza ili uweze kuingia na Staff ID yako kwenye kifaa chochote.'
                  : canGoogleReauth
                  ? 'Badilisha password yako binafsi. Kama umesahau ya sasa, acha Current Password wazi ili kuthibitisha kwa Google.'
                  : 'Badilisha password yako binafsi unayotumia kuingia na Staff ID yako.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOwnPwd(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className={`grid grid-cols-1 ${hasPasswordProvider ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}>
            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {canGoogleReauth ? 'Current Password (hiari kwa Google)' : 'Current Password *'}
                </label>
                <input
                  type={showOwnNewPwd ? 'text' : 'password'}
                  required={!canGoogleReauth}
                  value={ownCurrentPwd}
                  onChange={(e) => setOwnCurrentPwd(e.target.value)}
                  placeholder={canGoogleReauth ? 'Weka au acha wazi (Google)' : 'Password yako ya sasa'}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Staff Password (min 8) *</label>
              <div className="relative">
                <input
                  type={showOwnNewPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={ownNewPwd}
                  onChange={(e) => setOwnNewPwd(e.target.value)}
                  placeholder="Password mpya"
                  className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowOwnNewPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showOwnNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Confirm New Password *</label>
              <input
                type={showOwnNewPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={ownConfirmPwd}
                onChange={(e) => setOwnConfirmPwd(e.target.value)}
                placeholder="Rudia password mpya"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowOwnPwd(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingOwnPwd}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {savingOwnPwd ? 'Updating...' : 'Save My New Password'}
            </button>
          </div>
        </form>
      )}

      {message && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>{message}</span>
          {onNavigateToDashboard && (
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
            >
              Nenda Dashboard →
            </button>
          )}
        </div>
      )}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
      )}

      {/* Super Admin ONLY: College Shared Password Management */}
      {isSuperAdmin && (
        <form onSubmit={handleSaveSharedPassword} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#820d14]" />
                College Shared Password (Super Admin Pekee)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kila staff anahitaji kuingiza Shared Password hii pamoja na Staff ID &amp; Password yake binafsi wakati wa kuingia. Password huhifadhiwa kwa hash salama (haionekani kwa plaintext).
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border shrink-0 ${
                sharedGateMeta
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {sharedGateMeta ? `Active · Toleo #${sharedGateMeta.gateVersion}` : 'Haijawekwa Bado'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {sharedGateMeta ? 'New Shared Password (min 8 chars) *' : 'Set Initial Shared Password (min 8 chars) *'}
              </label>
              <div className="relative">
                <input
                  type={showSharedPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newSharedPassword}
                  onChange={(e) => setNewSharedPassword(e.target.value)}
                  placeholder="Andika Shared Password mpya"
                  className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowSharedPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showSharedPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirm Shared Password *
              </label>
              <input
                type={showSharedPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmSharedPassword}
                onChange={(e) => setConfirmSharedPassword(e.target.value)}
                placeholder="Rudia Shared Password mpya"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-600">
              Ukibadilisha Shared Password, password ya zamani itafutwa mara moja na vikao vyote vya staff kwenye vifaa vingine vitahitaji kuingia tena kwa password mpya.
            </p>
            <button
              type="submit"
              disabled={savingSharedPwd}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 disabled:opacity-60 cursor-pointer shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              {savingSharedPwd
                ? 'Inahifadhi...'
                : sharedGateMeta
                ? 'Change Shared Password'
                : 'Set Shared Password'}
            </button>
          </div>
        </form>
      )}

      {/* Super Admin ONLY: One Common Staff Password for Regular Staff (Excludes SuperAdmin & Admin) */}
      {isSuperAdmin && (
        <form onSubmit={handleSaveCommonStaffPassword} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-800" />
                Common Staff Password (Kwa Staff Wote Isipokuwa Super Admin &amp; Admin)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Weka password moja ya staff itakayotumika na wafanyakazi wote wa kawaida (<strong>Manager, Accountant, Registrar, Instructor</strong>). Akaunti za <strong>Super Admin</strong> na <strong>Admin</strong> haziguswi na zitaendelea kutumia password zao binafsi.
              </p>
            </div>
            <span className="text-xs font-semibold px-3 py-1.5 rounded-lg border bg-slate-50 border-slate-200 text-slate-700 shrink-0">
              Staff: {regularStaffCount} · Protected (SuperAdmin/Admin): {protectedAdminCount}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Common Staff Password (min 8 chars) *
              </label>
              <div className="relative">
                <input
                  type={showCommonStaffPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={commonStaffPwd}
                  onChange={(e) => setCommonStaffPwd(e.target.value)}
                  placeholder="Andika password moja ya staff wote"
                  className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowCommonStaffPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showCommonStaffPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirm Common Staff Password *
              </label>
              <input
                type={showCommonStaffPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmCommonStaffPwd}
                onChange={(e) => setConfirmCommonStaffPwd(e.target.value)}
                placeholder="Rudia common staff password"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-600">
              {commonStaffProgress
                ? commonStaffProgress
                : 'Kila staff ataingia na Staff ID yake + Common Password hii + Shared Password ya Chuo. Super Admin & Admin wanabaki na password zao za siri.'}
            </p>
            <button
              type="submit"
              disabled={savingCommonStaffPwd}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              {savingCommonStaffPwd ? 'Inasasisha Staff...' : 'Set One Password for All Staff'}
            </button>
          </div>
        </form>
      )}

      {/* Official Institute Logo Upload (Synced Across All Devices) */}
      <form onSubmit={handleSaveLogoSettings} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <InstituteLogo
              srcOverride={logoDataUrl || undefined}
              alt="Official Institute Logo Preview"
              className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div>
              <div className="text-sm font-bold text-slate-900">
                Official Institute Logo / Logo Halisi ya Chuo
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Pakia picha halisi ya logo ya Future World Vocational Institute (PNG/JPG). Itaonekana kwenye mfumo, risiti, na PDF kwenye simu na kompyuta zote.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload Logo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoFileUpload} className="hidden" />
            </label>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => setLogoDataUrl('')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-600 bg-white rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Use Default Badge
              </button>
            )}
            <button
              type="submit"
              disabled={savingPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingPortal ? 'Saving...' : 'Save Official Institute Logo'}
            </button>
          </div>
        </div>
      </form>

      {/* Add Staff Form */}
      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">Create New Staff Account (Staff ID &amp; Personal Password)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Staff ataingia kwa kutumia Staff ID yake, Password yake binafsi, na Shared Password ya chuo (bila email).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Username / Staff ID *</label>
              <input
                type="text"
                required
                minLength={2}
                value={staffIdInput}
                onChange={(e) => setStaffIdInput(e.target.value)}
                placeholder="mfano: juma_hassan au fw_reg01"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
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
                {assignableRoles.map((r) => (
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
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Personal Staff Password (min 8) *
                </label>
                {sessionCommonStaffPwd && role !== 'SuperAdmin' && role !== 'Admin' && (
                  <button
                    type="button"
                    onClick={() => setPersonalPassword(sessionCommonStaffPwd)}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Tumia Common Password
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPersonalPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={personalPassword}
                  onChange={(e) => setPersonalPassword(e.target.value)}
                  placeholder={
                    role === 'SuperAdmin' || role === 'Admin'
                      ? 'Password binafsi ya kipekee'
                      : 'Password ya staff (au Common Password)'
                  }
                  className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowPersonalPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPersonalPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <span className="font-semibold text-slate-900">{formatRoleLabel(role)} Permissions:</span> {ROLE_DESCRIPTIONS[role]}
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
              {saving ? 'Provisioning...' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      )}

      {/* Edit Staff Form */}
      {editingStaff && (
        <form onSubmit={handleUpdate} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Edit Staff Member · {editingStaff.staffId || editingStaff.fullName}
            </h2>
            <button
              type="button"
              onClick={() => setEditingStaff(null)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Username / Staff ID</label>
              <input
                type="text"
                required
                minLength={2}
                value={staffIdInput}
                onChange={(e) => setStaffIdInput(e.target.value)}
                placeholder="e.g. juma_hassan"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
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
                {assignableRoles.map((r) => (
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            {isSuperAdmin && editingStaff.uid !== staffProfile.uid ? (
              <button
                type="button"
                onClick={() => openResetPassword(editingStaff)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-red-200 bg-red-50 text-[#820d14] text-xs font-semibold rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Set / Reset Staff Password
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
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
          </div>
        </form>
      )}

      {/* Super Admin Reset Staff Personal Password Form */}
      {isSuperAdmin && resettingStaff && (
        <form onSubmit={handleResetStaffPasswordSubmit} className="bg-white border border-red-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Reset Personal Password · {resettingStaff.fullName} ({resettingStaff.staffId || resettingStaff.email})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Password mpya itachukua nafasi ya password ya zamani ya staff huyu mara moja bila kufuta rekodi za wanafunzi au malipo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResettingStaff(null)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Personal Password (min 8) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={resetStaffPassword}
                onChange={(e) => setResetStaffPassword(e.target.value)}
                placeholder="Andika password mpya ya staff"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Confirm New Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmResetStaffPassword}
                onChange={(e) => setConfirmResetStaffPassword(e.target.value)}
                placeholder="Rudia password mpya"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResettingStaff(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingResetStaff}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {savingResetStaff ? 'Inabadilisha...' : 'Set New Staff Password'}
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
                <th className="px-4 py-3">Staff ID &amp; Phone</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Sign-In</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffList.map((member) => {
                const canModifyRow = isSuperAdmin || member.role !== 'SuperAdmin';
                return (
                  <tr key={member.uid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span>{member.fullName}</span>
                      {member.uid === staffProfile.uid && (
                        <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 font-medium font-mono-tabular">
                        {member.staffId || member.email}
                      </div>
                      {member.staffId && !member.email.endsWith('@staff.fwvi.local') && (
                        <div className="text-[11px] text-slate-500">{member.email}</div>
                      )}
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
                        {canModifyRow && (
                          <button
                            type="button"
                            onClick={() => openEdit(member)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Edit Staff ID / Role / Status"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                        {isSuperAdmin && member.uid !== staffProfile.uid && (
                          <button
                            type="button"
                            onClick={() => openResetPassword(member)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#820d14] border border-red-200 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                            title="Change / Reset Staff Personal Password"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Set Password
                          </button>
                        )}
                        {isSuperAdmin && member.uid !== staffProfile.uid && (
                          confirmDeleteUid === member.uid ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingUid === member.uid}
                                onClick={() => handleDeleteStaff(member)}
                                className="px-2 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                              >
                                {deletingUid === member.uid ? '...' : 'Confirm Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUid(null)}
                                className="px-2 py-1.5 text-xs font-medium border border-slate-300 text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUid(member.uid)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Delete duplicate or unused staff account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )
                        )}
                        {member.uid === staffProfile.uid && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAdd(false);
                              setEditingStaff(null);
                              setResettingStaff(null);
                              setShowOwnPwd(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Change My Own Staff Password"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            My Password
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
      </div>

      {/* Legacy Pending Invites (if any remain from previous setup) */}
      {staffInvites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Legacy Pre-Authorizations ({staffInvites.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Staff Name</th>
                  <th className="px-4 py-3">Identifier</th>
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
  const { firebaseUser, staffProfile, changeOwnPassword, refreshProfile } = useAuth();
  const hasPasswordProvider = Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'password'));
  const hasGoogleProvider = Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'google.com'));
  const [hostAuthorizedForGoogle, setHostAuthorizedForGoogle] = useState<boolean>(() =>
    isBuiltinFirebaseHost()
  );
  useEffect(() => {
    let active = true;
    checkFirebaseAuthorizedHost()
      .then((authorized) => {
        if (active) setHostAuthorizedForGoogle(authorized);
      })
      .catch(() => {
        if (active) setHostAuthorizedForGoogle(isBuiltinFirebaseHost());
      });
    return () => {
      active = false;
    };
  }, []);
  const canGoogleReauth = hasGoogleProvider && hostAuthorizedForGoogle;

  const [fullName, setFullName] = useState(staffProfile?.fullName || '');
  const [phone, setPhone] = useState(staffProfile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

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
    setProfileErr(null);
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
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Imeshindikana kuhifadhi taarifa za profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    if (newPwd.length < 8) {
      setPwdErr('Password mpya lazima iwe na angalau herufi 8.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdErr('Password mpya na uthibitisho wake hazilingani.');
      return;
    }
    setChangingPwd(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setPwdMsg('Password yako binafsi imebadilishwa kikamilifu.');
    } catch (err) {
      const msgText = err instanceof Error ? err.message : String(err);
      if (msgText.includes('wrong-password') || msgText.includes('invalid-credential')) {
        setPwdErr('Password ya sasa uliyoingiza si sahihi.');
      } else {
        setPwdErr(msgText || 'Imeshindikana kubadilisha password.');
      }
    } finally {
      setChangingPwd(false);
    }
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
          <label className="block text-xs font-medium text-slate-700 mb-1">Staff Username / Staff ID</label>
          <input
            type="text"
            readOnly
            value={staffProfile.staffId || staffProfile.email}
            className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-600 font-mono-tabular"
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

        {profileErr && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{profileErr}</div>}
        {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}

        <div className="flex justify-end pt-2">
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

      {/* Change Own Personal Password */}
      <form onSubmit={handleChangeOwnPassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-700" />
            Change My Personal Password
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {!hasPasswordProvider
              ? 'Weka password yako binafsi kwa mara ya kwanza ili kuingia na Staff ID yako.'
              : canGoogleReauth
              ? 'Badilisha password yako binafsi. Kama umesahau ya sasa, acha Current Password wazi ili kuthibitisha kwa Google.'
              : 'Badilisha password yako binafsi ya kuingia kwenye mfumo.'}
          </p>
        </div>

        {hasPasswordProvider && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {canGoogleReauth ? 'Current Password (hiari kwa Google)' : 'Current Password *'}
            </label>
            <input
              type={showPwdFields ? 'text' : 'password'}
              required={!canGoogleReauth}
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder={canGoogleReauth ? 'Weka au acha wazi (Google)' : 'Password yako ya sasa'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">New Password (min 8) *</label>
            <div className="relative">
              <input
                type={showPwdFields ? 'text' : 'password'}
                required
                minLength={8}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Password mpya"
                className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setShowPwdFields((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPwdFields ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Confirm New Password *</label>
            <input
              type={showPwdFields ? 'text' : 'password'}
              required
              minLength={8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Rudia password mpya"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {pwdErr && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{pwdErr}</div>}
        {pwdMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{pwdMsg}</div>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={changingPwd}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {changingPwd ? 'Updating...' : 'Update My Password'}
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
