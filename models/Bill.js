// models/Bill.js
import mongoose from 'mongoose';

const billSchema = new mongoose.Schema({
  tenantId: {
    type: String,
    required: [true, 'Tenant ID is required'],
    index: true
  },
  name: {
    type: String,
    required: [true, 'Bill name is required'],
    trim: true
  },
  amount: {
    type: Number,
    required: [true, 'Amount is required'],
    min: [0, 'Amount must be positive']
  },
  dueDate: {
    type: Date,
    required: [true, 'Due date is required']
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    trim: true
  },
  paid: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// ✅ Compound index for efficient queries by tenant and date
billSchema.index({ tenantId: 1, dueDate: 1 });
billSchema.index({ tenantId: 1, paid: 1 });

const Bill = mongoose.model('Bill', billSchema);

export default Bill;