import { type ReactNode, useId, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  InputAdornment,
  Link,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  Switch,
  TextField,
  type Theme,
  Tooltip,
  Typography,
  alpha,
} from '@mui/material';

import { skipToken, useQuery } from '@apollo/client/react';
import { useFormatter, useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight } from 'react-bootstrap-icons';

import {
  type EditorScenarioFieldsFragment,
  type EditorScenarioValuesQuery,
  ParameterOwner,
} from '@/common/__generated__/graphql';
import { getNodeStyle } from '../ElkNode';
import { requestNodeFocus } from '../editor-ui';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { GET_EDITOR_SCENARIOS, GET_SCENARIO_VALUES, GET_SESSION_VALUES } from './queries';
import { type ValueChange, setDraftValue } from './state';
import { type UnsavedChanges, sessionOnlyIds, useUnsavedActions } from './useSaveSessionScenario';
import {
  ENABLED,
  type Parameter,
  VALUE_SOURCE_SHOWN,
  type Value,
  effectiveValues,
  enabledParameterId,
  parameterDefault,
  parameterName,
  parameterValue,
  sameValue,
  withValue,
} from './values';

type Scenario = EditorScenarioFieldsFragment;
type Action = EditorScenarioValuesQuery['instance']['model']['actions'][number];
/**
 * Record an edit as an unsaved change; nothing is stored until Save.
 * `onGraph` says the session can hold the change, so that the graph shows it.
 */
type Commit = (parameterId: string, change: ValueChange, onGraph: boolean) => void;

/**
 * Off for now: a row with an unsaved change is tinted and shows the stored
 * value, but has no menu of its own to save or discard that one change. The
 * panel's footer does both for the whole scenario. See `UnsavedLabel`.
 */
const UNSAVED_MENU_SHOWN: boolean = false;

/**
 * A row of the narrow panel: the name, which may wrap, then a switch and the
 * row's label. The label's column only exists on a row that has one.
 */
const rowSx = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gridAutoFlow: 'column',
  gridAutoColumns: 'auto',
  alignItems: 'center',
  columnGap: 1,
  minHeight: 36,
} as const;

/** A row whose widget is an input: the name takes a line of its own above it. */
const stackedRowSx = {
  rowGap: 0.5,
  py: 0.75,
} as const;

const stackedAreasSx = {
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gridTemplateAreas: '"name name" "widget label"',
} as const;

const stackedAreasNoLabelSx = {
  gridTemplateColumns: 'minmax(0, 1fr)',
  gridTemplateAreas: '"name" "widget"',
} as const;

/** A row with an unsaved change: the tint the editor keeps for unsaved state. */
const unsavedRowSx = {
  ...rowSx,
  mx: -1,
  px: 1,
  borderRadius: 1,
  backgroundColor: (theme: Theme) => alpha(theme.palette.warning.main, 0.16),
} as const;

type UnsavedEntry = {
  /**
   * Where the change is held. The session's changes are what the graph is
   * computed with. A change the session cannot hold (a parameter visitors may
   * not change, or the removal of a value) is kept in the panel and reaches
   * the graph when it is saved.
   */
  source: 'panel' | 'session';
  /** The unsaved value; null when the session's cannot be read, or for a reset. */
  value: Value | null;
  /** The change removes the scenario's own value, so that the row follows its fallback. */
  reset: boolean;
};

/** The unsaved value changes on the scenario shown. */
type Unsaved = {
  entries: ReadonlyMap<string, UnsavedEntry>;
  /** Store one change in the scenario, or drop it. */
  resolve: (parameterId: string, how: 'save' | 'discard') => void;
};

const widgetCellSx = { display: 'flex', justifyContent: 'flex-end', minWidth: 0 } as const;
const labelCellSx = { display: 'flex', justifyContent: 'flex-end', alignItems: 'center' } as const;

/** What a row computes with when the scenario does not set its value. */
type Fallback =
  /** The value the model gives the parameter, or the state an action declares. */
  | 'model'
  /** The scenario's own setting for the actions it does not name. */
  | 'scenario-setting';

