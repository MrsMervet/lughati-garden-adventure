// Builds one self-contained HTML file (all CSS, JS, fonts, images and audio inlined)
// usage: node tools/bundle.js "<output.html>"
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = process.argv[2] || path.join(root, "..", "أبطال لغتي.html");
const types = { mp3: "audio/mpeg", webp: "image/webp", woff2: "font/woff2", png: "image/png" };

function dataUri(rel) {
  const file = path.join(root, rel);
  const ext = path.extname(file).slice(1);
  return `data:${types[ext]};base64,${fs.readFileSync(file).toString("base64")}`;
}
const inlineAssets = text => text.replace(/assets\/[A-Za-z0-9._-]+\.(mp3|webp|woff2|png)/g, m => dataUri(m));
const read = name => fs.readFileSync(path.join(root, name), "utf8");

let html = read("index.html");
html = html.replace(/<link rel="icon" href="([^"]+)">/, (_, href) => `<link rel="icon" href="${dataUri(href)}">`);
html = html.replace(/<link rel="stylesheet" href="([^"?]+)[^"]*">/g, (_, href) => `<style>${inlineAssets(read(href))}</style>`);
const scripts = [];
html = html.replace(/\s*<script defer src="([^"?]+)[^"]*"><\/script>/g, (_, src) => {
  scripts.push(inlineAssets(read(src)).replace(/<\/script/gi, "<\\/script"));
  return "";
});
html = html.replace("</body>", scripts.map(code => `<script>${code}</script>`).join("\n") + "\n</body>");

fs.writeFileSync(out, html);
const left = html.match(/(?<!data:[^"']*)\bassets\/[A-Za-z0-9._-]+/g);
console.log(`wrote ${out} (${(html.length / 1048576).toFixed(2)} MiB), unresolved assets: ${left ? left.join(", ") : "none"}`);
