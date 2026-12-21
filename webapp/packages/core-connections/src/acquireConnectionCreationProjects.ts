/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect } from 'effect';

import { type ProjectInfo, projectInfoSortByName, type ProjectsService } from '@cloudbeaver/core-projects';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { ConnectionCreationProjectInputs, ConnectionCreationProjects } from './ConnectionCreationProjects.js';

export function acquireConnectionCreationProjects(registration: ApplicationRegistration, projects: ProjectsService): () => ProjectInfo[] {
  const inputs = Context.make(ConnectionCreationProjectInputs, {
    readActiveProjects: projects.readActiveProjects,
    compare: projectInfoSortByName,
  });

  const { read } = Context.get(registration.acquire(ConnectionCreationProjects.layer, inputs), ConnectionCreationProjects);

  return () => Effect.runSync(read);
}
