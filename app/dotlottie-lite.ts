/**
 * An experiment: how much of dotLottie can work in ui-lottie without changing its renderer.
 *
 * It opens the .lottie file in JavaScript and hands ui-lottie plain Lottie JSON, which both Airbnb libraries play.
 * Themes and slots are written into that JSON. State machines are run here, by playing parts of the animation.
 * It covers what the playground tests. It is not production code: see "What it would take" in the README.
 */
import { File, knownFolders, path } from '@nativescript/core';
import type { LottieView } from '@nativescript-community/ui-lottie';

type Json = any;
/** Bytes on the native side: NSData on iOS, byte[] on Android. */
type Bytes = any;

// CoreText, which the iOS typings leave out.
declare const CTFontManagerRegisterGraphicsFont: (font: any, error: any) => boolean;

const FONT_FILE = /^f\/[^/]+\.(ttf|otf)$/i;

/** More steps than this in one go means that the states of a machine go round in a circle. */
const MAX_STEPS = 100;

/** A .lottie file. An entry is unzipped when it is needed. */
export class LiteFile {
  readonly manifest: Json;
  private readonly entries: Map<string, () => Bytes>;
  private readonly opened = new Map<string, LiteAnimation>();
  /** What iOS calls each font, by the name that the texts use. */
  private readonly fontNames: Record<string, string> = {};
  private readonly v2: boolean;

  constructor(readonly filePath: string) {
    this.entries = __APPLE__ ? zipEntriesIos(filePath) : zipEntriesAndroid(filePath);
    this.manifest = this.json('manifest.json');
    this.v2 = parseInt(this.manifest.version ?? '1', 10) >= 2;
  }

  get initialAnimation(): string {
    return this.manifest.initial?.animation ?? this.manifest.activeAnimationId ?? this.manifest.animations[0].id;
  }

  meta(animationId: string): Json {
    return this.manifest.animations.find((a: Json) => a.id === animationId) ?? {};
  }

  hasAnimation(id: string): boolean {
    return this.entries.has(this.animationFile(id));
  }

  hasTheme(id: string): boolean {
    return this.entries.has(`t/${id}.json`);
  }

  /** The slot values that a theme gives to one animation. */
  theme(id: string, animationId: string): Json {
    const values: Json = {};
    for (const rule of this.json(`t/${id}.json`).rules ?? []) {
      const value = !rule.animations || rule.animations.includes(animationId) ? ruleToValue(rule) : null;
      if (value) {
        values[rule.id] = value;
        value.text?.forEach((key: Json) => this.renameFont(key.s));
      }
    }
    this.inlineImages(Object.values(values));
    return values;
  }

  stateMachine(id: string): Json {
    return this.json(`s/${id}.json`);
  }

  /** An animation stays in memory once it was shown, since state machines go back and forth between them. */
  animation(id: string): LiteAnimation {
    if (!this.opened.has(id)) {
      const text = toText(this.read(this.animationFile(id))).trim();
      const hasParts = [...this.entries.keys()].some((n) => n.startsWith(this.imageFolder) || FONT_FILE.test(n));
      const addParts = (animation: Json) => {
        this.inlineImages(imagesOf(animation));
        this.linkFonts(animation);
      };
      this.opened.set(id, new LiteAnimation(text, hasParts && addParts));
    }
    return this.opened.get(id);
  }

  /** Points the animation to the fonts in the file. The animation, the file and the font can each have another name for it. */
  private linkFonts(animation: Json) {
    const files = [...this.entries.keys()].filter((n) => FONT_FILE.test(n));
    const list: Json[] = (animation.fonts ??= { list: [] }).list;
    const fileOf = (font: Json) => files.find((n) => baseName(n) === baseName(font.fPath)) ?? files.find((n) => [font.fName, font.fFamily].includes(baseName(n)));
    // A theme can use a font that the animation itself doesn't.
    for (const name of files.filter((n) => !list.some((font) => fileOf(font) === n)).map(baseName)) {
      list.push({ fName: name, fFamily: name, fStyle: '', ascent: 75 });
    }
    for (const font of list) {
      const entry = fileOf(font);
      const name = entry && installFont(`${this.filePath}/${entry}`, () => this.read(entry));
      if (name) {
        this.fontNames[font.fName] = font.fFamily = name;
      }
    }
    textsOf(animation).forEach((style) => this.renameFont(style));
  }

