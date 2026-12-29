import { type ReactNode, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  IconButton,
  MenuItem,
  Select,
  Switch,
  TextField,
  type Theme,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  alpha,
} from '@mui/material';

import { useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, X } from 'react-bootstrap-icons';

import { type EditorScenarioFieldsFragment, ScenarioKind } from '@/common/__generated__/graphql';
import { FieldLabel } from '../node-details/fields';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import ScenarioValuesSection, { useValueText } from './ScenarioValuesSection';
import UnsavedChangesBox from './UnsavedChangesBox';
import { CREATABLE_ROLES, type CreatableRole, roleLabelKey } from './roles';
import {
  ACTIVE_SCENARIO,
  type ScenarioPropertyDraft,
  clearDraft,
  isNewScenario,
  scenarioNoticeVar,
  setDraftProperty,
  showScenarioPanel,
  unsavedSourceOf,
} from './state';
import { useGraphScenario } from './useGraphScenario';
import { useLeaveScenarioGuard } from './useLeaveScenarioGuard';
import { type UnsavedChanges, unsavedCount, useUnsavedActions } from './useSaveSessionScenario';
import { useScenarioMutations } from './useScenarioMutations';

type Scenario = EditorScenarioFieldsFragment;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function PanelHeader({
  title,
  chips,
  onClose,
}: {
  title: string;
  chips?: ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 1.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}
    >
      <Typography
        id="scenario-details-title"
        variant="h6"
        component="h2"
        noWrap
        sx={{ fontSize: 16, fontWeight: 600, minWidth: 0 }}
      >
        {title}
      </Typography>
      {chips}
      <IconButton
        size="small"
        onClick={onClose}
        aria-label={t('common-close')}
        sx={{ ml: 'auto', flexShrink: 0 }}
      >
        <X size={20} />
      </IconButton>
    </Box>
  );
}

function PanelBody({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        p: 2,
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      {children}
    </Box>
  );
}

function PanelFooter({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 1.5,
        borderTop: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}
    >
      {children}
    </Box>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography component="h3" sx={{ fontSize: 14, fontWeight: 600 }}>
      {children}
    </Typography>
  );
}

const buttonSx = { textTransform: 'none' } as const;

/** The tint the editor keeps for unsaved state, on a property that has an unsaved change. */
const unsavedFieldSx = {
  mx: -1,
  px: 1,
  py: 0.5,
  borderRadius: 1,
  backgroundColor: (theme: Theme) => alpha(theme.palette.warning.main, 0.16),
} as const;

/** A property field: tinted, with the stored value beside it, while it has an unsaved change. */
function PropertyField({
  changed,
  stored,
  children,
}: {
  changed: boolean;
  /** The stored value, as text. */
  stored: string;
  children: ReactNode;
}) {
  const t = useTranslations('model-editor');
  return (
    <Box sx={changed ? unsavedFieldSx : undefined}>
      {children}
      {changed && (
        <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
          {t('scenarios-unsaved-stored', { value: stored || '–' })}
        </Typography>
      )}
    </Box>
  );
}

