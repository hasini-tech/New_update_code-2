import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import mongoose from 'mongoose';
import axios from 'axios';
import 'dotenv/config';
import Transaction from './models/Transaction.js';

// --- Environment variable names ---
const {
  MONGO_URI,
  NEWS_API_KEY,
  EODHD_API_KEY,
  FRED_API_KEY,
} = process.env;

// --- Helper function to validate environment variables on startup ---
function validateEnv() {
  const requiredKeys = {
    MONGO_URI,
    NEWS_API_KEY,
    EODHD_API_KEY,
  };
  const missingKeys = Object.entries(requiredKeys)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  
  if (missingKeys.length > 0) {
    throw new Error(`MCP FATAL ERROR: Missing required environment variables: ${missingKeys.join(', ')}`);
  }
}

// --- Helper functions for standardized responses ---
function createSuccessResponse(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function createErrorResponse(message) {
  console.error(`MCP Tool Error: ${message}`);
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

// --- Main MCP Class ---
class FinancialAdvisorMCP {
  constructor() {
    this.server = new Server(
      { name: "financial-advisor-mcp", version: "2.6.0" },
      { capabilities: { tools: {} } }
    );
    this.setupToolHandlers();
    this.server.onerror = (error) => console.error("[MCP Server Error]", error);
  }

  setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        { name: "get_user_financial_profile", description: "Get complete financial profile for a specific tenant.", inputSchema: { type: "object", properties: { tenantId: { type: "string" }, days: { type: "number" } }, required: ["tenantId"] } },
        { name: "get_financial_news", description: "Get latest financial news", inputSchema: { type: "object", properties: { category: { type: "string" }, limit: { type: "number" }, topic: { type: "string" } } } },
        { name: "get_market_data", description: "Get stock market prices", inputSchema: { type: "object", properties: { symbols: { type: "array", items: { type: "string" } } }, required: ["symbols"] } },
        { name: "get_economic_indicators", description: "Get key economic indicators from FRED.", inputSchema: { type: "object", properties: { indicators: { type: "array", items: { type: "string" } } } } },
        { name: "analyze_spending_vs_market", description: "Analyzes user spending against market trends.", inputSchema: { type: "object", properties: { tenantId: { type: "string" } }, required: ["tenantId"] } },
        { name: "get_investment_opportunities", description: "Suggests investment opportunities based on user profile.", inputSchema: { type: "object", properties: { tenantId: { type: "string" }, riskTolerance: { type: "string" } }, required: ["tenantId"] } },
        { name: "get_expense_reduction_suggestions", description: "Provides suggestions to reduce expenses.", inputSchema: { type: "object", properties: { tenantId: { type: "string" } }, required: ["tenantId"] } },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      const { name, arguments: args } = params;
      try {
        // ✅ MODIFIED: Added detailed logging for every tool call
        console.error(`[MCP] Received tool call: '${name}' with args:`, JSON.stringify(args || {}));

        switch (name) {
          case "get_user_financial_profile":
             // ✅ MODIFIED: Add validation to ensure tenantId is passed before calling the function
            if (!args.tenantId) {
                return createErrorResponse("Tool 'get_user_financial_profile' requires a 'tenantId' argument.");
            }
            return await this.getUserFinancialProfile(args.tenantId, args.days);
          case "get_financial_news": 
            return await this.getFinancialNews(args.category, args.limit, args.topic);
          case "get_market_data": 
            return await this.getMarketData(args.symbols);
          case "get_economic_indicators": 
            return await this.getEconomicIndicators(args.indicators);
          case "analyze_spending_vs_market": 
            if (!args.tenantId) return createErrorResponse("Tool 'analyze_spending_vs_market' requires a 'tenantId' argument.");
            return await this.analyzeSpendingVsMarket(args.tenantId);
          case "get_investment_opportunities": 
            if (!args.tenantId) return createErrorResponse("Tool 'get_investment_opportunities' requires a 'tenantId' argument.");
            return await this.getInvestmentOpportunities(args.tenantId, args.riskTolerance);
          case "get_expense_reduction_suggestions": 
            if (!args.tenantId) return createErrorResponse("Tool 'get_expense_reduction_suggestions' requires a 'tenantId' argument.");
            return await this.getExpenseReductionSuggestions(args.tenantId);
          default: 
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        return createErrorResponse(error.message);
      }
    });
  }

  // --- Tool Implementations ---

  async getUserFinancialProfile(tenantId, days = 30) {
     // ✅ MODIFIED: Added explicit guard clause for tenantId
    if (!tenantId) {
        return createErrorResponse("A tenantId is required to get the financial profile.");
    }
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - days);

    const [totalIncome, totalExpense, categoryBreakdown, recentTransactions] = await Promise.all([
      Transaction.getTotalIncome(tenantId),
      Transaction.getTotalExpenses(tenantId),
      Transaction.getCategoryBreakdown(tenantId, 'expense'),
      Transaction.find({ tenantId, date: { $gte: fromDate } }).sort({ date: -1 }).limit(10)
    ]);

    return createSuccessResponse({
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        periodDays: days,
      },
      categoryBreakdown,
      recentTransactions
    });
  }

  async getFinancialNews(category = "general", limit = 5, topic = null) {
    if (!NEWS_API_KEY) {
        return createErrorResponse("News API key is not configured.");
    }
    const url = `https://newsapi.org/v2/top-headlines`;
    try {
        const response = await axios.get(url, {
            params: {
                apiKey: NEWS_API_KEY,
                category: category,
                pageSize: limit,
                q: topic,
                country: 'us' // Focus on a specific market for relevance
            }
        });
        return createSuccessResponse({ articles: response.data.articles });
    } catch (error) {
        return createErrorResponse(`Failed to fetch news: ${error.message}`);
    }
  }

  async getMarketData(symbols = ['AAPL.US']) {
    if (!EODHD_API_KEY) {
        return createErrorResponse("EODHD API key is not configured.");
    }
    try {
        console.error(`[MCP] Fetching End-of-Day market data from EODHD for: ${symbols.join(', ')}`);
        const promises = symbols.map(symbol => {
            const endpoint = symbol.includes('.FOREX') ? 'real-time' : 'eod';
            const url = `https://eodhistoricaldata.com/api/${endpoint}/${symbol}`;
            return axios.get(url, { params: { api_token: EODHD_API_KEY, fmt: 'json' }, timeout: 10000 });
        });
        
        const responses = await Promise.allSettled(promises);
        const marketData = responses.map((result, index) => {
            const symbol = symbols[index];
            if (result.status === 'fulfilled' && result.value.data) {
                const data = Array.isArray(result.value.data) ? result.value.data[0] : result.value.data;
                if(!data) return { symbol: symbol, price: 'N/A', changePercent: 'N/A' };
                const price = parseFloat(data.close || data.price).toFixed(2);
                const changePercent = parseFloat(data.change_p || data.change_percent).toFixed(2);
                return { symbol: symbol, price: price, changePercent: `${parseFloat(changePercent) >= 0 ? '+' : ''}${changePercent}%` };
            } else {
                return { symbol: symbol, price: 'N/A', changePercent: 'N/A' };
            }
        });

        if (marketData.length === 0 && symbols.length > 0) throw new Error('Could not fetch data for any symbols from EODHD.');
        console.error(`[MCP] ✅ Successfully processed ${marketData.filter(d => d.price !== 'N/A').length}/${symbols.length} symbols from EODHD`);
        return createSuccessResponse({ marketData });
    } catch (error) {
      const message = error.response ? `EODHD API Error ${error.response.status}: ${error.response.data}` : `EODHD request failed: ${error.message}`;
      return createErrorResponse(message);
    }
  }
  
  async getEconomicIndicators(indicators = ['CPIAUCSL', 'UNRATE']) {
    // This is a placeholder for a real implementation
    return createSuccessResponse({ 
      note: "Economic indicator data is mock data for now.",
      indicators: indicators.map(i => ({ seriesId: i, value: (Math.random() * 100).toFixed(2) }))
    });
  }
  
  async analyzeSpendingVsMarket(tenantId) {
    if (!tenantId) return createErrorResponse("'analyzeSpendingVsMarket' requires a tenantId.");
    // This is a placeholder for a real implementation
    return createSuccessResponse({ 
      analysis: "User spending in 'Technology' category is 15% higher than the NASDAQ's performance this month.",
      recommendation: "Consider reallocating some tech-related discretionary spending to investments."
    });
  }

  async getInvestmentOpportunities(tenantId, riskTolerance = 'medium') {
    if (!tenantId) return createErrorResponse("'getInvestmentOpportunities' requires a tenantId.");
    // This is a placeholder for a real implementation
    return createSuccessResponse({
        opportunities: [
            { type: "ETF", symbol: "VTI", description: "Broad market exposure with low fees.", risk: "low" },
            { type: "Stock", symbol: "MSFT.US", description: "Strong growth potential in cloud and AI.", risk: "medium" },
            { type: "Crypto", symbol: "BTC-USD", description: "High risk, high reward digital asset.", risk: "high" }
        ].filter(opp => opp.risk === riskTolerance)
    });
  }
  
  async getExpenseReductionSuggestions(tenantId) {
    if (!tenantId) return createErrorResponse("'getExpenseReductionSuggestions' requires a tenantId.");
    // This is a placeholder for a real implementation
    const topCategory = await Transaction.aggregate([
        { $match: { tenantId, type: 'expense' }},
        { $group: { _id: "$category", total: { $sum: "$amount" }}},
        { $sort: { total: -1 }},
        { $limit: 1 }
      ]);
    return createSuccessResponse({
        suggestions: [
            { category: topCategory[0]?._id || "your top category", suggestion: "Review subscriptions and cancel any you no longer use." },
            { category: "Food", suggestion: "Try meal prepping for the week to reduce dining out costs." }
        ]
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.log('MCP_READY'); // Signal to parent process that server is ready.
    console.error("✅ Financial Advisor MCP server running and connected via stdio.");
    process.stdin.resume();
  }
}

// --- Main Execution Block ---
async function main() {
  try {
    console.error('[MCP] Starting validation...');
    validateEnv();
    console.error('[MCP] Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000, socketTimeoutMS: 45000 });
    console.error('✅ MCP: MongoDB connected successfully.');
    console.error('[MCP] Initializing server...');
    const server = new FinancialAdvisorMCP();
    await server.run();
  } catch (err) {
    console.error("❌ MCP FATAL STARTUP ERROR:", err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

process.on('uncaughtException', (err) => { console.error('❌ Uncaught Exception:', err); process.exit(1); });
process.on('unhandledRejection', (err) => { console.error('❌ Unhandled Rejection:', err); process.exit(1); });

main();