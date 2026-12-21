/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';

import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import {
  useActiveUser,
  useSessionNotifications,
  ColoredContainer,
  Container,
  Form,
  Group,
  GroupTitle,
  InputField,
  ToolsAction,
  ToolsPanel,
  useForm,
  useFormCustomInputValidation,
  usePasswordValidation,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { isValuesEqual } from '@cloudbeaver/core-utils';

import type { UserProfileFormAuthenticationService } from './UserProfileFormAuthenticationService.js';

export function ChangePassword({ draft }: { draft: UserProfileFormAuthenticationService }): React.JSX.Element {
  const translate = useTranslate();
  const notificationService = useSessionNotifications();
  const session = useEffectSession();
  const { user, loading } = useActiveUser(false);
  const state = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  const disabled = loading || !user || user.isAnonymous;

  const form = useForm({
    async onSubmit() {
      try {
        if (disabled || !session?.active || !(await draft.submit(session)) || !session.active) {
          return;
        }

        form.ref?.reset();
        notificationService.logSuccess({ title: 'plugin_user_profile_authentication_change_password_success' });
      } catch (exception) {
        if (exception instanceof Error) {
          notificationService.logException(exception);
        }
      }
    },
  });

  const passwordValidationRef = usePasswordValidation(form);
  const { ref: repeatRef, revalidate } = useFormCustomInputValidation<string>(value => {
    if (!isValuesEqual(value, draft.getSnapshot().password, null)) {
      return translate('authentication_user_passwords_not_match');
    }

    return null;
  }, form);

  function resetForm() {
    draft.reset();
    form.ref?.reset();
  }

  return (
    <ColoredContainer wrap overflow gap>
      <Container medium gap>
        <Form context={form}>
          <ColoredContainer parent overflow compact vertical noWrap gap>
            <Group overflow box keepSize>
              <ToolsPanel size="large" rounded>
                <ToolsAction icon="admin-save" viewBox="0 0 24 24" onClick={() => form.submit()}>
                  {translate('plugin_user_profile_authentication_change_password_submit_label')}
                </ToolsAction>
                <ToolsAction icon="admin-cancel" viewBox="0 0 24 24" onClick={resetForm}>
                  {translate('ui_clear')}
                </ToolsAction>
              </ToolsPanel>
            </Group>

            <Group form gap>
              <GroupTitle>{translate('plugin_user_profile_authentication_change_password')}</GroupTitle>
              <InputField
                type="password"
                name="oldPassword"
                value={state.oldPassword}
                readOnly={disabled}
                small
                required
                onChange={value => draft.edit('oldPassword', value)}
              >
                {translate('plugin_user_profile_authentication_change_password_current_password')}
              </InputField>
              <InputField
                ref={passwordValidationRef}
                type="password"
                name="password"
                autoComplete="new-password"
                value={state.password}
                readOnly={disabled}
                small
                required
                onChange={value => {
                  draft.edit('password', value);
                  revalidate();
                }}
              >
                {translate('plugin_user_profile_authentication_change_password_new_password')}
              </InputField>
              <InputField
                ref={repeatRef}
                type="password"
                name="repeatedPassword"
                value={state.repeatedPassword}
                readOnly={disabled}
                small
                required
                onChange={value => draft.edit('repeatedPassword', value)}
              >
                {translate('plugin_user_profile_authentication_change_password_repeat_password')}
              </InputField>
            </Group>
          </ColoredContainer>
        </Form>
      </Container>
    </ColoredContainer>
  );
}
