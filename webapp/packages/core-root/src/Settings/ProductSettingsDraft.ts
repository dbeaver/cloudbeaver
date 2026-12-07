/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Option, Scope } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import { EAdminPermission } from '../EAdminPermission.js';
import { createScopedWork, type EffectSessionWork } from '../Effect/lifecycle/createScopedWork.js';
import { serverSessionState } from '../Effect/state/serverSessionState.js';
import type { ConfigurationSession } from '../ServerConfiguration/compatibility/ConfigurationSession.js';
import { ConfigurationSynchronizationFailed } from '../ServerConfiguration/compatibility/errors/ConfigurationSynchronizationFailed.js';

export interface ProductSettingsEdit {
  readonly value: unknown;
  readonly revision: number;
}

export interface ProductSettingsCapture {
  readonly edits: Readonly<Record<string, ProductSettingsEdit>>;
  readonly configuration: Readonly<Record<string, unknown>>;
}

type DraftSnapshot = Atom.Type<ProductSettingsDraft['snapshot']>;
type Submission = {
  capture: ProductSettingsCapture | null;
  handle: ReturnType<ConfigurationSession['prepare']>;
  acknowledged: boolean;
};

export class ProductSettingsDraft {
  readonly snapshot = Atom.make({
    committed: {} as Readonly<Record<string, unknown>>,
    edits: {} as Readonly<Record<string, ProductSettingsEdit>>,
    submitted: {} as Readonly<Record<string, number>>,
    resets: {} as Readonly<Record<string, number>>,
    revision: 0,
    saving: false,
    pending: false,
  });
  readonly presentation = Atom.make(get => {
    const snapshot = get(this.snapshot);

    if (!this.standalone) {
      return snapshot;
    }

    const receipt = get(this.session.productSettingsWrite);

    return { ...snapshot, pending: receipt !== null, saving: snapshot.saving || receipt?.running === true };
  });
  readonly writeAdmission = Atom.make(get => {
    const configuration = get(this.session.query);

    if (configuration._tag === 'Success' && !configuration.waiting && configuration.value.configurationMode === true) {
      return true;
    }

    const session = get(serverSessionState);
    const permissions = session && get(session.permissions.snapshot);

    return permissions?.outdated === false && permissions.grants.includes(EAdminPermission.admin);
  });
  private closedSnapshot?: DraftSnapshot;
  private readonly admission = new AbortController();
  private active = true;
  private submission: Submission | null = null;

  private constructor(
    readonly registry: AtomRegistry.AtomRegistry,
    private readonly session: ConfigurationSession,
    private readonly work: EffectSessionWork,
    private readonly standalone: boolean,
  ) {}

