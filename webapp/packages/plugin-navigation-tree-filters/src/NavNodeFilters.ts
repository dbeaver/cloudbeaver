/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigatorNodeFilter } from '@cloudbeaver/core-sdk';

export type NavFilterScope = 'private' | 'shared';
export type NavFilterMasks = Required<NavigatorNodeFilter>;

export interface IMaskEdit {
  listType: keyof NavFilterMasks;
  originalMask: string;
  editedMask: string;
}

export function getNavFilterMasks(filter?: NavigatorNodeFilter): NavFilterMasks {
  return { include: [...(filter?.include ?? [])], exclude: [...(filter?.exclude ?? [])] };
}

export function hasNavFilters(filter?: NavFilterMasks): boolean {
  return !!(filter?.include.length || filter?.exclude.length);
}

export function getValidMask(masks: readonly string[], value: string, originalMask?: string): string | null {
  const mask = value.trim();
  return mask && (mask === originalMask || !masks.includes(mask)) ? mask : null;
}

export function updateNavFilterMask(masks: readonly string[], value: string, originalMask?: string): string[] | null {
  const mask = getValidMask(masks, value, originalMask);

  if (!mask) {
    return null;
  }

  if (originalMask === undefined) {
    return [mask, ...masks];
  }

  return masks.map(item => (item === originalMask ? mask : item));
}

export function getNavFilterDraft(filters: NavFilterMasks, maskEdit: IMaskEdit | null): NavFilterMasks | null {
  if (!maskEdit) {
    return filters;
  }

  const { listType, originalMask, editedMask } = maskEdit;
  const masks = updateNavFilterMask(filters[listType], editedMask, originalMask);

  return masks && { ...filters, [listType]: masks };
}
