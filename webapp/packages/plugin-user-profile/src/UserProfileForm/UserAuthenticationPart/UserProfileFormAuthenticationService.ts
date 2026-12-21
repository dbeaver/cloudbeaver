/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import { changeLocalPassword } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect } from 'effect';

import type { IUserProfileFormAuthenticationState } from './IUserProfileFormAuthenticationState.js';

export class UserProfileFormAuthenticationService {
  private readonly draft = AtomRef.make<Readonly<IUserProfileFormAuthenticationState>>({ oldPassword: '', password: '', repeatedPassword: '' });
  readonly getSnapshot = (): Readonly<IUserProfileFormAuthenticationState> => this.draft.value;
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);
  private submission?: object;

  edit(field: keyof IUserProfileFormAuthenticationState, value: string): void {
    this.draft.set({ ...this.draft.value, [field]: value.trim() });
  }

  isEdited(): boolean {
    const state = this.draft.value;
    return !!(state.oldPassword || state.password || state.repeatedPassword);
  }

  reset(): void {
    this.submission = undefined;
    this.draft.set({ oldPassword: '', password: '', repeatedPassword: '' });
  }

  async submit(session: EffectSession): Promise<boolean> {
    if (!session.active || this.submission) {
      return false;
    }

    const token = {};
    this.submission = token;
    const draft = this.draft.value;
    const current = () => session.active && this.submission === token && this.draft.value === draft;

    try {
      await Effect.runPromise(changeLocalPassword(session, draft.oldPassword, draft.password, current));

      if (!current()) {
        return false;
      }

      this.reset();

      return true;
    } catch (error) {
      if (!current()) {
        return false;
      }

      throw error;
    } finally {
      if (this.submission === token) {
        this.submission = undefined;
      }
    }
  }
}
