/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { GraphQLService, type PasswordPolicyFragment } from '@cloudbeaver/core-sdk';

import { ServerConfigResource } from './ServerConfigResource.js';

export type PasswordPolicy = PasswordPolicyFragment['passwordPolicyConfiguration'];

export class PasswordPolicyResource extends CachedDataResource<PasswordPolicy | null> {
  static readonly inject = [GraphQLService, ServerConfigResource] as const;

  constructor(
    private readonly graphQLService: GraphQLService,
    serverConfigResource: ServerConfigResource,
  ) {
    super(() => null, undefined, []);
    this.sync(serverConfigResource);
  }

  protected async loader(): Promise<PasswordPolicy> {
    const { passwordPolicy } = await this.graphQLService.sdk.getPasswordPolicy();

    return passwordPolicy.passwordPolicyConfiguration;
  }
}
