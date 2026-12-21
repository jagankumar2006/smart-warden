require('dotenv').config();
const http = require('http');
const app = require('./app');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const db = require('./utils/db');

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_jwt_key_for_smart_warden';

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
  },
});

app.set('io', io);

// Authenticate every Socket.IO connection via JWT and assign server-verified rooms only
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const [rows] = await db.execute(
      'SELECT id, role, department, hostel_block FROM User WHERE id = ?',
      [decoded.userId]
    );
    if (!rows[0]) {
      return next(new Error('User not found'));
    }
    socket.user = rows[0];
    next();
  } catch {
    next(new Error('Invalid authentication token'));
  }
});

io.on('connection', (socket) => {
  const { id, role, department, hostel_block } = socket.user;
  socket.join(id);
  socket.join(role);
  if (department) socket.join(`${role}:dept:${department}`);
  if (hostel_block) socket.join(`${role}:block:${hostel_block}`);

  socket.on('disconnect', () => {
    // Cleanup handled automatically by Socket.IO
  });
});

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