  /** iOS takes the name in the text for the name of the font. Android looks it up in the list. */
  private renameFont(style: Json) {
    if (__APPLE__ && this.fontNames[style.f]) {
      style.f = this.fontNames[style.f];
    }
  }

  private animationFile(id: string): string {
    return `${this.v2 ? 'a' : 'animations'}/${id}.json`;
  }

  private get imageFolder(): string {
    return this.v2 ? 'i/' : 'images/';
  }

  /** Puts the images that these assets name into the assets themselves. */
  private inlineImages(assets: Json[]) {
    const images: Record<string, string> = {};
    for (const asset of assets) {
      const entry = this.imageFolder + asset.p;
      if (this.entries.has(entry)) {
        const type = asset.p.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
        images[entry] ??= `data:image/${type};base64,${toBase64(this.read(entry))}`;
        Object.assign(asset, { u: '', e: 1, p: images[entry] });
      }
    }
  }

  private json(entry: string): Json {
    return JSON.parse(toText(this.read(entry)));
  }

  private read(entry: string): Bytes {
    const read = this.entries.get(entry);
    if (!read) {
      throw new Error(`${entry} is not in the file`);
    }
    return read();
  }
}

/** The assets of an animation, and the default values of its slots, since those can be images too. */
function imagesOf(animation: Json): Json[] {
  return [...(animation.assets ?? []), ...Object.values(animation.slots ?? {}).map((s: Json) => s.p ?? {})];
}

/** The styles of all texts in an animation, and of slots that hold a text. */
function textsOf(animation: Json): Json[] {
  const layers = [animation, ...(animation.assets ?? [])].flatMap((a) => a.layers ?? []);
  const texts = [...layers.map((l) => l.t?.d), ...Object.values(animation.slots ?? {}).map((s: Json) => s.p)];
  return texts.flatMap((t) => (Array.isArray(t?.k) ? t.k : [])).flatMap((key) => (key?.s?.f ? [key.s] : []));
}

function baseName(file = ''): string {
  return file.split('/').pop().replace(/\.\w+$/, '');
}

/** One animation. It is parsed once, and not at all when nothing in it can change. */
export class LiteAnimation {
  private readonly parsed?: Json;
  private readonly slots: { node: Json; sid: string; original: Json }[] = [];
  private readonly defaults: Json = {};
  private times?: Json;

  constructor(
    private readonly text: string,
    prepare?: false | ((animation: Json) => void)
  ) {
    if (prepare || text.includes('"sid"')) {
      this.parsed = JSON.parse(text);
      this.text = '';
      if (prepare) {
        prepare(this.parsed);
      }
      for (const sid of Object.keys(this.parsed.slots ?? {})) {
        this.defaults[sid] = this.parsed.slots[sid].p;
      }
      delete this.parsed.slots;
      this.findSlots(this.parsed);
    }
  }

  /** Where a part of the animation starts and ends, from 0 to 1. Without that marker it is all of it. */
  range(markerName?: string): [number, number] {
    if (!markerName) {
      return [0, 1];
    }
    if (!this.times) {
      const { ip, op, markers = [] } = this.parsed ?? JSON.parse(this.text);
      this.times = { ip, op, markers };
    }
    const { ip, op, markers } = this.times;
    const marker = markers.find((m: Json) => m.cm === markerName);
    // lottie-android cuts progress down to a whole frame. Without a bit more it often ends up on the frame before.
    const at = (frame: number) => (frame - ip + (__ANDROID__ ? 0.02 : 0)) / (op - ip);
    return marker ? [at(marker.tm), at(marker.tm + marker.dr)] : [0, 1];
  }

  /** Plain Lottie JSON with these slot values in it. Later ones win, and the animation's own defaults come first. */
  json(...layers: Json[]): string {
    if (!this.parsed) {
      return this.text;
    }
    for (const { node, sid, original } of this.slots) {
      Object.keys(node).forEach((k) => delete node[k]);
      Object.assign(node, original);
      for (const values of [this.defaults, ...layers]) {
        setValue(node, values[sid]);
      }
    }
    return JSON.stringify(this.parsed);
  }

