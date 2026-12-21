const db = require('../utils/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { logAction } = require('../utils/auditLogger');

const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_jwt_key_for_smart_warden';

const ALLOWED_CREATION_MAP = {
  ADMIN: ['HOD', 'WARDEN', 'SECURITY'],
  HOD: ['MENTOR'],
  MENTOR: ['STUDENT'],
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
    const { name, email, password, role: targetRole, department, hostel_block } = req.body;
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
      assignedDept = creator.department || department || null;
      assignedBlock = null;
    } else if (creator.role === 'MENTOR') {
      assignedDept = creator.department || department || null;
      assignedMentorId = creator.userId;
    } else if (creator.role === 'ADMIN') {
      if (targetRole !== 'HOD') assignedDept = null;
      if (targetRole !== 'WARDEN') assignedBlock = null;
    }

    await db.execute(
      `INSERT INTO User (id, name, email, password, role, department, hostel_block, mentor_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, name, email, hashedPassword, targetRole, assignedDept, assignedBlock, assignedMentorId, date, date]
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
    const { role, userId, department } = req.user;
    let query = 'SELECT id, name, email, role, department, hostel_block, mentor_id, created_at FROM User';
    let params = [];

    if (role === 'ADMIN') {
      query += " WHERE role IN ('HOD', 'WARDEN', 'SECURITY') ORDER BY created_at DESC";
    } else if (role === 'HOD') {
      if (department) {
        query += " WHERE role = 'MENTOR' AND department = ? ORDER BY created_at DESC";
        params = [department];
      } else {
        query += " WHERE role = 'MENTOR' ORDER BY created_at DESC";
      }
    } else if (role === 'MENTOR') {
      query += " WHERE role = 'STUDENT' AND mentor_id = ? ORDER BY created_at DESC";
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
      user: payload,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

exports.getMe = async (req, res) => {
  try {
    const [users] = await db.execute(
      'SELECT id, name, email, role, department, hostel_block, profile_image, phone_number, emergency_contact FROM User WHERE id = ?',
      [req.user.userId]
    );
    const user = users[0];
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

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

    await db.execute('UPDATE User SET password = ?, updated_at = ? WHERE id = ?', [hashedPassword, date, userId]);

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
