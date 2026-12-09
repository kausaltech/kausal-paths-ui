'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import {
  Avatar,
  Box,
  Divider,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Typography,
  useMediaQuery,
} from '@mui/material';

import { useTranslations } from 'next-intl';
import { BoxArrowRight, Boxes, ChevronDown, Gear } from 'react-bootstrap-icons';

import { getRuntimeConfig } from '@common/env';

import { authClient, useSession } from '@/lib/auth-client';
import { getModelEditorBase } from './paths';

function getFirstName(name: string | null | undefined, email: string | null | undefined): string {
  if (name && name.trim()) return name.trim().split(/\s+/)[0];
  if (email) return email.split('@')[0];
  return 'User';
}

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = name?.trim() || email?.split('@')[0] || '';
  if (!source) return '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export default function UserNav() {
  const t = useTranslations('model-editor');
  const { data: session } = useSession();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  // On small screens the menu collapses to just the avatar and moves to the
  // bottom-right corner so it doesn't overlap the main navigation.
  const isSmallScreen = useMediaQuery((theme) => theme.breakpoints.down('sm'));

  if (!session?.user) return null;

  const user = session.user;
  const firstName = getFirstName(user.name, user.email);
  const initials = getInitials(user.name, user.email);
  const image = 'image' in user && typeof user.image === 'string' ? user.image : null;

  const handleSignOut = () => {
    setAnchorEl(null);
    void authClient.signOut().then(() => {
      router.push('/');
    });
  };

  return (
    <Paper
      sx={{
        position: 'absolute',
        top: { xs: 'auto', sm: 12 },
        // Clears React Flow's attribution in the corner of the graph view.
        bottom: { xs: 24, sm: 'auto' },
        right: { xs: 8, sm: 12 },
        zIndex: (theme) => theme.zIndex.appBar,
        borderRadius: { xs: '50%', sm: 1 },
        boxShadow: (theme) => theme.shadows[3],
      }}
    >
      <Box
        role="button"
        tabIndex={0}
        onClick={(e) => setAnchorEl(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setAnchorEl(e.currentTarget);
          }
        }}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          pl: 0.5,
          pr: { xs: 0.5, sm: 1 },
          py: 0.5,
          cursor: 'pointer',
          userSelect: 'none',
          borderRadius: { xs: '50%', sm: 1 },
          '&:hover': { bgcolor: 'action.hover' },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
        }}
        aria-label={t('users-account-menu')}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchorEl)}
      >
        <Avatar
          src={image ?? undefined}
          alt={firstName}
          sx={{ width: 28, height: 28, fontSize: 12, bgcolor: 'primary.main' }}
        >
          {initials}
        </Avatar>
        <Box sx={{ display: { xs: 'none', sm: 'contents' } }}>
          <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 13 }}>
            {firstName}
          </Typography>
          <ChevronDown size={10} />
        </Box>
      </Box>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        transformOrigin={{ horizontal: 'right', vertical: isSmallScreen ? 'bottom' : 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: isSmallScreen ? 'top' : 'bottom' }}
      >
        <MenuItem disabled sx={{ opacity: '1 !important' }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {user.name && (
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {user.name}
              </Typography>
            )}
            {user.email && (
              <Typography
                variant="caption"
                sx={{
                  color: 'text.secondary',
                }}
              >
                {user.email}
              </Typography>
            )}
          </Box>
        </MenuItem>
        <Divider />
        <MenuItem
          component={Link}
          href={`${getModelEditorBase(pathname)}/user/models`}
          onClick={() => setAnchorEl(null)}
        >
          <ListItemIcon>
            <Boxes size={16} />
          </ListItemIcon>
          {t('common-my-models')}
        </MenuItem>
        <MenuItem
          component={Link}
          href={`${getModelEditorBase(pathname)}/settings`}
          onClick={() => setAnchorEl(null)}
        >
          <ListItemIcon>
            <Gear size={16} />
          </ListItemIcon>
          {t('settings-title')}
        </MenuItem>
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <BoxArrowRight size={16} />
          </ListItemIcon>
          {t('common-sign-out')}
        </MenuItem>
        <Divider />
        {/* Build identity (BUILD_ID, baked into the image) plus the runtime
            deployment type. The same build id across environments means the
            same UI features; the id also matches server logs and the Sentry
            release, so a screenshot pins the exact build. */}
        <Box sx={{ px: 2, py: 0.5 }}>
          <Typography
            variant="caption"
            sx={{
              color: 'text.disabled',
            }}
          >
            {t('editor-app-version', {
              version: getRuntimeConfig().buildId,
              env: getRuntimeConfig().deploymentType,
            })}
          </Typography>
        </Box>
      </Menu>
    </Paper>
  );
}
