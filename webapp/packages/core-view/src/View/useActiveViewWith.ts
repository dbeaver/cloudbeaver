/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useMemo } from 'react';

import type { ActiveViewOwner } from './ActiveViewOwner.js';
import type { IView } from './IView.js';

export type ViewFocus = Pick<ReturnType<typeof ActiveViewOwner.unscoped>, 'setPrimaryView' | 'blur' | 'addActiveView' | 'removeActiveVew'>;

export interface IViewController {
  focusView: () => void;
  blurView: () => void;
}

export function useActiveViewWith<T>(view: IView<T>, focus: ViewFocus): IViewController {
  useLayoutEffect(() => {
    focus.addActiveView(view);
    return () => focus.removeActiveVew(view);
  }, [focus, view]);

  return useMemo(() => ({ focusView: () => focus.setPrimaryView(view), blurView: () => focus.blur(view) }), [focus, view]);
}
