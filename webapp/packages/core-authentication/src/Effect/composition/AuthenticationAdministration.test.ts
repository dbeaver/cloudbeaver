/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectApplication } from '@cloudbeaver/core-root/Effect/lifecycle/EffectApplication.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { bindSessionGraphQLTransport, createGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { expect, it } from 'vitest';
import { authenticationAdministration, initializeAuthenticationAdministration } from './AuthenticationAdministration.js';

it('keys inventory atoms by session identity without walking the live registry during rotation', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* sessionKeys() {
        const app = yield* EffectApplication.make(() => Effect.void);
        const first = app.current!;
        const registry = first.registry;
        const inventory = Atom.family((session: EffectSession) => Atom.make(session.incarnation));
        let traversals = 0;
        Object.defineProperty(first, 'registry', {
          enumerable: true,
          get() {
            traversals++;
            return registry;
          },
        });

        const key = inventory(first);
        expect(traversals).toBe(0);
        registry.set(key, 'modified');
        expect(inventory(first)).toBe(key);
        yield* app.resetSession;
        const second = app.current!;
        expect(inventory(second)).not.toBe(key);
        expect(second.registry.get(inventory(second))).toBe(second.incarnation);
      }),
    ),
  );
});

it('retires captured commands and metadata together when the session rotates', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* rotateAdministration() {
        const transport = createGraphQLTransport('https://example.invalid/graphql');
        const app = yield* EffectApplication.make((_work, scope, _id, session) =>
          Effect.andThen(bindSessionGraphQLTransport(transport), initializeAuthenticationAdministration(session, scope, transport)),
        );

        const first = app.current!;
        const before = authenticationAdministration(first);
        const deletion = before.users.captureUserDeletion('alice');
        const user = before.userMetadata.capture().user('alice');
        const team = before.teamMetadata.capture('engineering', () => true);
        expect(deletion.isCurrent()).toBe(true);
        expect(user.isCurrent()).toBe(true);
        expect(authenticationAdministration(first)).toBe(before);

        yield* app.resetSession;
        const after = authenticationAdministration(app.current);
        expect(after.users).not.toBe(before.users);
        expect(after.teams).not.toBe(before.teams);
        expect(after.userMetadata).not.toBe(before.userMetadata);
        expect(after.teamMetadata).not.toBe(before.teamMetadata);
        expect(after.assignments).not.toBe(before.assignments);
        expect(() => authenticationAdministration(first)).toThrow();
        expect(deletion.isCurrent()).toBe(false);
        expect(user.isCurrent()).toBe(false);
        expect(team.isCurrent()).toBe(false);
        expect(() => before.userMetadata.capture()).toThrow();
        expect(() => before.teams.captureTeamDeletion('engineering')).toThrow();
        expect(yield* Effect.isFailure(Effect.tryPromise(() => deletion.execute()))).toBe(true);
        expect(yield* Effect.isFailure(Effect.tryPromise(() => after.users.enableUser('alice', true)))).toBe(true);
      }),
    ),
  );
});
