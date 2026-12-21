/**
 * HyperSeek Ubiquitous Language Mapper & Domain Ontology
 * Lightweight, deterministic mapping between business domains and code anchors.
 */

import fs from "node:fs";
import path from "node:path";
import { splitIdentifier } from "./tokenizer.mjs";
import { editMetadata, id, localPath, metadata } from "./domain-schema.mjs";
import { writeJsonAtomic } from "./store.mjs";

export const MAX_DOMAIN_FILE_SIZE = 262144; // 256 KB
export const MAX_ENTITIES = 2000;
export const MAX_TERMS_PER_ENTITY = 50;
export const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export const HIGH_FREQUENCY_BLOCKLIST = new Set([
  "auth", "login", "user", "token", "password", "session", "jwt",
  "test", "util", "helper", "common", "config", "data", "index",
  "get", "set", "update", "delete", "create", "service", "handler",
]);

export const DOMAIN_PRESETS = {
  fintech: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "fintech-payments",
    entities: {
      chargeback: {
        definition: "Customer disputes a processed credit card transaction via issuing bank",
        business_terms: ["dispute", "clawback", "payment reversal", "unauthorized charge", "chargeback hold"],
        team_jargon: ["PAY-DISPUTES", "recon-hold", "bad-debt ticket", "payout delay"],
        architectural_concepts: ["DisputeResolutionWorker", "SettlementReconciliationPipeline", "LedgerService", "EscrowManager"],
        code_anchors: ["applyChargebackHold", "reverseMerchantCredit", "disputeStatus", "isDisputed", "chargebackReasonCode"],
      },
      kyc_verification: {
        definition: "Customer identity verification and regulatory due diligence",
        business_terms: ["identity check", "id verification", "customer due diligence", "sanctions screening"],
        team_jargon: ["KYC-STAGE2", "cip-pass", "watchlist-hit"],
        architectural_concepts: ["IdentityVerificationService", "ComplianceAuditLogger", "SanctionsChecker"],
        code_anchors: ["verifyCustomerIdentity", "checkSanctionsList", "kycStatus", "auditCompliance"],
      },
      escrow_settlement: {
        definition: "Holding funds until transaction milestone conditions are satisfied",
        business_terms: ["escrow release", "held funds", "milestone disbursement", "custodial hold"],
        team_jargon: ["ESCROW-LOCK", "payout-gate"],
        architectural_concepts: ["EscrowManager", "DisbursementScheduler", "CustodialLedger"],
        code_anchors: ["releaseEscrowFunds", "lockCustodialDeposit", "escrowState"],
      },
    },
    acronyms: {
      KYC: "know your customer identity verification",
      AML: "anti money laundering compliance",
      ACH: "automated clearing house bank transfer",
      PBM: "pharmacy benefit manager gateway",
    },
  },
  web: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "modern-web-application",
    entities: {
      theme_preference: {
        definition: "User interface visual mode and appearance personalization",
        business_terms: ["dark mode", "light mode", "color scheme", "theme preference"],
        team_jargon: ["UI-THEME", "brand palette", "Project NightOwl"],
        architectural_concepts: ["ThemeProvider", "AppearanceManager", "useTheme"],
        code_anchors: ["applyAppearanceMode", "paletteConfig", "useTheme", "activeThemeId"],
      },
      auth_session: {
        definition: "Client-side authentication token refresh and session persistence",
        business_terms: ["session expiry", "token rotation", "keep me logged in", "refresh grant"],
        team_jargon: ["AUTH-ROTATOR", "jwt-keeper"],
        architectural_concepts: ["TokenRefreshManager", "SessionContext", "useAuth"],
        code_anchors: ["refreshAuthToken", "clearSessionCookies", "isAuthenticated"],
      },
    },
    acronyms: {
      SSR: "server side rendering",
      CSR: "client side rendering",
      DOM: "document object model",
      SPA: "single page application",
    },
  },
  health: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "healthcare-informatics",
    entities: {
      prescription_preauth: {
        definition: "Prior authorization verification between provider and pharmacy benefit manager",
        business_terms: ["prior authorization", "rx eligibility", "formulary exception", "preauth approval"],
        team_jargon: ["RX-PREAUTH", "pbm-gate", "tier-exception"],
        architectural_concepts: ["PrescriptionVerificationService", "PbmGateway", "FormularyResolver"],
        code_anchors: ["verifyPrescriptionEligibility", "submitPreauthRequest", "preauthStatus"],
      },
      ehr_patient_sync: {
        definition: "Electronic Health Record bidirectional data synchronization via FHIR standards",
        business_terms: ["patient chart sync", "clinical record export", "demographics update"],
        team_jargon: ["EHR-BRIDGE", "fhir-sync-job"],
        architectural_concepts: ["FhirAdapter", "PatientRecordSyncWorker", "ClinicalDataGateway"],
        code_anchors: ["syncPatientResource", "convertFhirBundle", "lastEhrSyncTime"],
      },
    },
    acronyms: {
      EHR: "electronic health record",
      EMR: "electronic medical record",
      FHIR: "fast healthcare interoperability resources",
      HIPAA: "health insurance portability and accountability act",
      PBM: "pharmacy benefit manager",
    },
  },
  ecommerce: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "retail-and-ecommerce",
    entities: {
      cart_abandonment: {
        definition: "Detecting and re-engaging shoppers with unpurchased items in active carts",
        business_terms: ["abandoned checkout", "cart recovery", "unpurchased cart email"],
        team_jargon: ["RECOVERY-DRIP", "cart-nudge"],
        architectural_concepts: ["CartAbandonmentWorker", "RecoveryEmailScheduler", "CheckoutSessionManager"],
        code_anchors: ["detectAbandonedCarts", "scheduleRecoveryNotification", "isCartAbandoned"],
      },
      inventory_allocation: {
        definition: "Reserving warehouse inventory stock for in-flight orders prior to fulfillment",
        business_terms: ["stock reservation", "warehouse hold", "backorder threshold", "inventory lock"],
        team_jargon: ["STOCK-RESERVE", "wms-lock"],
        architectural_concepts: ["InventoryAllocator", "StockReservationPipeline", "WarehouseFulfillmentBridge"],
        code_anchors: ["reserveStockUnits", "releaseInventoryHold", "availableStockCount"],
      },
    },
    acronyms: {
      SKU: "stock keeping unit",
      WMS: "warehouse management system",
      POS: "point of sale checkout terminal",
      B2B: "business to business commercial transactions",
    },
  },
  devops: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "cloud-infrastructure-devops",
    entities: {
      rate_limiting: {
        definition: "Inbound HTTP request throttling and token bucket quota enforcement",
        business_terms: ["api rate limit", "request throttling", "quota exhaustion", "too many requests"],
        team_jargon: ["THROTTLE-GATE", "leaky-bucket-alarm"],
        architectural_concepts: ["TokenBucketLimiter", "RateLimitMiddleware", "QuotaCounter"],
        code_anchors: ["checkRateLimit", "consumeTokenQuota", "isRateLimited"],
      },
      circuit_breaker: {
        definition: "Fault tolerance circuit breaker pattern to prevent cascading service failure",
        business_terms: ["downstream failure trip", "service isolation", "health fallback"],
        team_jargon: ["BREAKER-TRIP", "half-open-probe"],
        architectural_concepts: ["CircuitBreakerRegistry", "FaultToleranceHandler", "FallbackExecutor"],
        code_anchors: ["tripCircuitBreaker", "executeWithCircuitBreaker", "breakerState"],
      },
    },
    acronyms: {
      OOM: "out of memory process crash",
      CPU: "central processing unit compute",
      SLA: "service level agreement guarantee",
      RPC: "remote procedure call protocol",
    },
  },
  ai: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "artificial-intelligence-agents",
    entities: {
      prompt_engineering: {
        definition: "Prompt construction, system prompts, few-shot examples, and context window optimization",
        business_terms: ["prompt template", "system instructions", "context window", "few shot examples", "chain of thought"],
        team_jargon: ["AI-PROMPT", "ctx-budget", "system-directive", "prompt-chain"],
        architectural_concepts: ["PromptBuilder", "ContextWindowManager", "InstructionFormatter", "SystemPrompt"],
        code_anchors: ["buildSystemPrompt", "renderPromptTemplate", "formatUserInstructions", "estimatePromptTokens", "systemPrompt"],
      },
      model_inference: {
        definition: "LLM inference, token generation, streaming responses, and sampling hyperparameters",
        business_terms: ["model inference", "token generation", "streaming response", "temperature sampling", "completion tokens"],
        team_jargon: ["LLM-INFER", "stream-pipe", "token-drip", "model-call"],
        architectural_concepts: ["InferenceClient", "StreamTransformer", "CompletionHandler", "ModelGateway"],
        code_anchors: ["executeInference", "streamCompletionTokens", "sampleTemperature", "maxTokens", "modelId"],
      },
      retrieval_augmented_generation: {
        definition: "Grounding LLM responses using semantic search, vector embeddings, or knowledge graph context",
        business_terms: ["retrieval augmented generation", "context grounding", "document chunking", "vector retrieval", "semantic search context"],
        team_jargon: ["RAG-PIPELINE", "chunk-vault", "retrieval-grounder"],
        architectural_concepts: ["RagRetriever", "ContextGrounder", "DocumentChunker", "SemanticScorer"],
        code_anchors: ["retrieveGroundingContext", "rankCandidateChunks", "groundResponse", "calculateRelevance"],
      },
      agentic_workflow: {
        definition: "Autonomous agent cognitive reasoning loop (CREATE, ReAct, tool invocation, and reflection)",
        business_terms: ["agent reasoning loop", "tool calling", "autonomous workflow", "thought action observation", "subagent delegation"],
        team_jargon: ["AGENT-LOOP", "tool-call-gate", "react-cycle"],
        architectural_concepts: ["AgentController", "ToolDispatcher", "CognitiveReasoner", "SubagentManager"],
        code_anchors: ["executeReActLoop", "invokeSubagent", "dispatchToolCall", "evaluateStopCondition", "toolCall"],
      },
    },
    acronyms: {
      RAG: "retrieval augmented generation grounding",
      LLM: "large language model",
      RLHF: "reinforcement learning from human feedback",
      DFA: "deterministic finite automaton lexer",
    },
  },
  hyperseek: {
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
    version: 1,
    domain: "hyperseek-search-engine",
    entities: {
      bm25f_ranking: {
        definition: "Probabilistic field-weighted document relevance scoring with length normalization and coordination factor",
        business_terms: ["bm25", "bm25f", "bm25f scoring", "bm25 ranking", "bm25 scoring", "field weights", "relevance ranking", "probabilistic retrieval", "length normalization"],
        team_jargon: ["BM25", "BM25-CORE", "field-boost", "coord-multiplier"],
        architectural_concepts: ["HyperSeekEngine", "BM25FScorer", "FieldWeightMatrix"],
        code_anchors: ["buildIndex", "search", "toPublicResult", "annotateEntry", "prepareIndex"],
      },
      ubiquitous_language_mapping: {
        definition: "Domain ontology mapping business terminology, team jargon, and code anchors with 2-stage re-ranking",
        business_terms: ["ddr", "ulm", "ubiquitous language", "domain ontology", "domain driven retrieval", "code anchor", "jargon translation"],
        team_jargon: ["DDR", "ULM", "DDR-MAPPER", "anchor-probe", "polysemy-guard"],
        architectural_concepts: ["DomainOntology", "UbiquitousLanguageMapper", "checkDomainIntegrity"],
        code_anchors: ["matchEntities", "checkDomainIntegrity", "resolveDomainPath", "sanitizeAnchors", "saveDomainOntology"],
      },
      symbol_call_graph: {
        definition: "AST extraction of declared classes, functions, methods, and caller-callee invocation trees",
        business_terms: ["symbols", "symbol extraction", "call graph", "caller callee map", "function declarations", "intra file symbols"],
        team_jargon: ["SYM-TREE", "ast-regex-scanner", "call-chain"],
        architectural_concepts: ["SymbolParser", "CallGraphExtractor", "ReferenceGraph"],
        code_anchors: ["extractSymbolsAndCalls", "parseCode", "extractReferences", "findJsonPointers"],
      },
      incremental_index_cache: {
        definition: "SHA-1 content-hashed incremental workspace cache for instant delta rebuilds",
        business_terms: ["cache", "incremental indexing", "content hash cache", "delta reindexing", "workspace scanner"],
        team_jargon: ["HASH-CACHE", "dirty-skip", "sha1-scanner"],
        architectural_concepts: ["WorkspaceScanner", "IncrementalCacheManager", "IndexSerializer"],
        code_anchors: ["scanWorkspace", "saveIndex", "loadIndex", "splitIdentifier", "tokenize"],
      },
    },
    acronyms: {
      BM25: "best matching probabilistic ranking",
      BM25F: "best matching 25 field weighted probabilistic ranking",
      DDR: "domain driven retrieval",
      ULM: "ubiquitous language mapper",
      AST: "abstract syntax tree",
      ESM: "ecmascript module system",
    },
  },
};

