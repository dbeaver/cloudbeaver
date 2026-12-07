/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';

import { UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { Executor, ExecutorInterrupter, type IExecutor, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import type { ResourceKeyList } from '@cloudbeaver/core-resource';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import { activeProjectsContext } from './activeProjectsContext.js';
import { ProjectDirectoryBootstrap } from './Effect/compatibility/ProjectDirectoryBootstrap.js';
import { type ProjectInfo, ProjectInfoResource } from './ProjectInfoResource.js';

interface IActiveProjectData {
  projects: string[];
  type: 'before' | 'after';
}

interface IProjectsUserSettings {
  activeProjectIds: string[];
}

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
    let activeProjects: ProjectInfo[] = [];

    if (this.activeProjectIds.length > 0) {
      activeProjects = this.activeProjectIds.map(id => this.projectInfoResource.get(id)).filter(project => project !== undefined);
    }

    if (activeProjects.length === 0) {
      const contexts = this.getActiveProjectTask.execute();
      const projectsContext = contexts.getContext(activeProjectsContext);

      if (projectsContext.activeProjects.length > 0) {
        activeProjects = projectsContext.activeProjects;
      }
    }

    if (activeProjects.length === 0) {
      activeProjects = [...this.projectInfoResource.values];
    }

    return activeProjects;
  }

  get defaultProject(): ProjectInfo | undefined {
    let project = this.userProject;

    if ((!project || this.activeProjectIds.length > 0) && this.activeProjects.length > 0) {
      project = this.activeProjects[0];
    }

    return project;
  }

  get activeProjectIds(): string[] {
    if (!this.serverConfigResource.distributed) {
      return [];
    }

    return this.userProjectsSettings.activeProjectIds;
  }

  get userProjectsSettings(): IProjectsUserSettings {
    return this.userDataService.getUserData(
      'projects-settings',
      () => ({
        activeProjectIds: [],
      }),
      data => Array.isArray(data.activeProjectIds),
    );
  }

  readonly onActiveProjectChange: IExecutor<IActiveProjectData> = new Executor();
  readonly getActiveProjectTask: ISyncExecutor = new SyncExecutor();
  private readonly onSelectionCommitted: ISyncExecutor = new SyncExecutor();
  private selectionRevision = 0;

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly directory: ProjectDirectoryBootstrap,
  ) {
    makeObservable(this, {
      userProject: computed,
      defaultProject: computed,
      activeProjects: computed<ProjectInfo[]>({
        equals: isArraysEqual,
      }),
    });
  }

  attachSelectionRemoval(): () => void {
    let active = true;
    const onDelete = async (ids: ResourceKeyList<string>) => {
      if (!active) {
        return;
      }

      const selected = [...this.activeProjectIds];

      if (!ids.some(id => selected.includes(id))) {
        return;
      }

      const revision = this.selectionRevision;
      const isRemovalCurrent = this.projectInfoResource.captureSelectionRemoval(ids);
      const remaining = selected
        .filter(id => !ids.includes(id))
        .map(id => this.projectInfoResource.get(id))
        .filter(project => project !== undefined);

      await this.setActiveProjectsGuarded(
        remaining,
        () =>
          active &&
          this.selectionRevision === revision &&
          isArraysEqual(selected, this.activeProjectIds) &&
          isRemovalCurrent() &&
          remaining.every(project => this.projectInfoResource.get(project.id) !== undefined),
      );
    };

    this.projectInfoResource.onItemDelete.addHandler(onDelete);

    return () => {
      active = false;
      this.projectInfoResource.onItemDelete.removeHandler(onDelete);
    };
  }

  setActiveProjects(projects: ProjectInfo[]): Promise<boolean> {
    return this.setActiveProjectsGuarded(projects, () => true);
  }

  subscribeActiveProjects(listener: () => void): () => void {
    const sources = [this.onSelectionCommitted, this.projectInfoResource.onDataUpdate, this.serverConfigResource.onDisplayChange];

    for (const source of sources) {
      source.addHandler(listener);
    }

    return () => {
      for (const source of sources) {
        source.removeHandler(listener);
      }
    };
  }

  private async setActiveProjectsGuarded(projects: ProjectInfo[], isCurrent: () => boolean): Promise<boolean> {
    const ids = projects.map(project => project.id);

    if (isArraysEqual(ids, this.userProjectsSettings.activeProjectIds)) {
      return true;
    }

    const context = await this.onActiveProjectChange.execute({
      type: 'before',
      projects: ids,
    });

    if (ExecutorInterrupter.isInterrupted(context) || !isCurrent()) {
      return false;
    }

    ++this.selectionRevision;
    this.userProjectsSettings.activeProjectIds = ids;
    this.onSelectionCommitted.execute();

    this.projectInfoResource.markOutdated(ids);

    await this.onActiveProjectChange.execute({
      type: 'after',
      projects: ids,
    });

    return true;
  }

  async load(): Promise<void> {
    await this.captureInventory().run();
  }

  captureInventory(): ReturnType<ProjectDirectoryBootstrap['captureInventory']> {
    return this.directory.captureInventory();
  }
}
