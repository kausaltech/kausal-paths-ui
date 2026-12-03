'use client';

import { createContext, useContext } from 'react';

import { EditorAccess } from '@/common/__generated__/graphql';

/**
 * How much of the model editor the signed-in user may use, as the backend
 * reports it in `instance.editor.access`: FULL for the instance's editors,
 * DATASETS for a dataset contributor, who may work only on the datasets
 * granted to them. `EditorAccessGate` provides it; it is null outside the gate
 * and on routes the gate lets through without edit access.
 *
 * Hiding parts of the editor from contributors is for clarity only: the
 * backend refuses everything outside their datasets regardless.
 */
export const EditorAccessContext = createContext<EditorAccess | null>(null);

export function useEditorAccess(): EditorAccess | null {
  return useContext(EditorAccessContext);
}

/** Whether the user is a dataset contributor, who sees only the dataset part of the editor. */
export function useIsDatasetContributor(): boolean {
  return useEditorAccess() === EditorAccess.Datasets;
}

/**
 * The routes under /model a contributor may open: the datasets, their own
 * settings (the interface language) and the model picker. Everything else
 * sends them to the datasets.
 */
export function isContributorRoute(pathname: string): boolean {
  return ['/model/datasets', '/model/settings', '/model/user/'].some((prefix) =>
    pathname.includes(prefix)
  );
}
