/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom } from 'effect/reactivity';

import type { NavigatorDefaultsState } from './NavigatorDefaultsState.js';

export const navigatorDefaultsState = Atom.make<NavigatorDefaultsState | null>(null).pipe(Atom.keepAlive);