DOMAIN_PRESETS.hseek = DOMAIN_PRESETS.hyperseek;

/**
 * Resolves path to hyperseek-domain.json in workspace.
 * Precedence: <rootDir>/hyperseek-domain.json, then <rootDir>/.hyperseek/domain.json.
 */
export function resolveDomainPath(rootDir) {
  if (!rootDir || typeof rootDir !== "string") return null;
  const primaryPath = path.resolve(rootDir, "hyperseek-domain.json");
  if (fs.existsSync(primaryPath)) return primaryPath;

  const dotfilePath = path.resolve(rootDir, ".hyperseek", "domain.json");
  if (fs.existsSync(dotfilePath)) return dotfilePath;

  return null;
}

/**
 * Strips ANSI terminal escape sequences.
 */
export function stripAnsi(text) {
  if (typeof text !== "string") return "";
  return text.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, "");
}

/**
 * Sanitizes an array of strings with deduplication, trimming, and limits.
 */
function sanitizeStringArray(arr, maxItems = MAX_TERMS_PER_ENTITY) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const result = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const clean = stripAnsi(item).trim();
    if (!clean || clean.length > 120) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(clean);
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * Sanitizes code anchors ensuring each conforms strictly to IDENTIFIER_REGEX.
 */
export function sanitizeAnchors(arr, maxItems = MAX_TERMS_PER_ENTITY) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const result = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const clean = stripAnsi(item).trim();
    if (!IDENTIFIER_REGEX.test(clean)) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(clean);
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * Safely parses domain JSON with prototype pollution prevention and complexity bounds.
 */
