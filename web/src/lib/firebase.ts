// Firebase integration for Niket: Google Authentication + Firestore profile storage.
// Phone OTP helpers remain available when a project also enables Phone Auth in the Firebase Console.
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type Auth,
  type ConfirmationResult,
  type RecaptchaVerifier,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../../firebase-applet-config.json';

export type AuthPortal = 'management' | 'resident' | 'register' | 'platform';

// Schema limits kept strictly synchronized with firebase-blueprint.json and firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const HTTPS_PATTERN = /^https:\/\/.+/;
const MAX_UID_LEN = 128;
const MAX_DISPLAY_NAME_LEN = 120;
const MAX_PHOTO_URL_LEN = 2048;
const MAX_EMAIL_LEN = 254;
const MAX_PHONE_LEN = 20;
const MAX_ISSUE_LEN = 160;
const MAX_LOCATION_LEN = 80;
const MAX_BLOCK_LEN = 20;
const MAX_NOTICE_TITLE_LEN = 160;
const MAX_NOTICE_BODY_LEN = 2000;
const MAX_NOTICE_AUDIENCE_LEN = 40;
const MAX_APARTMENT_NAME_LEN = 160;
const MAX_CITY_LEN = 80;
const MAX_APP_REF_LEN = 40;
const QUERY_LIMIT = 50;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

interface FirebaseSettings {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  firestoreDatabaseId?: string;
  /** Set true once the sample accounts' numbers are added as test numbers in Firebase, to show the sample chips. */
  sampleTestNumbers?: boolean;
}

const hasAppletConfig = !!(
  firebaseAppletConfig &&
  typeof firebaseAppletConfig.apiKey === 'string' &&
  /^AIza[0-9A-Za-z_-]{30,}$/.test(firebaseAppletConfig.apiKey) &&
  typeof firebaseAppletConfig.projectId === 'string' &&
  firebaseAppletConfig.projectId.length > 0 &&
  typeof firebaseAppletConfig.firestoreDatabaseId === 'string' &&
  firebaseAppletConfig.firestoreDatabaseId.length > 0
);

export const app: FirebaseApp | null = hasAppletConfig
  ? (getApps().length > 0 ? getApp() : initializeApp(firebaseAppletConfig))
  : null;

export const db: Firestore | null = app && firebaseAppletConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseAppletConfig.firestoreDatabaseId)
  : null;

export const auth: Auth | null = app ? getAuth(app) : null;
if (auth) auth.languageCode = 'en';

export const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (!db || connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

let settings: FirebaseSettings | null = null;
export const firebaseSettings = () => settings;
export const usingFirebase = () => settings !== null;
export const googleAuthAvailable = () => auth !== null;

const valid = (c: Partial<FirebaseSettings> | null | undefined): c is FirebaseSettings =>
  !!c &&
  typeof c.apiKey === 'string' && /^AIza[0-9A-Za-z_-]{30,}$/.test(c.apiKey) &&
  typeof c.authDomain === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.authDomain) &&
  typeof c.projectId === 'string' && /^[a-z0-9-]{4,40}$/.test(c.projectId) &&
  typeof c.appId === 'string' && /^\d+:\d+:web:[0-9a-f]+$/i.test(c.appId);

/** Looks for optional Phone OTP Firebase settings once, before the app starts. Never throws. */
export async function loadFirebaseSettings(): Promise<void> {
  if (db) void testConnection();
  const env = import.meta.env;
  const fromEnv = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    sampleTestNumbers: env.VITE_FIREBASE_SAMPLE_TEST_NUMBERS === '1',
  };
  if (valid(fromEnv)) {
    settings = fromEnv;
    return;
  }
  if (!/^https?:$/.test(window.location.protocol)) return;
  try {
    const r = await fetch('./firebase-config.json', { cache: 'no-store' });
    if (!r.ok) return;
    const c = (await r.json()) as Partial<FirebaseSettings>;
    if (valid(c)) {
      settings = {
        apiKey: c.apiKey,
        authDomain: c.authDomain,
        projectId: c.projectId,
        appId: c.appId,
        sampleTestNumbers: c.sampleTestNumbers === true,
      };
    } else {
      console.warn('firebase-config.json was found but is incomplete; using the built-in preview sign-in.');
    }
  } catch {
    /* keep built-in preview OTP sign-in */
  }
}

/** An error whose message is written for the person signing in. */
export class SignInError extends Error {
  userMessage: string;
  constructor(m: string) {
    super(m);
    this.userMessage = m;
  }
}