/**
 * Says where a row's value comes from. "Scenario": this scenario sets it; the
 * label is then a menu that can hand the value back to the fallback. Otherwise
 * the label names the fallback the row follows: "Model" or "Scenario setting".
 *
 * The word "default" is kept out of these labels on purpose. It names a
 * scenario role, and the default scenario's values are not what another
 * scenario falls back to.
 */
function ValueLabel({
  overridden,
  valueText,
  fallback,
  fallbackText,
  disabled,
  onFollowFallback,
}: {
  overridden: boolean;
  valueText: string;
  fallback: Fallback;
  /** What the value would be without the scenario's own; unknown when undefined. */
  fallbackText?: string;
  disabled: boolean;
  onFollowFallback: () => void;
}) {
  const t = useTranslations('model-editor');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const unsetLabel =
    fallback === 'model' ? t('scenarios-value-model') : t('scenarios-value-scenario-setting');

  if (!overridden || disabled) {
    return (
      <Typography
        sx={{
          fontSize: 12,
          px: 1,
          color: overridden ? 'text.primary' : 'text.secondary',
        }}
      >
        {overridden ? t('scenarios-value-scenario') : unsetLabel}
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
            onFollowFallback();
          }}
        >
          <ListItemText
            primary={
              fallback === 'model'
                ? t('scenarios-follow-model-value')
                : t('scenarios-follow-scenario-setting')
            }
            secondary={
              fallbackText !== undefined
                ? t('scenarios-follow-currently', { value: fallbackText })
                : undefined
            }
            slotProps={{ primary: { sx: { fontSize: 13 } }, secondary: { sx: { fontSize: 12 } } }}
          />
        </MenuItem>
      </Menu>
    </>
  );
}