export function parseDomainSafely(rawJson) {
  if (!rawJson || typeof rawJson !== "string") {
    throw new Error("Invalid domain ontology: empty or non-string input");
  }

  return parseDocument(JSON.parse(rawJson));
}

function parseDocument(parsed, onInvalidMetadata) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid domain ontology: root must be a JSON object");
  }

  const cleanEntities = Object.create(null);
  const cleanAcronyms = Object.create(null);

  if (parsed.entities && typeof parsed.entities === "object" && !Array.isArray(parsed.entities)) {
    let count = 0;
    for (const [key, val] of Object.entries(parsed.entities)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;

      const entityName = stripAnsi(key).trim().toLowerCase();
      if (!entityName || entityName.length > 80 || ["constructor","prototype","__proto__"].includes(entityName)) continue;

      // Preserve established search terms even if optional rule data is broken.
      // Strict readers and writers must still surface the validation error.
      let extra;
      try {
        if (val.business_rules !== undefined) id(entityName);
        extra = metadata(val);
      } catch (error) {
        if (!onInvalidMetadata) throw error;
        onInvalidMetadata(new Error("Invalid metadata for " + entityName + ". " + error.message));
      }
      cleanEntities[entityName] = {
        ...extra,
        definition: typeof val.definition === "string" ? stripAnsi(val.definition).trim().slice(0, 300) : "",
        business_terms: sanitizeStringArray(val.business_terms),
        team_jargon: sanitizeStringArray(val.team_jargon),
        architectural_concepts: sanitizeStringArray(val.architectural_concepts),
        code_anchors: sanitizeAnchors(val.code_anchors),
      };

      count++;
      if (count >= MAX_ENTITIES) break;
    }
  }

  if (parsed.acronyms && typeof parsed.acronyms === "object" && !Array.isArray(parsed.acronyms)) {
    for (const [k, v] of Object.entries(parsed.acronyms)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (typeof v !== "string") continue;

      const cleanKey = stripAnsi(k).trim();
      // Acronym constraint: >= 3 chars or entirely uppercase
      const isUpper = cleanKey === cleanKey.toUpperCase() && /^[A-Z0-9_-]+$/.test(cleanKey);
      if (cleanKey.length < 2 || (!isUpper && cleanKey.length < 3)) continue;

      cleanAcronyms[cleanKey] = stripAnsi(v).trim().toLowerCase().slice(0, 150);
    }
  }

  const cleanLanguages = Array.isArray(parsed.languages)
    ? sanitizeStringArray(parsed.languages, 50)
    : [];
  const cleanExtensions = Array.isArray(parsed.extensions)
    ? sanitizeStringArray(parsed.extensions, 50)
    : [];

  const cleanEnrichments = Object.create(null);
  if (parsed.enrichments && typeof parsed.enrichments === "object" && !Array.isArray(parsed.enrichments)) {
    for (const [k, v] of Object.entries(parsed.enrichments)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        cleanEnrichments[k] = v;
      }
    }
  }

  const cleanPipelines = Array.isArray(parsed.pipelines) ? parsed.pipelines : [];

  return {
    domain: typeof parsed.domain === "string" ? stripAnsi(parsed.domain).trim() : "unspecified",
    version: parsed.version || 1,
    entities: cleanEntities,
    acronyms: cleanAcronyms,
    languages: cleanLanguages,
    extensions: cleanExtensions,
    enrichments: cleanEnrichments,
    pipelines: cleanPipelines,
  };
}

