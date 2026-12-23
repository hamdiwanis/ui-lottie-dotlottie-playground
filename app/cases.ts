import type { DotLottie } from 'nativescript-dotlottie';
import type { LottieView } from '@nativescript-community/ui-lottie';
import type { LitePlayer } from './dotlottie-lite';

/** A colour expected at a point of the 200x200 canvas. 'none' means nothing is drawn there. */
export type Point = [x: number, y: number, color: 'red' | 'blue' | 'green' | 'purple' | 'grey' | 'none'];

/** Every file has this small grey square. If it is missing, nothing was drawn. */
export const MARK: Point = [185, 15, 'grey'];

export interface Case {
  id: string;
  group: string;
  title: string;
  /** What the file asks for. */
  about: string;
  file: string;
  /** What should be on screen once loaded, and after the action. */
  loaded: string;
  loadedPoints: Point[];
  done?: string;
  donePoints?: Point[];
  /** The action, for each player that has an API for it. ui-lottie alone has none, except setColor. */
  action?: string;
  plain?: (view: LottieView) => void;
  lite?: (player: LitePlayer) => void;
  reference?: (view: DotLottie) => void;
  /** The state machine to start in the reference player. */
  referenceMachine?: string;
  liteStart?: (player: LitePlayer) => void;
  /** The action is a tap on the box itself. */
  tap?: boolean;
  loop?: boolean;
  /** Copy the file out of the app first and open it by its absolute path. */
  absolute?: boolean;
}

const box = (color: Point[2]): Point[] => [[100, 90, color]];
const corner = (color: Point[2]): Point => [15, 15, color];

