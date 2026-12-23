const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const app = express();
app.set('trust proxy', 1);

// Security and utility middlewares
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Make uploads directory accessible (authenticated only)
const path = require('path');
const { protect } = require('./middleware/authMiddleware');
app.use('/uploads', protect, express.static(path.join(__dirname, '../uploads')));

// Basic route
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'Smart Warden API is running' });
});

// Swagger Documentation (disabled in production)
if (process.env.NODE_ENV !== 'production') {
  const { swaggerUi, specs } = require('./swagger');
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));
}

// We will add routes here later
const authRoutes = require('./routes/authRoutes');
const gatePassRoutes = require('./routes/gatePassRoutes');
const adminRoutes = require('./routes/adminRoutes');
const passwordRecoveryRoutes = require('./routes/passwordRecoveryRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/gatepass', gatePassRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/recovery', passwordRecoveryRoutes);

// Error handling middleware
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    const limitLabel = req.originalUrl?.includes('/accounts/import') ? '5MB' : '1MB';
    return res.status(400).json({ message: `File size exceeds the ${limitLabel} limit` });
  }
  if (err?.name === 'MulterError' || err?.message?.includes('allowed')) {
    return res.status(400).json({ message: err.message });
  }
  console.error(err.stack);
  res.status(500).json({
    message: 'Something went wrong!',
    ...(process.env.NODE_ENV !== 'production' ? { error: err.message } : {}),
  });
});

module.exports = app;
