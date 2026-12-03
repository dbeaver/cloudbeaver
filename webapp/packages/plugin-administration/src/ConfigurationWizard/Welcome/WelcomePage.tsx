/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Trans } from '@lingui/react/macro';
import { ColoredContainer, Group, GroupItem, s, Translate, useS } from '@cloudbeaver/core-blocks';

import styles from './WelcomePage.module.css';

export const WelcomePage: React.FC = function WelcomePage() {
  const style = useS(styles);

  return (
    <ColoredContainer wrap gap overflow parent>
      <Group form>
        <h3 className="tw:text-xl tw:font-semibold">
          <Translate token="administration_configuration_wizard_welcome_title" />
        </h3>
        <GroupItem>
          <p className={s(style, { p: true })}>
            <Translate token="administration_configuration_wizard_welcome_message" />
          </p>
          <div className={s(style, { note: true })}>
            <Trans id="administration_configuration_wizard_welcome_note">
              Note: you will be able to change these configuration parameters later on the administration panel.
            </Trans>
          </div>
        </GroupItem>
      </Group>
    </ColoredContainer>
  );
};
