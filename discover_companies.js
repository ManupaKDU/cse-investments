const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  // Navigate to Listed Companies page directly if possible, or find it
  // Based on previous link dump: https://www.cse.lk/pages/listed-companies/listed-companies.component.html (This was a guess)
  // Let's try navigating to the home and clicking "Listed Entities" if we can find the selector, 
  // or guessing the URL: https://www.cse.lk/#/listed-entities
  
  console.log("Navigating to Listed Entities...");
  await page.goto('https://www.cse.lk/#/listed-entities', { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 5000));

  // Extract table data
  const companies = await page.evaluate(() => {
      // Look for table rows
      const rows = Array.from(document.querySelectorAll('tr'));
      return rows.map(tr => tr.innerText.split('\t').join('|'));
  });

  console.log(`Found ${companies.length} rows.`);
  console.log(companies.slice(0, 10)); // Print first 10

  await browser.close();
})();
