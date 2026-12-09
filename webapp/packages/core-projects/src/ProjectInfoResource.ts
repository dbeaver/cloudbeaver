/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ActiveUser, AppAuthentication, type AppAuthService, type UserInfoResource } from '@cloudbeaver/core-authentication';
import { CachedMapAllKey, CachedMapResource, resourceKeyList } from '@cloudbeaver/core-resource';
import { ApplicationPermissions, type PermissionsService } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport, type RmResourceType, type ProjectInfo as SchemaProjectInfo } from '@cloudbeaver/core-sdk';

import { createResourceOfType } from './createResourceOfType.js';

export type ProjectInfo = SchemaProjectInfo;
export type ProjectInfoResourceType = RmResourceType;

export class ProjectInfoResource extends CachedMapResource<string, ProjectInfo> {
  static readonly acquire = Effect.gen(function* acquireProjectCatalog() {
    const graphQL = yield* GraphQLTransport;
    const user = yield* ActiveUser;
    const permissions = yield* ApplicationPermissions;
    const authentication = yield* AppAuthentication;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new ProjectInfoResource(graphQL, user, permissions.legacy, authentication)),
      projects => Effect.sync(projects.releaseListeners),
    );
  });

  private readonly onUserChanged = () => {
    this.clear();
  };
  private readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly userInfoResource: UserInfoResource,
    permissionsService: PermissionsService,
    appAuthService: AppAuthService,
  ) {
    super(() => new Map(), []);

    const stopSync = this.sync(
      this.userInfoResource,
      () => {},
      () => CachedMapAllKey,
    );

    const stopAuthentication = appAuthService.subscribeAuthentication(this);
    const stopPublicRequirement = permissionsService.subscribePublicRequirement(this);
    this.userInfoResource.onUserChange.addPostHandler(this.onUserChanged);
    this.releaseListeners = () => {
      this.userInfoResource.onUserChange.removePostHandler(this.onUserChanged);
      stopPublicRequirement();
      stopAuthentication();
      stopSync();
    };
  }

  getNameWithoutExtension(projectId: string, resourceTypeId: string, fileName: string): string {
    const project = this.get(projectId);

    if (project) {
      const resourceType = this.getResourceType(project, resourceTypeId);

      for (let ext of resourceType?.fileExtensions || []) {
        ext = `.${ext}`;

        if (fileName.toLowerCase().endsWith(ext)) {
          return fileName.slice(0, fileName.length - ext.length);
        }
      }
    }

    return fileName;
  }

  getNameWithExtension(projectId: string, resourceTypeId: string, fileName: string): string {
    const project = this.get(projectId);

    if (project) {
      const resourceType = this.getResourceType(project, resourceTypeId);

      if (resourceType?.fileExtensions.length) {
        return createResourceOfType(resourceType, fileName);
      }
    }

    return fileName;
  }

  getUserProject(userId: string): ProjectInfo | undefined {
    return this.get(`u_${userId}`);
  }

  isProjectShared(projectId: string | null): boolean {
    if (projectId === null) {
      return false;
    }

    const project = this.get(projectId);

    if (!project) {
      return false;
    }

    return isSharedProject(project);
  }

  getResourceType(project: ProjectInfo, resourceTypeId: string): ProjectInfoResourceType | undefined {
    const resourceType = project.resourceTypes.find(type => type.id === resourceTypeId);

    return resourceType;
  }

  protected async loader(): Promise<Map<string, ProjectInfo>> {
    const { projects } = await this.graphQLService.sdk.getProjectList();

    this.replace(resourceKeyList(projects.map(project => project.id)), projects);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class ProjectCatalog extends Context.Service<ProjectCatalog, ProjectInfoResource>()('@cloudbeaver/core-projects/ProjectCatalog') {
  static readonly layer = Layer.effect(ProjectCatalog, ProjectInfoResource.acquire);
}

export function projectInfoSortByName(a: ProjectInfo, b: ProjectInfo) {
  if (a.id === b.id) {
    return 0;
  }

  if (isGlobalProject(a) !== isGlobalProject(b)) {
    return +isGlobalProject(a) - +isGlobalProject(b);
  }

  if (isSharedProject(a) !== isSharedProject(b)) {
    return +isSharedProject(a) - +isSharedProject(b);
  }

  return a.name.localeCompare(b.name);
}

export function isGlobalProject(obj?: ProjectInfo): obj is ProjectInfo {
  return obj?.global === true;
}

export function isSharedProject(obj?: ProjectInfo): obj is ProjectInfo {
  return obj?.shared === true;
}
