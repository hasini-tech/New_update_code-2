// controllers/incomeController.js
import Income from '../models/income.js';
import mongoose from 'mongoose'; // Import mongoose for ObjectId validation
import asyncHandler from 'express-async-handler'; // For simplified async error handling

// Helper to check if an ID is valid
const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

export const createIncome = asyncHandler(async (req, res) => {
  const { date, type, category, subCategory, description, amount, paymentMode, remark } = req.body;

  // req.user and req.tenantId should be set by the middleware
  const userId = req.user?.id; // Use optional chaining for safety
  const tenantId = req.tenantId;

  console.log('Income Creation Request Data:', { date, type, category, subCategory, description, amount, paymentMode, remark, userId, tenantId });

  // Validate required fields explicitly
  if (!date || !category || !amount || !paymentMode) {
    res.status(400);
    throw new Error('Please enter all required fields: Date, Category, Amount, and Payment Mode.');
  }

  // Validate amount
  if (isNaN(amount) || Number(amount) <= 0) {
    res.status(400);
    throw new Error('Amount must be a positive number.');
  }

  // Validate if userId and tenantId are correctly populated and valid
  if (!userId || !isValidObjectId(userId)) {
    console.error('Validation Error: Invalid or missing userId in request. (From protect middleware?)');
    res.status(401); // Unauthorized if user ID is fundamentally missing/bad
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    console.error('Validation Error: Invalid or missing tenantId in request. (From tenantMiddleware?)');
    res.status(400); // Bad Request if tenant ID is missing/bad
    throw new Error('Tenant ID is invalid or missing. Please ensure your request includes a valid Tenant-ID header.');
  }

  const newIncome = new Income({
    user: userId,
    tenantId: tenantId,
    date: new Date(date), // Ensure date is a proper Date object
    type: type || 'income', // Default to 'income' if not provided
    category,
    subCategory,
    description,
    amount: Number(amount), // Ensure amount is a number
    paymentMode,
    remark,
  });

  const savedIncome = await newIncome.save();
  res.status(201).json(savedIncome);
});


export const getIncomes = asyncHandler(async (req, res) => {
  const userId = req.user?.id;
  const tenantId = req.tenantId;

  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }

  const incomes = await Income.find({ user: userId, tenantId: tenantId, isDeleted: false }).sort({ date: -1 });
  res.status(200).json(incomes);
});


export const updateIncome = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const tenantId = req.tenantId;
  const { date, type, category, subCategory, description, amount, paymentMode, remark } = req.body;

  if (!isValidObjectId(id)) {
    res.status(400);
    throw new Error('Invalid income entry ID provided.');
  }
  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }
  if (!date || !category || !amount || !paymentMode) {
    res.status(400);
    throw new Error('Please enter all required fields: Date, Category, Amount, and Payment Mode.');
  }
  if (isNaN(amount) || Number(amount) <= 0) {
    res.status(400);
    throw new Error('Amount must be a positive number.');
  }

  const updatedIncome = await Income.findOneAndUpdate(
    { _id: id, user: userId, tenantId: tenantId, isDeleted: false },
    { date, type, category, subCategory, description, amount: Number(amount), paymentMode, remark },
    { new: true, runValidators: true }
  );

  if (!updatedIncome) {
    res.status(404);
    throw new Error('Income entry not found or you do not have permission to update it.');
  }

  res.status(200).json(updatedIncome);
});


export const deleteIncome = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const tenantId = req.tenantId;

  if (!isValidObjectId(id)) {
    res.status(400);
    throw new Error('Invalid income entry ID provided.');
  }
  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }

  const income = await Income.findOneAndUpdate(
    { _id: id, user: userId, tenantId: tenantId, isDeleted: false },
    { isDeleted: true, deletedAt: new Date() },
    { new: true }
  );

  if (!income) {
    res.status(404);
    throw new Error('Income entry not found or already deleted.');
  }

  res.status(200).json({ message: 'Income entry successfully moved to history.', incomeId: id });
});


export const healthCheck = (req, res) => {
  res.status(200).json({ message: 'Income service is healthy!' });
};


export const getIncomeHistory = asyncHandler(async (req, res) => {
  const userId = req.user?.id;
  const tenantId = req.tenantId;

  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }

  const history = await Income.find({ user: userId, tenantId: tenantId, isDeleted: true }).sort({ deletedAt: -1 });
  res.status(200).json(history);
});


export const restoreIncome = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const tenantId = req.tenantId;

  if (!isValidObjectId(id)) {
    res.status(400);
    throw new Error('Invalid income entry ID provided for restore.');
  }
  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }

  const restoredIncome = await Income.findOneAndUpdate(
    { _id: id, user: userId, tenantId: tenantId, isDeleted: true },
    { isDeleted: false, $unset: { deletedAt: 1 } }, // Remove deletedAt field
    { new: true }
  );

  if (!restoredIncome) {
    res.status(404);
    throw new Error('Deleted income entry not found or already restored.');
  }

  res.status(200).json({ message: 'Income entry restored successfully.', restoredIncome });
});


export const permanentDeleteIncome = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const tenantId = req.tenantId;

  if (!isValidObjectId(id)) {
    res.status(400);
    throw new Error('Invalid income entry ID provided for permanent delete.');
  }
  if (!userId || !isValidObjectId(userId)) {
    res.status(401);
    throw new Error('Authentication required. User ID is invalid or missing.');
  }
  if (!tenantId) {
    res.status(400);
    throw new Error('Tenant ID is invalid or missing.');
  }

  const result = await Income.deleteOne({ _id: id, user: userId, tenantId: tenantId, isDeleted: true });

  if (result.deletedCount === 0) {
    res.status(404);
    throw new Error('Deleted income entry not found or you do not have permission to delete it permanently.');
  }

  res.status(200).json({ message: 'Income entry permanently deleted successfully.' });
});