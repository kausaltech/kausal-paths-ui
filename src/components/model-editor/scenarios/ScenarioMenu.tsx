import { useState } from 'react';

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from '@mui/material';

import { useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Plus, Signpost2 } from 'react-bootstrap-icons';

import type { EditorScenarioFieldsFragment } from '@/common/__generated__/graphql';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import { roleLabelKey } from './roles';
import { ACTIVE_SCENARIO, NEW_SCENARIO, scenarioPanelVar, showScenarioPanel } from './state';
import { useGraphScenario } from './useGraphScenario';
import { useLeaveScenarioGuard } from './useLeaveScenarioGuard';
import { unsavedCount, useUnsavedActions } from './useSaveSessionScenario';

type Scenario = EditorScenarioFieldsFragment;

/**
 * The scenario the editor's computations run under, as a button in the main
 * nav. The scenario is session-level state shared with the public UI
 * (selections and action toggles there change it), so without this the
 * editor's numbers can silently reflect a scenario picked elsewhere.
 *
 * The button opens the model's scenarios as a menu. Choosing one activates
 * it, so the graph is computed from it, and opens it in the scenario panel
 * under the nav. With unsaved changes it is named "Baseline (modified)".
 */
export default function ScenarioMenu() {
  const t = useTranslations('model-editor');
  const previewOnly = useIsEditorReadOnly();
  const panelOpen = useReactiveVar(scenarioPanelVar) !== null;
  const { scenarios, graphScenario, unsaved, loading, error } = useGraphScenario({
    keepFresh: true,
  });
  const { activate } = useUnsavedActions();
  const { leave, busy, element: guard } = useLeaveScenarioGuard(unsaved, !previewOnly);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const count = unsaved ? unsavedCount(unsaved) : 0;

  // Stay silent until the first answer, so that the button does not flash on load.
  if (!graphScenario && scenarios.length === 0 && !error) return null;

  const modified = (scenario: Scenario) =>
    scenario === graphScenario && count > 0
      ? t('scenarios-session-modified-name', { name: scenario.name })
      : scenario.name;

  const choose = (scenario: Scenario) => {
    setAnchor(null);
    if (scenario === graphScenario) {
      showScenarioPanel(ACTIVE_SCENARIO);
      return;
    }
    leave(async () => {
      await activate(scenario.id);
      showScenarioPanel(ACTIVE_SCENARIO);
    });
  };

  const add = () => {
    setAnchor(null);
    // The new scenario is activated when it is created, so what is unsaved is dealt with first.
    leave(() => {
      showScenarioPanel(NEW_SCENARIO);
      return Promise.resolve();
    });
  };

  return (
    <>
      {/* `describeChild` keeps the scenario name as the button's accessible name. */}
      <Tooltip title={t('editor-active-scenario')} arrow describeChild>
        <Button
          size="small"
          color="inherit"
          // Not `disabled` while a switch runs: a disabled button would silence the tooltip.
          onClick={(e) => {
            if (!busy) setAnchor(e.currentTarget);
          }}
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          aria-busy={busy}
          startIcon={
            busy ? (
              <CircularProgress size={12} thickness={5} color="inherit" />
            ) : (
              <Signpost2 size={12} style={{ flexShrink: 0 }} />
            )
          }
          endIcon={<ChevronDown size={10} />}
          sx={{
            textTransform: 'none',
            minWidth: 0,
            px: 0.75,
            py: 0.25,
            ml: -0.75,
            color: 'text.secondary',
            backgroundColor: panelOpen || anchor !== null ? 'action.selected' : undefined,
            '& .MuiButton-startIcon': { mr: 0.5 },
            '& .MuiButton-endIcon': { ml: 0.5 },
          }}
        >
          <Typography variant="caption" noWrap sx={{ fontSize: 11 }}>
            {graphScenario ? modified(graphScenario) : t('scenarios-title')}
          </Typography>
        </Button>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{
          list: { dense: true, 'aria-label': t('scenarios-title') },
          paper: { sx: { width: 344, maxWidth: 'calc(100vw - 32px)' } },
        }}
      >
        {loading && scenarios.length === 0 && (
          <MenuItem disabled>
            <CircularProgress size={16} aria-label={t('common-loading')} />
          </MenuItem>
        )}
        {error && scenarios.length === 0 && (
          <MenuItem disabled sx={{ whiteSpace: 'normal' }}>
            {t('scenarios-failed-to-load', { error: error.message })}
          </MenuItem>
        )}
        {scenarios.map((scenario) => {
          const onGraph = scenario === graphScenario;
          const roleKey = roleLabelKey(scenario.kind);
          return (
            <MenuItem
              key={scenario.uuid}
              selected={onGraph}
              onClick={() => choose(scenario)}
              sx={{ whiteSpace: 'normal', alignItems: 'flex-start' }}
            >
              <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: onGraph ? 600 : 400 }}>
                    {modified(scenario)}
                  </Typography>
                  {roleKey && <Chip label={t(roleKey)} size="small" variant="outlined" />}
                  {onGraph && <Chip label={t('scenarios-active')} size="small" color="primary" />}
                  {!scenario.isSelectable && (
                    <Chip
                      label={t('scenarios-hidden-from-visitors')}
                      size="small"
                      variant="outlined"
                      sx={{ color: 'text.secondary', borderStyle: 'dashed' }}
                    />
                  )}
                </Box>
                {onGraph && count > 0 && (
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                    {t('scenarios-unsaved-count', { count })}
                  </Typography>
                )}
              </Box>
            </MenuItem>
          );
        })}
        {!previewOnly && <Divider />}
        {!previewOnly && (
          <MenuItem onClick={add}>
            <ListItemIcon>
              <Plus size={16} />
            </ListItemIcon>
            <ListItemText slotProps={{ primary: { sx: { fontSize: 13 } } }}>
              {t('scenarios-add')}
            </ListItemText>
          </MenuItem>
        )}
      </Menu>
      {guard}
    </>
  );
}
