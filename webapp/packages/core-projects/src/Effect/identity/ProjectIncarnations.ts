/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { uuid } from '@cloudbeaver/core-utils';
import { Context, Effect, Layer } from 'effect';

import { ProjectIdentityInvalid, ProjectIdentityUnavailable } from './errors/ProjectIdentityError.js';
import { sameProjectRef, type ProjectRef, type ProjectRetirement } from './ProjectRef.js';

export class ProjectIncarnations extends Context.Service<ProjectIncarnations>()('cloudbeaver/ProjectIncarnations', {
  make: (sessionIncarnation: string) =>
    Effect.gen(function* makeProjectIncarnations() {
      if (!sessionIncarnation) {
        return yield* Effect.fail(new ProjectIdentityInvalid({ field: 'sessionIncarnation' }));
      }

      const projects = new Map<string, ProjectRef>();
      let active = true;
      let revision = 0;

      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          active = false;
          revision++;
          projects.clear();
        }),
      );

      const lookup = (projectId: string) => (active ? projects.get(projectId) : undefined);
      const isCurrent = (project: ProjectRef): boolean => {
        const current = lookup(project.projectId);
        return current !== undefined && sameProjectRef(current, project);
      };

      const unavailable = (projectId: string, project?: ProjectRef) => {
        let reason: ProjectIdentityUnavailable['reason'] = 'NotAuthorized';

        if (!active) {
          reason = 'SessionClosed';
        } else if (project && project.sessionIncarnation !== sessionIncarnation) {
          reason = 'ForeignSession';
        } else if (project) {
          reason = 'Retired';
        }

        return new ProjectIdentityUnavailable({ sessionIncarnation, projectId, reason });
      };

      const create = (projectId: string): ProjectRef => {
        const project = Object.freeze({ sessionIncarnation, projectId, projectIncarnation: uuid() });
        projects.set(projectId, project);
        revision++;

        return project;
      };

      return {
        sessionIncarnation,
        get revision() {
          return revision;
        },
        lookup,
        isCurrent,
        requireCurrent: (project: ProjectRef) =>
          Effect.suspend(() =>
            isCurrent(project) ? Effect.succeed(projects.get(project.projectId)!) : Effect.fail(unavailable(project.projectId, project)),
          ),
        resolve: (projectId: string) =>
          Effect.suspend(() => {
            const project = lookup(projectId);
            return project ? Effect.succeed(project) : Effect.fail(unavailable(projectId));
          }),
        authorize: (projectId: string) =>
          Effect.gen(function* authorizeProject() {
            if (!projectId) {
              return yield* Effect.fail(new ProjectIdentityInvalid({ field: 'projectId' }));
            }

            if (!active) {
              return yield* Effect.fail(unavailable(projectId));
            }

            return projects.get(projectId) ?? create(projectId);
          }),
        retire: (project: ProjectRef, reason: Exclude<ProjectRetirement['reason'], 'Replaced'>) =>
          Effect.suspend(() => {
            if (!isCurrent(project)) {
              return Effect.fail(unavailable(project.projectId, project));
            }

            const current = projects.get(project.projectId)!;
            projects.delete(project.projectId);
            revision++;

            return Effect.succeed(Object.freeze({ project: current, reason }) satisfies ProjectRetirement);
          }),
        replace: (project: ProjectRef) =>
          Effect.suspend(() => {
            if (!isCurrent(project)) {
              return Effect.fail(unavailable(project.projectId, project));
            }

            const retired: ProjectRetirement = Object.freeze({ project: projects.get(project.projectId)!, reason: 'Replaced' });

            return Effect.succeed(Object.freeze({ current: create(project.projectId), retired }));
          }),
      };
    }),
}) {
  static layer(sessionIncarnation: string) {
    return Layer.effect(this, this.make(sessionIncarnation));
  }
}
