# The Reunion From Hell — 12 Player Interview Edition

This is a standalone update for **12 total people including the host**.

- 12 public playable characters, with private histories and timed alibis.
- Host assigns characters without seeing private files.
- Random murderer selected only when 12 players have joined; host does not see selection.
- 3 successive evidence rounds: four corridor suspects, three camera suspects, then decisive door access log.
- Exactly 7 player confirmations advance each round; all 12 must vote to reveal.
- Private messages, gossip board, interview notes, and per-player logins.
- Registration collision fix and improved join form diagnostics are included.

## Update your existing Railway deployment

Upload the **contents of this folder** to your existing GitHub repository at its root, preserving the `public` subfolder. Commit all updated files. Railway should auto-deploy if connected to `main`. Keep the existing Railway volume mounted at `/data`, `DATA_DIR=/data`, and your existing port configuration.

**Create a NEW room after deployment.** Rooms created by the 15-person edition remain in the database but are not compatible with the 12-player starting rules; don't use old room codes. Do not delete your Railway service or volume.

Keep this source repository private if possible. The normal host UI is spoiler-safe, but administrators who inspect the server-side database can access game secrets.

## Local check

Run `npm test` with Node.js 22+ to verify the full game flow.
