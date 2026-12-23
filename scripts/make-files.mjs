/**
 * Writes the test animations in app/assets, one small file per dotLottie feature.
 *
 * Every animation is a coloured box on a 200x200 canvas, so the right result is a known colour at a known point.
 * Usage: node scripts/make-files.mjs
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';

const OUT = join(import.meta.dirname, '../app/assets');
const RED = [0.9, 0.22, 0.21, 1];
const BLUE = [0.12, 0.53, 0.9, 1];
const GREEN = [0.26, 0.63, 0.28, 1];
const PURPLE = [0.56, 0.14, 0.67, 1];
const GREY = [0.3, 0.3, 0.3, 1];

const rgb = (color) => color.slice(0, 3);
const val = (k, sid) => ({ a: 0, k, ...(sid && { sid }) });
const rect = (w, h) => ({ ty: 'rc', d: 1, s: val([w, h]), p: val([0, 0]), r: val(0), nm: 'rect' });
const fill = (color) => ({ ty: 'fl', c: color, o: val(100), r: 1, nm: 'fill' });
const TR = { ty: 'tr', p: val([0, 0]), a: val([0, 0]), s: val([100, 100]), r: val(0), o: val(100), sk: val(0), sa: val(0) };

function layer(name, ind, shapes, { pos = val([100, 90, 0]), scale = val([100, 100, 100]), opacity = val(100), ...extra } = {}) {
  return {
    ...{ ddd: 0, ind, ty: 4, nm: name, sr: 1, ao: 0, ip: 0, op: 60, st: 0, bm: 0 },
    ks: { o: opacity, r: val(0), p: pos, a: val([0, 0, 0]), s: scale },
    ...(shapes && { shapes: [{ ty: 'gr', nm: 'group', it: [...shapes, TR] }] }),
    ...extra,
  };
}

/** A small dot that crosses the bottom edge, to show that the animation is playing. */
function ticker() {
  const start = { t: 0, s: [20, 185, 0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } };
  return layer('ticker', 9, [rect(12, 12), fill(val(GREY))], { pos: { a: 1, k: [start, { t: 59, s: [180, 185, 0] }] } });
}

/** A small square that never changes: a view that draws nothing can't pass a case that starts out empty. */
const mark = () => layer('mark', 8, [rect(20, 20), fill(val(GREY))], { pos: val([185, 15, 0]) });

const anim = (main, extra) => ({
  ...{ v: '5.7.0', nm: 'box', fr: 30, ip: 0, op: 60, w: 200, h: 200, ddd: 0, assets: [] },
  layers: [ticker(), mark(), main],
  ...extra,
});

const box = (color, { w = 120, ...options } = {}) => anim(layer('box', 1, [rect(w, 120), fill(color)], options));

const withSlots = (animation, slots) => ({
  ...animation,
  slots: Object.fromEntries(Object.entries(slots).map(([id, p]) => [id, { p }])),
});

/** Entries keep the order the official tools use: manifest, animations, images, themes, state machines. */
function write(name, version, animations, { themes, machines, files, meta, ...manifest } = {}) {
  const ids = (list) => Object.keys(list).map((id) => ({ id }));
  const entries = {
    'manifest.json': {
      version,
      generator: 'ui-lottie-dotlottie-playground',
      animations: ids(animations).map(({ id }) => ({ id, ...meta?.[id] })),
      ...manifest,
      ...(themes && { themes: ids(themes) }),
      ...(machines && { stateMachines: ids(machines) }),
    },
  };
  const add = (folder, list = {}, wrap = (x) => x) => {
    for (const [id, data] of Object.entries(list)) {
      entries[`${folder}/${id}.json`] = wrap(data);
    }
  };
  add(version === '2' ? 'a' : 'animations', animations);
  Object.assign(entries, files);
  add('t', themes, (rules) => ({ rules }));
  add('s', machines);
  const bytes = Object.entries(entries).map(([path, data]) => [path, data instanceof Uint8Array ? new Uint8Array(data) : strToU8(JSON.stringify(data))]);
  // A fixed date, so that the same content always gives the same file.
  writeFileSync(join(OUT, name), zipSync(Object.fromEntries(bytes), { level: 9, mtime: new Date(2026, 0, 1) }));
}

const writeJson = (name, data) => writeFileSync(join(OUT, name), JSON.stringify(data));

function png(color) {
  const [r, g, b] = color.map((c) => Math.round(c * 255));
  return sharp({ create: { width: 120, height: 120, channels: 3, background: { r, g, b } } }).png().toBuffer();
}

