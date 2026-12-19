const jwt = require('jsonwebtoken');
const db = require('../utils/db');

const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_jwt_key_for_smart_warden';

exports.protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const [rows] = await db.execute(
      'SELECT id, name, email, role, department, hostel_block FROM User WHERE id = ?',
      [decoded.userId]
    );
    const dbUser = rows[0];
    if (!dbUser) {
      return res.status(401).json({ message: 'Not authorized, user no longer exists' });
    }

    req.user = {
      userId: dbUser.id,
      role: dbUser.role,
      name: dbUser.name,
      email: dbUser.email,
      department: dbUser.department || null,
      hostel_block: dbUser.hostel_block || null,
    };
    next();
  } catch (error) {
    console.error('JWT verification error:', error.message);
    res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `User role ${req.user ? req.user.role : 'Unknown'} is not authorized to access this route`,
      });
    }
    next();
  };
};
