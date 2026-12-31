import { type ReactNode, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Typography,
} from '@mui/material';

import { skipToken, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';

import { ScenarioKind } from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { useValueText } from './ScenarioValuesSection';
import { GET_SCENARIO_VALUES, GET_SESSION_VALUES } from './queries';
import { newFromUnsaved, showScenarioPanel } from './state';
import {
  type UnsavedChanges,
  sessionOnlyIds,
  unsavedCount,
  useUnsavedActions,
} from './useSaveSessionScenario';
import {
  ENABLED,
  type ModelValues,
  type Parameter,
  type Value,
  effectiveValues,
  enabledParameterId,
  parameterName,
} from './values';

const buttonSx = { textTransform: 'none' } as const;

type Change = { id: string; label: string; text: string };

/** A name to read each parameter by, and the parameter itself for formatting its values. */
function describeParameters(
  model: ModelValues & { actions: readonly { id: string; name: string }[] }
): Map<string, { label: string; param: Parameter | null }> {
  const known = new Map<string, { label: string; param: Parameter | null }>();
  for (const param of model.parameters) {
    known.set(param.id, { label: parameterName(param), param });
  }
  for (const action of model.actions) {
    known.set(enabledParameterId(action), { label: action.name, param: null });
    for (const param of action.parameters) {
      if (param.nodeRelativeId === ENABLED) continue;
      known.set(param.id, {
        label: `${action.name}: ${parameterName(param)}`,
        param,
      });
    }
  }
  return known;
}

/**
 * Confirms storing a scenario's unsaved changes. The scenario is shared:
 * visitors see the result after the next publish, so what is about to be
 * written is listed first.
 */
function SaveChangesDialog({
  unsaved,
  open,
  saving,
  onCancel,
  onConfirm,
}: {
  unsaved: UnsavedChanges;
  open: boolean;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const valueText = useValueText();
  const { scenario, draft } = unsaved;
  const sessionIds = sessionOnlyIds(unsaved);
  const hasValues = sessionIds.length > 0 || Object.keys(draft.values).length > 0;
  const changesResults = hasValues || draft.properties.allActionsEnabled !== undefined;
  // Uncached for the reason given at the queries.
  const stored = useQuery(
    GET_SCENARIO_VALUES,
    open && hasValues
      ? { variables: { scenario: scenario.id }, context: editorContext, fetchPolicy: 'no-cache' }
      : skipToken
  );
  const session = useQuery(
    GET_SESSION_VALUES,
    open && sessionIds.length > 0 ? { context: editorContext, fetchPolicy: 'no-cache' } : skipToken
  );
  const failed = Boolean(stored.error && !stored.data) || Boolean(session.error && !session.data);
  const ready =
    !hasValues || (stored.data !== undefined && (sessionIds.length === 0 || session.data));

  const changes: Change[] = [];
  if (ready) {
    const { properties } = draft;
    const onOff = (value: boolean) => valueText(null, value);
    if (properties.name !== undefined) {
      changes.push({ id: 'name', label: t('scenarios-name'), text: properties.name });
    }
    if (properties.description !== undefined) {
      changes.push({
        id: 'description',
        label: t('scenarios-description'),
        text: properties.description || '–',
      });
    }
    if (properties.isSelectable !== undefined) {
      changes.push({
        id: 'isSelectable',
        label: t('scenarios-visible-to-visitors'),
        text: onOff(properties.isSelectable),
      });
    }
    if (properties.allActionsEnabled !== undefined) {
      changes.push({
        id: 'allActionsEnabled',
        label: t('scenarios-actions-on-by-default'),
        text: onOff(properties.allActionsEnabled),
      });
    }
    const known: ReturnType<typeof describeParameters> = stored.data
      ? describeParameters(stored.data.instance.model)
      : new Map<string, { label: string; param: Parameter | null }>();
    const sessionValues: ReturnType<typeof effectiveValues> = session.data
      ? effectiveValues(session.data.instance.model)
      : new Map<string, Value | null>();
    // A change the model no longer lists is still shown, by its id, so that
    // the list matches the count.
    const describe = (id: string) => known.get(id) ?? { label: id, param: null };
    for (const id of sessionIds) {
      const { label, param } = describe(id);
      changes.push({ id, label, text: valueText(param, sessionValues.get(id) ?? null) });
    }
    for (const [id, change] of Object.entries(draft.values)) {
      const { label, param } = describe(id);
      changes.push({
        id,
        label,
        text: 'value' in change ? valueText(param, change.value) : t('scenarios-unsaved-reset'),
      });
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onCancel} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: 14 }}>
        {t('scenarios-session-save-title', { name: scenario.name })}
      </DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ fontSize: 13 }}>
          {t('scenarios-session-save-body')}
        </DialogContentText>
        {/* Only for changes that reach the numbers, not for a new name or description. */}
        {scenario.kind === ScenarioKind.Baseline && changesResults && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            {t('scenarios-session-save-baseline')}
          </Alert>
        )}
        {failed && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {t('scenarios-values-failed-to-load')}
          </Alert>
        )}
        {!ready && !failed && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <CircularProgress size={20} aria-label={t('common-loading')} />
          </Box>
        )}
        {ready && (
          <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 2, p: 0 }}>
            {changes.map((change) => (
              <Box
                component="li"
                key={change.id}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 2,
                  py: 0.5,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Typography component="span" sx={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                  {change.label}
                </Typography>
                {/* Keeps a short value on one line; a long one wraps at half the width. */}
                <Typography
                  component="span"
                  sx={{
                    flexShrink: 0,
                    maxWidth: '50%',
                    fontSize: 13,
                    fontWeight: 600,
                    textAlign: 'right',
                    overflowWrap: 'break-word',
                  }}
                >
                  {change.text}
                </Typography>
              </Box>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} disabled={saving} sx={buttonSx}>
          {t('common-cancel')}
        </Button>
        <Button onClick={onConfirm} variant="contained" disabled={saving || !ready} sx={buttonSx}>
          {saving ? t('common-saving') : t('common-save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type Props = {
  unsaved: UnsavedChanges;
  /** The published preview: nothing can be stored, but the session can still drop its changes. */
  readOnly: boolean;
  /** Shown at the end of the button row. */
  children?: ReactNode;
};

/**
 * The scenario panel's footer: save the unsaved changes to the scenario, or
 * save the scenario together with them as a new one. Both are always shown;
 * Save is disabled when nothing is unsaved, and "Save as…" then makes a copy.
 * While something is unsaved, a line above says how much and can discard it.
 *
 * Unsaved changes come from two places: edits made in the panel, and
 * the session's changes from trying things out on the graph. Nothing is stored
 * in the scenario until Save.
 */
export default function ScenarioSaveFooter({ unsaved, readOnly, children }: Props) {
  const t = useTranslations('model-editor');
  const { save, discard } = useUnsavedActions();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'discard' | null>(null);
  const [message, setMessage] = useState<{ severity: 'error' | 'warning'; text: string } | null>(
    null
  );
  const count = unsavedCount(unsaved);

  const fail = (fallback: string) => (err: unknown) =>
    setMessage({
      severity: 'error',
      text: err instanceof Error && err.message ? err.message : fallback,
    });

  const confirmSave = () => {
    const name = unsaved.draft.properties.name;
    if (name !== undefined && !name.trim()) {
      setMessage({ severity: 'error', text: t('scenarios-name-required') });
      setConfirmOpen(false);
      return;
    }
    setBusy('save');
    setMessage(null);
    save(unsaved)
      .then(({ notStored }) => {
        if (notStored.length > 0) {
          setMessage({
            severity: 'warning',
            text: t('scenarios-session-save-partial', { parameters: notStored.join(', ') }),
          });
        }
      })
      .catch(fail(t('common-save-failed')))
      .finally(() => {
        setBusy(null);
        setConfirmOpen(false);
      });
  };

  const drop = () => {
    setBusy('discard');
    setMessage(null);
    discard(unsaved)
      .catch(fail(t('scenarios-session-discard-failed')))
      .finally(() => setBusy(null));
  };

  // A message outlives the changes it is about: a save can end with nothing
  // unsaved and still have something to report.
  if (readOnly && count === 0 && !message) return null;

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        px: 1.5,
        py: 1,
        borderTop: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}
    >
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}
      {count > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" sx={{ fontSize: 12, color: 'text.secondary' }}>
            {t('scenarios-unsaved-count', { count })}
          </Typography>
          <Button
            size="small"
            disabled={busy !== null}
            onClick={drop}
            sx={{ ...buttonSx, ml: 'auto', flexShrink: 0 }}
          >
            {t('common-discard-changes')}
          </Button>
        </Box>
      )}
      {!readOnly && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            size="small"
            variant="contained"
            disabled={count === 0 || busy !== null}
            onClick={() => setConfirmOpen(true)}
            sx={buttonSx}
          >
            {t('common-save')}
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={busy !== null}
            onClick={() => showScenarioPanel(newFromUnsaved(unsaved.scenario.uuid))}
            sx={buttonSx}
          >
            {t('scenarios-session-save-as')}
          </Button>
          {children}
        </Box>
      )}
      <SaveChangesDialog
        unsaved={unsaved}
        open={confirmOpen}
        saving={busy === 'save'}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmSave}
      />
    </Box>
  );
}
