/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { UploadProgressEvent } from '../../CustomGraphQLClient.js';
import { GraphQLTransport } from './GraphQLTransport.js';

export class ImportResultUpload extends Context.Service<ImportResultUpload>()('cloudbeaver/ImportResultUpload', {
  make: Effect.gen(function* makeImportResultUpload() {
    const transport = yield* GraphQLTransport;

    return {
      upload: (taskId: string, file: File, onProgress: (event: UploadProgressEvent) => void) =>
        Effect.tryPromise({
          try: signal => transport.sdk.uploadResultData(taskId, file, onProgress, signal),
          catch: error => (error instanceof Error ? error : new Error('Could not upload the import file', { cause: error })),
        }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
