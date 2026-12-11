import puppeteer from 'puppeteer-core'; import { resolve } from 'node:path';
const [url, out, w = '390', full = '1'] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage(); await p.setViewport({ width: Number(w), height: 844, deviceScaleFactor: 2 }); await p.setUserAgent('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile');
await p.goto(url, { waitUntil: 'networkidle0' }); await p.screenshot({ path: resolve(out), fullPage: full === '1' }); await b.close();
