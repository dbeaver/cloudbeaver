/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import { DetailsError, GQLError } from '@cloudbeaver/core-sdk';
import { errorOf } from '@cloudbeaver/core-utils';

import { ENotificationType, type IProcessNotificationSnapshot, type IProcessNotificationState } from './INotification.js';

export class ProcessNotificationController implements IProcessNotificationState {
  private readonly state = AtomRef.make<IProcessNotificationSnapshot>({ error: null, title: '', message: null, status: ENotificationType.Info });
  readonly subscribe = (listener: () => void): (() => void) => this.state.subscribe(listener);
  readonly getSnapshot = (): IProcessNotificationSnapshot => this.state.value;

  get error(): Error | null {
    return this.state.value.error;
  }
  get title(): string {
    return this.state.value.title;
  }
  get message(): string | null {
    return this.state.value.message;
  }
  get status(): ENotificationType {
    return this.state.value.status;
  }

  init(title: string, message: string | null = null): void {
    this.state.set({ status: ENotificationType.Loading, title, message, error: null });
  }

  resolve(title: string, message: string | null = null): void {
    this.state.set({ status: ENotificationType.Success, title, message, error: null });
  }

  reject(error: Error | GQLError, title?: string, message: string | null = null): void {
    const errorDetails = errorOf(error, DetailsError);

    this.state.set({
      status: ENotificationType.Error,
      title: title || errorDetails?.name || error.name,
      message: message || errorDetails?.message || error.message,
      error,
    });
  }

  setMessage(message: string | null): void {
    if (this.message !== message) {
      this.state.set({ ...this.state.value, message });
    }
  }
}
