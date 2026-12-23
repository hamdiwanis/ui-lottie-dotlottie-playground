/**
 * Runs every case in the playground app, takes screenshots and checks the colours.
 *
 *   node scripts/check.mjs ios       the app must be installed on the booted simulator
 *   node scripts/check.mjs android   the app must be installed on the connected device or emulator
 *
 * Options: --only id,id   --device id   --tapwait ms (time to tap by hand on iOS, which has no command for it)
 *          --hold ms (how long each step stays on screen, for a slow machine)
 * Writes results/<platform>.json and results/<platform>/<case>.png.
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import sharp from 'sharp';

const APP = 'io.github.hamdiwanis.uilottieplayground';
const ROOT = join(import.meta.dirname, '..');
const COLUMNS = ['ui-lottie', 'js-layer', 'lottiefiles'];
const COLORS = { red: [230, 56, 54], blue: [31, 135, 230], green: [66, 161, 71], purple: [143, 36, 171], grey: [77, 77, 77], white: [255, 255, 255] };

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: 'string' },
    device: { type: 'string' },
    tapwait: { type: 'string', default: '3000' },
    hold: { type: 'string', default: '4000' },
  },
});
const [platform] = positionals;
if (positionals.length !== 1 || !['ios', 'android'].includes(platform)) {
  console.error('Usage: node scripts/check.mjs ios|android [--only id,id] [--device id] [--tapwait ms] [--hold ms]');
  process.exit(2);
}
const ios = platform === 'ios';
const device = args.device ?? 'booted';
const adbArgs = args.device ? ['-s', args.device] : [];
const shots = join(ROOT, 'results', platform);
mkdirSync(shots, { recursive: true });

const exec = promisify(execFile);
const simctl = (...rest) => exec('xcrun', ['simctl', ...rest]);
const adb = (...rest) => exec('adb', [...adbArgs, ...rest]);

async function screenshot() {
  if (ios) {
    const file = join(tmpdir(), 'playground-shot.png');
    await simctl('io', device, 'screenshot', file);
    return readFileSync(file);
  }
  const { stdout } = await exec('adb', [...adbArgs, 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: Infinity });
  return stdout;
}

/** Starts the app with these options. Returns the process that prints its log. */
async function launch(options) {
  const pairs = Object.entries(options).filter(([, value]) => value);
  if (ios) {
    await simctl('terminate', device, APP).catch(() => {}); // it was not running
    // The app logs through the system log. This sends it to the console too.
    const env = { ...process.env, SIMCTL_CHILD_OS_ACTIVITY_DT_MODE: '1' };
    return spawn('xcrun', ['simctl', 'launch', '--console-pty', device, APP, ...pairs.flatMap(([k, v]) => [`-${k}`, v])], { env });
  }
  await adb('shell', 'am', 'force-stop', APP);
  await adb('logcat', '-c');
  const log = spawn('adb', [...adbArgs, 'logcat', '-v', 'raw', 'JS:V', 'AndroidRuntime:E', 'TNS.Native:E', '*:S']);
  await adb('shell', 'am', 'start', '-n', `${APP}/com.tns.NativeScriptActivity`, ...pairs.flatMap(([k, v]) => ['--es', k, v]));
  return log;
}

/** The app's log, each line with the time it arrived, also when it had to wait for the screenshots before it. */
async function* lines(child) {
  const waiting = [];
  let wake = () => {};
  let open = 2;
  for (const input of [child.stdout, child.stderr]) {
    createInterface({ input })
      .on('line', (line) => {
        waiting.push({ line, arrived: Date.now() });
        wake();
      })
      .on('close', () => {
        open--;
        wake();
      });
  }
  while (open || waiting.length) {
    if (waiting.length) {
      yield waiting.shift();
    } else {
      await new Promise((resolve) => (wake = resolve));
    }
  }
}

function nameOf(pixel) {
  const distance = (color) => Math.max(...color.map((c, i) => Math.abs(c - pixel[i])));
  const [best] = Object.keys(COLORS).sort((a, b) => distance(COLORS[a]) - distance(COLORS[b]));
  return distance(COLORS[best]) <= 45 ? best : `#${Buffer.from(pixel).toString('hex')}`;
}

