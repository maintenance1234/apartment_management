// Lightweight Firebase config check with zero Firebase SDK imports so mode.ts stays fast and tree-shakeable.
import firebaseAppletConfig from '../../../firebase-applet-config.json';

export const firebaseProjectId: string = firebaseAppletConfig?.projectId || '';
export const hasFirebaseConfig: boolean = !!(
  firebaseAppletConfig &&
  typeof firebaseAppletConfig.apiKey === 'string' &&
  /^AIza[0-9A-Za-z_-]{30,}$/.test(firebaseAppletConfig.apiKey) &&
  typeof firebaseAppletConfig.projectId === 'string' &&
  firebaseAppletConfig.projectId.length > 0 &&
  typeof firebaseAppletConfig.firestoreDatabaseId === 'string' &&
  firebaseAppletConfig.firestoreDatabaseId.length > 0
);
