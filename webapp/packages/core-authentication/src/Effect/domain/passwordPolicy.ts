/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PasswordPolicy } from '@cloudbeaver/core-root';
import type { PasswordPolicyConfig } from '@cloudbeaver/core-sdk';

const DEFAULT_PASSWORD_POLICY: PasswordPolicyConfig = {
  minLength: 8,
  minNumberCount: 0,
  minSymbolCount: 0,
  requireMixedCase: false,
};

type PasswordViolation = { readonly token: string; readonly min?: number };

export function passwordViolation(password: string, policy: PasswordPolicy | undefined): PasswordViolation | null {
  const config = {
    minLength: policy?.minLength || DEFAULT_PASSWORD_POLICY.minLength,
    minNumberCount: policy?.minNumberCount || DEFAULT_PASSWORD_POLICY.minNumberCount,
    minSymbolCount: policy?.minSymbolCount || DEFAULT_PASSWORD_POLICY.minSymbolCount,
    requireMixedCase: policy?.requireMixedCase || DEFAULT_PASSWORD_POLICY.requireMixedCase,
  };

  const trimmedPassword = password.trim();

  if (trimmedPassword.length < config.minLength) {
    return {
      token: 'core_authentication_password_policy_min_length',
      min: config.minLength,
    };
  }

  if (config.requireMixedCase && !(/\p{Ll}/u.test(trimmedPassword) && /\p{Lu}/u.test(trimmedPassword))) {
    return { token: 'core_authentication_password_policy_upper_lower_case' };
  }

  if ((trimmedPassword.match(/\d/g) || []).length < config.minNumberCount) {
    return {
      token: 'core_authentication_password_policy_min_digits',
      min: config.minNumberCount,
    };
  }

  if ((trimmedPassword.match(/[!@#$%^&*(),.?":{}|<>]/g) || []).length < config.minSymbolCount) {
    return {
      token: 'core_authentication_password_policy_min_special_characters',
      min: config.minSymbolCount,
    };
  }

  return null;
}
