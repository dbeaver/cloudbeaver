/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test, vi } from 'vitest';

import { createContainer, Layer } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';

import { NavNodeViewService } from './NavNodeViewService.js';

function setup() {
  const notificationService = { logError: vi.fn() };
  const container = createContainer(Layer.wire(Layer.classes(NavNodeViewService), Layer.mock(NotificationService, notificationService)));

  return { service: container.get(NavNodeViewService), notificationService };
}

describe('NavNodeViewService', () => {
  describe('filterDuplicates', () => {
    test('removes every copy of a duplicated node', () => {
      const { service } = setup();

      const { nodes, duplicates } = service.filterDuplicates(['0', '1', '2', '3', '0', '3']);

      expect([...nodes]).toEqual(['1', '2']);
      expect([...duplicates]).toEqual(['0', '3']);
    });

    test('keeps a list without duplicates as is', () => {
      const { service } = setup();

      const { nodes, duplicates } = service.filterDuplicates(['1', '2', '0']);

      expect([...nodes]).toEqual(['1', '2', '0']);
      expect(duplicates.size).toBe(0);
    });

    test('returns empty sets for an empty list', () => {
      const { service } = setup();

      const { nodes, duplicates } = service.filterDuplicates([]);

      expect(nodes.size).toBe(0);
      expect(duplicates.size).toBe(0);
    });
  });

  describe('getFolders', () => {
    test('hides duplicates and reports them once per node', () => {
      const { service, notificationService } = setup();

      expect(service.getFolders('root', ['a', 'b', 'a'])).toEqual(['b']);
      expect(service.getFolders('root', ['a', 'b', 'a'])).toEqual(['b']);

      expect(notificationService.logError).toHaveBeenCalledTimes(1);
      expect(notificationService.logError).toHaveBeenCalledWith(expect.objectContaining({ title: 'Node key duplication', details: 'a' }));
    });

    test('reports again after the notification is closed', () => {
      const { service, notificationService } = setup();

      service.getFolders('root', ['a', 'a']);
      notificationService.logError.mock.calls[0]![0].onClose();
      service.getFolders('root', ['a', 'a']);

      expect(notificationService.logError).toHaveBeenCalledTimes(2);
    });

    test('applies custom transforms after duplicates are removed', () => {
      const { service } = setup();

      service.addTransform({ order: 1, transformer: (_, children) => children?.map(child => child.toUpperCase()) });

      expect(service.getFolders('root', ['a', 'b', 'b'])).toEqual(['A']);
    });
  });
});
