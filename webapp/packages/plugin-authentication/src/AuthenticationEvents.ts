/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import {
  Executor,
  type ExecutorDataFilter,
  type ExecutorDataMap,
  type IExecutorHandler,
  type IExecutorHandlersCollection,
} from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { NavigationService } from '@cloudbeaver/core-ui';

import type { AuthEventType } from './AuthenticationService.js';

export interface IAuthenticationBeforeLinks<T> {
  readonly target: IExecutorHandlersCollection<T>;
  readonly map: ExecutorDataMap<AuthEventType, T>;
  readonly beforeLogin: ExecutorDataFilter<AuthEventType>;
  readonly beforeLogout: ExecutorDataFilter<AuthEventType>;
}

export interface IAuthenticationLoginRegistration {
  isActive(): boolean;
  release(): void;
}

class AuthenticationEventInputs extends Context.Service<
  AuthenticationEventInputs,
  { readonly navigationTask: NavigationService['navigationTask']; readonly isAnonymous: () => boolean }
>()('cloudbeaver/AuthenticationEventInputs') {}

function createAuthenticationEvents(navigationTask: NavigationService['navigationTask'], isAnonymous: () => boolean) {
  const onLogout = new Executor<AuthEventType>();
  const onLogin = new Executor<AuthEventType>();
  onLogout.before(navigationTask);
  onLogin.before(navigationTask, undefined, isAnonymous);

  return { onLogout, onLogin };
}

export class AuthenticationEvents extends Context.Service<AuthenticationEvents>()('cloudbeaver/AuthenticationEvents', {
  make: Effect.gen(function* makeAuthenticationEvents() {
    const { navigationTask, isAnonymous } = yield* AuthenticationEventInputs;
    const events = createAuthenticationEvents(navigationTask, isAnonymous);
    let active = true;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;

        for (const event of [events.onLogout, events.onLogin]) {
          event.handlers.length = 0;
          event.postHandlers.length = 0;
          event.collections.length = 0;
          event.chain.length = 0;
          event.contextCreators.clear();
          event.setInitialDataGetter(null);
        }
      }),
    );

    return { ...events, isActive: () => active };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = createAuthenticationEvents;
}

export function retainAuthenticationBeforeLinks<T>(
  { onLogin, onLogout }: Pick<Context.Service.Shape<typeof AuthenticationEvents>, 'onLogin' | 'onLogout'>,
  { target, map, beforeLogin, beforeLogout }: IAuthenticationBeforeLinks<T>,
  isActive?: () => boolean,
): () => void {
  let attached = true;

  function attach(executor: Executor<AuthEventType>, filter: ExecutorDataFilter<AuthEventType>): () => void {
    const guarded: ExecutorDataFilter<AuthEventType> = isActive ? (event, context) => attached && isActive() && filter(event, context) : filter;
    executor.before(target, map, guarded);

    return () => {
      const index = executor.chain.findIndex(link => link.executor === target && link.filter === guarded && link.type === 'before');

      if (index !== -1) {
        executor.chain.splice(index, 1);
      }
    };
  }

  const detachLogin = attach(onLogin, beforeLogin);
  const detachLogout = attach(onLogout, beforeLogout);

  return () => {
    attached = false;
    detachLogin();
    detachLogout();
  };
}

export function retainAuthenticationLoginHandler(
  onLogin: Executor<AuthEventType>,
  handler: IExecutorHandler<AuthEventType>,
  isActive?: () => boolean,
): IAuthenticationLoginRegistration {
  let attached = true;
  const isCurrent = () => attached && (isActive?.() ?? true);
  const loginHandler: IExecutorHandler<AuthEventType> = isActive ? (event, context) => (isCurrent() ? handler(event, context) : undefined) : handler;
  onLogin.addHandler(loginHandler);

  return {
    isActive: isCurrent,
    release() {
      if (attached) {
        attached = false;
        onLogin.removeHandler(loginHandler);
      }
    },
  };
}

export function acquireAuthenticationEvents(
  registration: ApplicationRegistration,
  navigationTask: NavigationService['navigationTask'],
  isAnonymous: () => boolean,
): Context.Service.Shape<typeof AuthenticationEvents> & {
  registerLoginHandler(handler: IExecutorHandler<AuthEventType>): IAuthenticationLoginRegistration;
  retainBeforeLinks<T>(links: IAuthenticationBeforeLinks<T>): () => void;
} {
  const inputs = Context.make(AuthenticationEventInputs, { navigationTask, isAnonymous });
  const events = Context.get(registration.acquire(AuthenticationEvents.layer, inputs), AuthenticationEvents);

  return {
    ...events,
    registerLoginHandler(handler) {
      let login: IAuthenticationLoginRegistration | undefined;
      const release = () => {
        const current = login;
        login = undefined;
        current?.release();
      };

      if (events.isActive()) {
        const contribution = Layer.effectDiscard(
          Effect.acquireRelease(
            Effect.sync(() => {
              login = retainAuthenticationLoginHandler(events.onLogin, handler, events.isActive);
            }),
            () => Effect.sync(release),
          ),
        );

        registration.acquire(contribution, Context.empty());
      }

      return { isActive: () => login?.isActive() ?? false, release };
    },
    retainBeforeLinks(links) {
      if (!events.isActive()) {
        return () => {};
      }

      let detach: (() => void) | undefined;
      const release = () => {
        const current = detach;
        detach = undefined;
        current?.();
      };

      const contribution = Layer.effectDiscard(
        Effect.acquireRelease(
          Effect.sync(() => {
            detach = retainAuthenticationBeforeLinks(events, links, events.isActive);
          }),
          () => Effect.sync(release),
        ),
      );

      registration.acquire(contribution, Context.empty());

      return release;
    },
  };
}