  private findSlots(node: Json) {
    if (Array.isArray(node)) {
      // Most arrays are points and colours. There are thousands of them, without slots inside.
      if (typeof node[0] === 'object') {
        node.forEach((n) => this.findSlots(n));
      }
    } else if (node) {
      if (node.sid) {
        this.slots.push({ node, sid: node.sid, original: { ...node } });
      }
      for (const key of Object.keys(node)) {
        if (typeof node[key] === 'object') {
          this.findSlots(node[key]);
        }
      }
    }
  }
}

const TEXT_KEYS = { text: 't', fontName: 'f', fontSize: 's', fillColor: 'fc', strokeColor: 'sc', strokeWidth: 'sw', strokeOverFill: 'of', lineHeight: 'lh', tracking: 'tr', baselineShift: 'ls', wrapSize: 'sz', wrapPosition: 'ps' };
/** The Airbnb libraries know the first three. The next three justify all lines but the last, which goes left, right or center. */
const JUSTIFY = ['Left', 'Right', 'Center', 'JustifyLastLeft', 'JustifyLastRight', 'JustifyLastCenter', 'JustifyLastFull'];
const TEXT_CAPS = ['Regular', 'AllCaps', 'SmallCaps'];

/** Writes a slot value into a property or an asset. A text value changes only the parts of the style that it names. */
function setValue(node: Json, value: Json) {
  if (value?.text) {
    const [first] = value.text;
    if (!Array.isArray(node.k) || !node.k[0]?.s) {
      return;
    }
    const base = node.k[0].s;
    node.k = first.t === undefined ? node.k.map((key: Json) => ({ ...key, s: { ...key.s, ...first.s } })) : value.text.map(({ t, s }) => ({ t, s: { ...base, ...s } }));
  } else if (value) {
    Object.assign(node, value);
  }
}

/** Turns a theme rule into the Lottie value it stands for. Null for a rule that can't be shown, such as an expression. */
function ruleToValue(rule: Json): Json {
  const { type, value } = rule;
  const keyframes = rule.keyframes?.length ? rule.keyframes : undefined;
  if (type === 'Image') {
    return value && { p: value.src, u: '', e: value.src.startsWith('data:') ? 1 : 0, ...(value.width && { w: value.width }), ...(value.height && { h: value.height }) };
  }
  if (type === 'Text') {
    return keyframes ? { text: keyframes.map((k: Json) => ({ t: k.frame, s: textStyle(k.value) })) } : value && { text: [{ s: textStyle(value) }] };
  }
  const toLottie = { Color: (v: Json) => [v[0], v[1], v[2], v[3] ?? 1], Scalar: (v: Json) => v, Position: (v: Json) => v, Vector: (v: Json) => v, Gradient: gradient }[type as string];
  if (!toLottie || (value === undefined && !keyframes)) {
    return null;
  }
  const property = keyframes
    ? {
        a: 1,
        k: keyframes.map((k: Json) => ({
          t: k.frame,
          s: [].concat(toLottie(k.value)),
          ...(k.hold ? { h: 1 } : { i: k.inTangent ?? { x: 1, y: 1 }, o: k.outTangent ?? { x: 0, y: 0 } }),
          ...(k.valueInTangent && { ti: k.valueInTangent, to: k.valueOutTangent })
        }))
      }
    : { a: 0, k: toLottie(value) };
  return type === 'Gradient' ? { p: (keyframes?.[0].value ?? value).length, k: property } : property;
}

/** All the colours, then all the opacities if one of them isn't 1. */
function gradient(stops: Json[]): number[] {
  const colors = stops.flatMap((s) => [s.offset, ...s.color.slice(0, 3)]);
  return stops.some((s) => (s.color[3] ?? 1) < 1) ? [...colors, ...stops.flatMap((s) => [s.offset, s.color[3] ?? 1])] : colors;
}

