// middleware/authMiddleware.js
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import asyncHandler from 'express-async-handler';

// Protect routes - verify JWT token
export const protect = asyncHandler(async (req, res, next) => {
  let token;

  // Check for token in Authorization header
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      // Get token from header
      token = req.headers.authorization.split(' ')[1];

      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Get user from token (exclude password)
      req.user = await User.findById(decoded.id).select('-password');

      if (!req.user) {
        res.status(401);
        throw new Error('User not found - token is invalid');
      }

      console.log(`✅ User authenticated: ${req.user._id}`);
      next();
    } catch (error) {
      console.error('❌ Token verification failed:', error.message);
      res.status(401);
      throw new Error('Not authorized, token failed');
    }
  }

  if (!token) {
    res.status(401);
    throw new Error('Not authorized, no token provided');
  }
});

// Tenant middleware - extract and validate tenant ID from headers
export const tenantMiddleware = (req, res, next) => {
  // Get tenant ID from headers (support both formats)
  const tenantId = req.headers['tenant-id'] || req.headers['x-tenant-id'];

  if (!tenantId) {
    return res.status(400).json({
      success: false,
      message: 'Tenant ID is required. Please include X-Tenant-ID header in your request.'
    });
  }

  // Store tenant ID in request object as string
  req.tenantId = String(tenantId);
  console.log(`🔐 Tenant ID validated: ${req.tenantId}`);
  
  next();
};