  static make(session: ConfigurationSession, standalone = false) {
    return Effect.gen(function* acquireProductSettingsDraft() {
      const registry = yield* AtomRegistry.AtomRegistry;
      const recovering = standalone && registry.get(session.productSettingsWrite) !== null;

      if (!recovering) {
        yield* Atom.getResult(session.query, { suspendOnWaiting: true });
      }

      const operations = yield* Scope.make('sequential');
      const draft: ProductSettingsDraft = new ProductSettingsDraft(
        registry,
        session,
        createScopedWork(operations, () => draft.active && session.active),
        standalone,
      );

      yield* Effect.acquireRelease(
        Effect.sync(() => registry.mount(draft.snapshot)),
        (unmount, exit) =>
          Scope.close(operations, exit).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                try {
                  draft.closedSnapshot = registry.get(draft.snapshot);
                } finally {
                  unmount();
                }
              }),
            ),
          ),
      );

      const accept = (previous = false) => {
        const result = registry.get(session.query);

        if (!previous && (result.waiting || !AsyncResult.isSuccess(result))) {
          return;
        }

        const value = Option.getOrNull(AsyncResult.value(result));

        if (!value) {
          return;
        }

        const configuration = value.productConfiguration;
        const committed = configuration && typeof configuration === 'object' ? configuration : {};
        const current = registry.get(draft.snapshot);
        const baseline = immutable(Object.fromEntries(Object.entries(committed)));
        draft.publish({
          ...current,
          committed: baseline,
          ...rebaseResets(baseline, current.edits, current.resets, current.submitted),
        });
      };

      yield* Effect.acquireRelease(
        Effect.sync(() => registry.subscribe(session.query, () => accept())),
        unsubscribe =>
          Effect.sync(() => {
            draft.retire();
            unsubscribe();
          }),
      );

      accept(recovering);

      return draft;
    });
  }

  get current() {
    return this.closedSnapshot ?? this.registry.get(this.snapshot);
  }

  get presented(): DraftSnapshot {
    return this.closedSnapshot ?? this.registry.get(this.presentation);
  }

  get canWrite(): boolean {
    return this.active && this.session.active && this.session.effectSession.registry.get(this.writeAdmission);
  }

  get canSave(): boolean {
    if (!this.active || !this.session.active) {
      return false;
    }

    return this.canWrite || (this.standalone && this.registry.get(this.session.productSettingsWrite)?.attempt.acknowledged === true);
  }

  assertActive(): void {
    this.session.assertActive();

    if (!this.active) {
      throw new Error('Product settings draft has been retired');
    }
  }

  retire(): void {
    this.active = false;
    this.admission.abort();
  }

  set(key: string, value: unknown): void {
    this.assertActive();
    const current = this.current;
    let edits = { ...current.edits };
    let resets = { ...current.resets };
    const committed = Object.hasOwn(current.committed, key) ? current.committed[key] : undefined;

    if ((!Object.hasOwn(current.submitted, key) && committed === value) || (committed == null && value === null)) {
      delete edits[key];

      if (Object.hasOwn(current.submitted, key)) {
        resets = { ...resets, [key]: current.revision + 1 };
      } else {
        delete resets[key];
      }
    } else {
      edits = { ...edits, [key]: Object.freeze({ value: immutable(value), revision: current.revision + 1 }) };
      delete resets[key];
    }

    this.publish({ ...current, edits: Object.freeze(edits), resets: Object.freeze(resets), revision: current.revision + 1 });
  }

  discard(): void {
    this.reset(false);
  }

  restoreDefaults(): void {
    this.reset(true);
  }

  private reset(defaults: boolean): void {
    this.assertActive();
    const current = this.current;

    if (current.saving) {
      return;
    }

    const receipt = this.submission?.handle.attempt.receipt._tag;
    const retained = receipt === 'RequestEntered' || receipt === 'Acknowledged' || receipt === 'Uncertain' || receipt === 'RefreshFailed';

    if (!retained) {
      this.submission = null;
    }

    const submitted = retained ? current.submitted : Object.freeze({});
    const edits: Record<string, ProductSettingsEdit> = {};
    const resets: Record<string, number> = {};
    let revision = current.revision + 1;

    if (defaults) {
      for (const [key, value] of Object.entries(current.committed)) {
        revision++;

        if (value != null) {
          edits[key] = Object.freeze({ value: null, revision });
        } else if (Object.hasOwn(submitted, key)) {
          resets[key] = revision;
        }
      }
    }

    this.publish({
      ...current,
      edits: Object.freeze(edits),
      submitted,
      resets: Object.freeze(resets),
      revision,
      pending: retained,
    });
  }

  capture(): ProductSettingsCapture {
    this.assertActive();
    const edits = structuredClone({
      ...this.current.edits,
      ...Object.fromEntries(Object.entries(this.current.resets).map(([key, revision]) => [key, { value: null, revision }])),
    });

    return { edits, configuration: Object.fromEntries(Object.entries(edits).map(([key, edit]) => [key, edit.value])) };
  }

  configurationStarted(capture: ProductSettingsCapture): void {
    this.assertActive();
    this.publish(markSubmitted(this.current, capture));
  }

  configurationSynchronized(capture: ProductSettingsCapture): void {
    this.assertActive();
    this.publish(settleSubmitted(this.current, capture));
  }

  configurationRejected(capture: ProductSettingsCapture): void {
    this.configurationSynchronized(capture);
  }

  acknowledge(capture: ProductSettingsCapture): void {
    if (!this.active || !this.session.active) {
      return;
    }

    const current = this.current;
    const edits = { ...current.edits };
    const resets = { ...current.resets };

    for (const [key, edit] of Object.entries(capture.edits)) {
      if (edits[key]?.revision === edit.revision) {
        delete edits[key];
      }

      if (resets[key] === edit.revision) {
        delete resets[key];
      }
    }

    const committed = immutable({ ...current.committed, ...capture.configuration });
    this.publish({
      ...current,
      committed,
      ...rebaseResets(committed, edits, resets, current.submitted),
    });
  }

  async save(): Promise<void> {
    this.assertActive();

    if (!this.canSave) {
      throw new Error('Product settings source is read-only');
    }

    if (this.current.saving) {
      throw new Error('Product settings save is already running');
    }

    const admit = () => {
      if (!this.canWrite) {
        throw new Error('Product settings source is read-only');
      }
    };

    let reserved: Submission | undefined;
    let release: (() => void) | undefined;

    try {
      Atom.batch(() => {
        let previous = this.submission;
        const retained = this.standalone ? this.registry.get(this.session.productSettingsWrite) : null;

        if (!this.canWrite && !retained?.attempt.acknowledged) {
          throw new Error('Product settings source is read-only');
        }

        if (this.standalone && previous && previous.handle.attempt !== retained?.attempt) {
          this.submission = null;

          if (previous.capture) {
            this.publish(settleSubmitted(this.current, previous.capture));
          }

          previous = null;
        }

        const capture = retained ? null : (previous?.capture ?? this.capture());

        if (!retained && (!capture || !Object.keys(capture.edits).length)) {
          return;
        }

        if (this.standalone) {
          const reservation = this.session.reserveProductSettingsWrite(capture?.configuration ?? null, this.admission.signal, admit);

          if (!reservation) {
            return;
          }

          release = reservation.release;
          reserved =
            previous?.handle.attempt === reservation.handle.attempt
              ? previous
              : { handle: reservation.handle, capture: reservation.inherited ? null : capture, acknowledged: false };
        } else if (previous) {
          reserved = previous;
        } else if (capture) {
          reserved = {
            capture,
            handle: this.session.prepare(
              { _tag: 'UpdateProduct', configuration: capture.configuration },
              Effect.suspend(() => (this.canWrite ? Effect.void : Effect.interrupt)),
            ),
            acknowledged: false,
          };
        }

        if (reserved) {
          const current = this.current;
          this.submission = reserved;
          this.publish({ ...(reserved.capture ? markSubmitted(current, reserved.capture) : current), saving: true });
        }
      });

      const submission = reserved;

      if (!submission) {
        return;
      }

      const acknowledge = () => {
        if (submission.capture && submission.handle.attempt.acknowledged && !submission.acknowledged) {
          submission.acknowledged = true;
          this.acknowledge(submission.capture);
        }
      };

      await Effect.runPromise(
        this.work(
          Effect.scoped(
            Effect.gen({ self: this }, function* saveProductSettingsDraft() {
              yield* Effect.acquireRelease(
                Effect.sync(() => this.registry.subscribe(submission.handle.attempt.status, acknowledge)),
                unsubscribe => Effect.sync(unsubscribe),
              );

              const receipt = submission.handle.attempt.receipt;

              if (receipt._tag === 'Uncertain' || receipt._tag === 'RequestEntered') {
                return yield* Effect.fail(new Error('The previous product settings write has an uncertain outcome'));
              }

              const result = yield* submission.handle.attempt.acknowledged ? submission.handle.synchronizeEffect : submission.handle.executeEffect;

              if (result._tag === 'RefreshFailed') {
                return yield* Effect.fail(new ConfigurationSynchronizationFailed({ cause: result.error }));
              }

              this.assertActive();
              this.submission = null;

              if (submission.capture) {
                this.configurationSynchronized(submission.capture);
              }
            }).pipe(Effect.ensuring(Effect.sync(acknowledge))),
          ),
        ),
      );
    } finally {
      Atom.batch(() => {
        try {
          if (reserved && this.active && this.session.active) {
            const receipt = reserved.handle.attempt.receipt._tag;
            let current = this.current;

            if (this.submission === reserved && (receipt === 'Prepared' || receipt === 'Rejected')) {
              this.submission = null;
              current = reserved.capture ? settleSubmitted(current, reserved.capture) : current;
            }

            this.publish({ ...current, saving: false });
          }
        } finally {
          release?.();
        }
      });
    }
  }

  private publish(snapshot: DraftSnapshot): void {
    Atom.batch(() => this.registry.set(this.snapshot, snapshot));
  }
}

