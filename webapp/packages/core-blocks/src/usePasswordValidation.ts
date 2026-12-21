/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { passwordViolation } from '@cloudbeaver/core-authentication';
import { useTranslate } from './localization/useTranslate.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import {
  emptyServerPasswordPolicy,
  readServerPasswordPolicy,
  serverPasswordPolicyQuery,
} from '@cloudbeaver/core-root/Effect/state/serverPasswordPolicyState.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { useContext, useEffect } from 'react';

import { ErrorContext } from './ErrorContext.js';
import { useFormCustomInputValidation } from './FormControls/useFormCustomInputValidation.js';
import type { IFormContext } from './FormControls/FormContext.js';

export function usePasswordValidation(formContext?: IFormContext): React.RefObject<HTMLInputElement | null> {
  const session = useEffectSession();
  const binding = useAtomValue(serverPasswordPolicyQuery);
  const query = session?.active && binding ? binding : emptyServerPasswordPolicy;
  const result = useAtomValue(query);
  const errors = useContext(ErrorContext);
  const translate = useTranslate();

  useEffect(() => {
    if (!session?.active || result._tag !== 'Failure' || result.waiting || Cause.hasInterruptsOnly(result.cause)) {
      return;
    }

    errors?.catch(
      new LoadingError(
        () => {
          if (session.active && session.registry.get(serverPasswordPolicyQuery) === query && session.registry.get(query) === result) {
            void readServerPasswordPolicy(session, true).catch(() => {});
          }
        },
        undefined,
        { cause: Cause.squash(result.cause) },
      ),
    );
  }, [errors, query, result, session]);

  const { ref } = useFormCustomInputValidation<string>(value => {
    if (!value) {
      return null;
    }

    const policy = session?.active ? Option.getOrUndefined(AsyncResult.value(session.registry.get(query))) : undefined;
    const violation = passwordViolation(value, policy);

    return violation ? translate(violation.token, undefined, violation.min === undefined ? undefined : { min: violation.min }) : null;
  }, formContext);

  return ref;
}