const host = () => window.location.hostname;
function explain(e: unknown): SignInError {
  const code = (e as { code?: string })?.code ?? '';
  const m: Record<string, string> = {
    'auth/popup-closed-by-user': 'Sign-in was cancelled before finishing.',
    'auth/cancelled-popup-request': 'Another sign-in window is already open.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
    'auth/invalid-phone-number': 'Enter a valid 10-digit Indian mobile number.',
    'auth/missing-phone-number': 'Enter your mobile number.',
    'auth/too-many-requests': 'Too many attempts from this device. Wait a few minutes and try again.',
    'auth/quota-exceeded': 'The Firebase project has used up its texts for today. Try a test number, or try again tomorrow.',
    'auth/invalid-verification-code': 'That code is wrong. Check it, or send a new one.',
    'auth/code-expired': 'That code has expired. Send a new one.',
    'auth/missing-verification-code': 'Enter the 6-digit code.',
    'auth/operation-not-allowed': 'This sign-in method is switched off in Firebase. Enable it under Authentication → Sign-in method.',
    'auth/billing-not-enabled': 'Real texts need billing on the Firebase project. Test numbers work without it.',
    'auth/invalid-api-key': 'The Firebase API key is invalid. Check your project settings.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The Firebase API key is invalid. Check your project settings.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your internet connection.',
    'auth/unauthorized-domain': `Firebase doesn't allow sign-in from ${host()}. Add it under Authentication → Settings → Authorized domains.`,
    'auth/invalid-app-credential': `Firebase won't text real numbers from ${host()}. Use a test number added in Firebase, or a real domain.`,
    'auth/captcha-check-failed': `Firebase's robot check failed on ${host()}. Use a test number added in Firebase, or reload and try again.`,
    'auth/admin-restricted-operation': "This Firebase project only allows existing users. Check the project's user settings.",
  };
  if (m[code]) return new SignInError(m[code]);
  if (/region|sms.*(not|un)allowed|SMS_REGION/i.test(String((e as Error)?.message))) {
    return new SignInError("Firebase isn't allowed to text India yet. Set Authentication → Settings → SMS region policy.");
  }
  return new SignInError(code ? `Firebase couldn't sign you in (${code.replace('auth/', '')}).` : "Firebase couldn't sign you in. Try again.");
}

function clamp(value: string, max: number): string {
  return value.trim().slice(0, max);
}

let profileSyncInFlight: Promise<void> | null = null;
let syncedProfileUid: string | null = null;

/** True when a verified Firebase user and Firestore database are ready for syncing. */
export function canSyncToFirestore(): boolean {
  return Boolean(db && auth?.currentUser?.emailVerified && ID_PATTERN.test(auth.currentUser.uid));
}

async function ensureUserProfile(user: FirebaseUser, portal: AuthPortal = 'management'): Promise<void> {
  if (syncedProfileUid === user.uid) return;
  if (profileSyncInFlight) {
    await profileSyncInFlight;
    return;
  }
  await syncFirebaseUserProfile(user, portal);
}

/**
 * Sync the signed-in user's non-PII profile (/users/{uid}) and isolated PII (/users/{uid}/private/info).
 * Strictly enforces firebase-blueprint.json boundaries before writing.
 */
