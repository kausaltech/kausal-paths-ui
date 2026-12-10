import { makeVar } from '@apollo/client';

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
  /** UUID of the scenario shown in the details panel, `'new'` for an unsaved one. */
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
