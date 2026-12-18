import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  LanguageRegistry,
  createDefaultRegistry,
  defaultLanguageRegistry,
  resolveIntraFileCalls,
} from "../src/languages.mjs";
import { scanWorkspace } from "../src/scanner.mjs";
import { extractSymbolsAndCalls, extractReferences, parseCode } from "../src/parser.mjs";
import { HyperSeekEngine } from "../src/engine.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

test("LanguageRegistry: default registry contains all built-in language strategies", () => {
  const registry = defaultLanguageRegistry;
  const expectedLanguages = [
    "javascript",
    "typescript",
    "python",
    "java",
    "kotlin",
    "rust",
    "go",
    "c_cpp",
    "markdown",
    "json",
    "yaml",
  ];

  for (const langId of expectedLanguages) {
    const lang = registry.get(langId);
    assert.ok(lang, `Registry should contain strategy for '${langId}'`);
    assert.equal(lang.id, langId);
  }
});

test("LanguageRegistry: extension lookups are case-insensitive and normalize dots", () => {
  const registry = defaultLanguageRegistry;

  assert.equal(registry.getByExtension(".java")?.id, "java");
  assert.equal(registry.getByExtension("JAVA")?.id, "java");
  assert.equal(registry.getByExtension(".Py")?.id, "python");
  assert.equal(registry.getByExtension("rs")?.id, "rust");
  assert.equal(registry.getByExtension(".Go")?.id, "go");
  assert.equal(registry.getByExtension(".KT")?.id, "kotlin");
  assert.equal(registry.getByExtension(".cpp")?.id, "c_cpp");
  assert.equal(registry.getByExtension(".unknown"), null);
  assert.equal(registry.getByExtension(""), null);
});

test("LanguageRegistry: getAllExtensions returns comprehensive set of extensions", () => {
  const exts = defaultLanguageRegistry.getAllExtensions();

  assert.ok(exts.has(".js"));
  assert.ok(exts.has(".ts"));
  assert.ok(exts.has(".py"));
  assert.ok(exts.has(".java"));
  assert.ok(exts.has(".kt"));
  assert.ok(exts.has(".kts"));
  assert.ok(exts.has(".rs"));
  assert.ok(exts.has(".go"));
  assert.ok(exts.has(".c"));
  assert.ok(exts.has(".cpp"));
  assert.ok(exts.has(".md"));
  assert.ok(exts.has(".json"));
  assert.ok(exts.has(".yaml"));
});

test("LanguageRegistry: getExtensionsForLanguages resolves specific language sets", () => {
  const registry = defaultLanguageRegistry;
  const javaExts = registry.getExtensionsForLanguages(["java"]);
  assert.deepEqual(javaExts, [".java"]);

  const multiExts = registry.getExtensionsForLanguages(["rust", "go"]);
  assert.ok(multiExts.includes(".rs"));
  assert.ok(multiExts.includes(".go"));

  const emptyExts = registry.getExtensionsForLanguages(["nonexistent"]);
  assert.deepEqual(emptyExts, []);
});

test("LanguageRegistry: isCodeExtension distinguishes code from non-code formats", () => {
  const registry = defaultLanguageRegistry;

  assert.equal(registry.isCodeExtension(".java"), true);
  assert.equal(registry.isCodeExtension(".rs"), true);
  assert.equal(registry.isCodeExtension(".go"), true);
  assert.equal(registry.isCodeExtension(".py"), true);
  assert.equal(registry.isCodeExtension(".ts"), true);
  assert.equal(registry.isCodeExtension(".md"), false);
  assert.equal(registry.isCodeExtension(".json"), false);
  assert.equal(registry.isCodeExtension(".yaml"), false);
  assert.equal(registry.isCodeExtension(".xyz"), false);
});

test("LanguageRegistry: register and unregister custom language strategies", () => {
  const registry = createDefaultRegistry();

  const customStrategy = {
    id: "solidity",
    name: "Solidity",
    extensions: [".sol"],
    isCode: true,
    extractSymbolsAndCalls(content) {
      const match = content.match(/contract\s+([A-Za-z0-9_]+)/);
      return {
        symbols: match ? [match[1]] : [],
        calls: {},
      };
    },
  };

  registry.register(customStrategy);
  assert.equal(registry.getByExtension(".sol")?.id, "solidity");
  assert.ok(registry.getAllExtensions().has(".sol"));

  const result = registry.extractSymbolsAndCalls("contract TokenStore {}", "Token.sol");
  assert.deepEqual(result.symbols, ["TokenStore"]);

  const unregistered = registry.unregister("solidity");
  assert.equal(unregistered, true);
  assert.equal(registry.getByExtension(".sol"), null);
  assert.ok(!registry.getAllExtensions().has(".sol"));
});

