/* Renders the PNG app icons from icons/icon.svg (the theme kit's app icon). Run from the repo
   folder when the icon changes:  node tools/make-icons.js   (needs Playwright's Chromium).
   - icon-192.png, icon-512.png: the rounded icon on a transparent background.
   - icon-maskable-512.png: square, full-bleed blue, glyph inside the 80% safe zone (Android).
   - apple-touch-icon.png (180): square and full-bleed; iPhone rounds the corners itself. */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", "icons");
const svg = fs.readFileSync(path.join(dir, "icon.svg"), "utf8");
const glyph = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<rect[^>]*\/>/, "");
const square = scale => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#62B3F4"/><g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${glyph}</g></svg>`;
const jobs = [["icon-192.png", 192, svg], ["icon-512.png", 512, svg], ["icon-maskable-512.png", 512, square(0.8)], ["apple-touch-icon.png", 180, square(0.92)]];
(async () => {
  const browser = await chromium.launch();
  for (const [name, size, src] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:transparent">${src.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: path.join(dir, name), omitBackground: true });
    await page.close();
    console.log("wrote icons/" + name);
  }
  await browser.close();
})();
