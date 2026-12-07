/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  getComputed,
  useTranslate,
  type IMenuItemElementProps,
  type IMenuItemGroupArrowElementProps,
  type IMenuItemGroupElementProps,
} from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import {
  DATA_CONTEXT_MENU_NESTED,
  DATA_CONTEXT_SUBMENU_ITEM,
  type IMenuBinding,
  type IMenuActionItem,
  type IMenuData,
  type IMenuSubMenuItem,
  MenuActionItem,
  MenuService,
  useBoundMenu,
  useMenu,
} from '@cloudbeaver/core-view';

import type { IContextMenuNewProps } from './ContextMenu.js';
import { type HovercardStoreState, MenuItem } from '@dbeaver/ui-kit';
import { useService } from '@cloudbeaver/core-di';
import { MenuActionElement } from './MenuActionElement.js';
import { MenuContext, type IMenuContext } from './MenuContext.js';
import { use, useCallback, useMemo } from 'react';

export interface ISubMenuElementProps extends Omit<React.ButtonHTMLAttributes<any>, 'style'> {
  menuData: IMenuData;
  subMenu: IMenuSubMenuItem;
  onlyIcons?: boolean;
  showSubmenuOnHover?: boolean;
  placement?: HovercardStoreState['placement'];
  menuComponent: React.FC<IContextMenuNewProps>;
  directMenuComponent?: React.FC<IContextMenuNewProps>;
  itemComponent: React.FC<IMenuItemElementProps>;
  groupComponent: React.FC<IMenuItemGroupElementProps>;
  groupArrowComponent: React.FC<IMenuItemGroupArrowElementProps>;
}

type BoundProps = ISubMenuElementProps & { binding: IMenuBinding };
type NestedMenu = readonly [Pick<MenuService, 'createActionItem'>, IMenuData];

function useLegacyNestedMenu({ menuData, subMenu }: ISubMenuElementProps): NestedMenu {
  const menuService = useService(MenuService);
  const subMenuData = useMenu({ menu: subMenu.menu, context: menuData.context, observation: menuData.observation });

  return [menuService, subMenuData];
}

function useBoundNestedMenu({ binding, menuData, subMenu }: BoundProps): NestedMenu {
  const subMenuData = useBoundMenu(binding, { menu: subMenu.menu, context: menuData.context, observation: menuData.observation });

  return [binding.reader, subMenuData];
}

