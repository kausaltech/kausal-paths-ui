import { type ReactNode, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
} from '@mui/material';

import { useQuery } from '@apollo/client/react';
import { useFormatter, useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight } from 'react-bootstrap-icons';

import {
  type EditorScenarioFieldsFragment,
  type EditorScenarioParameterFragment,
  type EditorScenarioValuesQuery,
  ParameterOwner,
} from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { GET_SCENARIO_VALUES } from './queries';
import { useScenarioMutations } from './useScenarioMutations';

type Scenario = EditorScenarioFieldsFragment;
type Parameter = EditorScenarioParameterFragment;
type Action = EditorScenarioValuesQuery['instance']['model']['actions'][number];
type Value = boolean | number | string;
type Commit = (parameterId: string, change: { value: Value } | { reset: true }) => Promise<void>;

/** Local id of the parameter every action has for its on/off switch. */
const ENABLED = 'enabled';

function enabledParameterId(action: Action): string {
  return `${action.id}.${ENABLED}`;
}

function parameterValue(param: Parameter): Value | null {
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

function parameterDefault(param: Parameter): Value | null {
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
function effectiveValues(data: EditorScenarioValuesQuery): Map<string, Value | null> {
  const values = new Map<string, Value | null>();
  for (const param of data.instance.model.parameters) values.set(param.id, parameterValue(param));
  for (const action of data.instance.model.actions) {
    for (const param of action.parameters) values.set(param.id, parameterValue(param));
    values.set(enabledParameterId(action), action.isEnabled);
  }
  return values;
}

function sameValue(a: Value | null, b: Value): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }
  return a === b;
}

const rowSx = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 170px 104px',
  alignItems: 'center',
  columnGap: 1,
  minHeight: 36,
} as const;

const widgetCellSx = { display: 'flex', justifyContent: 'flex-end', minWidth: 0 } as const;

/**
 * Says where a row's value comes from. "Scenario": this scenario sets it; the
 * label is then a menu that can hand the value back to the default.
 * "Default": the scenario does not set it and follows the default.
 */
function ValueLabel({
  overridden,
  valueText,
  defaultText,
  disabled,
  onFollowDefault,
}: {
  overridden: boolean;
  valueText: string;
  /** What the value would be without the scenario's own; unknown when undefined. */
  defaultText?: string;
  disabled: boolean;
  onFollowDefault: () => void;
}) {
  const t = useTranslations('model-editor');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  if (!overridden || disabled) {
    return (
      <Typography
        sx={{
          fontSize: 12,
          px: 1,
          color: overridden ? 'text.primary' : 'text.secondary',
        }}
      >
        {overridden ? t('scenarios-value-scenario') : t('scenarios-value-default')}
      </Typography>
    );
  }
  return (
    <>
      <Button
        size="small"
        color="inherit"
        onClick={(e) => setAnchor(e.currentTarget)}
        endIcon={<ChevronDown size={10} />}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        sx={{ textTransform: 'none', fontSize: 12, fontWeight: 600, justifyContent: 'flex-start' }}
      >
        {t('scenarios-value-scenario')}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <MenuItem selected onClick={() => setAnchor(null)}>
          <ListItemText
            primary={t('scenarios-value-scenario-value')}
            secondary={valueText}
            slotProps={{ primary: { sx: { fontSize: 13 } }, secondary: { sx: { fontSize: 12 } } }}
          />
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            onFollowDefault();
          }}
        >
          <ListItemText
            primary={t('scenarios-follow-default')}
            secondary={
              defaultText !== undefined
                ? t('scenarios-follow-default-currently', { value: defaultText })
                : undefined
            }
            slotProps={{ primary: { sx: { fontSize: 13 } }, secondary: { sx: { fontSize: 12 } } }}
          />
        </MenuItem>
      </Menu>
    </>
  );
}

/** A text or number input that commits on blur or Enter, and only when changed. */
function CommitInput({
  value,
  number,
  unit,
  min,
  max,
  step,
  label,
  disabled,
  onCommit,
}: {
  value: string;
  number?: boolean;
  unit?: string;
  min?: number | null;
  max?: number | null;
  step?: number | null;
  label: string;
  disabled: boolean;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft === value) return;
    if (number && (draft.trim() === '' || !Number.isFinite(Number(draft)))) {
      setDraft(value);
      return;
    }
    onCommit(draft);
  };
  return (
    <TextField
      value={draft}
      type={number ? 'number' : 'text'}
      size="small"
      fullWidth
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.querySelector('input')?.blur();
        if (e.key === 'Escape') setDraft(value);
      }}
      slotProps={{
        input: {
          sx: { fontSize: 13 },
          endAdornment: unit ? (
            <InputAdornment position="end">
              <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{unit}</Typography>
            </InputAdornment>
          ) : undefined,
        },
        htmlInput: {
          'aria-label': label,
          min: min ?? undefined,
          max: max ?? undefined,
          step: step ?? 'any',
        },
      }}
    />
  );
}

