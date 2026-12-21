/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { Effect } from 'effect';
import { captureDatabasePasswordChange } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import {
  useSessionNotifications,
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  Container,
  Fill,
  Form,
  InputField,
  useForm,
  useFormCustomInputValidation,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { isValuesEqual } from '@cloudbeaver/core-utils';

export interface IChangeDatabasePasswordDialogPayload {
  projectId: string;
  connectionId: string;
}

export const ChangeDatabasePasswordDialog: DialogComponent<IChangeDatabasePasswordDialogPayload, null> = function ChangeDatabasePasswordDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const session = useEffectSession();
  const notificationService = useSessionNotifications();
  const [owner] = useState(() =>
    session?.active
      ? { session, projectId: payload.projectId, connectionId: payload.connectionId, command: captureDatabasePasswordChange(session, payload) }
      : null,
  );

  const [state, setState] = useState({ currentPassword: '', newPassword: '', repeatPassword: '' });
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef<object | null>(null);
  const attached = useRef(false);
  const valid = owner && owner.session === session && owner.projectId === payload.projectId && owner.connectionId === payload.connectionId;
  useLayoutEffect(() => {
    attached.current = !!valid;

    if (!valid) {
      rejectDialog();
      return;
    }

    const detach = owner.session.subscribeRetirement(() => {
      attached.current = false;
      rejectDialog();
    });

    return () => {
      attached.current = false;
      detach();
    };
  }, [valid, owner, rejectDialog]);

  function cancel() {
    attached.current = false;
    rejectDialog();
  }

  const form = useForm({
    async onSubmit() {
      if (
        !owner ||
        !attached.current ||
        pending.current ||
        !state.currentPassword ||
        !state.newPassword ||
        state.newPassword !== state.repeatPassword
      ) {
        return;
      }

      if (!owner.command.current()) {
        cancel();
        return;
      }

      const submission = {};
      pending.current = submission;
      const current = () => attached.current && pending.current === submission;
      setSubmitting(true);

      try {
        const changed = await Effect.runPromise(owner.command.submit(state.currentPassword, state.newPassword, current));

        if (!current() || !owner.command.current()) {
          return;
        }

        if (!changed) {
          notificationService.logError({ title: 'plugin_connections_change_db_password_failed' });
          return;
        }

        notificationService.logSuccess({
          title: 'plugin_connections_change_db_password_success',
        });

        attached.current = false;
        resolveDialog(null);
      } catch (exception) {
        if (current() && owner.command.current()) {
          notificationService.logException(exception as Error, 'plugin_connections_change_db_password_failed');
        }
      } finally {
        if (current()) {
          pending.current = null;
          setSubmitting(false);

          if (!owner.command.current()) {
            cancel();
          }
        }
      }
    },
  });

  const { ref: repeatRef, revalidate } = useFormCustomInputValidation<string>(
    value => (isValuesEqual(value, state.newPassword, '') ? null : translate('plugin_connections_change_db_password_mismatch')),
    form,
  );

  useLayoutEffect(() => {
    if (state.repeatPassword) {
      revalidate();
    }
  }, [state.newPassword, state.repeatPassword, revalidate]);

  return (
    <CommonDialogWrapper size="small" fixedWidth>
      <CommonDialogHeader title="plugin_connections_change_db_password_dialog_title" onReject={cancel} />
      <CommonDialogBody>
        <Form context={form}>
          <Container center gap>
            <InputField
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              value={state.currentPassword}
              readOnly={submitting}
              required
              onChange={currentPassword => setState(previous => ({ ...previous, currentPassword }))}
            >
              {translate('plugin_connections_change_db_password_current')}
            </InputField>
            <InputField
              type="password"
              name="newPassword"
              autoComplete="new-password"
              value={state.newPassword}
              readOnly={submitting}
              required
              onChange={newPassword => setState(previous => ({ ...previous, newPassword }))}
            >
              {translate('plugin_connections_change_db_password_new')}
            </InputField>
            <InputField
              ref={repeatRef}
              type="password"
              name="repeatPassword"
              autoComplete="new-password"
              value={state.repeatPassword}
              readOnly={submitting}
              required
              onChange={repeatPassword => setState(previous => ({ ...previous, repeatPassword }))}
            >
              {translate('plugin_connections_change_db_password_repeat')}
            </InputField>
          </Container>
        </Form>
      </CommonDialogBody>
      <CommonDialogFooter>
        <Button variant="secondary" onClick={cancel}>
          {translate('ui_processing_cancel')}
        </Button>
        <Fill />
        <Button disabled={submitting || !state.currentPassword || !state.newPassword || !state.repeatPassword} onClick={() => form.submit()}>
          {translate('plugin_connections_change_db_password_submit')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
};
