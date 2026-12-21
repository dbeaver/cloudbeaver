/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';

export type ProjectChoice = Pick<ProjectInfo, 'id' | 'global'>;

interface IActiveProjectsContext {
  activeProjects: readonly ProjectChoice[];
  setActiveProjects(projects: readonly ProjectChoice[]): void;
}

export function activeProjectsContext(): IActiveProjectsContext {
  return {
    activeProjects: [],
    setActiveProjects(projects) {
      this.activeProjects = projects;
    },
  };
}
