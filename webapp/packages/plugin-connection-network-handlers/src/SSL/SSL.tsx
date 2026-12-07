/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import {
  FieldCheckbox,
  Form,
  GroupTitle,
  IconOrImage,
  ObjectPropertyInfoForm,
  s,
  SAVED_VALUE_INDICATOR,
  Switch,
  useAdministrationSettings,
  useAutoLoad,
  useObjectPropertyCategories,
  useServerConfig,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { NetworkHandlerConfigInput, NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import { type TabContainerPanelComponent, useTab } from '@cloudbeaver/core-ui';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

import styles from './SSL.module.css';
import { useConnectionExactRead, useConnectionNetworkHandlers } from '@cloudbeaver/core-connections';
import { ConnectionSectionWrapper, getConnectionFormOptionsPart, type IConnectionFormProps } from '@cloudbeaver/plugin-connections';

interface Props extends IConnectionFormProps {
  handler: NetworkHandlerDescriptor;
  handlerState: NetworkHandlerConfigInput;
  descriptionSlot: ReactNode;
}

export function createSSL(useLoadOptions = useAutoLoad): TabContainerPanelComponent<Props> {
  return observer<Parameters<TabContainerPanelComponent<Props>>[0]>(function SSL({ formState, handler, handlerState, tabId, descriptionSlot }) {
    const translate = useTranslate();
    const { selected } = useTab(tabId);
    const style = useS(styles);
    const { credentialsSavingEnabled } = useAdministrationSettings();
    const { categories, isUncategorizedExists } = useObjectPropertyCategories(handler.properties);
    const serverConfigResource = useServerConfig(selected);

    const disabled = formState.isDisabled || formState.isReadOnly;
    const enabled = handlerState.enabled || false;
    const optionsPart = getConnectionFormOptionsPart(formState);
    const { connection } = useConnectionExactRead(selected ? optionsPart.connectionKey : null);

    const configuredHandlers = useConnectionNetworkHandlers(selected && connection ? optionsPart.connectionKey : null);
    const initialHandler = configuredHandlers.find(h => h.id === handler.id);
    const projectInfoResource = useService(ProjectInfoResource);
    const isSharedProject = projectInfoResource.isProjectShared(formState.state.projectId);

    const canSave = handler.properties.length > 0 && credentialsSavingEnabled;

    useLoadOptions(SSL, optionsPart, enabled);

    return (
      <Form className={s(style, { form: true })}>
        <ConnectionSectionWrapper>
          <Switch id="ssl-enable-switch" name="enabled" state={handlerState} description={descriptionSlot} mod={['primary']} disabled={disabled}>
            {translate('plugin_connection_network_handlers_connection_ssl_enable')}
          </Switch>
          {isUncategorizedExists && (
            <ObjectPropertyInfoForm
              state={handlerState.properties}
              properties={handler.properties}
              category={null}
              disabled={disabled || !enabled}
              isSaved={p => !!p.id && initialHandler?.secureProperties[p.id] === SAVED_VALUE_INDICATOR}
              autocompleteSectionName="section-ssl"
              hideEmptyPlaceholder
              showRememberTip
            />
          )}
          {categories.map(category => (
            <section key={category} className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2">
              <GroupTitle keepSize>{category}</GroupTitle>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
                <ObjectPropertyInfoForm
                  state={handlerState.properties}
                  properties={handler.properties}
                  category={category}
                  disabled={disabled || !enabled}
                  isSaved={p => !!p.id && initialHandler?.secureProperties[p.id] === SAVED_VALUE_INDICATOR}
                  autocompleteSectionName="section-ssl"
                  hideEmptyPlaceholder
                  showRememberTip
                />
              </div>
            </section>
          ))}
          {canSave && !optionsPart.state.sharedCredentials && (
            <FieldCheckbox
              id={handler.id + '_savePassword'}
              name="savePassword"
              state={handlerState}
              disabled={disabled || !enabled || optionsPart.state.sharedCredentials}
              title={translate(
                !isSharedProject || serverConfigResource.data?.distributed
                  ? 'plugin_connection_network_handlers_save_credentials_for_user_tooltip'
                  : 'plugin_connection_network_handlers_save_credentials_shared_tooltip',
              )}
            >
              {translate(
                !isSharedProject || serverConfigResource.data?.distributed
                  ? 'plugin_connection_network_handlers_save_credentials_for_user'
                  : 'plugin_connection_network_handlers_save_credentials_shared',
              )}
            </FieldCheckbox>
          )}

          <a
            className="tw:flex tw:items-center tw:gap-2 tw:text-balance"
            href={WEBSITE_LINKS.SSL_CONFIGURATION_DOCUMENTATION_PAGE}
            target="_blank"
            rel="noreferrer"
          >
            <IconOrImage width={16} icon="/icons/documentation_link_sm.svg" /> {translate('plugin_connection_network_handlers_connection_ssl_docs')}
          </a>
        </ConnectionSectionWrapper>
      </Form>
    );
  });
}

export const SSL = createSSL();
