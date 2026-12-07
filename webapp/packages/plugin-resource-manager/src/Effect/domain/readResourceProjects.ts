/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { RmProject } from '@cloudbeaver/core-sdk';
import { GetResourceProjectListGraphQLGroup } from '@cloudbeaver/core-sdk/effect/resource-manager';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export type Project = Omit<RmProject, 'creator' | 'createTime' | 'canEditConnection' | 'canEditResource'>;

export const readResourceProjects = GraphQLClient.make(GetResourceProjectListGraphQLGroup).pipe(
  Effect.flatMap(client => client.getResourceProjectList()),
  Effect.map(({ projects }): Project[] =>
    projects.map(project => ({
      ...project,
      description: project.description ?? undefined,
      projectPermissions: [...project.projectPermissions],
      resourceTypes: project.resourceTypes.map(type => ({
        ...type,
        icon: type.icon ?? undefined,
        rootFolder: type.rootFolder ?? undefined,
        fileExtensions: [...type.fileExtensions],
      })),
    })),
  ),
);
