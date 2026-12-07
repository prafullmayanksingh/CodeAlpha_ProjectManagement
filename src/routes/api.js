const { sendJson } = require('../lib/router');
const { store } = require('../lib/store');
const { hashPassword, verifyPassword, signToken, generateId } = require('../lib/crypto');
const { wsHub } = require('../lib/ws');

const AVATAR_COLORS = ['#2B4C7E', '#3D6B52', '#9C4A32', '#6A4E3B', '#545E75', '#7C3E4A'];
const VALID_STATUSES = ['todo', 'in_progress', 'review', 'done'];
const VALID_PRIORITIES = ['low', 'medium', 'high'];
const VALID_LABELS = ['feature', 'backend', 'design', 'bug', 'qa', 'docs'];

function isProjectMember(projectId, userId) {
  return store.state.members.some((m) => m.projectId === projectId && m.userId === userId);
}

function enrichTask(task) {
  const assignee = task.assigneeId
    ? store.publicUser(store.state.users.find((u) => u.id === task.assigneeId))
    : null;
  const creator = store.publicUser(store.state.users.find((u) => u.id === task.creatorId));
  const commentsCount = store.state.comments.filter((c) => c.taskId === task.id).length;

  return {
    ...task,
    assignee,
    creator,
    commentsCount
  };
}

function createNotification({ userId, actorName, message, projectId, taskId = null }) {
  if (!userId) return null;
  const notif = {
    id: generateId('ntf'),
    userId,
    actorName,
    message,
    projectId,
    taskId,
    read: false,
    createdAt: new Date().toISOString()
  };
  store.state.notifications.unshift(notif);
  // Keep latest 100 notifications per store
  if (store.state.notifications.length > 200) {
    store.state.notifications = store.state.notifications.slice(0, 200);
  }
  wsHub.sendToUser(userId, {
    type: 'notification_created',
    notification: notif
  });
  return notif;
}

