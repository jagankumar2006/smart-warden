const express = require('express');
const router = express.Router();
const passwordRecoveryController = require('../controllers/passwordRecoveryController');
const validate = require('../middleware/validate');
const authValidation = require('../validations/auth.validation');
const { createRateLimiter } = require('../middleware/rateLimit');

const recoveryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password recovery requests. Please try again later.',
});

router.post('/forgot-password', recoveryLimiter, validate(authValidation.forgotPassword), passwordRecoveryController.requestPasswordReset);
router.post('/reset-password/:token', recoveryLimiter, validate(authValidation.resetPassword), passwordRecoveryController.resetPassword);

module.exports = router;
