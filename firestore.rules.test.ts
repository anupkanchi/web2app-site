/**
 * Phase 0 Payload-First Security Test Suite
 * Verifies the "Dirty Dozen" adversarial payloads against DRAFT_firestore.rules / firestore.rules invariants.
 */
export interface MockAuthContext {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unauthenticated project create',
    auth: null,
    collection: 'projects',
    op: 'create',
    payload: { id: 'proj_1', userId: 'anon', appName: 'Evil' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified email project write',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: false },
    collection: 'projects',
    op: 'create',
    payload: { id: 'proj_1', userId: 'u1', appName: 'Unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Identity spoofing on create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'projects',
    op: 'create',
    payload: { id: 'proj_1', userId: 'u2', appName: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow field injection',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'projects',
    op: 'create',
    payload: { id: 'proj_1', userId: 'u1', appName: 'App', ghostFlag: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Unverified super-admin email spoof',
    auth: { uid: 'attacker', email: 'anupkanchi@gmail.com', email_verified: false },
    collection: 'users',
    op: 'list',
    payload: {},
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Self privilege escalation on user profile',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'users',
    op: 'update',
    payload: { role: 'super_admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Orphaned build without parent project',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'builds',
    op: 'create',
    payload: { id: 'bld_1', projectId: 'proj_nonexistent', userId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Build targeting another user project',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'builds',
    op: 'create',
    payload: { id: 'bld_1', projectId: 'proj_owned_by_u2', userId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Terminal build tampering after completion',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'builds',
    op: 'update',
    payload: { status: 'queued', progress: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Cross-user PII read / list scraping',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'users',
    op: 'list',
    payload: {},
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. ShareSnapshot collection list enumeration',
    auth: null,
    collection: 'shareSnapshots',
    op: 'list',
    payload: {},
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Resource / ID poisoning with oversized ID or name',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    collection: 'projects',
    op: 'create',
    payload: { id: 'bad/id/with/slashes', userId: 'u1', appName: 'A'.repeat(2000) },
    expected: 'PERMISSION_DENIED',
  },
] as const;
