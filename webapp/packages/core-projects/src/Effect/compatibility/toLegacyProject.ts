/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectInfo as LegacyProjectInfo } from '@cloudbeaver/core-sdk';
import { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { Schema } from 'effect';

const legacyProject = Schema.Struct({
  id: Schema.String,
  shared: Schema.Boolean,
  global: Schema.Boolean,
  name: Schema.String,
  description: Schema.NullOr(Schema.String),
  canEditDataSources: Schema.Boolean,
  canViewDataSources: Schema.Boolean,
  canEditResources: Schema.Boolean,
  canViewResources: Schema.Boolean,
  resourceTypes: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      displayName: Schema.String,
      icon: Schema.NullOr(Schema.String),
      fileExtensions: Schema.Array(Schema.String),
      rootFolder: Schema.NullOr(Schema.String),
    }),
  ),
});

export function toLegacyProject(project: ProjectInfo): LegacyProjectInfo {
  const wire = Schema.encodeSync(ProjectInfo)(project);
  const validated = Schema.decodeUnknownSync(legacyProject)(wire);

  return {
    ...validated,
    description: validated.description ?? undefined,
    resourceTypes: validated.resourceTypes.map(type => ({
      ...type,
      icon: type.icon ?? undefined,
      rootFolder: type.rootFolder ?? undefined,
      fileExtensions: [...type.fileExtensions],
    })),
  };
}
