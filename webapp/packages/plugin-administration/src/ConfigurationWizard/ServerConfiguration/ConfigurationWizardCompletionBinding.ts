/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { createAtom } from 'mobx';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { bindConfigurationWizardValidation } from './bindConfigurationWizardValidation.js';
import { ConfigurationWizardCompletion, ConfigurationWizardValidation } from './ConfigurationWizardCompletion.js';
import type { ServerConfigurationFormService } from './ServerConfigurationFormService.js';

function bindCompletion(completion: Context.Service.Shape<typeof ConfigurationWizardCompletion>) {
  const observation = createAtom('Configuration wizard completion');
  completion.subscribe(() => observation.reportChanged());

  return {
    readIsDone: () => {
      observation.reportObserved();
      return completion.isDone;
    },
    setDone: completion.setDone,
  };
}

export class ConfigurationWizardCompletionBinding extends Context.Service<ConfigurationWizardCompletionBinding>()(
  'cloudbeaver/ConfigurationWizardCompletionBinding',
  { make: Effect.map(ConfigurationWizardCompletion, bindCompletion) },
) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(ConfigurationWizardCompletion.layer));
  static readonly unscoped = (
    onValidate: ServerConfigurationFormService['onValidate'],
  ): Context.Service.Shape<typeof ConfigurationWizardCompletionBinding> =>
    bindCompletion(ConfigurationWizardCompletion.unscoped(bindConfigurationWizardValidation(onValidate)));
}

export function acquireConfigurationWizardCompletionBinding(
  registration: ApplicationRegistration,
  onValidate: ServerConfigurationFormService['onValidate'],
): Context.Service.Shape<typeof ConfigurationWizardCompletionBinding> {
  return Context.get(
    registration.acquire(
      ConfigurationWizardCompletionBinding.layer,
      Context.make(ConfigurationWizardValidation, bindConfigurationWizardValidation(onValidate)),
    ),
    ConfigurationWizardCompletionBinding,
  );
}