function DeleteScenarioDialog({
  scenario,
  fallbackId,
  open,
  onClose,
}: {
  scenario: Scenario;
  /** The scenario the graph goes to once this one is gone: the default scenario. */
  fallbackId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { deleteScenario } = useScenarioMutations();
  const { activate } = useUnsavedActions();
  const [deleting, setDeleting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const close = () => {
    if (deleting) return;
    setRefusal(null);
    onClose();
  };
  const confirm = () => {
    setDeleting(true);
    setRefusal(null);
    deleteScenario(scenario.uuid)
      .then(async () => {
        clearDraft(scenario.uuid);
        // The panel only shows the scenario on the graph, and this one is gone.
        showScenarioPanel(null);
        if (fallbackId) await activate(fallbackId);
      })
      // A scenario that pages, visualizations or nodes still refer to is
      // refused; the backend's message lists them.
      .catch((err: unknown) => setRefusal(errorMessage(err, t('scenarios-delete-failed'))))
      .finally(() => setDeleting(false));
  };

  return (
    <Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
      <DialogTitle>{t('scenarios-delete-title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('scenarios-delete-body', { name: scenario.name })}</DialogContentText>
        {refusal && (
          <Alert severity="error" sx={{ mt: 2, whiteSpace: 'pre-line' }}>
            {refusal}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={deleting} sx={buttonSx}>
          {t('common-cancel')}
        </Button>
        <Button
          onClick={confirm}
          color="error"
          variant="contained"
          disabled={deleting}
          sx={buttonSx}
        >
          {deleting ? t('common-deleting') : t('common-delete')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * View and edit the scenario the graph is computed from.
 *
 * Nothing is stored as it is edited. Every edit, to a property or a value,
 * becomes an unsaved change, tinted in place; "Save" writes them all.
 */
function ExistingScenario({
  unsaved,
  fallbackId,
  onClose,
}: {
  /** The scenario, with what is unsaved on it. */
  unsaved: UnsavedChanges;
  /** See `DeleteScenarioDialog`. */
  fallbackId: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const readOnly = useIsEditorReadOnly();
  const { createScenario } = useScenarioMutations();
  const { activate } = useUnsavedActions();
  const { leave, busy: leaving, element: guard } = useLeaveScenarioGuard(unsaved, !readOnly);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const notice = useReactiveVar(scenarioNoticeVar);
  const { scenario, draft } = unsaved;
  const count = unsavedCount(unsaved);
  const valueText = useValueText();
  const roleKey = roleLabelKey(scenario.kind);

  const { properties } = draft;
  const name = properties.name ?? scenario.name;
  const description = properties.description ?? scenario.description ?? '';
  const isSelectable = properties.isSelectable ?? scenario.isSelectable;
  const allActionsEnabled = properties.allActionsEnabled ?? scenario.allActionsEnabled;
  /** Record an edit as an unsaved change; one that matches the stored value is none. */
  const setProperty = <K extends keyof ScenarioPropertyDraft>(
    key: K,
    next: NonNullable<ScenarioPropertyDraft[K]>,
    stored: NonNullable<ScenarioPropertyDraft[K]>
  ) => setDraftProperty(scenario.uuid, key, next === stored ? undefined : next);

  // The properties are closed to leave the column to the values, unless one
  // of them has an unsaved change or needs attention, until the user chooses.
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const propertiesOpen = userExpanded ?? (Object.keys(properties).length > 0 || !name.trim());

  /** Copy the stored scenario and go to the copy. */
  const duplicate = () => {
    setError(null);
    leave(async () => {
      const copy = await createScenario({
        id: crypto.randomUUID(),
        name: t('scenarios-copy-name', { name: scenario.name }),
        description: scenario.description || undefined,
        isSelectable: scenario.isSelectable,
        copyFrom: scenario.uuid,
      });
      await activate(copy.id);
    });
  };

  return (
    <>
      <PanelHeader
        title={
          count > 0 ? t('scenarios-session-modified-name', { name: scenario.name }) : scenario.name
        }
        onClose={onClose}
        chips={<Chip label={t('scenarios-active')} size="small" color="primary" />}
      />
      <PanelBody>
        {error && (
          <Alert severity="error" onClose={() => setError(null)} sx={{ whiteSpace: 'pre-line' }}>
            {error}
          </Alert>
        )}
        {notice?.uuid === scenario.uuid && (
          <Alert severity="warning" onClose={() => scenarioNoticeVar(null)}>
            {notice.message}
          </Alert>
        )}
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
          <ButtonBase
            onClick={() => setUserExpanded(!propertiesOpen)}
            aria-expanded={propertiesOpen}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              width: '100%',
              px: 1.5,
              py: 1,
              textAlign: 'left',
              borderRadius: 1,
              '&.Mui-focusVisible': { backgroundColor: 'action.focus' },
            }}
          >
            {propertiesOpen ? (
              <ChevronDown size={12} aria-hidden />
            ) : (
              <ChevronRight size={12} aria-hidden />
            )}
            <SectionTitle>{t('scenarios-properties')}</SectionTitle>
            {!propertiesOpen && (
              <Typography
                noWrap
                sx={{ fontSize: 12, color: 'text.secondary', ml: 'auto', minWidth: 0 }}
              >
                {[
                  isSelectable
                    ? t('scenarios-visible-to-visitors')
                    : t('scenarios-hidden-from-visitors'),
                  ...(roleKey ? [t(roleKey)] : []),
                ].join(' · ')}
              </Typography>
            )}
          </ButtonBase>
          <Collapse in={propertiesOpen} unmountOnExit>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, px: 1.5, pb: 1.5 }}>
              <PropertyField changed={properties.name !== undefined} stored={scenario.name}>
                <FieldLabel>{t('scenarios-name')}</FieldLabel>
                <TextField
                  value={name}
                  onChange={(e) => setProperty('name', e.target.value, scenario.name)}
                  size="small"
                  fullWidth
                  disabled={readOnly}
                  error={!name.trim()}
                  helperText={!name.trim() ? t('scenarios-name-required') : undefined}
                  slotProps={{
                    input: { sx: { fontSize: 13 } },
                    htmlInput: { 'aria-label': t('scenarios-name') },
                  }}
                />
              </PropertyField>
              <PropertyField
                changed={properties.description !== undefined}
                stored={scenario.description ?? ''}
              >
                <FieldLabel>{t('scenarios-description')}</FieldLabel>
                <TextField
                  value={description}
                  onChange={(e) =>
                    setProperty('description', e.target.value, scenario.description ?? '')
                  }
                  size="small"
                  fullWidth
                  multiline
                  minRows={3}
                  disabled={readOnly}
                  slotProps={{
                    input: { sx: { fontSize: 13 } },
                    htmlInput: { 'aria-label': t('scenarios-description') },
                  }}
                />
              </PropertyField>
              <PropertyField
                changed={properties.isSelectable !== undefined}
                stored={valueText(null, scenario.isSelectable)}
              >
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={isSelectable}
                      disabled={readOnly}
                      onChange={(e) =>
                        setProperty('isSelectable', e.target.checked, scenario.isSelectable)
                      }
                    />
                  }
                  label={t('scenarios-visible-to-visitors')}
                  slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
                  sx={{ m: 0 }}
                />
              </PropertyField>
              <Box>
                <FieldLabel>{t('scenarios-role')}</FieldLabel>
                <Chip
                  label={roleKey ? t(roleKey) : t('scenarios-role-none')}
                  size="small"
                  variant="outlined"
                />
                <Typography variant="body2" sx={{ fontSize: 11, color: 'text.secondary', mt: 0.5 }}>
                  {t('scenarios-role-fixed-hint')}
                </Typography>
              </Box>
              {/* The default scenario's actions take their own declared state; the backend refuses the flag there. */}
              {!scenario.isDefault && (
                <PropertyField
                  changed={properties.allActionsEnabled !== undefined}
                  stored={valueText(null, scenario.allActionsEnabled)}
                >
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={allActionsEnabled}
                        disabled={readOnly}
                        onChange={(e) =>
                          setProperty(
                            'allActionsEnabled',
                            e.target.checked,
                            scenario.allActionsEnabled
                          )
                        }
                      />
                    }
                    label={t('scenarios-actions-on-by-default')}
                    slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
                    sx={{ m: 0 }}
                  />
                  <Typography
                    variant="body2"
                    sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}
                  >
                    {t('scenarios-actions-on-by-default-desc')}
                  </Typography>
                </PropertyField>
              )}
            </Box>
          </Collapse>
        </Box>
        <ScenarioValuesSection unsaved={unsaved} readOnly={readOnly} onError={setError} />
      </PanelBody>
      {/* Kept in view above the footer, so that Save is at hand wherever the edit was made. */}
      <Box
        sx={{
          px: 2,
          py: 1,
          borderTop: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
          '&:empty': { display: 'none' },
        }}
      >
        <UnsavedChangesBox
          unsaved={unsaved}
          readOnly={readOnly}
          description={t('scenarios-unsaved-count', { count })}
        />
      </Box>
      {!readOnly && (
        <PanelFooter>
          <Button
            variant="outlined"
            size="small"
            onClick={duplicate}
            disabled={leaving}
            sx={buttonSx}
          >
            {t('common-duplicate')}
          </Button>
          {!scenario.isDefault && (
            <Button
              variant="outlined"
              size="small"
              color="error"
              onClick={() => setDeleteOpen(true)}
              sx={{ ...buttonSx, ml: 'auto' }}
            >
              {t('common-delete')}
            </Button>
          )}
        </PanelFooter>
      )}
      {guard}
      <DeleteScenarioDialog
        scenario={scenario}
        fallbackId={fallbackId}
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}

const NO_ROLE = 'none';
const EMPTY_SOURCE = '';
/** "Start from" value for a scenario together with its unsaved changes. */
const UNSAVED_SOURCE = 'unsaved';

/**
 * A scenario that does not exist yet. Nothing is stored until Create: every
 * create is an entry in the model's change log, and the only undo is delete.
 * Once created it becomes the scenario on the graph, which the panel then shows.
 */
function NewScenario({
  scenarios,
  source,
  onClose,
}: {
  scenarios: readonly Scenario[];
  /**
   * The scenario "Save as…" was chosen on, with its unsaved changes; null for a
   * plain new scenario, which is only offered when nothing is unsaved.
   */
  source: UnsavedChanges | null;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { createScenario } = useScenarioMutations();
  const [name, setName] = useState(t('scenarios-new-name'));
  const [description, setDescription] = useState('');
  const [isSelectable, setIsSelectable] = useState(true);
  const [role, setRole] = useState<CreatableRole | typeof NO_ROLE>(NO_ROLE);
  const { saveAsNew, activate, discardAndActivate } = useUnsavedActions();
  const [copyFrom, setCopyFrom] = useState(source ? UNSAVED_SOURCE : EMPTY_SOURCE);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A role is held by at most one scenario.
  const takenRoles = new Set(scenarios.map((scenario) => scenario.kind));
  const anyRoleTaken = CREATABLE_ROLES.some((kind) => takenRoles.has(kind));
  const trimmedName = name.trim();

  const create = () => {
    if (!trimmedName || creating) return;
    setCreating(true);
    setError(null);
    const input = {
      name: trimmedName,
      description: description.trim() || undefined,
      isSelectable,
      kind: role === NO_ROLE ? undefined : role,
    };
    // "Save as…": the changes go into the new scenario, and the one they were
    // made on is left as stored.
    const created = source
      ? saveAsNew(input, source).then(async ({ uuid, id, notStored }) => {
          if (notStored.length > 0) {
            scenarioNoticeVar({
              uuid,
              message: t('scenarios-session-partial', { parameters: notStored.join(', ') }),
            });
          }
          await discardAndActivate(source, id);
        })
      : createScenario({
          ...input,
          copyFrom: copyFrom === EMPTY_SOURCE ? undefined : copyFrom,
        }).then(({ id }) => activate(id));
    created
      .then(() => showScenarioPanel(ACTIVE_SCENARIO))
      .catch((err: unknown) => {
        setError(errorMessage(err, t('scenarios-create-failed')));
        setCreating(false);
      });
  };

  return (
    <>
      <PanelHeader
        title={t('scenarios-new-title')}
        onClose={onClose}
        chips={
          <Chip
            label={t('scenarios-not-saved')}
            size="small"
            variant="outlined"
            sx={{ color: 'text.secondary', borderStyle: 'dashed' }}
          />
        }
      />
      <PanelBody>
        {error && (
          <Alert severity="error" onClose={() => setError(null)} sx={{ whiteSpace: 'pre-line' }}>
            {error}
          </Alert>
        )}
        <SectionTitle>{t('scenarios-properties')}</SectionTitle>
        <Box>
          <FieldLabel>{t('scenarios-name')}</FieldLabel>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            size="small"
            fullWidth
            required
            autoFocus
            error={!trimmedName}
            helperText={!trimmedName ? t('scenarios-name-required') : undefined}
            onFocus={(e) => e.target.select()}
            slotProps={{
              input: { sx: { fontSize: 13 } },
              htmlInput: { 'aria-label': t('scenarios-name') },
            }}
          />
        </Box>
        <Box>
          <FieldLabel>{t('scenarios-description')}</FieldLabel>
          <TextField
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            size="small"
            fullWidth
            multiline
            minRows={3}
            slotProps={{
              input: { sx: { fontSize: 13 } },
              htmlInput: { 'aria-label': t('scenarios-description') },
            }}
          />
        </Box>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={isSelectable}
              onChange={(e) => setIsSelectable(e.target.checked)}
            />
          }
          label={t('scenarios-visible-to-visitors')}
          slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
          sx={{ m: 0 }}
        />
        <Box>
          <FieldLabel>{t('scenarios-role')}</FieldLabel>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={role}
            aria-label={t('scenarios-role')}
            onChange={(_, next: CreatableRole | typeof NO_ROLE | null) => {
              // Clicking the selected option would clear the group; keep it selected.
              if (next !== null) setRole(next);
            }}
          >
            <ToggleButton value={NO_ROLE} sx={{ ...buttonSx, fontSize: 12, py: 0.25 }}>
              {t('scenarios-role-none')}
            </ToggleButton>
            {CREATABLE_ROLES.map((kind) => (
              <ToggleButton
                key={kind}
                value={kind}
                disabled={takenRoles.has(kind)}
                sx={{ ...buttonSx, fontSize: 12, py: 0.25 }}
              >
                {t(
                  kind === ScenarioKind.Baseline
                    ? 'scenarios-role-baseline'
                    : 'scenarios-role-progress-tracking'
                )}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {anyRoleTaken && <FormHelperText>{t('scenarios-roles-taken-hint')}</FormHelperText>}
        </Box>
        <FormControl size="small" fullWidth>
          <FieldLabel>{t('scenarios-start-from')}</FieldLabel>
          <Select
            value={copyFrom}
            displayEmpty
            // "Save as…" is about this scenario and its changes.
            disabled={source !== null}
            onChange={(e) => setCopyFrom(e.target.value)}
            inputProps={{ 'aria-label': t('scenarios-start-from') }}
            sx={{ fontSize: 13 }}
          >
            <MenuItem value={EMPTY_SOURCE} sx={{ fontSize: 13 }}>
              {t('scenarios-start-from-empty')}
            </MenuItem>
            {source && (
              <MenuItem value={UNSAVED_SOURCE} sx={{ fontSize: 13 }}>
                {t('scenarios-start-from-session', { name: source.scenario.name })}
              </MenuItem>
            )}
            {scenarios.map((scenario) => (
              <MenuItem key={scenario.uuid} value={scenario.uuid} sx={{ fontSize: 13 }}>
                {t('scenarios-start-from-copy', { name: scenario.name })}
              </MenuItem>
            ))}
          </Select>
          <FormHelperText sx={{ mx: 0 }}>{t('scenarios-start-from-hint')}</FormHelperText>
        </FormControl>
      </PanelBody>
      <PanelFooter>
        <Button size="small" onClick={onClose} disabled={creating} sx={{ ...buttonSx, ml: 'auto' }}>
          {t('common-cancel')}
        </Button>
        <Button
          variant="contained"
          size="small"
          onClick={create}
          disabled={!trimmedName || creating}
          sx={buttonSx}
        >
          {creating ? t('common-creating') : t('common-create')}
        </Button>
      </PanelFooter>
    </>
  );
}

type Props = {
  /** What to show: a `scenarioPanelVar` value. */
  view: string;
  onClose: () => void;
};

/**
 * The scenario panel, shown under the main nav: the scenario the graph is
 * computed from, with its properties, actions and parameter values, or the
 * form for a new scenario. It is only ever about the active scenario, which
 * leaves the right side of the graph to a node's results while values change.
 */
export default function ScenarioDetailsPanel({ view, onClose }: Props) {
  const t = useTranslations('model-editor');
  const readOnly = useIsEditorReadOnly();
  const { scenarios, unsaved, loading } = useGraphScenario();
  const isNew = isNewScenario(view);
  // "Save as…" is for the scenario on the graph; if that has changed since, it is a plain new one.
  const source = unsaved && unsavedSourceOf(view) === unsaved.scenario.uuid ? unsaved : null;

  if (isNew && !readOnly) {
    return (
      <NewScenario
        // Keyed so that "Start from" follows the way the form was opened.
        key={view}
        scenarios={scenarios}
        source={source}
        // Cancelling "Save as…" goes back to the scenario it was chosen on.
        onClose={source ? () => showScenarioPanel(ACTIVE_SCENARIO) : onClose}
      />
    );
  }
  if (unsaved) {
    return (
      <ExistingScenario
        // Keyed so that the panel's own state starts from the scenario shown.
        key={unsaved.scenario.uuid}
        unsaved={unsaved}
        fallbackId={scenarios.find((scenario) => scenario.isDefault)?.id ?? null}
        onClose={onClose}
      />
    );
  }
  return (
    <>
      <PanelHeader title={t('scenarios-title')} onClose={onClose} />
      <PanelBody>
        {!loading && (
          <Typography sx={{ color: 'text.secondary' }}>{t('scenarios-not-found')}</Typography>
        )}
      </PanelBody>
    </>
  );
}
