/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { AuthCredentialEncryption } from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';

import { AUTH_PROVIDER_LOCAL_ID, AUTH_PROVIDER_LOCAL_V2_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { type AuthProvider, AuthProvidersResource } from './AuthProvidersResource.js';
import { hashCredential } from './hashCredential.js';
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

export interface RequestedProvider {
  providerId: string;
  configurationId?: string;
}

@injectable(() => [AuthProvidersResource])
export class AuthProviderService {
  readonly requestAuthProvider: IExecutor<RequestedProvider>;

  private readonly serviceDescriptionLinker: IServiceDescriptionLink[]; // TODO: probably should be replaced by PlaceholderContainer

  constructor(private readonly authProvidersResource: AuthProvidersResource) {
    this.requestAuthProvider = new Executor();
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

  async requireProvider(providerId: string, configurationId?: string): Promise<boolean> {
    const contexts = await this.requestAuthProvider.execute({ providerId, configurationId });
    const provider = contexts.getContext(AuthProviderContext);

    return provider.get();
  }

  hashValue(value: string): string {
    return hashCredential(value, 'hash');
  }

  processLocalPasswordChange(
    providerId: typeof AUTH_PROVIDER_LOCAL_ID | typeof AUTH_PROVIDER_LOCAL_V2_ID,
    oldPassword: string,
    newPassword: string,
  ): { oldPassword: string; newPassword: string } {
    const encryption = providerId === AUTH_PROVIDER_LOCAL_V2_ID ? 'passwordDigest' : 'hash';

    return {
      oldPassword: hashCredential(oldPassword, encryption),
      newPassword: hashCredential(newPassword, encryption),
    };
  }

  async processCredentials(providerId: string, credentials: IAuthCredentials): Promise<IAuthCredentials> {
    const provider = await this.authProvidersResource.load(providerId);
    const profile = provider?.credentialProfiles[credentials.profile as any as number];

    if (
      providerId === AUTH_PROVIDER_LOCAL_V2_ID &&
      typeof credentials.credentials['password'] === 'string' &&
      !profile?.credentialParameters.some(
        parameter => parameter.id === 'password' && parameter.encryption === AuthCredentialEncryption.PasswordDigest,
      )
    ) {
      throw new Error('Missing password encryption metadata for the local-v2 authentication provider');
    }

    if (!provider) {
      return credentials;
    }

    const credentialsProcessed: IAuthCredentials = {
      profile: credentials.profile,
      credentials: { ...credentials.credentials },
    };

    for (const parameter of profile?.credentialParameters || []) {
      if (parameter.id in credentialsProcessed.credentials) {
        const value = credentialsProcessed.credentials[parameter.id];

        if (typeof value === 'string') {
          credentialsProcessed.credentials[parameter.id] = hashCredential(value, parameter.encryption);
        }
      }
    }

    return credentialsProcessed;
  }
}

interface IAuthProviderContext {
  get: () => boolean;
  auth: () => void;
}

export function AuthProviderContext(): IAuthProviderContext {
  let state = false;

  return {
    get: () => state,
    auth: () => {
      state = true;
    },
  };
}
