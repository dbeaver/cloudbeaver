/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';

import { executionExceptionContext, ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { formValidationContext } from '@cloudbeaver/core-ui';

import type { ConfigurationWizardValidation } from './ConfigurationWizardCompletion.js';
import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormService } from './ServerConfigurationFormService.js';

export function bindConfigurationWizardValidation(
  onValidate: ServerConfigurationFormService['onValidate'],
): Context.Service.Shape<typeof ConfigurationWizardValidation> {
  return select => {
    let active = true;
    const handler: Parameters<typeof onValidate.addPostHandler>[0] = (data, contexts) => {
      if (!active) {
        return;
      }

      const validation = contexts.getContext(formValidationContext);
      const { exception } = contexts.getContext(executionExceptionContext);
      const accepted = validation.valid && exception === null && !ExecutorInterrupter.isInterrupted(contexts);

      select(accepted ? getServerConfigurationFormPart(data) : null);
    };

    onValidate.addPostHandler(handler);

    return () => {
      active = false;
      onValidate.removePostHandler(handler);
    };
  };
}
