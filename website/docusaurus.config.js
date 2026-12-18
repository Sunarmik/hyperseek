// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'HyperSeek',
  tagline: 'Ultra-fast zero-dependency semantic search & knowledge graph engine for codebases — Created by Sunarmik Das',
  favicon: 'img/favicon.ico',

  url: 'https://hyperseek.js.org',
  baseUrl: '/',

  onBrokenLinks: 'warn',
  markdown: {
    format: 'mdx',
    mermaid: true,
  },
  themes: ['@docusaurus/theme-mermaid'],

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          routeBasePath: '/', // Serve docs at root
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      docs: {
        sidebar: {
          hideable: true,
          autoCollapseCategories: false,
        },
      },
      colorMode: {
        defaultMode: 'dark',
        respectPrefersColorScheme: true,
      },
      navbar: {
        title: 'HyperSeek',
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Documentation & Architecture',
          },
          {
            href: 'https://github.com/Sunarmik/hyperseek',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Docs',
            items: [
              {
                label: 'Architecture Overview',
                to: '/architecture-overview',
              },
              {
                label: 'How It Works (Visual Guide)',
                to: '/how-it-works',
              },
              {
                label: 'BM25F Search Engine',
                to: '/bm25f-engine',
              },
              {
                label: 'CLI Reference',
                to: '/cli-reference',
              },
            ],
          },
          {
            title: 'AI Integration',
            items: [
              {
                label: 'Value & AI Ecosystem',
                to: '/value-and-ai-ecosystem',
              },
              {
                label: 'AI Skills & CLI Wizard',
                to: '/agent-skills-and-wizard',
              },
              {
                label: 'AGENTS.md & Setup Guide',
                to: '/agent-integration-guide',
              },
              {
                label: 'Token Economics & Learning',
                to: '/token-savings-and-learning',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} HyperSeek by Sunarmik Das. Built with Docusaurus.`,
      },
    }),
};

export default config;
