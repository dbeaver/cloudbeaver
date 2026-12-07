/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Stream } from 'effect';
import { GraphQLClientError, GraphQLProtocol } from 'effect/graphql';
import { FetchHttpClient, HttpClient } from 'effect/http';

import { GraphQLRequestAdmission } from './transport/GraphQLRequestAdmission.js';

type AdmissionAwareFetch = {
  readonly dispatch: (
    input: Parameters<typeof globalThis.fetch>[0],
    options: RequestInit | undefined,
    enter: (() => void) | undefined,
  ) => Promise<Response>;
};

export function graphQLProtocolLayer(
  url: string,
  fetch: typeof globalThis.fetch | AdmissionAwareFetch,
): Layer.Layer<GraphQLProtocol.GraphQLProtocol> {
  const dispatch: AdmissionAwareFetch['dispatch'] =
    typeof fetch === 'function'
      ? (input, options, enter) => {
          enter?.();
          return fetch(input, options);
        }
      : fetch.dispatch;

  const http = Layer.effect(
    HttpClient.HttpClient,
    Effect.map(HttpClient.HttpClient, client =>
      HttpClient.transform(client, effect =>
        Effect.withFiber(fiber => {
          const override = Context.getOrUndefined(fiber.context, FetchHttpClient.Fetch);
          const admission = Context.getOrUndefined(fiber.context, GraphQLRequestAdmission);
          let settled: Promise<Response> | undefined;
          const execute: typeof globalThis.fetch = (input, options) => {
            options?.signal?.throwIfAborted();

            if (override) {
              admission?.enter();
              settled = override(input, options);
            } else {
              settled = dispatch(input, options, admission?.enter);
            }

            return settled;
          };

          return effect.pipe(
            Effect.provideService(FetchHttpClient.Fetch, execute),
            Effect.ensuring(
              Effect.suspend(() =>
                settled
                  ? Effect.promise(() =>
                      settled!.then(
                        () => undefined,
                        () => undefined,
                      ),
                    )
                  : Effect.void,
              ),
            ),
          );
        }),
      ),
    ),
  ).pipe(Layer.provide(FetchHttpClient.layer));

  return Layer.effect(
    GraphQLProtocol.GraphQLProtocol,
    Effect.map(GraphQLProtocol.makeHttp({ url }), protocol => ({
      ...protocol,
      subscribe: () =>
        Stream.fail(new GraphQLClientError.TransportError({ description: 'GraphQL subscriptions are not supported by this endpoint', fatal: true })),
    })),
  ).pipe(Layer.provide(http));
}
