const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');

const DATA_DIR = path.join(__dirname, 'companies');
const PDF_PATH = path.join(__dirname, 'daily_report.pdf');
const COMPANIES_FILE = path.join(__dirname, 'cse_companies.json');
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '8491533185:AAFyzBwNe0CBsrj6SOJiGgJy8A9aH0RO884';
const CHAT_ID = process.env.TELEGRAM_CHAT_ID || '1981444279';
const DECISION_API_URL = process.env.DECISION_API_URL || 'http://localhost:1337/chat';

// Load CSE companies reference data
let cseCompanies = [];
let companyBySymbol = {};
let companyByTicker = {};
let companyByName = {};

function loadCompanyReference() {
    try {
        if (fs.existsSync(COMPANIES_FILE)) {
            const data = JSON.parse(fs.readFileSync(COMPANIES_FILE, 'utf8'));
            cseCompanies = data.companies || [];
            
            // Build lookup maps
            companyBySymbol = Object.fromEntries(
                cseCompanies.map(c => [c.symbol.toUpperCase(), c])
            );
            companyByTicker = Object.fromEntries(
                cseCompanies.map(c => [c.ticker.toUpperCase(), c])
            );
            companyByName = Object.fromEntries(
                cseCompanies.map(c => [c.name.toUpperCase(), c])
            );
            
            console.log(`✅ Loaded ${cseCompanies.length} CSE companies from reference file`);
            return true;
        }
    } catch (err) {
        console.error('⚠️  Could not load company reference file:', err.message);
    }
    
    // Fallback: minimal company list
    console.warn('⚠️  Using fallback company list (reference file not available)');
    const fallbackCompanies = [
        { symbol: 'JKH', ticker: 'JKH.N0000', name: 'John Keells Holdings PLC' },
        { symbol: 'COMB', ticker: 'COMB.N0000', name: 'Commercial Bank of Ceylon PLC' },
        { symbol: 'SAMP', ticker: 'SAMP.N0000', name: 'Sampath Bank PLC' },
        { symbol: 'LOLC', ticker: 'LOLC.N0000', name: 'LOLC Holdings PLC' },
        { symbol: 'DIAL', ticker: 'DIAL.N0000', name: 'Dialog Axiata PLC' },
        { symbol: 'CTC', ticker: 'CTC.N0000', name: 'Ceylon Tobacco Company PLC' },
        { symbol: 'HNB', ticker: 'HNB.N0000', name: 'Hatton National Bank PLC' },
        { symbol: 'HAYL', ticker: 'HAYL.N0000', name: 'Hayleys PLC' },
        { symbol: 'MELS', ticker: 'MELS.N0000', name: 'Melstacorp PLC' },
        { symbol: 'CARG', ticker: 'CARG.N0000', name: 'Cargills (Ceylon) PLC' },
        { symbol: 'DIST', ticker: 'DIST.N0000', name: 'Distilleries Company of Sri Lanka PLC' },
        { symbol: 'SLTL', ticker: 'SLTL.N0000', name: 'Sri Lanka Telecom PLC' }
    ];
    cseCompanies = fallbackCompanies;
    companyBySymbol = Object.fromEntries(fallbackCompanies.map(c => [c.symbol.toUpperCase(), c]));
    companyByTicker = Object.fromEntries(fallbackCompanies.map(c => [c.ticker.toUpperCase(), c]));
    companyByName = Object.fromEntries(fallbackCompanies.map(c => [c.name.toUpperCase(), c]));
    return false;
}

// Companies to track (all from reference)
let companiesToTrack = [];

/**
 * Resolve a company from what the API returned.
 * Handles: symbol (case-insensitive), ticker (e.g., JKH.N0000), name (case-insensitive),
 * and common API aliases like `ticker`, `stock`, `company_name`.
 */