test("Java Strategy: symbol extraction, method declarations, and intra-file call chains", () => {
  const javaCode = `
package com.hyperseek.demo;

import java.util.List;
import com.hyperseek.service.PaymentClient;

public class OrderProcessor {
    private PaymentClient paymentClient;

    public void processOrder(String orderId) {
        validateOrder(orderId);
        executePayment(orderId);
    }

    private void validateOrder(String orderId) {
        // Validation logic
    }

    public boolean executePayment(String orderId) {
        return true;
    }
}
`;

  const { symbols, calls } = extractSymbolsAndCalls(javaCode, "OrderProcessor.java");
  assert.ok(symbols.includes("OrderProcessor"), "Should extract class name");
  assert.ok(symbols.includes("processOrder"), "Should extract public method");
  assert.ok(symbols.includes("validateOrder"), "Should extract private method");
  assert.ok(symbols.includes("executePayment"), "Should extract boolean method");

  assert.ok(calls["processOrder"]?.includes("validateOrder"), "processOrder calls validateOrder");
  assert.ok(calls["processOrder"]?.includes("executePayment"), "processOrder calls executePayment");

  const refs = extractReferences(javaCode, ".java", "OrderProcessor.java");
  assert.ok(refs.includes("java.util.List"));
  assert.ok(refs.includes("com.hyperseek.service.PaymentClient"));
});

test("Kotlin Strategy: functions, classes, and calls extraction", () => {
  const ktCode = `
package com.demo

import kotlin.math.max

class UserViewModel {
    fun loadUser(id: String) {
        fetchFromApi(id)
    }

    private fun fetchFromApi(id: String) {
        println(id)
    }
}
`;

  const { symbols, calls } = extractSymbolsAndCalls(ktCode, "UserViewModel.kt");
  assert.ok(symbols.includes("UserViewModel"));
  assert.ok(symbols.includes("loadUser"));
  assert.ok(symbols.includes("fetchFromApi"));
  assert.ok(calls["loadUser"]?.includes("fetchFromApi"));

  const refs = extractReferences(ktCode, ".kt", "UserViewModel.kt");
  assert.ok(refs.includes("kotlin.math.max"));
});

test("Rust Strategy: fn, struct, enum, trait declarations and module calls", () => {
  const rustCode = `
//! Fast search indexing engine in Rust.
use std::collections::HashMap;

pub struct IndexEngine {
    docs: HashMap<String, String>,
}

impl IndexEngine {
    pub fn build_index(&mut self) {
        self.tokenize_corpus();
    }

    fn tokenize_corpus(&self) {
        // Tokenize
    }
}
`;

  const { symbols, calls } = extractSymbolsAndCalls(rustCode, "engine.rs");
  assert.ok(symbols.includes("IndexEngine"));
  assert.ok(symbols.includes("build_index"));
  assert.ok(symbols.includes("tokenize_corpus"));
  assert.ok(calls["build_index"]?.includes("tokenize_corpus"));

  const parsed = parseCode(rustCode, "engine.rs");
  assert.ok(parsed.summary.includes("Fast search indexing engine in Rust"));

  const refs = extractReferences(rustCode, ".rs", "engine.rs");
  assert.ok(refs.includes("std::collections::HashMap"));
});

test("Go Strategy: func, type struct, and intra-file invocation mapping", () => {
  const goCode = `
package main

import (
    "fmt"
    "net/http"
)

type ServerConfig struct {
    Port int
}

func StartServer(cfg ServerConfig) {
    initRoutes()
}

func initRoutes() {
    fmt.Println("Routes ready")
}
`;

  const { symbols, calls } = extractSymbolsAndCalls(goCode, "main.go");
  assert.ok(symbols.includes("ServerConfig"));
  assert.ok(symbols.includes("StartServer"));
  assert.ok(symbols.includes("initRoutes"));
  assert.ok(calls["StartServer"]?.includes("initRoutes"));

  const refs = extractReferences(goCode, ".go", "main.go");
  assert.ok(refs.includes("fmt"));
  assert.ok(refs.includes("net/http"));
});

