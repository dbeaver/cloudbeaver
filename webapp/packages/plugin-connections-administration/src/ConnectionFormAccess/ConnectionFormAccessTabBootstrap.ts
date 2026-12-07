/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { isGlobalProject, ProjectInfoResource } from '@cloudbeaver/core-projects';
import { EAdminPermission, PermissionsService, SessionPermissionAccess } from '@cloudbeaver/core-root';
import { ConnectionFormService, getConnectionFormOptionsPart } from '@cloudbeaver/plugin-connections';
import { getConnectionFormAccessPart } from './getConnectionFormAccessPart.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

const ConnectionAccessTable = importLazyComponent(() => import('./ConnectionAccessTable.js').then(m => m.ConnectionAccessTable));

@injectable(() => [ConnectionFormService, AdministrationScreenService, SessionPermissionAccess, PermissionsService, ProjectInfoResource])
export class ConnectionFormAccessTabBootstrap extends Bootstrap {
  private readonly key: string;

  constructor(
    private readonly connectionFormService: ConnectionFormService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly permissions: SessionPermissionAccess,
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
        this.projectInfoResource.directoryLoader(() => context?.formState.state.projectId != null),
        this.permissions.loader(),
      ],
      isHidden: (_, context) => !context || !this.isAccessTabActive(context.formState.state.projectId),
      isDisabled: (tabId, props) => {
        const optionsPart = props?.formState ? getConnectionFormOptionsPart(props.formState) : null;

        return !optionsPart?.state.driverId || this.administrationScreenService.isConfigurationMode;
      },
      panel: () => ConnectionAccessTable,
    });
  }

  private isAccessTabActive(projectId: string | null): boolean {
    return projectId !== null && isGlobalProject(this.projectInfoResource.get(projectId)) && this.permissionsService.has(EAdminPermission.admin);
  }
}
