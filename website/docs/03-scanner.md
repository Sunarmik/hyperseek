---
id: scanner
title: Scanner & Workspace Traversal
sidebar_label: Scanner
slug: /scanner
---

# Scanner & Workspace Traversal

The HyperSeek Scanner (`src/scanner.mjs`) recursively traverses target directories to collect indexable files while filtering out unneeded binaries, build artifacts, lockfiles, and hidden directories.

---

## Workspace Traversal Pipeline

```
scanWorkspace(rootDir, options)
  ├── 1. Read directory contents recursively (fs.readdirSync)
  ├── 2. Skip hidden dot-directories (e.g. .git, .vscode, .cache)
  ├── 3. Filter directories against DEFAULT_EXCLUDE_DIRS (plus options.excludeDirs)
  ├── 4. Exclude standard lockfiles & hyperseek.json (plus options.excludeFiles)
  ├── 5. Match file extension against allowedExtensions (DEFAULT_EXTENSIONS or options.extensions)
  └── 6. Return Array<{ fullPath, relativePath, name, ext }>
```

---

## Default Ignore Rules & Filters

To maintain extreme indexing speed and keep index file sizes minimal, HyperSeek uses strict, zero-dependency traversal defaults:

### Excluded Directories (`DEFAULT_EXCLUDE_DIRS`)
- Package managers & build outputs: `node_modules`, `dist`, `build`, `out`, `target`, `vendor`
- Framework caches: `.cache`, `.next`, `.nuxt`, `coverage`
- VCS directories: `.git`, `.svn`, `.hg`

*Note: All directories starting with `.` (such as `.vscode`, `.idea`, `.turbo`) are automatically skipped by the scanner's dot-directory rule.*

### Excluded Files
- Lockfiles and index artifacts are excluded automatically: `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `hyperseek.json`. Additional files can be excluded via `options.excludeFiles`.

### Supported Extensions (`DEFAULT_EXTENSIONS`)
By default, HyperSeek indexes 16 high-signal documentation, configuration, and source file extensions:
- **Documentation:** `.md`, `.markdown`
- **Data & Configuration:** `.json`, `.yaml`, `.yml`
- **JavaScript Ecosystem:** `.js`, `.mjs`, `.cjs`, `.jsx`
- **TypeScript Ecosystem:** `.ts`, `.mts`, `.cts`, `.tsx`
- **Systems & Scripting:** `.py`, `.rs`, `.go`

*To index additional file types (such as `.sh`, `.sql`, or `.toml`), pass custom extensions via `options.extensions` in the API or `--extensions` where supported.*

---

## Category Depth & Taxonomy

Categories are derived during index building by `HyperSeekEngine` based on directory path segments (`categoryDepth`):

```
docs/architecture/overview.md
 │     │
 │     └─ categoryDepth = 1 => Category: "docs"
 └─ categoryDepth = 2 => Category: "docs/architecture"
```

By default, `categoryDepth = 1` groups documents by top-level directory (e.g. `src`, `docs`, `test`, `packages`), making repo-level filtering (`hseek search --category docs`) instant. Frontmatter `category` overrides directory-derived categories.

---

## Programmatic API Example

```javascript
import { scanWorkspace } from 'hyperseek';

const files = scanWorkspace('/path/to/project', {
  extensions: new Set(['.md', '.mjs', '.ts'])
});

console.log(`Discovered ${files.length} indexable files.`);
// files[0] => { fullPath: '...', relativePath: 'src/index.mjs', name: 'index.mjs', ext: '.mjs' }
```
