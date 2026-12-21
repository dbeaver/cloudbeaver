/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';

import type { UserDataService } from '@cloudbeaver/core-authentication';

import type { ProjectInfoResource } from '../../ProjectInfoResource.js';
import type { ActiveProjectInputs } from '../domain/ActiveProjectSelection.js';
import type { ProjectDirectoryBootstrap } from './ProjectDirectoryBootstrap.js';

export interface IProjectsUserSettings {
  activeProjectIds: string[];
}

export function readProjectSelectionSettings(userData: UserDataService): IProjectsUserSettings {
  return userData.getUserData<IProjectsUserSettings>(
    'projects-settings',
    () => ({ activeProjectIds: [] }),
    data => Array.isArray(data.activeProjectIds),
  );
}

export function bindActiveProjectInputs(
  info: ProjectInfoResource,
  userData: UserDataService,
  directory: ProjectDirectoryBootstrap,
): Context.Service.Shape<typeof ActiveProjectInputs> {
  return {
    readSavedIds: () => readProjectSelectionSettings(userData).activeProjectIds,
    writeSavedIds: ids => {
      readProjectSelectionSettings(userData).activeProjectIds = ids;
    },
    availableIds: () => directory.snapshot?.projects.map(project => project.id) ?? [],
    captureSelection: (selected, removed) => directory.captureSelection(selected, removed),
    markOutdated: ids => info.markOutdated(ids),
  };
}
