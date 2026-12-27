import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  apptDeskLoginIdToAuthEmail,
  judgeLoginIdToAuthEmail,
  reportingLoginIdToAuthEmail,
  subdivisionLoginIdToAuthEmail,
  verifierLoginIdToAuthEmail,
} from '../data/defaults';
import { OperationType } from '../types/sports';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const JUDGE_PROVISION_APP_NAME = 'judge-account-provisioner';
const REPORTING_PROVISION_APP_NAME = 'reporting-account-provisioner';
const VERIFIER_PROVISION_APP_NAME = 'counseling-verifier-provisioner';
const APPT_DESK_PROVISION_APP_NAME = 'counseling-appt-desk-provisioner';
const SUBDIVISION_PROVISION_APP_NAME = 'Secondary';

/**
 * Provisions a new Judge login via a secondary Firebase App instance so the
 * signed-in District Admin / DPSC Official session is never interrupted.
 * Judges authenticate using Login ID + Password (no email address required).
 */
export async function createJudgeAuthAccount(
  loginId: string,
  password: string
): Promise<{ uid: string }> {
  const existingApp = getApps().find((a) => a.name === JUDGE_PROVISION_APP_NAME);
  const secondaryApp = existingApp ?? initializeApp(firebaseConfig, JUDGE_PROVISION_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  const syntheticAuthEmail = judgeLoginIdToAuthEmail(loginId);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, syntheticAuthEmail, password);
    const uid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);
    return { uid };
  } catch (err) {
    try {
      await firebaseSignOut(secondaryAuth);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

/**
 * Provisions a new Reporting Desk / Document Verifier login via a secondary
 * Firebase App instance so Admin stays logged in while issuing credentials.
 */
export async function createReportingAuthAccount(
  loginId: string,
  password: string
): Promise<{ uid: string }> {
  const existingApp = getApps().find((a) => a.name === REPORTING_PROVISION_APP_NAME);
  const secondaryApp = existingApp ?? initializeApp(firebaseConfig, REPORTING_PROVISION_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  const syntheticAuthEmail = reportingLoginIdToAuthEmail(loginId);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, syntheticAuthEmail, password);
    const uid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);
    return { uid };
  } catch (err) {
    try {
      await firebaseSignOut(secondaryAuth);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

/**
 * Provisions a Sub-Division Host Circle login via a dedicated secondary Firebase Auth instance ('Secondary')
 * mapping userId -> ${userId.toLowerCase()}@n24pgsdpsc.local so the DPSC Admin is never logged out.
 */
export async function createSubdivisionAuthAccount(
  userId: string,
  password: string
): Promise<{ uid: string }> {
  const existingApp = getApps().find((a) => a.name === SUBDIVISION_PROVISION_APP_NAME);
  const secondaryApp = existingApp ?? initializeApp(firebaseConfig, SUBDIVISION_PROVISION_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  const syntheticAuthEmail = subdivisionLoginIdToAuthEmail(userId);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, syntheticAuthEmail, password);
    const uid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);
    return { uid };
  } catch (err) {
    try {
      await firebaseSignOut(secondaryAuth);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

/**
 * Provisions a Counseling Verification Desk officer account via a secondary
 * Firebase App instance so the Admin remains signed in while issuing logins.
 */
export async function createCounselingVerifierAuthAccount(
  loginId: string,
  password: string
): Promise<{ uid: string }> {
  const existingApp = getApps().find((a) => a.name === VERIFIER_PROVISION_APP_NAME);
  const secondaryApp = existingApp ?? initializeApp(firebaseConfig, VERIFIER_PROVISION_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  const syntheticAuthEmail = verifierLoginIdToAuthEmail(loginId);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, syntheticAuthEmail, password);
    const uid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);
    return { uid };
  } catch (err) {
    try {
      await firebaseSignOut(secondaryAuth);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

/**
 * Provisions a Counseling Appointment Desk officer account via a secondary
 * Firebase App instance so the Admin remains signed in while issuing logins.
 */
export async function createCounselingApptDeskAuthAccount(
  loginId: string,
  password: string
): Promise<{ uid: string }> {
  const existingApp = getApps().find((a) => a.name === APPT_DESK_PROVISION_APP_NAME);
  const secondaryApp = existingApp ?? initializeApp(firebaseConfig, APPT_DESK_PROVISION_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  const syntheticAuthEmail = apptDeskLoginIdToAuthEmail(loginId);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, syntheticAuthEmail, password);
    const uid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);
    return { uid };
  } catch (err) {
    try {
      await firebaseSignOut(secondaryAuth);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
