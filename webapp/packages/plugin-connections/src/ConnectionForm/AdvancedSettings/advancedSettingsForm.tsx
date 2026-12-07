/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type RefObject, useMemo } from 'react';

import { Form, Placeholder } from '@cloudbeaver/core-blocks';
import { type ConnectionInfoAuthProperties, toCompatibleDriver, useDriverCatalogEntry } from '@cloudbeaver/core-connections';

import type { ConnectionFormService } from '../ConnectionFormService.js';
import { ConnectionSectionWrapper } from '../ConnectionSectionWrapper.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { isConnectionFormReadOnly } from '../isConnectionFormReadOnly.js';
import type { ConnectionFormOptionsPart } from '../Options/ConnectionFormOptionsPart.js';
import { ProviderPropertiesForm } from './ProviderPropertiesForm.js';

export interface IAdvancedSettingsFormInputs {
  formState: IConnectionFormProps['formState'];
  providerPropertiesContainer: ConnectionFormService['providerPropertiesContainer'];
}

interface IAdvancedSettingsFormState {
  properties: ReturnType<typeof toCompatibleDriver>['providerProperties'];
  loading: boolean;
  readonly: boolean;
}

export function useAdvancedSettingsFormState(
  formState: IAdvancedSettingsFormInputs['formState'],
  optionsPart: ConnectionFormOptionsPart,
  authProperties: ConnectionInfoAuthProperties | undefined,
): IAdvancedSettingsFormState {
  const { driver, loading } = useDriverCatalogEntry(optionsPart.state.driverId, { includeProviderProperties: true });
  const properties = useMemo(() => (driver?.providerProperties ? toCompatibleDriver(driver).providerProperties : undefined), [driver]);

  const readonly = isConnectionFormReadOnly(formState, authProperties?.authModel);

  return { properties, loading, readonly };
}

export function renderAdvancedSettingsForm(
  { formState, providerPropertiesContainer }: IAdvancedSettingsFormInputs,
  formRef: RefObject<HTMLFormElement | null>,
  { properties, loading, readonly }: IAdvancedSettingsFormState,
): React.ReactElement {
  return (
    <Form ref={formRef} className="tw:flex tw:flex-1 tw:overflow-auto" disabled={loading}>
      <ConnectionSectionWrapper>
        <Placeholder container={providerPropertiesContainer} formState={formState} />
        {properties && <ProviderPropertiesForm formState={formState} properties={properties} readonly={readonly} />}
      </ConnectionSectionWrapper>
    </Form>
  );
}
