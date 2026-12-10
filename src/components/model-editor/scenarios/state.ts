import { makeVar } from '@apollo/client';

import type { Value } from './values';

/**
 * State of the model editor's Scenarios panel.
 *
 * Lives in a reactive var rather than in `FlowEditor` state because the panel
 * is opened from the main nav, which the editor shell renders outside the
 * graph's component tree (the action wizard solves the same problem the same
 * way).
 */
export type ScenarioPanelState = {
  open: boolean;
  /** UUID of the scenario shown in the details panel, `NEW_SCENARIO` or a `newFromUnsaved` value for one not created yet. */
  selected: string | null;
};

const CLOSED: ScenarioPanelState = { open: false, selected: null };

export const scenarioPanelVar = makeVar<ScenarioPanelState>(CLOSED);

export function openScenarioPanel(): void {
  if (scenarioPanelVar().open) return;
  scenarioPanelVar({ open: true, selected: null });
}

export function closeScenarioPanel(): void {
  if (!scenarioPanelVar().open) return;
  scenarioPanelVar(CLOSED);
}

/** Sentinel for `selected`: the details panel shows a scenario that is not created yet. */
export const NEW_SCENARIO = 'new';

const NEW_FROM_UNSAVED_PREFIX = 'new-from:';

/**
 * As `NEW_SCENARIO`, with "Start from" preset to a scenario together with its
 * unsaved changes: what "Save as…" opens.
 */
export function newFromUnsaved(scenarioUuid: string): string {
  return `${NEW_FROM_UNSAVED_PREFIX}${scenarioUuid}`;
}

/** The scenario a `newFromUnsaved` selection starts from; null for any other selection. */
export function unsavedSourceOf(selected: string | null): string | null {
  return selected?.startsWith(NEW_FROM_UNSAVED_PREFIX)
    ? selected.slice(NEW_FROM_UNSAVED_PREFIX.length)
    : null;
}

export function isNewScenario(selected: string | null): boolean {
  return selected === NEW_SCENARIO || unsavedSourceOf(selected) !== null;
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
 * Changes made to a scenario in its details panel that are not stored yet.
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
 * survive closing it and show on the scenario's row in the list. They live in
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

/** A message for the details panel of one scenario, left by the step that created it. */
export const scenarioNoticeVar = makeVar<{ uuid: string; message: string } | null>(null);

/** Show a scenario in the details panel on top of the list; null closes the details. */
export function selectScenario(selected: string | null): void {
  const state = scenarioPanelVar();
  if (!state.open || state.selected === selected) return;
  scenarioPanelVar({ open: true, selected });
}

export function toggleScenarioPanel(): void {
  if (scenarioPanelVar().open) closeScenarioPanel();
  else openScenarioPanel();
}
