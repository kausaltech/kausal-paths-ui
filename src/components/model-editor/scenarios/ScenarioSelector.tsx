import { useId, useRef } from 'react';

import {
  Box,
  CircularProgress,
  Collapse,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
} from '@mui/material';

import { useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp, Pencil, Plus } from 'react-bootstrap-icons';

import type { EditorScenarioFieldsFragment } from '@/common/__generated__/graphql';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import { ACTIVE_SCENARIO, NEW_SCENARIO, scenarioPanelVar, showScenarioPanel } from './state';
import { useGraphScenario } from './useGraphScenario';
import { useLeaveScenarioGuard } from './useLeaveScenarioGuard';
import { unsavedCount, useUnsavedActions } from './useSaveSessionScenario';

type Scenario = EditorScenarioFieldsFragment;

/**
 * The scenario the editor's computations run under, as a row in the main nav. The scenario is session-level state shared with the public UI
 * (selections and action toggles there change it), so without this the
 * editor's numbers can silently reflect a scenario picked elsewhere.
 *
 * The row expands a list of the model's scenarios inside the nav. Choosing one
 * activates it, so the graph is computed from it, and collapses the list. Its
 * edit button does the same and also opens it in the panel under the nav, which
 * only edits the active scenario. With unsaved changes it is named "Baseline (modified)".
 */
export default function ScenarioSelector({
  expanded,
  onExpandedChange,
}: {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const t = useTranslations('model-editor');
  const previewOnly = useIsEditorReadOnly();
  const panelOpen = useReactiveVar(scenarioPanelVar) !== null;
  const { scenarios, graphScenario, unsaved, loading, error } = useGraphScenario({
    keepFresh: true,
  });
  const { activate } = useUnsavedActions();
  const { leave, busy, element: guard } = useLeaveScenarioGuard(unsaved, !previewOnly);
  const toggleRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const count = unsaved ? unsavedCount(unsaved) : 0;

  // Stay silent until the first answer, so that the button does not flash on load.
  if (!graphScenario && scenarios.length === 0 && !error) return null;

  const modified = (scenario: Scenario) =>
    scenario === graphScenario && count > 0
      ? t('scenarios-session-modified-name', { name: scenario.name })
      : scenario.name;

  const collapse = () => {
    // The focused row is about to be hidden, which would drop keyboard focus.
    toggleRef.current?.focus();
    onExpandedChange(false);
  };

  const choose = (scenario: Scenario, edit: boolean) => {
    // A panel that is already open follows the choice instead of closing.
    const showPanel = edit || panelOpen;
    collapse();
    if (scenario === graphScenario) {
      if (showPanel) showScenarioPanel(ACTIVE_SCENARIO);
      return;
    }
    leave(async () => {
      await activate(scenario.id);
      if (showPanel) showScenarioPanel(ACTIVE_SCENARIO);
    });
  };

  const add = () => {
    collapse();
    // The new scenario is activated when it is created, so what is unsaved is dealt with first.
    leave(() => {
      showScenarioPanel(NEW_SCENARIO);
      return Promise.resolve();
    });
  };

  return (
    <Box
      onKeyDown={(e) => {
        // Not for Escape in the guard's dialog, whose React events bubble here.
        if (e.key === 'Escape' && expanded && e.currentTarget.contains(e.target as Node)) {
          collapse();
        }
      }}
    >
      <Divider />
      {/* `describeChild` keeps the row's text as the button's accessible name. */}
      <Tooltip title={t('editor-active-scenario')} placement="right" arrow describeChild>
        <ListItemButton
          ref={toggleRef}
          dense
          // Not `disabled` while a switch runs: a disabled button would silence the tooltip.
          onClick={() => {
            if (!busy) onExpandedChange(!expanded);
          }}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-busy={busy}
          selected={panelOpen && !expanded}
          sx={{
            px: 1.5,
            py: 0.75,
            gap: 0.75,
            color: 'text.secondary',
            // While open, the same colours as the list it opens.
            ...(expanded && {
              backgroundColor: 'grey.100',
              '&:hover, &.Mui-focusVisible': { backgroundColor: 'grey.200' },
            }),
          }}
        >
          {/* The open list marks the active scenario, so the row does not name it too. */}
          {graphScenario && !expanded && (
            <Typography component="span" sx={{ flexShrink: 0, fontSize: 12 }}>
              {t('scenarios-selector-label')}
            </Typography>
          )}
          <Typography
            noWrap
            sx={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 500, color: 'text.primary' }}
          >
            {graphScenario && !expanded ? modified(graphScenario) : t('scenarios-title')}
          </Typography>
          {busy ? (
            <CircularProgress size={12} thickness={5} color="inherit" sx={{ flexShrink: 0 }} />
          ) : expanded ? (
            <ChevronUp size={12} style={{ flexShrink: 0 }} />
          ) : (
            <ChevronDown size={12} style={{ flexShrink: 0 }} />
          )}
        </ListItemButton>
      </Tooltip>
      <Collapse
        in={expanded}
        id={listId}
        sx={{
          backgroundColor: 'grey.100',
          // The theme's hover colour is this background, so go one step darker.
          // The active scenario's row has the same colour.
          '& .MuiListItemButton-root:hover, & .MuiListItemButton-root.Mui-selected': {
            backgroundColor: 'grey.200',
          },
        }}
      >
        <Divider />
        <List
          dense
          aria-label={t('scenarios-title')}
          sx={{ py: 0, maxHeight: 'min(320px, 40dvh)', overflow: 'auto' }}
        >
          {loading && scenarios.length === 0 && (
            <ListItem>
              <CircularProgress size={16} aria-label={t('common-loading')} />
            </ListItem>
          )}
          {error && scenarios.length === 0 && (
            <ListItem sx={{ fontSize: 12, color: 'error.main' }}>
              {t('scenarios-failed-to-load', { error: error.message })}
            </ListItem>
          )}
          {scenarios.map((scenario) => {
            const onGraph = scenario === graphScenario;
            return (
              <ListItem
                key={scenario.uuid}
                disablePadding
                secondaryAction={
                  <Tooltip title={t('common-edit')} arrow>
                    <IconButton
                      size="small"
                      onClick={() => choose(scenario, true)}
                      aria-label={`${t('common-edit')}: ${scenario.name}`}
                    >
                      <Pencil size={12} />
                    </IconButton>
                  </Tooltip>
                }
                sx={{ '& .MuiListItemSecondaryAction-root': { right: 8 } }}
              >
                <ListItemButton
                  selected={onGraph}
                  aria-current={onGraph ? 'true' : undefined}
                  onClick={() => choose(scenario, false)}
                  sx={{
                    px: 1.5,
                    py: 0.75,
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 0.25,
                  }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: onGraph ? 600 : 400 }}>
                    {modified(scenario)}
                  </Typography>
                  {onGraph && count > 0 && (
                    <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                      {t('scenarios-unsaved-count', { count })}
                    </Typography>
                  )}
                </ListItemButton>
              </ListItem>
            );
          })}
        </List>
        {/* Outside the scrolling list, so that it stays in view with many scenarios. */}
        {!previewOnly && (
          <>
            <Divider />
            <ListItemButton dense onClick={add} sx={{ px: 1.5, py: 0.75 }}>
              <ListItemIcon sx={{ minWidth: 24 }}>
                <Plus size={16} />
              </ListItemIcon>
              <ListItemText slotProps={{ primary: { sx: { fontSize: 12 } } }}>
                {t('scenarios-add')}
              </ListItemText>
            </ListItemButton>
          </>
        )}
      </Collapse>
      {guard}
    </Box>
  );
}