function textStyle(value: Json): Json {
  const style: Json = {};
  for (const name of Object.keys(TEXT_KEYS)) {
    if (value[name] !== undefined) {
      style[TEXT_KEYS[name]] = value[name];
    }
  }
  if (style.tr) {
    style.tr = Math.round(style.tr);
  }
  if (JUSTIFY.includes(value.justify)) {
    style.j = JUSTIFY.indexOf(value.justify) % 3;
  }
  if (TEXT_CAPS.includes(value.textCaps)) {
    style.ca = TEXT_CAPS.indexOf(value.textCaps);
  }
  return style;
}

/** Drives one ui-lottie view from a LiteFile. A view can have only one player. */
export class LitePlayer {
  onCustomEvent?: (value: string) => void;
  private animationId: string;
  private animation: LiteAnimation;
  /** The theme that was asked for, null for none. Until then each animation has its own initial theme. */
  private themeId?: string | null;
  private theme: Json = {};
  private slots: Json = {};
  /** The view doesn't show the last change yet. */
  private stale = true;
  private painted = false;

  private machine?: Json;
  private inputs: Json = {};
  private event?: string;
  private state?: Json;
  private moving = false;
  /** The global state had its turn, and no action has changed anything since. */
  private skipGlobal = false;
  /** Goes up each time a state plays, so that the end of an earlier one isn't taken for the end of this one. */
  private plays = 0;
  private finished = false;

  constructor(
    private readonly view: LottieView,
    private readonly file: LiteFile
  ) {
    useFonts(view);
    view.on('loaded', () => this.onLoaded());
    this.open(file.initialAnimation);
    const machineId = file.manifest.initial?.stateMachine;
    if (machineId) {
      this.startStateMachine(machineId);
    } else {
      this.render();
    }
  }

  /** The view is there, for the first time or again. Then it can have a new native view, which knows nothing of the state. */
  private onLoaded() {
    useFonts(this.view);
    if (this.machine) {
      this.startSoon();
    }
  }

  setAnimation(id: string) {
    this.open(id, this.themeId);
    this.render();
  }

  /** Applies a theme of the file. Without an ID it takes the theme off. */
  setTheme(id?: string) {
    this.theme = id ? this.file.theme(id, this.animationId) : {};
    this.themeId = id ?? null;
    this.renderSoon();
  }

  setColorSlot(id: string, rgb: number[]) {
    this.slots[id] = { a: 0, k: [...rgb, 1] };
    this.renderSoon();
  }

  private open(id: string, themeId = this.file.meta(id).initialTheme) {
    if (id !== this.animationId) {
      this.animation = this.file.animation(id);
      this.animationId = id;
    }
    this.theme = this.file.hasTheme(themeId) ? this.file.theme(themeId, id) : {};
    this.paint(this.file.meta(id).background);
  }

  /** A background colour is one number, 0xRRGGBBAA. */
  private paint(color?: number) {
    if (typeof color === 'number') {
      const [r, g, b, a] = [24, 16, 8, 0].map((shift) => (color >>> shift) & 255);
      this.view.backgroundColor = `rgba(${r}, ${g}, ${b}, ${a / 255})`;
      this.painted = true;
    } else if (this.painted) {
      this.view.backgroundColor = undefined;
      this.painted = false;
    }
  }

  /** The renderer parses the whole animation for every change, so changes made together are shown together. */
  private renderSoon() {
    if (!this.stale) {
      this.stale = true;
      Promise.resolve().then(safely(() => this.stale && this.render(progressOf(this.view))));
    }
  }

  /** Shows the animation, from the start or from where it was. */
  private render(at?: number) {
    const { view } = this;
    const playing = view.isAnimating();
    this.stale = false;
    // Android says that the animation has ended when another one takes its place. That isn't the end of the state.
    this.plays++;
    view.src = this.animation.json(this.theme, this.slots);
    if (this.state) {
      this.playState(at);
    } else if (at) {
      this.carryOn(at, playing);
    }
  }

  /** A new source stops the view, or starts it if it has autoPlay: on Android at once, on iOS a moment later. */
  private carryOn(at: number, playing: boolean) {
    const { view } = this;
    if (playing) {
      if (!view.autoPlay) {
        view.playAnimation();
      }
      seek(view, at);
      return;
    }
    const hold = () => {
      view.cancelAnimation();
      seek(view, at);
    };
    if (__APPLE__) {
      setTimeout(hold);
    } else {
      hold();
    }
  }