const container: Omit<Case, 'group'>[] = [
  { id: 'json', title: 'Plain Lottie JSON', about: 'The baseline: no .lottie container.', file: 'plain.json', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v1', title: 'v1 file', about: 'One animation in animations/.', file: 'v1.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v2', title: 'v2 file', about: 'One animation in a/.', file: 'v2.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v1-path', title: 'v1 file from an absolute path', about: 'The way a downloaded file is opened.', file: 'v1.lottie', absolute: true, loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v1-multi', title: 'v1 file with three animations', about: 'Red, blue, green. The first one is the default.', file: 'v1-multi.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v2-multi', title: 'v2 file with three animations', about: 'Red, blue, green. The first one is the default.', file: 'v2-multi.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'v2-initial', title: 'Initial animation', about: 'manifest.initial.animation picks the blue one.', file: 'v2-initial.lottie', loaded: 'Blue box', loadedPoints: box('blue') },
  {
    id: 'by-id', title: 'Choose an animation by ID', about: 'Switch to the animation called "green".', file: 'v2-multi.lottie', loaded: 'Red box', loadedPoints: box('red'),
    action: 'Show "green"', done: 'Green box', donePoints: box('green'), lite: (p) => p.setAnimation('green'), reference: (v) => (v.animationId = 'green')
  },
  { id: 'v1-image', title: 'Image in a v1 file', about: 'A PNG in images/.', file: 'v1-image.lottie', loaded: 'Red image', loadedPoints: box('red') },
  { id: 'v2-image', title: 'Image in a v2 file', about: 'A PNG in i/.', file: 'v2-image.lottie', loaded: 'Red image', loadedPoints: box('red') },
  { id: 'v2-font', title: 'Font in a v2 file', about: 'The letter A in a font from f/, where A is a solid square.', file: 'v2-font.lottie', loaded: 'Red square', loadedPoints: [[60, 60, 'red'], [140, 60, 'red']] },
  { id: 'v2-background', title: 'Background colour', about: 'manifest background: blue, as the number the spec asks for.', file: 'v2-background.lottie', loaded: 'Red box on blue', loadedPoints: [...box('red'), corner('blue')] },
  { id: 'v1-playback', title: 'v1 playback settings', about: 'The manifest says play once, backwards, so it ends on red.', file: 'v1-playback.lottie', loop: false, loaded: 'Ends on red', loadedPoints: box('red') }
];

const rule = (type: string, file: string, loaded: string, loadedPoints: Point[], done: string, donePoints: Point[]): Omit<Case, 'group'> => ({
  id: `theme-${file}`, title: `${type} rule`, about: `A theme with a ${type} rule, applied while playing.`, file: `theme-${file}.lottie`, loaded, loadedPoints,
  action: 'Apply theme "on"', done, donePoints, lite: (p) => p.setTheme('on'), reference: (v) => v.setTheme('on')
});

const themes: Omit<Case, 'group'>[] = [
  { id: 'theme-file', title: 'File that contains themes', about: 'Two themes in the file, none applied.', file: 'theme-file.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'theme-initial', title: 'Initial theme', about: 'manifest initialTheme is "green".', file: 'theme-initial.lottie', loaded: 'Green box', loadedPoints: box('green') },
  {
    id: 'theme-switch', title: 'Switch theme (Color rule)', about: 'Apply the theme "blue" while playing.', file: 'theme-file.lottie', loaded: 'Red box', loadedPoints: box('red'),
    action: 'Apply theme "blue"', done: 'Blue box', donePoints: box('blue'), lite: (p) => p.setTheme('blue'), reference: (v) => v.setTheme('blue')
  },
  rule('Scalar', 'scalar', 'Nothing (opacity 0)', box('none'), 'Red box (opacity 100)', box('red')),
  rule('Position', 'position', 'Red bar on the left', [[45, 90, 'red'], [155, 90, 'none']], 'Red bar on the right', [[45, 90, 'none'], [155, 90, 'red']]),
  rule('Vector', 'vector', 'Small red box', [[100, 90, 'red'], [52, 90, 'none']], 'Full size red box', [[100, 90, 'red'], [52, 90, 'red']]),
  rule('Gradient', 'gradient', 'Red box', [[46, 90, 'red'], [154, 90, 'red']], 'Blue to green gradient', [[46, 90, 'blue'], [154, 90, 'green']]),
  rule('Image', 'image', 'Red image', box('red'), 'Blue image', box('blue')),
  rule('Text', 'text', 'Nothing (an empty letter)', box('none'), 'Blue square (the letter A)', [[60, 60, 'blue'], [140, 60, 'blue']]),
  rule('Animated Color', 'keyframes', 'Red box', box('red'), 'Purple box (from keyframes)', box('purple'))
];

const slots: Omit<Case, 'group'>[] = [
  { id: 'slot-default', title: 'Slot defaults', about: 'The slot says green, the shape itself says red. The slot wins.', file: 'slots.json', loaded: 'Green box', loadedPoints: box('green') },
  {
    id: 'slot-set', title: 'Set a slot at runtime', about: 'Set the colour slot "box" to blue from code.', file: 'slots.lottie', loaded: 'Red box', loadedPoints: box('red'),
    action: 'Set slot "box" to blue', done: 'Blue box', donePoints: box('blue'), lite: (p) => p.setColorSlot('box', [0.12, 0.53, 0.9]), reference: (v) => v.setColorSlot('box', [0.12, 0.53, 0.9])
  },
  {
    id: 'keypath', title: 'Recolour by keypath', about: "ui-lottie's own way to recolour: setColor on box|group|fill, in a plain JSON file.", file: 'plain.json', loaded: 'Red box', loadedPoints: box('red'),
    action: 'Recolour to blue', done: 'Blue box', donePoints: box('blue'), plain: (v) => v.setColor('#1e88e5' as any, ['box', 'group', 'fill'])
  }
];

const machine = { referenceMachine: 'main', liteStart: (p: LitePlayer) => p.startStateMachine('main') };
const next = { action: 'Fire "next"', lite: (p: LitePlayer) => p.fire('next'), reference: (v: DotLottie) => v.stateMachineFire('next'), done: 'Green box', donePoints: box('green') };

const machines: Omit<Case, 'group'>[] = [
  { id: 'sm-file', title: 'File that contains a state machine', about: 'The state machine is in the file but not started.', file: 'sm-file.lottie', loaded: 'Red box', loadedPoints: box('red') },
  { id: 'sm-initial', title: 'Initial state machine', about: 'manifest.initial.stateMachine starts it. It opens in the state "blue".', file: 'sm-initial.lottie', loaded: 'Stays on blue', loadedPoints: box('blue') },
  {
    id: 'sm-numeric', title: 'Numeric input', about: 'step = 1 shows blue, step = 2 shows green.', file: 'sm-numeric.lottie', ...machine, loaded: 'Blue box', loadedPoints: box('blue'),
    action: 'Set step to 2', done: 'Green box', donePoints: box('green'), lite: (p) => p.setInput('step', 2), reference: (v) => v.stateMachineSetNumericInput('step', 2)
  },
  {
    id: 'sm-guards', title: 'Boolean and string inputs', about: 'Needs ready = true and mode = "go".', file: 'sm-guards.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'),
    action: 'Set both inputs', done: 'Green box', donePoints: box('green'),
    lite: (p) => (p.setInput('ready', true), p.setInput('mode', 'go')),
    reference: (v) => (v.stateMachineSetBooleanInput('ready', true), v.stateMachineSetStringInput('mode', 'go'))
  },
  { id: 'sm-event', title: 'Event input', about: 'The event "next" moves it on.', file: 'sm-event.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'), ...next },
  { id: 'sm-tap', title: 'Tap on a layer', about: 'A Click interaction on the layer "box".', file: 'sm-tap.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'), action: 'Tap each box', tap: true, done: 'Green box', donePoints: box('green') },
  { id: 'sm-complete', title: 'On complete', about: 'Plays red once, then moves to green by itself.', file: 'sm-complete.lottie', ...machine, loaded: 'Ends on green', loadedPoints: box('green') },
  { id: 'sm-theme', title: 'Action: set theme', about: 'Entering the next state applies a theme.', file: 'sm-theme.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'), ...next },
  { id: 'sm-custom', title: 'Action: event to the app', about: 'Entering the next state sends "paint" to the app, which paints the background blue.', file: 'sm-custom.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'), ...next, done: 'Green box on blue', donePoints: [...box('green'), corner('blue')] },
  { id: 'sm-tween', title: 'Tweened transition', about: 'Blends from red to green over 0.4 seconds. The check only sees the end state.', file: 'sm-tween.lottie', ...machine, loaded: 'Red box', loadedPoints: box('red'), ...next }
];

const inGroup = (group: string, list: Omit<Case, 'group'>[]): Case[] => list.map((c) => ({ group, ...c }));

export const cases: Case[] = [
  ...inGroup('The file', container),
  ...inGroup('Themes', themes),
  ...inGroup('Slots', slots),
  ...inGroup('State machines', machines)
];
