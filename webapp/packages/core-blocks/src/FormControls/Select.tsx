/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext, useId, useLayoutEffect } from 'react';

import { useCurrentServiceProvider } from '@cloudbeaver/core-di';
import { useSelectStore, SelectField, clsx } from '@dbeaver/ui-kit';

import { filterLayoutFakeProps, getLayoutProps } from '../Containers/filterLayoutFakeProps.js';
import type { ILayoutSizeProps } from '../Containers/ILayoutSizeProps.js';
import { IconOrImage } from '../IconOrImage.js';
import { Loader } from '../Loader/Loader.js';
import { BoundTranslate } from '../localization/BoundTranslate.js';
import { TranslationRenderContext, type TranslationRenderSource } from '../localization/TranslationRenderContext.js';
import { useTranslate } from '../localization/useTranslate.js';
import './Select.css';
import { FieldLabel } from './FieldLabel.js';
import { FormContext } from './FormContext.js';
import { FieldDescription } from './FieldDescription.js';
import { Field } from './Field.js';

export type SelectBaseProps<TKey, TValue> = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'onSelect' | 'name' | 'value' | 'defaultValue' | 'children'
> &
  ILayoutSizeProps & {
    items: TValue[];
    defaultValue?: TKey;
    loading?: boolean;
    description?: string;
    placeholder?: string;
    keySelector?: (item: TValue, index: number) => TKey;
    serializedKeySelector?: (key: TKey) => string;
    valueSelector?: (item: TValue) => string;
    titleSelector?: (item: TValue) => string | undefined;
    iconSelector?: (item: TValue) => string | React.ReactElement | undefined;
    isDisabled?: (item: TValue) => boolean;
    isSeparator?: (item: TValue) => boolean;
    onSwitch?: (state: boolean) => void;
    inline?: boolean;
    children?: string;
    portal?: boolean;
    overflowPadding?: number;
    headerItems?: TValue[];
    footerItems?: TValue[];
  };

type ControlledProps<TKey, TValue> = SelectBaseProps<TKey, TValue> & {
  name?: string;
  value?: TKey;
  onSelect?: (value: TKey, name: string | undefined, prev: TKey) => void;
  state?: never;
};

type ObjectProps<TValue, TKey extends keyof TState, TState> = SelectBaseProps<TState[TKey], TValue> & {
  name: TKey;
  state: TState;
  onSelect?: (value: TState[TKey], name: TKey | undefined, prev: TState[TKey]) => void;
  value?: never;
};

export interface ISelectType {
  <TKey, TValue>(props: ControlledProps<TKey, TValue>): React.JSX.Element;
  <TValue, TKey extends keyof TState, TState>(props: ObjectProps<TValue, TKey, TState>): React.JSX.Element;
}

type SelectProps = ControlledProps<any, any> | ObjectProps<any, any, any>;
type BoundSelectProps<TProps> = TProps & { translationSource: TranslationRenderSource };
type SelectLabelToken = 'combobox_select_placeholder' | 'combobox_no_results_placeholder';
type RenderSelectLabel = (token: SelectLabelToken) => React.ReactNode;

export interface IBoundSelectType {
  <TKey, TValue>(props: BoundSelectProps<ControlledProps<TKey, TValue>>): React.JSX.Element;
  <TValue, TKey extends keyof TState, TState>(props: BoundSelectProps<ObjectProps<TValue, TKey, TState>>): React.JSX.Element;
}

const labelArgs = {};

function useLegacySelectLabel(): RenderSelectLabel {
  const translate = useTranslate();
  const translationBinding = useContext(TranslationRenderContext);
  const provider = useCurrentServiceProvider();
  const translationSource = translationBinding && translationBinding.provider === provider ? translationBinding.source : undefined;

  return token => (translationSource ? <BoundTranslate source={translationSource} token={token} args={labelArgs} /> : translate(token));
}