  // State machines

  startStateMachine(id: string) {
    const machine = this.file.stateMachine(id);
    const names = machine.states.map((s: Json) => s.name);
    if (!names.includes(machine.initial)) {
      throw new Error(`The state machine has no state "${machine.initial}" to start in`);
    }
    // Transitions that wait for an event are tried first, and those without a condition last.
    const order = (t: Json) => (!t.guards?.length ? 2 : t.guards.some((g: Json) => g.type === 'Event') ? 0 : 1);
    for (const state of machine.states) {
      state.transitions = (state.transitions ?? []).filter((t: Json) => names.includes(t.toState)).sort((a, b) => order(a) - order(b));
    }
    this.machine = machine;
    this.inputs = {};
    for (const input of machine.inputs ?? []) {
      this.inputs[input.name] = input.value;
    }
    this.state = this.event = undefined;
    this.plays++;
    this.view.autoPlay = false;
    if (this.view.isLoaded) {
      this.startSoon();
    }
  }

  /** A tick later, because on iOS the view may still have to start playing on its own. */
  private startSoon() {
    setTimeout(
      safely(() => {
        if (this.state) {
          this.playState(progressOf(this.view) || undefined);
        } else {
          this.move(this.machine.initial);
        }
      })
    );
  }

  setInput(name: string, value: number | string | boolean) {
    this.inputs[name] = value;
    this.move();
  }

  fire(name: string) {
    this.event = name;
    this.move();
  }

  /** Neither Airbnb view says which layer is under a finger through ui-lottie, so layerName is ignored. */
  tap() {
    this.interact((i) => i.type === 'Click');
  }

  private interact(matches: (interaction: Json) => boolean) {
    for (const interaction of (this.machine?.interactions ?? []).filter(matches)) {
      for (const action of interaction.actions) {
        this.act(action);
        this.move();
      }
    }
  }

  /**
   * Goes from state to state until no transition fits, and then plays the one it is in.
   * An event that nothing has used yet waits, because its transition can need an input too.
   */
  private move(to?: string) {
    // An action can't start a second round. What it changes counts when the actions of the state are done.
    if (this.moving || (!this.state && !to)) {
      return;
    }
    this.moving = true;
    this.skipGlobal = false;
    let entered = 0;
    try {
      for (let next = to ?? this.nextState(); next && entered < MAX_STEPS; next = this.nextState()) {
        this.enter(next);
        entered++;
      }
    } finally {
      this.moving = false;
    }
    if (entered === MAX_STEPS) {
      console.warn(`The state machine goes round in a circle, stopped in "${this.state.name}"`);
    }
    if (entered) {
      this.finished = false;
      if (this.stale) {
        this.render();
      } else {
        this.playState();
      }
    }
  }

  private nextState(): string | undefined {
    if (this.state.final) {
      return undefined;
    }
    const find = (state: Json) => state.transitions.find((t: Json) => (t.guards ?? []).every((g: Json) => this.passes(g)));
    const global = !this.skipGlobal && this.machine.states.find((s: Json) => s.type === 'GlobalState');
    const next = global && global !== this.state && find(global);
    if (next && next.toState !== this.state.name) {
      return next.toState;
    }
    // The global state never enters the current state again, but the event is used up.
    if (next?.guards?.some((g: Json) => g.type === 'Event')) {
      this.event = undefined;
    }
    this.skipGlobal = true;
    return find(this.state)?.toState;
  }

  private passes(guard: Json): boolean {
    if (guard.type === 'Event') {
      return this.event !== undefined && guard.inputName === this.event;
    }
    const left = this.inputs[guard.inputName];
    const right = this.resolve(guard.compareTo);
    switch (guard.conditionType) {
      case 'Equal':
        return left === right;
      case 'NotEqual':
        return left !== right;
      case 'GreaterThan':
        return left > right;
      case 'GreaterThanOrEqual':
        return left >= right;
      case 'LessThan':
        return left < right;
      case 'LessThanOrEqual':
        return left <= right;
      default:
        return false;
    }
  }

