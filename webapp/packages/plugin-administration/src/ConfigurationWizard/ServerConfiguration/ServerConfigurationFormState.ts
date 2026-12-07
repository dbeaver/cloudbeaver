/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { DataContext, type DataContextGetter, type IDataContext } from '@cloudbeaver/core-data-context';
import type { ENotificationType } from '@cloudbeaver/core-events';
import {
  Executor,
  ExecutorInterrupter,
  type IExecutionContext,
  type IExecutionContextProvider,
  type IExecutor,
  type IExecutorHandlersCollection,
} from '@cloudbeaver/core-executor';
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';
import { DATA_CONTEXT_FORM_STATE, FormMode, formStateContext, type FormBaseService, type IFormPart, type IFormState } from '@cloudbeaver/core-ui';
import { type MetadataMap, uuid } from '@cloudbeaver/core-utils';
import { DATA_CONTEXT_LOADABLE_STATE, loadableStateContext } from '@cloudbeaver/core-view';
import { Atom } from 'effect/reactivity';

import { DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import type { ConfigurationEditor } from './ConfigurationEditor.js';
import { type ConfigurationFormPresentation, formIsSaving, formPartsChanged } from './ConfigurationFormPresentation.js';

export class ServerConfigurationFormState implements IFormState<null> {
  readonly id = uuid();
  readonly dataContext = new DataContext();
  state: null = null;
  private closing: Promise<void> | undefined;
  private readonly operations = new Set<Promise<unknown>>();

  readonly formStateTask: IExecutor<null> = new ConfigurationFormExecutor<null>(this, null);
  readonly loadedTask: IExecutor<IFormState<null>> = new ConfigurationFormExecutor<IFormState<null>>(this, this);
  readonly submitTask: IExecutor<IFormState<null>> = new ConfigurationFormExecutor<IFormState<null>>(this, this);
  readonly prepareTask: IExecutor<IFormState<null>> = new ConfigurationFormExecutor<IFormState<null>>(this, this);
  readonly formatTask: IExecutor<IFormState<null>> = new ConfigurationFormExecutor<IFormState<null>>(this, this);
  readonly validationTask: IExecutor<IFormState<null>> = new ConfigurationFormExecutor<IFormState<null>>(this, this);
  readonly disposeTask: IExecutor<IFormState<null>> = new Executor<IFormState<null>>(this, () => true);

  constructor(
    readonly service: FormBaseService<null, any>,
    readonly configuration: ConfigurationSession,
    readonly editor: ConfigurationEditor,
    private readonly closeEditor: () => Promise<void>,
    createPrimaryPart: (form: ServerConfigurationFormState) => ServerConfigurationFormPart,
    private readonly presentation: ConfigurationFormPresentation,
  ) {
    this.formStateTask.addCollection(service.onState).addPostHandler((_data, contexts) => this.updateStatus(contexts));
    this.loadedTask.addCollection(service.onLoaded).next(this.formStateTask);
    this.formatTask.addCollection(service.onFormat);
    this.prepareTask.addCollection(service.onPrepare).before(this.formatTask);
    this.validationTask.addCollection(service.onValidate).before(this.prepareTask);
    this.submitTask.addCollection(service.onSubmit).before(this.validationTask);
    this.dataContext.set(DATA_CONTEXT_LOADABLE_STATE, loadableStateContext(), this.id);
    this.dataContext.set(DATA_CONTEXT_FORM_STATE, this, this.id);

    const part = createPrimaryPart(this);

    try {
      this.getPart(DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART, () => part);
    } catch (cause) {
      try {
        part.dispose();
      } catch (cleanup) {
        throw new AggregateError([cause, cleanup], 'Configuration form part registration failed');
      }

      throw cause;
    }
  }

  get current(): boolean {
    return !this.presentation.current.retired && this.editor.isActive;
  }

  get actions(): ConfigurationFormPresentation['actions'] {
    return this.presentation.actions;
  }

  get mode(): FormMode {
    return this.presentation.current.mode;
  }

  set mode(value: FormMode) {
    this.presentation.update({ mode: value });
  }

  get parts(): MetadataMap<string, IFormPart<any>> {
    return this.presentation.current.parts;
  }

  set parts(value: MetadataMap<string, IFormPart<any>>) {
    this.presentation.update({ parts: value });
  }

  get statusMessage(): string | string[] | null {
    return this.presentation.current.statusMessage;
  }

  set statusMessage(value: string | string[] | null) {
    this.presentation.update({ statusMessage: value });
  }

  get statusType(): ENotificationType | null {
    return this.presentation.current.statusType;
  }

  set statusType(value: ENotificationType | null) {
    this.presentation.update({ statusType: value });
  }

  get isReadOnly(): boolean {
    return this.presentation.current.isReadOnly;
  }

  set isReadOnly(value: boolean) {
    this.presentation.update({ isReadOnly: value });
  }

  get savingPromise(): Promise<boolean> | null {
    return this.presentation.current.savingPromise;
  }

  set savingPromise(value: Promise<boolean> | null) {
    this.presentation.update({ savingPromise: value });
  }

  get readSignal(): AbortSignal {
    return this.editor.readSignal;
  }

  get partsValues(): IFormPart<any>[] {
    return [...this.parts.values()];
  }
  get isDisabled(): boolean {
    return this.presentation.current.retired || this.partsValues.some(part => part.isSaving || part.isLoading());
  }
  get isSaving(): boolean {
    return formIsSaving(this.presentation.current);
  }
  get exception(): (Error | null)[] {
    return this.partsValues.flatMap(part => part.exception ?? []).filter(error => error !== null);
  }
  get isError(): boolean {
    return this.partsValues.some(part => part.isError());
  }
  get isCancelled(): boolean {
    return this.partsValues.some(part => part.isCancelled?.());
  }
  get isChanged(): boolean {
    return formPartsChanged(this.presentation.current);
  }

  assertActive(): void {
    if (this.presentation.current.retired) {
      throw new Error('Configuration form has been retired');
    }

    this.editor.assertActive();
  }

  retire(): void {
    if (this.presentation.current.retired) {
      return;
    }

    Atom.batch(() => {
      try {
        this.presentation.update({ retired: true });
      } finally {
        this.editor.retire();
      }
    });
  }

  runOperation<A>(operation: () => A | Promise<A>): Promise<A> {
    try {
      this.assertActive();
    } catch (cause) {
      return Promise.reject(cause);
    }

    const pending = Promise.resolve()
      .then(() => {
        this.assertActive();
        return operation();
      })
      .then(result => {
        this.assertActive();
        return result;
      });

    this.operations.add(pending);
    void pending.then(
      () => this.operations.delete(pending),
      () => this.operations.delete(pending),
    );

    return pending;
  }

  getPart<T extends IFormPart<any>>(getter: DataContextGetter<T>, init: (context: IDataContext, id: string) => T): T {
    return this.parts.get(getter.id, () => {
      this.assertActive();

      if (this.dataContext.has(getter)) {
        return this.dataContext.get(getter)!;
      }

      const part = init(this.dataContext, this.id);
      this.dataContext.set(getter, part, this.id);

      return part;
    }) as T;
  }

  save(context?: IExecutionContext<IFormState<null>>): Promise<boolean> {
    if (!this.current || this.isSaving) {
      return Promise.resolve(false);
    }

    const saving = this.runOperation(async () => {
      const result = await this.submitTask.execute(this, context);
      return !ExecutorInterrupter.isInterrupted(result);
    }).catch(() => false);

    this.savingPromise = saving;

    void saving.then(() => {
      if (this.savingPromise === saving) {
        this.savingPromise = null;
      }
    });

    return saving;
  }

  reset(): void {
    this.assertActive();

    for (const part of this.parts.values()) {
      part.reset();
    }
  }

  cancel(): void {
    for (const loader of this.dataContext.get(DATA_CONTEXT_LOADABLE_STATE)!.loaders) {
      if (!loader.isCancelled?.()) {
        loader.cancel?.();
      }
    }
  }

  setMode(mode: FormMode): this {
    this.assertActive();
    this.mode = mode;

    return this;
  }

  setPartsState(parts: MetadataMap<string, any>): this {
    this.assertActive();
    this.parts = parts;

    return this;
  }

  setState(_state: null): this {
    void _state;
    this.assertActive();

    return this;
  }

  dispose(): Promise<void> {
    if (this.closing) {
      return this.closing;
    }

    const failures: unknown[] = [];
    const closing = Promise.resolve().then(() => this.release(failures));
    this.closing = closing;

    try {
      this.retire();
    } catch (cause) {
      failures.push(cause);
    }

    return closing;
  }

  private updateStatus(contexts: IExecutionContextProvider<null>): void {
    this.assertActive();
    const context = contexts.getContext(formStateContext);

    if (this.mode === FormMode.Create) {
      context.markEdited();
    }

    this.presentation.update({
      statusMessage: context.statusMessage,
      statusType: context.statusType,
      isReadOnly: context.readonly,
    });
  }

  private async release(failures: unknown[]): Promise<void> {
    try {
      await this.editor.interruptOperations();
    } catch (cause) {
      failures.push(cause);
    }

    while (this.operations.size) {
      await Promise.allSettled([...this.operations]);
    }

    for (const part of this.parts.values()) {
      try {
        await part.dispose();
      } catch (cause) {
        failures.push(cause);
      }
    }

    try {
      await this.disposeTask.execute(this);
    } catch (cause) {
      failures.push(cause);
    }

    try {
      this.dataContext.deleteForId(this.id);
    } catch (cause) {
      failures.push(cause);
    }

    try {
      this.parts.clear();
    } catch (cause) {
      failures.push(cause);
    }

    try {
      await this.closeEditor();
    } catch (cause) {
      failures.push(cause);
    }

    if (failures.length === 1) {
      throw failures[0];
    }

    if (failures.length > 1) {
      throw new AggregateError(failures, 'Configuration form cleanup failed');
    }
  }
}

class ConfigurationFormExecutor<T> extends Executor<T> {
  constructor(
    private readonly owner: ServerConfigurationFormState,
    data: T,
  ) {
    super(data, () => true);
  }

  override execute(
    data: T,
    context?: IExecutionContext<T>,
    scope?: IExecutorHandlersCollection<T> | IExecutorHandlersCollection<T>[],
  ): Promise<IExecutionContextProvider<T>> {
    return this.owner.runOperation(() => super.execute(data, context, scope));
  }

  override executeScope(
    data: T,
    scope?: IExecutorHandlersCollection<T> | IExecutorHandlersCollection<T>[],
    context?: IExecutionContext<T>,
  ): Promise<IExecutionContextProvider<T>> {
    return this.owner.runOperation(() => super.executeScope(data, scope, context));
  }
}
