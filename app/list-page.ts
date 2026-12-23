import { EventData, Frame, Label, Page, StackLayout } from '@nativescript/core';
import { launchOption } from './autopilot';
import { cases } from './cases';

let started = false;

export function onLoaded(args: EventData) {
  const list = (args.object as Page).getViewById<StackLayout>('list');
  if (!list.getChildrenCount()) {
    let group = '';
    cases.forEach((c, index) => {
      if (c.group !== group) {
        group = c.group;
        list.addChild(label(group, 'group'));
      }
      const row = label(c.title, 'row');
      row.on('tap', () => open(index));
      list.addChild(row);
    });
  }
  if (!started && launchOption('autopilot')) {
    started = true;
    setTimeout(() => open(0, true), 300);
  }
}

function open(index: number, autopilot = false) {
  Frame.topmost().navigate({ moduleName: 'case-page', context: { index, autopilot }, animated: !autopilot });
}

function label(text: string, className: string) {
  const l = new Label();
  l.text = text;
  l.className = className;
  l.textWrap = true;
  return l;
}
