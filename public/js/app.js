/**
 * DraftBoard — Collaborative Project Management & Kanban Client
 * Pure Vanilla HTML5 / CSS3 / ES6+ JavaScript with HTML5 Drag-and-Drop
 * and Native Browser WebSocket live board synchronization.
 */

const AUTH_TOKEN_KEY = 'draftboard_token';

const state = {
  token: localStorage.getItem(AUTH_TOKEN_KEY) || null,
  currentUser: null,
  authMode: 'login',
  allUsers: [],
  projects: [],
  activeProjectId: null,
  activeProject: null,
  members: [],
  tasks: [],
  onlineUserIds: new Set(),
  notifications: [],
  unreadCount: 0,
  filters: {
    search: '',
    assignee: 'all',
    priority: 'all'
  },
  openTaskId: null,
  ws: null,
  wsReconnectTimer: null
};

/* ==========================================================================
   Helpers & API Wrapper
   ========================================================================== */

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function relativeTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const sec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

let toastTimeout = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), 2800);
}

async function api(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const res = await fetch(endpoint, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed.');
  }
  return data;
}

/* ==========================================================================
   Real-Time Native WebSocket Connection
   ========================================================================== */

function connectWebSocket() {
  disconnectWebSocket();
  if (!state.token) return;

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(state.token)}`;

  try {
    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.addEventListener('open', () => {
      const ind = document.getElementById('wsIndicator');
      ind.textContent = 'Live';
      ind.classList.remove('offline');
      if (state.activeProjectId) {
        ws.send(JSON.stringify({ type: 'subscribe_project', projectId: state.activeProjectId }));
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse(event.data);
        handleWsEvent(payload);
      } catch (_err) {
        // Ignore non-JSON messages
      }
    });

    ws.addEventListener('close', () => {
      const ind = document.getElementById('wsIndicator');
      if (ind) {
        ind.textContent = 'Reconnecting';
        ind.classList.add('offline');
      }
      if (state.token) {
        state.wsReconnectTimer = setTimeout(connectWebSocket, 3000);
      }
    });
  } catch (_err) {
    // Fallback gracefully
  }
}

function disconnectWebSocket() {
  clearTimeout(state.wsReconnectTimer);
  if (state.ws) {
    try {
      state.ws.close();
    } catch (_e) {}
    state.ws = null;
  }
}

function handleWsEvent(event) {
  switch (event.type) {
    case 'presence_update': {
      if (event.projectId === state.activeProjectId) {
        state.onlineUserIds = new Set(event.onlineUserIds || []);
        renderTeamStack();
      }
      break;
    }

    case 'task_created': {
      if (event.projectId === state.activeProjectId) {
        const exists = state.tasks.some((t) => t.id === event.task.id);
        if (!exists) {
          state.tasks.push(event.task);
          renderKanbanBoard();
          refreshSidebarSummary();
        }
      }
      break;
    }

    case 'task_updated': {
      if (event.projectId === state.activeProjectId) {
        const idx = state.tasks.findIndex((t) => t.id === event.task.id);
        if (idx !== -1) {
          state.tasks[idx] = event.task;
        } else {
          state.tasks.push(event.task);
        }
        renderKanbanBoard();
        refreshSidebarSummary();
        if (state.openTaskId === event.task.id && event.actorId !== state.currentUser.id) {
          populateDrawerFields(event.task);
        }
      }
      break;
    }

    case 'task_deleted': {
      if (event.projectId === state.activeProjectId) {
        state.tasks = state.tasks.filter((t) => t.id !== event.taskId);
        renderKanbanBoard();
        refreshSidebarSummary();
        if (state.openTaskId === event.taskId) {
          closeTaskDrawer();
        }
      }
      break;
    }

    case 'comment_created': {
      if (event.projectId === state.activeProjectId && event.task) {
        const idx = state.tasks.findIndex((t) => t.id === event.task.id);
        if (idx !== -1) {
          state.tasks[idx] = event.task;
          renderKanbanBoard();
        }
      }
      if (state.openTaskId === event.taskId) {
        loadDrawerComments(event.taskId);
      }
      break;
    }

    case 'project_updated': {
      if (event.projectId === state.activeProjectId) {
        selectProject(state.activeProjectId);
      }
      break;
    }

    case 'notification_created': {
      state.notifications.unshift(event.notification);
      state.unreadCount += 1;
      renderNotificationsUI();
      showToast(`${event.notification.actorName} ${event.notification.message}`);
      break;
    }

    default:
      break;
  }
}

/* ==========================================================================
   Session & Initial Bootstrap
   ========================================================================== */

async function bootstrap() {
  if (!state.token) {
    showAuthScreen();
    return;
  }

  try {
    const me = await api('/api/auth/me');
    state.currentUser = me.user;
    await enterWorkspace();
  } catch (_err) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    state.token = null;
    state.currentUser = null;
    showAuthScreen();
  }
}

function showAuthScreen() {
  disconnectWebSocket();
  document.getElementById('workspaceApp').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
}

async function enterWorkspace() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('workspaceApp').classList.remove('hidden');

  renderSidebarUser();
  connectWebSocket();

  const [usersRes, projRes, notifRes] = await Promise.all([
    api('/api/users'),
    api('/api/projects'),
    api('/api/notifications')
  ]);

  state.allUsers = usersRes.users || [];
  state.projects = projRes.projects || [];
  state.notifications = notifRes.notifications || [];
  state.unreadCount = notifRes.unreadCount || 0;

  renderNotificationsUI();
  renderProjectNav();

  if (state.projects.length > 0) {
    const targetId =
      state.activeProjectId && state.projects.some((p) => p.id === state.activeProjectId)
        ? state.activeProjectId
        : state.projects[0].id;
    await selectProject(targetId);
  }
}

/* ==========================================================================
   Sidebar & Topbar Rendering
   ========================================================================== */

function renderSidebarUser() {
  const box = document.getElementById('sidebarUserBox');
  const u = state.currentUser;
  if (!u) return;

  box.innerHTML = `
    <div class="sidebar-user-meta">
      <span class="avatar-circle" style="background:${escapeHtml(u.avatarColor)}">${escapeHtml(initials(u.displayName))}</span>
      <div class="sidebar-user-text">
        <strong>${escapeHtml(u.displayName)}</strong>
        <span>${escapeHtml(u.roleTitle || '@' + u.username)}</span>
      </div>
    </div>
    <button type="button" class="logout-dark-btn" id="logoutBtn">Sign out</button>
  `;

  document.getElementById('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    state.token = null;
    state.currentUser = null;
    state.activeProjectId = null;
    showAuthScreen();
  });
}

function renderProjectNav() {
  const nav = document.getElementById('projectNavList');
  nav.innerHTML = state.projects
    .map(
      (p) => `
      <button type="button" class="project-nav-btn ${p.id === state.activeProjectId ? 'active' : ''}" data-project-id="${escapeHtml(p.id)}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}</span>
        <span class="proj-key-mini">${escapeHtml(p.key)}</span>
      </button>
    `
    )
    .join('');

  nav.querySelectorAll('.project-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectProject(btn.dataset.projectId));
  });
}

async function selectProject(projectId) {
  state.activeProjectId = projectId;
  renderProjectNav();

  const data = await api(`/api/projects/${encodeURIComponent(projectId)}`);
  state.activeProject = data.project;
  state.members = data.members || [];
  state.tasks = data.tasks || [];

  document.getElementById('activeProjectKey').textContent = data.project.key;
  document.getElementById('activeProjectName').textContent = data.project.name;
  document.getElementById('activeProjectDesc').textContent =
    data.project.description || 'Collaborative team board';

  renderTeamStack();
  populateAssigneeDropdowns();
  renderKanbanBoard();
  refreshSidebarSummary();

  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ type: 'subscribe_project', projectId }));
  }
}

function renderTeamStack() {
  const stack = document.getElementById('projectMembersStack');
  stack.innerHTML = state.members
    .map((m) => {
      const isOnline = state.onlineUserIds.has(m.id) || (state.currentUser && m.id === state.currentUser.id);
      return `
        <span
          class="avatar-circle ${isOnline ? 'online' : ''}"
          style="background:${escapeHtml(m.avatarColor)}"
          title="${escapeHtml(m.displayName)} (${escapeHtml(m.roleTitle || 'Member')})${isOnline ? ' — Online' : ''}"
        >${escapeHtml(initials(m.displayName))}</span>
      `;
    })
    .join('');
}

function populateAssigneeDropdowns() {
  const filterSelect = document.getElementById('filterAssignee');
  const prevFilter = state.filters.assignee;

  filterSelect.innerHTML = `
    <option value="all">All assignees</option>
    <option value="unassigned">Unassigned</option>
    ${state.members
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.displayName)}</option>`)
      .join('')}
  `;
  filterSelect.value = state.members.some((m) => m.id === prevFilter) || prevFilter === 'unassigned' ? prevFilter : 'all';
  state.filters.assignee = filterSelect.value;

  const memberOptions = `
    <option value="">Unassigned</option>
    ${state.members
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.displayName)} (@${escapeHtml(m.username)})</option>`)
      .join('')}
  `;
  document.getElementById('taskAssigneeInput').innerHTML = memberOptions;
  document.getElementById('drawerAssigneeSelect').innerHTML = memberOptions;
}

function refreshSidebarSummary() {
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.status === 'done').length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  document.getElementById('progressPercent').textContent = `${pct}%`;
  document.getElementById('progressFill').style.width = `${pct}%`;
  document.getElementById('progressCaption').textContent = `${done} of ${total} tasks completed`;
}

function renderNotificationsUI() {
  const badge = document.getElementById('notifBadge');
  if (state.unreadCount > 0) {
    badge.textContent = state.unreadCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  const list = document.getElementById('notifList');
  if (!state.notifications.length) {
    list.innerHTML = '<div class="notif-item muted-caption">No recent updates yet.</div>';
    return;
  }

  list.innerHTML = state.notifications
    .map(
      (n) => `
      <div class="notif-item ${n.read ? '' : 'unread'}" data-proj-id="${escapeHtml(n.projectId || '')}" data-task-id="${escapeHtml(n.taskId || '')}">
        <strong>${escapeHtml(n.actorName)}</strong> ${escapeHtml(n.message)}
        <time>${escapeHtml(relativeTime(n.createdAt))}</time>
      </div>
    `
    )
    .join('');

  list.querySelectorAll('.notif-item').forEach((item) => {
    item.addEventListener('click', async () => {
      const pid = item.dataset.projId;
      const tid = item.dataset.taskId;
      document.getElementById('notifPopover').classList.add('hidden');
      if (pid && pid !== state.activeProjectId) {
        await selectProject(pid);
      }
      if (tid) {
        openTaskDrawer(tid);
      }
    });
  });
}

/* ==========================================================================
   Kanban Rendering & HTML5 Drag-and-Drop
   ========================================================================== */

function getFilteredTasks() {
  const q = state.filters.search.toLowerCase();
  const assignee = state.filters.assignee;
  const priority = state.filters.priority;

  const hasAnyFilter = Boolean(q) || assignee !== 'all' || priority !== 'all';
  document.getElementById('resetFiltersBtn').classList.toggle('hidden', !hasAnyFilter);

  return state.tasks.filter((t) => {
    if (q) {
      const hay = `${t.code} ${t.title} ${t.label}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (assignee === 'unassigned' && t.assigneeId) return false;
    if (assignee !== 'all' && assignee !== 'unassigned' && t.assigneeId !== assignee) return false;
    if (priority !== 'all' && t.priority !== priority) return false;
    return true;
  });
}

