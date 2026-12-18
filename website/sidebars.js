// @ts-check

/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  tutorialSidebar: [
    {
      type: 'category',
      label: 'Core Architecture & Concepts',
      collapsible: false,
      items: [
        'architecture-overview',
        'how-it-works',
        'domain-driven-retrieval',
        'tokenizer',
        'scanner',
        'parser',
        'reference-graph',
        'bm25f-engine',
      ],
    },
    {
      type: 'category',
      label: 'Usage & API Reference',
      collapsible: false,
      items: [
        'cli-reference',
        'symbol-and-call-graphs',
        'interactive-studio-explainer',
        'library-api',
        'index-schema',
        'edge-cases-and-gotchas',
      ],
    },
    {
      type: 'category',
      label: 'AI Agents & Cost Optimization',
      collapsible: false,
      items: [
        'agent-integration-guide',
        'value-and-ai-ecosystem',
        'agent-skills-and-wizard',
        'token-savings-and-learning',
      ],
    },
    {
      type: 'category',
      label: 'Benchmarks & Case Studies',
      collapsible: false,
      items: [
        'benchmarks',
        'case-study-multi-repo',
        'verification-report',
        'release-report-v2-1-0',
        'release-report-v2-0-0',
        'release-report-v1-3-0',
        'hyperseek-vs-graphify',
        'blog-why-ai-agents-need-bm25f',
      ],
    },
  ],
};

export default sidebars;