test("C/C++ Strategy: struct, class, functions and include resolution", () => {
  const cppCode = `
#include <iostream>
#include "indexer.h"

class CacheManager {
public:
    void clearCache() {
        resetBuffer();
    }
    void resetBuffer() {
        // clear
    }
};
`;

  const { symbols, calls } = extractSymbolsAndCalls(cppCode, "cache.cpp");
  assert.ok(symbols.includes("CacheManager"));
  assert.ok(symbols.includes("clearCache"));
  assert.ok(symbols.includes("resetBuffer"));
  assert.ok(calls["clearCache"]?.includes("resetBuffer"));

  const refs = extractReferences(cppCode, ".cpp", "cache.cpp");
  assert.ok(refs.includes("iostream"));
  assert.ok(refs.includes("indexer.h"));
});

test("Scanner: options.languages restricts workspace scan dynamically", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-lang-scan-");
  try {
    writeFixtureFile(dir, "src/Main.java", "public class Main {}");
    writeFixtureFile(dir, "src/lib.rs", "fn lib() {}");
    writeFixtureFile(dir, "src/app.py", "def app(): pass");
    writeFixtureFile(dir, "docs/guide.md", "# Guide");

    // Scan only Java files via options.languages
    const javaFiles = scanWorkspace(dir, {
      languages: ["java"],
    });
    const javaRel = javaFiles.map((f) => f.relativePath);
    assert.deepEqual(javaRel, ["src/Main.java"]);

    // Scan Rust and Python files
    const polyglotFiles = scanWorkspace(dir, {
      languages: ["rust", "python"],
    });
    const polyRel = polyglotFiles.map((f) => f.relativePath).sort();
    assert.deepEqual(polyRel, ["src/app.py", "src/lib.rs"]);
  } finally {
    cleanup();
  }
});

test("HyperSeekEngine: builds index and searches polyglot repository with Java and Rust", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-polyglot-engine-");
  try {
    writeFixtureFile(
      dir,
      "src/PaymentService.java",
      `/**
 * Enterprise Payment Processing Service for Credit Cards.
 */
public class PaymentService {
    public void authorizeTransaction() {
        verifyCard();
    }
    private void verifyCard() {}
}`
    );

    writeFixtureFile(
      dir,
      "src/crypto_worker.rs",
      `//! Rust Cryptography Service for Payment Signatures.
pub struct CryptoSigner;

impl CryptoSigner {
    pub fn sign_payload() {}
}`
    );

    const engine = new HyperSeekEngine({ rootDir: dir });
    const entries = engine.buildIndex();

    assert.equal(entries.length, 2);

    const javaEntry = entries.find((e) => e.file.endsWith(".java"));
    assert.ok(javaEntry);
    assert.ok(javaEntry.symbols?.includes("PaymentService"));
    assert.ok(javaEntry.symbols?.includes("authorizeTransaction"));
    assert.ok(javaEntry.calls?.["authorizeTransaction"]?.includes("verifyCard"));
    assert.ok(javaEntry.summary.includes("Enterprise Payment Processing Service"));

    const rustEntry = entries.find((e) => e.file.endsWith(".rs"));
    assert.ok(rustEntry);
    assert.ok(rustEntry.symbols?.includes("CryptoSigner"));
    assert.ok(rustEntry.symbols?.includes("sign_payload"));

    // BM25F search queries across polyglot files
    const results = engine.search("PaymentService");
    assert.ok(results.length > 0);
    assert.equal(results[0].entry.file, "src/PaymentService.java");

    const rustResults = engine.search("CryptoSigner");
    assert.ok(rustResults.length > 0);
    assert.equal(rustResults[0].entry.file, "src/crypto_worker.rs");
  } finally {
    cleanup();
  }
});

test("HyperSeekEngine: respects hyperseek-domain.json configured languages and extensions", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-langs-");
  try {
    writeFixtureFile(dir, "src/Service.java", "public class Service {}");
    writeFixtureFile(dir, "src/script.py", "def run(): pass");
    writeFixtureFile(dir, "src/main.rs", "fn main() {}");

    // domain config specifying only "java"
    writeFixtureFile(
      dir,
      "hyperseek-domain.json",
      JSON.stringify({
        version: 1,
        domain: "financial-services",
        languages: ["java"],
        entities: {},
      })
    );

    const engine = new HyperSeekEngine({ rootDir: dir });
    const entries = engine.buildIndex();

    assert.equal(entries.length, 1);
    assert.equal(entries[0].file, "src/Service.java");
  } finally {
    cleanup();
  }
});

