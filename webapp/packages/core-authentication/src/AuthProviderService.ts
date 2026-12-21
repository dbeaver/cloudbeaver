/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { prepareProviderCredentials } from './prepareProviderCredentials.js';
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { requireAuthProvider } from './Effect/state/providerAdmission.js';
import { uuid } from '@cloudbeaver/core-utils';

import type { AuthProvider } from './AuthProvider.js';
import { PublicAuthProviderAccess } from './Effect/compatibility/PublicAuthProviderAccess.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

interface IServiceDescriptionProps {
  configurationWizard: boolean;
}

export type ServiceDescriptionComponent = React.FC<IServiceDescriptionProps>;

interface IServiceDescriptionLinkOptions {
  isSupported: (service: AuthProvider) => boolean;
  description: () => ServiceDescriptionComponent;
}

interface IServiceDescriptionLink extends IServiceDescriptionLinkOptions {
  id: string;
}

@injectable(() => [PublicAuthProviderAccess, EffectCompatibilityBootstrap])
export class AuthProviderService {
  private readonly serviceDescriptionLinker: IServiceDescriptionLink[]; // TODO: probably should be replaced by PlaceholderContainer

  constructor(
    private readonly providers: PublicAuthProviderAccess,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    this.serviceDescriptionLinker = [];
  }

  getServiceDescriptionLinks(service: AuthProvider): IServiceDescriptionLink[] {
    return this.serviceDescriptionLinker.filter(link => link.isSupported(service));
  }

  addServiceDescriptionLink(link: IServiceDescriptionLinkOptions): void {
    this.serviceDescriptionLinker.push({
      id: uuid(),
      ...link,
    });
  }

  requireProvider(providerId: string, configurationId?: string, current?: () => boolean): Promise<boolean> {
    const session = this.effects.applicationIfInitialized?.current;
    return session ? requireAuthProvider(session, providerId, configurationId, current) : Promise.resolve(false);
  }

  async processCredentials(providerId: string, credentials: IAuthCredentials): Promise<IAuthCredentials> {
    const provider = (await this.providers.read()).find(provider => provider.id === providerId);

    return prepareProviderCredentials(provider, credentials);
  }
}
