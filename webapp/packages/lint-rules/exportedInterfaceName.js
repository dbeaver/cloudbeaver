/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export default {
  meta: {
    docs: { description: 'Require exported interface names to start with I followed by an uppercase letter.' },
    messages: { invalidName: 'Exported interface {{name}} must start with I followed by an uppercase letter.' },
  },
  create: function create(context) {
    return {
      TSInterfaceDeclaration(node) {
        const { name } = node.id;

        if (/^I[A-Z]/.test(name)) {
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
