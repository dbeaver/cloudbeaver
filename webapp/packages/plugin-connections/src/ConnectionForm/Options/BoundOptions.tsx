/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useServerConfig } from '@cloudbeaver/core-blocks';

import { BoundOptionsForm, type BoundOptionsInputs } from './BoundOptionsForm.js';

export const BoundOptions = observer<BoundOptionsInputs>(function BoundOptions(props) {
  const serverConfigResource = useServerConfig();

  return <BoundOptionsForm {...props} serverConfigResource={serverConfigResource} />;
});
