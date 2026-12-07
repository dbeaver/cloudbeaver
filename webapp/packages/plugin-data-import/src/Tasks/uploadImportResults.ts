/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { UploadProgressEvent } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, GraphQLTransport, ImportResultUpload, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { dataTransferImportDataIntoResults } from '@cloudbeaver/core-sdk/effect/data-transfer';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const client = GraphQLClient.make(GraphQLGroup.make(dataTransferImportDataIntoResults));

export function uploadImportResults(
  session: EffectSession,
  input: dataTransferImportDataIntoResults.Variables,
  file: File,
  onProgress: (event: UploadProgressEvent) => void,
  signal: AbortSignal,
): Promise<string> {
  const assertCurrent = () => {
    if (!session.active) {
      throw new Error('The data transfer session is no longer active');
    }
  };

  const transfer = Effect.gen(function* importResults() {
    const transport = yield* Atom.get(sessionGraphQLTransport);

    if (!transport) {
      return yield* Effect.fail(new Error('The data transfer session has no GraphQL transport'));
    }

    return yield* Effect.gen(function* submitAndUpload() {
      const api = yield* client;
      const upload = yield* ImportResultUpload;
      const { taskInfo } = yield* api.dataTransferImportDataIntoResults(input);
      yield* Effect.try(assertCurrent);
      yield* upload.upload(taskInfo.id, file, event => {
        if (session.active) {
          onProgress(event);
        }
      });

      return taskInfo.id;
    }).pipe(Effect.provide(transport.protocolLayer), Effect.provide(ImportResultUpload.layer), Effect.provideService(GraphQLTransport, transport));
  });

  return Effect.runPromise(session.run(Effect.provideService(transfer, GraphQLRequestAdmission, { enter: assertCurrent })), { signal });
}
