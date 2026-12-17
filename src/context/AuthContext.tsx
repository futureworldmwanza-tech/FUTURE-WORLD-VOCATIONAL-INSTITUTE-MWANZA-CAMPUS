import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db, testFirestoreConnection } from '../lib/firebase';
import {
  getTanzaniaNowParts,
  isAdminOrManager,
  isSuperAdminUser,
  ROLE_PERMISSIONS,
} from '../constants/catalog';
import {
  ensureOfficialCourses,
  getInstitutePortalSettings,
  getSharedGateMeta,
  logActivity,
  normalizeStaffKey,
  resolveStaffAuthIdentifier,
  setOrRotateSharedPassword,
  staffKeyToInternalAuthEmail,
  upsertStaffDirectoryEntry,
  verifyExistingStaffSession,
  verifySharedGateForSession,
} from '../services/firestoreService';
import { setCachedInstituteLogo } from '../components/InstituteLogo';
import type {
  InstitutePortalSettings,
  ModuleId,
  SharedGateMeta,
  SharedStaffSlot,
  StaffMember,
} from '../types/institute';

export type AccessBlockedReason = null | 'not-provisioned' | 'inactive' | 'suspended' | 'profile-error';

interface AuthContextValue {
  firebaseUser: User | null;
  accountProfile: StaffMember | null;
  staffProfile: StaffMember | null;
  portalSettings: InstitutePortalSettings | null;
  sharedGateMeta: SharedGateMeta | null;
  sharedGateVerified: boolean;
  sharedSlots: SharedStaffSlot[];
  activeSharedSlot: SharedStaffSlot | null;
  needsMemberSelection: boolean;
  authLoading: boolean;
  needsBootstrapSetup: boolean;
  accessBlockedReason: AccessBlockedReason;
  authError: string | null;
  clearAuthError: () => void;
  signInWithStaffCredentials: (params: {
    staffId: string;
    staffPassword: string;
    sharedPassword: string;
  }) => Promise<void>;
  completeInitialAdminSetup: (params: {
    staffId: string;
    fullName: string;
    phone: string;
    sharedPassword: string;
  }) => Promise<void>;
  createInitialSuperAdminAccount: (params: {
    staffId: string;
    fullName: string;
    phone: string;
    email?: string;
    staffPassword: string;
    sharedPassword: string;
  }) => Promise<void>;
  verifyOwnerGoogleAndCompleteSetup: (params: {
    staffId: string;
    fullName: string;
    phone: string;
    staffPassword: string;
    sharedPassword: string;
  }) => Promise<void>;
  signInAsOwnerDirectWithGoogle: () => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  reloadSharedGateMeta: () => Promise<void>;
  reloadPortalSettings: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canAccessModule: (moduleId: ModuleId) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OWNER_EMAIL = 'phiderisanthony@gmail.com';

function extractAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : '';
}

