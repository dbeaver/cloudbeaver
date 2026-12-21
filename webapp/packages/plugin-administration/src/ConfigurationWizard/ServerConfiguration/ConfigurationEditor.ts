/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Exit, Layer, Scope } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import type { ProductSettingsCapture, ProductSettingsSource, ServerSettingsService } from '@cloudbeaver/core-root';
import { readSessionReadiness } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';
import type { ConfigurationCommand } from '@cloudbeaver/core-root/ServerConfiguration/state/ConfigurationCommand.js';
import type { ConfigurationWriteProgress } from '@cloudbeaver/core-root/ServerConfiguration/state/ConfigurationWriteAttempt.js';
import { createScopedWork, type EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import type { ISettingsResolverSource, SettingsResolverSource } from '@cloudbeaver/core-settings';

import {
  ServerConfigStateSchema,
  type INavigatorConfig,
  type IServerConfig,
  type IServerConfigurationFormPartState,
} from './IServerConfigurationFormPartState.js';
import { ConfigurationSubmission } from './ConfigurationSubmission.js';

interface PreparedConfiguration {
  readonly draft: IServerConfigurationFormPartState;
  readonly revision: number;
  readonly productRevision: number;
  readonly products: ProductSettingsCapture;
  readonly fields: Readonly<Record<string, number>>;
}

export class ConfigurationEditing extends Context.Service<
  ConfigurationEditing,
  {
    readonly open: (
      initial: IServerConfigurationFormPartState,
      wizard: boolean,
    ) => Effect.Effect<ConfigurationEditor, Effect.Error<ReturnType<ServerSettingsService['createDraft']>>, Scope.Scope | AtomRegistry.AtomRegistry>;
  }
>()('@cloudbeaver/plugin-administration/ConfigurationEditing') {
  static layer(session: ConfigurationSession, settings: ServerSettingsService): Layer.Layer<ConfigurationEditing> {
    return Layer.succeed(this, {
      open: (initial, wizard) =>
        Effect.flatMap(settings.createDraft(session), products => ConfigurationEditor.make(session, products, initial, wizard)),
    });
  }
}

export class ConfigurationEditor {
  readonly snapshot;
  readonly changed;
  private readonly presentation;
  private closedPresentation?: { readonly snapshot: Atom.Type<ConfigurationEditor['snapshot']>; readonly changed: boolean };
  private readonly reads = new AbortController();
  private active = true;
  private prepared: PreparedConfiguration | null = null;
  private validated: PreparedConfiguration | null = null;
  private submission: {
    intent: ConfigurationSubmission;
    prepared: PreparedConfiguration;
    navigatorAcknowledged: boolean;
    configurationAcknowledged: boolean;
    navigatorRequired: boolean;
    needsPreparation: boolean;
  } | null = null;
  private releaseReceipts: (() => void) | undefined;

  private constructor(
    readonly registry: AtomRegistry.AtomRegistry,
    private readonly session: ConfigurationSession,
    readonly products: ProductSettingsSource,
    initial: IServerConfigurationFormPartState,
    private readonly wizard: boolean,
    private readonly work: EffectSessionWork,
    private readonly stopOperations: Effect.Effect<Exit.Exit<void>>,
    private readonly scope: Scope.Scope,
  ) {
    this.snapshot = Atom.make({
      draft: immutable(initial),
      baseline: immutable(initial),
      revision: 0,
      fields: {} as Readonly<Record<string, number>>,
      loaded: false,
      edits: {} as Readonly<Record<string, number>>,
      saving: false,
      pending: false,
      exception: null as Error | null,
      validationRevision: null as string | null,
      progress: null as { readonly navigator: ConfigurationWriteProgress | null; readonly configuration: ConfigurationWriteProgress } | null,
    });

    this.presentation = Atom.make(get => {
      const snapshot = get(this.snapshot);
      const products = get(this.products.draft.snapshot);
      const changed =
        snapshot.pending ||
        products.pending ||
        Object.keys(products.edits).length > 0 ||
        (snapshot.loaded && (this.wizard || Object.keys(snapshot.edits).length > 0 || !isObjectsEqual(snapshot.draft, snapshot.baseline)));

      return { snapshot, changed, valid: snapshot.validationRevision === `${snapshot.revision}:${products.revision}` };
    });

    this.changed = Atom.map(this.presentation, value => value.changed);
  }

  static make(
    session: ConfigurationSession,
    products: ProductSettingsSource,
    initial: IServerConfigurationFormPartState,
    wizard: boolean,
  ): Effect.Effect<ConfigurationEditor, never, Scope.Scope | AtomRegistry.AtomRegistry> {
    return Effect.gen(function* acquireConfigurationEditor() {
      const registry = yield* AtomRegistry.AtomRegistry;
      const scope = yield* Effect.scope;
      const operations = yield* Scope.make('sequential');
      const stopOperations = Effect.uninterruptible(yield* Effect.cached(Effect.exit(Scope.close(operations, Exit.void))));
      const editor: ConfigurationEditor = new ConfigurationEditor(
        registry,
        session,
        products,
        initial,
        wizard,
        createScopedWork(operations, () => editor.active && session.active),
        stopOperations,
        scope,
      );

      yield* Effect.acquireRelease(
        Effect.sync(() => registry.mount(editor.snapshot)),
        unmount => Effect.sync(unmount),
      );

      yield* Scope.addFinalizer(
        scope,
        Effect.sync(() => editor.releaseReceipts?.()),
      );

      yield* Scope.addFinalizer(
        scope,
        Effect.sync(() => editor.retire()).pipe(
          Effect.andThen(stopOperations),
          Effect.flatMap(result => result),
          Effect.ensuring(Effect.sync(() => editor.captureTerminalPresentation())),
        ),
      );

      return editor;
    });
  }

  get current(): Atom.Type<ConfigurationEditor['snapshot']> {
    return this.closedPresentation?.snapshot ?? this.registry.get(this.snapshot);
  }
  get isChanged(): boolean {
    return this.closedPresentation?.changed ?? this.registry.get(this.presentation).changed;
  }
  get revision(): string {
    return `${this.current.revision}:${this.products.draft.current.revision}`;
  }
  get isActive(): boolean {
    return this.active && this.session.active;
  }
  get readSignal(): AbortSignal {
    return this.reads.signal;
  }
  get isValidated(): boolean {
    return this.isActive && this.registry.get(this.presentation).valid;
  }
  get hasUnacknowledgedEdits(): boolean {
    const state = this.current;
    return state.pending || Object.keys(state.edits).length > 0 || !isObjectsEqual(state.draft, state.baseline) || this.products.isEdited();
  }

  settingsResolver(resolver: SettingsResolverSource): ISettingsResolverSource & { dispose(): void } {
    this.assertActive();
    return Effect.runSync(Scope.provide(this.products.resolver(resolver), this.scope));
  }

  observe(listener: () => void): () => void {
    this.assertActive();
    const release = this.registry.subscribe(this.presentation, listener);
    let subscribed = true;
    const unsubscribe = () => {
      if (!subscribed) {
        return;
      }

      subscribed = false;
      release();
    };

    Effect.runSync(Scope.addFinalizer(this.scope, Effect.sync(unsubscribe)));

    return unsubscribe;
  }

  async refreshSession(): Promise<void> {
    this.assertActive();
    await Effect.runPromise(readSessionReadiness(this.session.effectSession, true));
    this.assertActive();
  }

  assertActive(): void {
    this.session.assertActive();

    if (!this.active) {
      throw new Error('Configuration editor has been retired');
    }
  }

  retire(): void {
    this.active = false;
    this.products.draft.retire();
    this.reads.abort();
  }

  interruptOperations(): Promise<void> {
    return Effect.runPromise(
      Effect.suspend(() => {
        const submission = this.submission?.intent;
        return this.session.active && submission ? submission.awaitEnteredWrites(this.registry) : Effect.void;
      }).pipe(Effect.ensuring(this.stopOperations)),
    );
  }

  private captureTerminalPresentation(): void {
    const snapshot = this.current;
    const progress = this.submission?.intent.progress ?? snapshot.progress;
    this.closedPresentation = { snapshot: { ...snapshot, saving: false, progress }, changed: this.isChanged };
  }

  setServer<K extends keyof IServerConfig>(key: K, value: IServerConfig[K], expected?: number): void {
    this.assertActive();
    const current = this.current;

    if (expected !== undefined && (current.fields[String(key)] ?? 0) !== expected) {
      return;
    }

    const serverConfig = { ...current.draft.serverConfig, [key]: structuredClone(value) };

    if (key === 'adminCredentialsSaveEnabled' && !value) {
      serverConfig.publicCredentialsSaveEnabled = false;
    }

    const edits = { ...current.edits };
    const fields = { ...current.fields };

    for (const field of Object.keys(serverConfig)) {
      if (field !== key && isObjectsEqual(serverConfig[field], current.draft.serverConfig[field])) {
        continue;
      }

      fields[field] = current.revision + 1;

      if (!current.pending && isObjectsEqual(serverConfig[field], current.baseline.serverConfig[field])) {
        delete edits[field];
      } else {
        edits[field] = current.revision + 1;
      }
    }

    this.registry.set(this.snapshot, {
      ...current,
      draft: immutable({ ...current.draft, serverConfig }),
      revision: current.revision + 1,
      fields: Object.freeze(fields),
      edits: Object.freeze(edits),
    });
  }

  normalizeCredentialSaving(): void {
    this.assertActive();
    const { adminCredentialsSaveEnabled, publicCredentialsSaveEnabled } = this.current.draft.serverConfig;

    if (!adminCredentialsSaveEnabled && publicCredentialsSaveEnabled !== false) {
      this.setServer('publicCredentialsSaveEnabled', false);
    }
  }

  fieldRevision(key: keyof IServerConfig): number {
    return this.current.fields[String(key)] ?? 0;
  }

  toggleServerValue(key: 'disabledDrivers' | 'enabledFeatures' | 'enabledAuthProviders', value: string, enabled: boolean, expected?: number): void {
    const values = this.current.draft.serverConfig[key];

    if (!values) {
      return;
    }

    const next = [...values];
    const index = next.indexOf(value);

    if (enabled && index === -1) {
      next.push(value);
    } else if (!enabled && index !== -1) {
      next.splice(index, 1);
    }

    this.setServer(key, next, expected);
  }

  setNavigator(value: Partial<INavigatorConfig>): void {
    this.assertActive();
    const current = this.current;
    const navigatorConfig = { ...current.draft.navigatorConfig, ...value };
    const edits = { ...current.edits };

    if (!current.pending && isObjectsEqual(navigatorConfig, current.baseline.navigatorConfig)) {
      delete edits['$navigator'];
    } else {
      edits['$navigator'] = current.revision + 1;
    }

    this.registry.set(this.snapshot, {
      ...current,
      draft: immutable({ ...current.draft, navigatorConfig }),
      revision: current.revision + 1,
      fields: Object.freeze({ ...current.fields, $navigator: current.revision + 1 }),
      edits: Object.freeze(edits),
    });
  }

  initialize(initial: IServerConfigurationFormPartState): void {
    this.assertActive();
    const current = this.current;

    if (current.loaded) {
      return;
    }

    const touched = Object.fromEntries(Object.entries(current.draft.serverConfig).filter(([key]) => current.fields[key] !== undefined));
    this.registry.set(this.snapshot, {
      ...current,
      draft: immutable({
        serverConfig: { ...initial.serverConfig, ...touched },
        navigatorConfig: current.fields['$navigator'] === undefined ? initial.navigatorConfig : current.draft.navigatorConfig,
      }),
      baseline: immutable(initial),
      loaded: true,
      revision: current.revision + 1,
    });
  }

  initializeExtension(fields: Readonly<Record<string, unknown>>): void {
    this.assertActive();
    const current = this.current;
    const untouched = Object.fromEntries(Object.entries(fields).filter(([key]) => current.fields[key] === undefined));
    this.registry.set(this.snapshot, {
      ...current,
      draft: immutable({ ...current.draft, serverConfig: { ...current.draft.serverConfig, ...untouched } }),
      baseline: immutable({ ...current.baseline, serverConfig: { ...current.baseline.serverConfig, ...fields } }),
      revision: current.revision + 1,
    });
  }

  joinParticipant(): void {
    this.assertActive();

    if (this.current.saving) {
      throw new Error('Configuration participant cannot join an admitted submission');
    }

    this.registry.set(this.snapshot, { ...this.current, revision: this.current.revision + 1 });
  }

  format(): void {
    this.assertActive();
    const parsed = ServerConfigStateSchema.safeParse(this.current.draft);

    if (parsed.success && !isObjectsEqual(parsed.data, this.current.draft)) {
      this.registry.set(this.snapshot, { ...this.current, draft: immutable(parsed.data), revision: this.current.revision + 1 });
    }
  }

  prepare(): void {
    this.assertActive();
    this.prepared = {
      draft: immutable(this.current.draft),
      revision: this.current.revision,
      productRevision: this.products.draft.current.revision,
      products: this.products.draft.capture(),
      fields: structuredClone(this.current.fields),
    };

    this.validated = null;
  }

  get validationDraft(): IServerConfigurationFormPartState {
    this.assertPrepared();
    return this.prepared!.draft;
  }

  validate(): void {
    this.assertPrepared();

    if (!this.current.loaded) {
      throw new Error('Configuration has not loaded');
    }

    ServerConfigStateSchema.parse(this.prepared!.draft);
  }

  acceptValidation(valid: boolean): void {
    this.assertPrepared();
    this.validated = valid ? this.prepared : null;
    this.registry.set(this.snapshot, { ...this.current, validationRevision: valid ? this.revision : null });
  }

  private assertPrepared(): void {
    this.assertActive();

    if (
      !this.prepared ||
      this.prepared.revision !== this.current.revision ||
      this.prepared.productRevision !== this.products.draft.current.revision
    ) {
      throw new Error('Configuration changed after preparation');
    }
  }

  async submit(): Promise<void> {
    this.assertPrepared();

    if (this.validated !== this.prepared) {
      throw new Error('Configuration has not been validated');
    }

    if (this.current.saving) {
      throw new Error('Configuration save is already running');
    }

    const prepared = this.prepared!;

    const previous = this.submission;

    if (!previous || previous.needsPreparation || previous.intent.definitivelyRejected) {
      const serverConfig = structuredClone(prepared.draft.serverConfig);
      delete serverConfig.adminPasswordRepeat;
      const command: ConfigurationCommand = {
        _tag: 'Configure',
        configuration: {
          ...serverConfig,
          productConfiguration: this.wizard && Object.keys(prepared.products.edits).length ? prepared.products.configuration : undefined,
          supportedHosts: [
            ...new Set(
              serverConfig.supportedHosts
                .split('\n')
                .map(host => host.trim())
                .filter(Boolean),
            ),
          ],
        },
      };

      const navigatorRequired = !isObjectsEqual(prepared.draft.navigatorConfig, this.current.baseline.navigatorConfig);
      this.submission = {
        intent: previous
          ? previous.intent.reprepare(prepared.draft, command, navigatorRequired)
          : new ConfigurationSubmission(this.session, prepared.draft, command, navigatorRequired, () => this.assertActive()),
        prepared,
        navigatorAcknowledged: false,
        configurationAcknowledged: false,
        navigatorRequired,
        needsPreparation: false,
      };

      if (previous) {
        this.products.draft.configurationRejected(previous.prepared.products);
        this.releaseReceipts?.();
        this.releaseReceipts = undefined;
      }

      const submission = this.submission;
      const acknowledge = () => this.acknowledge(submission);
      this.releaseReceipts = this.registry.subscribe(submission.intent.status, acknowledge);
    }

    const submission = this.submission!;
    await this.executeSubmission(submission);
  }

  async retryPending(): Promise<void> {
    this.assertActive();

    if (!this.submission) {
      return;
    }

    if (this.current.saving) {
      throw new Error('Configuration save is already running');
    }

    if (this.submission.needsPreparation || this.submission.intent.definitivelyRejected) {
      const submission = this.submission;

      if (!submission.intent.navigatorSynchronizationRequired) {
        throw new Error('Corrected configuration must be validated before preparing another attempt');
      }

      this.registry.set(this.snapshot, { ...this.current, saving: true, exception: null });

      try {
        await Effect.runPromise(this.work(submission.intent.synchronizeNavigator));
      } catch (cause) {
        if (this.active && this.session.active) {
          this.registry.set(this.snapshot, { ...this.current, exception: cause instanceof Error ? cause : new Error(String(cause), { cause }) });
        }

        throw cause;
      } finally {
        this.acknowledge(submission);

        if (this.active && this.session.active) {
          this.registry.set(this.snapshot, { ...this.current, saving: false });
        }
      }

      return;
    }

    await this.executeSubmission(this.submission);
  }

  private async executeSubmission(submission: NonNullable<ConfigurationEditor['submission']>): Promise<void> {
    if (this.wizard) {
      this.products.draft.configurationStarted(submission.prepared.products);
    }

    this.registry.set(this.snapshot, { ...this.current, saving: true, pending: true, exception: null });

    try {
      await Effect.runPromise(this.work(submission.intent.execute));
      this.assertActive();
      this.acknowledge(submission);

      if (submission.intent.completed) {
        this.releaseReceipts?.();
        this.releaseReceipts = undefined;
        this.submission = null;

        if (this.wizard) {
          this.products.draft.configurationSynchronized(submission.prepared.products);
        }

        this.registry.set(this.snapshot, { ...this.current, pending: false });
      }
    } catch (cause) {
      if (this.active && this.session.active) {
        this.registry.set(this.snapshot, { ...this.current, exception: cause instanceof Error ? cause : new Error(String(cause), { cause }) });
      }

      throw cause;
    } finally {
      this.acknowledge(submission);

      if (this.active && this.session.active) {
        this.registry.set(this.snapshot, { ...this.current, saving: false });
      }
    }
  }

  private acknowledge(submission: NonNullable<ConfigurationEditor['submission']>): void {
    if (!this.active || !this.session.active) {
      return;
    }

    const current = this.current;
    let baseline = current.baseline;
    const edits = { ...current.edits };
    let acknowledgeProducts = false;

    if (submission.intent.navigatorAcknowledged && !submission.navigatorAcknowledged) {
      submission.navigatorAcknowledged = true;
      baseline = { ...baseline, navigatorConfig: submission.prepared.draft.navigatorConfig };

      if (edits['$navigator'] === submission.prepared.fields['$navigator']) {
        delete edits['$navigator'];
      }
    }

    if (submission.intent.configurationAcknowledged && !submission.configurationAcknowledged) {
      submission.configurationAcknowledged = true;
      baseline = { ...baseline, serverConfig: submission.prepared.draft.serverConfig };

      for (const key of Object.keys(edits)) {
        if (key !== '$navigator' && edits[key] === submission.prepared.fields[key]) {
          delete edits[key];
        }
      }

      if (!submission.navigatorRequired && edits['$navigator'] === submission.prepared.fields['$navigator']) {
        delete edits['$navigator'];
      }

      acknowledgeProducts = this.wizard;
    }

    this.registry.set(this.snapshot, {
      ...this.current,
      baseline: baseline === current.baseline ? baseline : immutable(baseline),
      edits: Object.freeze(edits),
      progress: this.registry.get(submission.intent.status),
    });

    if (acknowledgeProducts) {
      this.products.draft.acknowledge(submission.prepared.products);
    }
  }

  discard(): void {
    this.assertActive();

    if (this.current.saving) {
      return;
    }

    const retained = this.submission?.intent.hasUnresolvedReceipt ? this.submission : null;

    if (!retained) {
      this.releaseReceipts?.();
      this.releaseReceipts = undefined;
      this.submission = null;
    } else if (retained.intent.configurationReplaceable) {
      retained.needsPreparation = true;
    }

    this.prepared = null;
    this.validated = null;
    this.products.clear();
    const revision = this.current.revision + 1;
    this.registry.set(this.snapshot, {
      ...this.current,
      draft: this.current.baseline,
      revision,
      fields: Object.freeze(Object.fromEntries(Object.keys(this.current.fields).map(key => [key, revision]))),
      edits: Object.freeze({}),
      validationRevision: null,
      pending: retained !== null,
      exception: retained ? this.current.exception : null,
      progress: retained ? this.registry.get(retained.intent.status) : null,
    });
  }

  hasUnresolvedReceipt(): boolean {
    return this.submission?.intent.hasUnresolvedReceipt ?? false;
  }

  discardProducts(): void {
    this.assertActive();

    if (this.current.saving) {
      return;
    }

    if (this.submission?.intent.configurationReplaceable) {
      this.submission.needsPreparation = true;
    }

    this.prepared = null;
    this.validated = null;
    this.products.clear();
  }

  restoreProductDefaults(): void {
    this.assertActive();

    if (this.current.saving) {
      return;
    }

    Atom.batch(() => {
      this.products.restoreDefaults();

      if (this.submission?.intent.configurationReplaceable) {
        this.submission.needsPreparation = true;
      }

      this.prepared = null;
      this.validated = null;
    });
  }
}

function immutable<T>(value: T): T {
  const copy = structuredClone(value);

  function freeze(value: unknown): void {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);

      for (const field of Object.values(value)) {
        freeze(field);
      }
    }
  }

  freeze(copy);

  return copy;
}
