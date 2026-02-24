const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2' });
  
  // Try to find any input
  const inputs = await page.evaluate(() => Array.from(document.querySelectorAll('input')).map(i => i.placeholder));
  console.log("Inputs found:", inputs);

  await browser.close();
})();
