import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, LogOut, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { INSTITUTE_INFO } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import {
  checkFirebaseAuthorizedHost,
  db,
  FIREBASE_PROJECT_ID,
  isBuiltinFirebaseHost,
} from '../lib/firebase';
import { InstituteLogo } from './InstituteLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginPortal() {
  const {
    firebaseUser,
    authLoading,
    needsBootstrapSetup,
    accessBlockedReason,
    authError,
    clearAuthError,
    signInWithStaffCredentials,
    completeInitialAdminSetup,
    createInitialSuperAdminAccount,
    verifyOwnerGoogleAndCompleteSetup,
    signInAsOwnerDirectWithGoogle,
    signOutUser,
  } = useAuth();

  const [staffId, setStaffId] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [sharedPassword, setSharedPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [showSharedPassword, setShowSharedPassword] = useState(false);

  const [setupMode, setSetupMode] = useState(false);
  const [superAdminReady, setSuperAdminReady] = useState(true);
  const [bootstrapStaffId, setBootstrapStaffId] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [setupStaffPassword, setSetupStaffPassword] = useState('');
  const [bootstrapSharedPassword, setBootstrapSharedPassword] = useState('');
  const [showSetupStaffPw, setShowSetupStaffPw] = useState(false);
  const [showSetupSharedPw, setShowSetupSharedPw] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [hostAuthorizedForGoogle, setHostAuthorizedForGoogle] = useState<boolean>(() =>
    isBuiltinFirebaseHost()
  );

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  useEffect(() => {
    let active = true;
    checkFirebaseAuthorizedHost()
      .then((authorized) => {
        if (active) {
          setHostAuthorizedForGoogle(authorized);
        }
      })
      .catch(() => {
        if (active) {
          setHostAuthorizedForGoogle(isBuiltinFirebaseHost());
        }
      });

    getDoc(doc(db, 'staff_directory', 'superadmin'))
      .then((snap) => {
        if (active) {
          setSuperAdminReady(snap.exists());
        }
      })
      .catch(() => {
        if (active) {
          setSuperAdminReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-8 h-8 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-medium text-slate-700">Verifying staff session...</p>
        </div>
      </div>
    );
  }

  // Case 1: Authenticated owner user, system needs initial Super Admin profile completion
  if (firebaseUser && needsBootstrapSetup) {
    const handleCompleteSetup = async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitting(true);
      clearAuthError();
      setInfoMessage(null);
      try {
        await completeInitialAdminSetup({
          staffId: bootstrapStaffId || (firebaseUser.email || 'superadmin').split('@')[0],
          fullName: fullName || firebaseUser.displayName || 'System Super Admin',
          phone,
          sharedPassword: bootstrapSharedPassword,
        });
      } catch (err) {
        setInfoMessage(err instanceof Error ? err.message : 'Imeshindikana kukamilisha akaunti ya Super Admin.');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-3 pb-5 border-b border-slate-200">
            <InstituteLogo
              alt="Future World Vocational Institute Logo"
              className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Initial Super Admin Setup</h1>
              <p className="text-xs text-slate-500">
                {INSTITUTE_INFO.name} · {INSTITUTE_INFO.location}
              </p>
            </div>
          </div>

          <div className="mt-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900">
            Kamilisha taarifa zako za Super Admin na weka Shared Password ya chuo ili kufungua mfumo.
          </div>

          <form onSubmit={handleCompleteSetup} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Staff Username / Staff ID</label>
              <input
                type="text"
                required
                minLength={2}
                value={bootstrapStaffId}
                onChange={(e) => setBootstrapStaffId(e.target.value)}
                placeholder="e.g. superadmin"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Administrator Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={firebaseUser.displayName || 'Enter full name'}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Phone Number</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+255 7XX XXX XXX"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">College Shared Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={bootstrapSharedPassword}
                onChange={(e) => setBootstrapSharedPassword(e.target.value)}
                placeholder="Weka Shared Password ya chuo"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {(authError || infoMessage) && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {authError || infoMessage}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'Initializing System...' : 'Activate Super Admin Account'}
              </button>
              <button
                type="button"
                onClick={signOutUser}
                className="py-2.5 px-4 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Case 2: Signed-in Firebase user who is NOT provisioned or whose account was deactivated/suspended
  if (firebaseUser && accessBlockedReason) {
    const title =
      accessBlockedReason === 'inactive'
        ? 'Account Deactivated'
        : accessBlockedReason === 'suspended'
        ? 'Account Suspended'
        : accessBlockedReason === 'profile-error'
        ? 'Connection / Profile Check Error'
        : 'Account Not Registered / Provisioned';

    const detail =
      accessBlockedReason === 'inactive'
        ? 'Akaunti yako ya staff imezimwa (Inactive). Wasiliana na Super Admin kurejesha ufikiaji.'
        : accessBlockedReason === 'suspended'
        ? 'Akaunti yako imesimamishwa (Suspended) na Super Admin.'
        : accessBlockedReason === 'profile-error'
        ? authError || 'Imeshindikana kusoma taarifa za akaunti yako kutoka database. Hakikisha intaneti ipo kisha jaribu tena.'
        : 'Akaunti hii bado haijasajiliwa kama staff wa Future World Vocational Institute. Hakuna mtu anayeruhusiwa kujisajili mwenyewe — wasiliana na Super Admin akufungulie akaunti kwenye Staff Management.';

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
            <InstituteLogo
              alt="FWVI Logo"
              className="w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div className="w-9 h-9 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900">{title}</h1>
              <p className="text-xs text-slate-600 truncate font-medium">Staff Access Blocked</p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-600 leading-relaxed">{detail}</p>

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Jaribu Tena
            </button>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Rudi Kwenye Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 3: Unauthenticated Staff Login Portal (3 fields + LOGIN button)
  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithStaffCredentials({
        staffId,
        staffPassword,
        sharedPassword,
      });
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirstTimeSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await createInitialSuperAdminAccount({
        staffId: bootstrapStaffId,
        fullName,
        phone,
        staffPassword: setupStaffPassword,
        sharedPassword: bootstrapSharedPassword,
      });
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerGoogleSetup = async () => {
    setInfoMessage(null);
    clearAuthError();
    if (!bootstrapStaffId.trim() || bootstrapStaffId.trim().length < 2) {
      setInfoMessage('Weka kwanza Super Admin Staff ID / Username (mfano: superadmin).');
      return;
    }
    if (!fullName.trim() || fullName.trim().length < 2) {
      setInfoMessage('Weka kwanza Full Name ya Super Admin.');
      return;
    }
    if (setupStaffPassword.length < 8 || bootstrapSharedPassword.length < 8) {
      setInfoMessage('Weka Personal Password (angalau herufi 8) na College Shared Password (angalau herufi 8) kisha bonyeza tena.');
      return;
    }
    setSubmitting(true);
    try {
      await verifyOwnerGoogleAndCompleteSetup({
        staffId: bootstrapStaffId,
        fullName,
        phone,
        staffPassword: setupStaffPassword,
        sharedPassword: bootstrapSharedPassword,
      });
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerDirectSignIn = async () => {
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInAsOwnerDirectWithGoogle();
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Left Institutional Panel */}
        <div className="lg:col-span-2 bg-slate-900 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3.5">
              <InstituteLogo
                alt="Future World Vocational Institute Official Logo"
                className="w-14 h-14 rounded-xl object-contain border border-white/25 bg-white p-0.5 shrink-0"
              />
              <div>
                <p className="text-xs font-medium tracking-wide text-amber-300">
                  {INSTITUTE_INFO.location}
                </p>
                <h1 className="mt-0.5 text-xl font-bold tracking-tight text-white leading-snug">
                  {INSTITUTE_INFO.name}
                </h1>
              </div>
            </div>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Official Vocational Institute Management Portal for student admissions, fee receipts, attendance, outreach programs, and executive reporting.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
            <div className="font-semibold text-white">6 Authorized Management Roles (Staff Access)</div>
            <ul className="space-y-1.5 text-slate-300">
              <li>1. Super Admin · Top governance, oversees Admin &amp; all staff</li>
              <li>2. Admin · Under Super Admin — delete students &amp; daily ops</li>
              <li>3. Manager · Institute management &amp; oversight</li>
              <li>4. Accountant · Payments, receipts &amp; financial reports</li>
              <li>5. Registrar · Admissions, records &amp; outreach</li>
              <li>6. Instructor · Course attendance &amp; student lists</li>
            </ul>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Kila staff anaingia kwa Staff Username / Staff ID yake, Password yake binafsi, na Shared Password ya Chuo.
            </p>
            <div className="pt-2">
              <PWAInstallButton variant="full" />
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-3 p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setInfoMessage(null);
                setSetupMode(false);
              }}
              className={`flex-1 py-2 px-3 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                !setupMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff Login
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setInfoMessage(null);
                setSetupMode(true);
              }}
              className={`flex-1 py-2 px-3 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                setupMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 text-red-600" />
              <span>Set Super Admin</span>
            </button>
          </div>

          {!setupMode ? (
            <>
              <div className="pb-4 border-b border-slate-200">
                <h2 className="text-lg font-bold text-slate-900">Staff Sign In</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ingiza Staff Username / Staff ID yako, Staff Password binafsi, na Shared Password ya Chuo.
                </p>
              </div>

              <form onSubmit={handleStaffLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Staff Username / Staff ID
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      placeholder="e.g. superadmin au fwvi_admin"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Staff Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showStaffPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Enter your personal password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowStaffPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showStaffPassword ? 'Hide staff password' : 'Show staff password'}
                    >
                      {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Shared Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showSharedPassword ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={sharedPassword}
                      onChange={(e) => setSharedPassword(e.target.value)}
                      placeholder="Enter college shared password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSharedPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showSharedPassword ? 'Hide shared password' : 'Show shared password'}
                    >
                      {showSharedPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
                    {authError}
                  </div>
                )}
                {infoMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                    {infoMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Signing In...' : 'LOGIN'}
                </button>
              </form>

              {hostAuthorizedForGoogle && (
                <div className="mt-5 pt-4 border-t border-slate-200 space-y-2">
                  <p className="text-[11px] font-medium text-slate-500 text-center">
                    Owner Recovery (kuweka au kubadilisha passwords):
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleOwnerDirectSignIn}
                    className="w-full py-2 px-3.5 border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-xs font-semibold rounded-lg disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Inaingia...' : 'Fungua Staff Management (Owner)'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Set Super Admin &amp; Shared Password</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Jaza taarifa za Super Admin na Shared Password ya chuo (mara moja pekee)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setInfoMessage(null);
                    setSetupMode(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Rudi Login
                </button>
              </div>

              <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                {superAdminReady ? (
                  <>
                    Akaunti ya <strong>Super Admin</strong> tayari imeanzishwa. Kuingia kama kawaida, tumia tab ya <strong>Staff Login</strong> (Staff ID + Staff Password + Shared Password). Data zote zilizopo hazitafutwa.
                  </>
                ) : (
                  <>
                    Weka <strong>Super Admin</strong> mpya na <strong>College Shared Password</strong> hapa mara moja tu. Data zote zilizopo hazitafutwa.
                  </>
                )}
              </div>

              <form onSubmit={handleFirstTimeSetup} className="mt-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Super Admin Staff ID / Username *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={bootstrapStaffId}
                      onChange={(e) => setBootstrapStaffId(e.target.value)}
                      placeholder="e.g. superadmin"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name (Jina Kamili) *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Phideris Anthony"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Phone Number (Namba ya Simu)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+255 7XX XXX XXX (hiari)"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Super Admin Personal Password (min 8 chars) *
                  </label>
                  <div className="relative">
                    <input
                      type={showSetupStaffPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={setupStaffPassword}
                      onChange={(e) => setSetupStaffPassword(e.target.value)}
                      placeholder="Weka password binafsi ya Super Admin"
                      className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupStaffPw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showSetupStaffPw ? 'Hide password' : 'Show password'}
                    >
                      {showSetupStaffPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    College Shared Password (min 8 chars) *
                  </label>
                  <div className="relative">
                    <input
                      type={showSetupSharedPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={bootstrapSharedPassword}
                      onChange={(e) => setBootstrapSharedPassword(e.target.value)}
                      placeholder="Weka Shared Password ya chuo nzima"
                      className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupSharedPw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showSetupSharedPw ? 'Hide password' : 'Show password'}
                    >
                      {showSetupSharedPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
                    {authError}
                  </div>
                )}
                {infoMessage && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                    {infoMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Creating Super Admin...' : 'Create Super Admin & Set Shared Password'}
                </button>
              </form>

              {hostAuthorizedForGoogle ? (
                <div className="mt-4 p-3.5 rounded-lg border bg-emerald-50 border-emerald-300 space-y-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleOwnerDirectSignIn}
                    className="w-full py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Signing In as Owner...' : 'Fungua Staff Management (Owner)'}
                  </button>
                  {authError && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleOwnerGoogleSetup}
                      className="w-full py-2 px-3 border border-emerald-700 text-emerald-900 bg-white hover:bg-emerald-100 text-[11px] font-semibold rounded-lg disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      Weka na Passwords za Fomu Hapo Juu
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-4 p-3 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-600 leading-relaxed">
                  Kuwasha pia chaguo la Google Owner kwenye domain hii (<strong>{currentHost}</strong>), hakikisha imeongezwa kwenye Firebase Console chini ya Project <strong>{FIREBASE_PROJECT_ID}</strong> → Authentication → Settings → Authorized domains. Kuingia kwa <strong>Staff Login</strong> kunafanya kazi mara moja bila kuhitaji Google popup.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