/**
 * Loads and parses the domain file from rootDir if present.
 * Uses resolveDomainPath to check rootDir/hyperseek-domain.json, then rootDir/.hyperseek/domain.json.
 * Validates with parseDomainSafely and respects MAX_DOMAIN_FILE_SIZE cap.
 * Returns parsed domain object, or null if absent or invalid.
 * @param {string} rootDir
 * @returns {object|null}
 */
export function loadDomain(rootDir) {
  const filePath = resolveDomainPath(rootDir);
  if (!filePath) return null;
  try {
    const stats = fs.statSync(filePath);
    if (stats.size > MAX_DOMAIN_FILE_SIZE) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return parseDomainSafely(raw);
  } catch {
    return null;
  }
}

/**
 * Saves domain ontology atomically to targetPath using a temporary sibling file and renameSync.
 */
export function saveDomainOntology(targetPath, data) {
  if (!targetPath || typeof targetPath !== "string") {
    throw new Error("Target file path is required");
  }

  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const payload = {
    ...data,
    $schema: data.$schema || "https://hyperseek.dev/schemas/domain-v1.json",
    version: data.version || 1,
    domain: data.domain || "custom",
    languages: sanitizeStringArray(data.languages || [], 50),
    extensions: sanitizeStringArray(data.extensions || [], 50),
    entities: {},
    acronyms: {},
  };

  // Populate sorted entities
  const sortedEntityKeys = Object.keys(data.entities || {}).sort();
  for (const k of sortedEntityKeys) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    payload.entities[k] = data.entities[k];
  }

  // Populate sorted acronyms
  const sortedAcronymKeys = Object.keys(data.acronyms || {}).sort();
  for (const k of sortedAcronymKeys) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    payload.acronyms[k] = data.acronyms[k];
  }

  writeDomain(targetPath, payload);
}

