/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom } from 'effect/reactivity';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import { userEpoch, userVersions } from '../state/adminUserDetails.js';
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

export class AdminUserMetadataAccess {
  readonly changes: Atom.Atom<readonly unknown[]> = Atom.make(get => [get(adminUserMetadataSnapshots), get(userEpoch), get(userVersions)] as const);
  constructor(
    private readonly session: EffectSession,
    private readonly endpoint: string,
  ) {}

  get(userId: string): AdminUserMetadataValue {
    return structuredClone(this.snapshot(userId)?.value);
  }

  getUser(userId: string): import('../../UsersResource.js').AdminUser | undefined {
    return this.snapshot(userId)?.owner.user;
  }

  isLoaded(userId: string): boolean {
    return this.snapshot(userId) !== undefined;
  }

  isOutdated(userId: string): boolean {
    return this.snapshot(userId)?.fresh !== true;
  }

  capture(): AdminUserMetadataSession {
    const session = this.session;

    if (!session.active) {
      throw new Error('The user metadata session is unavailable');
    }

    const operation = captureAdminUserMetadata(session, this.endpoint, () => session.active);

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
    return this.session.active ? getAdminUserMetadataSnapshot(this.session, userId) : undefined;
  }
}
