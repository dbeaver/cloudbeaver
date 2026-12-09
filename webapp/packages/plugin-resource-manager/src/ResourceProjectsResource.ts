/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { CachedDataResource } from '@cloudbeaver/core-resource';
import type { GraphQLService, RmProject } from '@cloudbeaver/core-sdk';

export type Project = Omit<RmProject, 'creator' | 'createTime' | 'canEditConnection' | 'canEditResource'>;

export class ResourceProjectsResource extends CachedDataResource<Project[]> {
  private readonly onUserChanged = () => this.clear();

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly userInfoResource: UserInfoResource,
  ) {
    super(() => []);

    this.userInfoResource.onUserChange.addPostHandler(this.onUserChanged);
  }

  releaseListeners(): void {
    this.userInfoResource.onUserChange.removePostHandler(this.onUserChanged);
  }

  protected async loader(): Promise<Project[]> {
    const { projects } = await this.graphQLService.sdk.getResourceProjectList();
    return projects;
  }
}
