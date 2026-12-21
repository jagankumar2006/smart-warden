const express = require('express');
const multer = require('multer');
const router = express.Router();
const authController = require('../controllers/authController');
const { protect, authorize } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');
const validate = require('../middleware/validate');
const authValidation = require('../validations/auth.validation');
const { createRateLimiter } = require('../middleware/rateLimit');

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many login attempts. Please try again after 15 minutes.',
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const lower = (file.originalname || '').toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.xlsx')) {
      return cb(null, true);
    }
    return cb(new Error('Only .csv or .xlsx files are allowed for bulk import'));
  },
});

/**
 * @swagger
 * tags:
 *   name: Authentication
 *   description: User management and authentication
 */

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [STUDENT, HOD, WARDEN, SECURITY]
 *     responses:
 *       201:
 *         description: User registered successfully
 */
router.post('/register', validate(authValidation.register), authController.register);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Authenticate a user
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login successful
 */
router.post('/login', loginLimiter, validate(authValidation.login), authController.login);

router.post('/accounts', protect, authorize('ADMIN', 'HOD', 'MENTOR'), validate(authValidation.createAccount), authController.createManagedAccount);
router.post('/accounts/import', protect, authorize('ADMIN', 'HOD', 'MENTOR'), memoryUpload.single('file'), authController.bulkImportAccounts);
router.get('/accounts', protect, authorize('ADMIN', 'HOD', 'MENTOR'), authController.getManagedAccounts);

router.get('/me', protect, authController.getMe);
router.put('/password', protect, validate(authValidation.updatePassword), authController.updatePassword);
router.put('/profile', protect, validate(authValidation.updateProfile), authController.updateProfile);
router.put('/profile-picture', protect, upload.single('profile_image'), authController.updateProfilePicture);
router.get('/notifications', protect, authController.getNotifications);
router.patch('/notifications/read-all', protect, authController.markAllNotificationsRead);
router.patch('/notifications/:id/read', protect, authController.markNotificationRead);

router.post('/device-tokens', protect, validate(authValidation.deviceToken), authController.registerDeviceToken);
router.get('/device-tokens', protect, authController.getDeviceTokens);
router.delete('/device-tokens', protect, authController.unregisterDeviceToken);

module.exports = router;
