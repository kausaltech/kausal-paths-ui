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

export function toggleScenarioPanel(): void {
  if (scenarioPanelVar().open) closeScenarioPanel();
  else openScenarioPanel();
}
