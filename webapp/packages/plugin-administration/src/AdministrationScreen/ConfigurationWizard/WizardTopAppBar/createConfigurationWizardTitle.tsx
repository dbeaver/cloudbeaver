/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { s, Translate, useS, useSWithTheme } from '@cloudbeaver/core-blocks';

import styles from './ConfigurationWizardTitle.module.css';

type BoundProps = { readonly theme: NonNullable<Parameters<typeof useSWithTheme>[0]> };

function useTitleStyles() {
  return useS(styles);
}

function createConfigurationWizardTitle<T extends object>(useStyles: (props: T) => ReturnType<typeof useTitleStyles>): React.FC<T> {
  return function ConfigurationWizardTitle(props) {
    const style = useStyles(props);

    return (
      <div className={s(style, { wizardTitle: true })}>
        <Translate token="administration_configuration_wizard_title" />
      </div>
    );
  };
}

export const LegacyConfigurationWizardTitle = createConfigurationWizardTitle(useTitleStyles);
export const BoundConfigurationWizardTitle = createConfigurationWizardTitle<BoundProps>(({ theme }) => useSWithTheme(theme, styles));
