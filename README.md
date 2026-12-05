# The Reunion From Hell — Version 2 (15-player multiplayer)

A chaotic, medium-difficulty, browser-based murder mystery party for **15 total participants, including the host**. No costumes, acting skills, app installs, or outside game master needed.

**This download contains the software, not a live website.** A hosted Node.js server is required for 15 phones to connect simultaneously. The host does *not* see the solution before the reveal through the game interface.

## Features

- Each player joins the same room with their own nickname and their own password.
- The creator chooses everyone's **public character** in the lobby using swap controls. This exposes names and public archetypes only, **not** secrets or roles.
- The server selects one murderer randomly **only when the creator starts the game**; the host is eligible like everyone else.
- Fifteen distinct characters have interconnected relationships, scandals, and ridiculous personal side quests.
- Three rounds: first clue narrows the culprit to five people, second to three, final authenticated audit identifies the murderer by public badge. The intermediate evidence permits accusations, arguments and deductions; the final clue makes the mystery fully solvable. This is a social deduction experience with a conclusive final receipt, not a cryptographic proof or an elaborate puzzle.
- Each player has private stage-specific information and can send up to ten private direct messages per round. Recipients alone can read messages in the game.
- Anonymous fictional gossip, two entries per player per round, is visible to everyone.
- A physical group challenge prompts face-to-face questioning during every clue round.
- Eight players agreeing advances each evidence round; **all 15 votes** are needed to reveal the killer.
- Private roles and passwords are not shown in host controls.

## Local setup

1. Install Node.js 22+ (SQLite is built into this version).
2. Extract the ZIP, open a terminal in the folder with `server.js`, and run `npm start`.
3. On the host computer visit `http://localhost:3000`.
4. For a same-Wi-Fi test on other phones, use your computer's local network IP (like `http://192.168.1.15:3000`) and allow port 3000 through the firewall. This is **not** a secure internet address; use HTTPS in production.
5. Host creates a game using their *own* nickname and private password; share the six-digit room code.
6. Fourteen friends join using the same website address and room code with their own nicknames and different private passwords.
7. While all players are in the lobby, the creator assigns public characters using the drop-down beside each name. Selecting a taken character **swaps** the assignments, so no duplicates occur. Players can see their public characters.
8. Once all 15 joined, creator taps **Start reunion**. The server randomly assigns a murderer and creates consistent evidence; nobody receives the answer in advance.
9. Everyone reads their own private character file, discusses clues in person, uses private DMs, and posts fictional gossip. Eight participants vote ready to advance a round.
10. Everyone submits a private accusation at the finale; after the fifteenth vote the solution appears on all devices.

Run the automated end-to-end smoke test with `npm test`. It tests character swaps, host permissions, 15 unique users, hidden role selection, DMs, gossip, stage progression and voting.

## Getting a URL to share

The simplest path is a persistent Node.js hosting service (for example Railway, Render with a persistent disk, or your own VPS). Hosting interfaces and pricing change, so check the provider's current instructions.

- Put the extracted game folder in a **private** GitHub repository, **excluding `data/`** (never upload the SQLite database or `secret.key`).
- Deploy the included `Dockerfile`. The host must allow a continuously running web server and persistent disk.
- Attach a persistent volume mounted at `/data` and set `DATA_DIR=/data`.
- Set `PORT=3000` and `COOKIE_SECURE=1`. Serve the website over **HTTPS**. The service must listen publicly on its assigned port.
- Share the resulting HTTPS link with friends; a six-digit room code is still needed to join.

No hosting account or deployment is included; you must deploy this ZIP before the party. If deploying with ephemeral disk, a server restart can erase the game, roles, and passwords.

## Privacy / limitations / party-day rules

- The game shows character secrets only to the character's logged-in account. Server admins who control the source code or database can access stored data; it is **not end-to-end encrypted**. The host interface itself does not expose the murderer or private files.
- Murder selection happens after the start, so even someone preparing the game does not know the selected murderer beforehand. Reading the source code may reveal the *mechanics* of clue generation, but not the actual randomly drawn identity.
- Passwords are salted and scrypt-hashed; cookies are signed and HttpOnly. Players should use **game-only passwords** and avoid real-life personal secrets.
- The creator alone controls public character assignments and starting the game. Once the game begins, character assignments cannot change.
- The final badge audit is definitive by the game's rules. The murderer can bluff, but the solution is not ambiguous. All extra scandals are red herrings.
- For dramatic effect, tell players not to post their hidden murderer assignment in the gossip board; DMs, bluffing and accusations are encouraged.
- Fictional drama only: keep real personal allegations, real relationships, harassment and private information out of messages.
- This release requires exactly 15 people to start and all 15 to vote. It does not yet support a player dropping out, password resets, deleting a room, user moderation, or automatic round timers. Make a rehearsal room before party day.
- The server accepts a modest amount of traffic and has basic rate limits, but it has not been independently security audited. Do not use it for sensitive records.

## Project files

- `server.js`: HTTP server, authentication, room logic, private messages, evidence, voting and SQLite persistence.
- `public/index.html`, `public/style.css`, `public/app.js`: responsive website for each player.
- `test.js`: automated 15-player end-to-end smoke test.
- `Dockerfile`: Docker deployment.
- `package.json`: no third-party runtime dependencies.