function useValueText() {
  const t = useTranslations('model-editor');
  const format = useFormatter();
  return (param: Parameter | null, value: Value | null): string => {
    if (value === null) return '–';
    if (typeof value === 'boolean')
      return value ? t('scenarios-value-on') : t('scenarios-value-off');
    if (typeof value === 'number') {
      const unit = param?.__typename === 'NumberParameterType' ? param.unit?.short : undefined;
      const text = format.number(value, { maximumFractionDigits: 6 });
      return unit ? `${text} ${unit}` : text;
    }
    if (param?.__typename === 'ChoiceParameterType') {
      return param.choices.find((choice) => choice.id === value)?.label ?? value;
    }
    return value;
  };
}

function ParameterRow({
  param,
  scenario,
  overridden,
  readOnly,
  busy,
  commit,
}: {
  param: Parameter;
  scenario: Scenario;
  overridden: boolean;
  readOnly: boolean;
  busy: boolean;
  commit: Commit;
}) {
  const t = useTranslations('model-editor');
  const valueText = useValueText();
  const value = parameterValue(param);
  const frameworkOwned = param.owner === ParameterOwner.Framework;
  const disabled = readOnly || frameworkOwned || busy;
  const label = param.label ?? param.nodeRelativeId ?? param.id;
  const set = (next: Value) => void commit(param.id, { value: next });
  // In the default scenario the default is the scenario's own value, so there
  // is nothing else to show the value would fall back to.
  const fallback = scenario.isDefault ? null : parameterDefault(param);

  let widget: ReactNode;
  switch (param.__typename) {
    case 'BoolParameterType':
      widget = (
        <Switch
          size="small"
          checked={param.boolValue ?? false}
          disabled={disabled}
          onChange={(e) => set(e.target.checked)}
          slotProps={{ input: { 'aria-label': label } }}
        />
      );
      break;
    case 'NumberParameterType':
      widget = (
        <CommitInput
          // Remounted when the stored value changes, so the draft starts from it.
          key={String(param.numberValue)}
          value={param.numberValue === null ? '' : String(param.numberValue)}
          number
          unit={param.unit?.short}
          min={param.minValue}
          max={param.maxValue}
          step={param.step}
          label={label}
          disabled={disabled}
          onCommit={(next) => set(Number(next))}
        />
      );
      break;
    case 'StringParameterType':
      widget = (
        <CommitInput
          key={param.stringValue ?? ''}
          value={param.stringValue ?? ''}
          label={label}
          disabled={disabled}
          onCommit={set}
        />
      );
      break;
    case 'ChoiceParameterType':
      widget = (
        <Select
          size="small"
          fullWidth
          value={param.choiceValue ?? ''}
          disabled={disabled}
          onChange={(e) => set(e.target.value)}
          inputProps={{ 'aria-label': label }}
          sx={{ fontSize: 13 }}
        >
          {param.choices.map((choice) => (
            <MenuItem key={choice.id} value={choice.id} sx={{ fontSize: 13 }}>
              {choice.label ?? choice.id}
            </MenuItem>
          ))}
        </Select>
      );
      break;
    default:
      widget = (
        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
          {t('scenarios-parameter-unsupported')}
        </Typography>
      );
  }

  return (
    <Box sx={rowSx}>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 13 }} title={param.description ?? undefined}>
          {label}
        </Typography>
        {frameworkOwned && (
          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
            {t('scenarios-set-by-framework')}
          </Typography>
        )}
      </Box>
      <Box sx={widgetCellSx}>{widget}</Box>
      <ValueLabel
        overridden={overridden}
        valueText={valueText(param, value)}
        defaultText={fallback === null ? undefined : valueText(param, fallback)}
        disabled={disabled}
        onFollowDefault={() => void commit(param.id, { reset: true })}
      />
    </Box>
  );
}

