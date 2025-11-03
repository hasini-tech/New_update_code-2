import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGO_URI || process.env.MONGODB_URI;
    
    if (!mongoURI) {
      throw new Error('MongoDB connection URI is not defined in environment variables');
    }

    console.log('🔗 Connecting to MongoDB...');
    
    const conn = await mongoose.connect(mongoURI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    console.log(`📂 Database: ${conn.connection.name}`);
    
    // Verify indexes
    try {
      await mongoose.connection.db.collection('users').createIndex({ email: 1 }, { unique: true });
      await mongoose.connection.db.collection('users').createIndex({ tenantId: 1 }, { unique: true });
      console.log('✅ Database indexes verified');
    } catch (indexError) {
      console.warn('⚠️ Index creation warning:', indexError.message);
    }
    
    return conn;
    
  } catch (error) {
    console.error('❌ Database connection error:', error.message);
    
    if (error.name === 'MongoNetworkError') {
      console.error('💡 Tip: Check your internet connection and MongoDB Atlas whitelist settings');
    } else if (error.name === 'MongoServerSelectionError') {
      console.error('💡 Tip: Check your MongoDB connection string and network access');
    }
    
    throw error;
  }
};

// Handle mongoose connection events
mongoose.connection.on('connected', () => {
  console.log('✅ Mongoose connected to DB');
});

mongoose.connection.on('error', (err) => {
  console.error('❌ Mongoose connection error:', err);
});

mongoose.connection.on('disconnected', () => {
  console.log('⚠️ Mongoose disconnected from DB');
});

// Close the connection when app is terminating
process.on('SIGINT', async () => {
  await mongoose.connection.close();
  console.log('✅ MongoDB connection closed due to app termination');
  process.exit(0);
});

export default connectDB;