  /** "$name" stands for the value of that input. */
  private resolve(value: Json): Json {
    return typeof value === 'string' && value[0] === '$' && value.slice(1) in this.inputs ? this.inputs[value.slice(1)] : value;
  }

  private enter(name: string) {
    const next = this.machine.states.find((s: Json) => s.name === name);
    this.state?.exitActions?.forEach((a: Json) => this.act(a));
    this.event = undefined;
    this.state = next;
    if (next.animation !== this.animationId && this.file.hasAnimation(next.animation)) {
      this.themeId = undefined;
      this.open(next.animation);
      this.stale = true;
    }
    this.paint(next.backgroundColor ?? this.file.meta(this.animationId).background);
    next.entryActions?.forEach((a: Json) => this.act(a));
  }

  /**
   * Plays the current state, from its start or from where the view was.
   * A Tweened transition jumps, because Airbnb can't blend two frames of an animation.
   */
  private playState(at?: number) {
    const { state, view } = this;
    if (state.type !== 'PlaybackState' || !view.nativeView) {
      return;
    }
    const [from, to] = this.animation.range(state.segment);
    const start = at ?? (this.finished ? to : from);
    const play = ++this.plays;
    view.completionBlock = undefined;
    view.loop = !!state.loop;
    view.speed = state.speed ?? 1;
    if (!state.autoplay || this.finished) {
      view.cancelAnimation();
      if (__ANDROID__) {
        view.nativeView.setMinAndMaxProgress(from, to);
      }
      seek(view, start);
      return;
    }
    view.completionBlock = (ended) => {
      if (ended && isAtEnd(view) && !state.loop && !this.finished && play === this.plays) {
        this.finished = true;
        setTimeout(safely(() => this.finished && this.state === state && this.interact((i) => i.type === 'OnComplete' && i.stateName === state.name)));
      }
    };
    // iOS plays on from where it is, and stops when it is moved. Android starts at the beginning, and can be moved while it plays.
    if (__APPLE__) {
      seek(view, start);
      // lottie-ios comes back for the part that it skipped, which is right only for a loop.
      view.playAnimationFromProgressToProgress(state.loop ? from : start, to);
    } else {
      view.playAnimationFromProgressToProgress(from, to);
      seek(view, start);
    }
  }

  private act(action: Json) {
    if (/^(Fire|SetNumeric|SetString|SetBoolean)$/.test(action.type)) {
      this.skipGlobal = false;
    }
    switch (action.type) {
      case 'Fire':
        this.event = action.inputName;
        break;
      case 'SetNumeric':
      case 'SetString':
      case 'SetBoolean':
        this.inputs[action.inputName] = this.resolve(action.value);
        break;
      case 'SetTheme': {
        const id = this.resolve(action.value);
        if (this.file.hasTheme(id)) {
          this.setTheme(id);
        }
        break;
      }
      case 'FireCustomEvent':
        this.onCustomEvent?.(action.value);
        break;
    }
  }
}

/** For code that runs later, where the app can't catch an error and would close. */
function safely(run: () => void): () => void {
  return () => {
    try {
      run();
    } catch (e) {
      console.error(e);
    }
  };
}

function progressOf(view: LottieView): number {
  return (__APPLE__ ? view.nativeView?.realtimeAnimationProgress : view.nativeView?.getProgress()) ?? 0;
}

/** Android reports an end too when the animation is replaced or the view goes away. */
function isAtEnd({ nativeView }: LottieView): boolean {
  return __APPLE__ || nativeView?.getFrame() >= Math.floor(nativeView?.getMaxFrame());
}

function seek({ nativeView }: LottieView, progress: number) {
  if (__APPLE__ && nativeView) {
    nativeView.currentProgress = progress;
  } else {
    nativeView?.setProgress(progress);
  }
}

// Files. The systems unzip and encode much faster than JavaScript does, above all on iOS.

