---
id: parser
title: Parser & Content Extraction
sidebar_label: Parser
slug: /parser
---

# Parser & Content Extraction

The HyperSeek parser (`src/parser.mjs`) converts raw file content into structured metadata representations containing titles, summaries, headings, custom fields, and code import references.

---

## File Type Parser Handlers

HyperSeek dispatches parsing based on file extension:

### 1. Markdown Parser (`parseMarkdown`)
For `.md` and `.markdown` files:
- **YAML Frontmatter Extraction:** Extracts frontmatter header demarcated by `---` delimiters using a deterministic single-pass parser (`parseYamlFrontmatter`), supporting string, boolean, list, and bracketed array syntax.
- **Title & Summary Extraction:** Title is derived from frontmatter `title` or the first `#` heading (falling back to filename). Summary is extracted from the first blockquote `>` or first descriptive line (> 20 chars, capped at 300 chars).
- **Headings Extraction:** Scans `#` through `######` headings for structural navigation.
- **Custom Metadata Isolation:** Non-standard frontmatter keys (e.g. `owner`, `tier`, `status`) are extracted from `frontmatter` into `entry.custom` during index building by `HyperSeekEngine`.

### 2. Code Parser (`parseCode`)
For programming source files (`.js`, `.mjs`, `.ts`, `.py`, `.go`, `.rs`, etc.):
- Extracts top-level module JSDoc / block comments (`/** ... */` or consecutive `// ...`) as the document summary (up to 300 characters).
- Returns `{ title: path.basename(filePath), summary, content }`.

### 3. JSON Parser (`parseJson`)
For configuration and schema files (`package.json`, `tsconfig.json`, schemas):
- Extracts `title` from `json.title`, `json.name`, `json.$id`, or filename.
- Extracts `summary` from `json.description` or version string.
- Attaches the parsed JSON object.

### 4. Reference Extraction (`extractReferences`)
A standalone extraction pass collects link targets across file types:
- **Markdown (`.md`):** Extracts wikilinks `[[target]]` and local relative links `[text](target)` (external URLs and `#anchor` links are ignored).
- **JSON (`.json`):** Traverses and extracts external `$ref` pointers.
- **JavaScript & TypeScript:** Extracts relative ES module `import` and CommonJS `require` paths (`startsWith("."): true`).

---

## Frontmatter Example

```yaml
---
title: Payment Gateway Client
summary: Handles Stripe and PayPal webhooks securely
tags: [payments, stripe, billing]
owner: checkout-team
tier: critical
---

# Payment Handler Logic
...
```

When indexed by HyperSeek:
- **Title (`name`):** `"Payment Gateway Client"`
- **Summary:** `"Handles Stripe and PayPal webhooks securely"`
- **Keywords:** `["payments", "stripe", "billing"]`
- **Custom Metadata (`custom`):** `{ owner: "checkout-team", tier: "critical" }`

---

## Programmatic API Example

```javascript
import { parseMarkdown } from 'hyperseek';

const text = `---
title: Auth API
owner: security
---
# Authentication Overview
Explains JWT validation.`;

const parsed = parseMarkdown(text, 'docs/auth.md');
console.log(parsed.title);       // "Auth API"
console.log(parsed.frontmatter);   // { title: "Auth API", owner: "security" }
console.log(parsed.headings);      // ["Authentication Overview"]
console.log(parsed.summary);       // "Explains JWT validation."
```
