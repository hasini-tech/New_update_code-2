// index.js (if kept as separate server)
import express from 'express';
import axios from 'axios';
import dotenv from 'dotenv';
import cors from 'cors';

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json()); // Added for consistency

const {
  SHOPIFY_API_KEY,
  SHOPIFY_API_PASSWORD,
  SHOPIFY_STORE_DOMAIN,
} = process.env;

const shopifyAuth = {
  username: SHOPIFY_API_KEY,
  password: SHOPIFY_API_PASSWORD,
};

app.get('/api/revenue', async (req, res) => {
  const { from, to } = req.query;

  try {
    const response = await axios.get(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2024-01/orders.json`,
      {
        auth: shopifyAuth,
        params: {
          status: 'any',
          created_at_min: `${from}T00:00:00Z`,
          created_at_max: `${to}T23:59:59Z`,
        },
      }
    );

    const orders = response.data.orders; // Fixed: 'order' to 'orders'

    const revenueMap = {};
    let totalRevenue = 0;

    orders.forEach((order) => {
      const date = new Date(order.created_at).toISOString().split('T')[0];
      const revenue = parseFloat(order.total_price);
      totalRevenue += revenue;
      revenueMap[date] = (revenueMap[date] || 0) + revenue;
    });

    const result = Object.entries(revenueMap).map(([date, revenue]) => ({
      date,
      revenue,
    }));

    res.json({ totalRevenue, data: result });
  } catch (err) {
    console.error('Shopify error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch revenue' });
  }
});

app.listen(5001, () => console.log('✅ Server on http://localhost:5001')); // Changed port