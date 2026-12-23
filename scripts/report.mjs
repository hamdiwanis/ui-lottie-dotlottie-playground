/**
 * Writes the results table into README.md and one overview picture per platform, from what check.mjs saved.
 *
 * Usage: node scripts/report.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const NAMES = {
  'ui-lottie': 'ui-lottie 6.1.0 as it is',
  'js-layer': 'ui-lottie with the JS layer',
  lottiefiles: 'LottieFiles player (nativescript-dotlottie 0.2.0)',
};
const COLUMNS = Object.keys(NAMES);
// What is wrong when the animation is drawn but one part of it is missing.
const MISSING = { 'v1-image': 'image missing', 'v2-background': 'no background', 'sm-custom': 'no event' };

const read = (platform) => JSON.parse(readFileSync(join(ROOT, 'results', `${platform}.json`), 'utf8'));
const data = { ios: read('ios'), android: read('android') };
const order = Object.keys(data.ios);

function cell(id, result, column) {
  if (result.verdict[column] === 'yes') {
    return '✅';
  }
  if (result.verdict[column] === 'crash') {
    return '💥 app crash';
  }
  const failed = [result.loaded, result.done].map((step) => step?.[column]).find((step) => step && !step.pass);
  if (!failed) {
    return '❌';
  }
  if (failed.seen.at(-1) !== 'grey') {
    return '❌ blank';
  }
  const wrong = failed.seen.filter((color, i) => color !== failed.wanted[i]);
  return wrong.length === 1 && wrong[0] === 'white' ? `❌ ${MISSING[id] ?? 'missing'}` : `❌ shows ${wrong[0]}`;
}

function table() {
  const out = [];
  let group;
  for (const id of order) {
    const [ios, android] = [data.ios[id], data.android[id]];
    if (ios.group !== group) {
      group = ios.group;
      out.push('', `### ${group}`, '');
      out.push('| Case | Expected | ui-lottie iOS | ui-lottie Android | JS layer iOS | JS layer Android | LottieFiles iOS | LottieFiles Android |');
      out.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    }
    const then = ios.done?.expected;
    const expected = ios.loaded.expected + (then ? `, then ${then[0].toLowerCase()}${then.slice(1)}` : '');
    const cells = COLUMNS.flatMap((column) => [cell(id, ios, column), cell(id, android, column)]);
    out.push(`| **${ios.title}**<br>${ios.about} | ${expected} | ${cells.join(' | ')} |`);
  }
  return out.join('\n').trim();
}

function totals() {
  const passed = (platform, column) => `${Object.values(data[platform]).filter((c) => c.verdict[column] === 'yes').length} of ${order.length}`;
  const rows = COLUMNS.map((column) => `| ${NAMES[column]} | ${passed('ios', column)} | ${passed('android', column)} |`);
  return ['| | iOS | Android |', '| --- | --- | --- |', ...rows].join('\n');
}

/** Every case at its last step: ui-lottie, JS layer and LottieFiles player, left to right. */
async function sheet(platform) {
  const [across, width, height, top, margin] = [4, 372, 158, 28, 12];
  const page = { width: across * width + margin, height: Math.ceil(order.length / across) * height + margin };
  const escape = (text) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  const label = (x, y, text, color) => `<text x="${x}" y="${y + 14}" fill="${color}">${escape(text)}</text>`;
  const labels = [];
  const pictures = [];
  for (const [n, id] of order.entries()) {
    const x = margin + (n % across) * width;
    const y = margin + Math.floor(n / across) * height;
    const { title, verdict } = data[platform][id];
    labels.push(label(x, y, title, '#222222'));
    const crashed = COLUMNS.filter((column) => verdict[column] === 'crash');
    if (crashed.length) {
      // There is no picture with all views: the app was gone.
      labels.push(label(x, y + top + 30, `${crashed.join(', ')} crashes the app`, '#c62828'));
      continue;
    }
    const shot = ['done', 'loaded'].map((step) => join(ROOT, 'results', platform, `${id}-${step}.png`)).find(existsSync);
    if (shot) {
      const input = await sharp(shot).resize({ width: width - 14, height: height - top - 8, fit: 'inside', withoutEnlargement: true }).toBuffer();
      pictures.push({ input, left: x, top: y + top - 4 });
    }
  }
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" font-family="Helvetica, Arial, sans-serif" font-size="17">${labels.join('')}</svg>`;
  await sharp({ create: { ...page, channels: 3, background: 'white' } })
    .composite([...pictures, { input: Buffer.from(text), left: 0, top: 0 }])
    .png({ palette: true })
    .toFile(join(ROOT, 'results', `${platform}.png`));
}

const readme = join(ROOT, 'README.md');
let text = readFileSync(readme, 'utf8');
for (const [name, body] of Object.entries({ totals: totals(), results: table() })) {
  text = text.replace(new RegExp(`(<!-- ${name} -->).*?(<!-- /${name} -->)`, 's'), (_, start, end) => `${start}\n${body}\n${end}`);
}
writeFileSync(readme, text);
await Promise.all(Object.keys(data).map(sheet));
console.log(totals());