/** Compares the colours at the points of a case with the ones it wants, for each view. */
async function check(event, shot) {
  const { data, info } = await sharp(shot, { ignoreIcc: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const scale = info.width / event.screen;
  const colorAt = (x, y) => {
    const at = (Math.round(y) * info.width + Math.round(x)) * info.channels;
    return nameOf(data.subarray(at, at + 3));
  };
  const wanted = event.points.map(([, , color]) => (color === 'none' ? 'white' : color));
  const out = {};
  for (const [i, stage] of event.stages.entries()) {
    if (stage) {
      const seen = event.points.map(([x, y]) => colorAt((stage.x + (x / 200) * stage.side) * scale, (stage.y + (y / 200) * stage.side) * scale));
      out[COLUMNS[i]] = { pass: seen.join() === wanted.join(), wanted, seen, status: stage.status };
    }
  }
  return out;
}

/** Saves the part of the screenshot with the three views. */
async function saveCrop(event, shot, file) {
  const scale = (await sharp(shot).metadata()).width / event.screen;
  const [first, , last] = event.stages;
  const [left, top, right, bottom] = [first.x, first.y, last.x + last.side, last.y + last.side].map((v) => Math.round(v * scale));
  await sharp(shot, { ignoreIcc: true })
    .removeAlpha()
    .extract({ left, top, width: right - left, height: bottom - top })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(file);
}

async function tapEach(stages) {
  const { stdout } = await adb('shell', 'wm', 'density');
  const density = Number(stdout.match(/\d+/g).at(-1)) / 160;
  for (const { x, y, side } of stages.filter(Boolean)) {
    await adb('shell', 'input', 'tap', ...[x + side * 0.5, y + side * 0.45].map((v) => String(Math.round(v * density))));
  }
}

/** Follows the app's log until it ends. Returns the case it stopped in, or none when it got to the end. */
async function run(options) {
  const child = await launch(options);
  let current;
  let crash = [];
  try {
    for await (const { line, arrived } of lines(child)) {
      const found = line.match(/PLAYGROUND (\{.*\}) END/);
      if (!found) {
        if (crash.length || /FATAL EXCEPTION|Fatal/.test(line)) {
          crash.push(line.trim().slice(0, 200));
          const cause = crash.filter((c) => /\w(Exception|Error): /.test(c));
          if (cause.length || crash.length > 8) {
            crash = cause.length ? cause : crash;
            break;
          }
        }
        continue;
      }
      const event = JSON.parse(found[1]);
      if (event.phase === 'end') {
        return { log: crash };
      }
      current = event.id;
      if (event.phase === 'tap' && !ios) {
        await tapEach(event.stages);
      }
      if (event.phase === 'loaded' || event.phase === 'done') {
        await look(event, arrived);
      }
    }
  } finally {
    child.kill();
  }
  // The app can crash before it logs that the case has loaded.
  return { crashed: current ?? options.only ?? options.from ?? 'the start', log: crash };
}

/** Takes the pictures of one step and keeps what they show. */
async function look(event, arrived) {
  // The animations last two seconds. Three pictures 0.7 s apart catch one that is right only part of the time.
  const pictures = [];
  for (let n = 0; n < 3; n++) {
    const pause = n < 2 ? sleep(700) : undefined;
    pictures.push(await screenshot());
    await pause;
  }
  if (Date.now() - arrived > Number(args.hold) - 300) {
    late.add(event.id);
  }
  const checks = await Promise.all(pictures.map((picture) => check(event, picture)));
  const { id, phase, title, group, about, file, action, expected } = event;
  const result = (results[id] ??= {});
  Object.assign(result, { title, group, about, file, ...(action && { action }) });
  const step = (result[phase] ??= {});
  step.expected = expected;
  const seen = [];
  for (const column of Object.keys(checks[0])) {
    step[column] = (checks.find((c) => !c[column].pass) ?? checks[0])[column];
    seen.push(`${column}: ${step[column].pass ? 'ok' : `NO ${step[column].seen}`}`);
  }
  if (event.stages.every(Boolean)) {
    const wrong = checks.findIndex((c) => Object.values(c).some((view) => !view.pass));
    await saveCrop(event, pictures[Math.max(wrong, 0)], join(shots, `${id}-${phase}.png`));
  }
  console.log(id.padEnd(16), phase.padEnd(7), seen.join('  '));
}

/** Opens the case with one view at a time, to find out which one crashes the app. */
async function findCrash(id) {
  const result = (results[id] ??= {});
  for (const [i, column] of COLUMNS.entries()) {
    await sleep(3000); // reopening the app right after a crash can fail for its own reason
    const { crashed, log } = await run({ ...base, only: id, columns: String(i + 1) });
    if (crashed) {
      (result.crash ??= {})[column] = log[0] ?? 'the app closed';
    }
    console.log(`  ${column} alone:`, crashed ? 'crash' : 'no crash');
  }
}

const store = join(ROOT, 'results', `${platform}.json`);
const results = args.only && existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};
const late = new Set();
const base = { autopilot: '1', only: args.only, tapwait: args.tapwait, hold: args.hold };
const source = readFileSync(join(ROOT, 'app/cases.ts'), 'utf8');
const ids = [...source.matchAll(/id: '([\w-]+)'|rule\('[\w ]+', '(\w+)'/g)].map(([, id, theme]) => id ?? `theme-${theme}`);

let from;
do {
  const { crashed, log } = await run({ ...base, from });
  if (!crashed) {
    break;
  }
  console.log([`CRASH in ${crashed}:`, ...log.slice(0, 3)].join('\n  '));
  if (!ids.includes(crashed)) {
    console.error('The app stopped before the first case. Is it installed?');
    process.exit(1);
  }
  await findCrash(crashed);
  from = args.only ? undefined : ids[ids.indexOf(crashed) + 1];
} while (from);

if (late.size) {
  // The next case may have been on screen already, so these results don't count.
  const again = [...late].join(',');
  late.clear();
  console.log('Pictures came too late, trying again:', again);
  await run({ ...base, only: again, hold: String(Number(args.hold) * 2) });
  if (late.size) {
    console.error(`Still too late: ${[...late].join(', ')}. Try a longer --hold.`);
    process.exit(1);
  }
}

for (const result of Object.values(results)) {
  const steps = [result.loaded, result.done].filter(Boolean);
  // A case passes when every step does: a view that is stuck on green has not switched to green.
  const verdict = (column) => (result.crash?.[column] ? 'crash' : steps.length && steps.every((step) => step[column]?.pass) ? 'yes' : 'no');
  result.verdict = Object.fromEntries(COLUMNS.map((column) => [column, verdict(column)]));
}
writeFileSync(store, `${JSON.stringify(results, null, 1)}\n`);
console.log('wrote', store);
