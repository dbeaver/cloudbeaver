/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { IView } from './IView.js';
import { type IViewController, useActiveViewWith } from './useActiveViewWith.js';
import { CaptureViewBindingsContext } from './CaptureViewBindings.js';

export function useActiveView<T>(view: IView<T>): IViewController {
  const bindings = useContext(CaptureViewBindingsContext);

  if (!bindings) {
    throw new Error('View focus is unavailable');
  }

  return useActiveViewWith(view, bindings.focus);
}
