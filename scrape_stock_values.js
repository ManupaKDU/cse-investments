const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'companies');
const CACHE_DIR = path.join(__dirname, 'cache');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

// Configuration
const CONFIG = {
    baseUrl: 'https://www.cse.lk/',
    timeout: 30000,
    headless: 'new',
    chromePath: '/usr/bin/google-chrome',
    // Try multiple URL patterns for stock pages
    urlPatterns: [
        'https://www.cse.lk/#/company/{symbol}',
        'https://www.cse.lk/company/{symbol}',
        'https://www.cse.lk/#/listed-entities/{symbol}',
        'https://www.cse.lk/listed-entities/{symbol}'
    ],
    // Stocks to track
    stocks: [
        { symbol: 'JKH', name: 'John Keells Holdings' },
        { symbol: 'COMB', name: 'Commercial Bank' },
        { symbol: 'SAMP', name: 'Sampath Bank' },
        { symbol: 'LOLC', name: 'LOLC Holdings' },
        { symbol: 'DIAL', name: 'Dialog Axiata' },
        { symbol: 'HNB', name: 'Hatton National Bank' },
        { symbol: 'NEST', name: 'Nestle Lanka' },
        { symbol: 'CARB', name: 'Carsons Cumberbatch' }
    ]
};

// Scrape a single stock's current price and details
async function scrapeStock(page, stock) {
    console.log(`\n📊 Scraping ${stock.symbol} (${stock.name})...`);
    
    const result = {
        symbol: stock.symbol,
        name: stock.name,
        timestamp: new Date().toISOString(),
        price: null,
        change: null,
        changePercent: null,
        volume: null,
        high: null,
        low: null,
        open: null,
        prevClose: null,
        marketCap: null,
        pe: null,
        eps: null,
        error: null
    };

    try {
        // Try direct URL patterns first
        let loaded = false;
        for (const pattern of CONFIG.urlPatterns) {
            const url = pattern.replace('{symbol}', stock.symbol);
            console.log(`   Trying: ${url}`);
            
            await page.goto(url, { waitUntil: 'networkidle2', timeout: CONFIG.timeout });
            await new Promise(r => setTimeout(r, 5000));
            
            // Check if we got stock-specific content
            const title = await page.title();
            if (title.includes(stock.symbol) || title.includes(stock.name)) {
                console.log(`   ✅ Loaded via: ${url}`);
                loaded = true;
                break;
            }
        }
        
        // If direct URLs didn't work, try search
        if (!loaded) {
            console.log(`   🔍 Direct URLs failed, trying search...`);
            await page.goto(CONFIG.baseUrl, { waitUntil: 'networkidle2', timeout: CONFIG.timeout });
            await new Promise(r => setTimeout(r, 3000));
            
            const searchInput = await page.$('input[placeholder*="Search" i], input[placeholder*="search" i]');
            if (searchInput) {
                await searchInput.click({ clickCount: 3 });
                await searchInput.type(stock.symbol, { delay: 50 });
                await new Promise(r => setTimeout(r, 3000));
                
                // Look for dropdown results
                const dropdownItem = await page.$('div[role="option"], .search-result, .autocomplete-item, a[href*="' + stock.symbol + '"]');
                if (dropdownItem) {
                    await dropdownItem.click();
                    await new Promise(r => setTimeout(r, 5000));
                } else {
                    await page.keyboard.press('Enter');
                    await new Promise(r => setTimeout(r, 5000));
                }
            }
        }
        
        // Save HTML for debugging
        const html = await page.content();
        const debugPath = path.join(CACHE_DIR, `debug_${stock.symbol}_${Date.now()}.html`);
        fs.writeFileSync(debugPath, html);
        
        // Extract all text
        const pageText = await page.evaluate(() => document.body.innerText);
        
        // Look for price patterns with context
        const pricePatterns = [
            /Last\s*Traded\s*Price[:\s]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i,
            /Last\s*Price[:\s]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i,
            /Closing\s*Price[:\s]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i,
            /Price[:\s]*Rs\.?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i,
            /LKR\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i,
            /([0-9]{2,3}(?:,[0-9]{3})+(?:\.[0-9]{2})?)\s*%/  // Large number with %
        ];

        for (const pattern of pricePatterns) {
            const match = pageText.match(pattern);
            if (match && match[1]) {
                const price = parseFloat(match[1].replace(/,/g, ''));
                // Filter out index values (ASPI is ~23000, individual stocks should be < 1000 typically)
                if (price < 10000) {
                    result.price = price;
                    console.log(`   Pattern matched: ${pattern}`);
                    break;
                }
            }
        }

        // Extract change percentage (look for +/- patterns)
        const changeMatch = pageText.match(/([+-]\s*\d*\.?\d+)\s*%/);
        if (changeMatch) {
            result.changePercent = parseFloat(changeMatch[1].replace(/\s/g, ''));
        }

        // Extract volume
        const volumeMatch = pageText.match(/Volume[:\s]*([0-9,]+)/i);
        if (volumeMatch) {
            result.volume = parseInt(volumeMatch[1].replace(/,/g, ''));
        }

        // Extract high/low
        const highMatch = pageText.match(/High[:\s]*([0-9,\.]+)/i);
        if (highMatch) {
            result.high = parseFloat(highMatch[1].replace(/,/g, ''));
        }

        const lowMatch = pageText.match(/Low[:\s]*([0-9,\.]+)/i);
        if (lowMatch) {
            result.low = parseFloat(lowMatch[1].replace(/,/g, ''));
        }

        // Extract P/E ratio
        const peMatch = pageText.match(/P\/E\s*[Rr]atio[:\s]*([0-9,\.]+)/i);
        if (peMatch) {
            result.pe = parseFloat(peMatch[1].replace(/,/g, ''));
        }

        // Validate and report
        if (!result.price || result.price > 10000) {
            console.warn(`   ⚠️  No valid price found for ${stock.symbol} (got: ${result.price})`);
            result.error = 'Price not found - check debug HTML in cache/';
            result.price = null;
        } else {
            console.log(`   ✅ Price: LKR ${result.price.toFixed(2)}`);
            if (result.changePercent !== null) console.log(`   Change: ${result.changePercent}%`);
            if (result.volume) console.log(`   Volume: ${result.volume.toLocaleString()}`);
        }

    } catch (error) {
        console.error(`   ❌ Error scraping ${stock.symbol}:`, error.message);
        result.error = error.message;
    }

    return result;
}

