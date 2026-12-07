/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { md5, uuid } from '@cloudbeaver/core-utils';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { type AuthProvider, AuthProvidersResource } from './AuthProvidersResource.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export const AUTH_PROVIDER_LOCAL_V2_ID = 'local-v2';
const LOCAL_PASSWORD_PARAMETER = 'password';
const LOCAL_V2_PASSWORD_CONTEXT = 'CloudBeaver local-v2\0';

export function isLocalAuthProvider(providerId: string): boolean {
  return providerId === AUTH_PROVIDER_LOCAL_ID || providerId === AUTH_PROVIDER_LOCAL_V2_ID;
}

export function canPrepareLocalV2Password(): boolean {
  return globalThis.crypto?.subtle !== undefined;
}

export async function prepareLocalPassword(providerId: string, password: string): Promise<string> {
  switch (providerId) {
    case AUTH_PROVIDER_LOCAL_ID:
      return md5(password).toUpperCase();
    case AUTH_PROVIDER_LOCAL_V2_ID: {
      if (!canPrepareLocalV2Password()) {
        throw new DOMException('Web Crypto is unavailable', 'NotSupportedError');
      }

      const bytes = new TextEncoder().encode(`${LOCAL_V2_PASSWORD_CONTEXT}${password}`);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);

      return `v2:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`;
    }
    default:
      throw new Error('Unknown local authentication provider');
  }
}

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
    return md5(value).toUpperCase();
  }

  getLocalProviderId(): string | undefined {
    return [AUTH_PROVIDER_LOCAL_V2_ID, AUTH_PROVIDER_LOCAL_ID].find(id => this.authProvidersResource.isEnabled(id));
  }

  async processCredentials(providerId: string, credentials: IAuthCredentials): Promise<IAuthCredentials> {
    if (providerId === AUTH_PROVIDER_LOCAL_V2_ID) {
      const password = credentials.credentials[LOCAL_PASSWORD_PARAMETER];

      if (!(LOCAL_PASSWORD_PARAMETER in credentials.credentials)) {
        return credentials;
      }

      if (typeof password !== 'string') {
        throw new TypeError('Invalid local password type');
      }

      return {
        profile: credentials.profile,
        credentials: {
          ...credentials.credentials,
          [LOCAL_PASSWORD_PARAMETER]: await prepareLocalPassword(providerId, password),
        },
      };
    }

    const provider = await this.authProvidersResource.load(providerId);

    if (!provider) {
      return credentials;
    }

    const credentialsProcessed: IAuthCredentials = {
      profile: credentials.profile,
      credentials: { ...credentials.credentials },
    };

    const profile = provider.credentialProfiles[credentials.profile as any as number];

    for (const parameter of profile?.credentialParameters || []) {
      if (parameter.encryption === 'hash' && parameter.id in credentialsProcessed.credentials) {
        const value = credentialsProcessed.credentials[parameter.id];

        if (typeof value === 'string') {
          credentialsProcessed.credentials[parameter.id] = this.hashValue(value);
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
