const db = require('../utils/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { logAction } = require('../utils/auditLogger');
const { parseTabularFile, normalizeDateOfBirth } = require('../utils/importParser');
const { getJwtSecret } = require('../config/secrets');

const JWT_SECRET = getJwtSecret();

const ALLOWED_CREATION_MAP = {
  ADMIN: ['HOD', 'WARDEN', 'SECURITY'],
  HOD: ['MENTOR'],
  MENTOR: ['STUDENT'],
};

const resolveUserDepartment = async (user) => {
  if (user?.department) return user.department;
  if (!user?.userId) return null;
  const [rows] = await db.execute('SELECT department FROM User WHERE id = ?', [user.userId]);
  return rows[0]?.department || null;
};

exports.register = async (req, res) => {
  await logAction({
    actionType: 'UNAUTHORIZED_REGISTER_ATTEMPT',
    description: `Blocked public self-registration attempt for ${req.body?.email || 'unknown'}`,
    ipAddress: req.ip || req.connection?.remoteAddress,
  });
  return res.status(403).json({
    message:
      'Public self-registration is disabled for Karpagam Institute of Technology. Accounts are created strictly by Admin, HOD, or Mentor.',
  });
};

exports.createManagedAccount = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role: targetRole,
      department,
      hostel_block,
      date_of_birth,
      phone_number,
      parent_mobile_1,
      parent_mobile_2,
    } = req.body;
    const creator = req.user;
    const allowedTargets = ALLOWED_CREATION_MAP[creator.role] || [];

    if (!allowedTargets.includes(targetRole)) {
      await logAction({
        actionType: 'UNAUTHORIZED_ACCOUNT_CREATE',
        description: `Blocked ${creator.role} from creating ${targetRole} account (${email})`,
        userId: creator.userId,
        userRole: creator.role,
        ipAddress: req.ip || req.connection?.remoteAddress,
      });
      return res.status(403).json({
        message: `${creator.role} is not authorized to create ${targetRole} accounts`,
      });
    }

    const [existingUsers] = await db.execute('SELECT id FROM User WHERE email = ?', [email]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = crypto.randomUUID();
    const date = new Date().toISOString().slice(0, 19).replace('T', ' ');

    let assignedDept = department || null;
    let assignedBlock = hostel_block || null;
    let assignedMentorId = null;

    if (creator.role === 'HOD') {
      assignedDept = (await resolveUserDepartment(creator)) || department || null;
      assignedBlock = null;
    } else if (creator.role === 'MENTOR') {
      assignedDept = (await resolveUserDepartment(creator)) || department || null;
      assignedMentorId = creator.userId;
    } else if (creator.role === 'ADMIN') {
      if (targetRole !== 'HOD') assignedDept = null;
      if (targetRole !== 'WARDEN') assignedBlock = null;
    }

    const dobNormalized = date_of_birth ? normalizeDateOfBirth(date_of_birth) : null;
    if (date_of_birth && !dobNormalized) {
      return res.status(400).json({ message: 'Invalid Date of Birth format' });
    }

    await db.execute(
      `INSERT INTO User (
         id, name, email, password, role, department, hostel_block, mentor_id,
         phone_number, date_of_birth, parent_mobile_1, parent_mobile_2, must_change_password,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        name,
        email,
        hashedPassword,
        targetRole,
        assignedDept,
        assignedBlock,
        assignedMentorId,
        phone_number || null,
        dobNormalized,
        parent_mobile_1 || null,
        parent_mobile_2 || null,
        true,
        date,
        date,
      ]
    );

    await logAction({
      actionType: 'ACCOUNT_CREATED',
      description: `${creator.role} created ${targetRole} account (${email})`,
      userId: creator.userId,
      userRole: creator.role,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    res.status(201).json({
      message: `${targetRole} account created successfully`,
      user: {
        id: userId,
        name,
        email,
        role: targetRole,
        department: assignedDept,
        hostel_block: assignedBlock,
        mentor_id: assignedMentorId,
      },
    });
  } catch (error) {
    console.error('Create managed account error:', error);
    res.status(500).json({ message: 'Server error creating account' });
  }
};

exports.getManagedAccounts = async (req, res) => {
  try {
    const { role, userId } = req.user;
    let query =
      'SELECT u.id, u.name, u.email, u.role, u.department, u.hostel_block, u.mentor_id, m.name AS mentor_name, u.date_of_birth, u.phone_number, u.parent_mobile_1, u.parent_mobile_2, u.created_at FROM User u LEFT JOIN User m ON u.mentor_id = m.id';
    let params = [];

    if (role === 'ADMIN') {
      query += " WHERE u.role IN ('HOD', 'WARDEN', 'SECURITY') ORDER BY u.created_at DESC";
    } else if (role === 'HOD') {
      const hodDepartment = await resolveUserDepartment(req.user);
      if (!hodDepartment) {
        return res.status(200).json({ accounts: [] });
      }
      query += " WHERE u.role IN ('MENTOR', 'STUDENT') AND u.department = ? ORDER BY u.created_at DESC";
      params = [hodDepartment];
    } else if (role === 'MENTOR') {
      query += " WHERE u.role = 'STUDENT' AND u.mentor_id = ? ORDER BY u.created_at DESC";
      params = [userId];
    } else {
      return res.status(403).json({ message: 'Not authorized to manage accounts' });
    }

    const [accounts] = await db.execute(query, params);
    res.status(200).json({ accounts });
  } catch (error) {
    console.error('Get managed accounts error:', error);
    res.status(500).json({ message: 'Server error fetching managed accounts' });
  }
};

exports._hierarchy = ALLOWED_CREATION_MAP;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s-]{10,16}$/;
const digitCount = (v) => String(v || '').replace(/\D/g, '').length;

const pickField = (row, keys) => {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== '') return row[k];
  }
  return '';
};

exports.bulkImportAccounts = async (req, res) => {
  try {
    const creator = req.user;
    const targetRole = req.body.role;
    const allowedTargets = ALLOWED_CREATION_MAP[creator.role] || [];

    if (!targetRole || !allowedTargets.includes(targetRole)) {
      await logAction({
        actionType: 'UNAUTHORIZED_BULK_IMPORT',
        description: `Blocked ${creator.role} bulk import for role ${targetRole || 'UNKNOWN'}`,
        userId: creator.userId,
        userRole: creator.role,
        ipAddress: req.ip || req.connection?.remoteAddress,
      });
      return res.status(403).json({
        message: `${creator.role} is not authorized to bulk import ${targetRole || 'these'} accounts`,
      });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Please upload a .csv or .xlsx file' });
    }

    let parsed;
    try {
      parsed = parseTabularFile(req.file.buffer, req.file.originalname);
    } catch (parseErr) {
      return res.status(400).json({ message: parseErr.message });
    }

    if (!parsed.rows || parsed.rows.length === 0) {
      return res.status(400).json({ message: 'Uploaded file contains no data rows' });
    }

    const [existingRows] = await db.execute('SELECT LOWER(email) AS email FROM User');
    const existingEmails = new Set(existingRows.map((r) => r.email));
    const seenEmails = new Set();

    const defaultPasswordHash = await bcrypt.hash('password123', 10);
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const creatorDepartment =
      creator.role === 'HOD' || creator.role === 'MENTOR' ? await resolveUserDepartment(creator) : null;

    const succeeded = [];
    const failedRecords = [];

    for (const row of parsed.rows) {
      const name = pickField(row, ['name', 'full_name', 'student_name']);
      const emailRaw = pickField(row, ['email', 'college_email', 'email_address']);
      const email = emailRaw.toLowerCase();
      const dobRaw = pickField(row, ['date_of_birth', 'dob']);
      const mobile = pickField(row, ['mobile_number', 'mobile', 'phone_number', 'phone']);
      const parentMobile1 = pickField(row, ['parent_mobile_number_1', 'parent_mobile_1', 'parent_phone_1']);
      const parentMobile2 = pickField(row, ['parent_mobile_number_2', 'parent_mobile_2', 'parent_phone_2']);
      const rowDept = pickField(row, ['department', 'dept']);
      const rowBlock = pickField(row, ['hostel_block', 'block']);

      const errors = [];
      if (!name || name.length < 2) errors.push('Name is required (min 2 chars)');
      if (!email || !EMAIL_RE.test(email)) errors.push('Valid Email is required');
      else if (seenEmails.has(email)) errors.push('Duplicate email in uploaded file');
      else if (existingEmails.has(email)) errors.push('Email already exists in system');

      const dobNormalized = normalizeDateOfBirth(dobRaw);
      if (!dobRaw) errors.push('Date of Birth is required');
      else if (!dobNormalized) errors.push('Invalid Date of Birth format (use YYYY-MM-DD or DD/MM/YYYY)');

      if (!mobile || !PHONE_RE.test(mobile) || digitCount(mobile) < 10) {
        errors.push('Valid Mobile Number (min 10 digits) is required');
      }

      if (targetRole === 'STUDENT') {
        if (!parentMobile1 || !PHONE_RE.test(parentMobile1) || digitCount(parentMobile1) < 10) {
          errors.push('Parent Mobile Number 1 is mandatory for students (min 10 digits)');
        }
      } else if (parentMobile1 && (!PHONE_RE.test(parentMobile1) || digitCount(parentMobile1) < 10)) {
        errors.push('Parent Mobile Number 1 is invalid');
      }

      if (parentMobile2 && (!PHONE_RE.test(parentMobile2) || digitCount(parentMobile2) < 10)) {
        errors.push('Parent Mobile Number 2 is invalid');
      }

      if (errors.length > 0) {
        failedRecords.push({
          rowNumber: row._rowNumber,
          name,
          email: emailRaw,
          date_of_birth: dobRaw,
          mobile_number: mobile,
          parent_mobile_1: parentMobile1,
          parent_mobile_2: parentMobile2,
          department: rowDept,
          hostel_block: rowBlock,
          reason: errors.join('; '),
        });
        continue;
      }

      seenEmails.add(email);
      existingEmails.add(email);

      let assignedDept = rowDept || null;
      let assignedBlock = rowBlock || null;
      let assignedMentorId = null;

      if (creator.role === 'HOD') {
        assignedDept = creatorDepartment || rowDept || null;
        assignedBlock = null;
      } else if (creator.role === 'MENTOR') {
        assignedDept = creatorDepartment || rowDept || null;
        assignedMentorId = creator.userId;
      } else if (creator.role === 'ADMIN') {
        if (targetRole !== 'HOD') assignedDept = null;
        if (targetRole !== 'WARDEN') assignedBlock = null;
      }

      const userId = crypto.randomUUID();
      try {
        await db.execute(
          `INSERT INTO User (
             id, name, email, password, role, department, hostel_block, mentor_id,
             phone_number, date_of_birth, parent_mobile_1, parent_mobile_2, must_change_password,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            name,
            email,
            defaultPasswordHash,
            targetRole,
            assignedDept,
            assignedBlock,
            assignedMentorId,
            mobile,
            dobNormalized,
            parentMobile1 || null,
            parentMobile2 || null,
            true,
            now,
            now,
          ]
        );
        succeeded.push({ id: userId, name, email, role: targetRole });
      } catch (insertErr) {
        failedRecords.push({
          rowNumber: row._rowNumber,
          name,
          email: emailRaw,
          date_of_birth: dobRaw,
          mobile_number: mobile,
          parent_mobile_1: parentMobile1,
          parent_mobile_2: parentMobile2,
          department: rowDept,
          hostel_block: rowBlock,
          reason: insertErr.code === 'ER_DUP_ENTRY' ? 'Email already exists' : 'Database insert error',
        });
      }
    }

    await logAction({
      actionType: 'BULK_ACCOUNT_IMPORT',
      description: `${creator.role} bulk imported ${succeeded.length} ${targetRole} accounts (${failedRecords.length} failed)`,
      userId: creator.userId,
      userRole: creator.role,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    res.status(200).json({
      message: `Processed ${parsed.rows.length} rows: ${succeeded.length} created, ${failedRecords.length} failed`,
      total: parsed.rows.length,
      successCount: succeeded.length,
      failedCount: failedRecords.length,
      succeeded,
      failedRecords,
    });
  } catch (error) {
    console.error('Bulk import error:', error);
    res.status(500).json({ message: 'Server error during bulk import' });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const [users] = await db.execute('SELECT * FROM User WHERE email = ?', [email]);
    const user = users[0];

    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const payload = {
      userId: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      department: user.department || null,
      must_change_password: Boolean(user.must_change_password),
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    await logAction({
      actionType: 'USER_LOGIN',
      description: `User ${email} logged in`,
      userId: user.id,
      userRole: user.role,
      ipAddress: req.ip || req.connection.remoteAddress
    });

    res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        ...payload,
        hostel_block: user.hostel_block || null,
        profile_image: user.profile_image || null,
        phone_number: user.phone_number || null,
        emergency_contact: user.emergency_contact || null,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

exports.getMe = async (req, res) => {
  try {
    const [users] = await db.execute(
      'SELECT id, name, email, role, department, hostel_block, profile_image, phone_number, emergency_contact, date_of_birth, parent_mobile_1, parent_mobile_2, must_change_password FROM User WHERE id = ?',
      [req.user.userId]
    );
    const user = users[0];
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.must_change_password = Boolean(user.must_change_password);
    res.status(200).json({ user });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.userId;

    const [users] = await db.execute('SELECT password FROM User WHERE id = ?', [userId]);
    const user = users[0];

    if (!user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Incorrect current password' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const date = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await db.execute(
      'UPDATE User SET password = ?, must_change_password = false, updated_at = ? WHERE id = ?',
      [hashedPassword, date, userId]
    );

    res.status(200).json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Update password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateProfilePicture = async (req, res) => {
  try {
    const userId = req.user.userId;
    
    if (!req.file) {
      return res.status(400).json({ message: 'No image uploaded' });
    }

    const profile_image = req.file.path;
    const date = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await db.execute(
      'UPDATE User SET profile_image = ?, updated_at = ? WHERE id = ?',
      [profile_image, date, userId]
    );

    res.status(200).json({ 
      message: 'Profile picture updated successfully',
      profile_image
    });
  } catch (error) {
    console.error('Update profile picture error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { phone_number, emergency_contact } = req.body;
    const date = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await db.execute(
      'UPDATE User SET phone_number = ?, emergency_contact = ?, updated_at = ? WHERE id = ?',
      [phone_number || null, emergency_contact || null, date, userId]
    );

    res.status(200).json({ message: 'Profile updated successfully' });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ message: 'Server error updating profile' });
  }
};

exports.getNotifications = async (req, res) => {
  try {
    const userId = req.user.userId;
    const [notifications] = await db.execute(
      'SELECT * FROM Notification WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    res.status(200).json({ notifications });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({ message: 'Server error fetching notifications' });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;
    await db.execute(
      'UPDATE Notification SET is_read = true WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    res.status(200).json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ message: 'Server error marking notification as read' });
  }
};

exports.markAllNotificationsRead = async (req, res) => {
  try {
    const userId = req.user.userId;
    await db.execute('UPDATE Notification SET is_read = true WHERE user_id = ? AND is_read = false', [userId]);
    res.status(200).json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.registerDeviceToken = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { token, platform = 'web', subscription_json = null } = req.body;
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const [existing] = await db.execute('SELECT id FROM DeviceToken WHERE token = ?', [token]);
    if (existing.length > 0) {
      await db.execute(
        'UPDATE DeviceToken SET user_id = ?, platform = ?, subscription_json = ?, is_active = true, updated_at = ? WHERE token = ?',
        [userId, platform, subscription_json, now, token]
      );
    } else {
      await db.execute(
        'INSERT INTO DeviceToken (id, user_id, token, platform, subscription_json, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, true, ?, ?)',
        [crypto.randomUUID(), userId, token, platform, subscription_json, now, now]
      );
    }

    res.status(200).json({ message: 'Device notification token registered' });
  } catch (error) {
    console.error('Register device token error:', error);
    res.status(500).json({ message: 'Server error registering device token' });
  }
};

exports.getDeviceTokens = async (req, res) => {
  try {
    const [devices] = await db.execute(
      'SELECT id, platform, is_active, created_at, updated_at FROM DeviceToken WHERE user_id = ? AND is_active = true',
      [req.user.userId]
    );
    res.status(200).json({ devices });
  } catch (error) {
    console.error('Get device tokens error:', error);
    res.status(500).json({ message: 'Server error fetching device tokens' });
  }
};

exports.unregisterDeviceToken = async (req, res) => {
  try {
    const { token } = req.body || {};
    if (!token) {
      return res.status(400).json({ message: 'Device token is required' });
    }
    await db.execute(
      'UPDATE DeviceToken SET is_active = false WHERE token = ? AND user_id = ?',
      [token, req.user.userId]
    );
    res.status(200).json({ message: 'Device notification token removed' });
  } catch (error) {
    console.error('Unregister device token error:', error);
    res.status(500).json({ message: 'Server error removing device token' });
  }
};