// Save stock data to history file
function saveToHistory(stockData) {
    const filePath = path.join(DATA_DIR, `${stockData.symbol}.json`);
    let history = [];
    
    if (fs.existsSync(filePath)) {
        history = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
    
    history.push(stockData);
    fs.writeFileSync(filePath, JSON.stringify(history, null, 2));
    
    // Also save latest to a separate file for easy access
    const latestPath = path.join(DATA_DIR, `${stockData.symbol}_latest.json`);
    fs.writeFileSync(latestPath, JSON.stringify(stockData, null, 2));
}

// Generate summary report
function generateSummary(allStockData) {
    const summary = {
        timestamp: new Date().toISOString(),
        totalStocks: allStockData.length,
        successful: allStockData.filter(s => s.price !== null).length,
        failed: allStockData.filter(s => s.price === null).length,
        stocks: allStockData
    };

    const summaryPath = path.join(__dirname, 'scrape_summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
    
    console.log(`\n📋 Summary saved to: ${summaryPath}`);
    console.log(`   Total: ${summary.totalStocks} | Success: ${summary.successful} | Failed: ${summary.failed}`);
    
    return summary;
}

// Main execution
(async () => {
    console.log('🚀 CSE Stock Scraper Started');
    console.log('═══════════════════════════════════════');
    
    const browser = await puppeteer.launch({
        headless: CONFIG.headless,
        executablePath: CONFIG.chromePath,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--disable-gpu'
        ]
    });

    try {
        const page = await browser.newPage();
        
        // Set viewport and user agent
        await page.setViewport({ width: 1920, height: 1080 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        
        const allStockData = [];

        // Scrape each stock
        for (const stock of CONFIG.stocks) {
            const stockData = await scrapeStock(page, stock);
            allStockData.push(stockData);
            saveToHistory(stockData);
            
            // Rate limiting - be nice to the server
            await new Promise(r => setTimeout(r, 2000));
        }

        // Generate summary
        generateSummary(allStockData);

        // Export to CSV for easy analysis
        const csvPath = path.join(__dirname, 'stock_prices.csv');
        const csvHeader = 'Timestamp,Symbol,Name,Price,Change%,Volume,High,Low,PE,Error\n';
        const csvRows = allStockData.map(s => 
            `"${s.timestamp}","${s.symbol}","${s.name}",${s.price || ''},${s.changePercent || ''},${s.volume || ''},${s.high || ''},${s.low || ''},${s.pe || ''},"${s.error || ''}"`
        ).join('\n');
        
        fs.writeFileSync(csvPath, csvHeader + csvRows);
        console.log(`📄 CSV export saved to: ${csvPath}`);

    } catch (error) {
        console.error('Fatal error:', error.message);
        process.exit(1);
    } finally {
        await browser.close();
        console.log('\n✅ Scraper completed');
    }
})();
