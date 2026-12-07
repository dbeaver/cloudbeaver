/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Select, FieldCheckbox, InputField, Textarea, useTranslate, useFormCustomInputValidation } from '@cloudbeaver/core-blocks';
import { ProductSettingsSource } from '@cloudbeaver/core-root';
import { ESettingsValueType, type ISettingDescription, type IEditableSettingsSource, type ISettingsResolverSource } from '@cloudbeaver/core-settings';
import { schemaValidationError } from '@cloudbeaver/core-utils';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';
import { SettingsSchemaContext } from './SettingsCatalogBinding.js';

interface Props {
  resolver: ISettingsResolverSource;
  source: IEditableSettingsSource;
  setting: ISettingDescription;
}

export const SettingField = observer<Props>(function SettingField({ resolver, setting, source }) {
  const schemaSource = useContext(SettingsSchemaContext);
  const translate = useTranslate();
  const { ref: customValidation } = useFormCustomInputValidation(value => {
    const shape = schemaSource?.schema.shape;

    if (!shape || !(setting.key in shape)) {
      return null;
    }

    const result = shape[setting.key].safeParse(value);

    if (result.success) {
      return null;
    }

    return schemaValidationError(result.error, { prefix: null }).toString();
  });

  if (!schemaSource) {
    throw new Error('Settings schema is not bound to the panel');
  }

  const name = translate(setting.name);
  const description = translate(setting.description);

  function isReadOnly() {
    return source instanceof ProductSettingsSource && source.isReadOnly(setting.key);
  }

  const readOnly = isReadOnly();

  let value = source.getEditedValue(setting.key);

  if (!isNotNullDefined(value)) {
    value = resolver.getEditedValue(setting.key);
  }

  const shape = schemaSource.schema.shape;

  if (setting.key in shape) {
    const schema = shape[setting.key];

    if (!isNotNullDefined(value)) {
      const result = schema.safeParse(undefined);
      value = result.success ? result.data : '';
    }

    const result = schema.safeParse(value);
    value = result.success ? result.data : value;
  }

  value = value ?? '';

  function handleChange(value: any) {
    if (!isReadOnly()) {
      source.setValue(setting.key, value);
    }
  }

  if (setting.type === ESettingsValueType.Checkbox) {
    return <FieldCheckbox checked={value} label={name} title={name} caption={description} readOnly={readOnly} groupGap onChange={handleChange} />;
  }

  if (setting.type === ESettingsValueType.Select) {
    const options = setting.options?.map(option => ({ ...option, name: translate(option.name) })) || [];
    return (
      <Select
        items={options}
        keySelector={value => value.value}
        valueSelector={value => value.name}
        value={value}
        title={name}
        readOnly={readOnly}
        description={description}
        small
        onSelect={handleChange}
      >
        {name}
      </Select>
    );
  }

  if (setting.type === ESettingsValueType.Textarea) {
    return (
      <Textarea title={value} labelTooltip={description} value={value} readOnly={readOnly} onChange={handleChange}>
        {name}
      </Textarea>
    );
  }

  return (
    <InputField
      ref={customValidation}
      type="text"
      title={value}
      labelTooltip={description}
      value={value}
      description={description}
      readOnly={readOnly}
      small
      onChange={handleChange}
    >
      {name}
    </InputField>
  );
});