function createSubMenuElement<T extends ISubMenuElementProps>(useNestedMenu: (props: T) => NestedMenu): React.FC<T> {
  return observer<T>(function SubMenuElement(props) {
    const {
      menuData,
      subMenu,
      placement,
      onlyIcons,
      showSubmenuOnHover,
      menuComponent,
      directMenuComponent,
      itemComponent: MenuItemElement,
      groupComponent: MenuItemGroupElement,
      groupArrowComponent: MenuItemGroupArrowElement,
    } = props;

    const parent = use(MenuContext);
    const translate = useTranslate();
    const [menuService, subMenuData] = useNestedMenu(props);

    useDataContextLink(subMenuData.context, (context, id) => {
      context.set(DATA_CONTEXT_MENU_NESTED, true, id);
      context.set(DATA_CONTEXT_SUBMENU_ITEM, subMenu, id);
    });

    const handler = subMenuData.handler;

    // NOTE: some menus rely on lazy loading. When items are not loaded yet `items` may be empty,
    // but the submenu still must be rendered to allow opening it and triggering loaders.
    const hidden = getComputed(() => {
      if (handler?.isHidden?.(subMenuData.context)) {
        return true;
      }

      const hasVisibleItems = subMenuData.items.some(item => !item.hidden);
      const canLazyLoadItems = subMenuData.loaders.length > 0;

      return !hasVisibleItems && !canLazyLoadItems;
    });

    const IconComponent = handler?.iconComponent?.() ?? subMenu.iconComponent?.();
    const extraProps = handler?.getExtraProps?.() ?? (subMenu.getExtraProps?.() as any);
    // TODO: fix, this triggers `Cannot update a component (`SubMenuElement`) while rendering a different component`
    //       and if getComputed used update will be skipped
    const loading = handler?.isLoading?.(subMenuData.context) || subMenuData.loaders.some(loader => loader.isLoading()) || false;
    /** @deprecated must be refactored (#1)*/
    const displayLabel = getComputed(() => handler?.isLabelVisible?.(subMenuData.context, subMenuData.menu) ?? true);
    const info = handler?.getInfo?.(subMenuData.context, subMenuData.menu);
    const action = info ? info.action : subMenu.menu.info.action;
    const label = info?.label ?? subMenu.label ?? subMenu.menu.info.label;
    const icon = info?.icon ?? subMenu.icon ?? subMenu.menu.info.icon;
    const group = info ? info.group : subMenu.menu.info.group;
    const disabled = getComputed(() => handler?.isDisabled?.(subMenuData.context));

    const tooltip = info?.tooltip ?? subMenu.tooltip ?? subMenu.menu.info.tooltip;
    const MenuComponent = menuComponent;

    let actionItem: IMenuActionItem | null = null;

    if (action) {
      actionItem = menuService.createActionItem(subMenuData.context, action);
    }

    const menuContext = useMemo<IMenuContext>(() => ({ menu: subMenuData, rtl: parent?.rtl }), [subMenuData, parent]);

    const handleClick = useCallback(
      function handleClick() {
        subMenu.events?.onSelect?.(menuData.context);
      },
      [menuData, subMenu],
    );

    // TODO: need to be fixed, in case when menu depend on data from loaders this may be always true
    if (hidden && !action) {
      return null;
    }

    if (actionItem) {
      return (
        <MenuItemGroupElement>
          <MenuContext value={menuContext}>
            <MenuActionElement
              item={actionItem}
              parentMenuInfo={info ?? subMenuData.menu.info}
              menuData={subMenuData}
              onlyIcons={!displayLabel || onlyIcons}
              itemComponent={MenuItemElement}
            />
          </MenuContext>
          <MenuComponent
            menu={subMenuData}
            placement={placement}
            title={translate(tooltip || label)}
            render={<MenuItemGroupArrowElement style={{ pointerEvents: 'auto' }} />}
            id={subMenu.id}
            aria-label={translate(label || tooltip)}
            showOnHover={showSubmenuOnHover}
            disabled={disabled}
            onClick={handleClick}
          />
        </MenuItemGroupElement>
      );
    }

    if (group) {
      const firstActionItem = subMenuData.items.find(item => item instanceof MenuActionItem);

      if (firstActionItem) {
        // TODO: don't want to show submenu right now
        // if (subMenuData.items.length === 1) {
        return (
          <MenuContext value={menuContext}>
            <MenuActionElement
              item={firstActionItem}
              parentMenuInfo={info ?? subMenuData.menu.info}
              menuData={subMenuData}
              onlyIcons={!displayLabel || onlyIcons}
              itemComponent={MenuItemElement}
            />
          </MenuContext>
        );
        // }

        // return (
        //   <MenuItemGroupElement>
        //     <MenuContext value={menuContext}>
        //       <MenuActionElement
        //         item={firstActionItem}
        //         parentMenuInfo={info ?? subMenuData.menu.info}
        //         menuData={subMenuData}
        //         onlyIcons={!displayLabel || onlyIcons}
        //         itemComponent={MenuItemElement}
        //       />
        //     </MenuContext>
        //     <MenuComponent
        //       menu={subMenuData}
        //       placement={placement}
        //       render={<MenuItemGroupArrowElement title={label ?? tooltip} style={{ pointerEvents: 'auto' }} />}
        //       id={subMenu.id}
        //       aria-label={translate(subMenu.label)}
        //       disabled={disabled}
        //       onClick={handleClick}
        //     />
        //   </MenuItemGroupElement>
        // );
      }
    }

    const DirectMenuComponent = directMenuComponent ?? MenuComponent;

    return (
      <DirectMenuComponent
        menu={subMenuData}
        placement={placement}
        title={translate(tooltip || label)}
        aria-label={translate(label || tooltip)}
        gutter={-4}
        render={
          <MenuItem
            id={subMenu.id}
            render={
              <MenuItemElement
                label={label}
                onlyIcons={!displayLabel || onlyIcons}
                icon={IconComponent ? <IconComponent item={subMenu} {...extraProps} /> : icon}
                tooltip={tooltip}
                loading={loading}
                style={{ pointerEvents: 'auto' }}
                aria-label={translate(label || tooltip)}
                displaySubmenuMark
              />
            }
          />
        }
        showOnHover={showSubmenuOnHover}
        disabled={disabled}
        onClick={handleClick}
      />
    );
  });
}

export const SubMenuElement = createSubMenuElement(useLegacyNestedMenu);
export const BoundSubMenuElement = createSubMenuElement(useBoundNestedMenu);
