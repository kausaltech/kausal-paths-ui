type ExternalLink = {
  title: string | { [key: string]: string };
  url: string | { [key: string]: string };
  // Open the link in a new browser tab, marked with an icon. Off by default: most cities
  // treat Paths and Watch as one website, so the links count as internal. Set it for
  // links the city considers external.
  openInNewTab?: boolean;
};

type WatchLink = ExternalLink | null;

type DemoPage = { id: string; lang: string; title: string; urlPath: string };

type InstanceFixedConfigToBeRemoved = {
  instanceId?: string;
  watchLink?: WatchLink;
  // Further links shown after the watch link, at the right end of the main navigation.
  externalLinks?: ExternalLink[];
  demoPages?: DemoPage[];
};

const instanceConfigs: Record<string, InstanceFixedConfigToBeRemoved> = {
  'augsburg-bisko': {
    watchLink: {
      title: 'Das Blue City Klimaschutzprogramm',
      url: 'https://klimabilanz.augsburg.de/',
    },
  },
  'bayreuth-bisko': {
    watchLink: {
      title: 'Monitoring Bayreuth',
      url: 'https://monitoring.bayreuth.de/klima/',
    },
  },
  'cork-nzc': {
    watchLink: {
      title: 'Benefits Dashboard',
      url: 'https://cork-planner.watch-test.kausal.tech/',
    },
  },
  'duesseldorf-bisko': {
    watchLink: {
      title: 'Klimaschutz-Monitor',
      url: 'https://duesseldorf-klima.watch.de.kausal.tech/',
    },
  },
  espoo: {
    instanceId: 'espoo',
    watchLink: {
      title: {
        fi: 'Ilmastovahti',
        en: 'Espoo Climate Watch',
        sv: 'Esbo klimatvakt',
      },
      url: {
        fi: 'https://ilmastovahti.espoo.fi',
        en: 'https://ilmastovahti.espoo.fi/en',
        sv: 'https://ilmastovahti.espoo.fi/sv',
      },
    },
  },
  gronlogik: {
    watchLink: {
      title: 'Sunnydale Climate Watch',
      url: 'https://sunnydale.test.kausal.tech/climate',
    },
  },
  healthimpact: {
    watchLink: null,
  },
  ilmastoruoka: {
    watchLink: null,
  },
  'koeln-dev': {
    watchLink: {
      title: 'Klimaschutz-Monitoring',
      url: 'https://koeln-klima-copy1.watch-test.kausal.tech',
    },
  },
  'lappeenranta-nzc': {
    watchLink: {
      title: 'Lappeenrannan ilmastovahti',
      url: 'https://kestavyysvahti.lappeenranta.fi/ilmasto',
    },
  },
  'lappeenranta-syke': {
    watchLink: {
      title: 'Lappeenrannan ilmastovahti',
      url: 'https://kestavyysvahti.lappeenranta.fi/ilmasto',
    },
  },
  longmont: {
    instanceId: 'longmont',
    watchLink: {
      title: {
        en: 'Longmont Indicators',
        'es-US': 'Indicadores de Longmont',
      },
      url: {
        en: 'https://indicators.longmontcolorado.gov',
        'es-US': 'https://indicators.longmontcolorado.gov/es-US',
      },
    },
  },
  hollywood: {
    watchLink: {
      title: 'Sustainability Action Plan',
      url: 'https://climateaction.hollywoodfl.org',
    },
  },
  'mainz-bisko': {
    watchLink: {
      title: 'ZukunftKlima Mainz',
      url: 'http://zukunftklima.mainz.de/',
      openInNewTab: true,
    },
    externalLinks: [
      {
        title: 'Klimaschutz und Klimaanpassung in Mainz',
        url: 'https://www.mainz.de/klimaschutz',
        openInNewTab: true,
      },
    ],
  },
  'muenchen-bisko': {
    watchLink: {
      title: 'Maßnahmenplan',
      url: 'https://demo-muenchen.watch.de.kausal.tech/',
    },
  },
  'muenchen-demo': {
    watchLink: {
      title: 'Maßnahmenplan',
      url: 'https://demo-muenchen.watch-test.kausal.tech/',
    },
  },
  'potsdam-gpc': {
    watchLink: {
      title: 'Klima-Monitor-Potsdam',
      url: 'https://klima-monitor.potsdam.de/',
    },
  },
  'reutlingen-klimabilanz': {
    watchLink: {
      title: 'Klimaplan-Monitor Reutlingen',
      url: 'https://reutlingen-klima.watch-test.kausal.tech/',
    },
  },
  saskatoon: {
    watchLink: {
      title: "Saskatoon's Climate Dashboard",
      url: 'https://saskatoon.ca/climatedashboard',
    },
  },
  'schwerin-bisko': {
    watchLink: {
      title: 'Stadtklima Schwerin',
      url: 'https://stadtklima.schwerin.de/',
      openInNewTab: true,
    },
  },
  sunnydale: {
    watchLink: {
      title: 'Climate Action Plan',
      url: 'https://sunnydale.watch.fi.kausal.tech/',
    },
    demoPages: [
      {
        id: 's-en-1',
        lang: 'en',
        title: 'About',
        urlPath: '/demo/about',
      },
      {
        id: 's-de-1',
        lang: 'de',
        title: 'Info',
        urlPath: '/demo/about',
      },
      {
        id: 's-fi-1',
        lang: 'fi',
        title: 'Tietoa palvelusta',
        urlPath: '/demo/about',
      },
    ],
  },
  surrey: {
    watchLink: {
      title: "Surrey's Climate Action Tracker",
      url: 'https://climateactiontracker.surrey.ca/',
    },
  },
  tampere: {
    watchLink: {
      title: 'Ilmastovahti',
      url: 'https://ilmastovahti.tampere.fi',
    },
  },
  zuerich: {
    watchLink: null,
  },
};

export function getInstanceConfig(instanceId: string): InstanceFixedConfigToBeRemoved | undefined {
  return instanceConfigs[instanceId];
}