function markSubmitted(current: DraftSnapshot, capture: ProductSettingsCapture): DraftSnapshot {
  const submitted = Object.fromEntries(Object.entries(capture.edits).map(([key, edit]) => [key, edit.revision]));
  return { ...current, pending: Object.keys(submitted).length > 0, submitted: Object.freeze(submitted) };
}

function settleSubmitted(current: DraftSnapshot, capture: ProductSettingsCapture): DraftSnapshot {
  const submitted = { ...current.submitted };

  for (const [key, edit] of Object.entries(capture.edits)) {
    if (submitted[key] === edit.revision) {
      delete submitted[key];
    }
  }

  return {
    ...current,
    pending: Object.keys(submitted).length > 0,
    submitted: Object.freeze(submitted),
    ...rebaseResets(current.committed, current.edits, current.resets, submitted),
  };
}

function rebaseResets(
  committed: Readonly<Record<string, unknown>>,
  edits: Readonly<Record<string, ProductSettingsEdit>>,
  resets: Readonly<Record<string, number>>,
  submitted: Readonly<Record<string, number>>,
) {
  let retained = { ...edits };
  const pending = { ...resets };

  for (const [key, revision] of Object.entries(resets)) {
    if (!Object.hasOwn(submitted, key) || (Object.hasOwn(committed, key) && committed[key] != null)) {
      retained = { ...retained, [key]: Object.freeze({ value: null, revision }) };
      delete pending[key];
    }
  }

  return { edits: Object.freeze(retained), resets: Object.freeze(pending) };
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
