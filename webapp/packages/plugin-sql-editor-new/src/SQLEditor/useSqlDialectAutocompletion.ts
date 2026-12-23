/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo } from 'react';

import { createLazyLoader, fuzzyMatch, useLazyImport, useObjectRef } from '@cloudbeaver/core-blocks';
import { getPlatformIcon } from '@cloudbeaver/core-blocks/platform-icons';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { GlobalConstants } from '@cloudbeaver/core-utils';
import type { Compartment, Completion, CompletionConfig, CompletionContext, CompletionResult, Extension } from '@cloudbeaver/plugin-codemirror6';
import type { ISQLEditorData, SQLProposal } from '@cloudbeaver/plugin-sql-editor';

const codemirrorPluginLoader = createLazyLoader(() => import('@cloudbeaver/plugin-codemirror6'));

type SqlCompletion = Completion & {
  icon?: string;
};

const CLOSE_CHARACTERS = /[\s()[\]{};:>,=\\*]/;
const COMPLETION_WORD = /[\w*]*/;

export function useSqlDialectAutocompletion(data: ISQLEditorData): [Compartment, Extension] | null {
  const codemirror = useLazyImport(codemirrorPluginLoader);
  const localizationService = useService(LocalizationService);
  const optionsRef = useObjectRef({ data });

  function fuzzyFilterProposals(proposals: SQLProposal[], word: string): SQLProposal[] {
    const matchedResults = new Set(
      fuzzyMatch({
        query: word,
        items: proposals,
        fields: ['displayString', 'replacementString'],
      }).map(r => r.item),
    );

    return proposals.filter(proposal => matchedResults.has(proposal));
  }

  const config = useMemo<CompletionConfig>(() => {
    if (!codemirror) {
      return undefined;
    }

    function getOptionsFromProposals(explicit: boolean, word: string, proposals: SQLProposal[]): SqlCompletion[] {
      const wordLowerCase = word.toLocaleLowerCase();
      const hasSameName = proposals.some(
        ({ replacementString, displayString }) =>
          sanitizeProposal(displayString) === wordLowerCase || replacementString.toLocaleLowerCase() === wordLowerCase,
      );

      let filteredProposals: SQLProposal[];

      if (word === '*') {
        filteredProposals = proposals;
      } else {
        filteredProposals = fuzzyFilterProposals(proposals, word).sort((a, b) => {
          const aDisplayLower = sanitizeProposal(a.displayString).toLocaleLowerCase();
          const aReplacementLower = a.replacementString.toLocaleLowerCase();
          const bDisplayLower = sanitizeProposal(b.displayString).toLocaleLowerCase();
          const bReplacementLower = b.replacementString.toLocaleLowerCase();

          const aIncludes = aDisplayLower.includes(wordLowerCase) || aReplacementLower.includes(wordLowerCase);
          const bIncludes = bDisplayLower.includes(wordLowerCase) || bReplacementLower.includes(wordLowerCase);

          if (aIncludes && !bIncludes) {
            return -1;
          }

          if (!aIncludes && bIncludes) {
            return 1;
          }

          return (b.score ?? 0) - (a.score ?? 0);
        });
      }

      if (filteredProposals.length === 0 && !hasSameName && explicit) {
        return [
          {
            apply: codemirror!.closeCompletion,
            label: localizationService.translate('sql_editor_hint_empty'),
          },
        ];
      }

      return filteredProposals.map<SqlCompletion>(proposal => ({
        label: proposal.displayString,
        apply: (view, completion, from, to) => {
          view.dispatch(codemirror!.insertCompletionText(view.state, proposal.replacementString, proposal.replacementOffset, to));
        },
        boost: proposal.score,
        icon: proposal.icon,
      }));
    }

    async function completionSource(context: CompletionContext): Promise<CompletionResult | null> {
      if (context.matchBefore(CLOSE_CHARACTERS) && !context.explicit) {
        return null;
      }

      const word = context.matchBefore(COMPLETION_WORD);

      if (word === null) {
        return null;
      }

      try {
        const startPos = context.pos;
        const proposals = await optionsRef.data.getHintProposals(startPos, !context.explicit);
        const limitIsMet = optionsRef.data.hintsLimitIsMet;

        const result: CompletionResult = {
          from: word.from,
          options: getOptionsFromProposals(context.explicit, word.text, proposals),
          update(current, from, to, context) {
            if (startPos > context.pos) {
              return null;
            }

            if (current.options.some(option => option.apply === codemirror!.closeCompletion)) {
              return null;
            }

            if (limitIsMet) {
              return null;
            }

            if (context.matchBefore(CLOSE_CHARACTERS) && !context.explicit) {
              return null;
            }

            const word = context.matchBefore(COMPLETION_WORD);

            if (word === null) {
              return null;
            }

            return {
              ...current,
              options: getOptionsFromProposals(context.explicit, word.text, proposals),
            };
          },
          filter: false,
        };

        if (result.options.length === 0) {
          return null;
        }

        return result;
      } catch {
        return null;
      }
    }

    return {
      override: [completionSource],
      addToOptions: [
        {
          render(completion: SqlCompletion) {
            const url = completion.icon && GlobalConstants.absoluteUrl(completion.icon);
            const href = url && getPlatformIcon(url);
            const icon = href ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement('img');

            if (href) {
              const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
              use.setAttribute('href', href);
              icon.append(use);
            } else if (url) {
              icon.setAttribute('src', url);
            }

            icon.classList.add('cm-completionIcon');
            icon.setAttribute('aria-hidden', 'true');

            return icon;
          },
          position: 20,
        },
      ],
      icons: false, // disable native symbol based icons
    };
  }, [codemirror, localizationService, optionsRef]);

  return useMemo(() => codemirror?.createEditorAutocompletion(config) || null, [codemirror, config]);
}

function sanitizeProposal(value: string): string {
  return value.replace(/^"|"$/g, '').toLocaleLowerCase();
}