function writeDomain(targetPath, payload) {
  const serialized = JSON.stringify(payload, null, 2) + "\n";
  if (Buffer.byteLength(serialized, "utf8") > MAX_DOMAIN_FILE_SIZE) {
    throw new Error(`Domain ontology exceeds ${MAX_DOMAIN_FILE_SIZE} bytes limit. Cannot save.`);
  }

  writeJsonAtomic(targetPath, payload);
}

/**
 * Audits domain keywords against high-frequency terms.
 */
export function auditDomainKeywords(entities) {
  const warnings = [];
  for (const [entityName, entity] of Object.entries(entities || {})) {
    for (const term of entity.business_terms || []) {
      if (HIGH_FREQUENCY_BLOCKLIST.has(term.toLowerCase())) {
        warnings.push({
          entity: entityName,
          term,
          severity: "HIGH",
          message: `Entity "${entityName}" maps high-frequency term "${term}". This may hijack generic searches.`,
        });
      }
    }
  }
  return warnings;
}

// Use the same structural keys for validation and retrieval. A prose title
// such as "Return Counter" can be configured as the identifier ReturnCounter.
function visitAnchorKeys(entry, visit) {
  const file = entry.file || entry.name || "";
  visit(path.parse(file).name.toLowerCase());
  for (const symbol of entry.symbols || []) {
    if (typeof symbol === "string") visit(symbol.toLowerCase());
  }
  if (entry.name !== path.basename(file) || entry.headings?.length) {
    for (const label of [entry.name, ...(entry.headings || [])]) {
      if (typeof label === "string") visit(label.toLowerCase().replace(/\s+/g, ""));
    }
  }
}

/**
 * Checks domain integrity against indexed symbols and files in hyperseek.json.
 */
export function checkDomainIntegrity(domainPath, indexPath) {
  if (!fs.existsSync(domainPath)) {
    return { valid: false, error: `Domain file not found: ${domainPath}` };
  }
  if (!fs.existsSync(indexPath)) {
    return { valid: false, error: `Index file not found: ${indexPath}. Run 'hseek index' first.` };
  }

  try {
    const stats = fs.statSync(domainPath);
    if (stats.size > MAX_DOMAIN_FILE_SIZE) {
      return { valid: false, error: `Domain file exceeds 256KB limit (${stats.size} bytes).` };
    }
  } catch (err) {
    return { valid: false, error: `Cannot read domain file stats: ${err.message}` };
  }

  let domainData;
  try {
    const raw = fs.readFileSync(domainPath, "utf8");
    domainData = parseDomainSafely(raw);
  } catch (err) {
    return { valid: false, error: `Malformed domain file: ${err.message}` };
  }

  let indexData;
  try {
    indexData = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  } catch (err) {
    return { valid: false, error: `Malformed index file: ${err.message}` };
  }

  const keys = new Set();
  for (const entry of indexData.entries || []) visitAnchorKeys(entry, key => keys.add(key));

  const deadAnchors = [];
  const verifiedAnchors = [];

  for (const [entityName, entity] of Object.entries(domainData.entities)) {
    for (const anchor of entity.code_anchors || []) {
      const lower = anchor.toLowerCase();
      if (keys.has(lower)) {
        verifiedAnchors.push({ entity: entityName, anchor });
      } else {
        deadAnchors.push({
          entity: entityName,
          anchor,
          message: `Code anchor "${anchor}" in entity "${entityName}" was not found in any indexed symbol, filename, title or heading.`,
        });
      }
    }
  }

  const keywordWarnings = auditDomainKeywords(domainData.entities);

  return {
    valid: true,
    domain: domainData.domain,
    entityCount: Object.keys(domainData.entities).length,
    acronymCount: Object.keys(domainData.acronyms).length,
    verifiedAnchorCount: verifiedAnchors.length,
    deadAnchorCount: deadAnchors.length,
    deadAnchors,
    keywordWarnings,
  };
}