function resolveCompany(item) {
    if (!item || typeof item !== 'object') return null;

    // Collect all possible identifiers from the API response
    const ticker = item.ticker ? String(item.ticker).toUpperCase().trim() : null;
    const symbol = item.symbol ? String(item.symbol).toUpperCase().trim() : null;
    const stock = item.stock ? String(item.stock).toUpperCase().trim() : null;
    const name = item.name ? String(item.name).toUpperCase().trim() : null;
    const company = item.company ? String(item.company).toUpperCase().trim() : null;
    
    // Helper: check if a value looks like a ticker (has .N suffix)
    const isTickerFormat = (val) => val && /\.[A-Z]\d+$/.test(val);
    
    // Priority 1: Try exact ticker match (e.g., "JKH.N0000")
    if (ticker && companyByTicker[ticker]) {
        return companyByTicker[ticker];
    }
    
    // Priority 2: If symbol looks like a ticker (e.g., "JKH.N0000"), try ticker lookup
    if (symbol && isTickerFormat(symbol) && companyByTicker[symbol]) {
        return companyByTicker[symbol];
    }
    
    // Priority 3: Try symbol match (short format like "JKH")
    if (symbol && companyBySymbol[symbol]) {
        return companyBySymbol[symbol];
    }
    
    // Priority 4: Try stock match
    if (stock && companyBySymbol[stock]) {
        return companyBySymbol[stock];
    }
    
    // Priority 5: Try name match
    if (name && companyByName[name]) {
        return companyByName[name];
    }
    
    // Priority 6: Try company match
    if (company && companyByName[company]) {
        return companyByName[company];
    }
    
    // Priority 7: Strip suffix from ticker and try again (e.g., "JKH.N0000" → "JKH")
    if (ticker) {
        const baseSymbol = ticker.replace(/\.[A-Z]\d+$/, '');
        if (companyBySymbol[baseSymbol]) {
            return companyBySymbol[baseSymbol];
        }
    }
    
    // Priority 8: Strip suffix from symbol if it looks like a ticker
    if (symbol && isTickerFormat(symbol)) {
        const baseSymbol = symbol.replace(/\.[A-Z]\d+$/, '');
        if (companyBySymbol[baseSymbol]) {
            return companyBySymbol[baseSymbol];
        }
    }
    
    // Priority 9: Try stripping suffix from stock
    if (stock) {
        const baseSymbol = stock.replace(/\.[A-Z]\d+$/, '');
        if (companyBySymbol[baseSymbol]) {
            return companyBySymbol[baseSymbol];
        }
    }
    
    // Priority 10: Partial name match
    if (name) {
        for (const [key, company] of Object.entries(companyByName)) {
            if (name.includes(key) || key.includes(name)) {
                return company;
            }
        }
    }

    return null;
}

/**
 * Attempt to extract a JSON array from a free-text API response.
 * Handles arrays buried inside markdown code fences (```json ... ```)
 * or plain prose.
 */
