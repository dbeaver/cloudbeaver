/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { Executor, ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedResourceParamKey, type IDataError, ResourceError, type ResourceKey } from '@cloudbeaver/core-resource';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { Cause, Effect, Exit, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';

import type { Project } from './Effect/domain/readResourceProjects.js';
import { resourceProjectInventory } from './Effect/state/resourceProjectInventory.js';

export type { Project } from './Effect/domain/readResourceProjects.js';

@injectable(() => [EffectCompatibilityBootstrap, UserInfoResource])
export class ResourceProjectsResource {
  readonly onDataUpdate = new SyncExecutor<ResourceKey<void>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<void>>();
  readonly onDataError = new SyncExecutor<IDataError<ResourceKey<void>>>();
  readonly beforeLoad = new Executor<ResourceKey<void>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly userInfoResource: UserInfoResource,
  ) {}

  observeIdentity(): () => void {
    const clear = () => this.clear();

    this.userInfoResource.onUserChange.addPostHandler(clear);
    this.userInfoResource.onSessionRetired.addPostHandler(clear);

    return () => {
      this.userInfoResource.onUserChange.removePostHandler(clear);
      this.userInfoResource.onSessionRetired.removePostHandler(clear);
    };
  }

  get data(): Project[] {
    const target = this.target();
    return target ? Option.getOrElse(AsyncResult.value(target.inventory.snapshot.result), () => []) : [];
  }

  load(key?: void, includes?: readonly string[]): Promise<Project[]>;
  load(): Promise<Project[]> {
    return this.read(false);
  }

  refresh(key?: void, includes?: readonly string[]): Promise<Project[]>;
  refresh(): Promise<Project[]> {
    return this.read(true);
  }

  isLoaded(key?: ResourceKey<void>, includes?: readonly string[]): boolean;
  isLoaded(): boolean {
    const target = this.target();
    return !!target && Option.isSome(AsyncResult.value(target.inventory.snapshot.result));
  }

  isOutdated(key?: ResourceKey<void>, includes?: readonly string[]): boolean;
  isOutdated(): boolean {
    const snapshot = this.target()?.inventory.snapshot;
    return !snapshot || snapshot.outdated || Option.isNone(AsyncResult.value(snapshot.result));
  }

  isLoading(key?: ResourceKey<void>): boolean;
  isLoading(): boolean {
    return this.target()?.inventory.snapshot.result.waiting ?? false;
  }

  isLoadable(key?: ResourceKey<void>, includes?: readonly string[]): boolean;
  isLoadable(): boolean {
    return this.getException() === null && this.isOutdated();
  }

  getException(key?: ResourceKey<void>): Error | null;
  getException(): Error | null {
    const result = this.target()?.inventory.snapshot.result;

    return result?._tag === 'Failure' ? this.toError(result.cause) : null;
  }

  cleanError(key?: ResourceKey<void>): void;
  cleanError(): void {
    this.target()?.inventory.cleanError();
  }

  markOutdated(key?: ResourceKey<void>): void {
    if (this.target()?.inventory.invalidate()) {
      this.onDataOutdated.execute(key === CachedResourceParamKey ? undefined : key);
    }
  }

  clear(): void {
    this.target()?.inventory.clear();
    this.onDataUpdate.execute(CachedResourceParamKey);
  }

  async waitLoad(): Promise<void> {
    const target = this.target();

    if (target) {
      await Effect.runPromiseExit(target.session.run(target.inventory.wait()));
    }
  }

  private target() {
    const application = this.effects.applicationIfInitialized;
    const session = application?.current;

    if (!session?.active || application?.isDisposed) {
      return undefined;
    }

    return { session, inventory: session.registry.get(resourceProjectInventory(session)) };
  }

  private async read(refresh: boolean): Promise<Project[]> {
    const target = this.target();

    if (!target) {
      return [];
    }

    if (!refresh) {
      const exception = this.getException();

      if (exception) {
        throw exception;
      }
    }

    const { session, inventory } = target;
    const admitted = this.userInfoResource.captureSessionAdmission();
    const key = CachedResourceParamKey;
    const attempt = inventory.capture(admitted, refresh, {
      beforeRead: Effect.tryPromise(async () => !ExecutorInterrupter.isInterrupted(await this.beforeLoad.execute(key))),
      updated: () => this.onDataUpdate.execute(key),
      outdated: () => this.onDataOutdated.execute(undefined),
      failed: cause => this.onDataError.execute({ param: key, exception: this.toError(cause) }),
    });

    const exit = await Effect.runPromiseExit(session.run(attempt.read));

    if (!attempt.isCurrent() || (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))) {
      return [];
    }

    if (Exit.isFailure(exit)) {
      throw Cause.squash(exit.cause);
    }

    return exit.value;
  }

  private toError(cause: Cause.Cause<unknown>): ResourceError {
    const error = Cause.squash(cause);
    const target = this.target();
    const result = target?.inventory.snapshot.result;
    const generation = target?.inventory.snapshot.generation;
    const admitted = this.userInfoResource.captureSessionAdmission();
    let retry = false;

    return new ResourceError(
      {
        cleanError: () => {
          if (target && admitted() && target.inventory.snapshot.result === result) {
            target.inventory.cleanError();
            retry = true;
          }
        },
        markOutdated: () => {
          if (retry && admitted() && target?.inventory.snapshot.generation === generation) {
            this.markOutdated();
          }

          retry = false;
        },
      },
      CachedResourceParamKey,
      error instanceof Error ? error.message : String(error),
      { cause: error },
    );
  }
}