function textAnim(text) {
  const doc = { k: [{ s: { s: 120, f: 'PlaygroundBlock', t: text, j: 2, tr: 0, lh: 120, ls: 0, fc: rgb(RED) }, t: 0 }], sid: 'label' };
  const label = layer('label', 1, null, { pos: val([100, 150, 0]), ty: 5, t: { d: doc, p: {}, m: { g: 1, a: val([0, 0]) }, a: [] } });
  const font = { fName: 'PlaygroundBlock', fFamily: 'PlaygroundBlock', fStyle: 'Regular', ascent: 100, fPath: 'f/PlaygroundBlock.ttf', origin: 3 };
  return anim(label, { fonts: { list: [font] } });
}

function imageAnim(sid) {
  const image = { id: 'img', w: 120, h: 120, u: '', p: 'red.png', e: 0, ...(sid && { sid }) };
  return anim(layer('photo', 1, null, { ty: 2, refId: 'img', pos: val([40, 30, 0]) }), { assets: [image] });
}

/** Red, then blue, then green, with a marker for each part. */
function steps() {
  const key = (t, s) => ({ t, s, h: 1 });
  const marker = (cm, tm) => ({ tm, cm, dr: 17 });
  return {
    ...box({ a: 1, k: [key(0, RED), key(20, BLUE), key(40, GREEN)] }),
    markers: [marker('red', 1), marker('blue', 21), marker('green', 41)],
  };
}

const state = (name, segment, transitions = [], extra) => ({
  ...{ name, type: 'PlaybackState', animation: '', autoplay: true, loop: true, segment, transitions },
  ...extra,
});
const go = (toState, ...guards) => ({ type: 'Transition', toState, guards });
const machine = (states, inputs = [], interactions = [], initial = states[0].name) => ({ initial, states, inputs, interactions });

mkdirSync(OUT, { recursive: true });
const [redPng, bluePng] = await Promise.all([png(RED), png(BLUE)]);
// In this font the letter A is a solid square and the letter i is empty, so a fallback font can't pass for it.
const fontFile = { 'f/PlaygroundBlock.ttf': readFileSync(join(import.meta.dirname, 'PlaygroundBlock.ttf')) };

// The container
const red = { red: box(val(RED)) };
const three = { red: box(val(RED)), blue: box(val(BLUE)), green: box(val(GREEN)) };
writeJson('plain.json', red.red);
write('v1.lottie', '1', red);
write('v2.lottie', '2', red);
write('v1-multi.lottie', '1', three);
write('v2-multi.lottie', '2', three);
write('v2-initial.lottie', '2', three, { initial: { animation: 'blue' } });
write('v1-image.lottie', '1', { photo: imageAnim() }, { files: { 'images/red.png': redPng } });
write('v2-image.lottie', '2', { photo: imageAnim() }, { files: { 'i/red.png': redPng } });
write('v2-font.lottie', '2', { text: textAnim('A') }, { files: fontFile });
write('v2-background.lottie', '2', red, { meta: { red: { background: 0x1e88e5ff } } });
write('v1-playback.lottie', '1', { steps: steps() }, { meta: { steps: { autoplay: true, loop: false, direction: -1, speed: 1 } } });

// Themes
const themed = { main: withSlots(box(val(RED, 'box')), { box: val(RED) }) };
const recolour = (color) => [{ id: 'box', type: 'Color', value: rgb(color) }];
const twoThemes = { blue: recolour(BLUE), green: recolour(GREEN) };
write('theme-file.lottie', '2', themed, { themes: twoThemes });
write('theme-initial.lottie', '2', themed, { themes: twoThemes, meta: { main: { initialTheme: 'green' } } });

