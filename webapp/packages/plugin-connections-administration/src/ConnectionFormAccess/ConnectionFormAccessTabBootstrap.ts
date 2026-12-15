/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement } from 'react';

import { GrantManagementTableSkeleton } from '@cloudbeaver/plugin-data-grid';
import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { isGlobalProject, ProjectInfoResource } from '@cloudbeaver/core-projects';
import { EAdminPermission, PermissionsService, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { ConnectionSectionWrapper, ConnectionFormService, getConnectionFormOptionsPart } from '@cloudbeaver/plugin-connections';
import { getConnectionFormAccessPart } from './getConnectionFormAccessPart.js';
import { getCachedDataResourceLoaderState, getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

const ConnectionAccessTable = importLazyComponent(() => import('./ConnectionAccessTable.js').then(m => m.ConnectionAccessTable));

@injectable(() => [ConnectionFormService, AdministrationScreenService, SessionPermissionsResource, PermissionsService, ProjectInfoResource])
export class ConnectionFormAccessTabBootstrap extends Bootstrap {
  private readonly key: string;

  constructor(
    private readonly connectionFormService: ConnectionFormService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly permissionsService: PermissionsService,
    private readonly projectInfoResource: ProjectInfoResource,
  ) {
    super();
    this.key = 'access';
  }

  override register(): void {
    this.connectionFormService.parts.add({
      key: this.key,
      name: 'connections_connection_edit_access',
      title: 'connections_connection_edit_access',
      icon: '/icons/plugin_connection_shield_user.svg',
      order: 6,
      stateGetter: context => () => getConnectionFormAccessPart(context.formState),
      getLoader: (_, context) => [
        getCachedMapResourceLoaderState(this.projectInfoResource, () => context?.formState.state.projectId ?? null),
        getCachedDataResourceLoaderState(this.sessionPermissionsResource, () => undefined),
      ],
      isHidden: (_, context) => !context || !this.isAccessTabActive(context.formState.state.projectId),
      isDisabled: (tabId, props) => {
        const optionsPart = props?.formState ? getConnectionFormOptionsPart(props.formState) : null;

        return !optionsPart?.state.driverId || this.administrationScreenService.isConfigurationMode;
      },
      panel: () => ConnectionAccessTable,
      loadingSlot: createElement(
        'div',
        { className: 'tw:flex tw:flex-1 tw:overflow-auto' },
        createElement(ConnectionSectionWrapper, null, createElement(GrantManagementTableSkeleton)),
      ),
    });
  }

  private isAccessTabActive(projectId: string | null): boolean {
    return projectId !== null && isGlobalProject(this.projectInfoResource.get(projectId)) && this.permissionsService.has(EAdminPermission.admin);
  }
}
