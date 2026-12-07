/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ENotificationType } from '@cloudbeaver/core-events';
import { FormMode, type IFormPart } from '@cloudbeaver/core-ui';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';
import { comparer, createAtom, reaction, untracked } from 'mobx';

interface FormControlState {
  readonly mode: FormMode;
  readonly parts: MetadataMap<string, IFormPart<any>>;
  readonly statusMessage: string | string[] | null;
  readonly statusType: ENotificationType | null;
  readonly isReadOnly: boolean;
  readonly savingPromise: Promise<boolean> | null;
  readonly retired: boolean;
}

interface FormActions {
  readonly isChanged: boolean;
  readonly isSaving: boolean;
}

export class ConfigurationFormPresentation {
  private readonly controls = Atom.make<FormControlState>({
    mode: FormMode.Create,
    parts: new MetadataMap<string, IFormPart<any>>(),
    statusMessage: null,
    statusType: null,
    isReadOnly: false,
    savingPromise: null,
    retired: false,
  });
  private readonly observation = createAtom('Configuration form controls');
  private detached?: FormControlState;
  private releaseActions?: () => void;

  readonly actions = Atom.make<FormActions>(get => {
    if (this.detached) {
      return { isChanged: false, isSaving: false };
    }

    const state = get(this.controls);
    const read = () => ({ isChanged: formPartsChanged(state), isSaving: formIsSaving(state) });
    let published = untracked(read);
    let initialized = false;
    const release = reaction(
      read,
      value => {
        if (!comparer.shallow(published, value)) {
          published = value;

          if (initialized) {
            get.setSelf(value);
          }
        }
      },
      { equals: comparer.shallow, fireImmediately: true },
    );

    this.releaseActions = release;
    get.addFinalizer(() => {
      if (this.releaseActions === release) {
        this.releaseActions = undefined;
      }

      release();
    });

    initialized = true;

    return published;
  });

  private constructor(private readonly registry: AtomRegistry.AtomRegistry) {}

  static readonly make = Effect.gen(function* acquireConfigurationFormPresentation() {
    const registry = yield* AtomRegistry.AtomRegistry;
    const presentation = new ConfigurationFormPresentation(registry);

    yield* Effect.acquireRelease(
      Effect.sync(() => registry.subscribe(presentation.controls, () => presentation.observation.reportChanged(), { immediate: true })),
      unsubscribe =>
        Effect.sync(() => {
          try {
            presentation.detached = registry.get(presentation.controls);
          } finally {
            try {
              presentation.releaseActions?.();
            } finally {
              unsubscribe();
            }
          }
        }),
    );

    return presentation;
  });

  get current(): FormControlState {
    this.observation.reportObserved();
    return this.detached ?? this.registry.get(this.controls);
  }

  update(patch: Partial<FormControlState>): void {
    if (this.detached) {
      this.detached = { ...this.detached, ...patch };
      this.observation.reportChanged();
    } else {
      this.registry.update(this.controls, current => ({ ...current, ...patch }));
    }
  }
}

export function formPartsChanged({ parts }: FormControlState): boolean {
  return [...parts.values()].some(part => part.isChanged);
}

export function formIsSaving({ savingPromise, parts }: FormControlState): boolean {
  return savingPromise !== null || [...parts.values()].some(part => part.isSaving);
}
