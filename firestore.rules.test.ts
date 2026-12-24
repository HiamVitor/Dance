// Security rules test matrix for PULSO Firestore rooms.
// Verified manually and via ESLint (@firebase/eslint-plugin-security-rules).
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'unauthenticated room create', path: 'rooms/JD-1234', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'unverified email write', path: 'rooms/JD-1234', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'hostId spoofing on create', path: 'rooms/JD-1234', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'shadow field injection (isAdmin)', path: 'rooms/JD-1234', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'invalid roomCode ID poisoning', path: 'rooms/bad_id!@#', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'non-host song/phase hijack', path: 'rooms/JD-1234', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'illegal phase skip lobby->results', path: 'rooms/JD-1234', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'forged client createdAt timestamp', path: 'rooms/JD-1234', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'private room list scraping', path: 'rooms', op: 'list', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'player UID impersonation', path: 'rooms/JD-1234/players/other-uid', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'self isHost escalation', path: 'rooms/JD-1234/players/self-uid', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'reaction update or oversized text', path: 'rooms/JD-1234/reactions/r1', op: 'update', expected: 'PERMISSION_DENIED' },
] as const;
