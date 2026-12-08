/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import {
  AdministrationPageContent,
  AdministrationPageHeader,
  AdministrationPageTitle,
  type AdministrationItemContentProps,
} from '@cloudbeaver/core-administration';
import {
  Button,
  Group,
  ObjectPropertyInfoForm,
  useClipboard,
  useTranslate,
  useObjectPropertyCategories,
  GroupTitle,
  Container,
} from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import type { SystemInformationReadAccess } from './systemInformationQuery.js';
import { useSystemInformation } from './useSystemInformation.js';

export function createSystemInformation(access: SystemInformationReadAccess): TabContainerPanelComponent<AdministrationItemContentProps> {
  return observer(function SystemInformation() {
    const translate = useTranslate();
    const copy = useClipboard();
    const properties = useSystemInformation(access);
    const { categories, isUncategorizedExists } = useObjectPropertyCategories(properties);

    function copyToClipboard() {
      copy(
        properties.map(property => `${property.category ? property.category + '/' : ''}${property.displayName}: ${property.value}`).join('\n'),
        true,
      );
    }

    return (
      <>
        <AdministrationPageHeader
          actionsSlot={
            <Button variant="secondary" onClick={copyToClipboard}>
              {translate('ui_copy_to_clipboard')}
            </Button>
          }
        >
          <AdministrationPageTitle>{translate('plugin_system_information_administration_tab_title')}</AdministrationPageTitle>
        </AdministrationPageHeader>
        <AdministrationPageContent>
          <div className="tw:shrink-0">
            <Group gap medium wrap>
              {isUncategorizedExists && (
                <Container gap>
                  <ObjectPropertyInfoForm category={null} properties={properties} small fill readOnly />
                </Container>
              )}
              {categories.map(category => (
                <Container key={category} gap>
                  <GroupTitle>{category}</GroupTitle>
                  <ObjectPropertyInfoForm category={category} properties={properties} small fill readOnly />
                </Container>
              ))}
            </Group>
          </div>
        </AdministrationPageContent>
      </>
    );
  });
}