function registerApiRoutes(router) {
  // Health Check
  router.get('/api/health', (_req, res) => {
    sendJson(res, 200, { status: 'ok', service: 'DraftBoard Project Management API' });
  });

  /* ------------------------------------------------------------------------
     Authentication & Directory
     ------------------------------------------------------------------------ */
  router.post('/api/auth/register', (req, res) => {
    const { username, displayName, email, roleTitle, password } = req.body;
    if (!username || !displayName || !email || !password) {
      return sendJson(res, 400, { error: 'All required fields must be filled.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const cleanName = String(displayName).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanRole = roleTitle ? String(roleTitle).trim().slice(0, 40) : 'Team Member';

    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      return sendJson(res, 400, { error: 'Username must be 3–24 characters (letters, digits, _).' });
    }
    if (String(password).length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
    }

    const duplicate = store.state.users.find(
      (u) => u.username.toLowerCase() === cleanUsername || u.email.toLowerCase() === cleanEmail
    );
    if (duplicate) {
      return sendJson(res, 409, { error: 'Username or email is already registered.' });
    }

    const newUser = {
      id: generateId('usr'),
      username: cleanUsername,
      displayName: cleanName,
      email: cleanEmail,
      roleTitle: cleanRole,
      avatarColor: AVATAR_COLORS[store.state.users.length % AVATAR_COLORS.length],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString()
    };

    store.state.users.push(newUser);

    // Automatically add new user to the first seeded workspace project so they can collaborate immediately
    const defaultProject = store.state.projects[0];
    if (defaultProject) {
      store.state.members.push({
        projectId: defaultProject.id,
        userId: newUser.id,
        role: 'member',
        joinedAt: new Date().toISOString()
      });
    }

    store.save();

    return sendJson(res, 201, {
      token: signToken(newUser.id),
      user: store.publicUser(newUser)
    });
  });

  router.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return sendJson(res, 400, { error: 'Username/email and password are required.' });
    }

    const cleanId = String(identifier).trim().toLowerCase();
    const user = store.state.users.find(
      (u) => u.username.toLowerCase() === cleanId || u.email.toLowerCase() === cleanId
    );

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return sendJson(res, 401, { error: 'Invalid credentials.' });
    }

    return sendJson(res, 200, {
      token: signToken(user.id),
      user: store.publicUser(user)
    });
  });

  router.get('/api/auth/me', (req, res) => {
    sendJson(res, 200, { user: store.publicUser(req.user) });
  }, { auth: true });

  router.get('/api/users', (_req, res) => {
    sendJson(res, 200, {
      users: store.state.users.map((u) => store.publicUser(u))
    });
  }, { auth: true });

  /* ------------------------------------------------------------------------
     Group Projects & Memberships
     ------------------------------------------------------------------------ */
  router.get('/api/projects', (req, res) => {
    const myProjectIds = new Set(
      store.state.members.filter((m) => m.userId === req.user.id).map((m) => m.projectId)
    );

    const projects = store.state.projects
      .filter((p) => myProjectIds.has(p.id))
      .map((p) => {
        const memberLinks = store.state.members.filter((m) => m.projectId === p.id);
        const members = memberLinks
          .map((m) => {
            const u = store.state.users.find((usr) => usr.id === m.userId);
            return u ? { ...store.publicUser(u), projectRole: m.role } : null;
          })
          .filter(Boolean);

        const projectTasks = store.state.tasks.filter((t) => t.projectId === p.id);
        const doneCount = projectTasks.filter((t) => t.status === 'done').length;

        return {
          ...p,
          members,
          taskStats: {
            total: projectTasks.length,
            done: doneCount
          }
        };
      });

    sendJson(res, 200, { projects });
  }, { auth: true });

  router.post('/api/projects', (req, res) => {
    const { name, key, description, memberIds } = req.body;
    const cleanName = name ? String(name).trim() : '';
    if (cleanName.length < 2 || cleanName.length > 70) {
      return sendJson(res, 400, { error: 'Project name must be between 2 and 70 characters.' });
    }

    const derivedKey = (key ? String(key).trim() : cleanName.replace(/[^A-Za-z]/g, '').slice(0, 3))
      .toUpperCase()
      .slice(0, 5) || 'PRJ';

    const project = {
      id: generateId('prj'),
      key: derivedKey,
      name: cleanName,
      description: description ? String(description).trim().slice(0, 260) : '',
      ownerId: req.user.id,
      createdAt: new Date().toISOString()
    };

    store.state.projects.push(project);
    store.state.taskCounters[project.id] = 0;

    // Owner membership
    store.state.members.push({
      projectId: project.id,
      userId: req.user.id,
      role: 'owner',
      joinedAt: new Date().toISOString()
    });

    // Optional invited teammates
    if (Array.isArray(memberIds)) {
      memberIds.forEach((uid) => {
        if (uid !== req.user.id && store.state.users.some((u) => u.id === uid)) {
          if (!isProjectMember(project.id, uid)) {
            store.state.members.push({
              projectId: project.id,
              userId: uid,
              role: 'member',
              joinedAt: new Date().toISOString()
            });
            createNotification({
              userId: uid,
              actorName: req.user.displayName,
              message: `added you to project "${project.name}".`,
              projectId: project.id
            });
          }
        }
      });
    }

    store.save();
    return sendJson(res, 201, { project });
  }, { auth: true });

  router.get('/api/projects/:projectId', (req, res) => {
    const { projectId } = req.params;
    const project = store.state.projects.find((p) => p.id === projectId);
    if (!project) {
      return sendJson(res, 404, { error: 'Project not found.' });
    }
    if (!isProjectMember(projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'You are not a member of this project.' });
    }

    const members = store.state.members
      .filter((m) => m.projectId === projectId)
      .map((m) => {
        const u = store.state.users.find((usr) => usr.id === m.userId);
        return u ? { ...store.publicUser(u), projectRole: m.role } : null;
      })
      .filter(Boolean);

    const tasks = store.state.tasks
      .filter((t) => t.projectId === projectId)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
      .map(enrichTask);

    return sendJson(res, 200, { project, members, tasks });
  }, { auth: true });

  router.post('/api/projects/:projectId/members', (req, res) => {
    const { projectId } = req.params;
    const { identifier } = req.body; // userId or username or email
    const project = store.state.projects.find((p) => p.id === projectId);

    if (!project) return sendJson(res, 404, { error: 'Project not found.' });
    if (!isProjectMember(projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    const clean = String(identifier || '').trim().toLowerCase();
    const target = store.state.users.find(
      (u) => u.id === identifier || u.username.toLowerCase() === clean || u.email.toLowerCase() === clean
    );

    if (!target) {
      return sendJson(res, 404, { error: 'No registered user found with that username or email.' });
    }
    if (isProjectMember(projectId, target.id)) {
      return sendJson(res, 409, { error: `${target.displayName} is already on this board.` });
    }

    store.state.members.push({
      projectId,
      userId: target.id,
      role: 'member',
      joinedAt: new Date().toISOString()
    });

    createNotification({
      userId: target.id,
      actorName: req.user.displayName,
      message: `invited you to join "${project.name}".`,
      projectId
    });

    store.save();
    wsHub.broadcastToProject(projectId, { type: 'project_updated', projectId });

    return sendJson(res, 201, { member: { ...store.publicUser(target), projectRole: 'member' } });
  }, { auth: true });

  /* ------------------------------------------------------------------------
     Tasks (Kanban Cards) & Real-Time Drag-and-Drop Sync
     ------------------------------------------------------------------------ */
  router.post('/api/projects/:projectId/tasks', (req, res) => {
    const { projectId } = req.params;
    const project = store.state.projects.find((p) => p.id === projectId);
    if (!project) return sendJson(res, 404, { error: 'Project not found.' });
    if (!isProjectMember(projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    const { title, description, status, priority, label, assigneeId, dueDate } = req.body;
    const cleanTitle = title ? String(title).trim() : '';
    if (!cleanTitle || cleanTitle.length > 140) {
      return sendJson(res, 400, { error: 'Task title is required (max 140 chars).' });
    }

    const cleanStatus = VALID_STATUSES.includes(status) ? status : 'todo';
    const cleanPriority = VALID_PRIORITIES.includes(priority) ? priority : 'medium';
    const cleanLabel = VALID_LABELS.includes(label) ? label : 'feature';
    const validAssignee =
      assigneeId && isProjectMember(projectId, assigneeId) ? assigneeId : null;

    const nextNum = (store.state.taskCounters[projectId] || 0) + 1;
    store.state.taskCounters[projectId] = nextNum;

    const columnCount = store.state.tasks.filter(
      (t) => t.projectId === projectId && t.status === cleanStatus
    ).length;

    const now = new Date().toISOString();
    const task = {
      id: generateId('tsk'),
      projectId,
      code: `${project.key}-${nextNum}`,
      title: cleanTitle,
      description: description ? String(description).trim().slice(0, 1200) : '',
      status: cleanStatus,
      priority: cleanPriority,
      label: cleanLabel,
      assigneeId: validAssignee,
      creatorId: req.user.id,
      dueDate: dueDate ? String(dueDate).slice(0, 10) : '',
      position: columnCount + 1,
      createdAt: now,
      updatedAt: now
    };

    store.state.tasks.push(task);

    if (validAssignee && validAssignee !== req.user.id) {
      createNotification({
        userId: validAssignee,
        actorName: req.user.displayName,
        message: `assigned you to ${task.code}: "${task.title}"`,
        projectId,
        taskId: task.id
      });
    }

    store.save();

    const enriched = enrichTask(task);
    wsHub.broadcastToProject(projectId, {
      type: 'task_created',
      projectId,
      task: enriched,
      actorId: req.user.id
    });

    return sendJson(res, 201, { task: enriched });
  }, { auth: true });

  router.patch('/api/tasks/:taskId', (req, res) => {
    const { taskId } = req.params;
    const task = store.state.tasks.find((t) => t.id === taskId);
    if (!task) return sendJson(res, 404, { error: 'Task not found.' });
    if (!isProjectMember(task.projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    const prevStatus = task.status;
    const prevAssignee = task.assigneeId;

    if (req.body.title !== undefined) {
      const cleanTitle = String(req.body.title).trim();
      if (!cleanTitle) return sendJson(res, 400, { error: 'Title cannot be empty.' });
      task.title = cleanTitle.slice(0, 140);
    }
    if (req.body.description !== undefined) {
      task.description = String(req.body.description).trim().slice(0, 1200);
    }
    if (req.body.status !== undefined && VALID_STATUSES.includes(req.body.status)) {
      task.status = req.body.status;
    }
    if (req.body.priority !== undefined && VALID_PRIORITIES.includes(req.body.priority)) {
      task.priority = req.body.priority;
    }
    if (req.body.label !== undefined && VALID_LABELS.includes(req.body.label)) {
      task.label = req.body.label;
    }
    if (req.body.dueDate !== undefined) {
      task.dueDate = req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : '';
    }
    if (req.body.assigneeId !== undefined) {
      task.assigneeId =
        req.body.assigneeId && isProjectMember(task.projectId, req.body.assigneeId)
          ? req.body.assigneeId
          : null;
    }
    if (typeof req.body.position === 'number') {
      task.position = req.body.position;
    }

    task.updatedAt = new Date().toISOString();

    // Notify assignee if newly assigned
    if (task.assigneeId && task.assigneeId !== prevAssignee && task.assigneeId !== req.user.id) {
      createNotification({
        userId: task.assigneeId,
        actorName: req.user.displayName,
        message: `assigned ${task.code} to you.`,
        projectId: task.projectId,
        taskId: task.id
      });
    } else if (task.status !== prevStatus && task.assigneeId && task.assigneeId !== req.user.id) {
      const statusLabels = {
        todo: 'To Do',
        in_progress: 'In Progress',
        review: 'In Review',
        done: 'Done'
      };
      createNotification({
        userId: task.assigneeId,
        actorName: req.user.displayName,
        message: `moved ${task.code} to ${statusLabels[task.status]}.`,
        projectId: task.projectId,
        taskId: task.id
      });
    }

    store.save();

    const enriched = enrichTask(task);
    wsHub.broadcastToProject(task.projectId, {
      type: 'task_updated',
      projectId: task.projectId,
      task: enriched,
      actorId: req.user.id
    });

    return sendJson(res, 200, { task: enriched });
  }, { auth: true });

  router.delete('/api/tasks/:taskId', (req, res) => {
    const { taskId } = req.params;
    const idx = store.state.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return sendJson(res, 404, { error: 'Task not found.' });

    const task = store.state.tasks[idx];
    if (!isProjectMember(task.projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    store.state.tasks.splice(idx, 1);
    store.state.comments = store.state.comments.filter((c) => c.taskId !== taskId);
    store.save();

    wsHub.broadcastToProject(task.projectId, {
      type: 'task_deleted',
      projectId: task.projectId,
      taskId,
      actorId: req.user.id
    });

    return sendJson(res, 200, { deleted: true, taskId });
  }, { auth: true });

  /* ------------------------------------------------------------------------
     Task Comments & In-Task Communication
     ------------------------------------------------------------------------ */
  router.get('/api/tasks/:taskId/comments', (req, res) => {
    const { taskId } = req.params;
    const task = store.state.tasks.find((t) => t.id === taskId);
    if (!task) return sendJson(res, 404, { error: 'Task not found.' });
    if (!isProjectMember(task.projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    const comments = store.state.comments
      .filter((c) => c.taskId === taskId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => ({
        ...c,
        author: store.publicUser(store.state.users.find((u) => u.id === c.userId))
      }));

    return sendJson(res, 200, { comments });
  }, { auth: true });

  router.post('/api/tasks/:taskId/comments', (req, res) => {
    const { taskId } = req.params;
    const task = store.state.tasks.find((t) => t.id === taskId);
    if (!task) return sendJson(res, 404, { error: 'Task not found.' });
    if (!isProjectMember(task.projectId, req.user.id)) {
      return sendJson(res, 403, { error: 'Access denied.' });
    }

    const cleanContent = req.body.content ? String(req.body.content).trim() : '';
    if (!cleanContent || cleanContent.length > 800) {
      return sendJson(res, 400, { error: 'Comment must be 1–800 characters.' });
    }

    const comment = {
      id: generateId('cmt'),
      taskId,
      userId: req.user.id,
      content: cleanContent,
      createdAt: new Date().toISOString()
    };

    store.state.comments.push(comment);

    // Notify task assignee and creator (if different from commenter)
    const recipients = new Set([task.assigneeId, task.creatorId]);
    recipients.delete(null);
    recipients.delete(undefined);
    recipients.delete(req.user.id);

    recipients.forEach((uid) => {
      createNotification({
        userId: uid,
        actorName: req.user.displayName,
        message: `commented on ${task.code}: "${cleanContent.slice(0, 55)}${cleanContent.length > 55 ? '...' : ''}"`,
        projectId: task.projectId,
        taskId: task.id
      });
    });

    store.save();

    const enrichedComment = {
      ...comment,
      author: store.publicUser(req.user)
    };

    wsHub.broadcastToProject(task.projectId, {
      type: 'comment_created',
      projectId: task.projectId,
      taskId,
      comment: enrichedComment,
      task: enrichTask(task)
    });

    return sendJson(res, 201, { comment: enrichedComment });
  }, { auth: true });

  /* ------------------------------------------------------------------------
     Notifications
     ------------------------------------------------------------------------ */
  router.get('/api/notifications', (req, res) => {
    const items = store.state.notifications
      .filter((n) => n.userId === req.user.id)
      .slice(0, 30);

    const unreadCount = items.filter((n) => !n.read).length;
    sendJson(res, 200, { notifications: items, unreadCount });
  }, { auth: true });

  router.post('/api/notifications/read-all', (req, res) => {
    store.state.notifications.forEach((n) => {
      if (n.userId === req.user.id) {
        n.read = true;
      }
    });
    store.save();
    sendJson(res, 200, { ok: true });
  }, { auth: true });
}

module.exports = { registerApiRoutes };
