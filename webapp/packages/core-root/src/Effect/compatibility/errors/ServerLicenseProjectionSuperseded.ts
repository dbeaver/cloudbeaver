/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class ServerLicenseProjectionSuperseded extends Data.TaggedError('ServerLicenseProjectionSuperseded')<{
  readonly incarnation: string | null;
  readonly cause?: unknown;
}> {
  override readonly message = 'The server license snapshot owner has changed';
}
