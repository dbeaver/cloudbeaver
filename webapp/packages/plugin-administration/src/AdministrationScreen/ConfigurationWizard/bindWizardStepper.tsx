/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Translate } from '@cloudbeaver/core-blocks';

import { createWizardStepper, type WizardStepperSource } from './WizardStepper.js';

function renderTranslation(token: string): React.JSX.Element {
  return <Translate token={token} />;
}

export function bindWizardStepper(wizard: WizardStepperSource): React.FC {
  return createWizardStepper(
    () => wizard,
    () => renderTranslation,
  );
}
