const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  // Try the Trade Summary page which likely has the full list
  console.log("Navigating to Trade Summary...");
  // Note: CSE URL structure is often SPA (Single Page App).
  // Let's try the direct URL if possible, or navigate via menu.
  await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2' });
  
  // Wait a bit for dynamic content
  await new Promise(r => setTimeout(r, 5000));

  // Extract all table data found on the landing page
  const tables = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('table')).map(t => t.innerText);
  });

  console.log("Found " + tables.length + " tables.");
  tables.forEach((t, i) => {
      console.log(`--- Table ${i} ---`);
      console.log(t.substring(0, 500)); // Print first 500 chars of each
  });

  await browser.close();
})();