test("Defensive: LanguageRegistry handles null, non-string, and malformed inputs gracefully", () => {
  const registry = defaultLanguageRegistry;

  assert.deepEqual(registry.extractSymbolsAndCalls("", ""), { symbols: [], calls: {} });
  assert.deepEqual(registry.extractSymbolsAndCalls(null, "test.ts"), { symbols: [], calls: {} });
  assert.deepEqual(registry.extractSymbolsAndCalls("export class A {}", null), { symbols: [], calls: {} });
  assert.deepEqual(registry.extractReferences(null, ".js"), []);
  assert.deepEqual(registry.extractReferences("import './a';", null), []);
  assert.equal(registry.parseDocstring(null, ".java"), "");

  assert.throws(() => {
    registry.register(null);
  }, /non-null object/);

  assert.throws(() => {
    registry.register({ id: "invalid" });
  }, /requires a string 'name'/);
});

test("Regression (PR-03): Custom language registry is utilized end-to-end by HyperSeekEngine", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-custom-registry-probe-");
  try {
    const customRegistry = createDefaultRegistry();
    customRegistry.register({
      id: "solidity",
      name: "Solidity",
      extensions: [".sol"],
      isCode: true,
      parseDocstring: () => "Solidity smart contract implementation",
      extractSymbolsAndCalls: () => ({
        symbols: ["TokenContract", "transfer", "mint"],
        calls: { transfer: ["mint"] },
      }),
      extractReferences: () => ["contracts/IERC20.sol"],
    });

    writeFixtureFile(dir, "contracts/Token.sol", `
contract TokenContract {
  function transfer() public { mint(); }
}
`);
    writeFixtureFile(dir, "contracts/IERC20.sol", `interface IERC20 {}`);

    const engine = new HyperSeekEngine({ rootDir: dir, registry: customRegistry });
    const entries = engine.buildIndex();

    assert.equal(entries.length, 2);
    const solEntry = entries.find((e) => e.file === "contracts/Token.sol");
    assert.ok(solEntry);
    assert.equal(solEntry.file, "contracts/Token.sol");
    assert.equal(solEntry.summary, "Solidity smart contract implementation");
    assert.deepEqual(solEntry.symbols, ["TokenContract", "transfer", "mint"]);
    assert.deepEqual(solEntry.calls, { transfer: ["mint"] });
    assert.deepEqual(solEntry.references, ["contracts/IERC20.sol"]);
  } finally {
    cleanup();
  }
});

test("Regression (PR-04): Configuration precedence matrix strictly enforced without unioning", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-precedence-matrix-");
  try {
    writeFixtureFile(dir, "src/App.java", "public class App {}");
    writeFixtureFile(dir, "src/main.rs", "fn main() {}");
    writeFixtureFile(dir, "src/index.js", "console.log('hi');");
    writeFixtureFile(dir, "src/script.py", "print('hi')");

    // Scanner level: explicit extensions must NOT union with languages
    const scanned = scanWorkspace(dir, {
      extensions: [".java"],
      languages: ["python", "rust"],
    });
    assert.equal(scanned.length, 1);
    assert.equal(scanned[0].name, "App.java");

    // Engine level test 1: domain config vs file config
    writeFixtureFile(
      dir,
      "hyperseek.config.json",
      JSON.stringify({ languages: ["javascript"] })
    );
    writeFixtureFile(
      dir,
      "hyperseek-domain.json",
      JSON.stringify({
        version: 1,
        domain: "test-domain",
        languages: ["rust"],
        entities: {},
      })
    );

    const engineDomainPriority = new HyperSeekEngine({ rootDir: dir });
    const entriesDomain = engineDomainPriority.buildIndex();
    assert.equal(entriesDomain.length, 1, "Domain config must take priority over file config");
    assert.equal(entriesDomain[0].file, "src/main.rs");

    // Engine level test 2: scanOptions.extensions supersedes scanOptions.languages & domain config
    const entriesExts = engineDomainPriority.buildIndex({
      extensions: [".java"],
      languages: ["python"],
    });
    assert.equal(entriesExts.length, 1, "scanOptions.extensions must take top priority");
    assert.equal(entriesExts[0].file, "src/App.java");

    // Engine level test 3: domain extensions vs domain languages
    writeFixtureFile(
      dir,
      "hyperseek-domain.json",
      JSON.stringify({
        version: 1,
        domain: "test-domain",
        extensions: [".py"],
        languages: ["rust"],
        entities: {},
      })
    );
    const engineDomainExts = new HyperSeekEngine({ rootDir: dir });
    const entriesDomainExts = engineDomainExts.buildIndex();
    assert.equal(entriesDomainExts.length, 1, "domain.extensions must take priority over domain.languages");
    assert.equal(entriesDomainExts[0].file, "src/script.py");
  } finally {
    cleanup();
  }
});

