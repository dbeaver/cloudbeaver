/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellMenuBinding } from '@cloudbeaver/core-app';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import {
  BoundObjectPropertyTableFooterContent,
  ObjectPropertyTableFooterContent,
  type IObjectPropertyTableFooterProps,
} from './ObjectPropertyTableFooterContent.js';

export function ObjectPropertyTableFooter(props: IObjectPropertyTableFooterProps): React.JSX.Element {
  const application = useEffectApplicationSessionOwner();
  const binding = useBoundShellMenuBinding();

  return binding?.loaderExpiry && binding.application === application ? (
    <BoundObjectPropertyTableFooterContent {...props} binding={binding} />
  ) : (
    <ObjectPropertyTableFooterContent {...props} />
  );
}
