// routes/incomeRoutes.js
import express from 'express';
import { protect, tenantMiddleware } from '../middleware/authMiddleware.js'; // Ensure correct path
import {
  healthCheck, // This healthCheck will be different from the server's global health check
  createIncome,
  getIncomes,
  getIncomeHistory,
  updateIncome,
  deleteIncome,
  restoreIncome,
  permanentDeleteIncome
} from '../controllers/incomeController.js';

const router = express.Router();

// A specific health check for the income service, potentially.
// This one is not protected.
router.get('/health', healthCheck);

// Apply protection and tenant middleware to all routes below
// Order matters: protect first to get req.user, then tenantMiddleware to get req.tenantId
router.use(protect, tenantMiddleware);

// Routes - IMPORTANT: Specific routes MUST come before parameterized routes
router.get('/history', getIncomeHistory);
router.get('/', getIncomes);
router.post('/', createIncome);
router.put('/restore/:id', restoreIncome);
router.delete('/permanent-delete/:id', permanentDeleteIncome);
router.put('/:id', updateIncome);
router.delete('/:id', deleteIncome);

export default router;