# DraftBoard — Collaborative Project Management Tool

A shared Kanban board for small teams. Projects, task cards, assignments, comments and live updates — all in one place, all in the browser.

Built for the **CodeAlpha Full Stack Development Internship — Task 3 (Project Management Tool)**.

```text
Frontend     : HTML5 + CSS3 + Vanilla JavaScript (ES6+)
Backend      : Node.js built-in modules only (http, crypto, fs, path)
Real time    : custom RFC 6455 WebSocket hub (no socket.io)
Database     : data/store.json (auto-created, atomic writes)
Dependencies : none — zero `npm install`
```

---

## Table of Contents

1. [Feature List](#feature-list)
2. [Quick Start (60 seconds)](#quick-start-60-seconds)
3. [Demo Accounts](#demo-accounts)
4. [Testing Real-Time Sync](#testing-real-time-sync)
5. [Feature Walkthrough](#feature-walkthrough)
6. [Project Structure](#project-structure)
7. [REST API Reference](#rest-api-reference)
8. [WebSocket Events](#websocket-events)
9. [How Authentication Works](#how-authentication-works)
10. [Where Is the Data Stored?](#where-is-the-data-stored)
11. [Troubleshooting](#troubleshooting)
12. [CodeAlpha Submission Notes](#codealpha-submission-notes)

---

## Feature List

| Area | What it does |
| :--- | :--- |
| **Authentication** | Register / log in with username *or* email. Passwords hashed with `crypto.scryptSync` (random salt, 64-byte key). Sessions use `HMAC-SHA256` signed tokens valid for 14 days. |
| **Group projects** | Create projects with a name and an issue key (`CMP`, `UIK`). Issue numbers are generated per project, so cards read `CMP-1`, `CMP-2`, `UIK-3` — like real trackers. |
| **Team members** | Invite any registered member to a project. Each project keeps its own member list with roles (`owner` / `member`). |
| **Kanban board** | Four columns — **To Do**, **In Progress**, **In Review**, **Done**. Drag a card between columns with HTML5 drag & drop; the move is saved and broadcast instantly. |
| **Task cards** | Title, description, priority (`High` / `Medium` / `Low`), label, assignee and due date. Edit or delete from the card drawer. |
| **Filters** | Filter the board by assignee, priority or free-text search without leaving the page. |
| **Task comments** | Slide-over drawer per task with a threaded comment list and timestamped authors. |
| **Live presence** | Online / offline dots next to project members, driven by the WebSocket hub. |
| **Notifications** | Activity bell with an unread badge. Created when someone is added to a project, assigned a card, or comments on your task. "Mark all as read" supported. |
| **Project progress** | Each project card shows task counts and a completion percentage computed from the Done column. |

---

## Quick Start (60 seconds)

**Requirement:** Node.js 18 or newer (`node -v` should print `v18.x` or higher).

```bash
# 1. Open the project folder in a terminal
cd CodeAlpha_ProjectManagement

# 2. Start the server — no npm install
node server.js
```

You will see:

```text
DraftBoard server listening on http://0.0.0.0:3002
```

Open your browser at:

```text
http://localhost:3002
```

> **The `0.0.0.0` in the terminal is not a browser address.** It only means the server accepts connections on all network interfaces. Always open `localhost:3002`.
>
> Stop the server with `Ctrl + C`.

### ⚠️ Do NOT use VS Code "Live Server"

This is a **Node.js application**, not a static site. Live Server serves files on port `5500` and knows nothing about the REST API or the WebSocket hub, so the board will load without data and real-time sync will fail. Use `node server.js` and open `localhost:3002`.

If port 3002 is busy, pick another one:

```bash
# Windows PowerShell
$env:PORT=4000; node server.js

# macOS / Linux
PORT=4000 node server.js
```

### Folder must be complete

`server.js` requires the `src/` folder (router, crypto, store, WebSocket hub and API routes). If you see `Cannot find module './src/lib/router'`, the ZIP was only partially extracted — re-extract the whole archive so that `server.js`, `package.json`, `src/` and `public/` sit in the same folder. The server now checks this on startup and prints exactly which files are missing.

---

## Demo Accounts

Four members are seeded on first run. All share the same password.

| Username | Password | Role in seed data |
| :--- | :--- | :--- |
| `devika_nair` | `password123` | Engineering lead — owns both projects |
| `rohan_kulkarni` | `password123` | Backend developer |
| `sana_mirza` | `password123` | Product designer |
| `vikram_das` | `password123` | QA / reviewer |

Seed projects:

| Key | Project | Description |
| :--- | :--- | :--- |
| `CMP` | Campus Placement Portal v2 | Student-facing placement workflow |
| `UIK` | Internal Component Kit | Shared UI component library |

---

## Testing Real-Time Sync

Real-time is the bonus part of the assignment, so demonstrate it properly:

1. Open `http://localhost:3002` in a **normal window** and log in as `devika_nair`.
2. Open `http://localhost:3002` in an **incognito window** and log in as `rohan_kulkarni`.
3. Both of you open the same project (e.g. *Campus Placement Portal v2*).
4. In window 1, **drag a card** from *To Do* to *In Progress* → in window 2 the same card moves live and the activity bell shows an unread badge.
5. In window 1, open a task and **post a comment** → window 2 gets `comment_created` and a notification.
6. Close window 2 → window 1's presence dots update to offline.

Nothing is polled: every update travels over the WebSocket connection (`/ws`).

---

## Feature Walkthrough

A five-minute checklist that covers every requirement:

1. **Register** a new account, log out, and log back in.
2. **Create a project** with a key like `WEB` and add `sana_mirza` as a member.
3. **Create a task** in *To Do* with priority `High`, assignee, label and a due date.
4. **Drag** it through *In Progress → In Review → Done* and watch the project completion percentage update.
5. **Filter** the board by assignee and by priority, then clear the filters.
6. **Open the task drawer**, edit the description, and post two comments.
7. **Delete** a comment-bearing task and confirm it disappears from the board.
8. Check the **notification bell** — you should have unread activity from the actions above.

---

## Project Structure

```text
CodeAlpha_ProjectManagement/
├── public/
│   ├── css/
│   │   └── styles.css      # Limestone / charcoal / cobalt UI, no frameworks
│   ├── js/
│   │   └── app.js          # board rendering, drag & drop, WebSocket client
│   └── index.html          # workspace shell, modals, task drawer
├── src/
│   ├── lib/
│   │   ├── crypto.js       # scrypt password hashing + HMAC-SHA256 tokens
│   │   ├── router.js       # tiny REST router + static file server
│   │   ├── store.js        # JSON store, atomic writes, seed data
│   │   └── ws.js           # RFC 6455 frame codec + room/user hub
│   └── routes/
│       └── api.js          # auth, projects, members, tasks, comments, notifications
├── data/
│   └── store.json          # created on first run (gitignored)
├── .gitignore
├── package.json            # metadata only — zero dependencies
├── README.md
└── server.js               # entry point: HTTP + WebSocket upgrade
```

Around 4,400 lines of code, no build step, no bundler.

---

## REST API Reference

All responses are JSON. Protected routes require `Authorization: Bearer <token>`.

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | — | Liveness check |
| `POST` | `/api/auth/register` | — | `{ username, displayName, email, password }` → `{ token, user }` |
| `POST` | `/api/auth/login` | — | `{ identifier, password }` (username or email) → `{ token, user }` |
| `GET` | `/api/auth/me` | ✔ | Current user |
| `GET` | `/api/users` | ✔ | All registered members (for invite pickers) |
| `GET` | `/api/projects` | ✔ | Projects you belong to, with task counts and progress |
| `POST` | `/api/projects` | ✔ | `{ name, key, description, memberIds }` |
| `GET` | `/api/projects/:projectId` | ✔ | Board payload: project, members, ordered tasks |
| `POST` | `/api/projects/:projectId/members` | ✔ | `{ userId }` — add a teammate |
| `POST` | `/api/projects/:projectId/tasks` | ✔ | `{ title, description, status, priority, label, assigneeId, dueDate }` |
| `PATCH` | `/api/tasks/:taskId` | ✔ | Partial update: move column, reassign, edit fields |
| `DELETE` | `/api/tasks/:taskId` | ✔ | Delete a task card |
| `GET` | `/api/tasks/:taskId/comments` | ✔ | Comment thread for a task |
| `POST` | `/api/tasks/:taskId/comments` | ✔ | `{ content }` — post a comment |
| `GET` | `/api/notifications` | ✔ | Activity feed with unread count |
| `POST` | `/api/notifications/read-all` | ✔ | Mark every notification as read |
| `WS` | `/ws?token=<token>` | ✔ | Live board sync + presence (see below) |

Task statuses: `todo`, `in_progress`, `review`, `done`. Priorities: `high`, `medium`, `low`.

Quick manual test:

```bash
# log in and copy the token
curl -s -X POST http://localhost:3002/api/auth/login ^
  -H "Content-Type: application/json" ^
  -d "{\"identifier\":\"devika_nair\",\"password\":\"password123\"}"

# list your projects
curl -s http://localhost:3002/api/projects -H "Authorization: Bearer <PASTE_TOKEN>"
```

*(On macOS/Linux use `\` instead of `^`.)*

---

## WebSocket Events

Connect to `ws://localhost:3002/ws?token=<token>` (the frontend does this automatically). Messages are JSON with a `type` field.

**Client → server**

| Message | Purpose |
| :--- | :--- |
| `subscribe_project` | `{ projectId }` — join that project's broadcast room |
| `auth` | `{ token }` — re-authenticate on an existing socket |

**Server → client**

| Message | When it fires |
| :--- | :--- |
| `connected` | Right after the socket opens |
| `presence_update` | Someone joins/leaves a project room — drives online dots |
| `task_created` | A card was added |
| `task_updated` | A card moved, was reassigned or edited |
| `task_deleted` | A card was removed |
| `comment_created` | A new task comment |
| `notification_created` | Personal notification for the signed-in user |

---

## How Authentication Works

1. On register, `crypto.scryptSync(password, salt, 64)` hashes the password with a fresh 16-byte salt; stored as `salt:hash`.
2. Login compares with `crypto.timingSafeEqual` (constant time — no timing side channel).
3. Tokens are `base64url(header).base64url(payload).HMAC-SHA256`, with `exp = now + 14 days`. The signing secret comes from `JWT_SECRET` if set, otherwise a built-in development default.
4. Every protected route verifies signature + expiry, then loads the user. The WebSocket handshake verifies the same token from the `?token=` query string.

Passwords never appear in any API response and are never stored in plain text.

---

## Where Is the Data Stored?

Everything lives in **`data/store.json`**:

```json
{
  "counters": { "user": 4, "project": 2, "task": 6, "comment": 0, "notification": 0 },
  "users": [...],
  "projects": [...],
  "members": [...],
  "tasks": [...],
  "comments": [...],
  "notifications": [...]
}
```

- Created and seeded automatically on first run.
- Writes are atomic: data goes to a `.tmp` file, then renames over the real file, so a crash mid-write cannot corrupt the database.
- Gitignored. Delete it and restart to get back to the clean seeded state.

---

## Troubleshooting

| Problem | Cause | Fix |
| :--- | :--- | :--- |
| `Cannot find module './src/lib/router'` | `src/` folder missing — partial extraction/download | Re-extract the complete ZIP so `src/` and `public/` sit next to `server.js`. Restart; the server lists any missing files by name. |
| `DraftBoard server listening on http://0.0.0.0:3002` and nothing else | That is the success message | Open `http://localhost:3002` in the browser |
| Board loads but no cards / login does nothing | Served by Live Server instead of Node | Stop Live Server, run `node server.js`, open port 3002 |
| `EADDRINUSE: address already in use` | Another server already on 3002 | Close the old terminal or run `PORT=4000 node server.js` |
| Real-time updates not showing | Only one window open, or socket blocked | Open two windows/incognito as described above; check the browser console for the socket status |
| Everything reset after restart | `data/store.json` was deleted | Expected behaviour — it reseeds automatically |
| Notifications empty | They are personal to your account | Log in as the user who was assigned/commented |

---

## CodeAlpha Submission Notes

- **GitHub repository name must be:** `CodeAlpha_ProjectManagement`
- Recommended repo root: `server.js`, `package.json`, `README.md`, `public/`, `src/`, `.gitignore` (never commit `data/store.json`).
- In the LinkedIn video, show: `node server.js` → log in as `devika_nair` → drag a card across columns in one window while `rohan_kulkarni`'s window updates live → post a comment → open `src/lib/ws.js` in the editor to show the WebSocket hub.
- Tag `@CodeAlpha` and attach the GitHub repo link.

---

## License

MIT — free to read, fork and learn from.
