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
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  InfoItem,
  StatusMessage,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { type NavNode, NavNodeInfoResource, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';
import { Tab, TabList, TabPanel, TabsState, TabStatusDot, TabTitle } from '@cloudbeaver/core-ui';
import { getFirstException } from '@cloudbeaver/core-utils';

import type { NavFilterScope } from '../NavNodeFilters.js';
import { NavSharedFiltersResource } from '../NavSharedFiltersResource.js';
import { NavFiltersPanel } from './NavFiltersPanel.js';
import styles from './NavigationTreeFiltersDialog.module.css';
import { useNavFiltersDialog } from './useNavFiltersDialog.js';

interface IPayload {
  node: NavNode;
  onClose(): void;
}

export const NavigationTreeFiltersDialog: DialogComponent<IPayload> = observer(function NavigationTreeFiltersDialog({ payload }) {
  const { node, onClose } = payload;
  const translate = useTranslate();
  const style = useS(styles);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const canEditShared = useService(NavSharedFiltersResource).canEdit(node.uri);

  const [selectedScope, setSelectedScope] = useState<NavFilterScope>('private');
  const scope = canEditShared ? selectedScope : 'private';

  const { privateFilters, sharedFilters, activeFilters, applyFilters, close } = useNavFiltersDialog(node, scope, canEditShared, onClose);

  const isLoading = activeFilters.loadState.isLoading();
  const loadError = getFirstException(activeFilters.loadState.exception);

  const displayPath = [...navNodeInfoResource.getParents(node.uri), node.uri]
    .filter(id => id !== ROOT_NODE_PATH)
    .map(id => navNodeInfoResource.get(id)?.name)
    .filter(Boolean)
    .join(' › ');

  const title = translate('plugin_navigation_tree_filters_configuration', undefined, { name: node.name });
  const privateTabLabel = translate('plugin_navigation_tree_filters_private');
  const sharedTabLabel = translate('plugin_navigation_tree_filters_shared');
  const applyLabel = scope === 'shared' ? 'plugin_navigation_tree_filters_apply_shared' : 'plugin_navigation_tree_filters_apply_private';
  const unsavedLabel = translate('ui_save_reminder');

  return (
    <CommonDialogWrapper size="large" aria-label={title} className={style['dialog']}>
      <CommonDialogHeader
        className={style['header']}
        title={title}
        subTitle={
          <span className={style['path']} title={displayPath}>
            {displayPath}
          </span>
        }
        icon="filter"
        onReject={isLoading ? undefined : close}
      />
      <CommonDialogBody noOverflow>
        <div className={style['content']} inert={isLoading}>
          <TabsState currentTabId={scope} onChange={({ tabId }) => setSelectedScope(tabId === 'shared' ? 'shared' : 'private')}>
            <TabList aria-label="plugin_navigation_tree_filters_scope" underline>
              <Tab tabId="private">
                <TabTitle>{privateTabLabel}</TabTitle>
                {!privateFilters.isSaved && <TabStatusDot label={unsavedLabel} />}
              </Tab>
              {canEditShared && (
                <Tab tabId="shared">
                  <TabTitle>{sharedTabLabel}</TabTitle>
                  {!sharedFilters.isSaved && <TabStatusDot label={unsavedLabel} />}
                </Tab>
              )}
            </TabList>
            <TabPanel key={scope} tabId={scope} contents>
              {loadError ? (
                <StatusMessage exception={loadError} message="plugin_navigation_tree_filters_load_fail" />
              ) : (
                <NavFiltersPanel editor={activeFilters.editor} />
              )}
            </TabPanel>
          </TabsState>
          <div className={style['hints']}>
            <div aria-live="polite">
              {activeFilters.editor.draft !== null ? (
                <InfoItem info="plugin_navigation_tree_filters_info" icon="/icons/preload/info_icon_sm.svg" compact />
              ) : (
                <InfoItem className={style['error']} info="plugin_navigation_tree_filters_invalid" icon="/icons/preload/error_icon_sm.svg" compact />
              )}
            </div>
            <InfoItem info="plugin_navigation_tree_filters_hint" icon="/icons/preload/info_icon_sm.svg" compact />
            <InfoItem info="plugin_navigation_tree_filters_ai_hint" icon="/icons/preload/info_icon_sm.svg" compact />
          </div>
        </div>
      </CommonDialogBody>
      <CommonDialogFooter>
        <div className={style['footerContainer']}>
          <Button variant="secondary" disabled={isLoading} onClick={close}>
            {translate('ui_close')}
          </Button>
          <Button disabled={!activeFilters.canApply} loader onClick={applyFilters}>
            {translate(canEditShared ? applyLabel : 'ui_apply')}
          </Button>
        </div>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
