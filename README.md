# dotLottie in ui-lottie: a playground

A NativeScript app that plays the same [dotLottie](https://dotlottie.io) files side by side in three views, to see what [`@nativescript-community/ui-lottie`](https://github.com/nativescript-community/ui-lottie) supports and what is missing:

- **ui-lottie**: the plugin as published, 6.1.0.
- **JS layer**: the same plugin, with [a script](app/dotlottie-lite.ts) in front that turns the file into plain Lottie JSON. The renderer is the same.
- **LottieFiles**: the official players, through [`nativescript-dotlottie`](https://github.com/hamdiwanis/nativescript-dotlottie) 0.2.0.

<!-- totals -->
| | iOS | Android |
| --- | --- | --- |
| ui-lottie 6.1.0 as it is | 5 of 36 | 6 of 36 |
| ui-lottie with the JS layer | 35 of 36 | 35 of 36 |
| LottieFiles player (nativescript-dotlottie 0.2.0) | 32 of 36 | 33 of 36 |
<!-- /totals -->

On its own, ui-lottie plays Lottie JSON and simple v1 files. v2 files stay blank on iOS, files with themes or a state machine stay blank on both platforms, and a file that brings its own font crashes the app on Android. Nearly all of that can be fixed without touching the renderer.

## Results

Tested on 23 December 2026 on an iPhone 18 Pro simulator (iOS 27.2) and an Android 15 emulator. Every test file draws a coloured box, and [scripts/check.mjs](scripts/check.mjs) reads the colour from screenshots.

<!-- results -->
### The file

| Case | Expected | ui-lottie iOS | ui-lottie Android | JS layer iOS | JS layer Android | LottieFiles iOS | LottieFiles Android |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Plain Lottie JSON**<br>The baseline: no .lottie container. | Red box | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **v1 file**<br>One animation in animations/. | Red box | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **v2 file**<br>One animation in a/. | Red box | ❌ blank | ✅ | ✅ | ✅ | ✅ | ✅ |
| **v1 file from an absolute path**<br>The way a downloaded file is opened. | Red box | ✅ | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **v1 file with three animations**<br>Red, blue, green. The first one is the default. | Red box | ✅ | ❌ shows green | ✅ | ✅ | ✅ | ✅ |
| **v2 file with three animations**<br>Red, blue, green. The first one is the default. | Red box | ❌ blank | ❌ shows green | ✅ | ✅ | ✅ | ✅ |
| **Initial animation**<br>manifest.initial.animation picks the blue one. | Blue box | ❌ blank | ❌ shows green | ✅ | ✅ | ✅ | ✅ |
| **Choose an animation by ID**<br>Switch to the animation called "green". | Red box, then green box | ❌ blank | ❌ shows green | ✅ | ✅ | ✅ | ✅ |
| **Image in a v1 file**<br>A PNG in images/. | Red image | ❌ image missing | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Image in a v2 file**<br>A PNG in i/. | Red image | ❌ blank | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Font in a v2 file**<br>The letter A in a font from f/, where A is a solid square. | Red square | ❌ blank | 💥 app crash | ✅ | ✅ | ✅ | ✅ |
| **Background colour**<br>manifest background: blue, as the number the spec asks for. | Red box on blue | ❌ blank | ❌ no background | ✅ | ✅ | ❌ blank | ❌ blank |
| **v1 playback settings**<br>The manifest says play once, backwards, so it ends on red. | Ends on red | ❌ shows green | ❌ shows green | ❌ shows green | ❌ shows green | ❌ shows green | ❌ shows green |

### Themes

| Case | Expected | ui-lottie iOS | ui-lottie Android | JS layer iOS | JS layer Android | LottieFiles iOS | LottieFiles Android |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **File that contains themes**<br>Two themes in the file, none applied. | Red box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Initial theme**<br>manifest initialTheme is "green". | Green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Switch theme (Color rule)**<br>Apply the theme "blue" while playing. | Red box, then blue box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Scalar rule**<br>A theme with a Scalar rule, applied while playing. | Nothing (opacity 0), then red box (opacity 100) | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Position rule**<br>A theme with a Position rule, applied while playing. | Red bar on the left, then red bar on the right | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Vector rule**<br>A theme with a Vector rule, applied while playing. | Small red box, then full size red box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Gradient rule**<br>A theme with a Gradient rule, applied while playing. | Red box, then blue to green gradient | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Image rule**<br>A theme with a Image rule, applied while playing. | Red image, then blue image | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Text rule**<br>A theme with a Text rule, applied while playing. | Nothing (an empty letter), then blue square (the letter A) | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Animated Color rule**<br>A theme with a Animated Color rule, applied while playing. | Red box, then purple box (from keyframes) | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |

### Slots

| Case | Expected | ui-lottie iOS | ui-lottie Android | JS layer iOS | JS layer Android | LottieFiles iOS | LottieFiles Android |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Slot defaults**<br>The slot says green, the shape itself says red. The slot wins. | Green box | ❌ shows red | ❌ shows red | ✅ | ✅ | ✅ | ✅ |
| **Set a slot at runtime**<br>Set the colour slot "box" to blue from code. | Red box, then blue box | ❌ blank | ❌ shows red | ✅ | ✅ | ✅ | ✅ |
| **Recolour by keypath**<br>ui-lottie's own way to recolour: setColor on box|group|fill, in a plain JSON file. | Red box, then blue box | ✅ | ✅ | ✅ | ✅ | ❌ shows red | ❌ shows red |

### State machines

| Case | Expected | ui-lottie iOS | ui-lottie Android | JS layer iOS | JS layer Android | LottieFiles iOS | LottieFiles Android |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **File that contains a state machine**<br>The state machine is in the file but not started. | Red box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Initial state machine**<br>manifest.initial.stateMachine starts it. It opens in the state "blue". | Stays on blue | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Numeric input**<br>step = 1 shows blue, step = 2 shows green. | Blue box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Boolean and string inputs**<br>Needs ready = true and mode = "go". | Red box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Event input**<br>The event "next" moves it on. | Red box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Tap on a layer**<br>A Click interaction on the layer "box". | Red box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **On complete**<br>Plays red once, then moves to green by itself. | Ends on green | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Action: set theme**<br>Entering the next state applies a theme. | Red box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
| **Action: event to the app**<br>Entering the next state sends "paint" to the app, which paints the background blue. | Red box, then green box on blue | ❌ blank | ❌ blank | ✅ | ✅ | ❌ no event | ✅ |
| **Tweened transition**<br>Blends from red to green over 0.4 seconds. The check only sees the end state. | Red box, then green box | ❌ blank | ❌ blank | ✅ | ✅ | ✅ | ✅ |
<!-- /results -->

A few of these need a comment:

- In the JS layer, *Tap on a layer* reacts to a tap anywhere in the view, and *Tweened transition* jumps to the new state without the blend. Both pass because only the end state is checked.
- *Recolour by keypath* is a ui-lottie feature. The LottieFiles players have no keypaths.
- *Background colour*: the spec says it is a number, but the LottieFiles engine expects text and refuses the whole file.
- *Initial theme* and *Initial state machine*: the LottieFiles players ignore both settings. `nativescript-dotlottie` applies them itself.
- *Event to the app*: the LottieFiles player for iOS doesn't pass custom events on.
- *v1 playback settings* are optional in the v1 spec, and nobody follows them.

Audio, expressions, path rules, reverse and bounce modes, `.lot` files and real devices were not tested. The state machine cases cover the common inputs and actions, not all of them.

<details>
<summary>Screenshots</summary>

Each picture shows the last step of a case, in the same order: ui-lottie, JS layer, LottieFiles.

| iOS | Android |
| --- | --- |
| ![Every case on iOS](results/ios.png) | ![Every case on Android](results/android.png) |

Full size: [results/ios](results/ios), [results/android](results/android).

</details>

## Why ui-lottie fails

It wraps Airbnb's libraries: lottie-android 5.2.0 and [a fork of lottie-ios 4.4.1](https://github.com/farfromrefug/lottie-ios/tree/4.4.1).

- **v2 files are blank on iOS.** The library looks in `animations/` and `images/`. In v2 those folders are `a/` and `i/`.
- **Images are missing on iOS.** The fork keeps the animation and drops the images that came with it.
- **Android plays the wrong animation, or nothing.** The library ignores the manifest and reads every `.json` in the zip as an animation. The last one wins, even if it is a theme or a state machine.
- **Fonts crash on Android.** The library looks for the font in the app's `fonts/` folder and throws while drawing when it isn't there.
- **Absolute paths are blank on Android.** ui-lottie reads the zip as if it were JSON.

Themes, slots and state machines don't exist in either library, up to the latest versions (lottie-android 6.7.1, lottie-ios 4.6.1). Updating helps a bit: lottie-ios opens v2 files since 4.5.2. lottie-android still takes the last `.json`.

## What it would take

### Keep the renderer

Open the file in the plugin and give Airbnb's libraries plain JSON, like the JS layer does.

| Feature | How | Effort |
| --- | --- | --- |
| v2 files, absolute paths | Unzip, read the manifest, pick the right animation | Small |
| Choosing an animation | An `animationId` property | Small |
| Images | Put them in the JSON as base64 | Small |
| Fonts | Register the font on iOS, use a `FontAssetDelegate` on Android | Small |
| Background colour | Read it from the manifest | Small |
| Themes | A `themeId` property. Write each rule into the properties with its slot ID | Medium |
| Slots | `setSlot` methods on top of the same code | Small, after themes |
| State machines | An interpreter that plays parts of the animation by their markers | Large |
| Tap on a layer | lottie-ios can find the layer under a point. lottie-android has no public API for it | Large on Android |
| Tweened transitions | Neither library can blend two frames | Not possible |
| Expressions, audio | An expression engine and an audio player | Large, not tried |

Nothing changes for existing apps, except that files that were blank start to play. On Android, a file with several animations now shows the first one instead of the last.

The catch is speed. The native library has to parse the whole animation again for every theme or slot change. That is fine for switching to a dark theme, but not for a colour slider on a big file. The parsing also runs on the main thread, so a real version should load files in the background.

### Replace the renderer

Swap Airbnb's libraries for the LottieFiles players. That brings all of dotLottie, apart from the gaps listed above, and themes and slots change without parsing the animation again. But it breaks existing apps:

- `keyPathColors`, `setColor` and `setOpacity` have nothing to map to. The animation needs slots instead.
- `compositionLoaded`, `renderMode` and `contentMode` expose Airbnb types and go away, and so does code that uses the native view.
- Plain Lottie files are drawn by another engine (ThorVG), so every animation needs a second look.
- The app grows by about 4 MB per Android architecture and 3 MB on iOS, minus Airbnb's libraries.
- Android builds need the JitPack repository.

It would also mean building `nativescript-dotlottie` a second time.

### Use both

Keep ui-lottie for plain Lottie files and use `nativescript-dotlottie` where you need themes or state machines. They work side by side, as in this app. The cost is the size of both.

### Suggestion

Fix how ui-lottie opens files: v2, the right animation, images, fonts and the crash. That is the small part, and it breaks nothing. Themes and slots can come later on the same code. For state machines, use a player that already has them.

## Run it

You need the [NativeScript setup](https://docs.nativescript.org/setup/) for iOS or Android.

```bash
npm install
npx ns run ios       # or: npx ns run android
```

Open a case and use the button to run its action.

To run the checks yourself, install the app on a booted simulator or a connected emulator, then:

```bash
npm run check:ios       # or: npm run check:android
npm run report          # updates the tables and pictures in this README
```

There is no command to tap the screen on iOS. Run `npm run check:ios -- --only sm-tap --tapwait 20000` and tap the second and third box yourself.

The cases are in [app/cases.ts](app/cases.ts), and `npm run files` makes the test files.

## License

[Apache-2.0](LICENSE). Not affiliated with ui-lottie, Airbnb or LottieFiles.
