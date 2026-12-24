# Security Specification — PULSO Multiplayer Rooms (Firestore)

## 1. Data Invariants
1. Every multiplayer room (`/rooms/{roomCode}`) must use a valid `JD-XXXX` document ID and match the `hostId` to `request.auth.uid` on creation.
2. Public room listings (`allow list` on `/rooms`) must strictly return only documents where `resource.data.isPublic == true`.
3. Only the room host may change `selectedSongId`, `selectedSongTitle`, `selectedSongArtist`, `selectedSongYoutubeId`, `phase`, `countdownStartAt`, `gameStartAt`, or delete the room.
4. Any signed-in, verified user may create/update **only their own** player document at `/rooms/{roomCode}/players/{request.auth.uid}`, and may never forge another player's UID or escalate `isHost`.
5. Reactions (`/rooms/{roomCode}/reactions/{reactionId}`) are append-only (`update` always denied), strictly bound to `request.auth.uid`, and capped at 60 characters.
6. Room documents and subcollections contain no PII (no email, phone, or address).
7. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
8. `maxPlayers` is locked at `6`, and `playerCount` is bounded between `0` and `6`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated room create** — no auth token attempting `setDoc(rooms/JD-1234)`.
2. **Unverified email write** — `email_verified: false` attempting `setDoc(rooms/JD-1234)`.
3. **Host spoofing on create** — `hostId: "someone-else"` when `auth.uid` is `"user-a"`.
4. **Shadow/ghost field injection** — creating a room with extra field `isAdmin: true`.
5. **ID poisoning** — document ID `../evil!@#` or 200-char string violating `isValidId`.
6. **Non-host song hijack** — non-host updating `selectedSongId` or `phase`.
7. **Terminal/illegal phase skip** — jumping from `lobby` straight to `results`.
8. **Client timestamp forgery** — setting `createdAt` or `updatedAt` to a client timestamp instead of `request.time`.
9. **Private room scraping** — `list` query returning a room with `isPublic: false`.
10. **Player impersonation** — `"user-a"` writing `/rooms/JD-1234/players/user-b`.
11. **Host escalation on player update** — non-host toggling `isHost: true` on their own player doc.
12. **Reaction mutation / value poisoning** — updating an existing reaction OR creating a reaction with `text` > 60 chars.
