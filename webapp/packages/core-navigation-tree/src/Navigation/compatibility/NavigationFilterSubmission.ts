/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfoFragment } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';

import type { NavigationNodeRef } from '../domain/NavigationIdentity.js';
import type { NavigationBindings } from '../state/navigationBindings.js';
import { NavigationStateError } from '../state/errors/NavigationStateError.js';

export type NavigationFilterEditor = {
  readonly read: (signal?: AbortSignal) => Promise<NavNodeInfoFragment['filter']>;
  readonly prepare: (include?: readonly string[], exclude?: readonly string[]) => NavigationFilterSubmission;
};

export class NavigationFilterSubmission {
  private write?: Promise<NavigationNodeRef>;
  private refresh?: Promise<void>;
  private saved = false;
  private refreshed = false;
  private synchronized = false;
  private attempted = false;

  constructor(
    private readonly nodePath: string,
    private readonly navigation: NavigationBindings,
    private readonly isCurrent: () => boolean,
    private readonly notifyRefresh: () => Promise<void>,
    private readonly include?: readonly string[],
    private readonly exclude?: readonly string[],
  ) {}

  get acknowledged(): boolean {
    return this.saved;
  }

  get attemptedWrite(): boolean {
    return this.attempted;
  }

  submit(): Promise<void> {
    if (this.synchronized) {
      return Promise.resolve();
    }

    this.write ??= this.persist();
    this.refresh ??= this.synchronize(this.write).finally(() => {
      this.refresh = undefined;
    });

    return this.refresh;
  }

  private async persist(): Promise<NavigationNodeRef> {
    this.assertCurrent();
    const node = await Effect.runPromise(this.navigation.state.resolveUri(this.nodePath, { withDetails: false, withFilters: false }));
    this.assertCurrent();

    await this.run(this.navigation.commands.writeFolderFilter({ node, include: this.include, exclude: this.exclude }), node, () => {
      this.attempted = true;
    });

    this.saved = true;

    return node;
  }

  private async synchronize(write: Promise<NavigationNodeRef>): Promise<void> {
    const node = await write;
    this.assertCurrent();

    if (!this.refreshed) {
      await this.run(this.navigation.commands.synchronizeFolderFilter(node), node);
      this.refreshed = true;
    }

    this.assertCurrent();
    await this.notifyRefresh();
    this.assertCurrent();
    this.synchronized = true;
  }

  private assertCurrent(): void {
    if (!this.isCurrent()) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath: this.nodePath });
    }
  }

  private run<A, E>(effect: Effect.Effect<A, E>, node: NavigationNodeRef, enter?: () => void): Promise<A> {
    return Effect.runPromise(
      effect.pipe(
        Effect.provideService(GraphQLRequestAdmission, {
          enter: () => {
            this.assertCurrent();

            if (!this.navigation.state.canOperate(node)) {
              throw new NavigationStateError({ reason: 'Superseded', nodePath: node.uri });
            }

            enter?.();
          },
        }),
      ),
    );
  }
}
