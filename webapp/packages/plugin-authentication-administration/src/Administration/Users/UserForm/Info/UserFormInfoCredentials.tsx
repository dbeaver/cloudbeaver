/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useState } from 'react';

import {
  Container,
  GroupTitle,
  InputField,
  Radio,
  RadioGroup,
  useExecutor,
  useFormCustomInputValidation,
  usePasswordValidation,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { FormMode } from '@cloudbeaver/core-ui';
import { isValuesEqual } from '@cloudbeaver/core-utils';

import type { UserFormProps } from '../AdministrationUserFormService.js';
import type { UserFormInfoPart } from './UserFormInfoPart.js';
import { ENTITY_ID_VALIDATION } from '../../shared/ENTITY_ID_VALIDATION.js';

const PASSWORD_PLACEHOLDER = '••••••';

interface Props extends UserFormProps {
  tabState: UserFormInfoPart;
  disabled: boolean;
}

export const UserFormInfoCredentials = observer<Props>(function UserFormInfoCredentials({ formState, tabState, disabled }) {
  const translate = useTranslate();
  const editing = formState.mode === FormMode.Edit;
  const passwordValidationRef = usePasswordValidation();
  const { providers, selected } = tabState.passwordProviderSelection;
  const providerRequired = !editing || !!tabState.state.password;

  const [repeatedPassword, setRepeatedPassword] = useState('');

  const { ref: usernameValidationRef } = useFormCustomInputValidation<string>(value => {
    const v = value.trim();

    if (!v) {
      return translate('ui_field_is_required');
    }

    if (!v.match(ENTITY_ID_VALIDATION)) {
      return translate('plugin_authentication_administration_user_username_validation_error');
    }

    return null;
  });

  const { ref: passwordRepeatRef } = useFormCustomInputValidation<string>(value => {
    if (!isValuesEqual(value, tabState.state.password, null)) {
      return translate('authentication_user_passwords_not_match');
    }

    return null;
  });

  useExecutor({
    executor: formState.submitTask,
    handlers: [
      function handleSubmit() {
        setRepeatedPassword('');
      },
    ],
  });

  return (
    <Container gap vertical noWrap>
      <GroupTitle keepSize>{translate('authentication_user_credentials')}</GroupTitle>
      <InputField
        ref={usernameValidationRef}
        description={!editing ? translate('authentication_user_name_description') : undefined}
        type="text"
        name="userId"
        state={tabState.state}
        readOnly={editing || disabled}
        keepSize
        tiny
        required
      >
        {translate('authentication_user_name')}
      </InputField>
      {providers.length > 0 && (
        <>
          {providers.length === 1 ? (
            <InputField type="text" value={selected?.label ?? ''} readOnly keepSize tiny>
              {translate('authentication_administration_password_provider')}
            </InputField>
          ) : (
            <RadioGroup
              label={translate('authentication_administration_password_provider')}
              name="passwordProviderId"
              state={tabState.state}
              required={providerRequired}
            >
              {providers.map(provider => (
                <Radio
                  key={provider.id}
                  name={`${formState.id}_passwordProviderId`}
                  value={provider.id}
                  disabled={disabled}
                  required={providerRequired}
                >
                  {provider.label}
                </Radio>
              ))}
            </RadioGroup>
          )}
          <InputField
            ref={passwordValidationRef}
            type="password"
            name="password"
            state={tabState.state}
            autoComplete="new-password"
            placeholder={editing ? PASSWORD_PLACEHOLDER : ''}
            canShowPassword={tabState.state['password'] !== ''}
            readOnly={disabled}
            required={!editing}
            keepSize
            tiny
          >
            {translate('authentication_user_password')}
          </InputField>
          <InputField
            ref={passwordRepeatRef}
            type="password"
            placeholder={editing ? PASSWORD_PLACEHOLDER : ''}
            readOnly={disabled}
            required={!editing}
            value={repeatedPassword}
            canShowPassword={repeatedPassword !== ''}
            keepSize
            tiny
            onChange={v => setRepeatedPassword(v)}
          >
            {translate('authentication_user_password_repeat')}
          </InputField>
        </>
      )}
    </Container>
  );
});
