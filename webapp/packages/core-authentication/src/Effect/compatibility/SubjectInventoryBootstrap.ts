/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SessionPermissionsResource } from '@cloudbeaver/core-root';

import { TeamsResource } from '../../TeamsResource.js';
import { UsersResource } from '../../UsersResource.js';

@injectable(() => [UsersResource, TeamsResource, SessionPermissionsResource])
export class SubjectInventoryBootstrap extends Bootstrap {
  private stop?: () => void;

  constructor(
    private readonly usersResource: UsersResource,
    private readonly teamsResource: TeamsResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super();
  }

  override load(): void {
    const stopUsers = this.usersResource.observeInventory();
    const stopTeams = this.teamsResource.observeInventory();
    const invalidateUsers = () => this.usersResource.markOutdated();
    this.sessionPermissionsResource.onDataOutdated.addHandler(invalidateUsers);
    const interval = setInterval(
      () => {
        for (const inventory of [this.usersResource, this.teamsResource]) {
          if (!inventory.useTracker.isResourceInUse && !inventory.isOutdated()) {
            inventory.markOutdated();
          }
        }
      },
      5 * 60 * 1000,
    );

    this.stop = () => {
      clearInterval(interval);
      this.sessionPermissionsResource.onDataOutdated.removeHandler(invalidateUsers);
      stopTeams();
      stopUsers();
    };
  }

  protected override dispose(): void {
    this.stop?.();
    this.stop = undefined;
  }
}
