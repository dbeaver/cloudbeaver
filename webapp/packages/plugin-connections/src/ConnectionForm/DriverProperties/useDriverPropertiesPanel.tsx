/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, observable, runInAction } from 'mobx';
import { useMemo, useState } from 'react';

import { useAutoLoadWith, useExecutor } from '@cloudbeaver/core-blocks';
import { useTab } from '@cloudbeaver/core-ui';
import { uuid } from '@cloudbeaver/core-utils';

import { ConnectionSectionWrapper } from '../ConnectionSectionWrapper.js';
import { connectionDraft } from '../ConnectionFormState.js';
import { getConnectionFormDriverPropertiesPart } from './getConnectionFormDriverPropertiesPart.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { DriverPropertiesTable } from './DriverPropertiesTable/DriverPropertiesTable.js';
import type { IDriverProperty } from './DriverPropertiesTable/IDriverProperty.js';
import type { useDriverProperties } from './useDriverProperties.js';

export interface IDriverPropertiesPanelContext {
  formState: IConnectionFormProps['formState'];
  selected: boolean;
  driverPropertiesPart: ReturnType<typeof getConnectionFormDriverPropertiesPart>;
  optionsPart: ReturnType<typeof getConnectionFormOptionsPart>;
  state: {
    propertiesList: IDriverProperty[];
    add: (key?: string, value?: string) => string;
    remove: (property: IDriverProperty) => void;
    reset: () => void;
  };
}

const driverPropertiesLoadOwner = { name: 'DriverProperties' };

export function useDriverPropertiesPanelContext(tabId: string, formState: IConnectionFormProps['formState']): IDriverPropertiesPanelContext {
  const { selected } = useTab(tabId);
  const driverPropertiesPart = getConnectionFormDriverPropertiesPart(formState);
  const optionsPart = getConnectionFormOptionsPart(formState);

  const [state] = useState(() => {
    const propertiesList: IDriverProperty[] = observable([]);

    function add(key?: string, value?: string) {
      const id = uuid();
      propertiesList.unshift({
        id,
        key: key ?? '',
        defaultValue: value ?? '',
        keyPlaceholder: 'property',
        new: key === undefined,
        custom: true,
      });

      return id;
    }

    function remove(property: IDriverProperty) {
      propertiesList.splice(propertiesList.indexOf(property), 1);
    }

    function reset() {
      propertiesList.splice(0, propertiesList.length);
    }

    return { propertiesList, add, remove, reset };
  });

  return { formState, selected, driverPropertiesPart, optionsPart, state };
}

export function useDriverPropertiesPayload({
  formState,
  selected,
  optionsPart,
  state,
}: IDriverPropertiesPanelContext): Parameters<typeof useDriverProperties>[0] {
  useExecutor({
    executor: optionsPart.onDriverIdChange,
    handlers: [
      function handleDriverChange() {
        state.reset();
      },
    ],
  });

  return { formState, config: optionsPart.state, selected };
}

export function useDriverPropertiesPanel(
  { formState, selected, driverPropertiesPart, state }: IDriverPropertiesPanelContext,
  propertiesState: ReturnType<typeof useDriverProperties>,
): React.ReactElement {
  runInAction(() => {
    if (propertiesState.properties) {
      for (const key of Object.keys(driverPropertiesPart.state)) {
        if (propertiesState.properties.some(property => property.id === key) || state.propertiesList.some(property => property.key === key)) {
          continue;
        }

        state.add(key, driverPropertiesPart.state[key]);
      }
    }
  });

  const joinedProperties = useMemo(
    () =>
      computed<IDriverProperty[]>(() => [
        ...state.propertiesList,
        ...(propertiesState.properties
          ? propertiesState.properties.map<IDriverProperty>(property => ({
              id: property.id!,
              key: property.id!,
              keyPlaceholder: property.id ?? undefined,
              displayName: property.displayName,
              valuePlaceholder: property.defaultValue == null ? undefined : String(property.defaultValue),
              defaultValue: property.defaultValue,
              description: property.description,
              validValues: property.validValues,
              custom: false,
            }))
          : []),
      ]),
    [propertiesState.properties, state.propertiesList],
  );

  const { expiry } = connectionDraft(formState).service.inputs;
  useAutoLoadWith(expiry, driverPropertiesLoadOwner, driverPropertiesPart, selected);
  useAutoLoadWith(expiry, driverPropertiesLoadOwner, propertiesState, selected, undefined, true);

  return (
    <div className="tw:flex tw:min-h-0 tw:flex-1 tw:overflow-hidden">
      <ConnectionSectionWrapper className="tw:max-w-3xl! tw:min-h-0 tw:flex-1">
        <DriverPropertiesTable
          properties={joinedProperties.get()}
          propertiesState={driverPropertiesPart.state}
          readOnly={formState.isDisabled || formState.isReadOnly}
          onAdd={state.add}
          onRemove={state.remove}
        />
      </ConnectionSectionWrapper>
    </div>
  );
}
