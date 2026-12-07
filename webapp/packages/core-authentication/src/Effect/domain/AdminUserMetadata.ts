/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';

export type AdminUserMetadataValues = Readonly<Record<string, unknown>>;
export type AdminUserMetadataValue = AdminUserMetadataValues | null | undefined;

export function decodeAdminUserMetadata(value: unknown): AdminUserMetadataValue {
  if (value == null) {
    return value;
  }

  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid user metadata values');
  }

  return value as AdminUserMetadataValues;
}

export function copyAdminUserMetadataValues(values: AdminUserMetadataValues): AdminUserMetadataValues {
  return structuredClone(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)));
}

export function matchesAdminUserMetadata(actual: AdminUserMetadataValue, expected: AdminUserMetadataValues): boolean {
  return actual != null && isObjectsEqual(copyAdminUserMetadataValues(actual), expected);
}

export function saveAdminUserMetadata(
  values: AdminUserMetadataValues,
  reconciliationRequired: boolean,
  current: Effect.Effect<AdminUserMetadataValue, unknown>,
  write: Effect.Effect<boolean, unknown>,
  readBack: Effect.Effect<AdminUserMetadataValue, unknown>,
  finishReconciliation: Effect.Effect<void, unknown>,
): Effect.Effect<void, unknown> {
  return Effect.gen(function* saveExactUserMetadata() {
    if (reconciliationRequired) {
      const actual = yield* readBack;
      yield* finishReconciliation;

      if (!matchesAdminUserMetadata(actual, values)) {
        return yield* Effect.fail(
          new Error('The previous user metadata change was not confirmed. Refresh completed; submit again to apply your draft.'),
        );
      }

      return;
    }

    if (matchesAdminUserMetadata(yield* current, values)) {
      return;
    }

    if (!(yield* write)) {
      return yield* Effect.fail(new Error('The server did not save the user metadata values'));
    }

    yield* readBack;
  });
}
