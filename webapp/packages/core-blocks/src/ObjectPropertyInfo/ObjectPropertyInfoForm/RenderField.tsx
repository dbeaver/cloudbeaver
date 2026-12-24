/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useId } from 'react';

import {
  ConditionType,
  getObjectPropertyDefaultValue,
  getObjectPropertyDisplayValue,
  getObjectPropertyOptionName,
  getObjectPropertyOptionValue,
  getObjectPropertyType,
  getObjectPropertyValue,
  getObjectPropertyValueType,
  type IObjectPropertyInfo,
} from '@cloudbeaver/core-sdk';
import { EMPTY_ARRAY, getTextFileReadingProcess, removeMetadataFromDataURL } from '@cloudbeaver/core-utils';
import { clsx } from '@dbeaver/ui-kit';

import { FieldCheckbox } from '../../FormControls/Checkboxes/FieldCheckbox.js';
import { Combobox } from '../../FormControls/Combobox.js';
import { Select } from '../../FormControls/Select.js';
import { FormFieldDescription } from '../../FormControls/FormFieldDescription.js';
import { InputField } from '../../FormControls/InputField/InputField.js';
import { InputFileTextContent } from '../../FormControls/InputFileTextContent.js';
import { isControlPresented } from '../../FormControls/isControlPresented.js';
import { Textarea } from '../../FormControls/Textarea.js';
import { Link } from '../../Link.js';
import { useTranslate } from '../../localization/useTranslate.js';
import { evaluate } from '../evaluate.js';
import { SAVED_VALUE_INDICATOR } from '../../SAVED_VALUE_INDICATOR.js';
import { UploadArea } from '../../UploadArea.js';
import { Button } from '../../Button.js';

interface RenderFieldProps {
  property: IObjectPropertyInfo;
  isRequired: boolean;
  state?: Record<string, any>;
  context?: Record<string, any>;
  defaultState?: Record<string, any>;
  editable?: boolean;
  autocomplete?: string;
  disabled?: boolean;
  readOnly?: boolean;
  autoHide?: boolean;
  showRememberTip?: boolean;
  saved?: boolean;
  className?: string;
  canShowPassword?: boolean;
  onFocus?: (event: React.FocusEvent<HTMLInputElement>) => void;
}

