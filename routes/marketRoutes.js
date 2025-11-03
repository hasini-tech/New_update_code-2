import express from 'express';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// This helper function spawns the MCP process to access your tools.
async function callMCPToolSimple(toolName, args) {
    return new Promise((resolve, reject) => {
        const mcpScriptPath = join(__dirname, '../mcp-financial-advisor.js');
        console.log(`[MCP] Starting process for tool: ${toolName}`);
        
        const mcpProcess = spawn('node', [mcpScriptPath], { 
            stdio: ['pipe', 'pipe', 'pipe'],
            env: { ...process.env, NODE_ENV: 'production' }
        });

        let stdoutBuffer = '';
        let hasResolved = false;

        const cleanup = () => {
            if (!hasResolved) {
                hasResolved = true;
                try { 
                    mcpProcess.kill('SIGTERM');
                    setTimeout(() => {
                        try { mcpProcess.kill('SIGKILL'); } catch (e) { /* ignore */ }
                    }, 1000);
                } catch (err) { /* Process likely already dead */ }
            }
        };

        const timeout = setTimeout(() => {
            console.error(`[MCP] ⏰ Timeout after 30s`);
            cleanup();
            reject(new Error('MCP call timed out after 30 seconds. Check if MongoDB is running and API keys are valid.'));
        }, 30000);

        mcpProcess.stdout.on('data', (data) => { 
            const output = data.toString();
            stdoutBuffer += output;
            
            if (output.includes('MCP_READY')) {
                console.log('[MCP] ✅ Server is ready');
                const request = JSON.stringify({
                    jsonrpc: "2.0",
                    method: "tools/call",
                    params: { name: toolName, arguments: args },
                    id: `mcp-call-${Date.now()}`
                });
                
                try {
                    console.log('[MCP] 📤 Sending request to MCP...');
                    mcpProcess.stdin.write(request + '\n');
                    mcpProcess.stdin.end();
                } catch (err) {
                    clearTimeout(timeout);
                    cleanup();
                    reject(new Error(`Failed to send request to MCP: ${err.message}`));
                }
            }
            
            if (stdoutBuffer.includes('jsonrpc')) {
                const lines = stdoutBuffer.split('\n');
                for (const line of lines) {
                    if (line.trim().startsWith('{')) {
                        try {
                            const parsed = JSON.parse(line);
                            if (parsed.id?.startsWith('mcp-call-')) {
                                clearTimeout(timeout);
                                if (parsed.result?.isError) {
                                    reject(new Error(parsed.result.content[0].text));
                                } else if (parsed.result.content[0]?.text) {
                                    resolve(JSON.parse(parsed.result.content[0].text));
                                } else if (parsed.error) {
                                    reject(new Error(parsed.error.message));
                                }
                                cleanup();
                                return;
                            }
                        } catch (e) {
                            // Incomplete JSON, continue buffering
                        }
                    }
                }
            }
        });

        mcpProcess.stderr.on('data', (data) => { console.error(`[MCP stderr]: ${data.toString().trim()}`); });
        mcpProcess.on('close', (code) => { if (!hasResolved) reject(new Error(`MCP process failed with code ${code}`)); });
        mcpProcess.on('error', (err) => { reject(new Error(`Failed to start MCP process: ${err.message}`)); });
    });
}

// =================================================================
// ROUTE TO GET MARKET DATA
// =================================================================
router.get('/', protect, async (req, res) => {
    console.log("--- ✅ Market Data Route Hit ---");
    try {
        // ✅ UPDATED SYMBOL LIST: Using Indian Commodity (MCX) symbols for Gold and Silver.
        // NOTE: Your EODHD API plan MUST support Indian exchanges and commodities.
        const symbolsToFetch = [
            'GOLD.MCX',       // Gold on MCX (INR)
            'SILVER.MCX',     // Silver on MCX (INR)
            'RELIANCE.NSE', 
            'TCS.NSE',
            'HDFCBANK.NSE', 
            'INFY.NSE', 
            'SBIN.NSE'
        ];
        
        const result = await callMCPToolSimple('get_market_data', { symbols: symbolsToFetch });

        if (result && result.marketData && Array.isArray(result.marketData)) {
            const successfulData = result.marketData.filter(d => d.price !== 'N/A' && parseFloat(d.price) > 0);
            console.log(`✅ Successfully fetched ${successfulData.length}/${symbolsToFetch.length} market data items.`);
            
            if (successfulData.length === 0) {
                 throw new Error("API call returned no valid data. This confirms it's an API subscription issue. Please check your EODHD plan.");
            }
            res.status(200).json(result.marketData);
        } else {
            throw new Error("Received unexpected or empty data format from market data service.");
        }
    } catch (error) {
        console.error("❌ ERROR in market data route:", error.message);
        res.status(500).json({ 
            message: "Failed to fetch market data.", 
            details: error.message,
            troubleshooting: [
                "1. Your EODHD API plan may not support the requested symbols (e.g., MCX commodities). This is the most common cause.",
                "2. Please log into your EODHD account to confirm your subscription's entitlements.",
                "3. Check the server logs above this message for specific API errors."
            ]
        });
    }
});

// =================================================================
// ROUTE TO GET FINANCIAL NEWS
// =================================================================
router.get('/news', protect, async (req, res) => {
    console.log("--- ✅ Market News Route Hit ---");
    try {
        const result = await callMCPToolSimple('get_financial_news', { 
            topic: 'Indian stock and commodity market highlights', 
            limit: 5 
        });

        if (result && result.articles && Array.isArray(result.articles)) {
            console.log(`✅ Successfully fetched ${result.articles.length} relevant news articles.`);
            res.status(200).json(result.articles);
        } else {
            throw new Error("Received unexpected data format from news service.");
        }
    } catch (error) {
        console.error("❌ ERROR in market news route:", error.message);
        res.status(500).json({ 
            message: "Failed to fetch financial news.", 
            details: error.message,
            troubleshooting: ["1. Verify NEWS_API_KEY in .env is valid."]
        });
    }
});

export default router;