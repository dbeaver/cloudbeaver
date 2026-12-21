/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type PropsWithChildren, type ReactElement, useContext } from 'react';

import { CaptureViewBindingsContext } from './CaptureViewBindings.js';
import { CaptureViewContent, type ICaptureViewProps } from './CaptureViewContent.js';

export type { ICaptureViewProps } from './CaptureViewContent.js';

export function CaptureView(props: PropsWithChildren<ICaptureViewProps>): ReactElement {
  const bindings = useContext(CaptureViewBindingsContext);

  if (!bindings) {
    throw new Error('View capture is unavailable');
  }

  return <CaptureViewContent {...props} actions={bindings.actions} focus={bindings.focus} />;
}
