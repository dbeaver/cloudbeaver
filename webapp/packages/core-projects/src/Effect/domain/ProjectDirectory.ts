/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ProjectApi } from '../api/ProjectApi.js';
import { ProjectDirectoryInvalidId } from './errors/ProjectDirectoryInvalidId.js';
import { ProjectNotAccessible } from './errors/ProjectNotAccessible.js';

export { ProjectDirectoryInvalidId } from './errors/ProjectDirectoryInvalidId.js';
export { ProjectNotAccessible } from './errors/ProjectNotAccessible.js';

export class ProjectDirectory extends Context.Service<ProjectDirectory>()('cloudbeaver/ProjectDirectory', {
  make: Effect.gen(function* makeProjectDirectory() {
    const api = yield* ProjectApi;
    const readAllFresh = () => Effect.map(api.getProjectList(), result => result.projects);

    return {
      readAllFresh,
      readFresh: (projectId: string) =>
        Effect.gen(function* readProjectFresh() {
          if (!projectId) {
            return yield* new ProjectDirectoryInvalidId({ projectId });
          }

          const projects = yield* readAllFresh();
          const project = projects.find(project => project.id === projectId);

          return project ?? (yield* new ProjectNotAccessible({ projectId }));
        }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
