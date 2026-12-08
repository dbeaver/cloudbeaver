/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { Composite, CompositeItem, Popover } from '@dbeaver/ui-kit';

import { type InputAutocompleteProposal } from './useInputAutocomplete.js';
import type { IContextMenuPositionCoords } from '../Menu/useContextMenuPosition.js';
import { useS } from '../useS.js';
import { BaseDropdownStyles, IconOrImage, s, Text } from '../index.js';
import { createElement, forwardRef } from 'react';

interface AutocompletionProps {
  proposals: InputAutocompleteProposal[];
  position: IContextMenuPositionCoords;
  className?: string;
  onSelect?: (proposal: InputAutocompleteProposal) => void;
}

export const InputAutocompletionMenu = observer(
  forwardRef<HTMLDivElement, AutocompletionProps>(function InputAutocompletionMenu({ proposals, position, onSelect }, ref) {
    const styles = useS(BaseDropdownStyles);

    function getAnchorRect(anchor: HTMLElement | null) {
      if (!anchor) {
        return null;
      }

      const rect = anchor.getBoundingClientRect();

      return {
        x: rect.left + position.x,
        y: rect.top + position.y,
      };
    }

    return createElement(
      Popover.PopoverContent,
      {
        ref,
        className: s(styles, { menu: true }),
        gutter: 4,
        modal: false,
        autoFocusOnShow: false,
        getAnchorRect,
        unmountOnHide: true,
      },
      createElement(
        Composite,
        null,
        proposals.map(proposal =>
          createElement(
            CompositeItem,
            { key: proposal.title, className: s(styles, { menuItem: true }, 'tw:w-full'), onClick: () => onSelect?.(proposal) },
            proposal.icon &&
              createElement(
                'div',
                { className: s(styles, { itemIcon: true }) },
                createElement(IconOrImage, { icon: proposal.icon, className: s(styles, { iconOrImage: true }) }),
              ),
            createElement(Text, { truncate: true }, proposal.displayString),
          ),
        ),
      ),
    );
  }),
);
