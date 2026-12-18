# Contributing to HyperSeek

Contributions are welcome. Please keep changes focused and include tests for changed behavior.

## Setup

Node.js ≥ 18 is the only requirement. There are no dependencies to install.

```bash
node --version                 # >= 18.0.0
npm run prepare:hooks          # installs the pre-commit static check
npm test                       # full test suite
node --test test/engine.test.mjs   # one file
npm run check:static           # syntax, pure ESM, offline, zero-dep
node bin/hyperseek.mjs index   # local search index (git-ignored)
```

## Making a change

1. Branch from `main`: `<type>/<kebab-slug>` (`feature fix perf refactor test docs chore ci`).
2. Keep the pull request to one concern; add or update tests.
3. `npm test` and `npm run check:static` pass.
4. Commit with Conventional Commits, e.g. `fix(tokenizer): keep case symmetry for camelCase splits`.
5. Push and open a GitHub pull request. A maintainer reviews and merges.

For new CLI commands or flags, index-schema changes, and public API changes, discuss the design in an issue before implementation.

Runtime code uses Node.js built-ins only, runs offline, and supports Node.js 18 and later. Preserve backward compatibility
and avoid adding runtime dependencies.

## Reporting security issues

See [SECURITY.md](SECURITY.md).
