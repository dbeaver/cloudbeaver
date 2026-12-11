/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { inject } from '@cloudbeaver/core-di';
import { TeamsResource } from './TeamsResource.js';

export class TeamsManagerService {
  readonly teamsResource = inject(TeamsResource);
}
