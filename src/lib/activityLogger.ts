import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { sanitizeDocId } from '../data/defaults';
import type {
  ActivityLogActionType,
  ActivityLogActorRole,
  ActivityLogRecord,
  AdminUserRecord,
  EventResultRecord,
  LiveNotice,
  PanchayatCoordinatorRecord,
  PanchayatId,
  PanchayatLockRecord,
  PortalConfig,
  RegistrationStatus,
  SchoolRegistration,
  StaffAccessRecord,
  StatusMovementEntry,
  StudentEntry,
} from '../types/sports';
import type { User } from 'firebase/auth';

export interface ActivityActorInfo {
  actorRole: ActivityLogActorRole;
  actorName: string;
  actorId: string;
}

export type ActivityUndoSnapshot =
  | {
      kind: 'submission_batch';
      registrationId: string;
      refCode: string;
      panchayatId: PanchayatId;
      panchayatName: string;
      studentIds: string[];
      previousLock: Omit<PanchayatLockRecord, 'updatedAt'> | null;
    }
  | {
      kind: 'student_create';
      studentId: string;
      registrationId: string;
    }
  | {
      kind: 'student_update';
      studentId: string;
      registrationId: string;
      previous: Omit<StudentEntry, 'id' | 'createdAt' | 'updatedAt'>;
    }
  | {
      kind: 'student_delete';
      studentId: string;
      registrationId: string;
      deleted: Omit<StudentEntry, 'id' | 'createdAt' | 'updatedAt'>;
    }
  | {
      kind: 'school_create';
      registrationId: string;
      refCode: string;
    }
  | {
      kind: 'school_update';
      registrationId: string;
      previous: {
        panchayatId: PanchayatId;
        panchayatName: string;
        schoolName: string;
        udiseCode: string;
        headTeacherName: string;
        headTeacherPhone: string;
        headTeacherEmail: string;
        status: RegistrationStatus;
        adminRemarks: string;
        statusHistory: StatusMovementEntry[];
      };
      panchayatChanged: boolean;
    }
  | {
      kind: 'school_delete';
      registration: Omit<SchoolRegistration, 'id' | 'createdAt' | 'updatedAt'> & { id: string };
      students: Array<Omit<StudentEntry, 'createdAt' | 'updatedAt'>>;
    }
  | {
      kind: 'status_change';
      registrationId: string;
      previousStatus: RegistrationStatus;
      previousRemarks: string;
      previousHistory: StatusMovementEntry[];
    }
  | {
      kind: 'chest_assigned';
      previousChests: Array<{ studentId: string; chestNumber: string }>;
      previousRegStates: Array<{
        registrationId: string;
        chestNumbersAssigned: boolean;
        statusHistory: StatusMovementEntry[];
      }>;
    }
  | {
      kind: 'result_save';
      resultId: string;
      previous: Omit<EventResultRecord, 'id' | 'updatedAt' | 'updatedBy'> | null;
    }
  | {
      kind: 'result_delete';
      resultId: string;
      deleted: Omit<EventResultRecord, 'id' | 'updatedAt' | 'updatedBy'>;
    }
  | {
      kind: 'notice_create';
      noticeId: string;
    }
  | {
      kind: 'notice_update';
      noticeId: string;
      previous: { text: string; priority: 'normal' | 'urgent'; active: boolean };
    }
  | {
      kind: 'notice_delete';
      noticeId: string;
      deleted: { text: string; priority: 'normal' | 'urgent'; active: boolean };
    }
  | {
      kind: 'portal_config';
      previous: PortalConfig;
    }
  | {
      kind: 'panchayat_lock';
      panchayatId: PanchayatId;
      panchayatName: string;
      previous: Omit<PanchayatLockRecord, 'updatedAt'> | null;
    }
  | {
      kind: 'convenor_update';
      panchayatId: PanchayatId;
      previousCoordinator: Omit<PanchayatCoordinatorRecord, 'updatedAt' | 'updatedBy'> | null;
      previousConfig: PortalConfig;
    }
  | {
      kind: 'coadmin_create';
      adminUid: string;
    }
  | {
      kind: 'coadmin_delete';
      deleted: Omit<AdminUserRecord, 'createdAt'>;
    };

export interface ActivityLogInput {
  actor: ActivityActorInfo;
  actionType: ActivityLogActionType;
  title: string;
  details: string;
  panchayatName?: string;
  refCode?: string;
  registrationId?: string;
  undoSnapshot?: ActivityUndoSnapshot | string;
}

