import { type ReactNode, cache, use } from 'react';
import { headers } from 'next/headers';

import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider, useMessages } from 'next-intl';

import { PATHS_INSTANCE_IDENTIFIER_HEADER } from '@common/constants/headers.mjs';
import { getAssetPrefix } from '@common/env';
import { getEnvScriptContents } from '@common/env/script-component';
import { getThemeStaticURL } from '@common/themes/theme';
import { loadTheme } from '@common/themes/theme-init.server';
import { getRequestOrigin } from '@common/utils/request.server';

import type { InstanceContextQuery } from '@/common/__generated__/graphql';
import {
  BASE_PATH_HEADER,
  DEFAULT_LANGUAGE_HEADER,
  INSTANCE_HOSTNAME_HEADER,
  INSTANCE_IDENTIFIER_HEADER,
  SUPPORTED_LANGUAGES_HEADER,
  THEME_IDENTIFIER_HEADER,
} from '@/common/const';
import { ApolloWrapper } from '@/components/providers/ApolloWrapper';
import { InstanceProviders } from '@/components/providers/InstanceProviders';
import { InstanceThemeProvider } from '@/components/providers/InstanceThemedStyles';
import { getInstanceConfig } from '@/config/instances';
import GET_INSTANCE_CONTEXT from '@/queries/instance';
import { getClient } from '@/utils/apollo-rsc-client';

type Props = {
  params: Promise<{ domain: string; lang: string }>;
  children: ReactNode;
};

async function getContextFromHeaders() {
  const headersList = await headers();
  return {
    instanceIdentifier: headersList.get(INSTANCE_IDENTIFIER_HEADER) ?? undefined,
    instanceHostname: headersList.get(INSTANCE_HOSTNAME_HEADER) ?? '',
    themeIdentifier: headersList.get(THEME_IDENTIFIER_HEADER) ?? 'default',
    defaultLanguage: headersList.get(DEFAULT_LANGUAGE_HEADER) ?? 'en',
    supportedLanguages: (headersList.get(SUPPORTED_LANGUAGES_HEADER) ?? 'en').split(','),
    basePath: headersList.get(BASE_PATH_HEADER) ?? '',
  };
}

function isInstanceProtectedError(error: unknown): boolean {
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some((err) => err.extensions?.code === 'instance_protected')
  );
}

/**
 * Fetch the instance's data, or `null` when the instance is protected and the
 * visitor is not signed in. The proxy sends such visitors to the auth pages,
 * which render without the instance's data (see `LangLayout`).
 */
async function fetchInstanceContext(_identifier: string, _hostname: string, _locale: string) {
  const client = await getClient();
  try {
    const { data } = await client.query({
      query: GET_INSTANCE_CONTEXT,
    });
    return data;
  } catch (error) {
    if (isInstanceProtectedError(error)) return null;
    throw error;
  }
}

function buildSiteContext(
  data: InstanceContextQuery,
  ctx: Awaited<ReturnType<typeof getContextFromHeaders>>,
  locale: string,
  defaultLanguage: string,
  supportedLanguages: string[]
) {
  const {
    scenarios,
    parameters,
    menuPages,
    footerPages,
    additionalLinkPages,
    availableNormalizations,
  } = data;
  const instance = data.instance;
  const assetPrefix = getAssetPrefix();

  // Framework-aware display title, composed by the backend (it knows e.g.
  // not to prefix the framework's root instance).
  const siteTitle = instance.siteTitle;

  const siteContext = {
    scenarios,
    parameters,
    menuPages,
    footerPages,
    additionalLinkPages,
    title: siteTitle,
    owner: instance.owner!,
    apolloConfig: {
      instanceHostname: ctx.instanceHostname,
      instanceIdentifier: ctx.instanceIdentifier!,
    },
    availableNormalizations,
    referenceYear: instance.referenceYear ?? null,
    minYear: instance.minimumHistoricalYear,
    maxYear: instance.modelEndYear,
    targetYear: instance.targetYear ?? instance.modelEndYear,
    latestMetricYear: instance.maximumHistoricalYear ?? 2018,
    baselineName: scenarios.find((scenario: { id: string }) => scenario.id === 'baseline')?.name,
    iconBase: `${assetPrefix}/static/themes/default/images/favicon`,
    ogImage: `${assetPrefix}/static/themes/default/images/og-image-default.png`,
    i18n: {
      locale,
      defaultLocale: defaultLanguage,
      supportedLocales: supportedLanguages,
    },
    basePath: ctx.basePath,
    assetPrefix,
    // Merge instance-specific config (watchLinks, demoPages, etc.)
    ...getInstanceConfig(instance.id),
  };

  return { siteContext, instanceContext: instance };
}

type LayoutProps = {
  params: Promise<{ domain: string; lang: string }>;
  children: ReactNode;
};

