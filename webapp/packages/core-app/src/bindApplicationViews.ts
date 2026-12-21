/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { acquireCaptureViewBindings, CaptureViewBindingsContext } from '@cloudbeaver/core-view';

export function bindApplicationViews(registration: ApplicationRegistration): {
  Provider: typeof CaptureViewBindingsContext.Provider;
  value: ReturnType<typeof acquireCaptureViewBindings>;
} {
  return {
    Provider: CaptureViewBindingsContext.Provider,
    value: acquireCaptureViewBindings(registration),
  };
}