const MAX_UNDO_SNAPSHOT_CHARS = 78000;

export function serializeUndoSnapshot(snapshot?: ActivityUndoSnapshot | string): string | undefined {
  if (!snapshot) return undefined;
  try {
    const raw = typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot);
    if (!raw || raw.length > MAX_UNDO_SNAPSHOT_CHARS) {
      return undefined;
    }
    return raw;
  } catch {
    return undefined;
  }
}

export function parseUndoSnapshot(raw?: string): ActivityUndoSnapshot | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ActivityUndoSnapshot>;
    if (!parsed || typeof parsed.kind !== 'string') return null;
    return parsed as ActivityUndoSnapshot;
  } catch {
    return null;
  }
}

export function canRevertActivityLog(log: ActivityLogRecord): boolean {
  if (log.reverted) return false;
  if (parseUndoSnapshot(log.undoSnapshot)) return true;
  // Smart fallback for legacy submission logs created before snapshots were attached
  if (log.actionType === 'submission' && Boolean(log.registrationId)) return true;
  return false;
}

export function resolveActivityActor(params: {
  user: User | null;
  isSiOfficial: boolean;
  isAdmin: boolean;
  staffAccess?: StaffAccessRecord | null;
}): ActivityActorInfo | null {
  const { user, isSiOfficial, isAdmin, staffAccess } = params;
  if (!user) return null;

  if (isSiOfficial) {
    return {
      actorRole: 'si',
      actorName: 'Sub-Inspector of Schools (SI)',
      actorId: user.uid,
    };
  }

  if (isAdmin) {
    const label = user.displayName
      ? `Circle Admin (${user.displayName})`
      : user.email
        ? `Circle Admin (${user.email})`
        : 'Circle Admin';
    return {
      actorRole: 'admin',
      actorName: label.slice(0, 120),
      actorId: user.uid,
    };
  }

  if (staffAccess?.active) {
    return {
      actorRole: 'staff',
      actorName: `${staffAccess.fullName} (${staffAccess.roleName})`.slice(0, 120),
      actorId: user.uid,
    };
  }

  return null;
}

export function buildActivityLogDocId(prefix = 'act'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeDocId(`${prefix}_${Date.now()}_${rand}`).slice(0, 128);
}

export function buildActivityLogPayload(input: ActivityLogInput): Record<string, unknown> {
  const cleanActorName = input.actor.actorName.trim().slice(0, 120) || 'Official User';
  const cleanActorId = input.actor.actorId.trim().slice(0, 128) || 'unknown';
  const cleanTitle = input.title.trim().slice(0, 160) || 'Activity Recorded';
  const cleanDetails = input.details.trim().slice(0, 500);
  const cleanGp = input.panchayatName?.trim().slice(0, 100);
  const cleanRef = input.refCode?.trim().slice(0, 40);
  const cleanRegId = input.registrationId ? sanitizeDocId(input.registrationId).slice(0, 128) : undefined;
  const serializedUndo = serializeUndoSnapshot(input.undoSnapshot);

  const payload: Record<string, unknown> = {
    actorRole: input.actor.actorRole,
    actorName: cleanActorName.length >= 2 ? cleanActorName : 'Official',
    actorId: cleanActorId,
    actionType: input.actionType,
    title: cleanTitle.length >= 2 ? cleanTitle : 'Action',
    details: cleanDetails,
    createdAt: serverTimestamp(),
  };

  if (cleanGp) payload.panchayatName = cleanGp;
  if (cleanRef) payload.refCode = cleanRef;
  if (cleanRegId) payload.registrationId = cleanRegId;
  if (serializedUndo) payload.undoSnapshot = serializedUndo;

  return payload;
}

/**
 * Records an audit log entry in Firestore `activityLogs` with optional Admin-only undo snapshot.
 * Non-blocking and safe: never throws to break the primary user action.
 */
export async function recordActivityLog(input: ActivityLogInput | null): Promise<void> {
  if (!input) return;
  try {
    const logId = buildActivityLogDocId(input.actionType);
    const payload = buildActivityLogPayload(input);
    await setDoc(doc(db, 'activityLogs', logId), payload);
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

export function stripNoticeForUndo(notice: LiveNotice): {
  text: string;
  priority: 'normal' | 'urgent';
  active: boolean;
} {
  return {
    text: notice.text,
    priority: notice.priority,
    active: notice.active,
  };
}
