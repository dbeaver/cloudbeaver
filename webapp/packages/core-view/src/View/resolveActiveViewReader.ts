/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { acquireActiveViewObservation, type IActiveViewReader } from './ActiveViewObservation.js';
import { ViewService } from './ViewService.js';

export function resolveActiveViewReader(provider: IServiceProvider): IActiveViewReader {
  const [registration] = provider.getServices(ApplicationRegistration);

  return registration ? acquireActiveViewObservation(registration) : provider.getService(ViewService);
}
