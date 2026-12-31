import { ScenarioKind } from '@/common/__generated__/graphql';

/** Translation key of a scenario's role; ordinary scenarios have none. */
const ROLE_LABEL_KEYS = {
  [ScenarioKind.Default]: 'scenarios-role-default',
  [ScenarioKind.Baseline]: 'scenarios-role-baseline',
  [ScenarioKind.ProgressTracking]: 'scenarios-role-progress-tracking',
} as const;

export function roleLabelKey(kind: ScenarioKind | null) {
  if (kind === null || kind === ScenarioKind.Custom) return null;
  return ROLE_LABEL_KEYS[kind];
}

/** The roles a new scenario may take; the default always exists and the custom one is the visitor's. */
export const CREATABLE_ROLES = [ScenarioKind.Baseline, ScenarioKind.ProgressTracking] as const;
export type CreatableRole = (typeof CREATABLE_ROLES)[number];
