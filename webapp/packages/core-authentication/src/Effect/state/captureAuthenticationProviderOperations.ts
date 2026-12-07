/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { getAuthProviderConfigurations, saveAuthProviderConfiguration } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { AuthenticationProviders } from '../domain/AuthenticationProviders.js';

interface IAuthenticationProviderOperations {
  readonly current: () => boolean;
  readonly assertCurrent: () => void;
  readonly listConfigurations: (
    input: getAuthProviderConfigurations.Variables,
    enter: () => void,
  ) => Promise<getAuthProviderConfigurations.Result['configurations']>;
  readonly save: (
    input: saveAuthProviderConfiguration.Variables,
    enter: () => void,
  ) => Promise<saveAuthProviderConfiguration.Result['configuration']>;
  readonly delete: (id: string, enter: () => void) => Promise<boolean>;
}

const providers = AuthenticationProviders.layer.pipe(Layer.provide(AuthenticationApi.layer));

export function captureAuthenticationProviderOperations(session: EffectSession | undefined): IAuthenticationProviderOperations {
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

  if (!session || !transport) {
    throw new Error('The authentication provider session is unavailable');
  }

  const current = () => session.active && session.registry.get(sessionGraphQLTransport) === transport;
  const assertCurrent = () => {
    if (!current()) {
      throw new Error('The authentication provider operation was superseded');
    }
  };

  const request = <A, E>(operation: Effect.Effect<A, E, AuthenticationProviders>, enter?: () => void) =>
    operation.pipe(
      Effect.provide(providers),
      Effect.provide(transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, {
        enter: () => {
          assertCurrent();
          enter?.();
        },
      }),
    );

  const read = async <A, E>(operation: Effect.Effect<A, E, AuthenticationProviders>, enter?: () => void): Promise<A> => {
    assertCurrent();
    const result = await Effect.runPromise(session.run(request(operation, enter)));
    assertCurrent();
    enter?.();

    return result;
  };

  const write = <A, E>(operation: Effect.Effect<A, E, AuthenticationProviders>, enter: () => void) => Effect.runPromise(request(operation, enter));

  return {
    current,
    assertCurrent,
    listConfigurations: (input, enter) =>
      read(
        Effect.flatMap(AuthenticationProviders, catalog => catalog.readConfigurationsFresh(input)),
        enter,
      ),
    save: (input, enter) =>
      write(
        Effect.flatMap(AuthenticationProviders, catalog => catalog.saveConfiguration(input)),
        enter,
      ),
    delete: (id, enter) =>
      write(
        Effect.flatMap(AuthenticationProviders, catalog => catalog.deleteConfiguration({ id })),
        enter,
      ),
  };
}
