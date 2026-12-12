# LXR

LXR is a standalone 3D game platform with a browser-based editor. The application, world definitions, game art, avatars, and scripting language are original. It has no connection to Roblox's accounts, currency, games, asset store, or services.

## Run locally

Use Node.js **22.13+** with built-in `node:sqlite`, npm, and a WebGL 2 browser. On Node 22 the SQLite experimental warning is expected. No external accounts or API keys are needed.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. The same Node process serves the client, `/api`, and Socket.IO. For a production build:

```sh
npm run build
npm start
```

| Environment variable | Default            | Purpose                                                                                 |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| `PORT`               | `5173`             | HTTP and WebSocket port on `0.0.0.0`                                                    |
| `DB_PATH`            | `data/lxr.sqlite`  | SQLite file. Keep it on a private persistent volume, never in the public directory.     |
| `LXR_WORKERS`        | CPU count, up to 4 | Simulation worker limit, configurable up to 16. Workers start on demand.                |
| `PUBLIC_ORIGIN`      | request origin     | Exact public HTTPS origin when a reverse proxy rewrites the host.                       |
| `SECURE_COOKIES`     | auto               | Set `true` behind an HTTPS terminator if it doesn't provide `X-Forwarded-Proto: https`. |

Use a long-running Node host. The proxy must forward WebSocket upgrades and same-origin cookies. A static host, an ephemeral filesystem, or a request-only serverless function won't run the whole platform. Back up the database with SQLite's online backup tooling or shut down the process before copying it and its WAL files. The database is intentionally ignored by Git.

## Using the platform

