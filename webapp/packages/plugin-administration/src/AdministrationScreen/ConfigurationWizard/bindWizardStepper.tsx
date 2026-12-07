/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { Translate, TranslationRenderContext } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { createWizardStepper, type WizardStepperSource } from './WizardStepper.js';

function renderTranslation(token: string): React.JSX.Element {
  return <Translate token={token} />;
}

export function bindWizardStepper(provider: IServiceProvider, wizard: WizardStepperSource): React.FC {
  const useWizard = () => wizard;
  const BoundStepper = createWizardStepper(useWizard, () => renderTranslation);
  const LegacyTextStepper = createWizardStepper(useWizard);

  return function ProviderWizardStepper() {
    const translation = useContext(TranslationRenderContext);
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider && translation?.provider === provider ? <BoundStepper /> : <LegacyTextStepper />;
  };
}
