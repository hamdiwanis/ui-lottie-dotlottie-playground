import { Button, File, GridLayout, ItemSpec, Label, NavigatedData, Page, Screen, StackLayout, knownFolders, path } from '@nativescript/core';
import { LottieView } from '@nativescript-community/ui-lottie';
import { DotLottie } from 'nativescript-dotlottie';
import { launchOption, report, wait } from './autopilot';
import { Case, MARK, Point, cases } from './cases';
import { LiteFile, LitePlayer, resolveSlots } from './dotlottie-lite';

const COLUMNS = ['ui-lottie', 'ui-lottie + JS layer', 'LottieFiles player'];
const LOAD_MS = 2600;
/** Long enough for three screenshots, one in each third of the animation. */
const HOLD_MS = parseInt(launchOption('hold') ?? '2600', 10);

let page: Page;
let index = 0;
let stages: { stage: StackLayout; status: Label; used: boolean }[] = [];
let act: () => void;

export function onNavigatedTo(args: NavigatedData) {
  page = args.object as Page;
  if (args.context?.autopilot) {
    autopilot();
  } else {
    show(args.context?.index ?? index);
  }
}

export const onPrevious = () => show(index - 1);
export const onNext = () => show(index + 1);

function show(to: number, columns = '123') {
  index = (to + cases.length) % cases.length;
  const c = cases[index];
  const content = page.getViewById<StackLayout>('content');
  content.removeChildren();
  page.getViewById<any>('bar').title = `${index + 1} of ${cases.length}`;
  content.addChild(label(c.title, 'title'));
  content.addChild(label(c.about, 'text'));
  content.addChild(label(`Expected: ${c.loaded}${c.done ? `, then ${c.done}` : ''}`, 'expect'));

  const side = Math.floor((Screen.mainScreen.widthDIPs - 16 - 16) / 3);
  const grid = new GridLayout();
  COLUMNS.forEach(() => grid.addColumn(new ItemSpec(1, 'star')));
  ['auto', 'auto', 'auto'].forEach(() => grid.addRow(new ItemSpec(1, 'auto')));
  content.addChild(grid);

  const file = c.absolute ? copyOut(c.file) : `~/assets/${c.file}`;
  const filePath = c.absolute ? file : path.join(knownFolders.currentApp().path, 'assets', c.file);
  const plain = new LottieView();
  const lite = new LottieView();
  const reference = new DotLottie();
  let player: LitePlayer;

  stages = [plain, lite, reference].map((view, column) => {
    const stage = new StackLayout();
    stage.className = 'stage';
    stage.width = stage.height = side;
    view.width = view.height = side - 2;
    const used = columns.includes(`${column + 1}`);
    if (used) {
      stage.addChild(view);
    }
    const status = label('', 'status');
    [label(COLUMNS[column], 'head'), stage, status].forEach((child, row) => {
      GridLayout.setColumn(child, column);
      GridLayout.setRow(child, row);
      grid.addChild(child);
    });
    return { stage, status, used };
  });

  const loop = c.loop !== false;
  if (columns.includes('1')) {
    attempt(0, () => {
      plain.loop = loop;
      plain.autoPlay = true;
      plain.src = file;
    });
  }
  if (columns.includes('2')) {
    attempt(1, () => {
      lite.loop = loop;
      lite.autoPlay = true;
      if (c.file.endsWith('.json')) {
        // A plain JSON file can have slots too.
        lite.src = resolveSlots(File.fromPath(filePath).readTextSync());
        return;
      }
      player = new LitePlayer(lite, new LiteFile(filePath));
      player.onCustomEvent = () => paint(1);
      c.liteStart?.(player);
    });
  }
  if (columns.includes('3')) {
    attempt(2, () => {
      reference.loop = loop;
      if (c.referenceMachine) {
        reference.stateMachineId = c.referenceMachine;
      }
      reference.on('stateMachineCustomEvent', () => paint(2));
      reference.on('loadError', () => (stages[2].status.text = 'load error'));
      reference.src = file;
    });
  }

  if (c.tap) {
    lite.on('tap', () => player?.tap());
  }
  act = () => {
    attempt(0, () => c.plain?.(plain));
    attempt(1, () => (c.lite ? c.lite(player) : c.plain?.(lite)));
    attempt(2, () => c.reference?.(reference));
    if (!c.plain && !c.tap) {
      stages[0].status.text = 'no API for this';
    }
  };
  if (c.action && !c.tap) {
    const button = new Button();
    button.text = c.action;
    button.className = 'button';
    button.on('tap', () => act());
    content.addChild(button);
  } else if (c.tap) {
    content.addChild(label(c.action, 'expect'));
  }
}

/** What the app does when an animation sends it the event "paint". */
function paint(column: number) {
  stages[column].stage.style.backgroundColor = '#1e88e5' as any;
}

function attempt(column: number, run: () => void) {
  try {
    run();
  } catch (e) {
    stages[column].status.text = `${e.message ?? e}`.slice(0, 90);
  }
}

function copyOut(name: string): string {
  const to = path.join(knownFolders.documents().path, name);
  File.fromPath(path.join(knownFolders.currentApp().path, 'assets', name)).copySync(to);
  return to;
}

function label(text: string, className: string) {
  const l = new Label();
  l.text = text;
  l.className = className;
  l.textWrap = true;
  return l;
}

/** Goes through every case and says when each one is ready for a screenshot. */
async function autopilot() {
  const only = launchOption('only')?.split(',');
  const columns = launchOption('columns') ?? '123';
  const from = Math.max(0, cases.findIndex((c) => c.id === launchOption('from')));
  for (let i = from; i < cases.length; i++) {
    const c = cases[i];
    if (only && !only.includes(c.id)) {
      continue;
    }
    report({ id: c.id, phase: 'open' });
    show(i, columns);
    await wait(LOAD_MS);
    snapshot(c, 'loaded', c.loaded, c.loadedPoints);
    await wait(HOLD_MS);
    if (c.action) {
      act();
      if (c.tap) {
        report({ id: c.id, phase: 'tap', stages: places() });
        await wait(parseInt(launchOption('tapwait') ?? '3000', 10));
      }
      await wait(1500);
      snapshot(c, 'done', c.done, c.donePoints);
      await wait(HOLD_MS);
    }
  }
  report({ phase: 'end' });
}

function places() {
  return stages.map(({ stage, status, used }) => {
    const at = used && stage.getLocationOnScreen();
    return at ? { x: at.x + 1, y: at.y + 1, side: stage.getActualSize().width - 2, status: status.text } : null;
  });
}

function snapshot(c: Case, phase: string, expected: string, points: Point[]) {
  report({ id: c.id, group: c.group, title: c.title, about: c.about, file: c.file, action: phase === 'done' ? c.action : undefined, phase, expected, points: [...points, MARK], screen: Screen.mainScreen.widthDIPs, stages: places() });
}
