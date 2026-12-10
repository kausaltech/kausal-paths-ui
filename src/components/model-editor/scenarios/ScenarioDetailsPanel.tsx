import { type ReactNode, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Drawer,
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

import { useMutation, useQuery, useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { X } from 'react-bootstrap-icons';

import {
  type EditorScenarioFieldsFragment,
  type EditorScenariosQuery,
  ScenarioKind,
} from '@/common/__generated__/graphql';
import { FieldLabel } from '../node-details/fields';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import ScenarioValuesSection, { useValueText } from './ScenarioValuesSection';
import UnsavedChangesBox from './UnsavedChangesBox';
import { ACTIVATE_SCENARIO, GET_EDITOR_SCENARIOS } from './queries';
import { CREATABLE_ROLES, type CreatableRole, roleLabelKey } from './roles';
import {
  type ScenarioPropertyDraft,
  clearDraft,
  draftOf,
  isNewScenario,
  scenarioDraftsVar,
  scenarioNoticeVar,
  selectScenario,
  setDraftProperty,
  unsavedSourceOf,
} from './state';
import {
  type SessionScenario,
  type UnsavedChanges,
  unsavedCount,
  useUnsavedActions,
} from './useSaveSessionScenario';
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
  open,
  onClose,
}: {
  scenario: Scenario;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { deleteScenario } = useScenarioMutations();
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
      .then(() => {
        clearDraft(scenario.uuid);
        selectScenario(null);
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
 * View and edit a scenario the model already has.
 *
 * Nothing is stored as it is edited. Every edit, to a property or a value,
 * becomes an unsaved change, tinted in place; "Save" writes them all.
 */
function ExistingScenario({
  scenario,
  session,
  pending,
  onClose,
}: {
  scenario: Scenario;
  /** The session's unsaved changes, when they were made on this scenario. */
  session: SessionScenario | null;
  /** Unsaved changes on the scenario the graph shows now, when that is another scenario. */
  pending: UnsavedChanges | null;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const previewOnly = useIsEditorReadOnly();
  const { createScenario } = useScenarioMutations();
  const [activate, { loading: activating }] = useMutation(ACTIVATE_SCENARIO, {
    refetchQueries: 'active',
    awaitRefetchQueries: true,
  });
  const [error, setError] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const notice = useReactiveVar(scenarioNoticeVar);
  const draft = draftOf(useReactiveVar(scenarioDraftsVar), scenario.uuid);
  const unsaved: UnsavedChanges = { scenario, draft, session };
  const count = unsavedCount(unsaved);
  const valueText = useValueText();

  const roleKey = roleLabelKey(scenario.kind);
  // With the session's changes on it, this scenario is still what the graph is computed from.
  const onGraph = scenario.isActive || session !== null;
  // Only the scenario on the graph is edited: its unsaved changes are what the
  // graph shows, and the session holds them for one scenario at a time.
  const readOnly = previewOnly || !onGraph;
  const { save: savePending, discard: discardPending } = useUnsavedActions();
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [switching, setSwitching] = useState(false);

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

  const duplicate = () => {
    setDuplicating(true);
    setError(null);
    createScenario({
      id: crypto.randomUUID(),
      name: t('scenarios-copy-name', { name: scenario.name }),
      description: scenario.description || undefined,
      isSelectable: scenario.isSelectable,
      copyFrom: scenario.uuid,
    })
      .then(({ uuid }) => selectScenario(uuid))
      .catch((err: unknown) => setError(errorMessage(err, t('scenarios-create-failed'))))
      .finally(() => setDuplicating(false));
  };

  /** Make this the scenario on the graph, after dealing with unsaved changes on the current one. */
  const activateNow = (before?: () => Promise<unknown>) => {
    setError(null);
    setSwitching(true);
    (before ? before() : Promise.resolve())
      .then(() => activate({ variables: { id: scenario.id } }))
      .catch((err: unknown) => setError(errorMessage(err, t('scenarios-activate-failed'))))
      .finally(() => {
        setSwitching(false);
        setConfirmActivate(false);
      });
  };
  const pendingCount = pending ? unsavedCount(pending) : 0;
  const requestActivate = () => {
    // Activating would leave those changes behind: the next edit clears them.
    if (pending && pendingCount > 0) setConfirmActivate(true);
    else activateNow();
  };

  return (
    <>
      <PanelHeader
        title={
          count > 0 ? t('scenarios-session-modified-name', { name: scenario.name }) : scenario.name
        }
        onClose={onClose}
        chips={
          <>
            {roleKey && <Chip label={t(roleKey)} size="small" variant="outlined" />}
            {onGraph && <Chip label={t('scenarios-active')} size="small" color="primary" />}
          </>
        }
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
        {!onGraph && !previewOnly && (
          <Alert
            severity="info"
            action={
              <Button
                size="small"
                color="inherit"
                onClick={requestActivate}
                disabled={activating || switching}
                sx={buttonSx}
              >
                {t('scenarios-activate')}
              </Button>
            }
          >
            {t('scenarios-activate-to-edit')}
          </Alert>
        )}
        <SectionTitle>{t('scenarios-properties')}</SectionTitle>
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
            onChange={(e) => setProperty('description', e.target.value, scenario.description ?? '')}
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
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Chip
              label={roleKey ? t(roleKey) : t('scenarios-role-none')}
              size="small"
              variant="outlined"
            />
            <Typography variant="body2" sx={{ fontSize: 11, color: 'text.secondary' }}>
              {t('scenarios-role-fixed-hint')}
            </Typography>
          </Box>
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
                    setProperty('allActionsEnabled', e.target.checked, scenario.allActionsEnabled)
                  }
                />
              }
              label={t('scenarios-actions-on-by-default')}
              slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
              sx={{ m: 0 }}
            />
            <Typography variant="body2" sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
              {t('scenarios-actions-on-by-default-desc')}
            </Typography>
          </PropertyField>
        )}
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
          readOnly={previewOnly}
          description={t('scenarios-unsaved-count', { count })}
        />
      </Box>
      <PanelFooter>
        {!previewOnly && (
          <Button
            variant="outlined"
            size="small"
            onClick={duplicate}
            disabled={duplicating}
            sx={buttonSx}
          >
            {t('common-duplicate')}
          </Button>
        )}
        <Button
          variant="outlined"
          size="small"
          onClick={requestActivate}
          disabled={onGraph || activating || switching}
          sx={buttonSx}
        >
          {t('scenarios-activate')}
        </Button>
        {!previewOnly && !scenario.isDefault && (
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
      {pending && (
        <Dialog
          open={confirmActivate}
          onClose={switching ? undefined : () => setConfirmActivate(false)}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle>
            {t('scenarios-activate-unsaved-title', { name: pending.scenario.name })}
          </DialogTitle>
          <DialogContent>
            <DialogContentText sx={{ fontSize: 14 }}>
              {t('scenarios-activate-unsaved-body', {
                count: pendingCount,
                name: pending.scenario.name,
                target: scenario.name,
              })}
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirmActivate(false)} disabled={switching} sx={buttonSx}>
              {t('common-cancel')}
            </Button>
            <Button
              onClick={() => activateNow(() => discardPending(pending))}
              disabled={switching}
              sx={buttonSx}
            >
              {t('scenarios-activate-discard')}
            </Button>
            {!previewOnly && (
              <Button
                onClick={() => activateNow(() => savePending(pending))}
                variant="contained"
                disabled={switching}
                sx={buttonSx}
              >
                {t('scenarios-activate-save')}
              </Button>
            )}
          </DialogActions>
        </Dialog>
      )}
      <DeleteScenarioDialog
        scenario={scenario}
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
 */
function NewScenario({
  scenarios,
  source,
  onClose,
}: {
  scenarios: readonly Scenario[];
  /** The scenario "Save as…" was chosen on, with its unsaved changes; null for a plain new scenario. */
  source: UnsavedChanges | null;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { createScenario } = useScenarioMutations();
  const [name, setName] = useState(t('scenarios-new-name'));
  const [description, setDescription] = useState('');
  const [isSelectable, setIsSelectable] = useState(true);
  const [role, setRole] = useState<CreatableRole | typeof NO_ROLE>(NO_ROLE);
  const { saveAsNew } = useUnsavedActions();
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
    const created =
      copyFrom === UNSAVED_SOURCE && source
        ? saveAsNew(input, source).then(({ uuid, notStored }) => {
            if (notStored.length > 0) {
              scenarioNoticeVar({
                uuid,
                message: t('scenarios-session-partial', { parameters: notStored.join(', ') }),
              });
            }
            return uuid;
          })
        : createScenario({
            ...input,
            copyFrom: copyFrom === EMPTY_SOURCE ? undefined : copyFrom,
          }).then(({ uuid }) => uuid);
    created
      .then((uuid) => selectScenario(uuid))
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

type ActiveScenario = EditorScenariosQuery['instance']['model']['activeScenario'];

/** The session's own changes on top of a scenario: the custom scenario, with a known base. */
export function sessionScenario(active: ActiveScenario | undefined): SessionScenario | null {
  // The session can be left on its custom scenario with no changes: it then
  // computes exactly what its base does, and `parameterIds` is empty.
  if (active?.kind !== ScenarioKind.Custom || !active.baseScenario) return null;
  return {
    baseId: active.baseScenario.id,
    baseUuid: active.baseScenario.uuid,
    baseName: active.baseScenario.name,
    parameterIds: active.customizedParameters,
  };
}

type Props = {
  /** UUID of the scenario to show, `NEW_SCENARIO` for an unsaved one, or null when closed. */
  selected: string | null;
  onClose: () => void;
  width: number;
};

/**
 * The scenario details drawer, which opens on top of the Scenarios panel: the
 * properties of one scenario, or of a new one that is not created yet.
 */
export default function ScenarioDetailsPanel({ selected, onClose, width }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const readOnly = useIsEditorReadOnly();
  const open = selected !== null;
  // Served from the cache the list panel keeps current.
  const { data, loading } = useQuery(GET_EDITOR_SCENARIOS, {
    context: editorContext,
    skip: !open,
  });
  const scenarios = (data?.instance.model.scenarios ?? []).filter(
    (scenario) => scenario.kind !== ScenarioKind.Custom
  );
  const isNew = isNewScenario(selected);
  const session = sessionScenario(data?.instance.model.activeScenario);
  const drafts = useReactiveVar(scenarioDraftsVar);
  // The scenario the graph is computed from, with whatever is unsaved on it.
  const graphScenario = scenarios.find((item) =>
    session ? item.uuid === session.baseUuid : item.isActive
  );
  const onGraphUnsaved: UnsavedChanges | null = graphScenario
    ? { scenario: graphScenario, draft: draftOf(drafts, graphScenario.uuid), session }
    : null;
  const sourceScenario = scenarios.find((item) => item.uuid === unsavedSourceOf(selected));
  const source: UnsavedChanges | null = sourceScenario
    ? {
        scenario: sourceScenario,
        draft: draftOf(drafts, sourceScenario.uuid),
        session: session?.baseUuid === sourceScenario.uuid ? session : null,
      }
    : null;
  const scenario = isNew ? null : (scenarios.find((item) => item.uuid === selected) ?? null);

  let content: ReactNode = null;
  if (isNew && !readOnly) {
    content = (
      <NewScenario
        // Keyed so that "Start from" follows the way the panel was opened.
        key={selected}
        scenarios={scenarios}
        source={source}
        onClose={onClose}
      />
    );
  } else if (scenario) {
    // Keyed so that the fields' local drafts start from the scenario shown.
    content = (
      <ExistingScenario
        key={scenario.uuid}
        scenario={scenario}
        session={session?.baseUuid === scenario.uuid ? session : null}
        pending={
          onGraphUnsaved && onGraphUnsaved.scenario.uuid !== scenario.uuid ? onGraphUnsaved : null
        }
        onClose={onClose}
      />
    );
  } else if (open && !loading) {
    content = (
      <>
        <PanelHeader title={t('scenarios-title')} onClose={onClose} />
        <PanelBody>
          <Typography sx={{ color: 'text.secondary' }}>{t('scenarios-not-found')}</Typography>
        </PanelBody>
      </>
    );
  }

  return (
    <Drawer
      variant="persistent"
      anchor="right"
      open={open}
      slotProps={{
        paper: {
          component: 'section',
          'aria-labelledby': 'scenario-details-title',
          sx: {
            width,
            maxWidth: '100vw',
            boxShadow: 14,
            zIndex: (theme) => theme.zIndex.drawer + 1,
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {content}
    </Drawer>
  );
}