export const RenderField = observer<RenderFieldProps>(function RenderField({
  property,
  isRequired,
  state,
  defaultState,
  context,
  editable = true,
  autocomplete = '',
  disabled,
  autoHide,
  showRememberTip,
  saved,
  className,
  canShowPassword,
  onFocus,
  readOnly,
}) {
  const translate = useTranslate();
  const labelId = useId();
  const uploadId = useId();

  let readonly = readOnly;

  const controlType = getObjectPropertyType(property);
  const type = getObjectPropertyValueType(property);
  const isPassword = type === 'password';
  const evaluateContext = context ?? { ...defaultState, ...state };

  for (const condition of property.conditions ?? EMPTY_ARRAY) {
    const result = evaluate(condition.expression, evaluateContext);

    if (condition.conditionType === ConditionType.Hide && result === true) {
      return null;
    }

    if (condition.conditionType === ConditionType.ReadOnly && result === true) {
      readonly = true;
    }
  }

  const required = isRequired && !readonly;
  const value =
    readonly && (property.id === 'rowCount' || property.id === 'rowCountEstimate')
      ? getObjectPropertyDisplayValue(property)
      : getObjectPropertyValue(property);

  const defaultValue = getObjectPropertyDefaultValue(property);
  const hint = property.hint === property.displayName ? undefined : property.hint;

  if (controlType === 'link') {
    return (
      <FormFieldDescription label={property.displayName} className={className}>
        <Link href={state?.[property.id!] ?? value} target="_blank" rel="noopener noreferrer">
          {property.description}
        </Link>
      </FormFieldDescription>
    );
  }

  if (!editable) {
    if (autoHide && !isControlPresented(property.id, state)) {
      return null;
    }

    return (
      <FormFieldDescription title={property.description} label={property.displayName} className={className}>
        {state?.[property.id!] ?? value}
      </FormFieldDescription>
    );
  }

  if (controlType === 'checkbox') {
    if (state !== undefined) {
      return (
        <FieldCheckbox
          required={required}
          id={property.id}
          name={property.id!}
          state={state}
          defaultChecked={defaultValue}
          title={property.description}
          disabled={disabled || readonly}
          className={className}
          groupGap
        >
          {property.displayName ?? ''}
        </FieldCheckbox>
      );
    }

    return (
      <FieldCheckbox
        id={property.id}
        name={property.id!}
        checked={value}
        defaultChecked={defaultValue}
        title={property.description}
        disabled={disabled || readonly}
        className={className}
        groupGap
      >
        {property.displayName ?? ''}
      </FieldCheckbox>
    );
  }

  const passwordSaved = showRememberTip && ((isPassword && !!property.value) || saved);
  const passwordSavedMessage = passwordSaved ? translate('core_blocks_object_property_info_password_saved') : undefined;

  function getPlaceholder() {
    if (passwordSaved && isPassword) {
      return SAVED_VALUE_INDICATOR;
    }

    return passwordSavedMessage || property.description;
  }

  const placeholder = getPlaceholder();

  if (controlType === 'selector') {
    if (property.allowCustomValue && state !== undefined) {
      return (
        <Combobox
          required={required}
          name={property.id!}
          value={state[property.id!]}
          defaultValue={defaultValue}
          items={property.validValues!}
          keySelector={getObjectPropertyOptionValue}
          valueSelector={getObjectPropertyOptionName}
          titleSelector={getObjectPropertyOptionName}
          placeholder={placeholder}
          title={property.description}
          disabled={disabled}
          readOnly={readonly}
          description={property.hint}
          className={className}
          allowCustomValue
          onChange={value => {
            state[property.id!] = value ?? '';
          }}
        >
          {property.displayName ?? ''}
        </Combobox>
      );
    }

    if (state !== undefined) {
      return (
        <Select
          required={required}
          name={property.id!}
          state={state}
          items={property.validValues!}
          keySelector={getObjectPropertyOptionValue}
          valueSelector={getObjectPropertyOptionName}
          titleSelector={getObjectPropertyOptionName}
          defaultValue={defaultValue}
          placeholder={placeholder}
          title={property.description}
          disabled={disabled}
          readOnly={readonly}
          description={property.hint}
          className={className}
          portal
        >
          {property.displayName ?? ''}
        </Select>
      );
    }

    return (
      <Select
        required={required}
        name={property.id!}
        items={property.validValues!}
        keySelector={getObjectPropertyOptionValue}
        valueSelector={getObjectPropertyOptionName}
        titleSelector={getObjectPropertyOptionName}
        defaultValue={defaultValue}
        placeholder={placeholder}
        title={property.description}
        disabled={disabled}
        readOnly={readonly}
        description={hint}
        className={className}
        portal
      >
        {property.displayName ?? ''}
      </Select>
    );
  }

  if (controlType === 'uploadable-textarea' && state && property.id) {
    async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
      const file = event.target.files?.[0];

      if (!file) {
        throw new Error('File is not found');
      }

      const process = getTextFileReadingProcess(file);
      const result = await process.promise;

      if (state && property.id) {
        state[property.id] = result;
      }
    }

    return (
      <div className="tw:flex tw:flex-col tw:gap-2">
        <Textarea
          required={required}
          title={state[property.id]}
          labelTooltip={property.description || property.displayName}
          placeholder={placeholder}
          name={property.id}
          state={state}
          disabled={disabled}
          readOnly={readonly}
          className={clsx('tw:flex-0!', className)}
        >
          <span id={labelId}>{property.displayName ?? ''}</span>
        </Textarea>
        <UploadArea aria-labelledby={`${uploadId} ${labelId}`} disabled={disabled || readonly} reset onChange={handleFileUpload}>
          <Button
            id={uploadId}
            aria-labelledby={`${uploadId} ${labelId}`}
            className="tw:w-max"
            tag="div"
            disabled={disabled || readonly}
            variant="secondary"
          >
            {translate('ui_file')}
          </Button>
        </UploadArea>
      </div>
    );
  }

  if (controlType === 'file' && state) {
    return (
      <InputFileTextContent
        required={required}
        tooltip={property.description}
        labelTooltip={property.displayName || property.description}
        name={property.id!}
        state={state}
        disabled={disabled}
        fileName={passwordSavedMessage}
        className={className}
        mapValue={removeMetadataFromDataURL}
      >
        {property.displayName}
      </InputFileTextContent>
    );
  }

  if (controlType === 'textarea') {
    if (state !== undefined) {
      return (
        <Textarea
          required={required}
          title={state[property.id!]}
          labelTooltip={property.description || property.displayName}
          placeholder={placeholder}
          name={property.id!}
          state={state}
          disabled={disabled}
          readOnly={readonly}
          className={className}
        >
          {property.displayName ?? ''}
        </Textarea>
      );
    }

    return (
      <Textarea
        required={required}
        title={value}
        labelTooltip={property.description || property.displayName}
        placeholder={placeholder}
        name={property.id!}
        value={value}
        readOnly={readonly || disabled}
        className={className}
      >
        {property.displayName ?? ''}
      </Textarea>
    );
  }

  if (state !== undefined) {
    return (
      <InputField
        required={required}
        type={type}
        min={property.constraints?.min}
        max={property.constraints?.max}
        title={isPassword ? property.description || property.displayName : undefined}
        labelTooltip={property.description || property.displayName}
        name={property.id!}
        state={state}
        defaultState={defaultState || { [property.id!]: defaultValue }}
        autoHide={autoHide}
        description={hint}
        placeholder={placeholder}
        readOnly={readonly || disabled}
        autoComplete={autocomplete}
        className={className}
        canShowPassword={!!property.id && state[property.id] !== SAVED_VALUE_INDICATOR && canShowPassword}
        onFocus={onFocus}
      >
        {property.displayName}
      </InputField>
    );
  }

  return (
    <InputField
      required={required}
      type={type}
      min={property.constraints?.min}
      max={property.constraints?.max}
      title={isPassword ? property.description || property.displayName : undefined}
      labelTooltip={property.description || property.displayName}
      name={property.id!}
      value={value}
      defaultValue={defaultValue}
      description={hint}
      placeholder={placeholder}
      readOnly={readonly || disabled}
      autoComplete={autocomplete}
      className={className}
      canShowPassword={value !== SAVED_VALUE_INDICATOR && canShowPassword}
      onFocus={onFocus}
    >
      {property.displayName}
    </InputField>
  );
});
