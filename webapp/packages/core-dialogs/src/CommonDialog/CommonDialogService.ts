/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';

import { injectable } from '@cloudbeaver/core-di';
import { uuid } from '@cloudbeaver/core-utils';

export type DialogOptions = {
  persistent?: boolean;
};

export type DialogComponentProps<TPayload = void, TResult = void> = {
  visible: boolean;
  payload: TPayload;
  options?: DialogOptions;
  resolveDialog: (result?: TResult) => void;
  rejectDialog: (result?: TResult) => void; // the dialog was closed by cancel button or backdrop click
  className?: string;
};

export type DialogComponent<TPayload = void, TResult = void> = React.FC<DialogComponentProps<TPayload, TResult>>;

export enum DialogueStateResult {
  Resolved,
  Rejected,
}

export type DialogInternal<TResult> = {
  id: string;
  component: DialogComponent<any, any>;
  payload: any;
  options?: DialogOptions;
  resolve: (result: DialogResult<TResult>) => void;
  promise: Promise<DialogResult<TResult>>;
};

export type DialogResult<TResult = void> = {
  status: DialogueStateResult;
  result?: TResult;
};

@injectable()
export class CommonDialogService {
  private readonly stack = AtomRef.make<readonly DialogInternal<any>[]>([]);
  private retired = false;
  readonly subscribe = (listener: () => void): (() => void) => this.stack.subscribe(listener);
  readonly getSnapshot = (): readonly DialogInternal<any>[] => this.stack.value;

  get dialogs(): readonly DialogInternal<any>[] {
    return this.stack.value;
  }

  // note that if dialog is closed by user it will be resolved with DialogueStateResult.Rejected
  open<TPayload, TResult>(component: DialogComponent<TPayload, TResult>, payload: TPayload, options?: DialogOptions): Promise<DialogResult<TResult>> {
    if (this.retired) {
      return Promise.resolve({ status: DialogueStateResult.Rejected });
    }

    let _resolve: (value: DialogResult<TResult>) => void;

    const promise = new Promise<DialogResult<TResult>>(resolve => {
      _resolve = resolve;
    });

    const dialogInternal: DialogInternal<TResult> = {
      id: uuid(),
      component,
      payload,
      resolve: _resolve!,
      options,
      promise,
    };

    // Components and payloads may reference the entire live application graph.
    this.stack.set([...this.dialogs, Equal.byReferenceUnsafe(dialogInternal)]);

    return promise;
  }

  rejectDialog<TResult>(promise: Promise<DialogResult<TResult>>, result?: TResult): void {
    const dialog = this.dialogs.find(internal => internal.promise === promise);

    if (dialog) {
      dialog.resolve({ status: DialogueStateResult.Rejected, result });
      this.removeDialog(dialog);
    }
  }

  /** Please avoid using this function, it can lead to the unpredictable behavior */
  rejectAll(): void {
    const active = this.dialogs;

    if (!active.length) {
      return;
    }

    this.stack.set([]);

    for (const dialog of active) {
      dialog.resolve({ status: DialogueStateResult.Rejected });
    }
  }

  dispose(): void {
    this.retired = true;
    this.rejectAll();
  }

  resolveDialog<TResult>(promise: Promise<DialogResult<TResult>>, result?: TResult): void {
    const dialog = this.dialogs.find(internal => internal.promise === promise);

    if (dialog) {
      dialog.resolve({
        status: DialogueStateResult.Resolved,
        result,
      });

      this.removeDialog(dialog);
    }
  }

  private removeDialog(dialog: DialogInternal<any>) {
    this.stack.set(this.dialogs.filter(entry => entry !== dialog));
  }
}
