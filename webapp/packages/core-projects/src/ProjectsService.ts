/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { computed, makeObservable } from 'mobx';

import { ActiveUser, UserDataRegistry, type UserDataService, type UserInfoResource } from '@cloudbeaver/core-authentication';
import { Executor, ExecutorInterrupter, type IExecutor, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedMapAllKey, resourceKeyList, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { DataSynchronization, type DataSynchronizationService, type ServerConfigResource, ServerConfiguration, ServerEventId } from '@cloudbeaver/core-root';
import { AppNavigation, type NavigationService } from '@cloudbeaver/core-ui';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import { activeProjectsContext } from './activeProjectsContext.js';
import { type IProjectInfoEvent, ProjectEvents, type ProjectInfoEventHandler } from './ProjectInfoEventHandler.js';
import { ProjectCatalog, type ProjectInfo, type ProjectInfoResource } from './ProjectInfoResource.js';

interface IActiveProjectData {
  projects: string[];
  type: 'before' | 'after';
}

interface IProjectsUserSettings {
  activeProjectIds: string[];
}

export class ProjectsService {
  static readonly acquire = Effect.gen(function* acquireActiveProjects() {
    const config = yield* ServerConfiguration;
    const projects = yield* ProjectCatalog;
    const user = yield* ActiveUser;
    const events = yield* ProjectEvents;
    const synchronization = yield* DataSynchronization;
    const appNavigation = yield* AppNavigation;
    const userDataRegistry = yield* UserDataRegistry;
    const scope = yield* Effect.scope;

    // Keep navigation and the project listeners lazy, as they are accessed during bootstrap.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeProjectsService() {
          const userData = yield* userDataRegistry.service;
          const navigation = yield* appNavigation.service;

          return new ProjectsService(
            config,
            projects,
            user,
            userData,
            events,
            { requestSynchronization: (label, message) => Effect.runSync(synchronization.request(label, message)) },
            navigation,
          );
        }),
        service => Effect.sync(() => service.releaseListeners()),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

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
      activeProjects = this.projectInfoResource.get(resourceKeyList(this.activeProjectIds)).filter(Boolean) as ProjectInfo[];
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

  readonly onActiveProjectChange: IExecutor<IActiveProjectData>;
  readonly getActiveProjectTask: ISyncExecutor;
  private readonly releaseListeners: () => void;
  private closed = false;

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly projectInfoEventHandler: ProjectInfoEventHandler,
    private readonly dataSynchronizationService: Pick<DataSynchronizationService, 'requestSynchronization'>,
    navigationService: NavigationService,
  ) {
    this.getActiveProjectTask = new SyncExecutor();
    this.onActiveProjectChange = new Executor();

    this.onActiveProjectChange.before(navigationService.navigationTask, undefined, data => !isArraysEqual(data.projects, this.activeProjectIds));

    const notifyActiveProjects = () => {
      this.onActiveProjectChange.execute({
        type: 'after',
        projects: this.activeProjectIds,
      });
    };
    this.userInfoResource.onUserChange.addHandler(notifyActiveProjects);
    this.projectInfoResource.onDataUpdate.addHandler(notifyActiveProjects);

    this.onActiveProjectChange.addHandler(data => {
      if (data.type === 'after') {
        this.projectInfoEventHandler.setActiveProjects(this.activeProjects.map(project => project.id));
      }
    });

    const publishActiveProjects = () => {
      this.projectInfoEventHandler.setActiveProjects(this.activeProjects.map(project => project.id));
    };
    this.projectInfoEventHandler.onInit.addHandler(publishActiveProjects);

    const onProjectDeleted: (typeof projectInfoResource.onItemDelete.handlers)[number] = async data => {
      const ids = ResourceKeyUtils.toArray(data);
      const wasActive = ids.some(id => this.activeProjectIds.includes(id));

      if (wasActive) {
        await this.setActiveProjects(this.activeProjects.filter(project => !ids.includes(project.id)));
      }
    };
    this.projectInfoResource.onItemDelete.addHandler(onProjectDeleted);

    const offProjectAdded = this.projectInfoEventHandler.onEvent<IProjectInfoEvent>(
      ServerEventId.CbRmProjectAdded,
      () => {
        this.projectInfoResource.markOutdated();
      },
      undefined,
      this.projectInfoResource,
    );

    const offProjectUpdated = this.projectInfoEventHandler.onEvent<IProjectInfoEvent>(
      ServerEventId.CbRmProjectUpdated,
      e => {
        this.projectInfoResource.markOutdated(e.projectId);
      },
      undefined,
      this.projectInfoResource,
    );

    const offProjectRemoved = this.projectInfoEventHandler.onEvent<IProjectInfoEvent>(
      ServerEventId.CbRmProjectRemoved,
      e => {
        if (this.activeProjectIds.includes(e.projectId)) {
          const project = this.projectInfoResource.get(e.projectId);

          this.dataSynchronizationService.requestSynchronization('project', project?.name ?? '').then(state => {
            if (state && !this.closed) {
              this.projectInfoResource.delete(e.projectId);
            }
          });
        } else {
          this.projectInfoResource.delete(e.projectId);
        }
      },
      undefined,
      this.projectInfoResource,
    );

    this.releaseListeners = () => {
      this.closed = true;
      offProjectRemoved();
      offProjectUpdated();
      offProjectAdded();
      this.projectInfoResource.onItemDelete.removeHandler(onProjectDeleted);
      this.projectInfoEventHandler.onInit.removeHandler(publishActiveProjects);
      this.projectInfoResource.onDataUpdate.removeHandler(notifyActiveProjects);
      this.userInfoResource.onUserChange.removeHandler(notifyActiveProjects);
      this.onActiveProjectChange.removeBefore(navigationService.navigationTask);
    };

    makeObservable(this, {
      userProject: computed,
      defaultProject: computed,
      activeProjects: computed<ProjectInfo[]>({
        equals: isArraysEqual,
      }),
    });
  }

  async setActiveProjects(projects: ProjectInfo[]): Promise<boolean> {
    const ids = projects.map(project => project.id);

    if (isArraysEqual(ids, this.userProjectsSettings.activeProjectIds)) {
      return true;
    }

    const context = await this.onActiveProjectChange.execute({
      type: 'before',
      projects: ids,
    });

    if (this.closed || ExecutorInterrupter.isInterrupted(context)) {
      return false;
    }

    this.userProjectsSettings.activeProjectIds = ids;

    this.projectInfoResource.markOutdated(resourceKeyList(ids));

    await this.onActiveProjectChange.execute({
      type: 'after',
      projects: ids,
    });

    return true;
  }

  async load(): Promise<void> {
    await this.projectInfoResource.load(CachedMapAllKey);
  }
}

export class ActiveProjects extends Context.Service<ActiveProjects, { readonly service: Effect.Effect<ProjectsService> }>()(
  '@cloudbeaver/core-projects/ActiveProjects',
) {
  static readonly layer = Layer.effect(
    ActiveProjects,
    Effect.map(ProjectsService.acquire, service => ActiveProjects.of({ service })),
  );
}
