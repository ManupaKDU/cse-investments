const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

(async () => {
    console.log('🔍 Debugging CSE stock page structure...');
    
    const browser = await puppeteer.launch({
        headless: 'new',
        executablePath: '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    
    // Navigate to CSE
    await page.goto('https://www.cse.lk/', { waitUntil: 'networkidle2', timeout: 30000 });
    await new Promise(r => setTimeout(r, 3000));
    
    // Search for JKH
    console.log('Searching for JKH...');
    const searchInput = await page.$('input[placeholder*="Search" i]');
    if (searchInput) {
        await searchInput.click({ clickCount: 3 });
        await searchInput.type('JKH', { delay: 50 });
        await new Promise(r => setTimeout(r, 3000));
        await page.keyboard.press('Enter');
        await new Promise(r => setTimeout(r, 8000));
        
        // Save full HTML
        const html = await page.content();
        const debugPath = path.join(__dirname, 'debug_jkh_full.html');
        fs.writeFileSync(debugPath, html);
        console.log(`✅ Full HTML saved to: ${debugPath}`);
        
        // Extract and print all text with structure
        const textContent = await page.evaluate(() => {
            const elements = document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, span, div, td, th');
            return Array.from(elements)
                .map(el => ({
                    tag: el.tagName,
                    class: el.className,
                    id: el.id,
                    text: el.innerText.trim().substring(0, 200)
                }))
                .filter(el => el.text.length > 0);
        });
        
        // Save structured text
        fs.writeFileSync(
            path.join(__dirname, 'debug_page_structure.json'),
            JSON.stringify(textContent, null, 2)
        );
        console.log(`✅ Page structure saved to: ${path.join(__dirname, 'debug_page_structure.json')}`);
        
        // Print relevant sections
        console.log('\n📄 Page Content Preview:');
        console.log('═══════════════════════════════════════');
        textContent
            .filter(el => el.text.match(/price|last|trade|high|low|volume|change|jkhs?/i))
            .slice(0, 20)
            .forEach(el => {
                console.log(`<${el.tag} class="${el.class}">: ${el.text.substring(0, 100)}`);
            });
    } else {
        console.log('❌ Search input not found');
    }
    
    await browser.close();
    console.log('\n✅ Debug complete');
})();
