/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import type { GraphQLTransport } from './GraphQLTransport.js';

export const sessionGraphQLTransport = Atom.make<GraphQLTransport['Service'] | null>(null).pipe(Atom.keepAlive);

export function bindSessionGraphQLTransport(transport: GraphQLTransport['Service']) {
  return Effect.andThen(
    Atom.set(sessionGraphQLTransport, transport),
    Effect.addFinalizer(() => Atom.set(sessionGraphQLTransport, null)),
  );
}
