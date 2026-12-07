/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ConfigurationWizardService } from '@cloudbeaver/core-administration';
import { Button, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import styles from './WizardStepper.module.css';

export type WizardStepperSource = Pick<ConfigurationWizardService, 'currentStepIndex' | 'steps' | 'currentStep' | 'back' | 'next'>;

export function createWizardStepper(
  useWizard: () => WizardStepperSource,
  useRenderText: () => (token: string) => React.ReactNode = useTranslate,
): React.FC {
  return observer(function WizardStepper() {
    const configurationWizardService = useWizard();
    const renderText = useRenderText();
    const style = useS(styles);

    return (
      <div className={s(style, { wizardStepper: true })}>
        <div className={s(style, { actions: true })}>
          <Button
            type="button"
            variant="secondary"
            disabled={configurationWizardService.currentStepIndex === 0}
            onClick={() => configurationWizardService.back()}
          >
            {renderText('ui_stepper_back')}
          </Button>
          <Button type="button" onClick={() => configurationWizardService.next()}>
            {renderText(
              configurationWizardService.currentStepIndex === configurationWizardService.steps.length - 1 ? 'ui_stepper_finish' : 'ui_stepper_next',
            )}
          </Button>
        </div>
        <div className={s(style, { wizardText: true })}>
          {renderText(configurationWizardService.currentStep?.configurationWizardOptions?.description || '')}
        </div>
      </div>
    );
  });
}

export const WizardStepper = createWizardStepper(function useLegacyWizard() {
  return useService(ConfigurationWizardService);
});