function createSelect<TProps extends SelectProps>(
  useRenderLabel: (props: Omit<TProps, 'state'>) => RenderSelectLabel,
  getControlProps: (props: Omit<TProps, 'state'>) => Omit<SelectProps, 'state'>,
) {
  return observer<(props: TProps) => React.JSX.Element, { forwardRef?: false }>(function Select({ state, ...props }: TProps) {
    const {
      value: controlledValue,
      defaultValue,
      name,
      items,
      portal = false,
      overflowPadding,
      loading,
      children,
      title,
      className,
      readOnly,
      disabled,
      inline,
      description,
      placeholder,
      headerItems,
      footerItems,
      id,
      keySelector = v => v,
      valueSelector = v => v,
      serializedKeySelector,
      iconSelector,
      titleSelector,
      isDisabled,
      isSeparator,
      onSelect,
      onSwitch,
      ...layoutRest
    } = getControlProps(props);

    const layoutProps = getLayoutProps(layoutRest);
    const rest = filterLayoutFakeProps(layoutRest);
    const renderLabel = useRenderLabel(props);
    const context = useContext(FormContext);
    const menu = useSelectStore();
    const isOpened = menu.getState().open;
    let value: string | number | readonly string[] | undefined = controlledValue ?? defaultValue ?? undefined;

    if (state && name !== undefined && name in state) {
      value = state[name];
    }

    const generatedId = useId();
    const inputId = id || generatedId;

    function handleSelect(id: any) {
      id = id ?? value ?? '';
      const changed = id !== value;

      if (state && changed) {
        state[name] = id;
      }

      if (onSelect && changed) {
        onSelect(id, name, value);
      }

      if (context && changed) {
        context.change(id, name);
      }
    }

    useLayoutEffect(() => {
      onSwitch?.(isOpened);
    }, [onSwitch, isOpened]);

    function renderIcon(item: (typeof items)[number]): React.ReactNode {
      if (!item || !iconSelector || !iconSelector(item)) {
        return null;
      }

      let element: React.ReactElement | string | undefined;

      switch (true) {
        case loading:
          element = <Loader small fullSize />;
          break;
        case typeof iconSelector(item) === 'string':
          element = <IconOrImage icon={iconSelector(item) as string} className="select__icon" />;
          break;
        default:
          element = iconSelector(item);
          break;
      }

      return <div className="select__input-icon">{element}</div>;
    }

    function itemValue(item: (typeof items)[number]): typeof value {
      return keySelector(item, items.indexOf(item));
    }

    function itemRender(item: (typeof items)[number]): React.ReactNode {
      return (
        <div className="select__item">
          {renderIcon(item)}
          <span className="tw:truncate tw:min-w-0" title={titleSelector?.(item) ?? valueSelector(item)}>
            {valueSelector(item)}
          </span>
        </div>
      );
    }

    function itemDisabled(item: (typeof items)[number]): boolean {
      return isDisabled?.(item) ?? false;
    }

    function selectedRender(val: typeof value, item: (typeof items)[number] | undefined): React.ReactNode {
      if (!item) {
        return (
          <div className="select__item select__item--placeholder" title={item ? titleSelector?.(item) : undefined}>
            {placeholder || renderLabel('combobox_select_placeholder')}
          </div>
        );
      }

      return itemRender(item);
    }

    return (
      <Field {...layoutProps} className={clsx(inline && 'select__field--inline', className)}>
        {children && (
          <FieldLabel htmlFor={inputId} required={rest.required} title={title} className="select__field-label">
            {children}
          </FieldLabel>
        )}
        <SelectField
          {...rest}
          portal={portal}
          overflowPadding={overflowPadding}
          items={items}
          value={value}
          id={inputId}
          aria-label={children || title}
          itemValue={itemValue}
          itemValueSerialized={serializedKeySelector}
          itemRender={itemRender}
          itemDisabled={itemDisabled}
          isSeparator={isSeparator}
          headerItems={headerItems}
          footerItems={footerItems}
          name={name}
          disabled={disabled || readOnly}
          noItemsPlaceholder={renderLabel('combobox_no_results_placeholder')}
          selectedRender={selectedRender}
          store={menu}
          onChange={handleSelect}
        />
        {description && <FieldDescription>{description}</FieldDescription>}
      </Field>
    );
  }, {});
}

export const Select: ISelectType = createSelect<SelectProps>(useLegacySelectLabel, props => props);

export const BoundSelect: IBoundSelectType = createSelect<BoundSelectProps<SelectProps>>(
  ({ translationSource }) =>
    token => <BoundTranslate source={translationSource} token={token} args={labelArgs} />,
  ({ translationSource, ...props }) => {
    void translationSource;
    return props;
  },
);