function formatAuthErrorMessage(err: unknown): string {
  const code = extractAuthErrorCode(err);
  const raw = err instanceof Error ? err.message : String(err);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Hakuna mtandao wa intaneti. Unganisha intaneti kisha jaribu tena.';
  }

  switch (code) {
    case 'auth/network-request-failed':
      return 'Hitilafu ya mtandao wakati wa kuwasiliana na Firebase Authentication (auth/network-request-failed). Hakikisha intaneti ipo na hakuna ad-blocker/VPN inayozuia googleapis.com.';
    case 'auth/unauthorized-domain':
      return 'Domain ya ukurasa huu haijaongezwa kwenye Firebase Console (Project gen-lang-client-0746467578 -> Authentication -> Settings -> Authorized domains). Unaweza pia kutumia tab ya "Set Super Admin" au kuingia kwa Staff ID + Password + Shared Password.';
    case 'auth/popup-blocked':
      return 'Browser imezuia dirisha la Google (popup-blocked). Ruhusu popups kwenye browser yako kisha jaribu tena, au tumia tab ya "Set Super Admin".';
    case 'auth/popup-closed-by-user':
      return 'Dirisha la Google limefungwa kabla halijakamilika. Jaribu tena.';
    case 'auth/requires-recent-login':
      return 'Kwa usalama wa akaunti, thibitisha kuingia upya (au ruhusu dirisha la Google) kisha jaribu tena.';
    case 'auth/provider-already-linked':
      return 'Akaunti hii tayari ina password. Ingiza password yako ya sasa ili kuibadilisha.';
    case 'auth/credential-already-in-use':
      return 'Taarifa hizi tayari zimetumika kwenye akaunti nyingine.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in imezimwa kwenye Firebase Console. Washa Authentication > Sign-in method > Email/Password kwenye Firebase Console.';
    case 'auth/invalid-email':
      return 'Staff Username / Staff ID si sahihi.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Staff ID au Staff Password si sahihi. Hakikisha Staff ID na Password binafsi ni sahihi (kama hujawahi kujiwekea Staff Password ya Super Admin, iweke kwanza ndani ya Staff Management -> Change My Staff Password).';
    case 'auth/user-disabled':
      return 'Akaunti hii imezimwa. Wasiliana na Super Admin.';
    case 'auth/too-many-requests':
      return 'Majaribio mengi yasiyo sahihi. Subiri dakika chache kisha jaribu tena.';
    case 'auth/weak-password':
      return 'Password ni dhaifu sana. Tumia angalau herufi 8.';
    default:
      return raw || 'Imeshindikana kuingia. Jaribu tena.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accountProfile, setAccountProfile] = useState<StaffMember | null>(null);
  const [portalSettings, setPortalSettings] = useState<InstitutePortalSettings | null>(null);
  const [sharedGateMeta, setSharedGateMeta] = useState<SharedGateMeta | null>(null);
  const [sharedGateVerified, setSharedGateVerified] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsBootstrapSetup, setNeedsBootstrapSetup] = useState(false);
  const [accessBlockedReason, setAccessBlockedReason] = useState<AccessBlockedReason>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggedSessionUid, setLoggedSessionUid] = useState<string | null>(null);

  const pendingSharedPasswordRef = useRef<string | null>(null);
  const pendingStaffKeyRef = useRef<string | null>(null);
  const creatingInitialAdminRef = useRef<boolean>(false);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loadSettingsForActiveUser = useCallback(async () => {
    const settings = await getInstitutePortalSettings();
    setPortalSettings(settings);
    if (settings) {
      setCachedInstituteLogo(settings.logoDataUrl);
    }
  }, []);

  const reloadPortalSettings = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadSettingsForActiveUser();
  }, [loadSettingsForActiveUser]);

  const reloadSharedGateMeta = useCallback(async () => {
    if (!auth.currentUser) return;
    const meta = await getSharedGateMeta();
    setSharedGateMeta(meta);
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
          pendingSharedPasswordRef.current = null;
          pendingStaffKeyRef.current = null;
          setAccountProfile(null);
          setSharedGateVerified(false);
          setAccessBlockedReason('inactive');
          return;
        }
        if (data.status === 'Suspended') {
          pendingSharedPasswordRef.current = null;
          pendingStaffKeyRef.current = null;
          setAccountProfile(null);
          setSharedGateVerified(false);
          setAccessBlockedReason('suspended');
          return;
        }

        const isSuper = isSuperAdminUser(data.role, data.email, false);
        const meta = await getSharedGateMeta();
        const enteredShared = pendingSharedPasswordRef.current;
        pendingSharedPasswordRef.current = null;

        if (meta) {
          if (enteredShared !== null) {
            try {
              await verifySharedGateForSession(user.uid, enteredShared, meta);
            } catch {
              pendingStaffKeyRef.current = null;
              setSharedGateVerified(false);
              setAccountProfile(null);
              setAuthError('Shared Password ya chuo si sahihi. Wasiliana na Super Admin kwa Shared Password sahihi.');
              await signOut(auth);
              return;
            }
          } else {
            const sessionValid = await verifyExistingStaffSession(user.uid, meta.gateVersion);
            if (!sessionValid) {
              pendingStaffKeyRef.current = null;
              setSharedGateVerified(false);
              setAccountProfile(null);
              setAuthError('Shared Password ya chuo imebadilishwa au kikao kimeisha. Ingia tena kwa kutumia Shared Password mpya.');
              await signOut(auth);
              return;
            }
          }
          setSharedGateMeta(meta);
          setSharedGateVerified(true);
        } else {
          // Shared gate has not been initialized yet
          if (!isSuper) {
            pendingStaffKeyRef.current = null;
            setSharedGateVerified(false);
            setAccountProfile(null);
            setAuthError('Shared Password ya chuo bado haijawekwa na Super Admin. Subiri Super Admin aiweke kwanza.');
            await signOut(auth);
            return;
          }

          if (enteredShared !== null) {
            if (enteredShared.length < 8) {
              pendingStaffKeyRef.current = null;
              setSharedGateVerified(false);
              setAccountProfile(null);
              setAuthError('Kwa mara ya kwanza, Shared Password lazima iwe na angalau herufi 8.');
              await signOut(auth);
              return;
            }
            const { gateVersion } = await setOrRotateSharedPassword({
              newSharedPassword: enteredShared,
              actor: data,
            });
            const freshMeta = await getSharedGateMeta();
            setSharedGateMeta(
              freshMeta || {
                gateVersion,
                gateSalt: '',
                updatedAt: null,
                updatedBy: user.uid,
              }
            );
            setSharedGateVerified(true);
          } else {
            // SuperAdmin already signed in before shared_gate was ever created
            setSharedGateMeta(null);
            setSharedGateVerified(true);
          }
        }

        // Non-destructively link a Staff ID for existing legacy SuperAdmin/owner account on first login if not yet set
        const attemptedKey = pendingStaffKeyRef.current;
        pendingStaffKeyRef.current = null;
        if (!data.staffId && user.email) {
          const fallbackKey = normalizeStaffKey(attemptedKey || user.email.split('@')[0] || '');
          if (fallbackKey.length >= 2 && isAdminOrManager(data.role)) {
            try {
              await upsertStaffDirectoryEntry({
                staffKey: fallbackKey,
                authIdentifier: user.email,
                actorUid: user.uid,
              });
              await updateDoc(staffRef, {
                staffId: fallbackKey,
                updatedAt: serverTimestamp(),
              });
              data.staffId = fallbackKey;
            } catch {
              // Non-fatal if non-admin or skipped
            }
          }
        }

        setAccountProfile(data);
        await loadSettingsForActiveUser();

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
            details: `${data.fullName} (${data.staffId || data.email} · ${data.role}) signed in.`,
            targetId: user.uid,
            actorUid: user.uid,
            actorName: data.fullName,
            actorRole: data.role,
          });
        }
        return;
      }

      // Staff document does not exist: only allow bootstrap owner setup if system is uninitialized or owner email
      const bootstrapSnap = await getDoc(doc(db, 'system_settings', 'bootstrap'));
      const isPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      const canTrustEmail = Boolean(user.email && (user.emailVerified || isPasswordProvider));
      const isOwner = Boolean(canTrustEmail && user.email?.toLowerCase() === OWNER_EMAIL);

      if (!bootstrapSnap.exists() || isOwner) {
        setAccountProfile(null);
        setSharedGateVerified(false);
        setNeedsBootstrapSetup(true);
        return;
      }

      pendingSharedPasswordRef.current = null;
      pendingStaffKeyRef.current = null;
      setAccountProfile(null);
      setSharedGateVerified(false);
      setAccessBlockedReason('not-provisioned');
    },
    [loggedSessionUid, loadSettingsForActiveUser]
  );

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (creatingInitialAdminRef.current) {
        return;
      }
      setAuthLoading(true);
      setFirebaseUser(user);
      if (!user) {
        setAccountProfile(null);
        setPortalSettings(null);
        setSharedGateMeta(null);
        setSharedGateVerified(false);
        setNeedsBootstrapSetup(false);
        setAccessBlockedReason(null);
        setAuthLoading(false);
        return;
      }

      try {
        await resolveStaffState(user, true);
      } catch (err) {
        console.error('Error resolving auth profile:', err);
        setAuthError(err instanceof Error ? err.message : 'Imeshindikana kuthibitisha akaunti ya staff.');
        setAccountProfile(null);
        setSharedGateVerified(false);
        setAccessBlockedReason('profile-error');
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, [resolveStaffState]);

  const signInWithStaffCredentials = useCallback(
    async ({
      staffId,
      staffPassword,
      sharedPassword,
    }: {
      staffId: string;
      staffPassword: string;
      sharedPassword: string;
    }) => {
      setAuthError(null);
      if (!staffId.trim() || !staffPassword || !sharedPassword) {
        const msg = 'Jaza Staff Username / Staff ID, Staff Password, na Shared Password.';
        setAuthError(msg);
        throw new Error(msg);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const msg = 'Hakuna mtandao wa intaneti. Unganisha intaneti kisha jaribu tena.';
        setAuthError(msg);
        throw new Error(msg);
      }

      let resolved: { authEmail: string; staffKey: string };
      try {
        resolved = await resolveStaffAuthIdentifier(staffId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Staff Username / Staff ID si sahihi.';
        setAuthError(msg);
        throw err;
      }

      pendingSharedPasswordRef.current = sharedPassword;
      pendingStaffKeyRef.current = resolved.staffKey;

      try {
        await signInWithEmailAndPassword(auth, resolved.authEmail, staffPassword);
      } catch (err) {
        if (extractAuthErrorCode(err) === 'auth/network-request-failed') {
          await new Promise((resolve) => setTimeout(resolve, 600));
          try {
            await signInWithEmailAndPassword(auth, resolved.authEmail, staffPassword);
            return;
          } catch (retryErr) {
            pendingSharedPasswordRef.current = null;
            pendingStaffKeyRef.current = null;
            setAuthError(formatAuthErrorMessage(retryErr));
            throw retryErr;
          }
        }
        pendingSharedPasswordRef.current = null;
        pendingStaffKeyRef.current = null;
        setAuthError(formatAuthErrorMessage(err));
        throw err;
      }
    },
    []
  );

  const completeInitialAdminSetup = useCallback(
    async ({
      staffId,
      fullName,
      phone,
      sharedPassword,
    }: {
      staffId: string;
      fullName: string;
      phone: string;
      sharedPassword: string;
    }) => {
      if (!auth.currentUser) throw new Error('Ingia kwanza.');
      const user = auth.currentUser;
      const email = (user.email || '').toLowerCase();
      if (!email) throw new Error('Akaunti ya Super Admin inahitajika.');

      const cleanStaffKey = normalizeStaffKey(staffId || email.split('@')[0] || 'superadmin');
      if (cleanStaffKey.length < 2) {
        throw new Error('Staff Username / Staff ID lazima iwe na angalau herufi 2.');
      }
      if (sharedPassword.length < 8) {
        throw new Error('Shared Password ya chuo lazima iwe na angalau herufi 8.');
      }

      const bootstrapRef = doc(db, 'system_settings', 'bootstrap');
      const adminsRef = doc(db, 'admins', user.uid);
      const staffRef = doc(db, 'staff', user.uid);

      const [bootstrapSnap, adminsSnap, staffSnap] = await Promise.all([
        getDoc(bootstrapRef),
        getDoc(adminsRef),
        getDoc(staffRef),
      ]);

      const tz = getTanzaniaNowParts();
      const existingStaffData = staffSnap.exists() ? (staffSnap.data() as StaffMember) : null;

      // If shared_gate already exists and user is updating an existing staff record, verify/rotate session first
      const existingMeta = existingStaffData ? await getSharedGateMeta() : null;
      if (existingStaffData && existingMeta) {
        if (isSuperAdminUser(existingStaffData.role, email, false)) {
          await setOrRotateSharedPassword({
            newSharedPassword: sharedPassword,
            actor: { ...existingStaffData, role: 'SuperAdmin' },
          });
        } else {
          await verifySharedGateForSession(user.uid, sharedPassword, existingMeta);
        }
      }

      const batch = writeBatch(db);
      if (!bootstrapSnap.exists()) {
        batch.set(bootstrapRef, {
          adminInitialized: true,
          adminUid: user.uid,
          adminEmail: email,
          initializedAt: serverTimestamp(),
        });
      }

      if (!adminsSnap.exists()) {
        batch.set(adminsRef, {
          uid: user.uid,
          email,
          createdAt: serverTimestamp(),
        });
      }

      if (staffSnap.exists()) {
        batch.update(staffRef, {
          staffId: cleanStaffKey,
          fullName: fullName.trim() || existingStaffData?.fullName || 'Super Admin',
          email: existingStaffData?.email || email,
          phone: phone.trim() || existingStaffData?.phone || '',
          role: 'SuperAdmin',
          status: 'Active',
          assignedCourses: Array.isArray(existingStaffData?.assignedCourses) ? existingStaffData.assignedCourses : [],
          createdBy: existingStaffData?.createdBy || user.uid,
          updatedAt: serverTimestamp(),
          lastLoginAt: `${tz.dateStr} ${tz.timeStr} EAT`,
        });
      } else {
        const superAdminProfile: StaffMember = {
          uid: user.uid,
          staffId: cleanStaffKey,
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
        };
        batch.set(staffRef, superAdminProfile);
      }

      await batch.commit();

      pendingSharedPasswordRef.current = sharedPassword;
      pendingStaffKeyRef.current = cleanStaffKey;
      await resolveStaffState(user, false);

      if (auth.currentUser && auth.currentUser.uid === user.uid) {
        try {
          await upsertStaffDirectoryEntry({
            staffKey: cleanStaffKey,
            authIdentifier: email,
            actorUid: user.uid,
          });
        } catch {
          // Non-fatal if already stored
        }
      }
    },
    [resolveStaffState]
  );

  const createInitialSuperAdminAccount = useCallback(
    async ({
      staffId,
      fullName,
      phone,
      email,
      staffPassword,
      sharedPassword,
    }: {
      staffId: string;
      fullName: string;
      phone: string;
      email?: string;
      staffPassword: string;
      sharedPassword: string;
    }) => {
      setAuthError(null);
      const cleanStaffKey = normalizeStaffKey(staffId);
      if (cleanStaffKey.length < 2) {
        const msg = 'Staff Username / Staff ID lazima iwe na angalau herufi/namba 2.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (!fullName.trim() || fullName.trim().length < 2) {
        const msg = 'Weka jina kamili la Super Admin.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (staffPassword.length < 8) {
        const msg = 'Staff Password ya Super Admin lazima iwe na angalau herufi 8.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (sharedPassword.length < 8) {
        const msg = 'College Shared Password lazima iwe na angalau herufi 8.';
        setAuthError(msg);
        throw new Error(msg);
      }

      const trimmedEmail = (email || '').trim().toLowerCase();
      let authIdentifier = trimmedEmail || staffKeyToInternalAuthEmail(cleanStaffKey);

      creatingInitialAdminRef.current = true;
      let createdUser: User | null = null;
      try {
        let cred;
        try {
          cred = await createUserWithEmailAndPassword(auth, authIdentifier, staffPassword);
        } catch (createErr) {
          if (!trimmedEmail && extractAuthErrorCode(createErr) === 'auth/email-already-in-use') {
            authIdentifier = staffKeyToInternalAuthEmail(cleanStaffKey, Date.now().toString(36).slice(-4));
            cred = await createUserWithEmailAndPassword(auth, authIdentifier, staffPassword);
          } else {
            throw createErr;
          }
        }
        createdUser = cred.user;
        await completeInitialAdminSetup({
          staffId: cleanStaffKey,
          fullName: fullName.trim(),
          phone: phone.trim(),
          sharedPassword,
        });
        setFirebaseUser(auth.currentUser);
      } catch (err) {
        const code = extractAuthErrorCode(err);
        const rawMsg = err instanceof Error ? err.message : String(err);
        const isPermDenied =
          rawMsg.toLowerCase().includes('permission') ||
          rawMsg.toLowerCase().includes('insufficient permissions') ||
          (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'permission-denied');

        if (createdUser) {
          try {
            await createdUser.delete();
          } catch {
            // ignore delete failure
          }
          try {
            await signOut(auth);
          } catch {
            // ignore signout failure
          }
          setFirebaseUser(null);
          setAccountProfile(null);
          setSharedGateVerified(false);
          setNeedsBootstrapSetup(false);
          setAccessBlockedReason(null);
        }

        if (isPermDenied) {
          const msg = `Imeshindikana kuhifadhi kwenye Firestore (${rawMsg.slice(0, 140)}). Kama tatizo linaendelea, tumia kitufe cha kijani "Ingia kama Owner (phiderisanthony@gmail.com) → Fungua Staff Management" hapa chini.`;
          setAuthError(msg);
          throw new Error(msg);
        }
        if (code === 'auth/email-already-in-use') {
          const msg =
            'Email uliyoandika tayari ipo kwenye Firebase! Acha kisanduku cha Email wazi kabisa kisha bonyeza tena "Create Super Admin & Set Shared Password".';
          setAuthError(msg);
          throw new Error(msg);
        }

        const formatted = formatAuthErrorMessage(err);
        setAuthError(formatted);
        throw new Error(formatted);
      } finally {
        creatingInitialAdminRef.current = false;
        setAuthLoading(false);
      }
    },
    [completeInitialAdminSetup]
  );

  const verifyOwnerGoogleAndCompleteSetup = useCallback(
    async ({
      staffId,
      fullName,
      phone,
      staffPassword,
      sharedPassword,
    }: {
      staffId: string;
      fullName: string;
      phone: string;
      staffPassword: string;
      sharedPassword: string;
    }) => {
      setAuthError(null);
      const cleanStaffKey = normalizeStaffKey(staffId);
      if (cleanStaffKey.length < 2) {
        const msg = 'Staff Username / Staff ID lazima iwe na angalau herufi/namba 2.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (!fullName.trim() || fullName.trim().length < 2) {
        const msg = 'Weka jina kamili la Super Admin.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (staffPassword.length < 8) {
        const msg = 'Staff Password ya Super Admin lazima iwe na angalau herufi 8.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (sharedPassword.length < 8) {
        const msg = 'College Shared Password lazima iwe na angalau herufi 8.';
        setAuthError(msg);
        throw new Error(msg);
      }

      creatingInitialAdminRef.current = true;
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
        const user = cred.user;
        const email = (user.email || '').toLowerCase();

        const bootstrapSnap = await getDoc(doc(db, 'system_settings', 'bootstrap'));
        if (bootstrapSnap.exists() && email !== OWNER_EMAIL) {
          await signOut(auth);
          setFirebaseUser(null);
          const msg = `Akaunti ya Google uliyochagua (${email || 'unknown'}) si ya Owner (${OWNER_EMAIL}).`;
          setAuthError(msg);
          throw new Error(msg);
        }

        const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
        if (email) {
          if (!hasPasswordProvider) {
            await linkWithCredential(user, EmailAuthProvider.credential(email, staffPassword));
          } else {
            await updatePassword(user, staffPassword);
          }
        }

        await completeInitialAdminSetup({
          staffId: cleanStaffKey,
          fullName: fullName.trim() || user.displayName || 'Super Admin',
          phone: phone.trim(),
          sharedPassword,
        });
        setFirebaseUser(auth.currentUser);
      } catch (err) {
        const code = extractAuthErrorCode(err);
        if (code === 'auth/operation-not-allowed') {
          const msg =
            'Email/Password sign-in bado haijawashwa kwenye Firebase Console. Fungua Firebase Console > Authentication > Sign-in method > washa Email/Password > Save, kisha jaribu tena.';
          setAuthError(msg);
          throw new Error(msg);
        }
        if (code === 'auth/popup-closed-by-user') {
          const msg = 'Dirisha la Google limefungwa kabla ya kuthibitisha.';
          setAuthError(msg);
          throw new Error(msg);
        }
        const formatted = formatAuthErrorMessage(err);
        setAuthError(formatted);
        throw new Error(formatted);
      } finally {
        creatingInitialAdminRef.current = false;
        setAuthLoading(false);
      }
    },
    [completeInitialAdminSetup]
  );

  const signInAsOwnerDirectWithGoogle = useCallback(async () => {
    setAuthError(null);
    creatingInitialAdminRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const user = cred.user;
      const email = (user.email || '').toLowerCase();

      if (email !== OWNER_EMAIL) {
        await signOut(auth);
        setFirebaseUser(null);
        const msg = `Akaunti ya Google uliyochagua (${email || 'unknown'}) si ya Owner (${OWNER_EMAIL}).`;
        setAuthError(msg);
        throw new Error(msg);
      }

      const bootstrapRef = doc(db, 'system_settings', 'bootstrap');
      const adminsRef = doc(db, 'admins', user.uid);
      const staffRef = doc(db, 'staff', user.uid);
      const gateRef = doc(db, 'system_settings', 'shared_gate');

      const [bootstrapSnap, adminsSnap, staffSnap] = await Promise.all([
        getDoc(bootstrapRef),
        getDoc(adminsRef),
        getDoc(staffRef),
      ]);

      let gateSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
      try {
        gateSnap = await getDoc(gateRef);
      } catch {
        gateSnap = null;
      }

      const tz = getTanzaniaNowParts();
      const existingStaff = staffSnap.exists() ? (staffSnap.data() as StaffMember) : null;
      const cleanStaffKey = normalizeStaffKey(existingStaff?.staffId || 'superadmin');

      if (gateSnap?.exists() && existingStaff && existingStaff.status === 'Active') {
        const gData = gateSnap.data() as { gateVersion: number; gateHash: string };
        await setDoc(doc(db, 'staff_sessions', user.uid), {
          uid: user.uid,
          gateVersion: gData.gateVersion,
          gateHash: gData.gateHash,
          updatedAt: serverTimestamp(),
        });
      }

      const batch = writeBatch(db);
      if (!bootstrapSnap.exists()) {
        batch.set(bootstrapRef, {
          adminInitialized: true,
          adminUid: user.uid,
          adminEmail: email,
          initializedAt: serverTimestamp(),
        });
      }
      if (!adminsSnap.exists()) {
        batch.set(adminsRef, {
          uid: user.uid,
          email,
          createdAt: serverTimestamp(),
        });
      }
      if (!staffSnap.exists()) {
        batch.set(staffRef, {
          uid: user.uid,
          staffId: cleanStaffKey,
          fullName: user.displayName || 'System Super Admin',
          email,
          phone: '',
          role: 'SuperAdmin',
          status: 'Active',
          assignedCourses: [],
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: `${tz.dateStr} ${tz.timeStr} EAT`,
        });
      } else if (existingStaff && (existingStaff.role !== 'SuperAdmin' || existingStaff.status !== 'Active')) {
        batch.update(staffRef, {
          staffId: cleanStaffKey,
          role: 'SuperAdmin',
          status: 'Active',
          assignedCourses: Array.isArray(existingStaff.assignedCourses) ? existingStaff.assignedCourses : [],
          createdBy: existingStaff.createdBy || user.uid,
          updatedAt: serverTimestamp(),
          lastLoginAt: `${tz.dateStr} ${tz.timeStr} EAT`,
        });
      }
      await batch.commit();

      if (gateSnap?.exists() && (!existingStaff || existingStaff.status !== 'Active')) {
        const gData = gateSnap.data() as { gateVersion: number; gateHash: string };
        await setDoc(doc(db, 'staff_sessions', user.uid), {
          uid: user.uid,
          gateVersion: gData.gateVersion,
          gateHash: gData.gateHash,
          updatedAt: serverTimestamp(),
        });
      }

      pendingSharedPasswordRef.current = null;
      pendingStaffKeyRef.current = cleanStaffKey;
      setFirebaseUser(user);
      await resolveStaffState(user, true);

      try {
        await upsertStaffDirectoryEntry({
          staffKey: cleanStaffKey,
          authIdentifier: email,
          actorUid: user.uid,
        });
      } catch {
        // non-fatal
      }
    } catch (err) {
      const code = extractAuthErrorCode(err);
      if (code === 'auth/popup-closed-by-user') {
        const msg = 'Dirisha la Google limefungwa kabla ya kuthibitisha.';
        setAuthError(msg);
        throw new Error(msg);
      }
      const formatted = formatAuthErrorMessage(err);
      setAuthError(formatted);
      throw new Error(formatted);
    } finally {
      creatingInitialAdminRef.current = false;
      setAuthLoading(false);
    }
  }, [resolveStaffState]);

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error('Hakuna kikao hai cha mtumiaji.');
      }
      if (!newPassword || newPassword.length < 8) {
        throw new Error('Password mpya lazima iwe na angalau herufi 8.');
      }

      const email = user.email;
      const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      const hasGoogleProvider = user.providerData.some((p) => p.providerId === 'google.com');

      const reauthWithGoogle = async () => {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ login_hint: email });
        await reauthenticateWithPopup(user, provider, browserPopupRedirectResolver);
      };

      try {
        if (!hasPasswordProvider) {
          const newCred = EmailAuthProvider.credential(email, newPassword);
          try {
            await linkWithCredential(user, newCred);
          } catch (linkErr) {
            const code = extractAuthErrorCode(linkErr);
            if (code === 'auth/requires-recent-login' && hasGoogleProvider) {
              await reauthWithGoogle();
              await linkWithCredential(user, newCred);
            } else if (code === 'auth/provider-already-linked') {
              try {
                await updatePassword(user, newPassword);
              } catch (updErr) {
                if (extractAuthErrorCode(updErr) === 'auth/requires-recent-login' && hasGoogleProvider) {
                  await reauthWithGoogle();
                  await updatePassword(user, newPassword);
                } else {
                  throw updErr;
                }
              }
            } else {
              throw linkErr;
            }
          }
        } else if (currentPassword.trim()) {
          const cred = EmailAuthProvider.credential(email, currentPassword);
          try {
            await reauthenticateWithCredential(user, cred);
          } catch (reauthErr) {
            const code = extractAuthErrorCode(reauthErr);
            if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
              throw new Error('Password ya sasa uliyoingiza si sahihi.');
            }
            throw reauthErr;
          }
          try {
            await updatePassword(user, newPassword);
          } catch (updErr) {
            if (extractAuthErrorCode(updErr) === 'auth/requires-recent-login') {
              await reauthenticateWithCredential(user, cred);
              await updatePassword(user, newPassword);
            } else {
              throw updErr;
            }
          }
        } else if (hasGoogleProvider) {
          await reauthWithGoogle();
          await updatePassword(user, newPassword);
        } else {
          throw new Error('Weka password yako ya sasa.');
        }

        try {
          await user.reload();
          setFirebaseUser(auth.currentUser);
        } catch {
          // non-fatal reload
        }

        if (accountProfile) {
          try {
            await logActivity({
              action: 'Changed Own Password',
              category: 'auth',
              details: `${accountProfile.fullName} (${accountProfile.staffId || accountProfile.email}) updated their personal password.`,
              targetId: accountProfile.uid,
              actorUid: accountProfile.uid,
              actorName: accountProfile.fullName,
              actorRole: accountProfile.role,
            });
          } catch {
            // non-fatal activity log
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith('Password ya sasa') || msg.startsWith('Weka password')) {
          throw err;
        }
        throw new Error(formatAuthErrorMessage(err));
      }
    },
    [accountProfile]
  );

  const signOutUser = useCallback(async () => {
    if (firebaseUser && accountProfile) {
      await logActivity({
        action: 'Staff Sign Out',
        category: 'auth',
        details: `${accountProfile.fullName} (${accountProfile.role}) signed out.`,
        targetId: firebaseUser.uid,
        actorUid: firebaseUser.uid,
        actorName: accountProfile.fullName,
        actorRole: accountProfile.role,
      });
    }
    pendingSharedPasswordRef.current = null;
    pendingStaffKeyRef.current = null;
    setLoggedSessionUid(null);
    setAccountProfile(null);
    setPortalSettings(null);
    setSharedGateMeta(null);
    setSharedGateVerified(false);
    setAccessBlockedReason(null);
    setNeedsBootstrapSetup(false);
    await signOut(auth);
  }, [firebaseUser, accountProfile]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await resolveStaffState(auth.currentUser, false);
    }
  }, [resolveStaffState]);

  const staffProfile = sharedGateVerified ? accountProfile : null;

  const canAccessModule = useCallback(
    (moduleId: ModuleId) => {
      if (!staffProfile || staffProfile.status !== 'Active') return false;
      if (moduleId === 'staff-management') {
        return (
          isSuperAdminUser(staffProfile.role, staffProfile.email, false) ||
          staffProfile.role === 'Admin'
        );
      }
      return ROLE_PERMISSIONS[staffProfile.role]?.includes(moduleId) ?? false;
    },
    [staffProfile]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        accountProfile,
        staffProfile,
        portalSettings,
        sharedGateMeta,
        sharedGateVerified,
        sharedSlots: [],
        activeSharedSlot: null,
        needsMemberSelection: false,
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
        changeOwnPassword,
        reloadSharedGateMeta,
        reloadPortalSettings,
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
