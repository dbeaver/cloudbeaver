/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { type Hotkey, s, useHotkeys, useS } from '@cloudbeaver/core-blocks';
import { EventContext, EventStopPropagationFlag } from '@cloudbeaver/core-events';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import type { IActionItem } from '../Action/IActionItem.js';
import { getCommonAndOSSpecificKeys } from '../Action/KeyBinding/getCommonAndOSSpecificKeys.js';
import type { IActionItemReader } from '../Action/resolveActionItem.js';
import styles from './CaptureView.module.css';
import { CaptureViewContext } from './CaptureViewContext.js';
import type { IView } from './IView.js';
import { parseHotkey } from './parseHotkey.js';
import { useActiveViewWith, type ViewFocus } from './useActiveViewWith.js';
import { useViewContext } from './useViewContext.js';

export interface ICaptureViewProps {
  view: IView<any>;
  className?: string;
}

interface ICaptureContentProps extends ICaptureViewProps {
  actions: IActionItemReader;
  focus: ViewFocus;
}

export const CaptureViewContent = observer<React.PropsWithChildren<ICaptureContentProps>>(function CaptureViewContent(props) {
  const { view, children, className, actions, focus } = props;
  const parentContext = useContext(CaptureViewContext);
  const viewContext = useViewContext(view, parentContext);
  const activeView = useActiveViewWith(view, focus);
  const style = useS(styles);

  const allActionItems = view.actions.map(action => actions.getAction(viewContext, action)).filter(Boolean) as IActionItem[];
  const enabledActionItems = allActionItems.filter(action => action?.binding && !action.isDisabled()).filter(Boolean) as IActionItem[];

  const bindingKeys = allActionItems.map(item => ({ item, keys: getCommonAndOSSpecificKeys(item.binding?.binding) }));
  const allKeys = bindingKeys.flatMap(({ keys }) => keys);

  const divRef = useHotkeys<HTMLDivElement>(
    allKeys,
    (event, handler) => {
      /**
       * isTrusted - to prevent double handling of the event
       * EventContext.has - to prevent handling the event if it was already handled by a child view
       */
      if (!event.isTrusted || EventContext.has(event, EventStopPropagationFlag)) {
        return;
      }

      const action = findEnabledBinding(enabledActionItems, handler);

      if (!action && !hasLiveBinding(bindingKeys, handler.hotkey)) {
        return;
      }

      EventContext.set(event, EventStopPropagationFlag);
      action?.activate(true);
    },
    {
      enabled: allKeys.length > 0,
      useKey: true,
      enableOnFormTags: ['INPUT', 'SELECT', 'TEXTAREA', 'textbox'],
      preventDefault(event, handler) {
        // Don't prevent default if event was already handled by a child view
        if (EventContext.has(event, EventStopPropagationFlag)) {
          return false;
        }

        const action = findEnabledBinding(enabledActionItems, handler);

        return action?.binding?.binding.preventDefault === true;
      },
      enableOnContentEditable: true,
    },
  );

  return (
    <CaptureViewContext.Provider value={viewContext}>
      <div ref={divRef} className={s(style, { container: true }, className)} tabIndex={0} onFocus={activeView.focusView} onBlur={activeView.blurView}>
        {children}
      </div>
    </CaptureViewContext.Provider>
  );
});

function findEnabledBinding(items: readonly IActionItem[], hotkey: Hotkey): IActionItem | undefined {
  return items.find(
    item =>
      item.isKeyBindingCurrent?.() !== false &&
      getCommonAndOSSpecificKeys(item.binding?.binding).some(key => isObjectsEqual(parseHotkey(key), hotkey)),
  );
}

function hasLiveBinding(bindings: ReadonlyArray<{ item: IActionItem; keys: readonly string[] }>, hotkey: string): boolean {
  return bindings.some(
    ({ item, keys }) =>
      item.isKeyBindingCurrent?.() !== false &&
      keys.some(key =>
        key
          .toLowerCase()
          .split(',')
          .some(part => part.trim() === hotkey),
      ),
  );
}
