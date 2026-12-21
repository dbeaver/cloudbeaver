/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { adminUserDetails, userSelection } from '../state/adminUserDetails.js';
import { describe, expect, it } from 'vitest';

import { saveAdminUserMetadata } from './AdminUserMetadata.js';
import { acceptsUserRead } from './userReadAdmission.js';

describe('admin user admission', () => {
  it('shares an exact query inside a session and retires a deleted identity on recreation', async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* verifySession() {
          const first = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const second = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const owner = adminUserDetails(first);
          const original = owner.identity('alice');
          const other = owner.identity('bob');
          const query = owner.query('alice');
          expect(adminUserDetails(first).query('alice')).toBe(query);
          expect(adminUserDetails(second).query('alice')).not.toBe(query);
          owner.invalidate('alice');
          expect(owner.identity('alice')).toBe(original);
          owner.invalidate('alice', 'removed');
          const removed = owner.identity('alice');
          expect(removed).not.toBe(original);
          owner.invalidate('alice', 'created');
          expect(owner.identity('alice')).not.toBe(removed);
          expect(owner.identity('bob')).toBe(other);
        }),
      ),
    );
  });

  it('blocks dependent reads without a valid session permission owner', async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* verifyAdmission() {
          const session = yield* EffectSession.make(
            () => Effect.void,
            () => true,
          );

          const owner = adminUserDetails(session);
          const select = userSelection(() => Effect.die('unauthorized read'));
          const result = yield* session.run(Atom.getResult(select(owner)('alice'), { suspendOnWaiting: true }));
          expect(result).toBeUndefined();
          expect(yield* Effect.isFailure(owner.read('alice'))).toBe(true);
        }),
      ),
    );
  });

  const captured = { sessionRevision: 7, permissionRevision: 3 };
  const admitted = { ...captured, administrator: true, outdated: false, synchronizationRequired: false };

  it('rejects a pending response after revocation, including re-grant before completion', () => {
    expect(acceptsUserRead(captured, admitted)).toBe(true);
    expect(acceptsUserRead(captured, { ...admitted, administrator: false })).toBe(false);
    expect(acceptsUserRead(captured, { ...admitted, permissionRevision: 5 })).toBe(false);
  });

  it('does not trust retained grants while synchronizing or after session replacement', () => {
    expect(acceptsUserRead(captured, { ...admitted, synchronizationRequired: true })).toBe(false);
    expect(acceptsUserRead(captured, { ...admitted, outdated: true })).toBe(false);
    expect(acceptsUserRead(captured, { ...admitted, sessionRevision: 8 })).toBe(false);
  });
});

describe('admin metadata recovery', () => {
  const draft = { displayName: 'Ada' };

  it('reconciles an acknowledged write whose read-back failed without sending another write', async () => {
    const calls: string[] = [];
    const write = Effect.sync(() => {
      calls.push('write');
      return true;
    });

    const reconcile = Effect.sync(() => {
      calls.push('read');
      return draft;
    });

    const finish = Effect.sync(() => {
      calls.push('confirmed');
    });

    await expect(
      Effect.runPromise(saveAdminUserMetadata(draft, false, Effect.succeed({}), write, Effect.fail(new Error('offline')), finish)),
    ).rejects.toThrow('offline');

    await Effect.runPromise(saveAdminUserMetadata(draft, true, Effect.succeed({}), write, reconcile, finish));
    expect(calls).toEqual(['write', 'read', 'confirmed']);
  });

  it('requires an explicit resubmission when the server does not match the unconfirmed draft', async () => {
    const write = Effect.die('unexpected replay');
    await expect(
      Effect.runPromise(saveAdminUserMetadata(draft, true, Effect.succeed(draft), write, Effect.succeed({}), Effect.void)),
    ).rejects.toThrow('not confirmed');
  });

  it('does not refresh as if the server accepted a rejected write', async () => {
    await expect(
      Effect.runPromise(saveAdminUserMetadata(draft, false, Effect.succeed({}), Effect.succeed(false), Effect.die('unexpected read'), Effect.void)),
    ).rejects.toThrow('did not save');
  });
});
