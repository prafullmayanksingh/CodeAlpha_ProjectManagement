/**
 * Zero-dependency Atomic JSON Relational Store
 * Stores users, projects, project_members, tasks, comments, and notifications
 * in data/store.json with atomic temp-file write + rename for crash safety.
 */

const fs = require('fs');
const path = require('path');
const { hashPassword, generateId } = require('./crypto');

const dataDir = path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const storePath = path.join(dataDir, 'store.json');

function createInitialSeedData() {
  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const daysFromNow = (d) => new Date(now.getTime() + d * 86400 * 1000).toISOString().slice(0, 10);

  const pwHash = hashPassword('password123');

  const u1 = {
    id: 'usr_devika01',
    username: 'devika_nair',
    displayName: 'Devika Nair',
    email: 'devika@example.com',
    roleTitle: 'Engineering Lead',
    avatarColor: '#2B4C7E',
    passwordHash: pwHash,
    createdAt: hoursAgo(72)
  };

  const u2 = {
    id: 'usr_rohan02',
    username: 'rohan_kulkarni',
    displayName: 'Rohan Kulkarni',
    email: 'rohan@example.com',
    roleTitle: 'Backend Developer',
    avatarColor: '#3D6B52',
    passwordHash: pwHash,
    createdAt: hoursAgo(68)
  };

  const u3 = {
    id: 'usr_sana03',
    username: 'sana_mirza',
    displayName: 'Sana Qureshi',
    email: 'sana@example.com',
    roleTitle: 'Product Designer',
    avatarColor: '#9C4A32',
    passwordHash: pwHash,
    createdAt: hoursAgo(60)
  };

  const u4 = {
    id: 'usr_vikram04',
    username: 'vikram_das',
    displayName: 'Vikram Das',
    email: 'vikram@example.com',
    roleTitle: 'QA & Release',
    avatarColor: '#6A4E3B',
    passwordHash: pwHash,
    createdAt: hoursAgo(48)
  };

  const p1 = {
    id: 'prj_portal01',
    key: 'CMP',
    name: 'Campus Placement Portal v2',
    description: 'Student resume verification, company interview scheduling, and offer tracking system.',
    ownerId: u1.id,
    createdAt: hoursAgo(50)
  };

  const p2 = {
    id: 'prj_design02',
    key: 'UIK',
    name: 'Internal Component Kit',
    description: 'Accessible HTML/CSS form patterns, table pagination, and print-ready report layouts.',
    ownerId: u3.id,
    createdAt: hoursAgo(36)
  };

  const members = [
    { projectId: p1.id, userId: u1.id, role: 'owner', joinedAt: hoursAgo(50) },
    { projectId: p1.id, userId: u2.id, role: 'member', joinedAt: hoursAgo(49) },
    { projectId: p1.id, userId: u3.id, role: 'member', joinedAt: hoursAgo(48) },
    { projectId: p1.id, userId: u4.id, role: 'member', joinedAt: hoursAgo(45) },
    { projectId: p2.id, userId: u3.id, role: 'owner', joinedAt: hoursAgo(36) },
    { projectId: p2.id, userId: u1.id, role: 'member', joinedAt: hoursAgo(35) },
    { projectId: p2.id, userId: u2.id, role: 'member', joinedAt: hoursAgo(34) }
  ];

  const tasks = [
    {
      id: 'tsk_101',
      projectId: p1.id,
      code: 'CMP-1',
      title: 'Design database schema for company job postings & eligibility criteria',
      description: 'Define branch cutoffs, CGPA filters, and active backlog checks before students can apply.',
      status: 'done',
      priority: 'high',
      label: 'backend',
      assigneeId: u2.id,
      creatorId: u1.id,
      dueDate: daysFromNow(-1),
      position: 1,
      createdAt: hoursAgo(44),
      updatedAt: hoursAgo(20)
    },
    {
      id: 'tsk_102',
      projectId: p1.id,
      code: 'CMP-2',
      title: 'Build student profile & PDF resume upload validation',
      description: 'Ensure uploaded PDFs stay under 2 MB and verify mandatory academic fields.',
      status: 'in_progress',
      priority: 'high',
      label: 'feature',
      assigneeId: u1.id,
      creatorId: u1.id,
      dueDate: daysFromNow(2),
      position: 1,
      createdAt: hoursAgo(38),
      updatedAt: hoursAgo(6)
    },
    {
      id: 'tsk_103',
      projectId: p1.id,
      code: 'CMP-3',
      title: 'Wireframe recruiter shortlist table & bulk CSV export',
      description: 'Recruiters need a clean tabular view with one-click shortlist status changes and offline CSV export.',
      status: 'review',
      priority: 'medium',
      label: 'design',
      assigneeId: u3.id,
      creatorId: u1.id,
      dueDate: daysFromNow(3),
      position: 1,
      createdAt: hoursAgo(30),
      updatedAt: hoursAgo(4)
    },
    {
      id: 'tsk_104',
      projectId: p1.id,
      code: 'CMP-4',
      title: 'Add conflict check for overlapping interview time slots',
      description: 'Prevent scheduling two panel interviews for the same student within a 45-minute window.',
      status: 'todo',
      priority: 'high',
      label: 'backend',
      assigneeId: u2.id,
      creatorId: u1.id,
      dueDate: daysFromNow(5),
      position: 1,
      createdAt: hoursAgo(22),
      updatedAt: hoursAgo(22)
    },
    {
      id: 'tsk_105',
      projectId: p1.id,
      code: 'CMP-5',
      title: 'Write end-to-end smoke tests for login and role permissions',
      description: 'Verify coordinator vs student access boundaries across all API endpoints.',
      status: 'todo',
      priority: 'low',
      label: 'qa',
      assigneeId: u4.id,
      creatorId: u2.id,
      dueDate: daysFromNow(7),
      position: 2,
      createdAt: hoursAgo(14),
      updatedAt: hoursAgo(14)
    },
    {
      id: 'tsk_201',
      projectId: p2.id,
      code: 'UIK-1',
      title: 'Standardize keyboard focus rings and modal escape-key traps',
      description: 'Every dialog should return focus to its trigger button when dismissed.',
      status: 'in_progress',
      priority: 'medium',
      label: 'design',
      assigneeId: u3.id,
      creatorId: u3.id,
      dueDate: daysFromNow(4),
      position: 1,
      createdAt: hoursAgo(25),
      updatedAt: hoursAgo(8)
    },
    {
      id: 'tsk_202',
      projectId: p2.id,
      code: 'UIK-2',
      title: 'Document responsive data table CSS tokens',
      description: 'Include sticky header behaviour and compact row density toggle.',
      status: 'todo',
      priority: 'low',
      label: 'docs',
      assigneeId: u1.id,
      creatorId: u3.id,
      dueDate: daysFromNow(6),
      position: 1,
      createdAt: hoursAgo(12),
      updatedAt: hoursAgo(12)
    }
  ];

  const comments = [
    {
      id: 'cmt_01',
      taskId: 'tsk_102',
      userId: u2.id,
      content: 'Backend endpoint `/api/uploads/verify` is ready — checks `%PDF-` magic header bytes as well.',
      createdAt: hoursAgo(5)
    },
    {
      id: 'cmt_02',
      taskId: 'tsk_102',
      userId: u1.id,
      content: 'Awesome, integrating the client progress indicator this afternoon.',
      createdAt: hoursAgo(3)
    },
    {
      id: 'cmt_03',
      taskId: 'tsk_103',
      userId: u3.id,
      content: 'Uploaded the updated column spacing spec. Ready for review from engineering!',
      createdAt: hoursAgo(2)
    }
  ];

  const notifications = [
    {
      id: generateId('ntf'),
      userId: u1.id,
      actorName: 'Sana Qureshi',
      message: 'moved CMP-3 to In Review and left a comment.',
      projectId: p1.id,
      taskId: 'tsk_103',
      read: false,
      createdAt: hoursAgo(2)
    },
    {
      id: generateId('ntf'),
      userId: u2.id,
      actorName: 'Devika Nair',
      message: 'assigned you to CMP-4 (Interview slot conflict check).',
      projectId: p1.id,
      taskId: 'tsk_104',
      read: false,
      createdAt: hoursAgo(22)
    }
  ];

  return {
    users: [u1, u2, u3, u4],
    projects: [p1, p2],
    members,
    tasks,
    comments,
    notifications,
    taskCounters: {
      [p1.id]: 5,
      [p2.id]: 2
    }
  };
}

class DataStore {
  constructor() {
    this.state = null;
    this._load();
  }

  _load() {
    if (fs.existsSync(storePath)) {
      try {
        const raw = fs.readFileSync(storePath, 'utf8');
        this.state = JSON.parse(raw);
        return;
      } catch (err) {
        console.error('Corrupted store.json, recreating seed:', err);
      }
    }
    this.state = createInitialSeedData();
    this.save();
  }

  save() {
    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
  }

  publicUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      roleTitle: user.roleTitle || 'Team Member',
      avatarColor: user.avatarColor,
      createdAt: user.createdAt
    };
  }
}

const store = new DataStore();
module.exports = { store };
