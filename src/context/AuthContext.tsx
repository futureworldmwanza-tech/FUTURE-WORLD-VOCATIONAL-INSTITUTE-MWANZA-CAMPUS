import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db, testFirestoreConnection } from '../lib/firebase';
import {
  getTanzaniaNowParts,
  inviteKeyFromEmail,
  isAdminOrManager,
  isSuperAdminUser,
  ROLE_PERMISSIONS,
} from '../constants/catalog';
import {
  DEFAULT_SHARED_STAFF_SLOTS,
  ensureOfficialCourses,
  getInstitutePortalSettings,
  logActivity,
  normalizeSharedProfiles,
} from '../services/firestoreService';
import { setCachedInstituteLogo } from '../components/InstituteLogo';
import type { InstitutePortalSettings, ModuleId, SharedStaffSlot, StaffMember } from '../types/institute';

export type AccessBlockedReason = null | 'not-provisioned' | 'inactive' | 'suspended' | 'profile-error';

const SHARED_SLOT_SESSION_KEY = 'fwvi_active_shared_slot_v1';

interface AuthContextValue {
  firebaseUser: User | null;
  accountProfile: StaffMember | null;
  staffProfile: StaffMember | null;
  portalSettings: InstitutePortalSettings | null;
  sharedSlots: SharedStaffSlot[];
  activeSharedSlot: SharedStaffSlot | null;
  needsMemberSelection: boolean;
  authLoading: boolean;
  needsBootstrapSetup: boolean;
  accessBlockedReason: AccessBlockedReason;
  authError: string | null;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  createInitialAdminAccount: (params: {
    fullName: string;
    phone: string;
    email: string;
    password: string;
  }) => Promise<void>;
  completeInitialAdminSetup: (params: { fullName: string; phone: string }) => Promise<void>;
  selectSharedMember: (slotId: string, pinAttempt: string) => Promise<void>;
  switchSharedMember: () => void;
  reloadPortalSettings: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canAccessModule: (moduleId: ModuleId) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OWNER_EMAIL = 'phiderisanthony@gmail.com';

function readStoredSlot(uid: string): string | null {
  try {
    const raw = sessionStorage.getItem(SHARED_SLOT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; slotId?: string };
    return parsed.uid === uid && parsed.slotId ? parsed.slotId : null;
  } catch {
    return null;
  }
}

function saveStoredSlot(uid: string, slotId: string | null) {
  try {
    if (!slotId) {
      sessionStorage.removeItem(SHARED_SLOT_SESSION_KEY);
    } else {
      sessionStorage.setItem(SHARED_SLOT_SESSION_KEY, JSON.stringify({ uid, slotId }));
    }
  } catch {
    // ignore storage restriction
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accountProfile, setAccountProfile] = useState<StaffMember | null>(null);
  const [portalSettings, setPortalSettings] = useState<InstitutePortalSettings | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsBootstrapSetup, setNeedsBootstrapSetup] = useState(false);
  const [accessBlockedReason, setAccessBlockedReason] = useState<AccessBlockedReason>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggedSessionUid, setLoggedSessionUid] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loadSettingsForActiveUser = useCallback(async (uid: string) => {
    const settings = await getInstitutePortalSettings();
    setPortalSettings(settings);
    if (settings) {
      setCachedInstituteLogo(settings.logoDataUrl);
    }
    const savedSlot = readStoredSlot(uid);
    setActiveSlotId(savedSlot);
  }, []);

  const reloadPortalSettings = useCallback(async () => {
    if (!auth.currentUser) return;
    const settings = await getInstitutePortalSettings();
    setPortalSettings(settings);
    if (settings) {
      setCachedInstituteLogo(settings.logoDataUrl);
    }
  }, []);

  const resolveStaffState = useCallback(
    async (user: User, recordLoginLog = false) => {
      setAccessBlockedReason(null);
      setNeedsBootstrapSetup(false);

      const staffRef = doc(db, 'staff', user.uid);
      const staffSnap = await getDoc(staffRef);

      if (staffSnap.exists()) {
        const data = staffSnap.data() as StaffMember;
        if (data.status === 'Inactive') {
          setAccountProfile(null);
          setAccessBlockedReason('inactive');
          return;
        }
        if (data.status === 'Suspended') {
          setAccountProfile(null);
          setAccessBlockedReason('suspended');
          return;
        }

        setAccountProfile(data);
        await loadSettingsForActiveUser(user.uid);

        if (isAdminOrManager(data.role)) {
          try {
            await ensureOfficialCourses(user.uid);
          } catch (courseSyncErr) {
            console.warn('Non-fatal course sync warning:', courseSyncErr);
          }
        }

        if (recordLoginLog && loggedSessionUid !== user.uid) {
          setLoggedSessionUid(user.uid);
          const tz = getTanzaniaNowParts();
          try {
            await updateDoc(staffRef, {
              lastLoginAt: `${tz.dateStr} ${tz.timeStr} EAT`,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // ignore optional timestamp update error
          }
          await logActivity({
            action: 'Staff Sign In',
            category: 'auth',
            details: `${data.fullName} (${data.role}) signed in.`,
            targetId: user.uid,
            actorUid: user.uid,
            actorName: data.fullName,
            actorRole: data.role,
          });
        }
        return;
      }

      // Staff doc does not exist yet: check bootstrap or staff invite
      const bootstrapSnap = await getDoc(doc(db, 'system_settings', 'bootstrap'));
      const isOwner = Boolean(user.emailVerified && user.email?.toLowerCase() === OWNER_EMAIL);

      if (!bootstrapSnap.exists()) {
        setAccountProfile(null);
        setNeedsBootstrapSetup(true);
        return;
      }

      // Check pre-authorized Google Sign-In invite if verified email
      if (user.email && user.emailVerified) {
        const inviteId = inviteKeyFromEmail(user.email);
        const inviteRef = doc(db, 'staff_invites', inviteId);
        try {
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data();
            if (!invite.claimed && invite.status === 'Active') {
              const newStaff: StaffMember = {
                uid: user.uid,
                fullName: invite.fullName || user.displayName || user.email,
                email: user.email.toLowerCase(),
                phone: invite.phone || '',
                role: invite.role,
                status: 'Active',
                assignedCourses: Array.isArray(invite.assignedCourses) ? invite.assignedCourses : [],
                createdBy: invite.createdBy || 'admin',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                lastLoginAt: `${getTanzaniaNowParts().dateStr} ${getTanzaniaNowParts().timeStr} EAT`,
              };

              await setDoc(staffRef, newStaff);
              await updateDoc(inviteRef, {
                claimed: true,
                claimedUid: user.uid,
              });

              if (isAdminOrManager(invite.role)) {
                await setDoc(doc(db, 'admins', user.uid), {
                  uid: user.uid,
                  email: user.email.toLowerCase(),
                  createdAt: serverTimestamp(),
                });
                await ensureOfficialCourses(user.uid);
              }

              setAccountProfile(newStaff);
              await loadSettingsForActiveUser(user.uid);
              await logActivity({
                action: 'Activated Staff Account',
                category: 'staff',
                details: `${newStaff.fullName} (${newStaff.email}) activated pre-authorized ${newStaff.role} account.`,
                targetId: user.uid,
                actorUid: user.uid,
                actorName: newStaff.fullName,
                actorRole: newStaff.role,
              });
              return;
            }
          }
        } catch {
          // No matching invite or permission denied -> treat as unprovisioned
        }
      }

      if (isOwner) {
        setAccountProfile(null);
        setNeedsBootstrapSetup(true);
        return;
      }

      setAccountProfile(null);
      setAccessBlockedReason('not-provisioned');
    },
    [loggedSessionUid, loadSettingsForActiveUser]
  );

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthLoading(true);
      setFirebaseUser(user);
      if (!user) {
        setAccountProfile(null);
        setPortalSettings(null);
        setActiveSlotId(null);
        setNeedsBootstrapSetup(false);
        setAccessBlockedReason(null);
        setAuthLoading(false);
        return;
      }

      try {
        await resolveStaffState(user, true);
      } catch (err) {
        console.error('Error resolving auth profile:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify staff profile.');
        setAccountProfile(null);
        setAccessBlockedReason('profile-error');
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, [resolveStaffState]);

  const sharedSlots = useMemo<SharedStaffSlot[]>(() => {
    const normalized = normalizeSharedProfiles(portalSettings?.sharedProfiles);
    return normalized.filter((s) => s.status !== 'Inactive');
  }, [portalSettings]);

  const isSharedSession = useMemo(() => {
    if (!accountProfile || !portalSettings?.sharedModeEnabled) return false;
    const configuredEmail = (portalSettings.sharedCollegeEmail || '').trim().toLowerCase();
    if (!configuredEmail) return isAdminOrManager(accountProfile.role);
    return accountProfile.email.trim().toLowerCase() === configuredEmail;
  }, [accountProfile, portalSettings]);

  const activeSharedSlot = useMemo(() => {
    if (!isSharedSession || !activeSlotId) return null;
    return sharedSlots.find((s) => s.id === activeSlotId) || null;
  }, [isSharedSession, activeSlotId, sharedSlots]);

  const needsMemberSelection = Boolean(accountProfile && isSharedSession && !activeSharedSlot);

  const staffProfile = useMemo<StaffMember | null>(() => {
    if (!accountProfile) return null;
    if (isSharedSession && activeSharedSlot) {
      return {
        ...accountProfile,
        fullName: activeSharedSlot.fullName,
        role: activeSharedSlot.role,
      };
    }
    return accountProfile;
  }, [accountProfile, isSharedSession, activeSharedSlot]);

  const selectSharedMember = useCallback(
    async (slotId: string, pinAttempt: string) => {
      setAuthError(null);
      if (!firebaseUser || !accountProfile) {
        throw new Error('Please sign in with the college email first.');
      }
      const slot = sharedSlots.find((s) => s.id === slotId && s.status === 'Active');
      if (!slot) {
        throw new Error('Selected staff role is inactive or unavailable.');
      }
      if (slot.pinCode && slot.pinCode.trim() !== '' && slot.pinCode.trim() !== pinAttempt.trim()) {
        setAuthError('Namba ya siri (PIN) si sahihi. Jaribu tena au uliza Admin.');
        throw new Error('Invalid staff PIN.');
      }
      saveStoredSlot(firebaseUser.uid, slot.id);
      setActiveSlotId(slot.id);
      await logActivity({
        action: 'Selected Shared Staff Role',
        category: 'auth',
        details: `${slot.fullName} (${slot.role}) entered via shared college email (${accountProfile.email}).`,
        targetId: firebaseUser.uid,
        actorUid: firebaseUser.uid,
        actorName: slot.fullName,
        actorRole: slot.role,
      });
    },
    [firebaseUser, accountProfile, sharedSlots]
  );

  const switchSharedMember = useCallback(() => {
    if (firebaseUser) {
      saveStoredSlot(firebaseUser.uid, null);
    }
    setActiveSlotId(null);
    setAuthError(null);
  }, [firebaseUser]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/operation-not-allowed')) {
        setAuthError(
          'Email/Password sign-in is not yet enabled in Firebase Authentication. Please enable Email/Password under Authentication > Sign-in method in Firebase Console, or sign in with Google.'
        );
      } else if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
        setAuthError('Invalid email or password. Check your credentials or use "Forgot Password".');
      } else if (msg.includes('auth/too-many-requests')) {
        setAuthError('Too many sign-in attempts. Please wait a few minutes and try again.');
      } else {
        setAuthError(msg);
      }
      throw err;
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('auth/popup-closed-by-user')) {
        setAuthError(msg);
      }
      throw err;
    }
  }, []);

  const completeInitialAdminSetup = useCallback(
    async ({ fullName, phone }: { fullName: string; phone: string }) => {
      if (!auth.currentUser) throw new Error('Please sign in first.');
      const user = auth.currentUser;
      const email = (user.email || '').toLowerCase();
      if (!email) throw new Error('Verified email is required for Admin setup.');

      const bootstrapRef = doc(db, 'system_settings', 'bootstrap');
      const bootstrapSnap = await getDoc(bootstrapRef);
      const tz = getTanzaniaNowParts();

      const batch = writeBatch(db);
      if (!bootstrapSnap.exists()) {
        batch.set(bootstrapRef, {
          adminInitialized: true,
          adminUid: user.uid,
          adminEmail: email,
          initializedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'staff', user.uid), {
        uid: user.uid,
        fullName: fullName.trim(),
        email,
        phone: phone.trim(),
        role: 'SuperAdmin',
        status: 'Active',
        assignedCourses: [],
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: `${tz.dateStr} ${tz.timeStr} EAT`,
      });

      await batch.commit();
      await ensureOfficialCourses(user.uid);
      await logActivity({
        action: 'Initial Super Admin Setup Completed',
        category: 'system',
        details: `${fullName.trim()} (${email}) initialized Future World Vocational Institute Super Admin account.`,
        targetId: user.uid,
        actorUid: user.uid,
        actorName: fullName.trim(),
        actorRole: 'SuperAdmin',
      });

      await resolveStaffState(user, false);
    },
    [resolveStaffState]
  );

  const createInitialAdminAccount = useCallback(
    async ({ fullName, phone, email, password }: { fullName: string; phone: string; email: string; password: string }) => {
      setAuthError(null);
      try {
        await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        await completeInitialAdminSetup({ fullName, phone });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('auth/operation-not-allowed')) {
          setAuthError(
            'Email/Password Sign-in is not yet enabled in Firebase Console. Click "Sign in with Google" to set up the initial Admin account, or enable Email/Password under Authentication > Sign-in method.'
          );
        } else {
          setAuthError(msg);
        }
        throw err;
      }
    },
    [completeInitialAdminSetup]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuthError(msg);
      throw err;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (firebaseUser && staffProfile) {
      await logActivity({
        action: 'Staff Sign Out',
        category: 'auth',
        details: `${staffProfile.fullName} (${staffProfile.role}) signed out.`,
        targetId: firebaseUser.uid,
        actorUid: firebaseUser.uid,
        actorName: staffProfile.fullName,
        actorRole: staffProfile.role,
      });
    }
    if (firebaseUser) {
      saveStoredSlot(firebaseUser.uid, null);
    }
    setActiveSlotId(null);
    setLoggedSessionUid(null);
    setAccountProfile(null);
    setPortalSettings(null);
    setAccessBlockedReason(null);
    setNeedsBootstrapSetup(false);
    await signOut(auth);
  }, [firebaseUser, staffProfile]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await resolveStaffState(auth.currentUser, false);
    }
  }, [resolveStaffState]);

  const canAccessModule = useCallback(
    (moduleId: ModuleId) => {
      if (!staffProfile || staffProfile.status !== 'Active') return false;
      if (moduleId === 'staff-management') {
        return (
          isSuperAdminUser(staffProfile.role, accountProfile?.email, Boolean(activeSharedSlot)) ||
          staffProfile.role === 'Admin'
        );
      }
      return ROLE_PERMISSIONS[staffProfile.role]?.includes(moduleId) ?? false;
    },
    [staffProfile, accountProfile?.email, activeSharedSlot]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        accountProfile,
        staffProfile,
        portalSettings,
        sharedSlots,
        activeSharedSlot,
        needsMemberSelection,
        authLoading,
        needsBootstrapSetup,
        accessBlockedReason,
        authError,
        clearAuthError,
        signInWithEmail,
        signInWithGoogle,
        createInitialAdminAccount,
        completeInitialAdminSetup,
        selectSharedMember,
        switchSharedMember,
        reloadPortalSettings,
        sendPasswordReset,
        signOutUser,
        refreshProfile,
        canAccessModule,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
