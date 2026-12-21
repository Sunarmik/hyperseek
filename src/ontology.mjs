/**
 * HyperSeek Ubiquitous Language Mapper & Domain Ontology
 * Lightweight, deterministic mapping between business domains and code anchors.
 */

import fs from "node:fs";
import path from "node:path";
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

  const parsed = JSON.parse(rawJson);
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
      if (!entityName || entityName.length > 80) continue;

      cleanEntities[entityName] = {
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
    $schema: "https://hyperseek.dev/schemas/domain-v1.json",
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

  const indexedSymbols = new Set();
  const indexedFiles = new Set();

  for (const entry of indexData.entries || []) {
    if (entry.name) indexedFiles.add(entry.name.toLowerCase());
    for (const sym of entry.symbols || []) {
      if (typeof sym === "string") indexedSymbols.add(sym.toLowerCase());
    }
  }

  const deadAnchors = [];
  const verifiedAnchors = [];

  for (const [entityName, entity] of Object.entries(domainData.entities)) {
    for (const anchor of entity.code_anchors || []) {
      const lower = anchor.toLowerCase();
      if (indexedSymbols.has(lower) || indexedFiles.has(lower)) {
        verifiedAnchors.push({ entity: entityName, anchor });
      } else {
        deadAnchors.push({
          entity: entityName,
          anchor,
          message: `Code anchor "${anchor}" in entity "${entityName}" was not found in any indexed file symbol or filename.`,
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

const TERM_FILLERS = new Set(["their", "a", "the", "an"]);

function singularWord(word) {
  if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + "y";
  if (/(ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  if (/[a-z]s$/.test(word) && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

function matchesBusinessWords(term, queryWords) {
  const words = term.toLowerCase().split(/[\s_-]+/).filter(w => w && !TERM_FILLERS.has(w));
  return words.length > 0 && words.every(w => queryWords.has(singularWord(w)));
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
      const stats = fs.statSync(this.filePath);
      if (stats.size > MAX_DOMAIN_FILE_SIZE) {
        console.warn(`⚠️ [hyperseek] ${path.basename(this.filePath)} exceeds 256KB limit (${stats.size} bytes). Skipping domain mapping.`);
        this.reset();
        return false;
      }

      if (this.loaded && stats.mtimeMs === this.mtimeMs) {
        return true; // Cache hit
      }

      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = parseDomainSafely(raw);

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
    this.filePath = savePath;
    saveDomainOntology(savePath, {
      domain: this.domain,
      languages: this.languages,
      extensions: this.extensions,
      entities: this.entities,
      acronyms: this.acronyms,
    });
    this.mtimeMs = fs.statSync(savePath).mtimeMs;
    this.loaded = true;
  }

  /**
   * Adds or updates an entity.
   */
  addEntity(name, entityData) {
    if (!name || typeof name !== "string") {
      throw new Error("Entity name is required");
    }
    const cleanName = stripAnsi(name).trim().toLowerCase();
    if (cleanName === "__proto__" || cleanName === "constructor" || cleanName === "prototype") {
      throw new Error(`Forbidden entity name: ${cleanName}`);
    }

    this.load(); // Ensure existing state loaded

    const businessTerms = sanitizeStringArray(entityData.business_terms || []);
    const teamJargon = sanitizeStringArray(entityData.team_jargon || []);
    const architecturalConcepts = sanitizeStringArray(entityData.architectural_concepts || []);
    const codeAnchors = sanitizeAnchors(entityData.code_anchors || []);

    this.entities[cleanName] = {
      definition: typeof entityData.definition === "string" ? stripAnsi(entityData.definition).trim().slice(0, 300) : "",
      business_terms: businessTerms,
      team_jargon: teamJargon,
      architectural_concepts: architecturalConcepts,
      code_anchors: codeAnchors,
    };

    this.save();
    return this.entities[cleanName];
  }

  /**
   * Removes an entity by name.
   */
  removeEntity(name) {
    if (!name || typeof name !== "string") return false;
    const cleanName = stripAnsi(name).trim().toLowerCase();
    this.load();
    if (!this.entities[cleanName]) return false;
    delete this.entities[cleanName];
    this.save();
    return true;
  }

  /**
   * Matches query tokens and raw query against active entities.
   * Prefer exact business terms, then require all their non-filler words.
   */
  matchEntities(queryTokens, rawQuery) {
    if (!this.load()) return [];
    if ((!queryTokens || queryTokens.length === 0) && !rawQuery) return [];

    const lowerRaw = (rawQuery || "").toLowerCase().trim();
    const normRaw = ` ${lowerRaw.replace(/[-_]/g, " ")} `;
    const qTokens = (queryTokens || []).map((t) => t.toLowerCase());
    const qTokenSet = new Set(qTokens);
    // Search tokenization drops words like "out" that distinguish "log out" from "log".
    const rawWords = lowerRaw.match(/[\p{L}\p{N}]+/gu) || [];
    const queryWords = new Set([...qTokens, ...rawWords].map(singularWord));

    // 1. Exact Acronym Expansion (No fuzzy prefix/stem collisions)
    const expandedPhrases = [];
    for (const [acr, exp] of Object.entries(this.acronyms || {})) {
      const lowerAcr = acr.toLowerCase();
      if (qTokenSet.has(lowerAcr) || lowerRaw === lowerAcr) {
        expandedPhrases.push(exp.toLowerCase());
      }
    }

    const matched = [];

    for (const [entityName, entity] of Object.entries(this.entities || {})) {
      let activated = false;
      let matchedTerm = null;

      // 2. Business Terms Gate (Exact phrase or exact token)
      for (const term of entity.business_terms || []) {
        const lowerTerm = term.toLowerCase();
        if (lowerTerm.includes(" ") || lowerTerm.includes("-")) {
          const normTerm = lowerTerm.replace(/[-_]/g, " ");
          if (lowerRaw.includes(lowerTerm) || normRaw.includes(` ${normTerm} `) || normRaw.includes(normTerm)) {
            activated = true;
            matchedTerm = term;
            break;
          }
        } else {
          if (qTokenSet.has(lowerTerm)) {
            activated = true;
            matchedTerm = term;
            break;
          }
        }
      }

      if (!activated) {
        matchedTerm = entity.business_terms?.find(term => matchesBusinessWords(term, queryWords));
        activated = Boolean(matchedTerm);
      }

      // 3. Acronym Expanded Phrase Gate (Exact phrase match with business terms)
      if (!activated && expandedPhrases.length > 0) {
        for (const exp of expandedPhrases) {
          for (const term of entity.business_terms || []) {
            const lowerTerm = term.toLowerCase();
            if (exp.includes(lowerTerm) || lowerTerm.includes(exp)) {
              activated = true;
              matchedTerm = term;
              break;
            }
          }
          if (activated) break;
        }
      }

      // 4. Team Jargon Gate (Hyphen-tolerant exact phrase or exact token)
      if (!activated) {
        for (const jargon of entity.team_jargon || []) {
          const lowerJargon = jargon.toLowerCase();
          if (lowerJargon.includes(" ") || lowerJargon.includes("-")) {
            const normJargon = lowerJargon.replace(/[-_]/g, " ");
            if (lowerRaw.includes(lowerJargon) || normRaw.includes(` ${normJargon} `) || normRaw.includes(normJargon)) {
              activated = true;
              matchedTerm = jargon;
              break;
            }
          } else {
            if (qTokenSet.has(lowerJargon)) {
              activated = true;
              matchedTerm = jargon;
              break;
            }
          }
        }
      }

      // 5. Exact Entity Name Gate (Exact match on token or normalized name)
      if (!activated) {
        const normEntity = entityName.toLowerCase().replace(/_/g, " ");
        if (qTokenSet.has(entityName.toLowerCase()) || normRaw.includes(` ${normEntity} `)) {
          activated = true;
          matchedTerm = entityName;
        }
      }

      if (activated) {
        matched.push({ name: entityName, matchedTerm, ...entity });
      }
    }

    return matched;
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