function ActionRow({
  action,
  scenario,
  overrides,
  readOnly,
  busyId,
  commit,
}: {
  action: Action;
  scenario: Scenario;
  overrides: ReadonlySet<string>;
  readOnly: boolean;
  busyId: string | null;
  commit: Commit;
}) {
  const t = useTranslations('model-editor');
  const valueText = useValueText();
  const [expanded, setExpanded] = useState(false);
  const enabledId = enabledParameterId(action);
  // The switch is the row itself; the rest are the action's own parameters.
  const ownParameters = action.parameters.filter((param) => param.nodeRelativeId !== ENABLED);
  const disabled = readOnly || busyId === enabledId;

  return (
    <Box>
      <Box sx={rowSx}>
        <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          {ownParameters.length > 0 ? (
            <IconButton
              size="small"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={t('scenarios-action-parameters', { name: action.name })}
              sx={{ ml: -0.75, mr: 0.25 }}
            >
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </IconButton>
          ) : (
            <Box sx={{ width: 22, flexShrink: 0 }} />
          )}
          <Typography noWrap sx={{ fontSize: 13 }} title={action.name}>
            {action.name}
          </Typography>
        </Box>
        <Box sx={widgetCellSx}>
          <Switch
            size="small"
            checked={action.isEnabled}
            disabled={disabled}
            onChange={(e) => void commit(enabledId, { value: e.target.checked })}
            slotProps={{ input: { 'aria-label': action.name } }}
          />
        </Box>
        <ValueLabel
          overridden={overrides.has(enabledId)}
          valueText={valueText(null, action.isEnabled)}
          defaultText={scenario.isDefault ? undefined : valueText(null, scenario.allActionsEnabled)}
          disabled={disabled}
          onFollowDefault={() => void commit(enabledId, { reset: true })}
        />
      </Box>
      {expanded && (
        <Box
          sx={{
            ml: 0.75,
            pl: 1.75,
            mb: 1,
            borderLeft: '2px solid',
            borderColor: 'divider',
          }}
        >
          {ownParameters.map((param) => (
            <ParameterRow
              key={param.id}
              param={param}
              scenario={scenario}
              overridden={overrides.has(param.id)}
              readOnly={readOnly}
              busy={busyId === param.id}
              commit={commit}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography component="h3" sx={{ fontSize: 14, fontWeight: 600, mt: 1 }}>
      {children}
    </Typography>
  );
}

function GroupTitle({ children }: { children: ReactNode }) {
  return (
    <Typography
      component="h4"
      sx={{ fontSize: 11, fontWeight: 600, color: 'text.secondary', mt: 1, mb: 0.25 }}
    >
      {children}
    </Typography>
  );
}

type Props = {
  scenario: Scenario;
  readOnly: boolean;
  /** Reports a failed or refused write to the panel; null clears it. */
  onError: (message: string | null) => void;
};

/**
 * The values a scenario computes with: a switch per action, each action's own
 * parameters, and the model's global parameters. Every row says whether the
 * scenario sets the value or follows the default.
 */
export default function ScenarioValuesSection({ scenario, readOnly, onError }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const { setParameter } = useScenarioMutations();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, error, refetch } = useQuery(GET_SCENARIO_VALUES, {
    variables: { scenario: scenario.id },
    context: editorContext,
    // See the query: a cached result would leak this scenario's values into
    // the session's active scenario.
    fetchPolicy: 'no-cache',
  });

  const commit: Commit = async (parameterId, change) => {
    onError(null);
    setBusyId(parameterId);
    try {
      await setParameter(scenario.uuid, parameterId, change, { refetchGraph: scenario.isActive });
      const result = await refetch();
      // The backend drops a value that equals the parameter's own default,
      // which loses a value the scenario needs when its fallback is something
      // else. Say so, rather than let the row snap back without a word.
      if ('value' in change && result.data) {
        const stored = effectiveValues(result.data).get(parameterId);
        if (stored !== undefined && !sameValue(stored, change.value)) {
          onError(t('scenarios-value-not-stored'));
        }
      }
    } catch (err) {
      onError(err instanceof Error && err.message ? err.message : t('common-save-failed'));
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) {
    return <Alert severity="error">{t('scenarios-values-failed-to-load')}</Alert>;
  }
  if (!data) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
        <CircularProgress size={20} aria-label={t('common-loading')} />
      </Box>
    );
  }

  const overrides = new Set(scenario.parameterOverrides.map((override) => override.parameterId));
  const { actions, parameters } = data.instance.model;
  const groups = [...data.instance.actionGroups].sort((a, b) => a.order - b.order);
  const groupIds = new Set(groups.map((group) => group.id));
  const sections = [
    ...groups.map((group) => ({
      id: group.id,
      name: group.name,
      actions: actions.filter((action) => action.group?.id === group.id),
    })),
    {
      id: '',
      name: groups.length > 0 ? t('scenarios-actions-ungrouped') : null,
      actions: actions.filter((action) => !action.group || !groupIds.has(action.group.id)),
    },
  ].filter((section) => section.actions.length > 0);

  return (
    <>
      <SectionTitle>{t('scenarios-actions')}</SectionTitle>
      {actions.length === 0 && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('scenarios-actions-none')}
        </Typography>
      )}
      {sections.map((section) => (
        <Box key={section.id}>
          {section.name && <GroupTitle>{section.name}</GroupTitle>}
          {section.actions.map((action) => (
            <ActionRow
              key={action.id}
              action={action}
              scenario={scenario}
              overrides={overrides}
              readOnly={readOnly}
              busyId={busyId}
              commit={commit}
            />
          ))}
        </Box>
      ))}
      <SectionTitle>{t('scenarios-global-parameters')}</SectionTitle>
      {parameters.length === 0 && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('scenarios-global-parameters-none')}
        </Typography>
      )}
      <Box>
        {parameters.map((param) => (
          <ParameterRow
            key={param.id}
            param={param}
            scenario={scenario}
            overridden={overrides.has(param.id)}
            readOnly={readOnly}
            busy={busyId === param.id}
            commit={commit}
          />
        ))}
      </Box>
    </>
  );
}
