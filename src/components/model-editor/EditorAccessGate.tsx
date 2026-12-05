'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { Box, Button, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';

import { type TypedDocumentNode, gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { ArrowClockwise, ExclamationTriangle, ShieldLock } from 'react-bootstrap-icons';

import {
  EditorAccess,
  type ModelEditorAccessQuery,
  type ModelEditorAccessQueryVariables,
} from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import { useSession } from '@/lib/auth-client';
import { EditorAccessContext, isContributorRoute } from './editorAccess';
import { getModelEditorBase } from './paths';

const GET_EDITOR_ACCESS: TypedDocumentNode<
  ModelEditorAccessQuery,
  ModelEditorAccessQueryVariables
> = gql`
  query ModelEditorAccess {
    instance {
      id
      editor {
        access
      }
    }
  }
`;

// Routes under /model that don't require edit rights to the *current* instance.
// The model picker lets a user switch to an instance they can edit, so signed-in
// users always get through even if they can't edit this one — but the editor
// chrome (nav, stale-version notice) is still hidden in that case.
const EXEMPT_PREFIXES = ['/model/user/'];

function isExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some((prefix) => pathname.includes(prefix));
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
      {children}
    </Box>
  );
}

type Props = {
  children: React.ReactNode;
  /** Editor-only UI (nav, stale-version notice). Rendered only when the user has edit rights. */
  chrome?: React.ReactNode;
};

export default function EditorAccessGate({ children, chrome }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const instance = useInstance();
  const { data: session, isPending } = useSession();
  const exempt = isExempt(pathname);

  const { data, loading, error, refetch } = useQuery(GET_EDITOR_ACCESS, {
    skip: !session?.user,
    fetchPolicy: 'cache-and-network',
  });

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.replace('/auth/sign-in');
    }
  }, [isPending, session, router]);

  const access = data?.instance.editor?.access ?? null;
  // A dataset contributor works only on their datasets; any other editor route
  // (the model graph, nodes, dimensions, users) sends them there.
  const misroutedContributor = access === EditorAccess.Datasets && !isContributorRoute(pathname);
  useEffect(() => {
    if (misroutedContributor) {
      router.replace(`${getModelEditorBase(pathname)}/datasets`);
    }
  }, [misroutedContributor, pathname, router]);

  if (isPending || !session?.user) {
    return (
      <Centered>
        <CircularProgress />
      </Centered>
    );
  }

  const canEdit = data?.instance.editor != null;

  // Exempt routes (e.g. the model picker under /model/user/) must stay reachable
  // even without edit rights to the current instance. Short-circuit *before* the
  // access-query loading/error branches so a backend hiccup can't strand users
  // on a spinner or the "couldn't check access" screen. The query still runs in
  // the background, so chrome appears if/when it confirms edit rights.
  if (exempt) {
    return (
      <EditorAccessContext.Provider value={access}>
        {children}
        {canEdit && chrome}
      </EditorAccessContext.Provider>
    );
  }

  // Wait for the first response before deciding — `data` is undefined on the
  // initial fetch, and rendering the denial screen here would flash for every
  // editor on every navigation.
  if (loading && !data) {
    return (
      <Centered>
        <CircularProgress />
      </Centered>
    );
  }

  // A failed access lookup is indistinguishable from "no edit access" by `data`
  // alone, so surface the error instead of falling through to the denial branch
  // and locking out users who actually have permissions during a backend hiccup.
  if (error && !data) {
    return (
      <Container maxWidth="sm" sx={{ pt: 20, pb: 6 }}>
        <Paper variant="outlined" sx={{ p: 4 }}>
          <Stack
            spacing={2}
            sx={{
              alignItems: 'flex-start',
            }}
          >
            <ExclamationTriangle size={28} />
            <Typography variant="h5">Couldn&apos;t check edit access</Typography>
            <Typography
              variant="body1"
              sx={{
                color: 'text.secondary',
              }}
            >
              We couldn&apos;t reach the backend to verify your access. Try again in a moment.
            </Typography>
            <Button
              variant="outlined"
              startIcon={<ArrowClockwise size={18} />}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </Stack>
        </Paper>
      </Container>
    );
  }

  if (!canEdit) {
    return (
      <Container maxWidth="sm" sx={{ pt: 20, pb: 6 }}>
        <Paper variant="outlined" sx={{ p: 4 }}>
          <Stack
            spacing={2}
            sx={{
              alignItems: 'flex-start',
            }}
          >
            <ShieldLock size={28} />
            <Typography variant="h5">No edit access</Typography>
            <Typography
              variant="body1"
              sx={{
                color: 'text.secondary',
              }}
            >
              You don&apos;t have edit access to <strong>{instance.name}</strong>. Ask an
              administrator of this model to grant you access, or switch to a model you can edit.
            </Typography>
          </Stack>
        </Paper>
      </Container>
    );
  }

  if (misroutedContributor) {
    return (
      <Centered>
        <CircularProgress />
      </Centered>
    );
  }

  return (
    <EditorAccessContext.Provider value={access}>
      {children}
      {chrome}
    </EditorAccessContext.Provider>
  );
}
