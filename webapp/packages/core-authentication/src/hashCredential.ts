/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { md5 } from '@cloudbeaver/core-utils';

export function hashCredential(value: string, encryption?: string): string {
  switch (encryption) {
    case 'hash':
      return md5(value).toUpperCase();
    case 'passwordDigest':
      // Use a browser implementation that also works on HTTP.
      return bytesToHex(sha256(utf8ToBytes(value)));
    default:
      return value;
  }
}
