/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Deferred, Effect, Fiber } from 'effect';
import { Atom } from 'effect/reactivity';
import { describe, expect, it } from 'vitest';
import { saveTeam, teamChanges } from '../domain/AdminTeams.js';
import { createTeamInventory } from './adminTeams.js';

const team = { teamId: 'engineering', teamName: 'Engineering', description: 'test', teamPermissions: ['read'] };

describe('team inventory', () => {
  it('shares one in-flight request between concurrent callers and an Atom subscriber', async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* share() {
          const session = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const response = yield* Deferred.make<void>();
          const started = yield* Deferred.make<void>();
          let requests = 0;
          const inventory = createTeamInventory(
            session,
            Atom.make(() => () => true),
            () =>
              Effect.gen(function* read() {
                requests++;
                yield* Deferred.succeed(started, undefined);
                yield* Deferred.await(response);

                return [team];
              }),
          );

          const stop = session.registry.mount(inventory.query);
          const both = yield* Effect.forkChild(Effect.all([inventory.read, inventory.read], { concurrency: 'unbounded' }));
          yield* Deferred.await(started);
          yield* Deferred.succeed(response, undefined);
          const [first, second] = yield* Fiber.join(both);
          expect(first).toBe(second);
          expect(inventory.peek()).toBe(first);
          expect(requests).toBe(1);
          stop();
        }),
      ),
    );
  });

  it('revokes a cached result and requires a fresh read on re-grant', async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* revoke() {
          const session = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const allowed = Atom.make(true).pipe(Atom.keepAlive);
          const admission = Atom.make(get => (get(allowed) ? () => true : null));
          let calls = 0;
          const inventory = createTeamInventory(session, admission, () => Effect.sync(() => [{ ...team, teamName: String(++calls) }]));
          const before = yield* inventory.read;
          session.registry.set(allowed, false);
          expect(before.isCurrent()).toBe(false);
          expect(inventory.peek()).toBeUndefined();
          expect(yield* Effect.isFailure(inventory.read)).toBe(true);
          session.registry.set(allowed, true);
          const after = yield* inventory.read;
          expect(after.byId.get(team.teamId)?.teamName).toBe('2');
          expect(before.isCurrent()).toBe(false);
        }),
      ),
    );
  });

  it('does not publish an in-flight result after losing access', async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* revokePending() {
          const session = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const started = yield* Deferred.make<void>();
          const release = yield* Deferred.make<void>();
          let admitted = true;
          const inventory = createTeamInventory(
            session,
            Atom.make(() => () => admitted),
            () =>
              Effect.gen(function* request() {
                yield* Deferred.succeed(started, undefined);
                yield* Deferred.await(release);

                return [team];
              }),
          );

          const pending = yield* Effect.forkChild(Effect.isFailure(inventory.read));
          yield* Deferred.await(started);
          admitted = false;
          yield* Deferred.succeed(release, undefined);
          expect(yield* Fiber.join(pending)).toBe(true);
          expect(inventory.peek()).toBeUndefined();
        }),
      ),
    );
  });

  it('retries only permissions when an acknowledged rename is already visible', () => {
    const draft = { ...team, teamName: 'Renamed', teamPermissions: ['write', 'read'] };
    expect(teamChanges({ ...team, teamName: draft.teamName }, draft)).toEqual({ description: false, permissions: true });
    expect(teamChanges({ ...draft, teamPermissions: ['read', 'write'] }, draft)).toEqual({ description: false, permissions: false });
  });

  it('resumes a partial save from the acknowledged team and does not replay a confirmed permission write', async () => {
    const calls: string[] = [];
    const draft = { ...team, teamPermissions: ['admin'] };
    let server = team;
    const save = (create: boolean, fail: boolean) =>
      saveTeam(draft, {
        start: Effect.sync(() => {
          calls.push(create ? 'create' : 'read');
          return server;
        }),
        update: Effect.die('unexpected replay'),
        assign: Effect.gen(function* assign() {
          calls.push('permissions');

          if (fail) {
            return yield* Effect.fail(new Error('offline'));
          }

          server = draft;

          return draft.teamPermissions;
        }),
      });

    await expect(Effect.runPromise(save(true, true))).rejects.toThrow('offline');
    await expect(Effect.runPromise(save(false, false))).resolves.toEqual(draft);
    await expect(Effect.runPromise(save(false, false))).resolves.toEqual(draft);
    expect(calls).toEqual(['create', 'permissions', 'read', 'permissions', 'read']);
  });
});
