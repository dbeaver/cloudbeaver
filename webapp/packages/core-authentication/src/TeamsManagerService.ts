/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { TeamsResource } from './TeamsResource.js';

export class TeamsManagerService {
  static readonly inject = [TeamsResource] as const;

  constructor(readonly teamsResource: TeamsResource) {}
}
