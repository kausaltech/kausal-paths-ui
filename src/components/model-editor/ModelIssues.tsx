import { useId, useMemo, useState } from 'react';

import {
  Box,
  ButtonBase,
  Collapse,
  Divider,
  Link,
  List,
  ListItem,
  ListItemButton,
  Typography,
} from '@mui/material';

import { useReactiveVar } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExclamationTriangleFill,
} from 'react-bootstrap-icons';

import { NodeStatus } from '@/common/__generated__/graphql';
import { type StatusSeverity, getStatusSeverity } from './ElkNode';
import { requestNodeFocus } from './editor-ui';
import { type NodeStatusError, nodeNamesByIdVar, nodeStatusVar } from './queries';

type NodeRef = { id: string; name: string };

type ModelIssue = NodeRef & {
  severity: StatusSeverity;
  errors: NodeStatusError[];
  /** Nodes with no error of their own, which this node's failure keeps from computing in full. */
  affected: NodeRef[];
};

/**
 * The model's nodes to fix, derived from `nodeStatusVar`. A node that only
 * inherits a failure is not an issue of its own: it is listed under the nodes
 * the failure started at. Problems known before the async compute pass settles
 * are included right away, so the list can still change.
 */
export function useModelIssues(): ModelIssue[] {
  const statuses = useReactiveVar(nodeStatusVar);
  const names = useReactiveVar(nodeNamesByIdVar);

  return useMemo(() => {
    const issues = new Map<string, ModelIssue>();
    const issueOf = (id: string, name: string): ModelIssue => {
      const known = issues.get(id);
      if (known) return known;
      const entry = statuses[id];
      const issue: ModelIssue = {
        id,
        name,
        severity: getStatusSeverity(entry?.status) ?? 'error',
        errors: entry?.errors ?? [],
        affected: [],
      };
      issues.set(id, issue);
      return issue;
    };

    for (const [id, entry] of Object.entries(statuses)) {
      if (entry.status === NodeStatus.Ok) continue;
      const name = names.get(id) ?? id;
      if (entry.errors.length > 0 || entry.failureOrigins.length === 0) {
        issueOf(id, name);
        continue;
      }
      for (const origin of entry.failureOrigins) {
        issueOf(origin.id, names.get(origin.id) ?? origin.name).affected.push({ id, name });
      }
    }

    const byName = (a: NodeRef, b: NodeRef) => a.name.localeCompare(b.name);
    const sorted = [...issues.values()].sort(
      (a, b) => Number(b.severity === 'error') - Number(a.severity === 'error') || byName(a, b)
    );
    for (const issue of sorted) issue.affected.sort(byName);
    return sorted;
  }, [statuses, names]);
}

/** The number of issues in the model, which expands the list of them. */
export function ModelIssuesTrigger({
  count,
  expanded,
  listId,
  onToggle,
}: {
  count: number;
  expanded: boolean;
  listId: string;
  onToggle: () => void;
}) {
  const t = useTranslations('model-editor');
  return (
    <ButtonBase
      onClick={onToggle}
      aria-expanded={expanded}
      aria-controls={listId}
      sx={{
        gap: 0.5,
        px: 1,
        minWidth: 0,
        color: 'warning.main',
        // While open, the same colours as the list it opens.
        backgroundColor: expanded ? 'grey.100' : undefined,
        '&:hover, &.Mui-focusVisible': {
          backgroundColor: expanded ? 'grey.200' : 'action.hover',
        },
      }}
    >
      <ExclamationTriangleFill size={14} style={{ flexShrink: 0 }} />
      <Typography variant="caption" noWrap sx={{ fontSize: 11, minWidth: 0 }}>
        {t('editor-status-problem-count', { count })}
      </Typography>
      {expanded ? (
        <ChevronUp size={10} style={{ flexShrink: 0 }} />
      ) : (
        <ChevronDown size={10} style={{ flexShrink: 0 }} />
      )}
    </ButtonBase>
  );
}

/** The nodes an issue affects, behind a line that says how many there are. */
function AffectedNodes({ nodes }: { nodes: readonly NodeRef[] }) {
  const t = useTranslations('model-editor');
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <Box sx={{ pl: 4, pr: 1.5, pb: 0.75 }}>
      <ButtonBase
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={id}
        sx={{ gap: 0.5, fontFamily: 'inherit', fontSize: 11, color: 'text.secondary' }}
      >
        {open ? <ChevronDown size={9} /> : <ChevronRight size={9} />}
        {t('nodes-problem-affects', { count: nodes.length })}
      </ButtonBase>
      <Collapse in={open} id={id}>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, pl: 1.75 }}>
          {nodes.map((node) => (
            <Box component="li" key={node.id} sx={{ lineHeight: 1.4, pt: 0.25 }}>
              <Link
                component="button"
                type="button"
                onClick={() => requestNodeFocus(node.id)}
                sx={{ fontSize: 11, textAlign: 'left', overflowWrap: 'anywhere' }}
              >
                {node.name}
              </Link>
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  );
}

/**
 * The model's issues, expanded inside the nav. Choosing one focuses its node on
 * the graph and opens the node's details. The list stays open meanwhile, so
 * that the issues can be gone through one after another.
 */
export function ModelIssuesList({
  issues,
  expanded,
  listId,
}: {
  issues: readonly ModelIssue[];
  expanded: boolean;
  listId: string;
}) {
  const t = useTranslations('model-editor');
  return (
    <Collapse
      in={expanded}
      id={listId}
      sx={{
        backgroundColor: 'grey.100',
        // As in the scenario list: the theme's hover colour is this background.
        '& .MuiListItemButton-root:hover': { backgroundColor: 'grey.200' },
      }}
    >
      <Divider />
      <List
        dense
        aria-label={t('nodes-problems')}
        sx={{ py: 0, maxHeight: 'min(320px, 40dvh)', overflow: 'auto' }}
      >
        {issues.map((issue) => (
          <ListItem key={issue.id} disablePadding sx={{ display: 'block' }}>
            <ListItemButton
              onClick={() => requestNodeFocus(issue.id)}
              sx={{ px: 1.5, py: 0.75, gap: 0.75, alignItems: 'flex-start' }}
            >
              <Box
                sx={{
                  display: 'flex',
                  flexShrink: 0,
                  mt: '3px',
                  color: issue.severity === 'error' ? 'error.main' : 'warning.main',
                }}
              >
                <ExclamationTriangleFill size={12} aria-hidden />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 12, fontWeight: 500, overflowWrap: 'anywhere' }}>
                  {issue.name}
                </Typography>
                {issue.errors.length === 0 && (
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                    {t('nodes-problem-no-detail')}
                  </Typography>
                )}
                {issue.errors.map((error, index) => (
                  <Typography
                    key={index}
                    sx={{
                      fontSize: 11,
                      color: 'text.secondary',
                      overflowWrap: 'anywhere',
                      // The node's details show a long message in full.
                      display: '-webkit-box',
                      WebkitBoxOrient: 'vertical',
                      WebkitLineClamp: 3,
                      overflow: 'hidden',
                    }}
                  >
                    {error.message}
                  </Typography>
                ))}
              </Box>
            </ListItemButton>
            {issue.affected.length > 0 && <AffectedNodes nodes={issue.affected} />}
          </ListItem>
        ))}
      </List>
    </Collapse>
  );
}
