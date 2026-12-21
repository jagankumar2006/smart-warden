const crypto = require('crypto');
const db = require('./db');

/**
 * Logs an action to the AuditLog table using the shared mysql2 pool.
 */
const logAction = async ({ actionType, description, userId, userRole, passId, ipAddress }) => {
  try {
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db.execute(
      `INSERT INTO AuditLog (id, actionType, description, userId, userRole, passId, ipAddress, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        actionType,
        description,
        userId || null,
        userRole || null,
        passId || null,
        ipAddress || null,
        timestamp,
      ]
    );
  } catch (error) {
    console.error('Failed to write to audit log:', error.message);
  }
};

module.exports = {
  logAction,
};
