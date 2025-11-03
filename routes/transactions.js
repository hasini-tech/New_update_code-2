// routes/transactions.js
import express from 'express';
import Transaction from '../models/Transaction.js';
import { protect, tenantMiddleware } from '../middleware/authMiddleware.js';

const router = express.Router();

// Default tenant ID for unauthenticated users
const DEFAULT_TENANT_ID = '000000000000000000000002';

// ==================== IMPROVED TENANT ID MIDDLEWARE ====================
const handleTenantId = (req, res, next) => {
  // Priority: 1. From auth middleware, 2. From header, 3. Default
  if (!req.tenantId) {
    const headerTenantId = req.headers['tenant-id'] || req.headers['x-tenant-id'];
    req.tenantId = headerTenantId || DEFAULT_TENANT_ID;
  }
  
  console.log(`🏢 Processing request for tenant: ${req.tenantId}`);
  next();
};

// ==================== SIMPLIFIED OPTIONAL AUTH MIDDLEWARE ====================
const optionalAuth = async (req, res, next) => {
  try {
    // If authorization header exists, try to authenticate
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      console.log('🔐 Attempting authentication with token');
      
      // Create a custom next function to capture auth result
      await new Promise((resolve, reject) => {
        protect(req, res, (err) => {
          if (err) {
            console.log('🔐 Authentication failed, using default tenant');
            resolve(); // Continue without authentication
          } else {
            console.log('🔐 Authentication successful');
            // Now apply tenant middleware
            tenantMiddleware(req, res, (err) => {
              if (err) {
                console.log('🔐 Tenant middleware failed, using header tenant');
                resolve(); // Continue with header tenant
              } else {
                console.log('🔐 Tenant middleware applied successfully');
                resolve();
              }
            });
          }
        });
      });
    } else {
      console.log('🔐 No auth header, using default tenant handling');
    }
    
    // Ensure tenant ID is set
    if (!req.tenantId) {
      const headerTenantId = req.headers['tenant-id'] || req.headers['x-tenant-id'];
      req.tenantId = headerTenantId || DEFAULT_TENANT_ID;
    }
    
    console.log(`🔐 Final tenant ID: ${req.tenantId}`);
    next();
  } catch (error) {
    console.error('🔐 Auth middleware error:', error);
    // Fallback to default tenant
    req.tenantId = req.headers['tenant-id'] || req.headers['x-tenant-id'] || DEFAULT_TENANT_ID;
    next();
  }
};

// Apply middleware
router.use(handleTenantId);
router.use(optionalAuth);

// ==================== GET ALL TRANSACTIONS ====================
router.get('/', async (req, res) => {
  try {
    console.log('📥 Fetching transactions for tenant:', req.tenantId);
    
    const { type, category, startDate, endDate, page = 1, limit = 50 } = req.query;
    
    // Build filter
    const filter = { tenantId: req.tenantId };
    
    if (type) filter.type = type;
    if (category) filter.category = category;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate);
      if (endDate) filter.date.$lte = new Date(endDate);
    }
    
    const transactions = await Transaction.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
    
    const total = await Transaction.countDocuments(filter);
    
    console.log(`✅ Found ${transactions.length} transactions out of ${total} total`);
    
    res.status(200).json({
      success: true,
      transactions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('❌ Error fetching transactions:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch transactions', 
      error: error.message 
    });
  }
});

// ==================== CREATE NEW TRANSACTION ====================
router.post('/', async (req, res) => {
  try {
    console.log('📝 Creating transaction for tenant:', req.tenantId);
    console.log('📦 Request body:', req.body);
    
    // Validate required fields
    const { date, amount, category, paymentMode, type, description } = req.body;
    
    if (!date || amount === undefined || !category || !paymentMode) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: date, amount, category, paymentMode'
      });
    }
    
    // Set default type if not provided
    const transactionType = type || (amount < 0 ? 'expense' : 'income');
    
    const transactionData = { 
      date: new Date(date),
      amount: Math.abs(Number(amount)), // Ensure positive amount
      category,
      paymentMode,
      type: transactionType,
      description: description || `Transaction ${transactionType}`,
      tenantId: req.tenantId 
    };
    
    const transaction = await Transaction.create(transactionData);
    
    console.log('✅ Transaction created:', transaction._id);
    res.status(201).json({
      success: true,
      message: 'Transaction created successfully',
      transaction
    });
  } catch (error) {
    console.error('❌ Error creating transaction:', error);
    res.status(400).json({ 
      success: false,
      message: 'Failed to create transaction', 
      error: error.message 
    });
  }
});

// ==================== BULK IMPORT TRANSACTIONS ====================
router.post('/bulk', async (req, res) => {
  try {
    console.log('📦 Bulk importing transactions for tenant:', req.tenantId);
    
    if (!Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Request body must be an array of transactions'
      });
    }
    
    console.log('📊 Number of transactions to import:', req.body.length);
    
    const transactionsWithTenant = req.body.map(t => ({ 
      ...t, 
      tenantId: req.tenantId,
      amount: Math.abs(Number(t.amount)), // Normalize amount
      date: new Date(t.date || Date.now())
    }));
    
    const result = await Transaction.insertMany(transactionsWithTenant, { 
      ordered: false // Continue on error
    });
    
    console.log(`✅ Imported ${result.length} transactions`);
    res.status(201).json({
      success: true,
      message: `${result.length} transactions imported successfully`,
      count: result.length,
      transactions: result
    });
  } catch (error) {
    console.error('❌ Error bulk importing transactions:', error);
    
    // Handle partial success in bulk insert
    if (error.writeErrors) {
      const successCount = error.insertedDocs?.length || 0;
      res.status(207).json({
        success: true,
        message: `Partially imported ${successCount} transactions with ${error.writeErrors.length} errors`,
        count: successCount,
        errors: error.writeErrors.map(e => ({
          index: e.index,
          message: e.errmsg
        }))
      });
    } else {
      res.status(400).json({ 
        success: false,
        message: 'Failed to import transactions', 
        error: error.message 
      });
    }
  }
});

