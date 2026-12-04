/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export default {
  meta: {
    docs: { description: 'Require exported interface names to use PascalCase with an I prefix.' },
    messages: { invalidName: 'Exported interface {{name}} must use PascalCase with an I prefix.' },
  },
  create: function create(context) {
    return {
      TSInterfaceDeclaration(node) {
        const { name } = node.id;

        if (/^I[A-Z]/.test(name) && !name.includes('_')) {
          return;
        }

        const exported =
          node.parent.type === 'ExportNamedDeclaration' ||
          node.parent.type === 'ExportDefaultDeclaration' ||
          context.sourceCode
            .getScope(node)
            .set.get(name)
            ?.references.some(
              ({ identifier }) => identifier.parent.type === 'ExportSpecifier' || identifier.parent.type === 'ExportDefaultDeclaration',
            );

        if (exported) {
          context.report({ node: node.id, messageId: 'invalidName', data: { name } });
        }
      },
    };
  },
};
