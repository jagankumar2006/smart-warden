const express = require('express');
const router = express.Router();
const gatePassController = require('../controllers/gatePassController');
const { protect, authorize } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');
const validate = require('../middleware/validate');
const gatePassValidation = require('../validations/gatePass.validation');
const { createRateLimiter } = require('../middleware/rateLimit');

const qrVerifyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many QR verification attempts. Please wait a moment.',
  keyGenerator: (req) => req.user?.userId || req.ip,
});

/**
 * @swagger
 * tags:
 *   name: GatePass
 *   description: Gate pass management, QR verification & central ledger
 */

/**
 * @swagger
 * /api/gatepass:
 *   get:
 *     summary: Get synchronized gate passes according to user role
 *     tags: [GatePass]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of gate passes
 */
router.post('/', protect, authorize('STUDENT'), upload.single('document'), validate(gatePassValidation.createGatePass), gatePassController.createGatePass);
router.get('/', protect, gatePassController.getGatePasses);
router.get('/export', protect, gatePassController.exportGatePasses);
router.post('/archive-old', protect, authorize('ADMIN'), gatePassController.archiveOldPasses);
router.post('/verify-qr', protect, authorize('SECURITY', 'WARDEN', 'ADMIN'), qrVerifyLimiter, validate(gatePassValidation.verifyQr), gatePassController.verifyQr);
router.patch('/:id/status', protect, authorize('MENTOR', 'HOD', 'WARDEN', 'SECURITY'), validate(gatePassValidation.updateGatePassStatus), gatePassController.updateGatePassStatus);
router.patch('/:id/timings', protect, authorize('WARDEN', 'ADMIN'), validate(gatePassValidation.updateTimings), gatePassController.updateGatePassTimings);
router.get('/:id/audit', protect, gatePassController.getPassAuditHistory);

module.exports = router;
