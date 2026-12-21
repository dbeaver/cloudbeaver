/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Effect } from 'effect';
import { computed, makeObservable } from 'mobx';

import { UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import type { IExecutor, ISyncExecutor } from '@cloudbeaver/core-executor';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import { bindActiveProjectInputs, type IProjectsUserSettings, readProjectSelectionSettings } from './Effect/compatibility/bindActiveProjectInputs.js';
import { ProjectDirectoryBootstrap } from './Effect/compatibility/ProjectDirectoryBootstrap.js';
import { ActiveProjectSelection, type IActiveProjectData } from './Effect/domain/ActiveProjectSelection.js';
import { type ProjectInfo, ProjectInfoResource } from './ProjectInfoResource.js';
import type { ProjectChoice } from './activeProjectsContext.js';

@injectable(() => [ServerConfigResource, ProjectInfoResource, UserInfoResource, UserDataService, ProjectDirectoryBootstrap])
export class ProjectsService {
  get userProject(): ProjectInfo | undefined {
    let project: ProjectInfo | undefined;

    if (this.userInfoResource.data) {
      project = this.projectInfoResource.getUserProject(this.userInfoResource.data.userId);
    }

    return project;
  }

  get activeProjects(): ProjectInfo[] {
    return Effect.runSync(this.readActiveProjects);
  }

  get defaultProject(): ProjectInfo | undefined {
    let project = this.userProject;

    if ((!project || this.activeProjectIds.length > 0) && this.activeProjects.length > 0) {
      project = this.activeProjects[0];
    }

    return project;
  }

  get activeProjectIds(): string[] {
    return this.serverConfigResource.distributed ? this.selection.readSavedIds() : [];
  }

  get userProjectsSettings(): IProjectsUserSettings {
    return readProjectSelectionSettings(this.userDataService);
  }

  readonly onActiveProjectChange: IExecutor<IActiveProjectData>;
  readonly getActiveProjectTask: ISyncExecutor<readonly ProjectChoice[]>;
  readonly readActiveProjects: Effect.Effect<ProjectInfo[]>;
  readonly selection: Context.Service.Shape<typeof ActiveProjectSelection>;

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly directory: ProjectDirectoryBootstrap,
    selection?: Context.Service.Shape<typeof ActiveProjectSelection>,
  ) {
    this.selection = selection ?? ActiveProjectSelection.unscoped(bindActiveProjectInputs(projectInfoResource, userDataService, directory));

    this.onActiveProjectChange = this.selection.onActiveProjectChange;
    this.getActiveProjectTask = this.selection.getActiveProjectTask;
    this.readActiveProjects = Effect.sync(() => [...this.selection.resolve(this.projectInfoResource.values, this.activeProjectIds)]);

    makeObservable(this, {
      userProject: computed,
      defaultProject: computed,
      activeProjects: computed<ProjectInfo[]>({
        equals: isArraysEqual,
      }),
    });
  }

  setActiveProjects(projects: ProjectInfo[]): Promise<boolean> {
    return Effect.runPromise(this.selection.setActiveProjects(projects.map(project => project.id)));
  }

  registerDefaultProjects(readDefaults: (projects: readonly ProjectChoice[]) => readonly ProjectChoice[]): void {
    Effect.runSync(this.selection.registerDefaultProjects(readDefaults));
    this.selection.onSelectionCommitted.execute();
  }

  subscribeActiveProjects(listener: () => void): () => void {
    const sources = [this.selection.onSelectionCommitted, this.projectInfoResource.onDataUpdate, this.serverConfigResource.onDisplayChange];

    for (const source of sources) {
      source.addHandler(listener);
    }

    return () => {
      for (const source of sources) {
        source.removeHandler(listener);
      }
    };
  }

  async load(): Promise<void> {
    await this.captureInventory().run();
  }

  captureInventory(): ReturnType<ProjectDirectoryBootstrap['captureInventory']> {
    return this.directory.captureInventory();
  }
}
