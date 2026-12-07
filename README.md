# DraftBoard — Collaborative Project Management Tool (`CodeAlpha_ProjectManagement`)

A real-time collaborative Kanban board and team task management application built for the **CodeAlpha Full Stack Development Internship (Task 3: Project Management Tool)**.

### Zero `npm install` Required (Campus / Restricted Wi-Fi Friendly)
This project is engineered using **100% pure Vanilla HTML5, CSS3, ES6+ JavaScript** on the frontend and **Node.js built-in standard modules** (`http`, `crypto`, `fs`, `path`) on the backend—including a custom **RFC 6455 WebSocket server** and **HMAC-SHA256 JWT authentication**.

You can clone or extract the folder and run `node server.js` directly without downloading a single package from the npm registry.

---

## Features Implemented

- **User Authentication:** Secure account registration and login with `crypto.scryptSync` salted password hashing and stateless `HMAC-SHA256` bearer tokens.
- **Group Projects & Workspaces:** Create multi-member projects with custom issue key prefixes (e.g., `CMP-1`, `UIK-2`), invite registered teammates, and track live completion percentages.
- **Interactive Kanban Board (HTML5 Drag & Drop):** Drag task cards smoothly across **To Do**, **In Progress**, **In Review**, and **Done** columns, or filter by assignee, priority, and search query.
- **Task Assignment & Metadata:** Assign tasks to project members, set priority badges (`High`, `Medium`, `Low`), category labels, descriptions, and due dates.
- **In-Task Comments & Communication:** Slide-over task drawer with threaded team comments for status updates and technical discussions.
- **Real-Time WebSockets & Notifications (Bonus Requirement):** Native WebSocket upgrade server (`ws://.../ws`) broadcasts card movements, newly created tasks, comments, online member indicators, and instant activity notifications across open browser tabs in real time.

---

## Project Structure

```text
CodeAlpha_ProjectManagement/
├── public/
│   ├── css/
│   │   └── styles.css        # Handcrafted limestone, charcoal & cobalt UI
│   ├── js/
│   │   └── app.js            # Vanilla JS Kanban, Drag-and-Drop & WebSocket client
│   └── index.html            # Workspace shell, modals & task slide-over drawer
├── src/
│   ├── lib/
│   │   ├── crypto.js         # Salted scrypt hashing & HMAC-SHA256 token signing
│   │   ├── router.js         # Lightweight REST router & static file server
│   │   ├── store.js          # Crash-safe atomic JSON relational persistence + seed
│   │   └── ws.js             # RFC 6455 WebSocket frame encoder/decoder & room hub
│   └── routes/
│       └── api.js            # Auth, projects, members, tasks, comments & notifications
├── .gitignore
├── package.json
└── server.js                 # Zero-dependency HTTP + WebSocket entry point
```

---

## How to Run Locally (No Internet / `npm install` Needed!)

1. Ensure **Node.js (v18 or newer)** is installed (`node -v`).
2. Open a terminal in the project folder and run:
   ```bash
   cd CodeAlpha_ProjectManagement
   node server.js
   ```
   *(Or `npm start` — both run `node server.js` directly without needing `node_modules`).*
3. Open your browser at:
   ```text
   http://localhost:3002
   ```

### Pre-Seeded Demo Accounts
Click any demo member button on the login screen or sign in manually:
- **Username:** `devika_nair` | **Password:** `password123` *(Engineering Lead)*
- **Username:** `rohan_kulkarni` | **Password:** `password123` *(Backend Developer)*
- **Username:** `sana_mirza` | **Password:** `password123` *(Product Designer)*

> **Tip for testing Real-Time WebSockets:** Open `http://localhost:3002` in two browser windows (one normal, one incognito) signed in as `devika_nair` and `rohan_kulkarni`. Drag a task card or post a comment in one window and watch it move and trigger a notification badge immediately in the second window!

---

## REST & WebSocket API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a new workspace member |
| `POST` | `/api/auth/login` | Authenticate & receive bearer token |
| `GET` | `/api/projects` | List all projects the user belongs to |
| `POST` | `/api/projects` | Create a new group project & invite members |
| `GET` | `/api/projects/:projectId` | Get board details, members & ordered tasks |
| `POST` | `/api/projects/:projectId/members` | Add a teammate to the project board |
| `POST` | `/api/projects/:projectId/tasks` | Create a new task card |
| `PATCH` | `/api/tasks/:taskId` | Move column, reassign, or edit task details |
| `DELETE` | `/api/tasks/:taskId` | Delete a task card |
| `GET` | `/api/tasks/:taskId/comments` | List discussion comments on a task |
| `POST` | `/api/tasks/:taskId/comments` | Post a comment & notify teammates |
| `GET` | `/api/notifications` | Fetch activity notifications |
| `WS` | `/ws?token=<jwt>` | Live board sync, presence & notification push |

---

## License

MIT License — Built for the **CodeAlpha Full Stack Development Internship**.
