/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { RouterState } from '@cloudbeaver/core-routing';

import type { IAdministrationItemRoute } from './IAdministrationItemRoute.js';

export function resolveAdministrationItemRoute(state: RouterState, getDefaultItem: () => string | null): IAdministrationItemRoute {
  return {
    item: state.params['item'] || getDefaultItem(),
    sub: state.params['sub'] || null,
    param: state.params['param'] || null,
  };
}
