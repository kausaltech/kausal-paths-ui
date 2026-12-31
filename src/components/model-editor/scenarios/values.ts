import type { EditorScenarioParameterFragment } from '@/common/__generated__/graphql';

export type Parameter = EditorScenarioParameterFragment;
export type Value = boolean | number | string;

/** The part of a model that a scenario's values are read from. */
export type ModelValues = {
  parameters: readonly Parameter[];
  actions: readonly { id: string; isEnabled: boolean; parameters: readonly Parameter[] }[];
};

/**
 * Off for now, so that a scenario reads as setting all its values: rows do not
 * say whether the scenario sets a value or follows its fallback and offer no
 * way back to the fallback, and the setting for the actions a scenario does not
 * name (`allActionsEnabled`) can be seen but not changed. The backend still has the fallbacks.
 */
export const VALUE_SOURCE_SHOWN: boolean = false;

/** Local id of the parameter every action has for its on/off switch. */
export const ENABLED = 'enabled';

export function enabledParameterId(action: { id: string }): string {
  return `${action.id}.${ENABLED}`;
}

/**
 * What to call a parameter: its label, or else its description, as on the
 * public site. Many of the backend's own parameters have no label. The id is
 * the last resort.
 */
export function parameterName(param: Parameter): string {
  return param.label || param.description || (param.nodeRelativeId ?? param.id);
}

export function parameterValue(param: Parameter): Value | null {
  switch (param.__typename) {
    case 'BoolParameterType':
      return param.boolValue ?? null;
    case 'NumberParameterType':
      return param.numberValue ?? null;
    case 'StringParameterType':
      return param.stringValue ?? null;
    case 'ChoiceParameterType':
      return param.choiceValue ?? null;
    default:
      return null;
  }
}

export function parameterDefault(param: Parameter): Value | null {
  switch (param.__typename) {
    case 'BoolParameterType':
      return param.boolDefault ?? null;
    case 'NumberParameterType':
      return param.numberDefault ?? null;
    case 'StringParameterType':
      return param.stringDefault ?? null;
    case 'ChoiceParameterType':
      return param.choiceDefault ?? null;
    default:
      return null;
  }
}

/** The effective value of everything a scenario can set, by parameter id. */
export function effectiveValues(model: ModelValues): Map<string, Value | null> {
  const values = new Map<string, Value | null>();
  for (const param of model.parameters) values.set(param.id, parameterValue(param));
  for (const action of model.actions) {
    for (const param of action.parameters) values.set(param.id, parameterValue(param));
    values.set(enabledParameterId(action), action.isEnabled);
  }
  return values;
}

/** The parameter as it would be with another value, for showing a value that is not the stored one. */
export function withValue(param: Parameter, value: Value | null): Parameter {
  switch (param.__typename) {
    case 'BoolParameterType':
      return typeof value === 'boolean' ? { ...param, boolValue: value } : param;
    case 'NumberParameterType':
      return typeof value === 'number' ? { ...param, numberValue: value } : param;
    case 'StringParameterType':
      return typeof value === 'string' ? { ...param, stringValue: value } : param;
    case 'ChoiceParameterType':
      return typeof value === 'string' ? { ...param, choiceValue: value } : param;
    default:
      return param;
  }
}

export function sameValue(a: Value | null, b: Value): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }
  return a === b;
}
