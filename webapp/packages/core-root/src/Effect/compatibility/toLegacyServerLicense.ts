/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ServerLicenseStatusFragment } from '@cloudbeaver/core-sdk';
import { ServerLicenseStatus } from '@cloudbeaver/core-sdk/effect/root';
import { Schema } from 'effect';

export function toLegacyServerLicense(snapshot: ServerLicenseStatus): ServerLicenseStatusFragment {
  const wire = Schema.encodeSync(ServerLicenseStatus)(snapshot);

  return {
    licenseRequired: wire.licenseRequired,
    licenseValid: wire.licenseValid,
    licenseStatus: wire.licenseStatus ?? undefined,
  };
}
