import {
  Box,
  Button,
  ButtonBase,
  Chip,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';

import { skipToken, useQuery, useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { ChevronRight, Plus, X } from 'react-bootstrap-icons';

import { type EditorScenarioFieldsFragment, ScenarioKind } from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import { sessionScenario } from './ScenarioDetailsPanel';
import UnsavedChangesBox from './UnsavedChangesBox';
import { GET_EDITOR_SCENARIOS, GET_SCENARIO_ACTION_COUNT } from './queries';
import { roleLabelKey } from './roles';
import {
  NEW_SCENARIO,
  draftOf,
  scenarioDraftsVar,
  scenarioPanelVar,
  selectScenario,
} from './state';
import { type SessionScenario, type UnsavedChanges, unsavedCount } from './useSaveSessionScenario';

/**
 * The row's figures: how many actions are on in the scenario, and how many
 * parameter values it sets itself. The action count takes a query per row,
 * computed against the scenario without activating it.
 */
function ScenarioFigures({
  scenario,
  open,
}: {
  scenario: EditorScenarioFieldsFragment;
  open: boolean;
}) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const { data } = useQuery(
    GET_SCENARIO_ACTION_COUNT,
    open
      ? {
          variables: { scenario: scenario.id },
          context: editorContext,
          // Actions are cached by id; a cached result would overwrite their
          // state in the session's active scenario.
          fetchPolicy: 'no-cache',
        }
      : skipToken
  );
  const actions = data?.instance.model.actions;
  // An action's switch is counted with the actions, not as a parameter value.
  const valueCount = scenario.parameterOverrides.filter(
    (override) => !override.parameterId.endsWith('.enabled')
  ).length;

  return (
    <Typography variant="body2" sx={{ fontSize: 12, color: 'text.secondary' }}>
      {actions && actions.length > 0 && (
        <>
          {t('scenarios-actions-on-count', {
            on: actions.filter((action) => action.isEnabled).length,
            total: actions.length,
          })}
          {' · '}
        </>
      )}
      {t('scenarios-values-set-count', { count: valueCount })}
    </Typography>
  );
}

function ScenarioRow({
  scenario,
  session,
  selected,
  open,
  readOnly,
}: {
  scenario: EditorScenarioFieldsFragment;
  /** The session's unsaved changes, when they were made on this scenario. */
  session: SessionScenario | null;
  selected: boolean;
  open: boolean;
  readOnly: boolean;
}) {
  const t = useTranslations('model-editor');
  const roleKey = roleLabelKey(scenario.kind);
  // With the session's changes on it, this scenario is what the graph shows, modified.
  const active = scenario.isActive || session !== null;
  const draft = draftOf(useReactiveVar(scenarioDraftsVar), scenario.uuid);
  const unsaved: UnsavedChanges = { scenario, draft, session };
  const count = unsavedCount(unsaved);

  return (
    <Box component="li" sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
      <ButtonBase
        onClick={() => selectScenario(scenario.uuid)}
        aria-current={selected ? 'true' : undefined}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          width: '100%',
          px: 2,
          py: 1.5,
          textAlign: 'left',
          backgroundColor: selected ? 'action.selected' : undefined,
          '&:hover': { backgroundColor: selected ? 'action.selected' : 'action.hover' },
          '&.Mui-focusVisible': { backgroundColor: 'action.focus' },
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 500, mr: 0.25 }}>
              {count > 0
                ? t('scenarios-session-modified-name', { name: scenario.name })
                : scenario.name}
            </Typography>
            {roleKey && <Chip label={t(roleKey)} size="small" variant="outlined" />}
            {active && (
              <Tooltip title={t('scenarios-active-desc')} arrow describeChild>
                <Chip label={t('scenarios-active')} size="small" color="primary" />
              </Tooltip>
            )}
            {!scenario.isSelectable && (
              <Chip
                label={t('scenarios-hidden-from-visitors')}
                size="small"
                variant="outlined"
                sx={{ color: 'text.secondary', borderStyle: 'dashed' }}
              />
            )}
          </Box>
          {scenario.description && (
            <Typography
              variant="body2"
              sx={{
                fontSize: 12,
                color: 'text.secondary',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {scenario.description}
            </Typography>
          )}
          <ScenarioFigures scenario={scenario} open={open} />
        </Box>
        <Box sx={{ color: 'text.disabled', display: 'flex', flexShrink: 0 }}>
          <ChevronRight size={14} aria-hidden />
        </Box>
      </ButtonBase>
      {/* Outside the row's button: these are actions of their own. */}
      <Box sx={{ px: 2, pb: 1.5, '&:empty': { display: 'none' } }}>
        <UnsavedChangesBox
          unsaved={unsaved}
          readOnly={readOnly}
          description={t('scenarios-unsaved-count', { count })}
        />
      </Box>
    </Box>
  );
}

type Props = {
  /** The query only runs while the panel is open. */
  open: boolean;
  onClose: () => void;
};

/**
 * The Scenarios side panel of the node graph view: the model's scenarios with
 * their role, state and main figures. Clicking one opens its details on top of the list. The
 * visitor's own custom scenario lives in the session rather than in the model,
 * so it is not a row here: its changes
 * are shown on the row of the scenario they were made on, as unsaved changes to it.
 */
export default function ScenariosPanel({ open, onClose }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const readOnly = useIsEditorReadOnly();
  const selected = useReactiveVar(scenarioPanelVar).selected;
  const { data, loading, error } = useQuery(GET_EDITOR_SCENARIOS, {
    fetchPolicy: 'cache-and-network',
    context: editorContext,
    skip: !open,
  });
  const scenarios = (data?.instance.model.scenarios ?? []).filter(
    (scenario) => scenario.kind !== ScenarioKind.Custom
  );
  const session = sessionScenario(data?.instance.model.activeScenario);

  return (
    <Box
      component="section"
      aria-labelledby="scenarios-panel-title"
      sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
        }}
      >
        <Typography
          id="scenarios-panel-title"
          variant="h6"
          component="h2"
          sx={{ fontSize: 16, fontWeight: 600 }}
        >
          {t('scenarios-title')}
        </Typography>
        <IconButton size="small" onClick={onClose} aria-label={t('common-close')}>
          <X size={20} />
        </IconButton>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {loading && scenarios.length === 0 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress />
          </Box>
        )}
        {error && (
          <Typography color="error" sx={{ px: 2, py: 2 }}>
            {t('scenarios-failed-to-load', { error: error.message })}
          </Typography>
        )}
        {!loading && !error && scenarios.length === 0 && (
          <Typography sx={{ color: 'text.secondary', px: 2, py: 2 }}>
            {t('scenarios-none')}
          </Typography>
        )}
        {scenarios.length > 0 && (
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {scenarios.map((scenario) => (
              <ScenarioRow
                key={scenario.uuid}
                scenario={scenario}
                session={session?.baseUuid === scenario.uuid ? session : null}
                selected={scenario.uuid === selected}
                readOnly={readOnly}
                open={open}
              />
            ))}
          </Box>
        )}
      </Box>
      {!readOnly && (
        <Box sx={{ px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<Plus size={16} />}
            onClick={() => selectScenario(NEW_SCENARIO)}
            sx={{ textTransform: 'none' }}
          >
            {t('scenarios-add')}
          </Button>
        </Box>
      )}
    </Box>
  );
}
