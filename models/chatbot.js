// backend/routes/chatbot.js

import express from 'express';
import axios from 'axios';
import Transaction from '../transaction';
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

const router = express.Router();
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

// MCP Client Helper
async function getMCPClient() {
  const transport = new StdioClientTransport({
    command: "node",
    args: ["./mcp-financial-advisor.js"], // Path to your MCP server script
  });
  const client = new Client({
    transport,
    format: "json",
  });
  await client.connect();
  return client;
}

// Local Data Helper Functions
async function getFinancialSummary(tenantId) {
  const summary = await Transaction.aggregate([
    { $match: { tenantId } },
    { $group: { _id: "$type", total: { $sum: "$amount" } } }
  ]);
  const income = summary.find(item => item._id === 'income')?.total || 0;
  const expense = summary.find(item => item._id === 'expense')?.total || 0;
  return {
    totalIncome: income,
    totalExpense: expense,
    balance: income - expense,
    savingsRate: income > 0 ? ((income - expense) / income * 100).toFixed(2) : 0,
  };
}

async function getTopExpenseCategory(tenantId) {
    const topCategory = await Transaction.aggregate([
        { $match: { tenantId, type: 'expense' }},
        { $group: { _id: "$category", total: { $sum: "$amount" }}},
        { $sort: { total: -1 }},
        { $limit: 1 }
    ]);
    return topCategory[0]?._id || "N/A";
}


// Suggestions Route
router.get('/suggestions', async (req, res) => {
  let mcpClient;
  try {
    const { tenantId } = req.user;

    // 1. Get local user data
    const [summary, topCategory] = await Promise.all([
      getFinancialSummary(tenantId),
      getTopExpenseCategory(tenantId),
    ]);

    // 2. Connect to MCP and get external context
    mcpClient = await getMCPClient();
    const [newsResponse, econResponse] = await Promise.all([
      mcpClient.tools.get_financial_news({ category: "economy", limit: 3 }),
      mcpClient.tools.get_economic_indicators({ indicators: ["inflation"] })
    ]);

    // Safely parse MCP responses
    const financialNews = !newsResponse.isError ? JSON.parse(newsResponse.content[0].text) : { articles: [{title: "Could not fetch news."}] };
    const economicIndicators = !econResponse.isError ? JSON.parse(econResponse.content[0].text) : { economicIndicators: { inflation: { current: 'N/A' } } };

    // 3. Build the enriched context for the AI
    const context = `
      You are an expert financial advisor AI. Analyze the user's data and the current economic context to provide 3 concise, actionable suggestions in a valid JSON format.

      USER'S FINANCIAL SUMMARY (LAST 30 DAYS):
      - Total Income: $${summary.totalIncome.toFixed(2)}
      - Total Expenses: $${summary.totalExpense.toFixed(2)}
      - Savings Rate: ${summary.savingsRate}%
      - Top Spending Category: ${topCategory}

      CURRENT ECONOMIC CONTEXT:
      - Latest Economic News: ${financialNews.articles.map(a => a.title).join("; ")}
      - Current Inflation (CPI): ${economicIndicators.economicIndicators.inflation.current}

      Based on this, generate suggestions as a JSON object with a "suggestions" key, which is an array of objects.
      Each object must have "type" (info, warning, success), "title", "description", and "category" (expense, savings, investment).
    `;

    // 4. Call the Deepseek API
    const response = await axios.post('https://api.deepseek.com/chat/completions', {
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: context }],
      response_format: { type: "json_object" }
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
      }
    });

    const result = JSON.parse(response.data.choices[0].message.content);
    res.status(200).json(result);

  } catch (error) {
    console.error("❌ Suggestions error:", error.response ? error.response.data : error.message);
    res.status(500).json({
      suggestions: [{
        type: "info",
        title: "Could Not Generate Suggestions",
        description: "An error occurred while analyzing your data. Please ensure you have added recent transactions.",
        category: "general"
      }]
    });
  } finally {
    if (mcpClient) {
      await mcpClient.disconnect();
    }
  }
});

// Chat Route
router.post('/chat', async (req, res) => {
    // This logic is from your original file and remains a good implementation
  try {
    const { messages } = req.body;
    const { tenantId } = req.user;

    const summary = await getFinancialSummary(tenantId);
    const topCategory = await getTopExpenseCategory(tenantId);

    const systemPrompt = `
      You are FinAI, an expert financial assistant.
      USER'S FINANCIAL DATA:
      - Balance: $${summary.balance.toFixed(2)}
      - Savings Rate: ${summary.savingsRate}%
      - Top Expense Category: ${topCategory}
      Provide helpful, data-driven answers. Be concise and actionable.
    `;

    const response = await axios.post('https://api.deepseek.com/chat/completions', {
      model: 'deepseek-chat',
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages
      ],
      stream: true,
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
        'Accept': 'text/event-stream'
      },
      responseType: 'stream'
    });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    response.data.pipe(res);

  } catch (error) {
    console.error("❌ Chat error:", error.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Sorry, I am having trouble right now.' });
    }
  }
});

export default router;