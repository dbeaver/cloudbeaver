/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { UploadProgressEvent } from '../../CustomGraphQLClient.js';
import { DriverLibraryUploadFailed } from './errors/DriverLibraryUploadFailed.js';
import { GraphQLTransport } from './GraphQLTransport.js';

export class DriverLibraryUpload extends Context.Service<DriverLibraryUpload>()('cloudbeaver/DriverLibraryUpload', {
  make: Effect.gen(function* makeDriverLibraryUpload() {
    const transport = yield* GraphQLTransport;

    return {
      upload: (driverId: string, files: readonly File[], onUploadProgress?: (event: UploadProgressEvent) => void) => {
        const captured = [...files];

        return Effect.tryPromise({
          try: signal => transport.sdk.uploadDriverLibrary(driverId, captured, onUploadProgress, signal),
          catch: cause => new DriverLibraryUploadFailed({ driverId, cause }),
        });
      },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