const TEST_INTENT = /^(?:tests?|specs?|mocks?|fixtures?)$/i;
const TERM_FILLERS = new Set(["their", "a", "the", "an"]);

function singularWord(word) {
  if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + "y";
  if (/(ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  if (/[a-z]s$/.test(word) && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

// Keep particles like "out" in "log out" while splitting identifiers as the tokenizer does.
function termWords(text) {
  return splitIdentifier(text).map(word => word.toLowerCase());
}

export function hasTestIntent(word) {
  return TEST_INTENT.test(word);
}

// Category order is independent of the order in the domain file.
const EXACT = 3;
const UNORDERED = 2;
const EXPANDED = 1;

function matchesIdentifier(term, key, query) {
  return query.tokens.has(term) || (key.includes(" ") && query.phrase.includes(` ${key} `));
}

export function matchesExpansion(term, expansion) {
  return expansion.includes(term) || term.includes(expansion);
}

function businessMatch(term, key, required, query) {
  if (matchesIdentifier(term, key, query) ||
      (/[ _-]/.test(term) && query.normalized.includes(` ${term.replace(/[-_]/g, " ")} `))) {
    return EXACT;
  }
  if (required.length && required.every(word => query.words.has(singularWord(word)))) return UNORDERED;
  if (query.expansions.some(exp => matchesExpansion(term, exp))) return EXPANDED;
  return 0;
}

function jargonMatch(term, key, _required, query) {
  if (matchesIdentifier(term, key, query)) return EXACT;
  if (term.includes(" ") || term.includes("-")) {
    return query.lower.includes(term) || query.normalized.includes(term.replace(/[-_]/g, " ")) ? EXACT : 0;
  }
  return 0;
}

// Retain one eligible winner. More meaningful words win within a category,
// then normalized spelling and finally the original spelling break ties.
function bestTerm(terms, query, match) {
  let best = null;
  for (const term of terms || []) {
    const words = termWords(term);
    if (query.wantsTests && !words.some(hasTestIntent)) continue;
    const key = words.join(" ");
    const required = words.filter(word => !TERM_FILLERS.has(word));
    const kind = match(term.toLowerCase(), key, required, query);
    if (!kind || (best && kind < best.kind)) continue;
    const size = required.length;
    if (!best || kind > best.kind || size > best.size ||
        (size === best.size && (key < best.key || (key === best.key && term < best.term)))) {
      best = { term, kind, size, key };
    }
  }
  return best?.term;
}

/**
 * DomainOntology: Memory cache, loader and evaluator.
 */
export class DomainOntology {
  constructor(workspaceDir, options = {}) {
    this.workspaceDir = workspaceDir || "";
    this.options = options;
    this.filePath = this.workspaceDir ? path.join(this.workspaceDir, "hyperseek-domain.json") : null;
    this.reset();
  }

  /**
   * Resets all in-memory domain state to defaults.
   */
  reset() {
    this.entities = Object.create(null);
    this.acronyms = Object.create(null);
    this.languages = [];
    this.extensions = [];
    this.document = {};
    this.metadataError = null;
    this.domain = "unspecified";
    this.loaded = false;
    this.mtimeMs = 0;
  }

  /**
   * Lazily loads and parses domain file if present. Fails soft if missing.
   */
  load() {
    if (!this.workspaceDir) {
      this.reset();
      return false;
    }
    const resolved = resolveDomainPath(this.workspaceDir);
    if (!resolved) {
      this.reset();
      this.filePath = path.join(this.workspaceDir, "hyperseek-domain.json");
      return false;
    }
    this.filePath = resolved;

    try {
      localPath(this.workspaceDir, path.relative(this.workspaceDir, this.filePath));
      const stats = fs.statSync(this.filePath);
      if (!stats.isFile()) throw new Error("Expected a domain file");
      if (stats.size > MAX_DOMAIN_FILE_SIZE) {
        console.warn(`⚠️ [hyperseek] ${path.basename(this.filePath)} exceeds 256KB limit (${stats.size} bytes). Skipping domain mapping.`);
        this.reset();
        return false;
      }

      if (this.loaded && stats.mtimeMs === this.mtimeMs) {
        return true; // Cache hit
      }

      const raw = fs.readFileSync(this.filePath, "utf8");
      this.document = JSON.parse(raw);
      this.metadataError = null;
      const parsed = parseDocument(this.document, error => { this.metadataError ??= error; });
      this.domain = parsed.domain;
      this.entities = parsed.entities;
      this.acronyms = parsed.acronyms;
      this.languages = parsed.languages || [];
      this.extensions = parsed.extensions || [];
      this.mtimeMs = stats.mtimeMs;
      this.loaded = true;
      return true;
    } catch (err) {
      console.warn(`⚠️ [hyperseek] Failed to load domain file: ${err.message}`);
      this.reset();
      return false;
    }
  }

  /**
   * Atomically saves in-memory entities and acronyms to disk.
   */
  save(targetPath = null) {
    const savePath = targetPath || this.filePath || (this.workspaceDir ? path.join(this.workspaceDir, "hyperseek-domain.json") : "hyperseek-domain.json");
    this.assertWritable(savePath);
    this.filePath = savePath;
    saveDomainOntology(savePath, {
      ...this.document,
      domain: this.domain,
      languages: this.languages,
      extensions: this.extensions,
      entities: Object.fromEntries(Object.entries(this.entities).map(([key,entity])=>
        [key,{...this.document.entities?.[key],...entity}])),
      acronyms: this.acronyms,
    });
    this.document = JSON.parse(fs.readFileSync(savePath,"utf8"));
    this.mtimeMs = fs.statSync(savePath).mtimeMs;
    this.loaded = true;
  }

  assertWritable(file) {
    localPath(this.workspaceDir || ".", path.relative(this.workspaceDir || ".", file));
    if (fs.existsSync(file) && !this.loaded) throw new Error("Refusing to overwrite an unreadable domain");
    this.assertValidDocument();
  }

  assertValidDocument() {
    if (this.metadataError) throw this.metadataError;
    const doc = this.document;
    const object = value => value && typeof value === "object" && !Array.isArray(value);
    if ((doc.version !== undefined && doc.version !== 1) ||
        (doc.entities !== undefined && (!object(doc.entities) ||
         Object.keys(doc.entities).length !== Object.keys(parseDocument(doc).entities).length))) {
      throw new Error("Unsupported or malformed domain document");
    }
  }

  // Edit the original document so omitted fields and extensions round-trip unchanged.
  editEntity(name, patch) {
    const key = stripAnsi(name).trim().toLowerCase();
    if (!key || key.length > 80 || ["__proto__", "constructor", "prototype"].includes(key)) {
      throw new Error("Forbidden entity name");
    }
    this.reset();
    this.load();
    this.assertWritable(this.filePath);
    if (patch?.rule || patch?.business_rules) {
      id(key);
    }
    const doc = this.loaded ? this.document : {version:1, domain:"unspecified", acronyms:{}};
    const entities = {...doc.entities};
    const original = Object.keys(entities).find(k => k.trim().toLowerCase() === key);
    if (patch === null) {
      if (!original) return false;
      delete entities[original];
    } else {
      if (!original && Object.keys(entities).length >= MAX_ENTITIES) throw new Error("Entity limit reached");
      const changes = {};
      for (const field of ["business_terms","team_jargon","architectural_concepts"]) {
        if (patch[field] !== undefined) changes[field] = sanitizeStringArray(patch[field]);
      }
      if (patch.code_anchors !== undefined) changes.code_anchors = sanitizeAnchors(patch.code_anchors);
      if (patch.definition !== undefined) changes.definition = stripAnsi(patch.definition).trim().slice(0, 300);
      for (const field of ["scope","owner","business_rules","relationships","rule"]) {
        if (patch[field] !== undefined) changes[field] = patch[field];
      }
      entities[original || key] = editMetadata(original ? entities[original] : {}, changes);
    }
    writeDomain(this.filePath, {...doc, entities});
    this.reset();
    this.load();
    return patch === null ? true : this.entities[key];
  }

  addEntity(name, entityData) {
    return this.editEntity(name, entityData);
  }

  removeEntity(name) {
    if (!name || typeof name !== "string") return false;
    return this.editEntity(name, null);
  }

  /**
   * Matches query tokens and raw query against active entities.
   * Prefer exact business terms, then require all their non-filler words.
   */
  matchEntities(queryTokens, rawQuery) {
    return this.resolveEntities(queryTokens, rawQuery, { forSearch: true });
  }

  // Knowledge lookup recognizes the concept before choosing which evidence
  // to present. Only ranking excludes implementation mappings on test queries.
  resolveEntities(queryTokens, rawQuery, { forSearch = false } = {}) {
    if (!this.load()) return [];
    if ((!queryTokens || queryTokens.length === 0) && !rawQuery) return [];

    const raw = (rawQuery || "").trim();
    const lower = raw.toLowerCase();
    const inputTokens = (queryTokens || []).map(t => t.toLowerCase());
    const tokens = new Set(inputTokens);
    const rawWords = lower.match(/[\p{L}\p{N}]+/gu) || [];
    const wantsTests = inputTokens.some(hasTestIntent) || rawWords.some(hasTestIntent);
    // Only expand identifiers for explicit test intent. Reintroducing stop words
    // inside ordinary identifiers would activate previously unrelated mappings.
    const parts = (wantsTests || !forSearch) ? termWords(raw.replace(/[^\p{L}\p{N}]+/gu, " ")) : rawWords;
    const query = {
      lower,
      normalized: ` ${lower.replace(/[-_]/g, " ")} `,
      phrase: ` ${parts.join(" ")} `,
      tokens,
      words: new Set([...tokens, ...parts].map(singularWord)),
      wantsTests: forSearch && wantsTests,
      expansions: [],
    };
    for (const [acr, exp] of Object.entries(this.acronyms || {})) {
      const key = acr.toLowerCase();
      if (tokens.has(key) || lower === key) query.expansions.push(exp.toLowerCase());
    }

    const matched = [];
    for (const [entityName, entity] of Object.entries(this.entities || {})) {
      let matchedTerm = bestTerm(entity.business_terms, query, businessMatch)
        ?? bestTerm(entity.team_jargon, query, jargonMatch);
      if (!matchedTerm && (!query.wantsTests || termWords(entityName).some(hasTestIntent))) {
        const name = entityName.toLowerCase();
        const key = name.replace(/_/g, " ");
        if (matchesIdentifier(name, key, query) || query.normalized.includes(` ${key} `)) {
          matchedTerm = entityName;
        }
      }
      if (matchedTerm) matched.push({ name: entityName, matchedTerm, ...entity });
    }
    return matched;
  }

  /**
   * Find exact targets independently of query vocabulary. Count files, not
   * occurrences: a class and its filename can describe the same declaration.
   */
  resolveAnchors(entries, entities) {
    const targets = new Map();
    for (const entity of entities) {
      for (const anchor of entity.code_anchors || []) {
        const key = anchor.toLowerCase();
        if (!targets.has(key)) targets.set(key, { anchor, entity: entity.name, files: new Set() });
      }
    }
    const hits = new Map();
    if (!targets.size) return hits;
    for (const entry of entries) {
      visitAnchorKeys(entry, key => targets.get(key)?.files.add(entry));
    }
    for (const { anchor, entity, files } of targets.values()) {
      for (const entry of files) {
        const unique = files.size === 1;
        if (!hits.has(entry) || (unique && !hits.get(entry).unique)) {
          hits.set(entry, { anchor, entity, unique, multiplier: 1.50, type: "code_anchor" });
        }
      }
    }
    return hits;
  }

  /**
   * Computes domain affinity multiplier for candidate document entry.
   * Probes precomputed entry symbols and filename with zero allocations.
   */
  computeAffinityMultiplier(entry, matchedEntities) {
    if (!matchedEntities || matchedEntities.length === 0 || !entry) {
      return { multiplier: 1.0, anchor: null, entity: null, type: null };
    }

    const entrySymbols = entry._symbolSet || new Set((entry.symbols || []).map((s) => s.toLowerCase()));
    if (!entry._symbolSet) entry._symbolSet = entrySymbols;

    const baseName = (entry.name || "").toLowerCase();

    for (const entity of matchedEntities) {
      // 1. Primary Code Anchor check: 1.50x
      for (const anchor of entity.code_anchors || []) {
        const lowerAnchor = anchor.toLowerCase();
        if (entrySymbols.has(lowerAnchor) || baseName.startsWith(lowerAnchor) || baseName === `${lowerAnchor}.ts` || baseName === `${lowerAnchor}.js` || baseName === `${lowerAnchor}.mjs`) {
          return {
            multiplier: 1.50,
            anchor,
            entity: entity.name,
            type: "code_anchor",
          };
        }
      }

      // 2. Secondary Architectural Concept check: 1.25x
      for (const arch of entity.architectural_concepts || []) {
        const lowerArch = arch.toLowerCase();
        if (entrySymbols.has(lowerArch) || baseName.includes(lowerArch)) {
          return {
            multiplier: 1.25,
            anchor: arch,
            entity: entity.name,
            type: "architectural_concept",
          };
        }
      }
    }

    return { multiplier: 1.0, anchor: null, entity: null, type: null };
  }
}