test("Regression (R2-02): Custom registry updates bypass stale cached analysis on identical content", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-custom-reg-cache-");
  try {
    writeFixtureFile(dir, "src/Token.sol", "contract TokenStore { function transfer() public {} }");

    // Strategy A extracts contract name as symbol
    const registryA = new LanguageRegistry();
    registryA.register({
      id: "solidity",
      name: "Solidity",
      extensions: [".sol"],
      isCode: true,
      parseDocstring: () => "Strategy A description",
      extractSymbolsAndCalls: () => ({ symbols: ["TokenStore_A"], calls: {} }),
      extractReferences: () => [],
    });

    const engineA = new HyperSeekEngine({ rootDir: dir, registry: registryA });
    engineA.buildIndex();
    engineA.saveIndex();

    const hitA = engineA.entries.find((e) => e.file === "src/Token.sol");
    assert.ok(hitA);
    assert.deepEqual(hitA.symbols, ["TokenStore_A"]);
    assert.equal(hitA.summary, "Strategy A description");

    // Strategy B extracts differently on unchanged file content
    const registryB = new LanguageRegistry();
    registryB.register({
      id: "solidity",
      name: "Solidity",
      extensions: [".sol"],
      isCode: true,
      parseDocstring: () => "Strategy B description",
      extractSymbolsAndCalls: () => ({ symbols: ["TokenStore_B", "transfer_B"], calls: {} }),
      extractReferences: () => [],
    });

    const engineB = new HyperSeekEngine({ rootDir: dir, registry: registryB });
    engineB.loadIndex();
    engineB.buildIndex(); // Rebuild with unchanged file content

    const hitB = engineB.entries.find((e) => e.file === "src/Token.sol");
    assert.ok(hitB);
    assert.deepEqual(hitB.symbols, ["TokenStore_B", "transfer_B"], "Must use Strategy B symbols rather than stale cached symbols");
    assert.equal(hitB.summary, "Strategy B description", "Must use Strategy B summary rather than stale cached summary");
  } finally {
    cleanup();
  }
});

test("Language Spec (P-07): Cache invalidation across registry swap via registry_fingerprint provenance", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-reg-provenance-");
  try {
    writeFixtureFile(dir, "src/contract.sol", "contract MyContract {}");

    // Engine A with custom registry produces CUSTOM_STALE symbols and saves index
    const customReg = new LanguageRegistry();
    customReg.register({
      id: "solidity",
      name: "Solidity",
      extensions: [".sol"],
      isCode: true,
      parseDocstring: () => "custom-summary",
      extractSymbolsAndCalls: () => ({ symbols: ["CUSTOM_STALE"], calls: {} }),
      extractReferences: () => [],
    });

    const engineA = new HyperSeekEngine({ rootDir: dir, registry: customReg });
    engineA.buildIndex();
    engineA.saveIndex();

    // Verify index on disk contains registry_fingerprint
    const indexPath = path.join(dir, "hyperseek.json");
    const savedData = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    assert.ok(savedData.registry_fingerprint, "Saved index must record registry_fingerprint");
    assert.equal(savedData.registry_fingerprint, customReg.getFingerprint());

    // Engine B with default registry must reject cache with mismatched registry_fingerprint
    const engineB = new HyperSeekEngine({ rootDir: dir });
    engineB.loadIndex();
    engineB.buildIndex();

    // In default registry, .sol is not a registered language, so it must NOT reuse CUSTOM_STALE
    const entryB = engineB.entries.find((e) => e.file === "src/contract.sol");
    assert.equal(entryB, undefined, "Default registry must not retain unsupported custom-registry entries from stale cache");
  } finally {
    cleanup();
  }
});