/** The label of a row with an unsaved change: a menu to save or discard that one change. */
function UnsavedLabel({
  readOnly,
  busy,
  onSave,
  onDiscard,
}: {
  readOnly: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations('model-editor');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button
        size="small"
        color="inherit"
        disabled={busy}
        onClick={(e) => setAnchor(e.currentTarget)}
        endIcon={<ChevronDown size={10} />}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        sx={{ textTransform: 'none', fontSize: 12, fontWeight: 600, justifyContent: 'flex-start' }}
      >
        {t('scenarios-value-unsaved')}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        {/* Nothing can be stored in the published preview; a change can still be dropped. */}
        {!readOnly && (
          <MenuItem
            sx={{ fontSize: 13 }}
            onClick={() => {
              setAnchor(null);
              onSave();
            }}
          >
            {t('scenarios-unsaved-save-one')}
          </MenuItem>
        )}
        <MenuItem
          sx={{ fontSize: 13 }}
          onClick={() => {
            setAnchor(null);
            onDiscard();
          }}
        >
          {t('scenarios-unsaved-discard-one')}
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

/** Formats a parameter's value for reading: On/Off, a number with its unit, a choice's label. */
export function useValueText() {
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
  modelValueKnown,
  overridden,
  unsaved,
  readOnly,
  busy,
  commit,
}: {
  param: Parameter;
  unsaved: Unsaved | null;
  /** Whether the API's default for the parameter is its model value; see `ScenarioValuesSection`. */
  modelValueKnown: boolean;
  overridden: boolean;
  readOnly: boolean;
  busy: boolean;
  commit: Commit;
}) {
  const t = useTranslations('model-editor');
  const valueText = useValueText();
  const value = parameterValue(param);
  const frameworkOwned = param.owner === ParameterOwner.Framework;
  // An unsaved change is shown in place of the stored value. It is saved or
  // discarded from its label's menu; only one made in this panel can be edited further.
  const entry = unsaved?.entries.get(param.id);
  const isUnsaved = entry !== undefined;
  const shown = entry && !entry.reset ? withValue(param, entry.value) : param;
  const disabled = readOnly || frameworkOwned || busy || entry?.reset === true;
  const label = parameterName(param);
  const set = (next: Value) => commit(param.id, { value: next }, param.isCustomizable);
  const modelValue = modelValueKnown ? parameterDefault(param) : null;

  let widget: ReactNode;
  switch (shown.__typename) {
    case 'BoolParameterType':
      widget = (
        <Switch
          size="small"
          checked={shown.boolValue ?? false}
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
          key={String(shown.numberValue)}
          value={shown.numberValue === null ? '' : String(shown.numberValue)}
          number
          unit={shown.unit?.short}
          min={shown.minValue}
          max={shown.maxValue}
          step={shown.step}
          label={label}
          disabled={disabled}
          onCommit={(next) => set(Number(next))}
        />
      );
      break;
    case 'StringParameterType':
      widget = (
        <CommitInput
          key={shown.stringValue ?? ''}
          value={shown.stringValue ?? ''}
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
          value={shown.choiceValue ?? ''}
          disabled={disabled}
          onChange={(e) => set(e.target.value)}
          inputProps={{ 'aria-label': label }}
          sx={{ fontSize: 13 }}
        >
          {shown.choices.map((choice) => (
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

  // A switch fits beside the name; any other widget needs the row's width.
  const stacked = shown.__typename !== 'BoolParameterType';
  const hasLabel = isUnsaved ? UNSAVED_MENU_SHOWN : VALUE_SOURCE_SHOWN;

  return (
    <Box
      sx={{
        ...(isUnsaved ? unsavedRowSx : rowSx),
        ...(stacked && stackedRowSx),
        ...(stacked && (hasLabel ? stackedAreasSx : stackedAreasNoLabelSx)),
      }}
    >
      <Box sx={{ minWidth: 0, gridArea: stacked ? 'name' : undefined }}>
        <Typography
          sx={{ fontSize: 12 }}
          title={param.label ? (param.description ?? undefined) : undefined}
        >
          {label}
        </Typography>
        {entry && (
          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
            {entry.reset
              ? t('scenarios-unsaved-reset')
              : t('scenarios-unsaved-stored', { value: valueText(param, value) })}
            {entry.source === 'panel' && ` · ${t('scenarios-unsaved-not-on-graph')}`}
          </Typography>
        )}
        {frameworkOwned && (
          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
            {t('scenarios-set-by-framework')}
          </Typography>
        )}
      </Box>
      <Box
        sx={
          stacked
            ? { ...widgetCellSx, gridArea: 'widget', justifyContent: 'stretch' }
            : widgetCellSx
        }
      >
        {widget}
      </Box>
      {hasLabel && (
        <Box sx={{ ...labelCellSx, gridArea: stacked ? 'label' : undefined }}>
          {isUnsaved && unsaved ? (
            <UnsavedLabel
              readOnly={readOnly}
              busy={busy}
              onSave={() => unsaved.resolve(param.id, 'save')}
              onDiscard={() => unsaved.resolve(param.id, 'discard')}
            />
          ) : (
            <ValueLabel
              overridden={overridden}
              valueText={valueText(param, value)}
              fallback="model"
              fallbackText={modelValue === null ? undefined : valueText(param, modelValue)}
              disabled={disabled}
              onFollowFallback={() => commit(param.id, { reset: true }, false)}
            />
          )}
        </Box>
      )}
    </Box>
  );
}

function ActionCard({
  action,
  scenario,
  overrides,
  defaultOverrides,
  unsaved,
  readOnly,
  busyId,
  commit,
}: {
  action: Action;
  unsaved: Unsaved | null;
  scenario: Scenario;
  overrides: ReadonlySet<string>;
  defaultOverrides: ReadonlySet<string>;
  readOnly: boolean;
  busyId: string | null;
  commit: Commit;
}) {
  const t = useTranslations('model-editor');
  const valueText = useValueText();
  const titleId = useId();
  const enabledId = enabledParameterId(action);
  // The switch is the row itself; the rest are the action's own parameters.
  const ownParameters = action.parameters.filter((param) => param.nodeRelativeId !== ENABLED);
  // Open when a parameter inside has an unsaved change, so that it is not
  // hidden, until the user opens or closes the row themselves.
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const expanded =
    userExpanded ?? ownParameters.some((param) => unsaved?.entries.has(param.id) ?? false);
  const entry = unsaved?.entries.get(enabledId);
  const isUnsaved = entry !== undefined;
  const hasLabel = isUnsaved ? UNSAVED_MENU_SHOWN : VALUE_SOURCE_SHOWN;
  const enabled =
    entry && !entry.reset && typeof entry.value === 'boolean' ? entry.value : action.isEnabled;
  const busy = busyId === enabledId;
  const disabled = readOnly || busy || entry?.reset === true;
  // The switch is a parameter of the action; visitors may change it unless the model says otherwise.
  const customizable =
    action.parameters.find((param) => param.nodeRelativeId === ENABLED)?.isCustomizable ?? true;

  return (
    <Paper
      sx={{
        // As wide as the unsaved tint's negative margin, so that it fills the card.
        px: 1,
        overflow: 'hidden',
        borderRadius: 1,
        // Fainter than the theme's smallest shadow; the border does most of the work.
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
      }}
    >
      <Box sx={{ ...(isUnsaved ? unsavedRowSx : rowSx), py: 0.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Tooltip title={t('scenarios-show-on-graph')} arrow describeChild>
            <Link
              id={titleId}
              component="button"
              type="button"
              onClick={() => requestNodeFocus(action.id)}
              sx={{
                fontFamily: 'inherit',
                fontSize: 12,
                lineHeight: 1.5,
                textAlign: 'left',
                // In the text colour, to keep a long list of actions calm.
                color: 'text.primary',
                '&:hover': { color: 'primary.main', textDecoration: 'underline' },
              }}
            >
              {action.name}
            </Link>
          </Tooltip>
          {entry && (
            <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
              {entry.reset
                ? t('scenarios-unsaved-reset')
                : t('scenarios-unsaved-stored', { value: valueText(null, action.isEnabled) })}
              {entry.source === 'panel' && ` · ${t('scenarios-unsaved-not-on-graph')}`}
            </Typography>
          )}
          {ownParameters.length > 0 && (
            <ButtonBase
              onClick={() => setUserExpanded(!expanded)}
              aria-expanded={expanded}
              aria-describedby={titleId}
              sx={{
                display: 'flex',
                gap: 0.5,
                py: 0.25,
                fontFamily: 'inherit',
                fontSize: 11,
                color: 'text.secondary',
                borderRadius: 0.5,
                '&:hover': { color: 'text.primary' },
                '&.Mui-focusVisible': { backgroundColor: 'action.focus' },
              }}
            >
              {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              {t('scenarios-action-parameter-count', { count: ownParameters.length })}
            </ButtonBase>
          )}
        </Box>
        <Box sx={widgetCellSx}>
          <Switch
            size="small"
            checked={enabled}
            disabled={disabled}
            onChange={(e) => commit(enabledId, { value: e.target.checked }, customizable)}
            slotProps={{ input: { 'aria-label': action.name } }}
          />
        </Box>
        {!hasLabel ? null : isUnsaved && unsaved ? (
          <UnsavedLabel
            readOnly={readOnly}
            busy={busy}
            onSave={() => unsaved.resolve(enabledId, 'save')}
            onDiscard={() => unsaved.resolve(enabledId, 'discard')}
          />
        ) : (
          <ValueLabel
            overridden={overrides.has(enabledId)}
            valueText={valueText(null, action.isEnabled)}
            // An action the default scenario does not name takes the state the
            // action declares, which the API does not give; in any other
            // scenario it takes the scenario's own setting for such actions.
            fallback={scenario.isDefault ? 'model' : 'scenario-setting'}
            fallbackText={
              scenario.isDefault ? undefined : valueText(null, scenario.allActionsEnabled)
            }
            disabled={disabled}
            onFollowFallback={() => commit(enabledId, { reset: true }, false)}
          />
        )}
      </Box>
      {expanded && (
        <Box
          sx={{
            // The line runs down from the chevron above it.
            ml: 0.5,
            pl: 1.5,
            mb: 1,
            borderLeft: '2px solid',
            borderColor: 'divider',
          }}
        >
          {ownParameters.map((param) => (
            <ParameterRow
              key={param.id}
              param={param}
              modelValueKnown={!scenario.isDefault && !defaultOverrides.has(param.id)}
              overridden={overrides.has(param.id)}
              unsaved={unsaved}
              readOnly={readOnly}
              busy={busyId === param.id}
              commit={commit}
            />
          ))}
        </Box>
      )}
    </Paper>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography component="h3" sx={{ fontSize: 14, fontWeight: 600, mt: 1 }}>
      {children}
    </Typography>
  );
}

/** An action group's name, after a dot in the group's colour as on the graph's node cards. */
function GroupTitle({ color, children }: { color: string | null; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 1, mb: 0.75 }}>
      {color && (
        <Box
          aria-hidden
          sx={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, backgroundColor: color }}
        />
      )}
      <Typography
        component="h4"
        sx={{ fontSize: 11, fontWeight: 600, color: 'text.secondary', minWidth: 0 }}
      >
        {children}
      </Typography>
    </Box>
  );
}

type Props = {
  /** The scenario with its unsaved changes: the panel's own edits and the session's. */
  unsaved: UnsavedChanges;
  readOnly: boolean;
  /** Reports a failed or refused write to the panel; null clears it. */
  onError: (message: string | null) => void;
};

/**
 * The values a scenario computes with: a switch per action, each action's own
 * parameters, and the model's global parameters. Every row says whether the
 * scenario sets the value or follows the model's.
 *
 * Nothing here is stored as it is edited. An edit becomes an unsaved change:
 * its row is tinted and shows the new value with the stored one beside it,
 * until it is saved or discarded, for the whole scenario or (when shown) from
 * the row's own label. The session's changes, made on the graph, are shown the same way.
 */
export default function ScenarioValuesSection({ unsaved: changes, readOnly, onError }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const { scenario, draft, session } = changes;
  const { saveOne, discardOne, setSessionValue } = useUnsavedActions();
  const [busyId, setBusyId] = useState<string | null>(null);
  // Served from the cache the scenario selector keeps current.
  const { data: scenarioList } = useQuery(GET_EDITOR_SCENARIOS, { context: editorContext });
  const { data, error, refetch } = useQuery(GET_SCENARIO_VALUES, {
    variables: { scenario: scenario.id },
    context: editorContext,
    // See the query: a cached result would leak this scenario's values into
    // the session's active scenario.
    fetchPolicy: 'no-cache',
  });
  const { data: sessionData } = useQuery(
    GET_SESSION_VALUES,
    // Uncached for the reason given at the query.
    session ? { context: editorContext, fetchPolicy: 'no-cache' } : skipToken
  );

  const resolveUnsaved = async (parameterId: string, how: 'save' | 'discard') => {
    onError(null);
    setBusyId(parameterId);
    try {
      if (how === 'save') {
        const { stored } = await saveOne(changes, parameterId);
        if (!stored) onError(t('scenarios-value-not-stored'));
      } else {
        await discardOne(changes, parameterId);
      }
      await refetch();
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
  // The API's `defaultValue` is the default scenario's value when that scenario
  // sets the parameter, and the model value otherwise. Another scenario falls
  // back to the model value, so the figure is only shown when the two agree.
  const defaultOverrides = new Set(
    (scenarioList?.instance.model.scenarios ?? [])
      .filter((item) => item.isDefault)
      .flatMap((item) => item.parameterOverrides.map((override) => override.parameterId))
  );
  const storedValues = effectiveValues(data.instance.model);
  const entries = new Map<string, UnsavedEntry>();
  if (session && sessionData) {
    const current = effectiveValues(sessionData.instance.model);
    for (const id of sessionOnlyIds(changes)) {
      entries.set(id, { source: 'session', value: current.get(id) ?? null, reset: false });
    }
  }
  for (const [id, change] of Object.entries(draft.values)) {
    entries.set(
      id,
      'value' in change
        ? { source: 'panel', value: change.value, reset: false }
        : { source: 'panel', value: null, reset: true }
    );
  }
  const unsaved: Unsaved = {
    entries,
    resolve: (parameterId, how) => void resolveUnsaved(parameterId, how),
  };

  /** Keep the change in the panel: the graph does not show it until it is saved. */
  const keepInPanel = (parameterId: string, change: ValueChange) => {
    // Setting a value back to the stored one is not a change, unless the
    // session has a change of its own there that the edit replaces.
    const backToStored =
      'value' in change &&
      !session?.parameterIds.includes(parameterId) &&
      sameValue(storedValues.get(parameterId) ?? null, change.value);
    setDraftValue(scenario.uuid, parameterId, backToStored ? undefined : change);
  };

  /** Put the change in the session, so that the graph is computed with it. */
  const showOnGraph = async (parameterId: string, value: Value) => {
    setBusyId(parameterId);
    try {
      await setSessionValue(parameterId, value);
      // The session's change replaces an edit the panel kept for the same value.
      setDraftValue(scenario.uuid, parameterId, undefined);
    } catch {
      // The session refuses what visitors may not change. The edit is not
      // lost: it stays unsaved in the panel, marked as not on the graph.
      keepInPanel(parameterId, { value });
    } finally {
      setBusyId(null);
    }
  };

  const commit: Commit = (parameterId, change, onGraph) => {
    onError(null);
    if (onGraph && 'value' in change) void showOnGraph(parameterId, change.value);
    else keepInPanel(parameterId, change);
  };

  const { actions, parameters } = data.instance.model;
  const groups = [...data.instance.actionGroups].sort((a, b) => a.order - b.order);
  const groupIds = new Set(groups.map((group) => group.id));
  const sections = [
    ...groups.map((group) => ({
      id: group.id,
      name: group.name,
      // The node cards' fallback for a group without a colour.
      color: group.color ?? getNodeStyle('action', '', false).border,
      actions: actions.filter((action) => action.group?.id === group.id),
    })),
    {
      id: '',
      name: groups.length > 0 ? t('scenarios-actions-ungrouped') : null,
      color: null,
      actions: actions.filter((action) => !action.group || !groupIds.has(action.group.id)),
    },
  ].filter((section) => section.actions.length > 0);

  // Explains the labels the list can show, by the names they have there; see `ValueLabel`.
  const hasActionParameters = actions.some((action) =>
    action.parameters.some((param) => param.nodeRelativeId !== ENABLED)
  );
  const labelHelp = [
    t('scenarios-value-help-scenario', { label: t('scenarios-value-scenario') }),
    ...(scenario.isDefault
      ? []
      : [
          t('scenarios-value-help-setting', {
            label: t('scenarios-value-scenario-setting'),
            setting: t('scenarios-actions-on-by-default'),
          }),
        ]),
    ...(scenario.isDefault || hasActionParameters
      ? [t('scenarios-value-help-model', { label: t('scenarios-value-model') })]
      : []),
  ];

  return (
    <>
      <SectionTitle>{t('scenarios-actions')}</SectionTitle>
      {actions.length === 0 && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('scenarios-actions-none')}
        </Typography>
      )}
      {/* The switches show the state of every action there is; only for later ones does the setting need saying. */}
      {!VALUE_SOURCE_SHOWN && !scenario.isDefault && actions.length > 0 && (
        <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: -1.5 }}>
          {scenario.allActionsEnabled
            ? t('scenarios-new-actions-on')
            : t('scenarios-new-actions-off')}
        </Typography>
      )}
      {VALUE_SOURCE_SHOWN && actions.length > 0 && (
        <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: -1.5 }}>
          {labelHelp.join(' ')}
        </Typography>
      )}
      {sections.map((section) => (
        <Box key={section.id}>
          {section.name && <GroupTitle color={section.color}>{section.name}</GroupTitle>}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {section.actions.map((action) => (
              <ActionCard
                key={action.id}
                action={action}
                scenario={scenario}
                overrides={overrides}
                defaultOverrides={defaultOverrides}
                unsaved={unsaved}
                readOnly={readOnly}
                busyId={busyId}
                commit={commit}
              />
            ))}
          </Box>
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
            modelValueKnown={!scenario.isDefault && !defaultOverrides.has(param.id)}
            overridden={overrides.has(param.id)}
            unsaved={unsaved}
            readOnly={readOnly}
            busy={busyId === param.id}
            commit={commit}
          />
        ))}
      </Box>
    </>
  );
}
