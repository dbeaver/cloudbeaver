/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ObjectPropertyInfoForm } from '@cloudbeaver/core-blocks';
import type { ConnectionConfigInput } from '@cloudbeaver/core-sdk';
import { useDriverExpertProperties } from '@cloudbeaver/core-connections';

interface Props {
  config: ConnectionConfigInput;
  disabled?: boolean;
  readonly?: boolean;
}

export const AdvancedPropertiesForm = observer<Props>(function AdvancedPropertiesForm({ config, disabled, readonly }) {
  const properties = useDriverExpertProperties(config.driverId ?? undefined);

  if (!properties.length) {
    return null;
  }

  return (
    <div className="tw:flex tw:flex-col tw:gap-4">
      <ObjectPropertyInfoForm state={config.expertSettingsValues} properties={properties} disabled={disabled} readOnly={readonly} />
    </div>
  );
});
