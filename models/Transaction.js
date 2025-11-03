// models/Transaction.js
import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema({
  tenantId: {
    type: String,
    required: [true, 'Tenant ID is required'],
    index: true,
    trim: true
  },
  date: {
    type: Date,
    required: [true, 'Date is required'],
    default: Date.now
  },
  type: {
    type: String,
    enum: {
      values: ['expense', 'income'],
      message: 'Type must be either expense or income'
    },
    default: 'expense',
    required: [true, 'Type is required']
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    trim: true,
    maxlength: [100, 'Category cannot exceed 100 characters']
  },
  subCategory: {
    type: String,
    trim: true,
    default: '',
    maxlength: [100, 'Sub-category cannot exceed 100 characters']
  },
  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  amount: {
    type: Number,
    required: [true, 'Amount is required'],
    min: [0, 'Amount must be positive'],
    validate: {
      validator: function(value) {
        return !isNaN(value) && isFinite(value);
      },
      message: 'Amount must be a valid number'
    }
  },
  paymentMode: {
    type: String,
    required: [true, 'Payment mode is required'],
    enum: {
      values: ['Cash', 'BankTransfer', 'GPay', 'Card', 'Other'],
      message: 'Payment mode must be Cash, BankTransfer, GPay, Card, or Other'
    },
    default: 'Cash'
  },
  remark: {
    type: String,
    trim: true,
    default: '',
    maxlength: [500, 'Remark cannot exceed 500 characters']
  }
}, {
  timestamps: true, // Adds createdAt and updatedAt automatically
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// ==================== INDEXES ====================
// Compound index for efficient queries by tenant and date
transactionSchema.index({ tenantId: 1, date: -1 });
transactionSchema.index({ tenantId: 1, category: 1 });
transactionSchema.index({ tenantId: 1, type: 1 });
transactionSchema.index({ tenantId: 1, createdAt: -1 });

// ==================== VIRTUAL PROPERTIES ====================
// Format amount for display
transactionSchema.virtual('formattedAmount').get(function() {
  return `₹${this.amount.toLocaleString('en-IN')}`;
});

// Format date for display
transactionSchema.virtual('formattedDate').get(function() {
  return new Date(this.date).toLocaleDateString('en-IN');
});

// ==================== INSTANCE METHODS ====================
// Check if transaction is recent (within last 7 days)
transactionSchema.methods.isRecent = function() {
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  return this.date >= weekAgo;
};

// ==================== STATIC METHODS ====================
// Get total expenses for a tenant
transactionSchema.statics.getTotalExpenses = async function(tenantId) {
  const result = await this.aggregate([
    { $match: { tenantId, type: 'expense' } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]);
  return result.length > 0 ? result[0].total : 0;
};

// Get total income for a tenant
transactionSchema.statics.getTotalIncome = async function(tenantId) {
  const result = await this.aggregate([
    { $match: { tenantId, type: 'income' } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]);
  return result.length > 0 ? result[0].total : 0;
};

// Get category-wise breakdown
transactionSchema.statics.getCategoryBreakdown = async function(tenantId, type = 'expense') {
  return await this.aggregate([
    { $match: { tenantId, type } },
    { 
      $group: { 
        _id: '$category', 
        total: { $sum: '$amount' },
        count: { $sum: 1 }
      } 
    },
    { $sort: { total: -1 } }
  ]);
};

// ==================== MIDDLEWARE ====================
// Pre-save middleware to format dates
transactionSchema.pre('save', function(next) {
  if (this.isModified('date')) {
    // Ensure date is at start of day
    const date = new Date(this.date);
    date.setHours(0, 0, 0, 0);
    this.date = date;
  }
  next();
});

// Post-save middleware for logging
transactionSchema.post('save', function(doc) {
  console.log(`✅ Transaction saved: ${doc._id} | Amount: ₹${doc.amount} | Category: ${doc.category}`);
});

// Post-remove middleware for logging
transactionSchema.post('remove', function(doc) {
  console.log(`🗑️ Transaction removed: ${doc._id}`);
});

const Transaction = mongoose.model('Transaction', transactionSchema);

export default Transaction;