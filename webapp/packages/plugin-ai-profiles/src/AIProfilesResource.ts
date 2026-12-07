/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { ServerConfigResource, ServerEventId, SessionExpireService, WorkspaceConfigEventHandler } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import {
  type AiAdminConfigurationProfileInfo,
  type AiConfigurationProfileInput,
  type AiDeviceAuthorizationInfo,
  type AiProfileCredentialsInput,
  GraphQLService,
} from '@cloudbeaver/core-sdk';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { AISettingsResource } from '@cloudbeaver/plugin-ai';
import { Cause } from 'effect';
import { createAtom } from 'mobx';

import {
  type AIProfile,
  aiProfileCatalog,
  AIProfileCatalogSuperseded,
  emptyAIProfileCatalog,
  invalidateAIProfileCatalog,
  loadAIProfileCatalog,
  publishAIProfile,
  removeAIProfile,
} from './Effect/state/aiProfileCatalog.js';

export type { AIProfile };

@injectable(() => [
  GraphQLService,
  EffectCompatibilityBootstrap,
  SessionExpireService,
  ServerConfigResource,
  WorkspaceConfigEventHandler,
  UserInfoResource,
  AISettingsResource,
])
export class AIProfilesResource {
  readonly onDataOutdated = new SyncExecutor<string | typeof CachedMapAllKey>();
  private readonly observation = createAtom('AI profile catalog');

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly workspace: WorkspaceConfigEventHandler,
    private readonly userInfoResource: UserInfoResource,
    private readonly aiSettingsResource: AISettingsResource,
  ) {}

  observe(): () => void {
    const notifyOutdated = () => this.onDataOutdated.execute(CachedMapAllKey);
    const application = this.effects.application;
    let unsubscribeCatalog: (() => void) | undefined;
    const unsubscribeSession = application.registry.subscribe(
      application.session,
      result => {
        unsubscribeCatalog?.();
        unsubscribeCatalog =
          result._tag === 'Success' && result.value.active
            ? result.value.registry.subscribe(aiProfileCatalog, () => this.observation.reportChanged())
            : undefined;

        this.observation.reportChanged();
      },
      { immediate: true },
    );

    const unsubscribeWorkspace = retainSessionTopic(application, isCurrent => {
      const session = application.current!;

      return this.workspace.onEvent(ServerEventId.CbWorkspaceConfigChanged, () => {
        if (isCurrent()) {
          this.invalidate(session, CachedMapAllKey);
        }
      });
    });

    this.serverConfigResource.onDataOutdated.addHandler(notifyOutdated);
    this.userInfoResource.onUserChange.addHandler(notifyOutdated);

    return () => {
      unsubscribeWorkspace();
      unsubscribeSession();
      unsubscribeCatalog?.();
      this.serverConfigResource.onDataOutdated.removeHandler(notifyOutdated);
      this.userInfoResource.onUserChange.removeHandler(notifyOutdated);
    };
  }

  retainWorkspace(): () => void {
    return this.workspace.acquireDemand();
  }

  get values(): readonly AIProfile[] {
    return this.snapshot.rows;
  }

  get(profileId: string): AIProfile | undefined {
    return this.values.find(row => row.id === profileId);
  }

  isLoaded(profileId: string | typeof CachedMapAllKey): boolean {
    return this.snapshot.complete || (typeof profileId === 'string' && this.get(profileId) !== undefined);
  }

  isOutdated(profileId: string | typeof CachedMapAllKey): boolean {
    const snapshot = this.snapshot;

    return typeof profileId === 'string' ? !snapshot.isProfileFresh(profileId) : !snapshot.fresh;
  }

  async load(profileId: string): Promise<AIProfile | undefined>;
  async load(key: typeof CachedMapAllKey): Promise<readonly AIProfile[]>;
  async load(key: string | typeof CachedMapAllKey): Promise<AIProfile | readonly AIProfile[] | undefined> {
    const session = this.captureSession();
    const snapshot = session.registry.get(aiProfileCatalog);
    const rows = typeof key === 'string' && snapshot.isProfileFresh(key) ? snapshot.rows : await this.read(session);

    return typeof key === 'string' ? rows.find(row => row.id === key) : rows;
  }

  refresh(key: typeof CachedMapAllKey): Promise<readonly AIProfile[]> {
    return this.read(this.captureSession(), true, key);
  }

  read(session: EffectSession, force = false, key = CachedMapAllKey): Promise<readonly AIProfile[]> {
    if (!this.isCurrent(session)) {
      return Promise.reject(new AIProfileCatalogSuperseded('The AI profile catalog session is unavailable'));
    }

    const read = loadAIProfileCatalog(
      session,
      () => this.userInfoResource.load(),
      () => this.isCurrent(session),
      force,
    );

    if (force && this.isCurrent(session)) {
      this.onDataOutdated.execute(key);
    }

    return read;
  }

  loaderState(): ILoadableState {
    const snapshot = () => this.snapshot;
    const session = () => this.session;
    const read = (force = false) => this.read(this.captureSession(), force);

    return {
      get exception() {
        const failure = snapshot().failure;
        const target = session();

        return failure && target
          ? new LoadingError(
              () => {
                if (target === session() && snapshot().failure === failure) {
                  void read(true).catch(() => {});
                }
              },
              undefined,
              { cause: Cause.squash(failure.cause) },
            )
          : null;
      },
      isLoaded: () => snapshot().complete,
      isOutdated: () => !snapshot().fresh,
      isLoading: () => snapshot().loading,
      isError: () => snapshot().failure !== null,
      isLoadable: () => session()?.active === true && !snapshot().loading,
      load: async () => {
        await read();
      },
      reload: async () => {
        await read(true);
      },
    };
  }

  async createProfile(config: AiConfigurationProfileInput): Promise<AiAdminConfigurationProfileInfo> {
    const session = this.captureSession();
    const firstProfile = this.values.length === 0;
    const { profile } = await this.graphQLService.sdk.createAiProfile({ config });

    if (this.isCurrent(session)) {
      publishAIProfile(session, profile);

      if (firstProfile && this.isCurrent(session)) {
        this.aiSettingsResource.markOutdated();
      }
    }

    return profile;
  }

  async updateProfile(config: AiConfigurationProfileInput): Promise<AiAdminConfigurationProfileInfo> {
    const session = this.captureSession();
    const { profile } = await this.graphQLService.sdk.updateAiProfile({ config });

    if (this.isCurrent(session)) {
      publishAIProfile(session, profile);
    }

    return profile;
  }

  async copyProfile(profileId: string): Promise<AiAdminConfigurationProfileInfo> {
    const session = this.captureSession();
    const { profile } = await this.graphQLService.sdk.copyAiProfile({ profileId });

    if (this.isCurrent(session)) {
      publishAIProfile(session, profile);
    }

    return profile;
  }

  async deleteProfile(profileId: string): Promise<void> {
    const session = this.captureSession();
    const { result } = await this.graphQLService.sdk.deleteAiProfile({ profileId });

    if (this.isCurrent(session)) {
      if (result === true) {
        removeAIProfile(session, profileId);
      } else {
        invalidateAIProfileCatalog(session, profileId);
      }

      if (this.isCurrent(session)) {
        this.onDataOutdated.execute(profileId);
      }
    }
  }

  saveCredentials(profileId: string, token: string, accountAuthentication = false): Promise<void> {
    return this.updateCredentials(profileId, {
      properties: !accountAuthentication && token ? { token } : {},
      accountAuthentication,
    });
  }

  resetCredentials(profileId: string): Promise<void> {
    return this.updateCredentials(profileId, { properties: { token: '' } });
  }

  async disconnectAccount(profileId: string): Promise<void> {
    const session = this.captureSession();
    await this.graphQLService.sdk.disconnectAiAccount({ profileId });
    this.invalidate(session, profileId);
  }

  captureDeviceAuthorization(profileId: string): {
    readonly isCurrent: () => boolean;
    readonly start: () => Promise<AiDeviceAuthorizationInfo>;
    readonly invalidate: () => boolean;
  } {
    const session = this.captureSession();
    const isCurrent = () => this.isCurrent(session);

    return {
      isCurrent,
      start: async () => {
        if (!isCurrent()) {
          throw new AIProfileCatalogSuperseded('The AI profile authorization session is unavailable');
        }

        const { authorization } = await this.graphQLService.sdk.startAiDeviceAuthorization({ profileId });

        return authorization;
      },
      invalidate: () => this.invalidate(session, profileId),
    };
  }

  private async updateCredentials(profileId: string, credentials: AiProfileCredentialsInput): Promise<void> {
    const session = this.captureSession();
    await this.graphQLService.sdk.saveAiProfileCredentials({
      profileId,
      credentials,
    });

    this.invalidate(session, profileId);
  }

  private invalidate(session: EffectSession, key: string | typeof CachedMapAllKey): boolean {
    if (!this.isCurrent(session)) {
      return false;
    }

    invalidateAIProfileCatalog(session, typeof key === 'string' ? key : undefined);

    if (!this.isCurrent(session)) {
      return false;
    }

    this.onDataOutdated.execute(key);

    return this.isCurrent(session);
  }

  private get session(): EffectSession | undefined {
    return this.effects.applicationIfInitialized?.current ?? undefined;
  }

  private get snapshot() {
    this.observation.reportObserved();
    const session = this.session;

    return session && this.isCurrent(session) ? session.registry.get(aiProfileCatalog) : emptyAIProfileCatalog;
  }

  private captureSession(): EffectSession {
    const session = this.session;

    if (!session || !this.isCurrent(session)) {
      throw new AIProfileCatalogSuperseded('The AI profile catalog session is unavailable');
    }

    return session;
  }

  private isCurrent(session: EffectSession): boolean {
    return session.active && !this.sessionExpireService.expired && this.session === session;
  }
}

export function compareAIProfiles(a: AIProfile, b: AIProfile): number {
  return a.name.localeCompare(b.name);
}
