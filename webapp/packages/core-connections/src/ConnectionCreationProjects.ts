/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ProjectInfo } from '@cloudbeaver/core-projects';

type CompareProjects = (a: ProjectInfo, b: ProjectInfo) => number;

export class ConnectionCreationProjectInputs extends Context.Service<
  ConnectionCreationProjectInputs,
  { readonly readActiveProjects: Effect.Effect<readonly ProjectInfo[]>; readonly compare: CompareProjects }
>()('cloudbeaver/ConnectionCreationProjectInputs') {}

export function selectConnectionCreationProjects(projects: readonly ProjectInfo[], compare: CompareProjects): ProjectInfo[] {
  return projects.filter(project => project.canEditDataSources).sort(compare);
}

export class ConnectionCreationProjects extends Context.Service<ConnectionCreationProjects>()('cloudbeaver/ConnectionCreationProjects', {
  make: Effect.gen(function* makeConnectionCreationProjects() {
    const { readActiveProjects, compare } = yield* ConnectionCreationProjectInputs;

    return { read: Effect.map(readActiveProjects, projects => selectConnectionCreationProjects(projects, compare)) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
