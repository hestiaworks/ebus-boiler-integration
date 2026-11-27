// Render tools/brand/*.svg and the logo into custom_components/ebus_boiler/brand.
// Run with a Playwright install: node tools/brand/render.mjs
import { webkit } from 'playwright';
import fs from 'fs'; import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.join(ROOT, 'custom_components/ebus_boiler/brand');
const FONTS = process.env.FONTS;
const icon = (bg) => fs.readFileSync(path.join(ROOT, 'tools/brand/icon.svg'), 'utf8').replace('fill="#0E1012"/>', 'fill="' + bg + '"/>').replaceAll('#0E1012', bg);
const face = (w) => "@font-face{font-family:Barlow;font-weight:" + w + ";src:url(data:font/woff2;base64," + fs.readFileSync(FONTS + "/barlow-" + w + ".woff2").toString("base64") + ") format('woff2')}";
const logo = (bg, ink) => '<div style="width:440px;height:128px;display:flex;align-items:center;gap:20px;padding-left:40px;box-sizing:border-box;background:' + bg + ';border-top-left-radius:28px">'
  + '<svg viewBox="0 0 256 256" width="72" height="72"><path fill="#F36D21" d="M128 44 C 150 84 196 112 196 158 A 68 68 0 0 1 60 158 C 60 126 80 106 96 90 C 98 112 108 124 120 130 C 116 98 116 70 128 44 Z"/><path fill="' + bg + '" d="M128 132 C 140 150 160 160 160 180 A 32 32 0 0 1 96 180 C 96 164 110 152 118 146 C 120 156 126 160 132 162 C 128 152 126 142 128 132 Z"/></svg>'
  + '<div style="font-family:Barlow;line-height:1.05"><div style="font-weight:700;font-size:36px;color:' + ink + '">Boiler</div><div style="font-weight:500;font-size:34px;color:#F36D21">eBUS</div></div></div>';
const b = await webkit.launch();
for (const [suffix, scale] of [['', 1], ['@2x', 2]]) {
  const ctx = await b.newContext({ deviceScaleFactor: scale, viewport: { width: 440, height: 256 } });
  const pg = await ctx.newPage();
  for (const [pre, bg, ink] of [['', '#0E1012', '#F2F5F7'], ['dark_', '#171B1F', '#F2F5F7']]) {
    await pg.setContent('<style>' + face(500) + face(700) + 'body{margin:0;background:transparent}</style><div id=i style="width:256px;height:256px">' + icon(bg) + '</div>');
    await pg.locator('#i').screenshot({ path: path.join(OUT, pre + 'icon' + suffix + '.png'), omitBackground: true });
    await pg.setContent('<style>' + face(500) + face(700) + 'body{margin:0;background:transparent}</style><div id=l>' + logo(bg, ink) + '</div>');
    await pg.evaluate(() => document.fonts.ready);
    await pg.locator('#l > div').screenshot({ path: path.join(OUT, pre + 'logo' + suffix + '.png'), omitBackground: true });
  }
  await ctx.close();
}
await b.close();
