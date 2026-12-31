import { makeVar } from '@apollo/client';

import type { Value } from './values';

/**
 * What the scenario panel under the main nav shows; null when it is closed.
 * One of `ACTIVE_SCENARIO`, `NEW_SCENARIO` or a `newFromUnsaved` value.
 *
 * Lives in a reactive var because the nav, which holds the panel and the
 * scenario selector, is rendered by the editor shell outside the graph's component
 * tree, and the graph view closes the panel when it is left.
 */
export const scenarioPanelVar = makeVar<string | null>(null);

export function showScenarioPanel(view: string | null): void {
  if (scenarioPanelVar() !== view) scenarioPanelVar(view);
}

export function closeScenarioPanel(): void {
  showScenarioPanel(null);
}

/**
 * The panel shows the scenario the graph is computed from. That is the only
 * scenario it edits: choosing another one in the selector activates it first.
 */
export const ACTIVE_SCENARIO = 'active';

/** The panel shows the form for a scenario that is not created yet. */
export const NEW_SCENARIO = 'new';

const NEW_FROM_UNSAVED_PREFIX = 'new-from:';

/**
 * As `NEW_SCENARIO`, with "Start from" preset to a scenario together with any
 * unsaved changes: what "Save as…" opens.
 */
export function newFromUnsaved(scenarioUuid: string): string {
  return `${NEW_FROM_UNSAVED_PREFIX}${scenarioUuid}`;
}

/** The scenario a `newFromUnsaved` view starts from; null for any other view. */
export function unsavedSourceOf(view: string | null): string | null {
  return view?.startsWith(NEW_FROM_UNSAVED_PREFIX)
    ? view.slice(NEW_FROM_UNSAVED_PREFIX.length)
    : null;
}

export function isNewScenario(view: string | null): boolean {
  return view === NEW_SCENARIO || unsavedSourceOf(view) !== null;
}

/** A change to one value of a scenario: a new value, or handing it back to its fallback. */
export type ValueChange = { value: Value } | { reset: true };

export type ScenarioPropertyDraft = {
  name?: string;
  description?: string;
  isSelectable?: boolean;
  allActionsEnabled?: boolean;
};

/**
 * Changes made to a scenario in its panel that are not stored yet.
 * The panel does not save as you type: an edit lands here, and "Save" writes
 * everything at once. A key that is absent means "as stored".
 */
export type ScenarioDraft = {
  properties: ScenarioPropertyDraft;
  /** By parameter id. */
  values: Record<string, ValueChange>;
};

const EMPTY_DRAFT: ScenarioDraft = { properties: {}, values: {} };

/**
 * Unsaved panel edits, by scenario UUID. Kept outside the panel so that they
 * survive closing it and show on the scenario in the selector. They live in
 * this browser tab only and are gone on reload.
 */
export const scenarioDraftsVar = makeVar<Record<string, ScenarioDraft>>({});

export function draftOf(
  drafts: Record<string, ScenarioDraft>,
  scenarioUuid: string
): ScenarioDraft {
  return drafts[scenarioUuid] ?? EMPTY_DRAFT;
}

function updateDraft(scenarioUuid: string, next: ScenarioDraft): void {
  const drafts = { ...scenarioDraftsVar() };
  if (Object.keys(next.properties).length === 0 && Object.keys(next.values).length === 0) {
    delete drafts[scenarioUuid];
  } else {
    drafts[scenarioUuid] = next;
  }
  scenarioDraftsVar(drafts);
}

/** Set an unsaved property; `undefined` takes it back to the stored one. */
export function setDraftProperty<K extends keyof ScenarioPropertyDraft>(
  scenarioUuid: string,
  key: K,
  value: ScenarioPropertyDraft[K] | undefined
): void {
  const draft = draftOf(scenarioDraftsVar(), scenarioUuid);
  const properties = { ...draft.properties };
  if (value === undefined) delete properties[key];
  else properties[key] = value;
  updateDraft(scenarioUuid, { ...draft, properties });
}

/** Set an unsaved value change; `undefined` takes the parameter back to the stored state. */
export function setDraftValue(
  scenarioUuid: string,
  parameterId: string,
  change: ValueChange | undefined
): void {
  const draft = draftOf(scenarioDraftsVar(), scenarioUuid);
  const values = { ...draft.values };
  if (change === undefined) delete values[parameterId];
  else values[parameterId] = change;
  updateDraft(scenarioUuid, { ...draft, values });
}

export function clearDraftProperties(scenarioUuid: string): void {
  updateDraft(scenarioUuid, { ...draftOf(scenarioDraftsVar(), scenarioUuid), properties: {} });
}

export function clearDraft(scenarioUuid: string): void {
  updateDraft(scenarioUuid, EMPTY_DRAFT);
}

/** A message for the panel of one scenario, left by the step that created it. */
export const scenarioNoticeVar = makeVar<{ uuid: string; message: string } | null>(null);
