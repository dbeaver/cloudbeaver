/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { passwordViolation } from './passwordPolicy.js';

describe('password policy', () => {
  test('applies the default minimum after trimming, even when the configured minimum is zero', () => {
    expect(passwordViolation(' 1234567 ', undefined)).toEqual({ token: 'core_authentication_password_policy_min_length', min: 8 });
    expect(passwordViolation('12345678', undefined)).toBeNull();
    expect(passwordViolation('1234567', { minLength: 0, minNumberCount: 0, minSymbolCount: 0, requireMixedCase: false })?.min).toBe(8);
  });

  test('reports the first unmet rule and recognizes mixed case beyond ASCII', () => {
    const policy = { minLength: 4, minNumberCount: 2, minSymbolCount: 1, requireMixedCase: true };
    expect(passwordViolation('abc1', policy)?.token).toBe('core_authentication_password_policy_upper_lower_case');
    expect(passwordViolation('Жж1!', policy)).toEqual({ token: 'core_authentication_password_policy_min_digits', min: 2 });
    expect(passwordViolation('Жж12_', policy)).toEqual({ token: 'core_authentication_password_policy_min_special_characters', min: 1 });
    expect(passwordViolation('Жж12!', policy)).toBeNull();
  });
});