test("Language Spec (P-08): Java package-private methods and C++ specifier declarations extracted", () => {
  // Java package-private method declarations
  const javaCode = `
class ServiceHelper {
    void helper() {
        doInternalWork();
    }
    int compute(int x) {
        return x * 2;
    }
    public static void main(String[] args) {}
}
`;
  const javaRes = extractSymbolsAndCalls(javaCode, "ServiceHelper.java");
  assert.ok(javaRes.symbols.includes("helper"), "Must extract package-private void helper()");
  assert.ok(javaRes.symbols.includes("compute"), "Must extract package-private int compute()");
  assert.ok(javaRes.symbols.includes("main"), "Must extract public static void main()");

  // C++ static, inline, virtual, and qualified functions
  const cppCode = `
class Calculator {
    static void helper() { doWork(); }
    inline int compute() { return 42; }
    virtual bool check() const { return true; }
    int Calculator::process(int x) override { return x; }
};
`;
  const cppRes = extractSymbolsAndCalls(cppCode, "Calculator.cpp");
  assert.ok(cppRes.symbols.includes("helper"), "Must extract static void helper()");
  assert.ok(cppRes.symbols.includes("compute"), "Must extract inline int compute()");
  assert.ok(cppRes.symbols.includes("check"), "Must extract virtual bool check()");
  assert.ok(cppRes.symbols.includes("process"), "Must extract Calculator::process()");
});

test("Language Spec (P-09): Re-registering strategy atomically cleans up previous name and extension mappings", () => {
  const reg = new LanguageRegistry();
  reg.register({
    id: "polyglot_test",
    name: "OldName",
    extensions: [".old_ext"],
    extractSymbolsAndCalls: () => ({ symbols: [], calls: {} }),
  });

  assert.ok(reg.getByExtension(".old_ext"), "Old extension must be mapped initially");
  assert.ok(reg.get("oldname"), "Old name must be mapped initially");

  // Re-register with the same ID but new name and new extension
  reg.register({
    id: "polyglot_test",
    name: "NewName",
    extensions: [".new_ext"],
    extractSymbolsAndCalls: () => ({ symbols: [], calls: {} }),
  });

  assert.equal(reg.getByExtension(".old_ext"), null, "Old extension must be removed on replacement");
  assert.equal(reg.get("oldname"), null, "Old name must be removed on replacement");
  assert.ok(reg.getByExtension(".new_ext"), "New extension must be mapped");
  assert.ok(reg.get("newname"), "New name must be mapped");

  // Unregistering the replacement removes new mappings cleanly
  const removed = reg.unregister("polyglot_test");
  assert.equal(removed, true);
  assert.equal(reg.getByExtension(".new_ext"), null);
  assert.equal(reg.get("newname"), null);
});

test("Language Spec: extended fingerprint incorporates package version and tokenizer source", () => {
  const reg = new LanguageRegistry();
  const fp = reg.getFingerprint();
  assert.ok(/^[0-9a-f]{40}$/.test(fp), "Fingerprint must be a 40-character sha1 hex string");

  const fpV1 = reg.getFingerprint({ packageVersion: "1.0.0" });
  const fpV2 = reg.getFingerprint({ packageVersion: "2.0.0" });
  assert.notEqual(fpV1, fpV2, "Different package versions must produce different fingerprints");

  const fpTok1 = reg.getFingerprint({ tokenizerSource: "export function tokenize() { return 1; }" });
  const fpTok2 = reg.getFingerprint({ tokenizerSource: "export function tokenize() { return 2; }" });
  assert.notEqual(fpTok1, fpTok2, "Different tokenizer source code must produce different fingerprints");
});

test("Language Spec: cache invalidation triggered on package version change", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-fp-inval-");
  try {
    writeFixtureFile(dir, "src/index.js", "function hello() { return 'world'; }");
    const reg1 = new LanguageRegistry();
    const engine1 = new HyperSeekEngine({ rootDir: dir, registry: reg1 });
    engine1.buildIndex();
    engine1.saveIndex();

    const indexPath = path.join(dir, "hyperseek.json");
    const savedData = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    assert.equal(savedData.registry_fingerprint, reg1.getFingerprint());

    // Engine with registry simulating package version change
    const reg2 = new LanguageRegistry();
    reg2.getFingerprint = () => "changed_fingerprint_hash_due_to_pkg_version";
    const engine2 = new HyperSeekEngine({ rootDir: dir, registry: reg2 });

    const prevEntries = engine2._readPreviousEntriesForCache(indexPath);
    assert.equal(prevEntries.size, 0, "Cache must be rejected when fingerprint diverges");
  } finally {
    cleanup();
  }
});

