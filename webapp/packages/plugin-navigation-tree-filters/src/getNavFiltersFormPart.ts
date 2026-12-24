/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext, DATA_CONTEXT_DI_PROVIDER } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';

import { NavFiltersFormPart } from './NavFiltersFormPart.js';
import type { INavFiltersFormState } from './NavFiltersFormService.js';
import { NavAllUsersFiltersResource } from './NavAllUsersFiltersResource.js';
import { NavUserFiltersResource } from './NavUserFiltersResource.js';

const DATA_CONTEXT_NAV_FILTERS_FORM_PART = createDataContext<NavFiltersFormPart>('nav-filters-form-part');

export function getNavFiltersFormPart(formState: IFormState<INavFiltersFormState>): NavFiltersFormPart {
  return formState.getPart(DATA_CONTEXT_NAV_FILTERS_FORM_PART, context => {
    const di = context.get(DATA_CONTEXT_DI_PROVIDER)!;
    const resource = formState.state.scope === 'user' ? di.getService(NavUserFiltersResource) : di.getService(NavAllUsersFiltersResource);

    return new NavFiltersFormPart(formState, resource);
  });
}
