// test-backend.js - Run this to test your backend without authentication
import fetch from 'node-fetch';

const API_BASE = 'http://localhost:5000';

async function testBackend() {
  console.log('🧪 Testing Backend Connection...\n');

  // Test 1: Health Check
  try {
    console.log('1️⃣ Testing health check endpoint...');
    const health = await fetch(`${API_BASE}/`);
    const healthData = await health.json();
    console.log('✅ Health check passed:', healthData);
  } catch (err) {
    console.log('❌ Health check failed:', err.message);
    return;
  }

  // Test 2: Register a test user
  try {
    console.log('\n2️⃣ Registering test user...');
    const register = await fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'testuser',
        email: 'test@example.com',
        password: 'test123'
      })
    });
    
    if (register.ok) {
      console.log('✅ User registered successfully');
    } else {
      const error = await register.json();
      console.log('⚠️ Registration:', error.message);
    }
  } catch (err) {
    console.log('❌ Registration failed:', err.message);
  }

  console.log('\n✨ Backend tests complete!');
  console.log('💡 Now login through your frontend with:');
  console.log('   Email: test@example.com');
  console.log('   Password: test123');
}

testBackend();