function zipEntriesAndroid(filePath: string): Map<string, () => Bytes> {
  const open = <T>(use: (zip: java.util.zip.ZipFile) => T): T => {
    const zip = new java.util.zip.ZipFile(filePath);
    try {
      return use(zip);
    } finally {
      zip.close();
    }
  };
  return open((zip) => {
    const entries = new Map<string, () => Bytes>();
    for (const all = zip.entries(); all.hasMoreElements(); ) {
      const name = all.nextElement().getName();
      entries.set(name, () =>
        open((again) => {
          const entry = again.getEntry(name);
          const bytes = Array.create('byte', entry.getSize());
          new java.io.DataInputStream(again.getInputStream(entry)).readFully(bytes);
          return bytes;
        })
      );
    }
    return entries;
  });
}

/** iOS can unpack the parts of a zip file, but not find them. The list of them is at the end of the file. */
function zipEntriesIos(filePath: string): Map<string, () => Bytes> {
  const data = NSData.dataWithContentsOfFile(filePath);
  if (!data) {
    throw new Error(`Can't read ${filePath}`);
  }
  const view = new DataView(interop.bufferFromData(data));
  const short = (at: number) => view.getUint16(at, true);
  const long = (at: number) => view.getUint32(at, true);
  let end = view.byteLength - 22;
  while (end >= 0 && long(end) !== 0x06054b50) {
    end--;
  }
  if (end < 0) {
    throw new Error(`${filePath} is not a zip file`);
  }
  const entries = new Map<string, () => Bytes>();
  let at = long(end + 16);
  for (let left = short(end + 10); left > 0; left--) {
    const [method, size, nameLength, start] = [short(at + 10), long(at + 20), short(at + 28), long(at + 42)];
    entries.set(toText(data.subdataWithRange({ location: at + 46, length: nameLength })), () => {
      const packed = data.subdataWithRange({ location: start + 30 + short(start + 26) + short(start + 28), length: size });
      return method === 0 ? packed : packed.decompressedDataUsingAlgorithmError(NSDataCompressionAlgorithm.Zlib);
    });
    at += 46 + nameLength + short(at + 30) + short(at + 32);
  }
  return entries;
}

function toText(bytes: Bytes): string {
  return __APPLE__ ? `${NSString.alloc().initWithDataEncoding(bytes, NSUTF8StringEncoding)}` : `${new java.lang.String(bytes, 'UTF-8')}`;
}

function toBase64(bytes: Bytes): string {
  return __APPLE__ ? bytes.base64EncodedStringWithOptions(0) : android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
}

/** What the system calls each font. The key has the .lottie file in it, because two of them can use the same font name. */
const systemFonts: Record<string, string> = {};

/** Makes a font known. The result is what the system calls it: on iOS the name inside the font, on Android the path of a copy. */
function installFont(key: string, read: () => Bytes): string | undefined {
  if (!systemFonts[key]) {
    if (__APPLE__) {
      const font = CGFontCreateWithDataProvider(CGDataProviderCreateWithCFData(read()));
      if (font) {
        CTFontManagerRegisterGraphicsFont(font, null);
        systemFonts[key] = `${CGFontCopyPostScriptName(font)}`;
      }
    } else {
      // Not named after the font: the name comes from the file, and could point to another folder.
      const copy = File.fromPath(path.join(knownFolders.temp().path, `dotlottie-font-${Object.keys(systemFonts).length}`));
      copy.writeSync(read());
      systemFonts[key] = copy.path;
    }
  }
  return systemFonts[key];
}

let fontDelegate: any;

/** Android asks for each font of a text. Without an answer lottie-android looks for a file in the app, and throws while it draws. */
function useFonts({ nativeView }: LottieView) {
  if (__ANDROID__ && nativeView) {
    const { Typeface } = android.graphics;
    fontDelegate ??= new ((com as any).airbnb.lottie.FontAssetDelegate.extend({
      fetchFont: (family: string) => (Object.values(systemFonts).includes(family) ? Typeface.createFromFile(family) : Typeface.DEFAULT)
    }))();
    nativeView.setFontAssetDelegate(fontDelegate);
  }
}

/** For a plain Lottie JSON file: writes the defaults of its slots into it. */
export function resolveSlots(text: string): string {
  return new LiteAnimation(text).json();
}
