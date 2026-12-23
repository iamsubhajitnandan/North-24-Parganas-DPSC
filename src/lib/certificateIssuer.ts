import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { OFFICIAL_32_EVENT_SLOTS } from '../data/defaults';
import { db } from './firebase';
import { buildUniqueCertificateNumber, type CertificateEntry } from './certificateGenerator';
import type { CertificatePlace, EventResultRecord, PodiumEntry, StudentEntry } from '../types/sports';

export const DEFAULT_CERT_ISSUE_DATE = '24/12/2026';

export function normalizeChestNumberForLookup(raw?: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

/**
 * Matches a podium winner against the loaded student roster to pull their
 * official portrait photo (photoDataUrl) and circle name automatically.
 */
export function matchStudentForPodium(
  podium: PodiumEntry,
  students: StudentEntry[]
): StudentEntry | null {
  if (!students || students.length === 0) return null;
  const targetChest = normalizeChestNumberForLookup(podium.chestNumber);
  if (targetChest) {
    const byChest = students.find(
      (s) => normalizeChestNumberForLookup(s.chestNumber) === targetChest
    );
    if (byChest) return byChest;
  }

  const targetName = (podium.studentName || '').trim().toLowerCase();
  const targetSchool = (podium.schoolName || '').trim().toLowerCase();
  if (!targetName) return null;

  if (targetSchool) {
    const exactBoth = students.find(
      (s) =>
        s.fullName.trim().toLowerCase() === targetName &&
        s.schoolName.trim().toLowerCase() === targetSchool
    );
    if (exactBoth) return exactBoth;
  }

  return students.find((s) => s.fullName.trim().toLowerCase() === targetName) ?? null;
}

export function buildCertificateSerialNo(
  eventId: string,
  gender: 'Boys' | 'Girls',
  place: CertificatePlace
): string {
  const slotObj = OFFICIAL_32_EVENT_SLOTS.find(
    (s) => s.eventId === eventId && s.gender === gender
  );
  const posDigit = place === '1st' ? '1' : place === '2nd' ? '2' : '3';
  const slotCode = slotObj ? String(slotObj.sl).padStart(2, '0') : '00';
  return `2026/E${slotCode}-${posDigit}`;
}

function buildCertEntryFromResult(
  result: EventResultRecord,
  place: CertificatePlace,
  podium: PodiumEntry,
  students: StudentEntry[],
  issueDate: string
): { certCode: string; payload: Record<string, unknown> } | null {
  const studentName = (podium.studentName || '').trim();
  if (!studentName) return null;

  const matched = matchStudentForPodium(podium, students);
  const rawPhoto = (matched?.photoDataUrl || '').trim();
  const safePhoto = rawPhoto.length <= 75000 ? rawPhoto : '';
  const circleName = (matched?.circleName || podium.panchayatName || '').trim();
  const subDivisionName = (podium.panchayatName || matched?.panchayatName || '').trim();
  const chestNumber = (podium.chestNumber || matched?.chestNumber || '').trim().toUpperCase().slice(0, 24);

  const entry: CertificateEntry = {
    studentName,
    schoolName: (podium.schoolName || matched?.schoolName || '').trim(),
    panchayatName: subDivisionName,
    circleName,
    groupLabel: `Group ${result.groupCode} (${result.gender})`,
    groupCode: result.groupCode,
    gender: result.gender,
    place,
    eventName: result.eventName.trim(),
    eventId: result.eventId,
    chestNumber,
    performance: (podium.performance || '').trim(),
    photoDataUrl: safePhoto,
    issueDate,
  };

  const certCode = buildUniqueCertificateNumber(entry, false);
  const slNo = buildCertificateSerialNo(result.eventId, result.gender, place);

  return {
    certCode,
    payload: {
      certCode,
      resultId: result.id,
      eventId: result.eventId.slice(0, 80),
      eventName: result.eventName.trim().slice(0, 120),
      groupCode: result.groupCode,
      gender: result.gender,
      place,
      slNo: slNo.slice(0, 40),
      studentName: entry.studentName.slice(0, 120),
      schoolName: entry.schoolName.slice(0, 160),
      circleName: circleName.slice(0, 120),
      subDivisionName: subDivisionName.slice(0, 120),
      chestNumber,
      chestNumberNorm: normalizeChestNumberForLookup(chestNumber),
      performance: (entry.performance || '').slice(0, 60),
      photoDataUrl: safePhoto,
      issueDate: (issueDate || DEFAULT_CERT_ISSUE_DATE).trim().slice(0, 40),
      published: Boolean(result.published),
      issuedBy: 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  };
}

/**
 * Automatically issues / updates verifiable digital certificate records in
 * Firestore (issuedCertificates/{certCode}) for 1st, 2nd & 3rd place winners
 * right after a result is saved, approved, or published.
 */
export async function syncIssuedCertificatesForResult(
  result: EventResultRecord,
  students: StudentEntry[],
  actorUid: string,
  issueDate = DEFAULT_CERT_ISSUE_DATE
): Promise<number> {
  const podiumSlots: Array<{ place: CertificatePlace; podium: PodiumEntry }> = [
    { place: '1st', podium: result.firstPlace },
    { place: '2nd', podium: result.secondPlace },
    { place: '3rd', podium: result.thirdPlace },
  ];

  const batch = writeBatch(db);
  let count = 0;

  for (const { place, podium } of podiumSlots) {
    const built = buildCertEntryFromResult(result, place, podium, students, issueDate);
    if (!built) continue;
    batch.set(doc(db, 'issuedCertificates', built.certCode), {
      ...built.payload,
      issuedBy: (actorUid || 'admin').slice(0, 128),
    });
    count += 1;
  }

  if (count > 0) {
    await batch.commit();
  }
  return count;
}

/**
 * Bulk-syncs verifiable digital certificates for all given event results.
 * Chunks writes safely under Firestore's 500-write batch limit.
 */
export async function syncAllIssuedCertificates(
  results: EventResultRecord[],
  students: StudentEntry[],
  actorUid: string,
  issueDate = DEFAULT_CERT_ISSUE_DATE
): Promise<number> {
  const items: Array<{ certCode: string; payload: Record<string, unknown> }> = [];

  for (const res of results) {
    const podiumSlots: Array<{ place: CertificatePlace; podium: PodiumEntry }> = [
      { place: '1st', podium: res.firstPlace },
      { place: '2nd', podium: res.secondPlace },
      { place: '3rd', podium: res.thirdPlace },
    ];
    for (const { place, podium } of podiumSlots) {
      const built = buildCertEntryFromResult(res, place, podium, students, issueDate);
      if (built) items.push(built);
    }
  }

  const chunkSize = 200;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((item) => {
      batch.set(doc(db, 'issuedCertificates', item.certCode), {
        ...item.payload,
        issuedBy: (actorUid || 'admin').slice(0, 128),
      });
    });
    await batch.commit();
  }

  return items.length;
}
