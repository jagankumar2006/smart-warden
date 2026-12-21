const db = require('./db');
const crypto = require('crypto');

const insertAndEmit = async (io, userId, title, message) => {
  const id = crypto.randomUUID();
  const date = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db.execute(
    'INSERT INTO Notification (id, user_id, title, message, created_at) VALUES (?, ?, ?, ?, ?)',
    [id, userId, title, message, date]
  );
  if (io) {
    io.to(userId).emit('notification', { id, title, message, is_read: false, created_at: date });
  }
  return id;
};

/**
 * Creates a notification in the database and emits it via Socket.io to a specific user.
 */
const notifyUser = async (io, userId, title, message) => {
  try {
    await insertAndEmit(io, userId, title, message);
  } catch (error) {
    console.error('Error sending notification to user:', error);
  }
};

/**
 * Creates a notification for all users with a specific role.
 */
const notifyRole = async (io, role, title, message) => {
  try {
    const [users] = await db.execute('SELECT id FROM User WHERE role = ?', [role]);
    for (const user of users) {
      await insertAndEmit(io, user.id, title, message);
    }
  } catch (error) {
    console.error('Error sending notification to role:', error);
  }
};

/**
 * Creates a notification for users of a role scoped to a specific department.
 */
const notifyDepartmentRole = async (io, role, department, title, message) => {
  try {
    const [users] = department
      ? await db.execute('SELECT id FROM User WHERE role = ? AND department = ?', [role, department])
      : await db.execute('SELECT id FROM User WHERE role = ?', [role]);
    for (const user of users) {
      await insertAndEmit(io, user.id, title, message);
    }
  } catch (error) {
    console.error('Error sending department notification:', error);
  }
};

/**
 * Creates a notification for users of a role scoped to a hostel block (or Chief Wardens with NULL block).
 */
const notifyBlockRole = async (io, role, hostelBlock, title, message) => {
  try {
    const [users] = hostelBlock
      ? await db.execute(
          'SELECT id FROM User WHERE role = ? AND (hostel_block = ? OR hostel_block IS NULL)',
          [role, hostelBlock]
        )
      : await db.execute('SELECT id FROM User WHERE role = ?', [role]);
    for (const user of users) {
      await insertAndEmit(io, user.id, title, message);
    }
  } catch (error) {
    console.error('Error sending block notification:', error);
  }
};

module.exports = {
  notifyUser,
  notifyRole,
  notifyDepartmentRole,
  notifyBlockRole,
};