// ==================== UPDATE TRANSACTION ====================
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    console.log('✏️ Updating transaction:', id);
    console.log('📦 Update data:', req.body);
    
    // Validate required fields if provided
    if (req.body.amount !== undefined && isNaN(req.body.amount)) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a valid number'
      });
    }
    
    // Normalize amount to positive
    if (req.body.amount !== undefined) {
      req.body.amount = Math.abs(Number(req.body.amount));
    }
    
    const transaction = await Transaction.findOneAndUpdate(
      { _id: id, tenantId: req.tenantId },
      req.body,
      { 
        new: true, // Return updated document
        runValidators: true // Run schema validators
      }
    );
    
    if (!transaction) {
      console.log('❌ Transaction not found:', id);
      return res.status(404).json({ 
        success: false,
        message: 'Transaction not found or access denied' 
      });
    }
    
    console.log('✅ Transaction updated:', transaction._id);
    res.status(200).json({
      success: true,
      message: 'Transaction updated successfully',
      transaction
    });
  } catch (error) {
    console.error('❌ Error updating transaction:', error);
    res.status(400).json({ 
      success: false,
      message: 'Failed to update transaction', 
      error: error.message 
    });
  }
});

// ==================== DELETE TRANSACTION ====================
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    console.log('🗑️ Deleting transaction:', id);
    
    const transaction = await Transaction.findOneAndDelete({ 
      _id: id, 
      tenantId: req.tenantId 
    });
    
    if (!transaction) {
      console.log('❌ Transaction not found:', id);
      return res.status(404).json({ 
        success: false,
        message: 'Transaction not found or access denied' 
      });
    }
    
    console.log('✅ Transaction deleted:', id);
    res.status(200).json({ 
      success: true,
      message: 'Transaction deleted successfully',
      id: id
    });
  } catch (error) {
    console.error('❌ Error deleting transaction:', error);
    res.status(400).json({ 
      success: false,
      message: 'Failed to delete transaction', 
      error: error.message 
    });
  }
});

// ==================== GET TRANSACTION BY ID ====================
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    console.log('🔍 Fetching transaction:', id);
    
    const transaction = await Transaction.findOne({ 
      _id: id, 
      tenantId: req.tenantId 
    });
    
    if (!transaction) {
      console.log('❌ Transaction not found:', id);
      return res.status(404).json({ 
        success: false,
        message: 'Transaction not found or access denied' 
      });
    }
    
    console.log('✅ Transaction found:', transaction._id);
    res.status(200).json({
      success: true,
      transaction
    });
  } catch (error) {
    console.error('❌ Error fetching transaction:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch transaction', 
      error: error.message 
    });
  }
});

// ==================== GET STATISTICS ====================
router.get('/stats/summary', async (req, res) => {
  try {
    console.log('📊 Fetching statistics for tenant:', req.tenantId);
    
    const { startDate, endDate } = req.query;
    
    // Build date filter
    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = new Date(endDate);
    
    const filter = { tenantId: req.tenantId };
    if (startDate || endDate) {
      filter.date = dateFilter;
    }
    
    const transactions = await Transaction.find(filter);
    
    const totalExpenses = transactions
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    
    const totalIncome = transactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    
    const categoryBreakdown = transactions.reduce((acc, t) => {
      const category = t.category || 'Uncategorized';
      if (!acc[category]) {
        acc[category] = { total: 0, count: 0, type: t.type };
      }
      acc[category].total += t.amount;
      acc[category].count += 1;
      return acc;
    }, {});
    
    const stats = {
      totalExpenses,
      totalIncome,
      balance: totalIncome - totalExpenses,
      transactionCount: transactions.length,
      categoryBreakdown,
      expenseCount: transactions.filter(t => t.type === 'expense').length,
      incomeCount: transactions.filter(t => t.type === 'income').length,
      period: {
        startDate: startDate || 'all',
        endDate: endDate || 'all'
      }
    };
    
    console.log('✅ Statistics calculated');
    res.status(200).json({
      success: true,
      stats
    });
  } catch (error) {
    console.error('❌ Error fetching statistics:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch statistics', 
      error: error.message 
    });
  }
});

// ==================== GET CATEGORIES ====================
router.get('/categories/list', async (req, res) => {
  try {
    console.log('📋 Fetching categories for tenant:', req.tenantId);
    
    const categories = await Transaction.distinct('category', { 
      tenantId: req.tenantId 
    });
    
    console.log(`✅ Found ${categories.length} categories`);
    res.status(200).json({
      success: true,
      categories: categories.filter(c => c).sort() // Remove nulls and sort
    });
  } catch (error) {
    console.error('❌ Error fetching categories:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch categories', 
      error: error.message 
    });
  }
});

export default router;