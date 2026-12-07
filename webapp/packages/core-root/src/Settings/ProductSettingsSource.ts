/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, type Scope } from 'effect';
import { createAtom } from 'mobx';

import { SettingsSource, SettingsResolverSource, type IEditableSettingsSource, type ISettingsResolverSource } from '@cloudbeaver/core-settings';

import type { ServerSettingsService } from './ServerSettingsService.js';
import { ProductSettingsDraft } from './ProductSettingsDraft.js';

export class ProductSettingsSource extends SettingsSource implements IEditableSettingsSource {
  private readonly observation = createAtom('Product settings draft');
  private published: ProductSettingsDraft['current'];
  private closed = false;

  private constructor(
    readonly draft: ProductSettingsDraft,
    private readonly committed: ServerSettingsService,
  ) {
    super();
    this.published = draft.presented;
  }

  static make(draft: ProductSettingsDraft, committed: ServerSettingsService) {
    return Effect.gen(function* acquireProductSettingsSource() {
      const source = new ProductSettingsSource(draft, committed);
      yield* Effect.acquireRelease(
        Effect.sync(() =>
          draft.registry.subscribe(draft.presentation, current =>
            source.update(() => {
              source.published = current;
              source.observation.reportChanged();
            }),
          ),
        ),
        unsubscribe =>
          Effect.sync(() =>
            source.update(() => {
              source.closed = true;

              try {
                unsubscribe();
              } finally {
                source.observation.reportChanged();
              }
            }),
          ),
      );

      yield* Effect.acquireRelease(
        Effect.sync(() => draft.registry.subscribe(draft.writeAdmission, () => source.observation.reportChanged())),
        unsubscribe => Effect.sync(unsubscribe),
      );

      return source;
    });
  }

  private get view(): ProductSettingsDraft['current'] {
    this.observation.reportObserved();
    return this.published;
  }

  has(key: string): boolean {
    const { edits, resets, committed } = this.view;
    return Object.hasOwn(edits, key) || Object.hasOwn(resets, key) || Object.hasOwn(committed, key);
  }
  getValue(key: string): unknown {
    const { committed } = this.view;
    return Object.hasOwn(committed, key) ? committed[key] : undefined;
  }
  getEditedValue(key: string): unknown {
    const { edits, resets, committed } = this.view;

    if (Object.hasOwn(resets, key)) {
      return null;
    }

    if (Object.hasOwn(edits, key)) {
      return edits[key]!.value;
    }

    return Object.hasOwn(committed, key) ? committed[key] : undefined;
  }
  isEdited(key?: string): boolean {
    const { edits, resets, pending } = this.view;
    return key === undefined
      ? pending || Object.keys(edits).length > 0 || Object.keys(resets).length > 0
      : Object.hasOwn(edits, key) || Object.hasOwn(resets, key);
  }
  isReadOnly(_key?: string): boolean {
    void _key;
    return !this.active || !this.draft.canWrite;
  }
  get active(): boolean {
    this.observation.reportObserved();
    return !this.closed;
  }
  get isSaving(): boolean {
    return this.active && this.view.saving;
  }
  get canSave(): boolean {
    this.observation.reportObserved();
    return !this.closed && this.draft.canSave;
  }
  get revision(): number {
    return this.view.revision;
  }
  isOverrideDefaults(): boolean {
    return Object.keys(this.view.committed).length > 0;
  }
  setValue(key: string, value: unknown): void {
    if (this.isReadOnly(key)) {
      throw new Error('Product settings source is read-only');
    }

    this.draft.set(key, value);
  }
  resetValue(key: string): void {
    this.setValue(key, null);
  }
  clear(): void {
    this.draft.discard();
  }
  restoreDefaults(): void {
    if (this.isReadOnly()) {
      throw new Error('Product settings source is read-only');
    }

    this.draft.restoreDefaults();
  }
  save(): Promise<void> {
    if (!this.canSave) {
      return Promise.reject(new Error('Product settings source is read-only'));
    }

    return this.draft.save();
  }
  protected getSnapshot(): Record<string, unknown> {
    return settingsSnapshot(this.view);
  }

  resolver(resolver: SettingsResolverSource): Effect.Effect<ISettingsResolverSource & { dispose(): void }, never, Scope.Scope> {
    return Effect.gen({ self: this }, function* acquireProductSettingsResolver() {
      const view = new ProductSettingsResolver(resolver, this.committed, this);
      yield* Effect.addFinalizer(() => Effect.sync(() => view.dispose()));
      yield* Effect.sync(() => view.activate());

      return view;
    });
  }
}

function settingsSnapshot({ committed, edits, resets }: ProductSettingsDraft['current']): Record<string, unknown> {
  return {
    ...committed,
    ...Object.fromEntries(Object.entries(edits).map(([key, edit]) => [key, edit.value])),
    ...Object.fromEntries(Object.keys(resets).map(key => [key, null])),
  };
}

class ProductSettingsResolver extends SettingsResolverSource {
  constructor(
    private readonly parent: SettingsResolverSource,
    private readonly committed: ServerSettingsService,
    private readonly draft: ProductSettingsSource,
  ) {
    super();
  }

  activate(): void {
    this.add(this.parent);
    this.draft.onChange.next(this.onChange, data => ({ ...data, value: this.getEditedValue(data.key) }));
  }

  protected override get sources() {
    return super.sources.map(source => (source === this.committed ? this.draft : source));
  }

  dispose(): void {
    this.parent.onChange.removeNext(this.onChange);
    this.draft.onChange.removeNext(this.onChange);
  }
}
