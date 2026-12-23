import { Application } from '@nativescript/core';

/** Reads an option given at launch: `-name value` on iOS, `--es name value` on Android. */
export function launchOption(name: string): string | null {
  if (__APPLE__) {
    return NSUserDefaults.standardUserDefaults.stringForKey(name);
  }
  const activity = Application.android.startActivity || Application.android.foregroundActivity;
  return activity?.getIntent()?.getStringExtra(name) ?? null;
}

/** One line that scripts/check.mjs reads to know what is on the screen and where. */
export function report(data: object) {
  console.log('PLAYGROUND ' + JSON.stringify(data) + ' END');
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