function extractStructuredDataFromText(text) {
    if (!text || typeof text !== 'string') return null;

    console.log('🔍 Attempting to extract structured data from API response...');

    // 1. Try stripping markdown code fences first
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
        console.log('  → Found markdown code fence');
        try { return JSON.parse(fenceMatch[1].trim()); } catch (_) { /* fall through */ }
    }

    // 2. Try to pull out any [...] block (greedy — gets the outermost array)
    const arrayMatch = text.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
        console.log('  → Found array block');
        try { return JSON.parse(arrayMatch[0]); } catch (_) { /* fall through */ }
    }

    // 3. Try to pull out individual {...} objects and assemble an array
    const objects = [];
    const objectRegex = /\{[\s\S]*?\}/g;
    let match;
    while ((match = objectRegex.exec(text)) !== null) {
        try {
            const obj = JSON.parse(match[0]);
            if (typeof obj === 'object' && obj !== null && (obj.symbol || obj.name)) {
                objects.push(obj);
            }
        } catch (_) { /* skip malformed chunks */ }
    }
    if (objects.length > 0) {
        console.log(`  → Extracted ${objects.length} objects from text`);
        return objects;
    }

    // 4. NEW: Try to find JSON-like structures with specific keys we expect
    console.log('  → Trying to extract data using pattern matching...');
    const extracted = [];
    
    // Look for patterns like: symbol: "JKH" or "symbol": "JKH"
    const symbolPattern = /(?:symbol|ticker|stock)["']?\s*[:=]\s*["']?([A-Z]{2,6})/gi;
    const pricePattern = /(?:price|current_price|last_price)["']?\s*[:=]\s*["']?([\d,]+\.?\d*)/gi;
    const recommendationPattern = /(?:recommendation|decision|rating)["']?\s*[:=]\s*["']?(BUY|HOLD|SELL|POSITIVE|NEGATIVE)/gi;
    
    let symbolMatch, priceMatch, recMatch;
    const symbols = [], prices = [], recs = [];
    
    while ((symbolMatch = symbolPattern.exec(text)) !== null) symbols.push(symbolMatch[1]);
    while ((priceMatch = pricePattern.exec(text)) !== null) prices.push(parseFloat(priceMatch[1].replace(/,/g, '')));
    while ((recMatch = recommendationPattern.exec(text)) !== null) recs.push(recMatch[1].toUpperCase());
    
    if (symbols.length > 0) {
        console.log(`  → Found ${symbols.length} symbols via pattern matching`);
        for (let i = 0; i < symbols.length; i++) {
            extracted.push({
                symbol: symbols[i],
                price: prices[i] || 0,
                recommendation: recs[i] || 'HOLD'
            });
        }
        return extracted;
    }

    console.error('❌ extractStructuredDataFromText: no parseable data found in response.');
    return null;
}

// Call the Decision API - handles both scraping and decision-making
async function fetchAllDataFromAPI() {
    const companyList = companiesToTrack.map(c => `${c.ticker || c.symbol} - ${c.name}`).join('\n');
    
    const prompt = `Scrape CSE.lk stock prices for these companies:
${companyList}

For EACH company, find and return:
- ticker (e.g., "JKH.N0000")
- symbol (e.g., "JKH")
- name
- current_price (numeric, in LKR)

Return ONLY a JSON array like this:
[{"ticker":"JKH.N0000","symbol":"JKH","name":"John Keells Holdings PLC","current_price":125.50}]

IMPORTANT:
- Return ALL companies listed above
- Use exact ticker format with .N0000 suffix
- current_price must be a number
- NO text before or after the JSON array
- Start with [ and end with ]`;

    console.log(`📡 Calling Decision API for scraping + analysis...`);
    console.log(`⏳ This may take up to 30 minutes (API handles scraping + AI decision)...`);

    try {
        const response = await axios.post(DECISION_API_URL, { message: prompt }, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 2100000 // 35 minutes
        });

        // The API returns data in response.data.reply as a JSON string
        const replyText = response.data.reply || response.data.message || response.data.response;
        
        if (!replyText) {
            console.error('❌ No reply/message/response field in API response');
            console.error('Raw response:', JSON.stringify(response.data, null, 2));
            throw new Error('API returned no usable response');
        }

        // Debug: Show first 500 chars
        console.log('📄 API response preview:', String(replyText).substring(0, 500) + '...');

        // The reply might be a JSON string that needs parsing
        let parsedData = null;
        
        // Try parsing as JSON first
        try {
            parsedData = JSON.parse(replyText);
            console.log('✅ Parsed reply as JSON');
        } catch (_) {
            // Not direct JSON, try extracting from text
            parsedData = extractStructuredDataFromText(replyText);
        }

        // If parsedData is an array, return it
        if (Array.isArray(parsedData)) {
            console.log(`✅ Successfully parsed ${parsedData.length} items from API response`);
            return parsedData;
        }

        // If it's an object with a data/companies key
        if (parsedData && typeof parsedData === 'object') {
            const inner = parsedData.data || parsedData.companies || parsedData.results || parsedData.stocks;
            if (Array.isArray(inner)) {
                console.log(`✅ Extracted ${inner.length} items from object wrapper`);
                return inner;
            }
        }

        console.error('❌ Could not extract array from API response');
        console.error('Parsed data:', JSON.stringify(parsedData, null, 2).substring(0, 1000));
        throw new Error('API returned an unparseable response');
    } catch (error) {
        console.error('❌ Failed to fetch data from API:', error.message);
        throw error;
    }
}

function generateHtmlReport(date, summaryData) {
    const companySections = summaryData.map(entry => {
        const isUndervalued = entry.diff_percentage < 0;
        const sign = isUndervalued ? '▼' : '▲';
        const pct = Math.abs(entry.diff_percentage).toFixed(2);
        const status = isUndervalued ? 'Undervalued' : 'Overvalued';
        
        return `
        <div class="company-section">
            <div class="company-header">
                <span class="symbol">${entry.symbol}</span>
                <span class="name">${entry.name}</span>
            </div>
            <div class="info-row">
                <span class="label">Last Price:</span>
                <span class="value">LKR ${entry.price > 0 ? entry.price.toFixed(2) : 'N/A'}</span>
            </div>
            <div class="info-row">
                <span class="label">Estimated Value:</span>
                <span class="value">LKR ${entry.estimated_value > 0 ? entry.estimated_value.toFixed(2) : 'N/A'}</span>
            </div>
            <div class="info-row">
                <span class="label">Valuation:</span>
                <span class="value ${isUndervalued ? 'positive' : 'negative'}">${sign} ${pct}% (${status})</span>
            </div>
            <div class="info-row">
                <span class="label">Recommendation:</span>
                <span class="value recommendation">${entry.decision || 'N/A'}</span>
            </div>
            <div class="reasoning">
                <strong>Analysis:</strong><br/>
                ${entry.reasoning || 'No analysis available'}
            </div>
        </div>
        <hr class="separator"/>
        `;
    }).join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { 
        font-family: Georgia, 'Times New Roman', serif; 
        margin: 40px; 
        color: #222; 
        line-height: 1.6;
        font-size: 13px;
    }
    h1 { 
        color: #003366; 
        font-size: 24px;
        border-bottom: 2px solid #003366;
        padding-bottom: 10px;
    }
    .date {
        font-size: 14px;
        color: #666;
        margin-bottom: 30px;
    }
    .company-section {
        margin-bottom: 25px;
        padding: 15px;
        background-color: #fafafa;
        border-left: 4px solid #003366;
    }
    .company-header {
        margin-bottom: 12px;
    }
    .symbol {
        font-size: 18px;
        font-weight: bold;
        color: #003366;
        margin-right: 10px;
    }
    .name {
        font-size: 14px;
        color: #444;
        font-style: italic;
    }
    .info-row {
        margin: 6px 0;
        font-size: 13px;
    }
    .label {
        font-weight: bold;
        color: #333;
        display: inline-block;
        width: 140px;
    }
    .value {
        color: #222;
    }
    .positive {
        color: #2e7d32;
        font-weight: bold;
    }
    .negative {
        color: #c62828;
        font-weight: bold;
    }
    .recommendation {
        font-size: 15px;
        font-weight: bold;
        padding: 2px 8px;
        background-color: #e3f2fd;
        border-radius: 3px;
    }
    .reasoning {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid #ddd;
        font-size: 12px;
        color: #444;
        line-height: 1.5;
    }
    .separator {
        border: none;
        border-top: 1px dashed #ccc;
        margin: 20px 0;
    }
    .footer { 
        margin-top: 30px; 
        font-size: 11px; 
        color: #888; 
        text-align: center;
        border-top: 1px solid #eee;
        padding-top: 15px;
    }
  </style>
</head>
<body>
  <h1>📊 CSE Daily Investment Report</h1>
  <p class="date"><strong>Report Date:</strong> ${date}</p>
  
  <div class="summary-intro">
    <p>This report provides investment analysis for key companies listed on the Colombo Stock Exchange (CSE). 
    Each company is evaluated based on current market price, estimated intrinsic value, and fundamental analysis.</p>
  </div>
  
  ${companySections}
  
  <div class="footer">
    <p>Generated automatically by CSE Investments</p>
    <p>${new Date().toISOString()}</p>
  </div>
</body>
</html>`;
}

async function generatePDF(htmlContent) {
    // Lazy-require puppeteer so the script doesn't crash if puppeteer is not installed
    // and we're only doing a dry-run / test.
    const puppeteer = require('puppeteer');
    const browser = await puppeteer.launch({
        headless: 'new',
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    try {
        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
        await page.pdf({ path: PDF_PATH, format: 'A4', printBackground: true });
        console.log(`📄 PDF saved to: ${PDF_PATH}`);
    } finally {
        await browser.close();
    }
}

async function sendPDFToTelegram(usingCache = false) {
    if (!fs.existsSync(PDF_PATH)) {
        throw new Error(`PDF file not found at ${PDF_PATH}`);
    }

    const form = new FormData();
    form.append('chat_id', CHAT_ID);
    form.append('document', fs.createReadStream(PDF_PATH), {
        filename: 'CSE_Daily_Report.pdf',
        contentType: 'application/pdf'
    });
    
    const dateStr = new Date().toISOString().split('T')[0];
    const cacheNote = usingCache ? ' ⚠️ (Using cached data)' : '';
    form.append('caption', `📊 CSE Daily Investment Report — ${dateStr}${cacheNote}`);

    const telegramUrl = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendDocument`;
    
    // Get headers and calculate content length
    const headers = form.getHeaders();
    const contentLength = await new Promise((resolve, reject) => {
        form.getLength((err, length) => {
            if (err) reject(err);
            else resolve(length);
        });
    });
    
    headers['Content-Length'] = contentLength;
    
    await axios.post(telegramUrl, form, {
        headers: headers,
        timeout: 30000, // 30 second timeout for upload
        maxContentLength: Infinity,
        maxBodyLength: Infinity
    });
    
    console.log(`✅ Report sent to Telegram chat ${CHAT_ID}`);
}

// ─── Main ──────────────────────────────────────────────────────────────────────
(async () => {
    const date = new Date().toISOString().split('T')[0];
    console.log(`\n🚀 CSE Investments — running for date: ${date}\n`);

    // Load company reference data
    loadCompanyReference();
    
    // Set companies to track (all from reference)
    companiesToTrack = cseCompanies.map(c => ({ symbol: c.symbol, name: c.name, ticker: c.ticker }));
    console.log(`📋 Tracking ${companiesToTrack.length} companies\n`);

    // Ensure companies directory exists
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

    // 1. Fetch data from the decision API
    let apiData;
    let usingCache = false;
    
    try {
        apiData = await fetchAllDataFromAPI();
    } catch (error) {
        console.error('❌ Failed to fetch data from API:', error.message);
        console.warn('⚠️  Attempting to use cached data from previous runs...');
        
        // Fallback: Load cached data from companies directory
        const cachedData = [];
        for (const company of companiesToTrack) {
            const filePath = path.join(DATA_DIR, `${company.symbol}.json`);
            if (fs.existsSync(filePath)) {
                try {
                    const history = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                    if (history.length > 0) {
                        cachedData.push(history[history.length - 1]); // Get latest entry
                        console.log(`  → Loaded cached data for ${company.symbol}`);
                    }
                } catch (_) {
                    console.warn(`  ⚠️  Could not load cache for ${company.symbol}`);
                }
            }
        }
        
        if (cachedData.length > 0) {
            console.log(`✅ Loaded ${cachedData.length} cached entries. Proceeding with cached data.`);
            apiData = cachedData;
            usingCache = true;
        } else {
            console.error('❌ No cached data available. Exiting.');
            process.exit(1);
        }
    }

    if (!Array.isArray(apiData) || apiData.length === 0) {
        console.error('❌ API returned empty or non-array data. Exiting.');
        process.exit(1);
    }

    console.log(`\n📦 API returned ${apiData.length} item(s). Processing...\n`);

    // 2. Process each item in the API response
    const summaryData = [];
    for (const companyData of apiData) {
        // ── FIX: robust company resolution (handles case, aliases, missing keys) ──
        const company = resolveCompany(companyData);

        if (!company) {
            console.warn(`⚠️  Could not match API entry to a tracked company. Raw item:`, JSON.stringify(companyData));
            continue;
        }

        // ── FIX: guard against undefined/null numeric fields + Gemini-specific aliases ──
        const price = parseFloat(companyData.current_price ?? companyData.price_lkr ?? companyData.price ?? 0) || 0;
        const estimated_value = parseFloat(companyData.estimated_value ?? companyData.target_price ?? companyData.value ?? 0) || 0;
        const diff_percentage = parseFloat(companyData.diff_percentage ?? companyData.diff ?? 0) || 0;
        const decision = companyData.recommendation ?? companyData.decision ?? companyData.rating ?? 'N/A';
        const reasoning = companyData.reasoning ?? companyData.reason ?? companyData.analysis ?? companyData.summary ?? '';

        const entry = {
            date,
            symbol: company.symbol,
            name: companyData.name || company.name,
            price,
            estimated_value,
            diff_percentage,
            decision,
            reasoning
        };

        // Save to per-company history file
        const filePath = path.join(DATA_DIR, `${company.symbol}.json`);
        let history = [];
        if (fs.existsSync(filePath)) {
            try { history = JSON.parse(fs.readFileSync(filePath, 'utf8')); }
            catch (_) { console.warn(`⚠️  Could not parse existing history for ${company.symbol} — starting fresh.`); }
        }
        history.push(entry);
        fs.writeFileSync(filePath, JSON.stringify(history, null, 2));

        summaryData.push(entry);
        const preview = reasoning.length > 60 ? reasoning.substring(0, 57) + '...' : reasoning;
        console.log(`✅ ${company.symbol}: LKR ${price.toFixed(2)} | ${decision} | ${preview}`);
    }

    if (summaryData.length === 0) {
        console.error('❌ No companies were successfully matched from the API response. Check warnings above.');
        process.exit(1);
    }

    // 3. Generate HTML report
    console.log(`\n📝 Generating HTML report for ${summaryData.length} companies...`);
    const htmlContent = generateHtmlReport(date, summaryData);

    // 4. Render HTML → PDF
    try {
        await generatePDF(htmlContent);
    } catch (err) {
        console.error('❌ PDF generation failed:', err.message);
        console.error('   (Is google-chrome installed? Set CHROME_PATH env var if it is elsewhere.)');
        process.exit(1);
    }

    // 5. Send PDF to Telegram
    try {
        await sendPDFToTelegram(usingCache);
    } catch (err) {
        console.error('❌ Telegram send failed:', err.message);
        console.error('   (Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.)');
        process.exit(1);
    }

    console.log('\n🎉 Done!\n');
})();