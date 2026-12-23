import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { sanitizeDocId } from '../data/defaults';
import { syncIssuedCertificatesForResult } from './certificateIssuer';
import { db } from './firebase';
import type { JudgeResultSubmission, PodiumEntry, StudentEntry } from '../types/sports';

const OFFICIAL_WEBSITE_LAUNCH_URL = 'https://www.n24pgsdpsc.in';

export interface EditablePodiumSet {
  firstPlace: PodiumEntry;
  secondPlace: PodiumEntry;
  thirdPlace: PodiumEntry;
}

export function sanitizePodiumEntry(p: PodiumEntry): PodiumEntry {
  return {
    studentName: (p.studentName || '').trim().slice(0, 120),
    schoolName: (p.schoolName || '').trim().slice(0, 160),
    panchayatName: (p.panchayatName || '').trim().slice(0, 120),
    chestNumber: (p.chestNumber || '').trim().slice(0, 24),
    performance: (p.performance || '').trim().slice(0, 60),
  };
}

/**
 * Ensures the Big Screen (/result?tv=true) is switched to live match results mode
 * when an admin approves a judge submission with Big Screen display enabled.
 */
async function ensureBigScreenShowsLiveResults(adminUid: string): Promise<boolean> {
  try {
    const stageRef = doc(db, 'settings', 'tv_stage');
    const snap = await getDoc(stageRef);
    if (snap.exists()) {
      await updateDoc(stageRef, {
        gameStarted: true,
        activeMode: 'match_live',
        triggeredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: adminUid.slice(0, 128),
      });
    } else {
      await setDoc(stageRef, {
        activeMode: 'match_live',
        gameStarted: true,
        bannerImageUrl: '',
        bannerTitle: '42nd Annual District Primary School Sports Meet 2026',
        bannerSubtitle: 'District Primary School Council, North 24 Parganas',
        officialLogoUrl: '',
        officialLogoTitle: 'District Primary School Council',
        officialLogoSubtitle: 'North 24 Parganas, West Bengal',
        sportsLogoUrl: '',
        sportsLogoTitle: '42nd Annual District Sports 2026',
        sportsLogoSubtitle: 'Vidyasagar Krirangan, Barasat',
        websiteUrl: OFFICIAL_WEBSITE_LAUNCH_URL,
        websiteTitle: 'Official Portal Launched',
        websiteSubtitle: 'District Primary School Council, North 24 Parganas',
        triggeredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: adminUid.slice(0, 128),
      });
    }
    return true;
  } catch (err) {
    console.warn('Could not switch tv_stage to match_live:', err);
    return false;
  }
}

/**
 * Approves a judge result submission (with optional admin edits):
 * 1) Writes official results/{resultId}
 * 2) Marks judgeResultSubmissions/{id} approved
 * 3) Auto-issues verifiable digital certificates (issuedCertificates/{certCode})
 * 4) Optionally switches Big Screen (/result?tv=true) to live results mode
 */
export async function approveJudgeSubmission(params: {
  sub: JudgeResultSubmission;
  editedPodium?: EditablePodiumSet;
  publishLive: boolean;
  showOnBigScreen?: boolean;
  students: StudentEntry[];
  adminUid: string;
  adminActorLabel: string;
}): Promise<{ resultId: string; certCount: number; bigScreenSwitched: boolean }> {
  const {
    sub,
    editedPodium,
    publishLive,
    showOnBigScreen = true,
    students,
    adminUid,
    adminActorLabel,
  } = params;

  const p1 = sanitizePodiumEntry(editedPodium?.firstPlace ?? sub.firstPlace);
  const p2 = sanitizePodiumEntry(editedPodium?.secondPlace ?? sub.secondPlace);
  const p3 = sanitizePodiumEntry(editedPodium?.thirdPlace ?? sub.thirdPlace);
  const resultId = sanitizeDocId(`${sub.eventId}__${sub.gender}`);

  const batch = writeBatch(db);
  batch.set(doc(db, 'results', resultId), {
    eventId: sub.eventId,
    eventName: sub.eventName,
    groupCode: sub.groupCode,
    gender: sub.gender,
    firstPlace: p1,
    secondPlace: p2,
    thirdPlace: p3,
    published: publishLive,
    updatedBy: `${adminActorLabel} (via Judge ${sub.judgeLoginId})`.slice(0, 128),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'judgeResultSubmissions', sub.id), {
    firstPlace: p1,
    secondPlace: p2,
    thirdPlace: p3,
    status: 'approved',
    publishedToLive: publishLive,
    reviewedBy: adminActorLabel.slice(0, 120),
    adminRemarks: '',
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  let certCount = 0;
  try {
    certCount = await syncIssuedCertificatesForResult(
      {
        id: resultId,
        eventId: sub.eventId,
        eventName: sub.eventName,
        groupCode: sub.groupCode,
        gender: sub.gender,
        firstPlace: p1,
        secondPlace: p2,
        thirdPlace: p3,
        published: publishLive,
      },
      students,
      adminUid
    );
  } catch (certErr) {
    console.warn('Digital certificate auto-issue skipped:', certErr);
  }

  let bigScreenSwitched = false;
  if (publishLive && showOnBigScreen) {
    bigScreenSwitched = await ensureBigScreenShowsLiveResults(adminUid);
  }

  return { resultId, certCount, bigScreenSwitched };
}

/**
 * Saves admin edits directly to a pending judge submission without approving yet.
 */
export async function saveJudgeSubmissionEdits(params: {
  sub: JudgeResultSubmission;
  editedPodium: EditablePodiumSet;
  judgeNotes?: string;
}): Promise<void> {
  const { sub, editedPodium, judgeNotes } = params;
  await updateDoc(doc(db, 'judgeResultSubmissions', sub.id), {
    firstPlace: sanitizePodiumEntry(editedPodium.firstPlace),
    secondPlace: sanitizePodiumEntry(editedPodium.secondPlace),
    thirdPlace: sanitizePodiumEntry(editedPodium.thirdPlace),
    ...(judgeNotes !== undefined ? { judgeNotes: judgeNotes.trim().slice(0, 400) } : {}),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Returns a judge submission for revision with required correction remarks.
 */
export async function returnJudgeSubmissionForRevision(params: {
  sub: JudgeResultSubmission;
  remarks: string;
  adminActorLabel: string;
}): Promise<void> {
  const { sub, remarks, adminActorLabel } = params;
  await updateDoc(doc(db, 'judgeResultSubmissions', sub.id), {
    status: 'rejected',
    publishedToLive: false,
    reviewedBy: adminActorLabel.slice(0, 120),
    adminRemarks: remarks.trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Deletes a judge submission permanently.
 */
export async function deleteJudgeSubmission(submissionId: string): Promise<void> {
  await deleteDoc(doc(db, 'judgeResultSubmissions', submissionId));
}
