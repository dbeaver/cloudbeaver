/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { ServerEventId, SessionExpireService, WorkspaceConfigEventHandler } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import type { AiSettingsConfig } from '@cloudbeaver/core-sdk';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { createAtom } from 'mobx';

import {
  type AISettings,
  aiSettingsRecoveryPrincipal,
  aiSettingsRevision,
  aiSettingsSnapshot,
  observeAISettingsRecovery,
  runAISettings,
} from './aiSettingsState.js';

export type { AISettings } from './aiSettingsState.js';

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService, WorkspaceConfigEventHandler])
export class AISettingsResource extends Disposable {
  private readonly observation = createAtom('AI settings');
  private failure?: { result: AsyncResult.Failure<AISettings, unknown>; error: LoadingError };
  private release?: () => void;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
    private readonly workspaceConfigEventHandler: WorkspaceConfigEventHandler,
  ) {
    super();
  }

  observe(): void {
    if (this.release) {
      return;
    }

    const application = this.effects.application;
    let pending: string | undefined;

    this.release = retainSessionTopic(application, isCurrent => {
      const session = application.current!;
      const stop = session.registry.subscribe(aiSettingsSnapshot, () => this.observation.reportChanged(), { immediate: true });
      const stopWorkspace = this.workspaceConfigEventHandler.onEvent(ServerEventId.CbWorkspaceConfigChanged, () => {
        if (isCurrent()) {
          this.markOutdated();
        }
      });

      const principal = pending;
      const stopRecovery =
        principal === undefined
          ? undefined
          : observeAISettingsRecovery(
              session,
              principal,
              () => isCurrent() && !this.sessionExpireService.expired,
              () => {
                if (pending === principal) {
                  pending = undefined;
                }
              },
            );

      return () => {
        pending = session.registry.get(aiSettingsRecoveryPrincipal) ?? pending;
        stopRecovery?.();
        stopWorkspace();
        stop();
        this.observation.reportChanged();
      };
    });
  }

  readonly loader: ILoadableState = {
    load: async () => {
      await this.load();
    },
    reload: async () => {
      await this.reload();
    },
    isLoaded: () => this.isLoaded(),
    isOutdated: () => this.isOutdated(),
    isError: () => this.isError(),
    isLoading: () => this.isLoading(),
  };

  retainWorkspace(): () => void {
    return this.workspaceConfigEventHandler.acquireDemand();
  }

  get data(): AISettings | null {
    const snapshot = this.snapshot();
    return snapshot ? Option.getOrNull(AsyncResult.value(snapshot.previous)) : null;
  }

  get exception(): LoadingError | null {
    const session = this.effects.applicationIfInitialized?.current;
    const failure = this.snapshot()?.result;

    if (failure?._tag !== 'Failure') {
      return null;
    }

    if (this.failure?.result !== failure) {
      const error = new LoadingError(
        () => {
          if (this.effects.applicationIfInitialized?.current === session && this.snapshot()?.result === failure) {
            void this.reload().catch(() => {});
          }
        },
        undefined,
        { cause: Cause.squash(failure.cause) },
      );

      this.failure = { result: failure, error };
    }

    return this.failure.error;
  }

  isError(): boolean {
    return this.snapshot()?.result._tag === 'Failure';
  }

  isLoading(): boolean {
    return this.snapshot()?.result.waiting === true;
  }

  isLoaded(): boolean {
    return this.data !== null;
  }

  isOutdated(): boolean {
    return this.snapshot()?.fresh !== true;
  }

  markOutdated(): void {
    const session = this.effects.applicationIfInitialized?.current;

    if (session?.active) {
      session.registry.update(aiSettingsRevision, revision => revision + 1);
    }
  }

  async saveSettings(settings: AiSettingsConfig): Promise<void> {
    await this.run({ ...settings });
  }

  load(): Promise<AISettings> {
    return this.run(undefined, this.isError());
  }

  reload(): Promise<AISettings> {
    return this.run(undefined, true);
  }

  protected override dispose(): void {
    this.release?.();
  }

  private snapshot() {
    this.observation.reportObserved();
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active && !this.sessionExpireService.expired ? session.registry.get(aiSettingsSnapshot) : undefined;
  }

  private async run(settings?: AiSettingsConfig, retry = false): Promise<AISettings> {
    const application = this.effects.applicationIfInitialized;
    const session = application?.current;
    const current = () => !!session?.active && session === application?.current && !this.sessionExpireService.expired;

    if (!session || !current()) {
      throw new Error('The AI settings session is unavailable');
    }

    const result = await Effect.runPromise(runAISettings(session, current, settings, retry));

    const snapshot = current() ? session.registry.get(aiSettingsSnapshot) : undefined;

    if (!snapshot?.fresh || snapshot.result._tag !== 'Success' || snapshot.result.value !== result) {
      throw new Error('The AI settings session was superseded');
    }

    return result;
  }
}