function renderKanbanBoard() {
  const statuses = ['todo', 'in_progress', 'review', 'done'];
  const filtered = getFilteredTasks();

  statuses.forEach((status) => {
    const colTasks = filtered.filter((t) => t.status === status);
    document.getElementById(`count-${status}`).textContent = colTasks.length;

    const container = document.getElementById(`list-${status}`);

    if (colTasks.length === 0) {
      container.innerHTML = `<div class="empty-col-hint">Drop tasks here</div>`;
      return;
    }

    container.innerHTML = colTasks
      .map((t) => {
        const assigneeHtml = t.assignee
          ? `<span class="avatar-circle avatar-xs" style="background:${escapeHtml(t.assignee.avatarColor)}" title="Assigned to ${escapeHtml(t.assignee.displayName)}">${escapeHtml(initials(t.assignee.displayName))}</span>`
          : `<span class="muted-caption">Unassigned</span>`;

        return `
          <article class="task-card" draggable="true" data-task-id="${escapeHtml(t.id)}">
            <div class="card-top-row">
              <span class="task-code">${escapeHtml(t.code)}</span>
              <span class="prio-badge prio-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span>
            </div>

            <h3 class="card-title">${escapeHtml(t.title)}</h3>

            <div class="card-bottom-row">
              <div class="card-badges">
                <span class="label-tag">${escapeHtml(t.label || 'task')}</span>
                ${t.commentsCount > 0 ? `<span title="Comments">&#128172; ${Number(t.commentsCount)}</span>` : ''}
                ${t.dueDate ? `<span title="Due date">${escapeHtml(t.dueDate.slice(5))}</span>` : ''}
              </div>
              ${assigneeHtml}
            </div>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('.task-card').forEach((card) => {
      const taskId = card.dataset.taskId;

      card.addEventListener('click', () => {
        openTaskDrawer(taskId);
      });

      card.addEventListener('dragstart', (e) => {
        card.classList.add('dragging');
        e.dataTransfer.setData('text/plain', taskId);
        e.dataTransfer.effectAllowed = 'move';
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        document.querySelectorAll('.col-dropzone').forEach((dz) => dz.classList.remove('drag-over'));
      });
    });
  });
}

function bindDragAndDropColumns() {
  document.querySelectorAll('.col-dropzone').forEach((dropzone) => {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropzone.classList.add('drag-over');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });

    dropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      const taskId = e.dataTransfer.getData('text/plain');
      const newStatus = dropzone.dataset.status;
      if (!taskId || !newStatus) return;

      const task = state.tasks.find((t) => t.id === taskId);
      if (!task || task.status === newStatus) return;

      // Optimistic UI update
      const oldStatus = task.status;
      task.status = newStatus;
      renderKanbanBoard();
      refreshSidebarSummary();

      try {
        const res = await api(`/api/tasks/${encodeURIComponent(taskId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: newStatus })
        });
        const idx = state.tasks.findIndex((t) => t.id === taskId);
        if (idx !== -1) state.tasks[idx] = res.task;
        renderKanbanBoard();
      } catch (err) {
        task.status = oldStatus;
        renderKanbanBoard();
        refreshSidebarSummary();
        showToast(err.message);
      }
    });
  });
}

/* ==========================================================================
   Task Detail Slide-Over Drawer & Comments
   ========================================================================== */

async function openTaskDrawer(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  state.openTaskId = taskId;
  populateDrawerFields(task);
  document.getElementById('taskDrawerBackdrop').classList.remove('hidden');
  await loadDrawerComments(taskId);
}

function populateDrawerFields(task) {
  document.getElementById('drawerTaskCode').textContent = task.code;
  document.getElementById('drawerTitleInput').value = task.title;
  document.getElementById('drawerStatusSelect').value = task.status;
  document.getElementById('drawerAssigneeSelect').value = task.assigneeId || '';
  document.getElementById('drawerPrioritySelect').value = task.priority;
  document.getElementById('drawerDueInput').value = task.dueDate || '';
  document.getElementById('drawerDescInput').value = task.description || '';
  document.getElementById('drawerUpdatedCaption').textContent = `Updated ${relativeTime(task.updatedAt)}`;
}

function closeTaskDrawer() {
  state.openTaskId = null;
  document.getElementById('taskDrawerBackdrop').classList.add('hidden');
}

async function loadDrawerComments(taskId) {
  const listEl = document.getElementById('drawerCommentsList');
  try {
    const data = await api(`/api/tasks/${encodeURIComponent(taskId)}/comments`);
    const comments = data.comments || [];

    if (!comments.length) {
      listEl.innerHTML = '<p class="muted-caption">No comments yet. Share progress or ask a question below.</p>';
      return;
    }

    listEl.innerHTML = comments
      .map(
        (c) => `
        <div class="discussion-item">
          <div class="discussion-meta">
            <span class="discussion-author">
              <span class="avatar-circle avatar-xs" style="background:${escapeHtml(c.author ? c.author.avatarColor : '#555')}">${escapeHtml(initials(c.author ? c.author.displayName : 'U'))}</span>
              ${escapeHtml(c.author ? c.author.displayName : 'Member')}
            </span>
            <span class="muted-caption">${escapeHtml(relativeTime(c.createdAt))}</span>
          </div>
          <p class="discussion-text">${escapeHtml(c.content)}</p>
        </div>
      `
      )
      .join('');
  } catch (_err) {
    listEl.innerHTML = '<p class="muted-caption">Could not load comments.</p>';
  }
}

/* ==========================================================================
   Event Listeners Setup
   ========================================================================== */

function bindWorkspaceEvents() {
  bindDragAndDropColumns();

  // Auth mode toggle
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.authMode = btn.dataset.mode;
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
      const isReg = state.authMode === 'register';
      document.getElementById('regNameField').classList.toggle('hidden', !isReg);
      document.getElementById('regMetaFields').classList.toggle('hidden', !isReg);
      document.getElementById('identifierLabel').textContent = isReg ? 'Email Address' : 'Username or Email';
      document.getElementById('loginIdentifier').placeholder = isReg
        ? 'aman@example.com'
        : 'devika_nair or devika@example.com';
      document.getElementById('authSubmitBtn').textContent = isReg
        ? 'Create Account & Enter'
        : 'Sign In to Workspace';
      document.getElementById('authError').classList.add('hidden');
    });
  });

  // Auth form submit
  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('authError');
    errEl.classList.add('hidden');

    const identifier = document.getElementById('loginIdentifier').value.trim();
    const password = document.getElementById('loginPassword').value;

    try {
      let data;
      if (state.authMode === 'register') {
        data = await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            displayName: document.getElementById('regDisplayName').value.trim(),
            username: document.getElementById('regUsername').value.trim(),
            roleTitle: document.getElementById('regRole').value.trim(),
            email: identifier,
            password
          })
        });
      } else {
        data = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password })
        });
      }

      state.token = data.token;
      state.currentUser = data.user;
      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      document.getElementById('authForm').reset();
      await enterWorkspace();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // Instant Demo Login Buttons
  document.querySelectorAll('.demo-user-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const data = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: btn.dataset.user, password: 'password123' })
        });
        state.token = data.token;
        state.currentUser = data.user;
        localStorage.setItem(AUTH_TOKEN_KEY, data.token);
        await enterWorkspace();
        showToast(`Signed in as ${data.user.displayName}`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  // Close buttons on modals
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  // New Project Modal
  document.getElementById('openNewProjectBtn').addEventListener('click', () => {
    const container = document.getElementById('newProjectMembersCheckboxes');
    const others = state.allUsers.filter((u) => u.id !== state.currentUser.id);
    container.innerHTML = others.length
      ? others
          .map(
            (u) => `
          <label class="checkbox-row">
            <input type="checkbox" value="${escapeHtml(u.id)}" checked />
            <span>${escapeHtml(u.displayName)} <span class="muted-caption">(@${escapeHtml(u.username)})</span></span>
          </label>
        `
          )
          .join('')
      : '<span class="muted-caption">No other workspace users yet.</span>';

    document.getElementById('newProjectModal').classList.remove('hidden');
  });

  document.getElementById('newProjectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const checkedIds = Array.from(
      document.querySelectorAll('#newProjectMembersCheckboxes input[type="checkbox"]:checked')
    ).map((cb) => cb.value);

    try {
      const data = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('projNameInput').value.trim(),
          key: document.getElementById('projKeyInput').value.trim(),
          description: document.getElementById('projDescInput').value.trim(),
          memberIds: checkedIds
        })
      });

      document.getElementById('newProjectForm').reset();
      document.getElementById('newProjectModal').classList.add('hidden');

      const projRes = await api('/api/projects');
      state.projects = projRes.projects || [];
      await selectProject(data.project.id);
      showToast(`Project "${data.project.name}" created.`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Invite Member Modal
  document.getElementById('openInviteModalBtn').addEventListener('click', async () => {
    const usersRes = await api('/api/users');
    state.allUsers = usersRes.users || [];
    const currentMemberIds = new Set(state.members.map((m) => m.id));
    const available = state.allUsers.filter((u) => !currentMemberIds.has(u.id));

    const select = document.getElementById('inviteSelectUser');
    document.getElementById('inviteError').classList.add('hidden');

    if (available.length === 0) {
      select.innerHTML = `<option value="">All workspace members are already on this board</option>`;
    } else {
      select.innerHTML = available
        .map((u) => `<option value="${escapeHtml(u.username)}">${escapeHtml(u.displayName)} (@${escapeHtml(u.username)})</option>`)
        .join('');
    }
    document.getElementById('inviteMemberModal').classList.remove('hidden');
  });

  document.getElementById('inviteMemberForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const identifier = document.getElementById('inviteSelectUser').value;
    if (!identifier) {
      document.getElementById('inviteMemberModal').classList.add('hidden');
      return;
    }

    try {
      await api(`/api/projects/${encodeURIComponent(state.activeProjectId)}/members`, {
        method: 'POST',
        body: JSON.stringify({ identifier })
      });
      document.getElementById('inviteMemberModal').classList.add('hidden');
      await selectProject(state.activeProjectId);
      showToast('Member added to project.');
    } catch (err) {
      const errBox = document.getElementById('inviteError');
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Open New Task Modal (top button + column '+' buttons)
  document.getElementById('openNewTaskBtn').addEventListener('click', () => {
    document.getElementById('taskStatusInput').value = 'todo';
    document.getElementById('newTaskModal').classList.remove('hidden');
    document.getElementById('taskTitleInput').focus();
  });

  document.querySelectorAll('.col-add-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('taskStatusInput').value = btn.dataset.quickStatus;
      document.getElementById('newTaskModal').classList.remove('hidden');
      document.getElementById('taskTitleInput').focus();
    });
  });

  document.getElementById('newTaskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeProjectId) return;

    try {
      const payload = {
        title: document.getElementById('taskTitleInput').value.trim(),
        description: document.getElementById('taskDescInput').value.trim(),
        status: document.getElementById('taskStatusInput').value,
        priority: document.getElementById('taskPriorityInput').value,
        assigneeId: document.getElementById('taskAssigneeInput').value || null,
        label: document.getElementById('taskLabelInput').value,
        dueDate: document.getElementById('taskDueInput').value
      };

      const res = await api(`/api/projects/${encodeURIComponent(state.activeProjectId)}/tasks`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (!state.tasks.some((t) => t.id === res.task.id)) {
        state.tasks.push(res.task);
      }
      renderKanbanBoard();
      refreshSidebarSummary();
      document.getElementById('newTaskForm').reset();
      document.getElementById('newTaskModal').classList.add('hidden');
      showToast(`Created ${res.task.code}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Filters
  document.getElementById('taskSearchInput').addEventListener('input', (e) => {
    state.filters.search = e.target.value.trim();
    renderKanbanBoard();
  });

  document.getElementById('filterAssignee').addEventListener('change', (e) => {
    state.filters.assignee = e.target.value;
    renderKanbanBoard();
  });

  document.getElementById('filterPriority').addEventListener('change', (e) => {
    state.filters.priority = e.target.value;
    renderKanbanBoard();
  });

  document.getElementById('resetFiltersBtn').addEventListener('click', () => {
    state.filters = { search: '', assignee: 'all', priority: 'all' };
    document.getElementById('taskSearchInput').value = '';
    document.getElementById('filterAssignee').value = 'all';
    document.getElementById('filterPriority').value = 'all';
    renderKanbanBoard();
  });

  // Notifications popover
  document.getElementById('toggleNotifBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('notifPopover').classList.toggle('hidden');
  });

  document.addEventListener('click', (e) => {
    const pop = document.getElementById('notifPopover');
    if (!pop.classList.contains('hidden') && !e.target.closest('.notif-wrapper')) {
      pop.classList.add('hidden');
    }
  });

  document.getElementById('markAllReadBtn').addEventListener('click', async () => {
    await api('/api/notifications/read-all', { method: 'POST' });
    state.notifications.forEach((n) => {
      n.read = true;
    });
    state.unreadCount = 0;
    renderNotificationsUI();
  });

  // Task Drawer controls
  document.getElementById('closeDrawerBtn').addEventListener('click', closeTaskDrawer);
  document.getElementById('taskDrawerBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'taskDrawerBackdrop') closeTaskDrawer();
  });

  document.getElementById('saveTaskDetailsBtn').addEventListener('click', async () => {
    if (!state.openTaskId) return;
    try {
      const payload = {
        title: document.getElementById('drawerTitleInput').value.trim(),
        status: document.getElementById('drawerStatusSelect').value,
        assigneeId: document.getElementById('drawerAssigneeSelect').value || null,
        priority: document.getElementById('drawerPrioritySelect').value,
        dueDate: document.getElementById('drawerDueInput').value,
        description: document.getElementById('drawerDescInput').value.trim()
      };

      const res = await api(`/api/tasks/${encodeURIComponent(state.openTaskId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });

      const idx = state.tasks.findIndex((t) => t.id === state.openTaskId);
      if (idx !== -1) state.tasks[idx] = res.task;
      populateDrawerFields(res.task);
      renderKanbanBoard();
      refreshSidebarSummary();
      showToast('Task updated.');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('drawerDeleteTaskBtn').addEventListener('click', async () => {
    if (!state.openTaskId) return;
    const idToDelete = state.openTaskId;
    try {
      await api(`/api/tasks/${encodeURIComponent(idToDelete)}`, { method: 'DELETE' });
      state.tasks = state.tasks.filter((t) => t.id !== idToDelete);
      closeTaskDrawer();
      renderKanbanBoard();
      refreshSidebarSummary();
      showToast('Task deleted.');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('drawerCommentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.openTaskId) return;
    const input = document.getElementById('drawerCommentInput');
    const content = input.value.trim();
    if (!content) return;

    try {
      await api(`/api/tasks/${encodeURIComponent(state.openTaskId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content })
      });
      input.value = '';
      await loadDrawerComments(state.openTaskId);
      const task = state.tasks.find((t) => t.id === state.openTaskId);
      if (task) {
        task.commentsCount = (task.commentsCount || 0) + 1;
        renderKanbanBoard();
      }
    } catch (err) {
      showToast(err.message);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindWorkspaceEvents();
  bootstrap();
});
