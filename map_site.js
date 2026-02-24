const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2' });

  // Click on "Listed Entities" menu if it exists
  // We saw "Listed Entities" in the text dump earlier.
  
  const menuItems = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('*')).filter(e => e.innerText === 'Listed Entities');
  });
  
  // Try to find the link for "Listed Entities"
  const link = await page.evaluate(() => {
      const a = Array.from(document.querySelectorAll('a')).find(a => a.innerText.includes('Listed Entities'));
      return a ? a.href : null;
  });

  console.log("Listed Entities Link: " + link);

  if (link) {
      await page.goto(link, { waitUntil: 'networkidle2' });
      await new Promise(r => setTimeout(r, 5000));
      
      // Extract symbols from the table in the new page
      const symbols = await page.evaluate(() => {
          // Look for <td> elements that look like symbols (e.g. JKH.N0000)
          return Array.from(document.querySelectorAll('td'))
              .map(td => td.innerText.trim())
              .filter(t => /^[A-Z]+\.[A-Z0-9]+$/.test(t));
      });
      console.log("Symbols found: " + symbols.length);
      console.log(symbols.slice(0, 20));
  }

  await browser.close();
})();
