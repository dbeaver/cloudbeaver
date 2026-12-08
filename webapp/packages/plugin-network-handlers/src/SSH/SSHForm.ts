/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment, useCallback } from 'react';
import { jsx } from 'react/jsx-runtime';

import {
  Button,
  Container,
  Expandable,
  FieldCheckbox,
  InputField,
  Select,
  Switch,
  useAdministrationSettings,
  useServerConfig,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NetworkHandlerAuthType, type NetworkHandlerConfigInput } from '@cloudbeaver/core-sdk';

import { sshAuthTypes } from './sshAuthTypes.js';
import { SSHKeyUploader } from './SSHKeyUploader.js';
import { SSH_TUNNEL_ID } from './SSH_TUNNEL_ID.js';
import { useSSHConnectionTest } from './useSSHConnectionTest.js';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';

export interface ISSHCredentialsSavingConfig {
  enabled: boolean;
  isSharedProject: boolean;
  isDistributed: boolean;
  checkboxId?: string;
}

export interface ISSHFormProps {
  state: NetworkHandlerConfigInput;
  initialState?: NetworkHandlerConfigInput | null;
  disabled?: boolean;
  readonly?: boolean;
  sharedCredentials?: boolean;
  /** Omit for handlers not bound to any particular project, e.g. global network profiles */
  projectId?: string;
  connectionId?: string;
}

type SSHAuthTypeSelectProps = React.ComponentProps<typeof Select<(typeof sshAuthTypes)[number], 'authType', NetworkHandlerConfigInput>>;
type SSHProperties = NetworkHandlerConfigInput['properties'];

export function createSSHForm(renderAuthType: (props: SSHAuthTypeSelectProps) => React.JSX.Element): React.FC<ISSHFormProps> {
  return observer<ISSHFormProps>(function SSHForm({ state, initialState, disabled, readonly, sharedCredentials = false, projectId, connectionId }) {
    const translate = useTranslate();
    const { testLoading, testTunnel } = useSSHConnectionTest(state, projectId, connectionId);

    const enabled = state.enabled;
    const disabledInternal = disabled || readonly || enabled === false;
    const keyAuth = state.authType === NetworkHandlerAuthType.PublicKey;

    const passwordFilled = (initialState?.password === null && state.password !== '') || !!state.password?.length;
    const testAvailable = keyAuth ? !!state.key?.length : passwordFilled;

    const serverConfigResource = useServerConfig();

    const passwordLabel = keyAuth ? 'Passphrase' : translate('plugin_network_handlers_ssh_tunnel_password');
    const passwordSaved = initialState?.password === '' && initialState?.authType === state.authType;
    const keySaved = initialState?.key === '';

    const aliveIntervalLabel = translate('plugin_network_handlers_ssh_tunnel_advanced_settings_alive_interval');
    const connectTimeoutLabel = translate('plugin_network_handlers_ssh_tunnel_advanced_settings_connect_timeout');
    const { credentialsSavingEnabled } = useAdministrationSettings();
    const projectInfoResource = useService(ProjectInfoResource);
    const isSharedProject = projectInfoResource.isProjectShared(projectId ?? null);
    const showSaveCredentials = credentialsSavingEnabled && !sharedCredentials;

    const handleAuthTypeChange = useCallback(() => {
      state.password = '';
    }, [state]);

    return createElement(
      Fragment,
      null,
      createElement(
        Switch<'enabled'>,
        { id: 'ssh-enable-switch', name: 'enabled', state, mod: ['primary'], disabled: disabled || readonly },
        translate('plugin_network_handlers_ssh_tunnel_enable'),
      ),
      renderAuthType({
        name: 'authType',
        state,
        items: sshAuthTypes,
        keySelector: value => value.key,
        valueSelector: value => value.label,
        disabled: disabledInternal,
        tiny: true,
        onSelect: handleAuthTypeChange,
        children: translate('plugin_network_handlers_ssh_tunnel_auth_type'),
      }),
      createElement(
        Container,
        { wrap: true, gap: true },
        createElement(
          InputField<SSHProperties, 'host'>,
          { type: 'text', name: 'host', state: state.properties, autoComplete: 'on', readOnly: disabledInternal, required: true, small: true },
          translate('plugin_network_handlers_ssh_tunnel_host'),
        ),
        createElement(
          InputField<SSHProperties, 'port'>,
          { type: 'number', name: 'port', state: state.properties, autoComplete: 'on', readOnly: disabledInternal, required: true, tiny: true },
          translate('plugin_network_handlers_ssh_tunnel_port'),
        ),
      ),
      createElement(
        Container,
        { wrap: true, gap: true },
        createElement(
          InputField<NetworkHandlerConfigInput, 'userName'>,
          {
            type: 'text',
            name: 'userName',
            state,
            readOnly: disabledInternal,
            required: state.savePassword,
            autoComplete: 'section-ssh-authentication username',
            tiny: true,
            fill: true,
          },
          translate('plugin_network_handlers_ssh_tunnel_user'),
        ),
        createElement(
          InputField<NetworkHandlerConfigInput, 'password'>,
          {
            type: 'password',
            name: 'password',
            autoComplete: 'section-ssh-authentication new-password',
            state,
            readOnly: disabledInternal,
            required: !passwordSaved && !keyAuth && state.savePassword,
            description: passwordSaved ? translate('ui_processing_saved') : undefined,
            tiny: true,
            fill: true,
          },
          passwordLabel,
        ),
        keyAuth && createElement(SSHKeyUploader, { state, saved: keySaved, disabled: disabledInternal, readonly }),
      ),
      showSaveCredentials &&
        createElement(
          FieldCheckbox<'savePassword'>,
          {
            id: SSH_TUNNEL_ID + '_savePassword',
            title: translate(
              !isSharedProject || serverConfigResource.data?.distributed
                ? 'plugin_network_handlers_save_credentials_for_user_tooltip'
                : 'plugin_network_handlers_save_credentials_shared_tooltip',
            ),
            name: 'savePassword',
            state,
            disabled: disabledInternal,
          },
          translate(
            !isSharedProject || serverConfigResource.data?.distributed
              ? 'plugin_network_handlers_save_credentials_for_user'
              : 'plugin_network_handlers_save_credentials_shared',
          ),
        ),
      jsx(Expandable, {
        label: translate('plugin_network_handlers_ssh_tunnel_advanced_settings'),
        className: 'tw:pt-2!',
        children: createElement(
          Container,
          { gap: true },
          createElement(
            InputField<SSHProperties, 'aliveInterval'>,
            {
              type: 'number',
              name: 'aliveInterval',
              state: state.properties,
              readOnly: disabledInternal,
              labelTooltip: aliveIntervalLabel,
              tiny: true,
            },
            aliveIntervalLabel,
          ),
          createElement(
            InputField<SSHProperties, 'sshConnectTimeout'>,
            {
              type: 'number',
              name: 'sshConnectTimeout',
              state: state.properties,
              readOnly: disabledInternal,
              labelTooltip: connectTimeoutLabel,
              tiny: true,
            },
            connectTimeoutLabel,
          ),
        ),
      } satisfies React.ComponentProps<typeof Expandable>),
      createElement(
        Button,
        { type: 'button', disabled: disabled || !enabled || testLoading || !testAvailable, loader: true, onClick: testTunnel },
        translate('plugin_connection_network_handlers_ssh_test'),
      ),
    );
  });
}

export const SSHForm = createSSHForm(props => jsx(Select, { ...props } satisfies SSHAuthTypeSelectProps));
