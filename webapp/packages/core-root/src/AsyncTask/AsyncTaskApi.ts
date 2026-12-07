/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { asyncTaskCancel, getAsyncTaskInfo } from '@cloudbeaver/core-sdk/effect/root';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class AsyncTaskApi extends Context.Service<AsyncTaskApi>()('cloudbeaver/AsyncTaskApi', {
  make: Effect.gen(function* makeAsyncTaskApi() {
    const client = yield* GraphQLClient.make(GraphQLGroup.make(getAsyncTaskInfo, asyncTaskCancel));

    return {
      read: (taskId: string, removeOnFinish: boolean) =>
        client.getAsyncTaskInfo({ taskId, removeOnFinish }).pipe(Effect.map(result => result.taskInfo)),
      cancel: (taskId: string) => client.asyncTaskCancel({ taskId }).pipe(Effect.asVoid),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