- **Account:** The first visit creates an isolated guest session. Open the avatar menu → **Sign up** to keep your own history, avatar, social connections, inventory and creations. **Log in** restores a registered account instead. Clearing the browser session before registration loses guest access.
- **Launch catalog:** Eleven original games span platforming, collecting, racing, soccer, exploration, an escape maze and a first-person light puzzle. Guest accounts have a starter shelf; registration keeps that progress. Play counts, ratings and visit totals are computed from real sessions and reactions, not sample rows. The profile list includes five automated world guides, labeled in-game and on profiles. Live player counts only include connected human players, not guides. Votes, favorites, plays, private servers and high scores persist. Personal courses restore collectibles and checkpoints; **Resume** appears on the game page and under **Continue Playing** on Home.
- **Social:** Try two different browser profiles (or a normal and a private window) to use independent accounts. Search a username, add a friend and accept the request in **Friends → Requests**. Join a friend's public game from their profile. **Experience → Servers** also offers named private rooms, optional friend access and revocable invite links. Deleting a server disconnects its members and invalidates its link.
- **Controls:** WASD/arrows move, Space jumps or brakes, E drives/walks or kicks, R respawns, drag orbits, the wheel zooms, and `/` opens room chat. Touch devices have a joystick and action buttons sized and placed under **Settings → Controls**; the screen stays awake while playing, and the layout adapts when the device rotates. A standard gamepad works with no setup: sticks or D-pad move and look, bumpers zoom, A jumps, X or the right trigger interacts and Y waves. The player list supports muting. Chat is scoped to the room and is not stored in the database.
- **Install, offline and updates:** On a phone use **Share → Add to Home Screen**; in Chrome or Edge use the install button in **Settings → Application**. The installed app and its service worker keep the game shell, art and engine cached, and **Offline play** launches a local practice world without the server. When a new version is published, **Check for updates** applies it and reloads. Browser storage is per origin, so accounts and creations still need the server; the offline practice mode is intentionally local-only.
- **Diagnostics:** `/diagnostics` (also reachable from the error screen's **Diagnose** button) runs the real launch sequence — session, socket ticket, package, socket connection, join — and prints the literal result of each step. If a game will not start, that page names the failing step instead of a vague loading label.
- **Tabs and seats:** an account plays in one seat. Opening the same game in a second tab moves the seat to the newest tab and the older tab reclaims it automatically. Two tabs take turns cleanly; if several tabs fight over one account the losers stop with "This account is playing in another tab" rather than spending the join budget.
- **Rate limits:** joining is capped at 40 per minute per account and reads at 300 per minute per member. A guest is limited per address, not per account, because every fresh page mints a new guest — so reloading repeatedly can never lock you out. A refused request names the action and asks you to wait rather than failing silently.
- **Fast launch:** starting a game joins the room directly and receives the world in the join reply, so there is no separate package download in the critical path. A stale cached shell from an older build is replaced automatically: the app checks for a new version on load, when the tab regains focus, and every ten minutes, then reloads once into it.
- **Connections:** the socket authenticates with a short-lived single-use ticket (plus the session cookie), so a proxy or iframe that drops cookie credentials on the WebSocket upgrade still connects, and a refused upgrade falls back to long-polling automatically instead of retrying a blocked transport forever. A handshake that keeps failing is reported with **Retry** rather than spinning on "Connecting…".
- **Drops and restarts:** a lost connection no longer ends the run. The scene keeps rendering under a small "Connection lost. Reconnecting…" banner while the client repairs its session (an expired cookie is refreshed automatically) and rejoins the same room, where the seat is held for 12 seconds. Only **Leave**, a closed room, or a handshake that keeps failing reaches the error screen.
- **Infinity Robux:** Every account has unlimited local credits. No checkout, payment network, external transfer or cash value exists. **Marketplace → Sell an item** publishes a customized wearable from a built-in style. Other accounts can buy, equip or refund it. Click the balance for the purchase/refund ledger and net developer earnings. Refunding unequips the item and reverses the matching creator credit. Use **Avatar** to change your look and save the outfit you take into games.

## Building with a sentence

**Create → Build with AI** turns a plain-language request into a real, editable draft. Type something like _"a neon race track at night with 10 gates"_ or _"a lava dragon battle arena"_, press **Design it** to preview the theme, mode, category and part count, then **Open in Studio** to refine it by hand.

The generator is local and deterministic — it parses your words for a theme and game mode, then builds actual geometry with the same builder the templates use. It needs no external model, no API key and no network, so it also works in the desktop build and is covered by the test suite. Numbers in the prompt steer scale ("20 jumps", "huge tower"), and every part it creates can be moved, scaled, recoloured, scripted or deleted like anything else. It is a starting point, not a finished game: objectives, scripts, lighting and publishing are still yours.

The eleven built-in worlds are credited **By LXR** under a dedicated platform account. The five in-world hosts (KaiNova, Luna, Blitz, Mochi, Ryder) are automated guides who run their own worlds — they are no longer added to anyone's friend list. Two clearly labelled demo accounts (`demo_aria`, `demo_kit`) show how the friends UI works.

## LXR Studio

1. Open **Create** and choose a baseplate, obstacle course, collection world or racing circuit. Save keeps changes private; published games remain at the last released version.
2. Drag to orbit, right-drag to pan, and scroll to zoom. Select parts in the viewport or Explorer. Double-click an Explorer entry or press F to focus. Insert places a part at the current camera target. Tools 1–4 select, move, scale and rotate (Y axis). Properties allow precise values. Use Ctrl/Cmd+D to duplicate, Delete to remove and Ctrl/Cmd+Z to undo. Terrain can raise, paint or erase blocks.
3. Choose **World settings** for theme, objective, respawn plane and game mode. Each world needs a spawn. Up to 500 parts are supported. The physics engine uses yaw-rotated box colliders, including approximations for curved shapes. Checkpoints, hazards, race gates (in Explorer order), collectibles, springs, and portals have built-in behavior.
4. Select a part and open **Script**. Touch scripts run once on contact entry, both in local playtest and on the authoritative server. They are validated data, not JavaScript or Luau. Example:

   ```text
   # A bonus pad
   score 5
   boost 16
   message Great jump!
   if score >= 20
     win
   end
   ```

   Commands: `message text`, `score 1..100`, `speed 1..30`, `boost 1..30`, `teleport Exact part name`, `checkpoint`, `respawn`, `win`, and `if score >= N` / `end`. There is no arbitrary code execution, network or filesystem access, recursion, or looping. Each part is limited to 64 instructions.

5. Click **Test** (F5) and **Stop** to return to editing. Save with Ctrl/Cmd+S. Frame the world in the viewport and choose **Publish**. The current view becomes the game cover. Publishing makes the saved world playable via Discover, search, and the creator profile. Publishing an update restarts its rooms and clears obsolete checkpoints. Unpublishing hides it but keeps the draft.

## Desktop packages

`npm run desktop` builds installable packages into `release/` from the already built client, a bundled Node runtime and the bundled server. It needs the pinned runtime archives in `.cache/deps` (download them with `node tools/runtime.mjs`) and `mksquashfs`/`unsquashfs` from squashfs-tools 4.7.2 (point `SQUASHFS_TOOLS` at their directory; the build uses the local copy). Go 1.26 builds the two small Windows executables. Packages are unsigned; macOS and Windows will warn about that until you sign them with your own certificate.

| Artifact                 | What runs                                                                                                                                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LXR-x86_64.AppImage`    | Self-extracting x86-64 Linux AppImage. Uses `tar` and `xz` already present on desktop Linux; no FUSE or root. `--appimage-extract` unpacks it.                                                                                                                                |
| `lxr_2.0.0_amd64.deb`    | Debian/Ubuntu package installing to `/opt/lxr` with an `lxr` command and menu entry.                                                                                                                                                                                          |
| `LXR-Setup-x64.exe`      | Per-user Windows installer: a 64-bit GUI program with the application ZIP appended. Installs under `%LOCALAPPDATA%\Programs\LXR` and adds a Start Menu shortcut. Only these two executables are original Go programs; the Node runtime and app are the same files as on disk. |
| `LXR-macOS-arm64.tar.xz` | Unsigned `LXR.app` for Apple silicon (macOS 13+). Open it once with right-click → Open, or sign/notarize it for distribution.                                                                                                                                                 |

Every package contains the client, engine, API, SQLite storage, simulation worker and a Node 22.24 runtime, so it plays without a separate Node install. The display still uses a WebGL 2 browser installed on the computer (Chrome, Edge, Firefox or Safari); the launcher opens it and stops the local server 120 seconds after the last socket closes. Use `--no-browser` to keep serving, `--server=https://origin` to point at a hosted LXR instead of local data, or set `LXR_PORT`, `LXR_HOME` and `LXR_ORIGIN`. Locally stored profiles live in the per-user data directory, not in the installation directory. Building one platform's package needs that platform's runtime archive in `.cache/deps`; `tools/runtime.mjs` downloads and verifies any of the three, and `LXR_OUT` changes the output directory.

The AppImage and Debian package were launched on this Linux x86-64 machine and completed an account, Socket.IO worker and rendered 3D action check. The Windows and macOS artifacts were inspected as PE/ZIP and Mach-O archives but not executed, because this machine has neither Wine nor macOS. Their installer logic and bundle layout still need a run on real hardware before release. The packages are not code-signed.

## Code and verification

- `src/` — React and TypeScript app. The 3D editor, avatar preview, marketplace and player load on demand. Three.js instancing batches static scenery. Store item previews share one offscreen context.
- `shared/` — types, original launch catalog, level generators, bounded script compiler and deterministic simulation shared by the editor and game workers.
- `server/` — Express API, SQLite WAL database, parameterized queries, salted scrypt password hashes, rotated HttpOnly sessions with hashed tokens, origin checks and rate limits. Ownership and pricing are checked on the server. Inventory and double-entry ledger writes are atomic.
- `server/rooms.ts`, `pool.ts`, `simulation-worker.ts` — up to 12 participants per room; overflow matchmaking, per-room physics at 30 Hz and synchronized snapshots at 15 Hz. Clients send normalized controls, never scores or positions. Rooms are distributed across CPU workers and unloaded when empty. The room directory and presence service are single-host, not a distributed cluster.

```sh
npm run check        # TypeScript, including server, tests and tools
npm test             # 30 real HTTP/Socket.IO, SQLite, worker, simulation and scripting tests
npm run build        # Type checking and optimized client bundle
npm run verify:desktop  # Inspect packaged releases; add CHROMIUM=... for a rendered check
```

The browser suite is `node tests/packages.mjs` with `CHROMIUM=/path/to/chrome`; it starts each Linux package on a spare port with an isolated profile, then joins a room and plays. Mobile layouts (320–900 px, portrait and landscape), the touch and gamepad controls, offline caching and the Studio are covered by manual Chromium checks during development; they are not part of `npm test` because the default CI environment has no browser.

The tests use isolated databases and ephemeral ports. Before an unrestricted public launch, add account recovery, age-appropriate privacy and safety controls, moderation/reporting for chat and user content, monitoring, backups and load testing. Multi-host deployment would also require shared storage, distributed presence and room routing. LXR is a working independent platform, not a compatible implementation of the Roblox runtime or Studio file format.