/** A file with one slot, "v", and a theme called "on" that changes it. */
const writeRule = (name, main, rule, files) => write(name, '2', { main }, { files, themes: { on: [{ id: 'v', ...rule }] } });
writeRule('theme-scalar.lottie', withSlots(box(val(RED), { opacity: val(0, 'v') }), { v: val(0) }), { type: 'Scalar', value: 100 });
const left = [45, 90, 0];
writeRule('theme-position.lottie', withSlots(box(val(RED), { w: 60, pos: val(left, 'v') }), { v: val(left) }), { type: 'Position', value: [155, 90] });
const small = [20, 20, 100];
writeRule('theme-vector.lottie', withSlots(box(val(RED), { scale: val(small, 'v') }), { v: val(small) }), { type: 'Vector', value: [100, 100] });
const allRed = { p: 2, k: val([0, ...rgb(RED), 1, ...rgb(RED)]) };
const gradient = { ty: 'gf', o: val(100), r: 1, t: 1, s: val([-60, 0]), e: val([60, 0]), g: { ...allRed, sid: 'v' }, nm: 'gradient' };
writeRule('theme-gradient.lottie', withSlots(anim(layer('box', 1, [rect(120, 120), gradient])), { v: allRed }), {
  type: 'Gradient',
  value: [{ color: BLUE, offset: 0 }, { color: GREEN, offset: 1 }],
});
writeRule('theme-image.lottie', imageAnim('v'), { type: 'Image', value: { src: 'blue.png', width: 120, height: 120 } }, { 'i/red.png': redPng, 'i/blue.png': bluePng });
const newText = { text: 'A', fontName: 'PlaygroundBlock', fontSize: 120, fillColor: rgb(BLUE), justify: 'Center' };
writeRule('theme-text.lottie', textAnim('i'), { id: 'label', type: 'Text', value: newText }, fontFile);
writeRule('theme-keyframes.lottie', themed.main, {
  id: 'box',
  type: 'Color',
  keyframes: [{ frame: 0, value: rgb(PURPLE), hold: true }, { frame: 30, value: rgb(PURPLE) }],
});

// Slots
writeJson('slots.json', withSlots(box(val(RED, 'box')), { box: val(GREEN) }));
write('slots.lottie', '2', themed);

// State machines
const writeMachine = (name, main, extra) => write(name, '2', { steps: steps() }, { machines: { main }, ...extra });
const isStep = (compareTo) => ({ type: 'Numeric', inputName: 'step', conditionType: 'Equal', compareTo });
const global = { name: 'global', type: 'GlobalState', animation: '', transitions: [go('red', isStep(0)), go('blue', isStep(1)), go('green', isStep(2))] };
const colours = [state('red', 'red'), state('blue', 'blue'), state('green', 'green')];
const byStep = machine([global, ...colours], [{ type: 'Numeric', name: 'step', value: 1 }]);
write('sm-file.lottie', '2', { steps: red.red }, { machines: { main: byStep } });
writeMachine('sm-initial.lottie', byStep, { initial: { stateMachine: 'main' } });
writeMachine('sm-numeric.lottie', byStep);
const ready = { type: 'Boolean', inputName: 'ready', conditionType: 'Equal', compareTo: true };
const inGoMode = { type: 'String', inputName: 'mode', conditionType: 'Equal', compareTo: 'go' };
const waiting = [{ type: 'Boolean', name: 'ready', value: false }, { type: 'String', name: 'mode', value: 'wait' }];
writeMachine('sm-guards.lottie', machine([state('red', 'red', [go('green', ready, inGoMode)]), state('green', 'green')], waiting));

const inputs = [{ type: 'Event', name: 'next' }];
const onNext = { type: 'Event', inputName: 'next' };
const fire = { type: 'Fire', inputName: 'next' };
const redThenGreen = [state('red', 'red', [go('green', onNext)]), state('green', 'green')];
writeMachine('sm-event.lottie', machine(redThenGreen, inputs));
writeMachine('sm-tap.lottie', machine(redThenGreen, inputs, [{ type: 'Click', layerName: 'box', actions: [fire] }]));
const redOnce = state('red', 'red', [go('green', onNext)], { loop: false });
writeMachine('sm-complete.lottie', machine([redOnce, state('green', 'green')], inputs, [{ type: 'OnComplete', stateName: 'red', actions: [fire] }]));
const useTheme = state('themed', '', [], { entryActions: [{ type: 'SetTheme', value: 'green' }] });
write('sm-theme.lottie', '2', themed, { themes: { green: recolour(GREEN) }, machines: { main: machine([state('idle', '', [go('themed', onNext)]), useTheme], inputs) } });
const announce = state('green', 'green', [], { entryActions: [{ type: 'FireCustomEvent', value: 'paint' }] });
writeMachine('sm-custom.lottie', machine([redThenGreen[0], announce], inputs));
const tween = { type: 'Tweened', toState: 'green', guards: [onNext], duration: 0.4, easing: [0, 0, 1, 1] };
writeMachine('sm-tween.lottie', machine([state('red', 'red', [tween]), state('green', 'green')], inputs));

console.log(readdirSync(OUT).length, 'files in', OUT);
