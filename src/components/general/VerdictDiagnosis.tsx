import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';

import { type TypedDocumentNode, gql } from '@apollo/client';
import { useLazyQuery } from '@apollo/client/react';

import {
  DiagnosisPremiseKind,
  type VerdictDiagnosisQuery,
  type VerdictDiagnosisQueryVariables,
} from '@/common/__generated__/graphql';
import { useTranslation } from '@/common/i18n';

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
  }
`;

const VERDICT_DIAGNOSIS: TypedDocumentNode<VerdictDiagnosisQuery, VerdictDiagnosisQueryVariables> =
  gql`
    query VerdictDiagnosis($subject: [DimensionCategoryInput!]) {
      instance {
        id
        model {
          verdictDiagnosis(subject: $subject) {
            accepted
            rejectedBy {
              id
              name
            }
            premises {
              kind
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

type Props = {
  subject: { dimension: string; category: string }[];
};

/**
 * Whether the values the visitor holds accept the panel's subject, and which of their answers that
 * turns on.
 *
 * The answers are the visitor's settings, so the diagnosis reads the session and stores nothing.
 * Once asked, it is refetched with the other active queries whenever a setting changes, so it never
 * describes settings the visitor has since changed.
 */
export function VerdictDiagnosis({ subject }: Props) {
  const { t } = useTranslation();
  const [diagnose, { data, loading, error, called }] = useLazyQuery(VERDICT_DIAGNOSIS, {
    fetchPolicy: 'network-only',
  });
  const diagnosis = data?.instance.model.verdictDiagnosis;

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
    return t('diagnosis-set-number', { label, value: String(numberValue ?? '') });
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Button
        variant="contained"
        size="small"
        disabled={loading}
        onClick={() => void diagnose({ variables: { subject } })}
      >
        {t('diagnosis-check')}
      </Button>
      {loading && <CircularProgress size={16} sx={{ ml: 1, verticalAlign: 'middle' }} />}
      {called && error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('diagnosis-failed')}
        </Alert>
      )}
      {diagnosis && (
        <Box sx={{ mt: 2 }} aria-live="polite">
          <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
            {diagnosis.accepted
              ? t('diagnosis-accepted')
              : t('diagnosis-rejected', {
                  values: diagnosis.rejectedBy.map((node) => node.name).join(', '),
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
