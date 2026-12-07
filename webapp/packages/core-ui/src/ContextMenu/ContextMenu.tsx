/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import React, { use, useLayoutEffect, useMemo } from 'react';

import { MenuItemElement, useAutoLoad, useAutoLoadWith, useObjectRef, useTranslate } from '@cloudbeaver/core-blocks';
import type { IContextMenuProps } from './IContextMenuProps.js';
import { MenuButton, MenuProvider, Menu, type HovercardStoreState, useMenuStore, useStoreState } from '@dbeaver/ui-kit';
import { RenderMenuItems } from './RenderMenuItems.js';
import { type IMenuContext, MenuContext } from './MenuContext.js';
import { GroupComponent } from './GroupComponent.js';
import { GroupArrowComponent } from './GroupArrowComponent.js';

export interface IContextMenuNewProps extends IContextMenuProps {
  render?: React.ReactElement;
  placement?: HovercardStoreState['placement'];
  showOnHover?: boolean;
  ref?: React.ForwardedRef<HTMLButtonElement>;
  shift?: number;
  gutter?: number;
  autoFocusOnShow?: boolean;
  modal?: boolean;
}

function createContextMenu(
  useLoad: (component: { name: string }, menu: IContextMenuNewProps['menu'], open: boolean) => void,
  getDirectMenuComponent?: () => React.FC<IContextMenuNewProps>,
): React.FC<IContextMenuNewProps> {
  return observer<IContextMenuNewProps>(function ContextMenuRender({
    contextMenuPosition,
    menu: menuData,
    children,
    placement,
    visible,
    onVisibleSwitch,
    rtl,
    shift,
    gutter,
    autoFocusOnShow,
    modal,
    ...rest
  }) {
    const translate = useTranslate();
    const parent = use(MenuContext);
    const menu = useMenuStore({ placement, rtl: rtl || parent?.rtl, open: visible });
    const isRtl = useStoreState(menu, 'rtl');
    const isMenuOpen = useStoreState(menu, 'open');
    const isAutoFocus = useStoreState(menu, 'autoFocusOnShow');

    const handler = menuData.handler;

    useLoad({ name: `${ContextMenuRender.name}(${menuData.menu.id})` }, menuData, isMenuOpen);

    const handlers = useObjectRef(
      () => ({
        getAnchorRect() {
          if (this.contextMenuPosition?.position) {
            return this.contextMenuPosition.position;
          }

          return null;
        },
        handleVisibleSwitch(visible: boolean) {
          this.onVisibleSwitch?.(visible);

          if (visible) {
            this.handler?.handler?.(this.menuData.context);
          } else {
            this.contextMenuPosition?.close();
          }
        },
      }),
      { menuData, handler, onVisibleSwitch, contextMenuPosition },
      ['getAnchorRect', 'handleVisibleSwitch'],
    );

    const showAtPosition = !!contextMenuPosition?.position;
    const hasTrigger = !!rest.render || React.Children.toArray(children).length > 0;

    useLayoutEffect(() => {
      if (showAtPosition) {
        menu.show();
        menu.render();
      }
    }, [showAtPosition, menu]);

    const menuContext = useMemo<IMenuContext>(() => ({ menu: menuData, rtl: isRtl }), [menuData, isRtl]);

    useLayoutEffect(() => {
      if (autoFocusOnShow && !isAutoFocus) {
        menu.setAutoFocusOnShow(true);
      }
    }, [autoFocusOnShow, isAutoFocus, menu]);

    if (handler?.isHidden?.(menuData.context)) {
      return null;
    }

    return (
      <MenuContext value={menuContext}>
        <MenuProvider store={menu} setOpen={handlers.handleVisibleSwitch}>
          {hasTrigger && (
            <MenuButton {...rest} title={rest.title ?? translate(menuData.menu.info.tooltip || menuData.menu.info.label)}>
              {children}
            </MenuButton>
          )}
          <Menu
            modal={modal}
            aria-label={translate(menuData.menu.info.label)}
            getAnchorRect={contextMenuPosition ? handlers.getAnchorRect : undefined}
            shift={shift}
            gutter={gutter}
            dir={isRtl ? 'rtl' : 'ltr'}
          >
            {isMenuOpen && (
              <RenderMenuItems
                menu={menuData}
                menuComponent={ContextMenu}
                directMenuComponent={getDirectMenuComponent?.()}
                itemComponent={MenuItemElement}
                groupComponent={GroupComponent}
                groupArrowComponent={GroupArrowComponent}
              />
            )}
          </Menu>
        </MenuProvider>
      </MenuContext>
    );
  });
}

export const ContextMenu = createContextMenu((component, menu, open) => useAutoLoad(component, menu.loaders, true, open, true));
export const ContextMenuWithExpiry = createContextMenu(
  (component, menu, open) => useAutoLoadWith(menu.binding!.loaderExpiry!, component, menu.loaders, true, open, true),
  (): React.FC<IContextMenuNewProps> => ContextMenuWithExpiry,
);
