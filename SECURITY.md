# HyperSeek Security Policy & Adversarial Threat Model

> **Security & Offline Invariants for Low-Level Search Architecture**
> Mechanically enforced by `scripts/ci/static.mjs` (offline, zero-dep, bundle isolation); the rest is checked in MR review and by adversarial tests.

---

## 1. Security Posture & Architecture Invariants

HyperSeek operates at the lowest runtime layer—an ultra-fast, local search and indexing engine powering AI agent workflows. It runs directly on user workstations, developer laptops, and air-gapped enterprise build environments. Because HyperSeek executes in privileged local execution contexts and processes untrusted user repositories, the following security invariants are non-negotiable:

### 1.1 The 100% Offline & Air-Gapped Invariant

- **Strict Invariant**: HyperSeek must function **100% offline**.
- The codebase must never make network socket calls, DNS lookups, telemetry pings, or HTTP/HTTPS requests.
- Permitted modules: Node.js standard modules (`node:fs`, `node:path`, `node:crypto`, `node:child_process`, `node:os`).
- **Forbidden APIs**:
  - `fetch` / `globalThis.fetch`
  - `http` / `node:http`
  - `https` / `node:https`
  - `net` / `node:net`
  - `tls` / `node:tls`
  - `dgram` / `node:dgram`
  - `dns` / `node:dns`
  - `WebSocket` / `globalThis.WebSocket`
- **Violation Severity**: **CRITICAL (P0)**. Any addition of network communication is an immediate blocker.

### 1.2 Zero External Runtime Dependencies

- Supply-chain security is guaranteed by eliminating third-party npm runtime dependencies entirely.
- `package.json` must maintain `"dependencies": {}`.
- This ensures zero risk of malicious upstream packages, dependency confusion attacks, or transitive vulnerabilities.

### 1.3 Package Bundle Whitelist & Distributable Tooling Isolation (SEC-BUNDLE-10 & SEC-LEAKY-IMPORT-11)

- **Strict Invariant**: Downloadable package distributions, tarballs, and CLI installations must be strictly confined to production runtime deliverables.
- `package.json`'s `files` allowlist must strictly contain only `["bin", "src", "README.md", "LICENSE"]`.
- All internal development, review, and agent governance infrastructure (`.agents/`, `.session/`, `scripts/`, `docs/`, `spec/`, `website/`) is forbidden from package distribution.
- Production code in `src/` and `bin/` is forbidden from importing internal tooling modules (`SEC-LEAKY-IMPORT-11`).
- **Automated Enforcement**: `scripts/ci/static.mjs` (pre-commit on staged content, and the CI `static` job) rejects a `files` entry outside this allowlist and any `src/`/`bin/` import that resolves outside `src/` or `bin/`.

---

## 2. Threat Model & Defensive Mitigations

### 2.1 Path Traversal & Filesystem Confinement (CWE-22)

- **Threat**: Malicious repositories, symlinks, or search queries attempting to access files outside the workspace root (e.g. `../../etc/passwd` or `~/.ssh/id_rsa`).
- **Mitigations**:
  - All file path resolutions must be anchored relative to the workspace root using `path.resolve()`.
  - Directory traversers (`src/scanner.mjs`) must verify that resolved targets remain within the allowed root directory boundary.
  - Symlink traversals outside the repository boundary are ignored or rejected.

### 2.2 Subprocess & Command Injection Hardening (CWE-78)

- **Threat**: Shell metacharacters (`|`, `;`, `&`, `$`, backticks) in filenames, branch names, or git references causing remote command execution during git inspection or review scripts.
- **Mitigations**:
  - Never execute shell commands via string interpolation:
    ```js
    // Prohibited (Command Injection Vulnerability)
    exec(`git diff ${userRef}`);
    ```
  - Always use array-based argument vectors via `execFileSync` or `execFile` with shell execution disabled:
    ```js
    // Correct (Hardened Subprocess Call)
    execFileSync("git", ["diff", userRef], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    ```

### 2.3 Regular Expression Denial of Service (ReDoS) (CWE-1333)

- **Threat**: Catastrophic backtracking in regular expressions caused by nested quantifiers or overlapping alternations (e.g. `(a+)+`), freezing the Node event loop on crafted query inputs.
- **Mitigations**:
  - All regular expressions in `src/tokenizer.mjs`, `src/parser.mjs`, and `src/ontology.mjs` must run in linear time $O(n)$.
  - Nested quantifiers are strictly prohibited.
  - Regular expressions accepting user search queries or file content must be audited before merging.

### 2.4 Memory Exhaustion & Unbounded Buffers (CWE-400)

- **Threat**: Massive single files (multi-gigabyte logs, minified assets, zip bombs) causing heap out-of-memory crashes (`JavaScript heap out of memory`).
- **Mitigations**:
  - File indexing applies a strict character cap via `bodyCap` (default 12,000 characters). Content beyond this cap is truncated safely without reading the remainder into heap.
  - Domain ontology files (`hyperseek-domain.json`) are stat-checked before loading and hard-capped at 256 KB ($262,144\text{ bytes}$). Files exceeding this limit are skipped with a warning.

### 2.5 Prototype Pollution Defense (CWE-1321)

- **Threat**: Malformed JSON documents or YAML frontmatter containing `__proto__`, `constructor`, or `prototype` keys altering base Object prototypes.
- **Mitigations**:
  - Inverted index structures and term frequency counters use `Object.create(null)` instead of plain `{}` literals.
  - Parsed ontology keys and metadata attributes are sanitized to reject proto keys.

### 2.6 Merge Approval

Changes to `main` require maintainer review. Automated reviews are advisory.

---

## 3. Automated Checks

```bash
npm run check:static   # node scripts/ci/static.mjs
```

It rejects, in `src/` and `bin/`:

1. Imports other than `node:*` builtins and relative paths inside `src/`/`bin/` (zero-dep, no tooling leaks).
2. Network builtins (`http`, `https`, `http2`, `net`, `tls`, `dgram`, `dns`) and network globals (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`).
3. CommonJS (`require(`, `module.exports`).

And in `package.json`: runtime dependencies, and `files` entries outside `bin`, `src`, `README.md`, `LICENSE`.
Subprocess hardening (§2.2), ReDoS (§2.3), memory caps (§2.4) and prototype pollution (§2.5) are checked in pull request review
and by the adversarial tests in `test/domain-security.test.mjs` and `test/resilience-and-edgecases.test.mjs`.

---

## 4. Vulnerability Disclosure & Offline Remediation

If you discover a security vulnerability in HyperSeek:

- Please do not disclose the vulnerability in a public issue or pull request.
- Use GitHub private vulnerability reporting when available, or email [sunarmikdas15@gmail.com](mailto:sunarmikdas15@gmail.com).
- Include reproduction steps and the affected version so the issue can be investigated.