const cachedFetchInstanceContext = cache(fetchInstanceContext);

async function instanceParamsFromRequest() {
  const requestHeaders = await headers();
  const identifier = requestHeaders.get(PATHS_INSTANCE_IDENTIFIER_HEADER);
  if (!identifier) {
    throw new Error('Instance identifier not found in request headers');
  }
  return {
    identifier,
    hostname: requestHeaders.get(INSTANCE_HOSTNAME_HEADER) ?? '',
    locale: requestHeaders.get(DEFAULT_LANGUAGE_HEADER) ?? 'en',
    origin: new URL(requestHeaders.get('x-url') ?? (await getRequestOrigin())),
  };
}

export async function generateMetadata(props: LayoutProps): Promise<Metadata> {
  const { domain, lang } = await props.params;
  const instanceParams = await instanceParamsFromRequest();
  const origin = instanceParams.origin; // The full user facing URL with path

  const resp = await cachedFetchInstanceContext(instanceParams.identifier, domain, lang);
  if (resp === null) {
    // Protected instance, anonymous visitor: reveal nothing about the instance.
    return { robots: 'noindex, nofollow' };
  }
  const data = resp!;
  const theme = await loadTheme(data.instance.themeIdentifier || 'default');

  const siteName = data.instance.siteTitle;
  return {
    robots: 'noindex, nofollow',
    title: siteName,
    description: data.instance.leadParagraph,
    openGraph: {
      title: data.instance.name,
      description: data.instance.leadParagraph ?? undefined,
      type: 'website',
      siteName: siteName,
      images: [`${getAssetPrefix()}/static/themes/default/images/og-image-default.png`],
    },
    metadataBase: new URL(origin),
    icons: {
      icon: [
        {
          type: 'image/svg+xml',
          url: getThemeStaticURL(theme?.favicons?.svg),
        },
        {
          type: 'image/x-icon',
          url: getThemeStaticURL(theme?.favicons?.ico),
        },
      ],
      apple: getThemeStaticURL(theme?.favicons?.apple),
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function LangLayout(props: Props) {
  const params = use(props.params);
  const { children } = props;

  const messages = useMessages();
  const ctx = use(getContextFromHeaders());
  const instanceParams = use(instanceParamsFromRequest());

  // If no instance identifier, render a minimal layout (error will be shown downstream)
  if (!ctx.instanceIdentifier) {
    return (
      <html lang={params.lang}>
        <body>{children}</body>
      </html>
    );
  }
  const data = use(
    cachedFetchInstanceContext(instanceParams.identifier, params.domain, params.lang)
  );
  const themeProps = use(loadTheme(ctx.themeIdentifier));
  const timeZone = 'UTC'; // Will be overridden client-side

  if (data === null) {
    // A protected instance refused its data to an anonymous visitor, whom the
    // proxy has sent to the sign-in or registration page. Those pages need only
    // translations, Apollo and the theme, so render them without the instance.
    return (
      <html lang={params.lang}>
        <head>
          <script
            id="public-runtime-env"
            dangerouslySetInnerHTML={{ __html: getEnvScriptContents() }}
          />
        </head>
        <body>
          <NextIntlClientProvider locale={params.lang} messages={messages} timeZone={timeZone}>
            <AppRouterCacheProvider options={{ enableCssLayer: true }}>
              <ApolloWrapper
                locale={params.lang}
                instanceIdentifier={ctx.instanceIdentifier}
                instanceHostname={ctx.instanceHostname}
                basePath={ctx.basePath}
              >
                <InstanceThemeProvider themeProps={themeProps}>{children}</InstanceThemeProvider>
              </ApolloWrapper>
            </AppRouterCacheProvider>
          </NextIntlClientProvider>
        </body>
      </html>
    );
  }

  const { siteContext, instanceContext } = buildSiteContext(
    data!,
    ctx,
    params.lang,
    ctx.defaultLanguage,
    ctx.supportedLanguages
  );

  return (
    <html lang={params.lang}>
      <head>
        <script
          id="public-runtime-env"
          dangerouslySetInnerHTML={{ __html: getEnvScriptContents() }}
        />
      </head>
      <body>
        <NextIntlClientProvider locale={params.lang} messages={messages} timeZone={timeZone}>
          <AppRouterCacheProvider options={{ enableCssLayer: true }}>
            <ApolloWrapper
              locale={params.lang}
              instanceIdentifier={ctx.instanceIdentifier}
              instanceHostname={ctx.instanceHostname}
              basePath={ctx.basePath}
            >
              <InstanceProviders
                siteContext={siteContext}
                instanceContext={instanceContext}
                themeProps={themeProps}
              >
                {children}
              </InstanceProviders>
            </ApolloWrapper>
          </AppRouterCacheProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
