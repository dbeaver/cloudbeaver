/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { ServerSessionBootstrap } from './ServerSessionBootstrap.js';

@injectable(() => [ServerSessionBootstrap])
export class SessionPermissionAccess {
  private readonly observation = createAtom('Session permission access');

  constructor(private readonly session: ServerSessionBootstrap) {}

  get snapshot(): ServerSessionBootstrap['permissionsSnapshot'] {
    this.observation.reportObserved();
    return this.session.permissionsSnapshot;
  }

  capture(refresh = false): { isCurrent(): boolean; read(): Promise<readonly string[]> } {
    const operation = this.session.capturePermissions(refresh);

    return {
      isCurrent: operation.isCurrent,
      read: () => operation.run(),
    };
  }

  loader(): ILoadableState {
    const snapshot = () => this.snapshot;

    return {
      get exception() {
        const result = snapshot()?.result;

        if (result?._tag !== 'Failure' || result.waiting) {
          return null;
        }

        const cause = Cause.squash(result.cause);

        return cause instanceof Error ? cause : new Error(String(cause));
      },
      isError() {
        return this.exception != null;
      },
      isLoaded() {
        const current = snapshot();

        return current !== null && Option.isSome(AsyncResult.value(current.result));
      },
      isOutdated() {
        return snapshot()?.needsRefresh ?? true;
      },
      isLoading() {
        return snapshot()?.result.waiting === true;
      },
      load: async () => {
        await this.capture().read();
      },
      reload: async () => {
        await this.capture(true).read();
      },
    };
  }

  notify(): void {
    this.observation.reportChanged();
  }
}
