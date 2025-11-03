import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true, select: false },
  tenantId: { type: String, unique: true },
  companyName: String,
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Generate 2-6 digit tenant ID after user is created
userSchema.post('save', async function(doc, next) {
  if (!doc.tenantId) {
    // Generate a random 2-6 digit number (100000 to 999999)
    const randomTenantId = Math.floor(100000 + Math.random() * 900000).toString();
    doc.tenantId = randomTenantId;
    await doc.save();
  }
  next();
});

// Method to compare password
userSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model('User', userSchema);
export default User;