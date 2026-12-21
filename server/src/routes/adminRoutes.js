const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const adminValidation = require('../validations/admin.validation');

router.use(protect);
router.use(authorize('ADMIN'));

router.get('/users', adminController.getUsers);
router.patch('/users/:id', validate(adminValidation.updateUser), adminController.updateUser);
router.delete('/users/:id', adminController.deleteUser);
router.get('/stats', adminController.getStats);
router.get('/audit-logs', adminController.getAuditLogs);
router.get('/analytics', adminController.getAdvancedAnalytics);

router.get('/departments', adminController.getDepartments);
router.post('/departments', validate(adminValidation.createNamedEntity), adminController.createDepartment);
router.delete('/departments/:id', adminController.deleteDepartment);

router.get('/hostels', adminController.getHostelBlocks);
router.post('/hostels', validate(adminValidation.createNamedEntity), adminController.createHostelBlock);
router.delete('/hostels/:id', adminController.deleteHostelBlock);

module.exports = router;
