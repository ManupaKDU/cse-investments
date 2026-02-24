const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2' });
  
  // Search for JKH
  await page.type('input[placeholder="Search"]', 'JKH');
  await new Promise(r => setTimeout(r, 3000));
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 5000));

  // Dump HTML of body to find price structure
  const html = await page.content();
  console.log(html);

  await browser.close();
})();
