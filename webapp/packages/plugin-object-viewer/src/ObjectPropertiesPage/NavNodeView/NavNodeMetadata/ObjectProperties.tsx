/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  ColoredContainer,
  Group,
  GroupTitle,
  Loader,
  ObjectPropertyInfoForm,
  TextPlaceholder,
  useObjectPropertyCategories,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { useDatabaseObjectInfo } from '@cloudbeaver/plugin-navigation-tree';

interface Props {
  objectId: string;
}

const emptyArray: IObjectPropertyInfo[] = [];

export const ObjectProperties = observer<Props>(function ObjectProperties({ objectId }) {
  const translate = useTranslate();
  const { dbObject, loader } = useDatabaseObjectInfo(objectId);
  const properties = dbObject?.object?.properties;
  const { categories, isUncategorizedExists } = useObjectPropertyCategories(properties ?? emptyArray);

  return (
    <Loader loader={false} state={loader}>
      {!properties || properties.length === 0 ? (
        <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>
      ) : (
        <ColoredContainer overflow parent gap>
          {isUncategorizedExists && (
            <Group gap large>
              <ObjectPropertyInfoForm properties={properties} category={null} small readOnly />
            </Group>
          )}
          {categories.map(category => (
            <Group key={category} gap large>
              <GroupTitle>{category}</GroupTitle>
              <ObjectPropertyInfoForm properties={properties} category={category} small readOnly />
            </Group>
          ))}
        </ColoredContainer>
      )}
    </Loader>
  );
});
