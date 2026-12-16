import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogOut, Mail, ShieldAlert, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { formatRoleLabel, INSTITUTE_INFO, ROLE_DESCRIPTIONS } from '../constants/catalog';
import { useAuth } from '../context/AuthContext';
import { InstituteLogo } from './InstituteLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginPortal() {
  const {
    firebaseUser,
    authLoading,
    needsBootstrapSetup,
    needsMemberSelection,
    sharedSlots,
    accessBlockedReason,
    authError,
    clearAuthError,
    signInWithEmail,
    signInWithGoogle,
    createInitialAdminAccount,
    completeInitialAdminSetup,
    selectSharedMember,
    sendPasswordReset,
    signOutUser,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'forgot' | 'setup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [pinAttempt, setPinAttempt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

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

  // Case 1: Authenticated Firebase user, system needs initial Admin setup
  if (firebaseUser && needsBootstrapSetup) {
    const handleCompleteSetup = async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitting(true);
      clearAuthError();
      try {
        await completeInitialAdminSetup({ fullName: fullName || firebaseUser.displayName || 'System Administrator', phone });
      } catch (err) {
        setInfoMessage(err instanceof Error ? err.message : 'Failed to initialize Admin account.');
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
              <h1 className="text-lg font-bold text-slate-900">Initial Administrator Setup</h1>
              <p className="text-xs text-slate-500">
                {INSTITUTE_INFO.name} · {INSTITUTE_INFO.location}
              </p>
            </div>
          </div>

          <div className="mt-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900">
            Signed in as <span className="font-semibold">{firebaseUser.email}</span>. Complete your Administrator profile to activate the institute database and seed the eight official courses.
          </div>

          <form onSubmit={handleCompleteSetup} className="mt-5 space-y-4">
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
                {submitting ? 'Initializing System...' : 'Activate Administrator Account'}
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

  // Case 1B: Shared College Email authenticated — member selects their role/name (+ PIN if set)
  if (firebaseUser && needsMemberSelection) {
    const activeSlot = sharedSlots.find((s) => s.id === selectedSlotId) || sharedSlots[0] || null;
    const requiresPin = Boolean(activeSlot?.pinCode && activeSlot.pinCode.trim().length > 0);

    const handleMemberEnter = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!activeSlot) return;
      clearAuthError();
      setInfoMessage(null);
      setSubmitting(true);
      try {
        await selectSharedMember(activeSlot.id, pinAttempt);
        setPinAttempt('');
      } catch {
        // handled by AuthContext authError
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <InstituteLogo
                alt="FWVI Logo"
                className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-slate-900 truncate">Chagua Sehemu Yako · Staff Role</h1>
                <p className="text-xs text-slate-500 truncate">
                  College Email: <span className="font-semibold text-slate-800">{firebaseUser.email}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>

          <form onSubmit={handleMemberEnter} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Select Your Profile / Chagua Sehemu Yako
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sharedSlots.map((slot) => {
                  const isSelected = activeSlot?.id === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => {
                        setSelectedSlotId(slot.id);
                        setPinAttempt('');
                        clearAuthError();
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-red-50 border-red-700 text-slate-900'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">{slot.fullName}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                            isSelected ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {formatRoleLabel(slot.role)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{ROLE_DESCRIPTIONS[slot.role]}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {requiresPin && activeSlot && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Enter Access PIN / Password for {activeSlot.fullName} ({formatRoleLabel(activeSlot.role)})
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={pinAttempt}
                    onChange={(e) => setPinAttempt(e.target.value)}
                    placeholder={
                      activeSlot.role === 'SuperAdmin'
                        ? 'Super Admin PIN'
                        : activeSlot.role === 'Admin'
                        ? 'Admin PIN (Chini ya Super Admin)'
                        : `Enter PIN for ${activeSlot.role}`
                    }
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{authError}</div>
            )}

            <button
              type="submit"
              disabled={submitting || !activeSlot}
              className="w-full py-2.5 px-4 bg-[#820d14] text-white text-sm font-semibold rounded-lg hover:bg-red-900 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              {submitting ? 'Opening Workspace...' : `Ingia Kama ${activeSlot?.fullName || 'Staff'}`}
            </button>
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
        ? 'Your staff account is currently marked Inactive. Contact the Super Admin to reactivate your access.'
        : accessBlockedReason === 'suspended'
        ? 'Your staff account has been suspended by the Super Admin.'
        : accessBlockedReason === 'profile-error'
        ? authError || 'Imeshindikana kusoma taarifa za akaunti yako kutoka database. Hakikisha intaneti ipo kisha jaribu tena.'
        : `Email uliyoingia nayo (${firebaseUser.email || 'unknown'}) bado haijasajiliwa kama staff wa Future World Vocational Institute. Ikiwa wewe ni Super Admin, toka kisha ingia kwa kutumia email yako kuu (phiderisanthony@gmail.com) kupitia Google Sign-In; ikiwa ni email mpya ya chuo au mfanyakazi, lazima iongezwe kwanza ndani ya Staff Management.`;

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
              <p className="text-xs text-slate-600 truncate font-medium">{firebaseUser.email}</p>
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
              Badili Email / Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 3: Unauthenticated Login Portal
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfoMessage(null);
    clearAuthError();
    if (!email.trim()) {
      setInfoMessage('Enter your staff email address to receive a password reset link.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setInfoMessage(`Password reset email sent to ${email.trim()}. Check your inbox and spam folder.`);
    } catch {
      // error in authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirstAdminEmailCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await createInitialAdminAccount({ fullName, phone, email, password });
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setInfoMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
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
            <div className="font-semibold text-white">6 Authorized Management Roles (Any Phone or Computer)</div>
            <ul className="space-y-1.5 text-slate-300">
              <li>1. Super Admin · Top governance, oversees Admin &amp; all staff</li>
              <li>2. Admin · Under Super Admin — delete students &amp; daily ops</li>
              <li>3. Manager · Institute management &amp; oversight</li>
              <li>4. Accountant · Payments, receipts &amp; financial reports</li>
              <li>5. Registrar · Admissions, records &amp; outreach</li>
              <li>6. Instructor · Course attendance &amp; student lists</li>
            </ul>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Wafanyakazi wote wanaweza kuingia kwa kutumia Email ya Chuo (au akaunti zao binafsi) kutoka simu au kompyuta yoyote bila vikwazo.
            </p>
            <div className="pt-2">
              <PWAInstallButton variant="full" />
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-3 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {mode === 'login' && 'Staff Sign In'}
                {mode === 'forgot' && 'Reset Staff Password'}
                {mode === 'setup' && 'First-Time Admin Setup'}
              </h2>
              <p className="text-xs text-slate-500">
                {mode === 'login' && 'Sign in with the College Email or your staff account'}
                {mode === 'forgot' && 'Send a Firebase password reset link to your email'}
                {mode === 'setup' && 'Initialize the first Administrator account (one-time only)'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  clearAuthError();
                  setInfoMessage(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Staff Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  clearAuthError();
                  setInfoMessage(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'setup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Initial Admin
              </button>
            </div>
          </div>

          {mode === 'login' && (
            <form onSubmit={handleEmailLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">College / Staff Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="college@futureworld.ac.tz"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      clearAuthError();
                      setInfoMessage(null);
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    Forgot password? / Umesahau Nenosiri?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                {submitting ? 'Signing In...' : 'Sign In with Email'}
              </button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-500">or continue with authorized Google account</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Sign in with Google
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handlePasswordReset} className="mt-5 space-y-4">
              <p className="text-sm text-slate-600">
                Enter your registered staff email address. Firebase Authentication will send a secure password reset link to your inbox.
              </p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Registered Staff Email</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@institute.ac.tz"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{authError}</div>
              )}
              {infoMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{infoMessage}</div>
              )}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Sending...' : 'Send Reset Link'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="py-2.5 px-4 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          {mode === 'setup' && (
            <form onSubmit={handleFirstAdminEmailCreate} className="mt-5 space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                Use this form only once when setting up the institute system for the first time. You can either click{' '}
                <span className="font-semibold">Sign in with Google</span> below (recommended) or create an Email/Password Admin account. Once initialized, self-registration is permanently locked.
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                Setup Initial Admin with Google Sign-In
              </button>

              <div className="relative my-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-500">or create Admin via Email &amp; Password</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Administrator name"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+255 7XX XXX XXX"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@institute.ac.tz"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Choose a strong password"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Creating Admin...' : 'Create Initial Admin Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
