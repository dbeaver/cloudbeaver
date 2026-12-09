/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Layer, ManagedRuntime } from 'effect';
import { expect, test, vi } from 'vitest';

import { GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { QuotasService, ServerQuotas } from './QuotasService.js';
import { ServerQuotaResource } from './ServerResourceQuotasResource.js';

test('Effect and legacy quota reads share the same loaded cache', async () => {
  const graphql = new GraphQLService({ gqlEndpoint: 'http://localhost/api/gql' });
  const request = vi.spyOn(graphql.sdk, 'getServerResourceQuotas').mockResolvedValue({ resourceQuotas: { resourceQuotas: { sqlTextPreviewMaxLength: 255 } } });
  const layer = ServerQuotas.layer.pipe(
    Layer.provideMerge(ServerQuotaResource.layer),
    Layer.provide(Layer.succeed(GraphQLTransport, graphql)),
  );

  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

  try {
    await using runtime = ManagedRuntime.make(layer);
    const resource = runtime.runSync(ServerQuotaResource);
    const legacy = new QuotasService(resource);
    const quotas = runtime.runSync(ServerQuotas);
    const invalidated = vi.fn();
    const unsubscribe = quotas.onOutdated(invalidated);

    const textLimit = quotas.getQuota('sqlTextPreviewMaxLength');
    expect(runtime.runSync(textLimit)).toBe(4096);
    expect(legacy.getQuota('sqlTextPreviewMaxLength')).toBe(4096);

    await runtime.runPromise(quotas.load);
    await resource.load();
    expect(request).toHaveBeenCalledOnce();
    expect(runtime.runSync(textLimit)).toBe(255);
    expect(legacy.getQuota('sqlTextPreviewMaxLength')).toBe(255);

    resource.markOutdated();
    expect(invalidated).toHaveBeenCalledOnce();
    unsubscribe();
    resource.markOutdated();
    expect(invalidated).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
