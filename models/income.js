// models/income.js
import mongoose from "mongoose";

const incomeSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  tenantId: {
    type: String,  // Changed from ObjectId to String to match the 6-digit tenant ID
    required: true,
    index: true
  },
  date: { type: Date, required: true },
  type: { type: String, default: 'income' },
  category: { type: String, required: true },
  subCategory: { type: String },
  description: { type: String },
  amount: { type: Number, required: true },
  paymentMode: { type: String, required: true },
  remark: { type: String },
  isDeleted: { type: Boolean, default: false },
  deletedAt: { type: Date }
}, { timestamps: true });

// Add compound index for better query performance
incomeSchema.index({ tenantId: 1, user: 1, isDeleted: 1, date: -1 });

const Income = mongoose.model('Income', incomeSchema);

export default Income;