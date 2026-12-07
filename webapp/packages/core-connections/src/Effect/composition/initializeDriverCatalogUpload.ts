/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { DriverLibraryUpload } from '@cloudbeaver/core-sdk/effect';
import type { EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import { type Context, Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

export const driverLibraryUploadBinding = Atom.make<{
  readonly sessionIncarnation: string;
  readonly service: Context.Service.Shape<typeof DriverLibraryUpload>;
  readonly work: EffectSessionWork;
} | null>(null).pipe(Atom.keepAlive);

export function initializeDriverCatalogUpload(
  layer: Layer.Layer<DriverLibraryUpload>,
  work: EffectSessionWork,
  domain: Scope.Scope,
  sessionIncarnation: string,
) {
  return Effect.gen(function* initializeDriverCatalogUploadBinding() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(DriverLibraryUpload, services);
    const binding = { sessionIncarnation, service, work };
    yield* Atom.set(driverLibraryUploadBinding, binding);
    yield* Effect.addFinalizer(() => Atom.update(driverLibraryUploadBinding, current => (current === binding ? null : current)));
  });
}
