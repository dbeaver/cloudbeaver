/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import noSyncComponentImport from './noSyncComponentImport.js';
import formPartContract from './formPartContract.js';
import serviceVariableName from './serviceVariableName.js';
import statementSpacing from './statementSpacing.js';
import requireFunctionDeclarationsInComponents from './requireFunctionDeclarationsInComponents.js';
import noConditionalEmptyObjectSpread from './noConditionalEmptyObjectSpread.js';
import noSingleMutationRunInAction from './noSingleMutationRunInAction.js';
import packageBoundaries from './packageBoundaries.js';
import singlePluginBootstrap from './singlePluginBootstrap.js';
import oneComponentPerFile from './oneComponentPerFile.js';
import functionNameMatchesVariable from './functionNameMatchesVariable.js';
import exportedInterfaceName from './exportedInterfaceName.js';

const plugin = {
  meta: {
    name: '@cloudbeaver/lint-rules',
    version: '1.0.0',
  },
  configs: {},
  rules: {
    'no-sync-component-import': noSyncComponentImport,
    'form-part-contract': formPartContract,
    'service-variable-name': serviceVariableName,
    'statement-spacing': statementSpacing,
    'require-function-declarations-in-components': requireFunctionDeclarationsInComponents,
    'no-conditional-empty-object-spread': noConditionalEmptyObjectSpread,
    'no-single-mutation-run-in-action': noSingleMutationRunInAction,
    'package-boundaries': packageBoundaries,
    'single-plugin-bootstrap': singlePluginBootstrap,
    'one-component-per-file': oneComponentPerFile,
    'function-name-matches-variable': functionNameMatchesVariable,
    'exported-interface-name': exportedInterfaceName,
  },
};

Object.assign(plugin.configs, {
  recommended: {
    plugins: { '@cloudbeaver': plugin },
    rules: {
      '@cloudbeaver/no-sync-component-import': 'error',
      '@cloudbeaver/form-part-contract': 'error',
      '@cloudbeaver/service-variable-name': 'warn',
      '@cloudbeaver/statement-spacing': 'warn',
      '@cloudbeaver/require-function-declarations-in-components': 'warn',
      '@cloudbeaver/no-conditional-empty-object-spread': 'error',
      '@cloudbeaver/no-single-mutation-run-in-action': 'error',
      '@cloudbeaver/package-boundaries': 'error',
      '@cloudbeaver/single-plugin-bootstrap': 'error',
      '@cloudbeaver/one-component-per-file': 'error',
      '@cloudbeaver/function-name-matches-variable': 'warn',
    },
  },
});

export default plugin;
