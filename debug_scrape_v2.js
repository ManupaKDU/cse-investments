const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  // Try a likely deep link for market summary
  const targetUrl = 'https://www.cse.lk/#/trade-summary'; 
  console.log(`Navigating to ${targetUrl}...`);
  await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 60000 });
  
  await new Promise(r => setTimeout(r, 8000)); // Wait for SPA to render

  // Check for table headers commonly found in trade summaries
  const text = await page.evaluate(() => document.body.innerText);
  console.log("Page Text (First 1000 chars):");
  console.log(text.substring(0, 1000));

  // Try to find a big table
  const tableData = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr'));
      return rows.slice(0, 5).map(tr => tr.innerText.replace(/\t/g, '|')); // Get first 5 rows
  });

  console.log("Table Sample:");
  console.log(tableData);

  await browser.close();
})();
