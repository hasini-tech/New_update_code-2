// routes/authRoutes.js
import express from 'express';
import { login, register, getProfile } from '../controllers/authController.js'; // Import controller functions
import { protect } from '../middleware/authMiddleware.js'; // Import middleware

const router = express.Router();

// Public routes
router.post('/login', login);
router.post('/register', register);

// Protected routes (require authentication)
router.get('/profile', protect, getProfile);

export default router; // Export the router itself