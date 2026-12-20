// One data layer for the whole app. In the live site every call goes through Supabase, where row-level security
// decides what comes back. In demo mode the same calls run against an in-browser sample apartment.
import * as L from './apiLive';
import * as D from './demo';
import { isDemo } from './mode';

export type Api = L.Api;
export const makeApi = (assoc: string): Api => (isDemo ? D.makeDemoApi(assoc) : L.makeLiveApi(assoc));
export const inviteLink = L.inviteLink;

type Fn = (...a: never[]) => unknown;
const pick = <K extends keyof typeof D & keyof typeof L>(k: K) =>
  ((...a: never[]) => ((isDemo ? D[k] : L[k]) as unknown as Fn)(...a)) as unknown as (typeof L)[K];

export const myMemberships = pick('myMemberships');
export const myAccess = pick('myAccess');
export const invitationPreview = pick('invitationPreview');
export const acceptInvitation = pick('acceptInvitation');
export const joinAssociation = pick('joinAssociation');
export const updateMyName = pick('updateMyName');
export const myName = pick('myName');
export const myApplications = pick('myApplications');
export const getApplication = pick('getApplication');
export const createApplication = pick('createApplication');
export const saveApplication = pick('saveApplication');
export const submitApplication = pick('submitApplication');
export const resubmitApplication = pick('resubmitApplication');
export const withdrawApplication = pick('withdrawApplication');
export const appHistory = pick('appHistory');
export const appDocuments = pick('appDocuments');
export const uploadAppDocument = pick('uploadAppDocument');
export const removeAppDocument = pick('removeAppDocument');
export const appDocumentLink = pick('appDocumentLink');
export const amPlatformAdmin = pick('amPlatformAdmin');
export const platformApplications = pick('platformApplications');
export const applicationDuplicates = pick('applicationDuplicates');
export const reviewApplication = pick('reviewApplication');
export const approveApplication = pick('approveApplication');
export const provisioningStatus = pick('provisioningStatus');
export const reissueAdminInvitation = pick('reissueAdminInvitation');
