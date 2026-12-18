import React from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';

import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <h1 className="hero__title">{siteConfig.title}</h1>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/architecture-overview">
            Explore Architecture & Docs ⚡
          </Link>
          <Link
            className="button button--outline button--secondary button--lg"
            style={{ marginLeft: '1rem' }}
            to="/agent-integration-guide">
            AI Agent Setup (AGENTS.md) 🤖
          </Link>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout
      title={`${siteConfig.title} - Zero-Dependency Semantic Search`}
      description="Ultra-fast zero-dependency semantic search and knowledge graph engine for codebases">
      <HomepageHeader />
      <main className="container" style={{ padding: '3rem 1rem' }}>
        <div className="row">
          <div className="col col--4">
            <h3>⚡ Query-Driven BM25F</h3>
            <p>
              Precomputed token strings & field lengths eliminate global inverted index rebuilding. Search 32,000 files in under 800ms.
            </p>
          </div>
          <div className="col col--4">
            <h3>🤖 AI Agent Optimization</h3>
            <p>
              Saves 90%+ prompt tokens compared to grep file dumps. Self-improving persistent feedback loop via <code>hseek annotate</code> & <code>hseek feedback</code>.
            </p>
          </div>
          <div className="col col--4">
            <h3>📦 Multi-Repo Knowledge Graph</h3>
            <p>
              Discover multi-repository boundaries, workspace language distribution, and file reference graphs with <code>hseek manifest</code> & <code>hseek refs</code>.
            </p>
          </div>
        </div>
        <div className="row" style={{ marginTop: '2rem' }}>
          <div className="col col--4">
            <h3>🌐 Domain-Driven Retrieval (DDR)</h3>
            <p>
              Bridge business terms, team jargon, and technical code via <code>hseek domain</code>. 1.50x deterministic code anchor affinity boost & zero-hit fallback probes.
            </p>
          </div>
          <div className="col col--4">
            <h3>🌳 Symbol & Call Graphs</h3>
            <p>
              Pinpoint declared classes, methods, and intra-file invocation chains in &lt; 1ms with <code>hseek symbols</code> without loading thousands of lines of raw code.
            </p>
          </div>
          <div className="col col--4">
            <h3>🛡️ Zero Dependencies & SDLC</h3>
            <p>
              100% native Node.js ESM builtins, zero runtime bloat, and automated SDLC governance with Definition of Done verification.
            </p>
          </div>
        </div>
      </main>
    </Layout>
  );
}
