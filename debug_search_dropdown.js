const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  
  await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2' });
  
  // Type in search
  console.log("Typing 'JKH'...");
  await page.type('input[placeholder="Search"]', 'JKH');
  
  // Wait for potential dropdown
  console.log("Waiting for dropdown...");
  await new Promise(r => setTimeout(r, 3000));

  // Dump the HTML again to see if a list of results appeared
  const html = await page.content();
  console.log(html);

  await browser.close();
})();
