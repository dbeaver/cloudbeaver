/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren } from 'react';

import { Container } from '@cloudbeaver/core-blocks';

interface Props extends PropsWithChildren {
  configurationWizard?: boolean;
}

export function ServerConfigurationInfoLayout({ children, configurationWizard }: Props): React.JSX.Element {
  if (configurationWizard) {
    return (
      <Container wrap gap grid medium keepSize>
        {children}
      </Container>
    );
  }

  return (
    <Container className="tw:w-full tw:max-w-160" data-app-loading-ready keepSize>
      {children}
    </Container>
  );
}
