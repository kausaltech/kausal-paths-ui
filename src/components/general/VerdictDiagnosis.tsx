import { useState } from 'react';

import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';

import { type TypedDocumentNode, gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';

import {
  DiagnosisPremiseKind,
  type VerdictDiagnosisQuery,
  type VerdictDiagnosisQueryVariables,
} from '@/common/__generated__/graphql';
import { useLocale, useTranslation } from '@/common/i18n';

const DIAGNOSIS_PARAMETER = gql`
  fragment DiagnosisParameter on ParameterInterface {
    id
    label
    ... on ChoiceParameterType {
      choices {
        id
        label
      }
    }
    ... on NumberParameterType {
      unit {
        id
        short
      }
    }
  }
`;

const VERDICT_DIAGNOSIS: TypedDocumentNode<VerdictDiagnosisQuery, VerdictDiagnosisQueryVariables> =
  gql`
    query VerdictDiagnosis($subject: [DimensionCategoryInput!], $year: Int, $parameters: [ID!]) {
      instance {
        id
        model {
          verdictDiagnosis(subject: $subject, year: $year, parameters: $parameters) {
            accepted
            rejectedBy {
              id
              name
            }
            premises {
              kind
              valueNode {
                id
              }
              parameter {
                ...DiagnosisParameter
              }
            }
            criticalSets {
              changes {
                parameter {
                  ...DiagnosisParameter
                }
                value {
                  boolValue
                  numberValue
                  stringValue
                }
              }
            }
            order
          }
        }
      }
    }
    ${DIAGNOSIS_PARAMETER}
  `;

type Diagnosis = VerdictDiagnosisQuery['instance']['model']['verdictDiagnosis'];
type Change = Diagnosis['criticalSets'][number]['changes'][number];

/**
 * Name the values that reject the subject as the visitor met them: by the label of the parameter
 * they answered, not by the name of the node that computes the verdict.
 */
function rejectingValues(diagnosis: Diagnosis, quote: (text: string) => string): string {
  return diagnosis.rejectedBy
    .map((node) => {
      const premise = diagnosis.premises.find((p) => p.valueNode?.id === node.id);
      return quote(premise?.parameter.label ?? node.name);
    })
    .join(', ');
}

type Props = {
  subject: { dimension: string; category: string }[];
  /** The year in which the value nodes are read; the model's target year when null. */
  year: number | null;
  /** The panel's parameters: of the model's declared premises, only these are the visitor's answers. */
  parameterIds: string[];
  /** The panel's answers as they stand; an answer computed for others is marked out of date. */
  settingsKey: string;
};

type Result = { diagnosis: Diagnosis; settingsKey: string };

/**
 * Whether the values the visitor holds accept the panel's subject, and which of their answers that
 * turns on.
 *
 * The answers are the visitor's settings, so the diagnosis reads the session and stores nothing. It
 * runs only when the visitor asks: the query goes through the client directly, so it is not among
 * the active queries that a settings change refetches. When the panel's answers change afterwards,
 * the answer shown is marked out of date until the visitor checks again.
 */
export function VerdictDiagnosis({ subject, year, parameterIds, settingsKey }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const client = useApolloClient();
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const diagnosis = result?.diagnosis;
  const outdated = result !== null && result.settingsKey !== settingsKey;

  const handleCheck = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await client.query({
        query: VERDICT_DIAGNOSIS,
        // Only the input's fields: the subject comes from a query result, which carries __typename.
        variables: {
          subject: subject.map(({ dimension, category }) => ({ dimension, category })),
          year,
          parameters: parameterIds,
        },
        fetchPolicy: 'network-only',
      });
      if (!data) throw new Error('No diagnosis returned');
      setResult({ diagnosis: data.instance.model.verdictDiagnosis, settingsKey });
    } catch {
      setResult(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const describe = (change: Change) => {
    const label = change.parameter.label ?? change.parameter.id;
    const kind = diagnosis?.premises.find((p) => p.parameter.id === change.parameter.id)?.kind;
    const { boolValue, numberValue, stringValue } = change.value;
    if (boolValue != null) {
      if (kind === DiagnosisPremiseKind.Value) {
        return t(boolValue ? 'diagnosis-hold-value' : 'diagnosis-give-up-value', { label });
      }
      return t(boolValue ? 'diagnosis-turn-on' : 'diagnosis-turn-off', { label });
    }
    if (stringValue != null) {
      const choices = 'choices' in change.parameter ? change.parameter.choices : [];
      const choice = choices.find((c) => c.id === stringValue);
      return t('diagnosis-choose', { label, choice: choice?.label ?? stringValue });
    }
    const unit = 'unit' in change.parameter ? (change.parameter.unit?.short ?? '') : '';
    const number = numberValue == null ? '' : numberValue.toLocaleString(locale);
    return t('diagnosis-set-number', { label, value: unit ? `${number} ${unit}` : number });
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Button
        variant="contained"
        size="small"
        disabled={loading}
        onClick={() => void handleCheck()}
      >
        {t('diagnosis-check')}
      </Button>
      {loading && <CircularProgress size={16} sx={{ ml: 1, verticalAlign: 'middle' }} />}
      {failed && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('diagnosis-failed')}
        </Alert>
      )}
      {diagnosis && (
        <Box sx={{ mt: 2, opacity: outdated ? 0.5 : 1 }} aria-live="polite">
          {outdated && (
            <Alert severity="info" sx={{ mb: 1 }}>
              {t('diagnosis-outdated')}
            </Alert>
          )}
          <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
            {diagnosis.accepted
              ? t('diagnosis-accepted')
              : t('diagnosis-rejected', {
                  values: rejectingValues(diagnosis, (text) => t('diagnosis-quoted', { text })),
                })}
          </Typography>
          {diagnosis.criticalSets.length === 0 ? (
            <Typography variant="body2">
              {t('diagnosis-robust', { count: diagnosis.order })}
            </Typography>
          ) : (
            <>
              <Typography variant="body2">
                {diagnosis.order === 1 ? t('diagnosis-turns-on-one') : t('diagnosis-turns-on-sets')}
              </Typography>
              <Box component="ul" sx={{ my: 0.5, pl: 3 }}>
                {diagnosis.criticalSets.map((set) => (
                  <Typography
                    component="li"
                    variant="body2"
                    key={set.changes.map((c) => c.parameter.id).join('+')}
                  >
                    {set.changes.map(describe).join(t('diagnosis-and'))}
                  </Typography>
                ))}
              </Box>
            </>
          )}
        </Box>
      )}
    </Box>
  );
}
