/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class DriverCatalogStateError extends Data.TaggedError('DriverCatalogStateError')<{
  readonly sessionIncarnation: string;
  readonly reason:
    | 'MissingInputs'
    | 'AuthenticationRequired'
    | 'PublicAccessDisabled'
    | 'Retired'
    | 'Cleared'
    | 'Invalidated'
    | 'Deleted'
    | 'SupersededWrite'
    | 'InvalidWrite'
    | 'InvalidPayload';
  readonly driverId?: string | null;
  readonly cause?: unknown;
}> {}
