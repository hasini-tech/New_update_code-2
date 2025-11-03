// ==================== FILE 2: controllers/transactionsController.js ====================
// controllers/transactionsController.js
import Transaction from '../models/Transaction.js';
import mongoose from 'mongoose';

const DEFAULT_USER_ID = new mongoose.Types.ObjectId('000000000000000000000002');

export const getTransactions = async (req, res) => {
  try {
    const userId = req.user?.id || DEFAULT_USER_ID;
    console.log('✅ Fetching transactions for user:', userId);
    
    const transactions = await Transaction.find({ tenantId: userId }).sort({ date: -1 });
    
    console.log(`✅ Found ${transactions.length} transactions`);
    
    res.status(200).json(transactions);
  } catch (error) {
    console.error('❌ Error fetching transactions:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transactions.',
    });
  }
};

export const addTransaction = async (req, res) => {
  try {
    const { amount, type, description, date, category, subCategory, paymentMode, remark } = req.body;
    const userId = req.user?.id || DEFAULT_USER_ID;

    console.log('✅ Creating transaction for user:', userId);
    console.log('📦 Request body:', req.body);

    // Validation
    if (!amount || !category || !paymentMode) {
      console.log('❌ Missing required fields');
      return res.status(400).json({
        success: false,
        message: 'Amount, Category, and Payment Mode are required.',
      });
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a valid positive number.',
      });
    }

    // Create new transaction
    const newTransaction = new Transaction({
      tenantId: userId,
      amount: parsedAmount,
      type: type || 'expense',
      description: description || '',
      date: date || new Date(),
      category: category || 'Miscellaneous Expenses',
      subCategory: subCategory || '',
      paymentMode: paymentMode || 'Cash',
      remark: remark || ''
    });
    
    console.log('📝 Transaction object to save:', newTransaction);
    
    // Save to MongoDB
    await newTransaction.save();

    console.log('✅ Transaction saved:', newTransaction._id);

    res.status(201).json(newTransaction);
  } catch (error) {
    console.error('❌ Error adding transaction:', error);
    
    if (error.name === 'ValidationError') {
      console.log('❌ Validation Error Details:', error.errors);
      return res.status(400).json({ 
        success: false, 
        message: 'Validation failed', 
        error: error.message,
        details: error.errors
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to add transaction.',
      error: error.message
    });
  }
};

export const updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, type, description, date, category, subCategory, paymentMode, remark } = req.body;
    const userId = req.user?.id || DEFAULT_USER_ID;

    console.log('✅ Updating transaction:', id);

    if (!amount || !category || !paymentMode) {
      return res.status(400).json({
        success: false,
        message: 'Amount, Category, and Payment Mode are required.',
      });
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a valid positive number.',
      });
    }

    const updatedTransaction = await Transaction.findOneAndUpdate(
      { _id: id, tenantId: userId },
      {
        amount: parsedAmount,
        type: type || 'expense',
        description: description || '',
        date: date || new Date(),
        category,
        subCategory: subCategory || '',
        paymentMode,
        remark: remark || ''
      },
      { new: true, runValidators: true }
    );

    if (!updatedTransaction) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found or unauthorized.',
      });
    }

    console.log('✅ Transaction updated:', updatedTransaction._id);

    res.status(200).json(updatedTransaction);
  } catch (error) {
    console.error('❌ Error updating transaction:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update transaction.',
      error: error.message
    });
  }
};

export const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id || DEFAULT_USER_ID;

    console.log('✅ Deleting transaction:', id);

    const deletedTransaction = await Transaction.findOneAndDelete({
      _id: id,
      tenantId: userId
    });

    if (!deletedTransaction) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found or unauthorized.',
      });
    }

    console.log('✅ Transaction deleted:', deletedTransaction._id);

    res.status(200).json({
      success: true,
      message: 'Transaction deleted successfully.',
    });
  } catch (error) {
    console.error('❌ Error deleting transaction:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete transaction.',
      error: error.message
    });
  }
};

export const bulkCreateTransactions = async (req, res) => {
  try {
    const transactions = req.body;
    const userId = req.user?.id || DEFAULT_USER_ID;

    console.log('✅ Bulk creating transactions:', transactions.length, 'items');

    if (!Array.isArray(transactions) || transactions.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid data format. Expected an array of transactions.',
      });
    }

    const transactionsWithUser = transactions.map(t => ({
      ...t,
      tenantId: userId,
      amount: parseFloat(t.amount),
      type: t.type || 'expense',
      description: t.description || '',
      date: t.date || new Date(),
      category: t.category || 'Miscellaneous Expenses',
      subCategory: t.subCategory || '',
      paymentMode: t.paymentMode || 'Cash',
      remark: t.remark || ''
    }));

    const createdTransactions = await Transaction.insertMany(transactionsWithUser, {
      ordered: false
    });

    console.log('✅ Bulk created:', createdTransactions.length, 'transactions');

    res.status(201).json({
      success: true,
      message: 'Transactions created successfully.',
      count: createdTransactions.length,
      transactions: createdTransactions
    });
  } catch (error) {
    console.error('❌ Error bulk creating transactions:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to bulk create transactions.',
      error: error.message
    });
  }
};

export const syncTransactions = async (req, res) => {
  try {
    const transactions = req.body;
    const userId = req.user?.id || DEFAULT_USER_ID;

    console.log('✅ Syncing transactions:', transactions.length, 'items');

    if (!Array.isArray(transactions) || transactions.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No transactions to sync.',
        count: 0
      });
    }

    const transactionsWithUser = transactions.map(t => ({
      ...t,
      tenantId: userId,
      amount: parseFloat(t.amount),
      type: t.type || 'expense',
      description: t.description || '',
      date: t.date || new Date(),
      category: t.category || 'Miscellaneous Expenses',
      subCategory: t.subCategory || '',
      paymentMode: t.paymentMode || 'Cash',
      remark: t.remark || ''
    }));

    const syncedTransactions = await Transaction.insertMany(transactionsWithUser, {
      ordered: false
    });

    console.log('✅ Synced:', syncedTransactions.length, 'transactions');

    res.status(200).json({
      success: true,
      message: 'Transactions synced successfully.',
      count: syncedTransactions.length
    });
  } catch (error) {
    console.error('❌ Error syncing transactions:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to sync transactions.',
      error: error.message
    });
  }
};