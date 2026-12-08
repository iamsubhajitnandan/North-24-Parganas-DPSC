/**
 * Security Rules Verification Spec — North 24 Parganas 42nd Annual Sports 2026 (DPSC)
 * Covers core adversarial payloads defined in security_spec.md.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  actor: 'anonymous' | 'random_user' | 'gp1_coordinator' | 'unverified_admin' | 'staff_school_only';
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Registration Injection without Atomic Circle Lock',
    actor: 'anonymous',
    operation: 'create',
    path: '/registrations/reg_evil',
    payload: { panchayatId: 'cir-barasat-east', schoolName: 'Rogue Unit' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unauthorized Registration Status Forgery',
    actor: 'random_user',
    operation: 'create',
    path: '/registrations/reg_rand',
    payload: { panchayatId: 'cir-barasat-east', schoolName: 'Unauthorized Unit', status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Invalid Circle ID Poisoning Attempt',
    actor: 'gp1_coordinator',
    operation: 'create',
    path: '/registrations/reg_cross',
    payload: { panchayatId: 'INVALID/ID', panchayatName: 'Invalid Circle', status: 'submitted' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unauthorized Circle Convenor Directory Mutation',
    actor: 'gp1_coordinator',
    operation: 'create',
    path: '/panchayatCoordinators/cir-barasat-east',
    payload: { panchayatId: 'cir-barasat-east', panchayatName: 'BARASAT EAST', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Registration',
    actor: 'gp1_coordinator',
    operation: 'create',
    path: '/registrations/reg_shadow',
    payload: { panchayatId: 'cir-barasat-east', isVerified: true, status: 'submitted' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Self-Approval Status Escalation by Coordinator',
    actor: 'gp1_coordinator',
    operation: 'update',
    path: '/registrations/reg_valid_gp1',
    payload: { status: 'approved', chestNumbersAssigned: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unverified Admin Email Spoofing',
    actor: 'unverified_admin',
    operation: 'update',
    path: '/portalConfig/main',
    payload: { registrationOpen: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'PII Blanket Read on Registrations by Non-Coordinator',
    actor: 'random_user',
    operation: 'list',
    path: '/registrations',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Public Bulk Scraping of Tracking Collection',
    actor: 'anonymous',
    operation: 'list',
    path: '/tracking',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID Poisoning & Oversized String Payload',
    actor: 'gp1_coordinator',
    operation: 'create',
    path: `/students/${'a'.repeat(160)}`,
    payload: { fullName: 'X'.repeat(500), panchayatId: 'gp-1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Backdated Client Timestamp Forgery',
    actor: 'gp1_coordinator',
    operation: 'create',
    path: '/students/stu_backdated',
    payload: { panchayatId: 'gp-1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Staff Permission Creep (School Desk Writing Field Entries)',
    actor: 'staff_school_only',
    operation: 'create',
    path: '/fieldEntries/entry_unauthorized',
    payload: { eventId: 'a-75m-run', outcome: '1st' },
    expected: 'PERMISSION_DENIED',
  },
];
