/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { NavigationChanges } from '../domain/NavigationChanges.js';
import type { NavigationState } from '../state/createNavigationState.js';
import { navigationCommandInvalidations } from '../state/navigationCommandInvalidations.js';

export function navigationChangesLayer(state: NavigationState) {
  return NavigationChanges.layer(impact => state.invalidateMany(navigationCommandInvalidations(impact)));
}
