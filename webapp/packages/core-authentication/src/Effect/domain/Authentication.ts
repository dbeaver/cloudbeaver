/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type {
  asyncTaskCancel,
  authLogin,
  authLogout,
  federatedLogin,
  getAsyncTaskInfo,
  getAuthStatus,
} from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';

export class Authentication extends Context.Service<Authentication>()('cloudbeaver/Authentication', {
  make: Effect.gen(function* makeAuthentication() {
    const api = yield* AuthenticationApi;

    return {
      login: (input: authLogin.Variables) => Effect.map(api.authLogin(input), result => result.authInfo),
      logout: (input: authLogout.Variables = {}) => Effect.map(api.authLogout(input), result => result.result),
      requestFederatedLogin: (input: federatedLogin.Variables) => Effect.map(api.federatedLogin(input), result => result.result),
      readStatusFresh: (input: getAuthStatus.Variables) => Effect.map(api.getAuthStatus(input), result => result.authInfo),
      readFederatedTaskFresh: (input: getAsyncTaskInfo.Variables) => Effect.map(api.getAsyncTaskInfo(input), result => result.taskInfo),
      cancelFederatedTask: (input: asyncTaskCancel.Variables) => Effect.map(api.asyncTaskCancel(input), result => result.result),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