export async function syncFirebaseUserProfile(user: FirebaseUser, portal: AuthPortal): Promise<void> {
  if (!db || !user.emailVerified) return;
  const uid = user.uid;
  if (!ID_PATTERN.test(uid) || uid.length > MAX_UID_LEN) return;

  const task = (async () => {
    if (!db) return;

  const displayName = clamp(user.displayName || user.email?.split('@')[0] || 'Niket Member', MAX_DISPLAY_NAME_LEN) || 'Niket Member';
  const rawPhoto = user.photoURL?.trim() ?? '';
  const photoURL = rawPhoto && rawPhoto.length <= MAX_PHOTO_URL_LEN && HTTPS_PATTERN.test(rawPhoto) ? rawPhoto : undefined;
  const email = user.email ? clamp(user.email, MAX_EMAIL_LEN) : undefined;
  const phone = user.phoneNumber ? clamp(user.phoneNumber, MAX_PHONE_LEN) : undefined;
  const provider: 'google.com' | 'phone' = user.providerData.some((p) => p.providerId === 'google.com') ? 'google.com' : 'phone';

  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const profileRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');

  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!existingSnap.exists()) {
    const profileDoc: Record<string, unknown> = {
      uid,
      displayName,
      lastPortal: portal,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) profileDoc.photoURL = photoURL;

    const privateDoc: Record<string, unknown> = {
      uid,
      emailVerified: Boolean(user.emailVerified),
      provider,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (email) privateDoc.email = email;
    if (phone) privateDoc.phone = phone;

    try {
      const batch = writeBatch(db);
      batch.set(profileRef, profileDoc);
      batch.set(privateRef, privateDoc);
      await batch.commit();
      syncedProfileUid = uid;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }
    return;
  }

  const data = existingSnap.data();
  const patch: Record<string, unknown> = {};
  if (data.displayName !== displayName) patch.displayName = displayName;
  if (photoURL && data.photoURL !== photoURL) patch.photoURL = photoURL;
  if (data.lastPortal !== portal) patch.lastPortal = portal;

  if (Object.keys(patch).length > 0) {
    patch.updatedAt = serverTimestamp();
    try {
      await updateDoc(profileRef, patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  }

  try {
    const privSnap = await getDoc(privateRef);
    if (privSnap.exists()) {
      const priv = privSnap.data();
      const privPatch: Record<string, unknown> = {};
      if (email && priv.email !== email) privPatch.email = email;
      if (priv.emailVerified !== Boolean(user.emailVerified)) privPatch.emailVerified = Boolean(user.emailVerified);
      if (phone && priv.phone !== phone) privPatch.phone = phone;
      if (priv.provider !== provider) privPatch.provider = provider;
      if (Object.keys(privPatch).length > 0) {
        privPatch.updatedAt = serverTimestamp();
        await updateDoc(privateRef, privPatch);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privatePath);
  }
    syncedProfileUid = uid;
  })();

  profileSyncInFlight = task;
  try {
    await task;
  } finally {
    if (profileSyncInFlight === task) profileSyncInFlight = null;
  }
}

export type FirestoreComplaintStatus = 'unassigned' | 'assigned' | 'in_progress' | 'resolved';
export interface FirestoreComplaintInput {
  id: string;
  ticketNo: number;
  issue: string;
  location: string;
  block?: string;
  status: FirestoreComplaintStatus;
}

export interface FirestoreComplaintRecord extends FirestoreComplaintInput {
  uid: string;
  createdAt?: string;
}

export interface FirestoreNoticeInput {
  id: string;
  title: string;
  body?: string;
  audience: string;
}

export interface FirestoreNoticeRecord extends FirestoreNoticeInput {
  uid: string;
  createdAt?: string;
}

export type FirestoreAppStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'more_info'
  | 'approved'
  | 'provisioning'
  | 'active'
  | 'rejected'
  | 'withdrawn';

export interface FirestoreApplicationInput {
  id: string;
  apartmentName?: string;
  city?: string;
  status: FirestoreAppStatus;
  step: number;
  ref?: string;
}

export interface FirestoreApplicationRecord extends FirestoreApplicationInput {
  uid: string;
  createdAt?: string;
  updatedAt?: string;
}

const VALID_COMPLAINT_STATUSES = new Set<FirestoreComplaintStatus>(['unassigned', 'assigned', 'in_progress', 'resolved']);
const VALID_APP_STATUSES = new Set<FirestoreAppStatus>([
  'draft',
  'submitted',
  'under_review',
  'more_info',
  'approved',
  'provisioning',
  'active',
  'rejected',
  'withdrawn',
]);

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof value === 'string') return value;
  return undefined;
}

/** Create or update a user-owned complaint record under /users/{uid}/complaints/{id}. */
export async function syncComplaintToFirestore(input: FirestoreComplaintInput): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const user = auth.currentUser;
  const uid = user.uid;
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(input.id)) return;

  const issue = clamp(input.issue, MAX_ISSUE_LEN) || 'Issue';
  const location = clamp(input.location, MAX_LOCATION_LEN) || 'Common area';
  const block = input.block ? clamp(input.block, MAX_BLOCK_LEN) : undefined;
  const status: FirestoreComplaintStatus = VALID_COMPLAINT_STATUSES.has(input.status) ? input.status : 'unassigned';
  const ticketNo = Math.max(1, Math.floor(Number(input.ticketNo) || 1));
  const path = `users/${uid}/complaints/${input.id}`;
  const ref = doc(db, 'users', uid, 'complaints', input.id);

  await ensureUserProfile(user);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const payload: Record<string, unknown> = {
      uid,
      id: input.id,
      ticketNo,
      issue,
      location,
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (block) payload.block = block;
    try {
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  const prev = snap.data();
  if (prev.status === 'resolved') return; // firestore.rules forbids modifying resolved complaints
  const patch: Record<string, unknown> = {};
  if (prev.issue !== issue) patch.issue = issue;
  if (prev.location !== location) patch.location = location;
  if (block && prev.block !== block) patch.block = block;
  if (prev.status !== status) patch.status = status;
  if (Object.keys(patch).length === 0) return;

  patch.updatedAt = serverTimestamp();
  try {
    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Create an immutable user-owned notice under /users/{uid}/notices/{id}. */
export async function syncNoticeToFirestore(input: FirestoreNoticeInput): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const user = auth.currentUser;
  const uid = user.uid;
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(input.id)) return;

  const title = clamp(input.title, MAX_NOTICE_TITLE_LEN) || 'Notice';
  const body = input.body ? clamp(input.body, MAX_NOTICE_BODY_LEN) : undefined;
  const audience = clamp(input.audience, MAX_NOTICE_AUDIENCE_LEN) || 'all';
  const path = `users/${uid}/notices/${input.id}`;
  const ref = doc(db, 'users', uid, 'notices', input.id);

  await ensureUserProfile(user);

  const payload: Record<string, unknown> = {
    uid,
    id: input.id,
    title,
    audience,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (body) payload.body = body;

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Create or update a user-owned apartment registration application under /users/{uid}/applications/{id}. */
export async function syncApplicationToFirestore(input: FirestoreApplicationInput): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const user = auth.currentUser;
  const uid = user.uid;
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(input.id)) return;

  const apartmentName = input.apartmentName ? clamp(input.apartmentName, MAX_APARTMENT_NAME_LEN) : undefined;
  const city = input.city ? clamp(input.city, MAX_CITY_LEN) : undefined;
  const appRef = input.ref ? clamp(input.ref, MAX_APP_REF_LEN) : undefined;
  const status: FirestoreAppStatus = VALID_APP_STATUSES.has(input.status) ? input.status : 'draft';
  const step = Math.min(6, Math.max(1, Math.floor(Number(input.step) || 1)));
  const path = `users/${uid}/applications/${input.id}`;
  const docRef = doc(db, 'users', uid, 'applications', input.id);

  await ensureUserProfile(user);

  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const payload: Record<string, unknown> = {
      uid,
      id: input.id,
      status,
      step,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (apartmentName) payload.apartmentName = apartmentName;
    if (city) payload.city = city;
    if (appRef) payload.ref = appRef;
    try {
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  const prev = snap.data();
  if (prev.status === 'active' || prev.status === 'rejected' || prev.status === 'withdrawn') return;
  const patch: Record<string, unknown> = {};
  if (apartmentName && prev.apartmentName !== apartmentName) patch.apartmentName = apartmentName;
  if (city && prev.city !== city) patch.city = city;
  if (prev.status !== status) patch.status = status;
  if (prev.step !== step) patch.step = step;
  if (appRef && prev.ref !== appRef) patch.ref = appRef;
  if (Object.keys(patch).length === 0) return;

  patch.updatedAt = serverTimestamp();
  try {
    await updateDoc(docRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Load the signed-in user's saved complaints, notices, and applications from Firestore with bounded queries. */
export async function loadUserRecordsFromFirestore(): Promise<{
  complaints: FirestoreComplaintRecord[];
  notices: FirestoreNoticeRecord[];
  applications: FirestoreApplicationRecord[];
}> {
  if (!db || !auth?.currentUser?.emailVerified) {
    return { complaints: [], notices: [], applications: [] };
  }
  const uid = auth.currentUser.uid;
  if (!ID_PATTERN.test(uid)) {
    return { complaints: [], notices: [], applications: [] };
  }

  const readSub = async (name: string) => {
    const path = `users/${uid}/${name}`;
    try {
      const q = query(collection(db, 'users', uid, name), where('uid', '==', uid), limit(QUERY_LIMIT));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [rawComplaints, rawNotices, rawApps] = await Promise.all([
    readSub('complaints'),
    readSub('notices'),
    readSub('applications'),
  ]);

  const complaints: FirestoreComplaintRecord[] = rawComplaints
    .filter((d) => typeof d.id === 'string' && typeof d.issue === 'string' && typeof d.location === 'string')
    .map((d) => ({
      uid,
      id: String(d.id),
      ticketNo: Math.max(1, Number(d.ticketNo) || 1),
      issue: String(d.issue),
      location: String(d.location),
      block: typeof d.block === 'string' ? d.block : undefined,
      status: VALID_COMPLAINT_STATUSES.has(d.status as FirestoreComplaintStatus)
        ? (d.status as FirestoreComplaintStatus)
        : 'unassigned',
      createdAt: toIsoDate(d.createdAt),
    }));

  const notices: FirestoreNoticeRecord[] = rawNotices
    .filter((d) => typeof d.id === 'string' && typeof d.title === 'string')
    .map((d) => ({
      uid,
      id: String(d.id),
      title: String(d.title),
      body: typeof d.body === 'string' ? d.body : undefined,
      audience: typeof d.audience === 'string' ? d.audience : 'all',
      createdAt: toIsoDate(d.createdAt),
    }));

  const applications: FirestoreApplicationRecord[] = rawApps
    .filter((d) => typeof d.id === 'string')
    .map((d) => ({
      uid,
      id: String(d.id),
      apartmentName: typeof d.apartmentName === 'string' ? d.apartmentName : undefined,
      city: typeof d.city === 'string' ? d.city : undefined,
      status: VALID_APP_STATUSES.has(d.status as FirestoreAppStatus)
        ? (d.status as FirestoreAppStatus)
        : 'draft',
      step: Math.min(6, Math.max(1, Number(d.step) || 1)),
      ref: typeof d.ref === 'string' ? d.ref : undefined,
      createdAt: toIsoDate(d.createdAt),
      updatedAt: toIsoDate(d.updatedAt),
    }));

  return { complaints, notices, applications };
}

/** Sign in with Google using signInWithPopup (required for iframe preview compatibility). */
export async function firebaseSignInWithGoogle(portal: AuthPortal): Promise<{
  uid: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  photoURL: string | null;
}> {
  if (!auth) throw new SignInError('Firebase Authentication is not configured for this app.');
  let user: FirebaseUser;
  if (auth.currentUser && auth.currentUser.providerData.some((p) => p.providerId === 'google.com')) {
    user = auth.currentUser;
  } else {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      user = cred.user;
    } catch (e) {
      throw explain(e);
    }
  }
  // Sync profile in the background so Firestore latency or rule errors never trap the user on the login screen.
  void syncFirebaseUserProfile(user, portal).catch((err) => {
    console.error('Could not sync Firebase user profile:', err);
  });
  return {
    uid: user.uid,
    email: user.email ?? null,
    name: user.displayName ?? null,
    phone: user.phoneNumber ?? null,
    photoURL: user.photoURL ?? null,
  };
}

export function onFirebaseAuthChange(cb: (user: FirebaseUser | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => undefined;
  }
  return onAuthStateChanged(auth, cb);
}

let phoneAuth: Auth | null = null;
let verifier: RecaptchaVerifier | null = null;
let pending: { phone: string; confirmation: ConfirmationResult } | null = null;

async function phoneReady() {
  if (auth) return auth;
  if (phoneAuth) return phoneAuth;
  if (!settings) throw new SignInError('Firebase is not set up for this preview.');
  const [{ initializeApp: init }, fa] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const { sampleTestNumbers: _ignored, firestoreDatabaseId: _dbId, ...config } = settings;
  phoneAuth = fa.getAuth(init(config, 'niket-preview'));
  phoneAuth.languageCode = 'en';
  return phoneAuth;
}

function holder() {
  let el = document.getElementById('niket-recaptcha');
  if (!el) {
    el = document.createElement('div');
    el.id = 'niket-recaptcha';
    document.body.appendChild(el);
  }
  return el;
}

/** Ask Firebase to text a code to +91XXXXXXXXXX. */
export async function firebaseSend(phone: string) {
  const a = await phoneReady();
  const { RecaptchaVerifier: RV, signInWithPhoneNumber } = await import('firebase/auth');
  try {
    verifier ??= new RV(a, holder(), { size: 'invisible' });
    pending = { phone, confirmation: await signInWithPhoneNumber(a, phone, verifier) };
  } catch (e) {
    try {
      verifier?.clear();
    } catch {
      /* already gone */
    }
    verifier = null;
    holder().replaceChildren();
    throw explain(e);
  }
}

/** Check the code with Firebase. Returns the verified phone number. */
export async function firebaseVerify(phone: string, code: string): Promise<string> {
  if (!pending || pending.phone !== phone) throw new SignInError('Tap Send OTP to get a code on this number.');
  try {
    const cred = await pending.confirmation.confirm(code);
    pending = null;
    return cred.user.phoneNumber ?? phone;
  } catch (e) {
    throw explain(e);
  }
}

export async function firebaseSignOut() {
  pending = null;
  if (auth) await fbSignOut(auth).catch(() => undefined);
  if (phoneAuth) await fbSignOut(phoneAuth).catch(() => undefined);
}
