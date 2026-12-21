/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable } from 'mobx';

import { DataContext, type DataContextGetter, type IDataContext } from '@cloudbeaver/core-data-context';
import type { ENotificationType } from '@cloudbeaver/core-events';
import { Executor, ExecutorInterrupter, type IExecutionContext, type IExecutionContextProvider, type IExecutor } from '@cloudbeaver/core-executor';
import { isArraysEqual, MetadataMap, uuid } from '@cloudbeaver/core-utils';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { DATA_CONTEXT_LOADABLE_STATE, loadableStateContext } from '@cloudbeaver/core-view';

import { DATA_CONTEXT_FORM_STATE } from './DATA_CONTEXT_FORM_STATE.js';
import type { FormBaseService } from './FormBaseService.js';
import { FormMode } from './FormMode.js';
import { formStateContext } from './formStateContext.js';
import type { IFormPart } from './IFormPart.js';
import type { IFormState } from './IFormState.js';

export class FormState<TState> implements IFormState<TState> {
  mode: FormMode;
  parts: MetadataMap<string, IFormPart<any>>;
  state: TState;

  statusMessage: string | string[] | null;
  statusType: ENotificationType | null;
  isReadOnly: boolean;

  savingPromise: Promise<any> | null;
  private disposal?: Promise<void>;

  get isDisabled(): boolean {
    return this.partsValues.some(part => part.isSaving || part?.isLoading?.());
  }

  get isSaving(): boolean {
    return this.partsValues.some(part => part.isSaving);
  }

  readonly id: string;
  readonly service: FormBaseService<TState, any>;
  readonly dataContext: IDataContext;

  readonly formStateTask: IExecutor<TState>;
  readonly loadedTask: IExecutor<IFormState<TState>>;
  readonly submitTask: IExecutor<IFormState<TState>>;
  readonly prepareTask: IExecutor<IFormState<TState>>;
  readonly formatTask: IExecutor<IFormState<TState>>;
  readonly validationTask: IExecutor<IFormState<TState>>;
  readonly disposeTask: IExecutor<IFormState<TState>>;

  constructor(formBaseService: FormBaseService<TState, any>, state: TState) {
    this.id = uuid();
    this.service = formBaseService;
    this.dataContext = new DataContext();

    this.mode = FormMode.Create;
    this.parts = new MetadataMap<string, any>();
    this.state = state;

    this.statusMessage = null;
    this.statusType = null;
    this.isReadOnly = false;
    this.savingPromise = null;

    this.formStateTask = new Executor<TState>(state, () => true);
    this.formStateTask.addCollection(formBaseService.onState).addPostHandler(this.updateFormState.bind(this));

    this.loadedTask = new Executor(this as IFormState<TState>, () => true);
    this.loadedTask.addCollection(formBaseService.onLoaded).next(this.formStateTask);

    this.formatTask = new Executor(this as IFormState<TState>, () => true);
    this.formatTask.addCollection(formBaseService.onFormat);

    this.prepareTask = new Executor(this as IFormState<TState>, () => true);
    this.prepareTask.addCollection(formBaseService.onPrepare).before(this.formatTask);

    this.validationTask = new Executor(this as IFormState<TState>, () => true);
    this.validationTask.addCollection(formBaseService.onValidate).before(this.prepareTask);

    this.submitTask = new Executor(this as IFormState<TState>, () => true);
    this.submitTask.addCollection(formBaseService.onSubmit).before(this.validationTask);

    this.disposeTask = new Executor(this as IFormState<TState>, () => true);

    this.dataContext.set(DATA_CONTEXT_LOADABLE_STATE, loadableStateContext(), this.id);
    this.dataContext.set(DATA_CONTEXT_FORM_STATE, this, this.id);

    makeObservable<this, 'updateFormState'>(this, {
      mode: observable,
      parts: observable.ref,
      savingPromise: observable.ref,
      state: observable,
      isSaving: computed,
      exception: computed,
      isDisabled: computed,
      setMode: action,
      setPartsState: action,
      setState: action,
      updateFormState: action,
      isChanged: computed,
      partsValues: computed<IFormPart<any>[]>({
        equals: isArraysEqual,
      }),
      isError: computed,
      isCancelled: computed,
    });
  }

  get partsValues(): IFormPart<any>[] {
    return Array.from(this.parts.values());
  }

  get exception(): Error | (Error | null)[] | null {
    return this.partsValues
      .map(part => part?.exception)
      .flat()
      .filter(isNotNullDefined);
  }

  get isError(): boolean {
    return this.partsValues.some(part => part.isError());
  }

  get isCancelled(): boolean {
    return this.partsValues.some(part => part?.isCancelled?.());
  }

  get isChanged(): boolean {
    return this.partsValues.some(part => part.isChanged);
  }

  getPart<T extends IFormPart<any>>(getter: DataContextGetter<T>, init: (context: IDataContext, id: string) => T): T {
    return this.parts.get(getter.id, () => {
      if (this.dataContext.has(getter)) {
        return this.dataContext.get(getter)!;
      }

      const part = init(this.dataContext, this.id);
      this.dataContext.set(getter, part, this.id);

      return part;
    }) as T;
  }

  cancel(): void {
    const loaders = this.dataContext.get(DATA_CONTEXT_LOADABLE_STATE)!.loaders;

    for (const loader of loaders) {
      if (loader.isCancelled?.() !== true) {
        loader.cancel?.();
      }
    }
  }

  reset(): void {
    for (const part of this.parts.values()) {
      part.reset();
    }
  }

  setMode(mode: FormMode): this {
    this.mode = mode;
    return this;
  }

  setPartsState(state: MetadataMap<string, any>): this {
    this.parts = state;
    return this;
  }

  setState(state: TState): this {
    this.state = state;
    return this;
  }

  async save(providedContext?: IExecutionContext<IFormState<TState>>): Promise<boolean> {
    if (this.disposal || this.savingPromise) {
      return false;
    }

    try {
      this.savingPromise = this.submitTask.execute(this, providedContext);
      const context = await this.savingPromise;

      if (this.disposal || ExecutorInterrupter.isInterrupted(context)) {
        return false;
      }

      return true;
    } catch {
    } finally {
      this.savingPromise = null;
    }

    return false;
  }

  private updateFormState(data: TState, contexts: IExecutionContextProvider<TState>): void {
    const context = contexts.getContext(formStateContext);

    if (this.mode === FormMode.Create) {
      context.markEdited();
    }

    this.statusMessage = context.statusMessage;
    this.statusType = context.statusType;
    this.isReadOnly = context.readonly;
  }

  dispose(): Promise<void> {
    return (this.disposal ??= Promise.resolve().then(() => this.releaseParts()));
  }

  private async releaseParts(): Promise<void> {
    await this.savingPromise?.catch(() => undefined);
    const errors: unknown[] = [];

    for (const part of this.parts.values()) {
      try {
        await part.dispose();
      } catch (error) {
        errors.push(error);
      }
    }

    try {
      await this.disposeTask.execute(this);
    } catch (error) {
      errors.push(error);
    }

    if (errors.length) {
      throw errors.length === 1 ? errors[0] : new AggregateError(errors);
    }
  }
}
