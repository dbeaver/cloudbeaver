/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { EnvironmentService } from '@cloudbeaver/core-sdk';
import { createAtom } from 'mobx';

import { UsersResource } from '../../UsersResource.js';
import type { AdminUserMetadataValue, AdminUserMetadataValues } from '../domain/AdminUserMetadata.js';
import {
  adminUserMetadataSnapshots,
  type AdminUserMetadataOperation,
  captureAdminUserMetadata,
  getAdminUserMetadataSnapshot,
} from '../state/adminUserMetadata.js';

interface AdminUserMetadataSession extends AdminUserMetadataOperation {
  invalidate(userId: string): void;
  load(userId: string, refresh?: boolean): Promise<AdminUserMetadataValue>;
  save(userId: string, values: AdminUserMetadataValues, ownsTarget?: () => boolean): Promise<void>;
}

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService, UsersResource, EnvironmentService])
export class AdminUserMetadataAccess {
  private unsubscribe?: () => void;
  private unsubscribeSnapshots?: () => void;
  private readonly observation = createAtom(
    'Admin user metadata',
    () => {
      const application = this.runtime.applicationIfInitialized;

      this.unsubscribe = application?.registry.subscribe(
        application.session,
        result => {
          this.unsubscribeSnapshots?.();
          const session = result._tag === 'Success' && result.value.active ? result.value : undefined;
          this.unsubscribeSnapshots = session?.registry.subscribe(adminUserMetadataSnapshots, () => this.observation.reportChanged());
          this.observation.reportChanged();
        },
        { immediate: true },
      );
    },
    () => {
      this.unsubscribe?.();
      this.unsubscribeSnapshots?.();
      this.unsubscribe = this.unsubscribeSnapshots = undefined;
    },
  );

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
    private readonly usersResource: UsersResource,
    private readonly environmentService: EnvironmentService,
  ) {}

  get(userId: string): AdminUserMetadataValue {
    return structuredClone(this.snapshot(userId)?.value);
  }

  isLoaded(userId: string): boolean {
    return this.snapshot(userId) !== undefined;
  }

  isOutdated(userId: string): boolean {
    return this.snapshot(userId)?.fresh !== true;
  }

  capture(): AdminUserMetadataSession {
    const session = this.runtime.applicationIfInitialized?.current;

    if (!session?.active || this.sessionExpireService.expired) {
      throw new Error('The user metadata session is unavailable');
    }

    const operation = captureAdminUserMetadata(
      session,
      this.usersResource,
      this.environmentService.gqlEndpoint,
      () => !this.sessionExpireService.expired && this.runtime.applicationIfInitialized?.current === session,
    );

    const user = (userId: string): ReturnType<AdminUserMetadataOperation['user']> => {
      const target = operation.user(userId);

      return {
        ...target,
        load: async (refresh, ownsTarget) => structuredClone(await target.load(refresh, ownsTarget)),
      };
    };

    return {
      ...operation,
      user,
      invalidate: userId => {
        if (operation.isCurrent()) {
          user(userId).invalidate();
        }
      },
      load: async (userId, refresh) => await user(userId).load(refresh),
      save: async (userId, values, ownsTarget) => await user(userId).save(values, ownsTarget),
    };
  }

  private snapshot(userId: string) {
    this.observation.reportObserved();
    const session = this.runtime.applicationIfInitialized?.current;

    return session?.active && !this.sessionExpireService.expired ? getAdminUserMetadataSnapshot(session, this.usersResource, userId) : undefined;
  }
}
