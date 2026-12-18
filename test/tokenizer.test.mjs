import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize, generateBigrams, splitIdentifier } from "../src/tokenizer.mjs";

test("Tokenizer: compound identifier splitting across casing and conventions", () => {
  // CamelCase & PascalCase
  assert.deepEqual(splitIdentifier("getUserById"), ["get", "User", "By", "Id"]);
  assert.deepEqual(splitIdentifier("OrderController"), ["Order", "Controller"]);
  assert.deepEqual(splitIdentifier("XMLParser"), ["XML", "Parser"]);
  assert.deepEqual(splitIdentifier("HTTPServerV2"), ["HTTP", "Server", "V2"]);
  
  // Mixed delimiters
  assert.deepEqual(splitIdentifier("auth_token_refresh"), ["auth", "token", "refresh"]);
  assert.deepEqual(splitIdentifier("data-source-provider"), ["data", "source", "provider"]);
  assert.deepEqual(splitIdentifier("path/to/file.service.ts"), ["path", "to", "file", "service", "ts"]);
});

test("Tokenizer: linguistic normalization, Unicode NFKD, and diacritics", () => {
  const tokens = tokenize("Café résumé über façade naïve");
  assert.ok(tokens.includes("cafe"), "Accented é should normalize to cafe");
  assert.ok(tokens.includes("resume"), "Accented é should normalize to resume");
  assert.ok(tokens.includes("uber"), "Umlaut ü should normalize to uber");
  assert.ok(tokens.includes("facade"), "Cedilla ç should normalize to facade");
  assert.ok(tokens.includes("naive"), "Diaeresis ï should normalize to naive");
});

test("Tokenizer: bi-gram phrase generation edge cases", () => {
  // Standard list
  assert.deepEqual(generateBigrams(["auth", "token", "exchange"]), ["auth_token", "token_exchange"]);
  // Single token returns empty array
  assert.deepEqual(generateBigrams(["single"]), []);
  // Empty input returns empty array
  assert.deepEqual(generateBigrams([]), []);
});

test("Tokenizer: defensive edge cases - non-string and empty inputs", () => {
  assert.deepEqual(tokenize(null), []);
  assert.deepEqual(tokenize(undefined), []);
  assert.deepEqual(tokenize(""), []);
  assert.deepEqual(tokenize(12345), []);
  assert.deepEqual(tokenize({}), []);
  assert.deepEqual(tokenize([]), []);
  assert.deepEqual(tokenize("   \t\n  "), []);
});

test("Tokenizer: punctuation-only and symbol-heavy strings", () => {
  assert.deepEqual(tokenize("!@#$%^&*()_+-=[]{}|;':\",./<>?"), []);
  assert.deepEqual(tokenize("=== >>> <<< +++ ---"), []);
});

test("Tokenizer: stopword elimination and word-boundary safety", () => {
  // Pure stopwords
  assert.deepEqual(tokenize("the and of in for with"), []);

  // Mixed stopwords and meaningful terms
  const tokens = tokenize("The architecture of the distributed database");
  assert.ok(tokens.includes("architecture"));
  assert.ok(tokens.includes("distributed"));
  assert.ok(tokens.includes("database"));
  assert.ok(!tokens.includes("the"));
  assert.ok(!tokens.includes("of"));
});

test("Tokenizer: BM25/bm25 case symmetry (regression for single-letter+digit acronym mangling)", () => {
  // Bug: splitIdentifier's second regex ([A-Z]+)([A-Z][a-z\d]+) used to treat a
  // single uppercase letter followed by digits (e.g. "M25") as a new PascalCase
  // word boundary, splitting "BM25" into "B" + "M25". Since single-char tokens
  // are filtered out downstream, only "m25" survived for the uppercase form,
  // while a lowercase query "bm25" tokenized cleanly to "bm25" and never matched.
  assert.deepEqual(splitIdentifier("BM25"), ["BM25"]);
  assert.deepEqual(splitIdentifier("bm25"), ["bm25"]);
  assert.deepEqual(tokenize("BM25"), ["bm25"]);
  assert.deepEqual(tokenize("bm25"), ["bm25"]);
  assert.deepEqual(tokenize("BM25"), tokenize("bm25"));

  assert.deepEqual(splitIdentifier("BM25F"), ["BM25", "F"]);
  assert.deepEqual(tokenize("BM25F"), ["bm25"]);
});

test("Tokenizer: all-caps acronym+digit terms stay intact as single tokens", () => {
  assert.deepEqual(splitIdentifier("SHA256"), ["SHA256"]);
  assert.deepEqual(splitIdentifier("AES256"), ["AES256"]);
  assert.deepEqual(splitIdentifier("GPT4"), ["GPT4"]);
  assert.deepEqual(splitIdentifier("H264"), ["H264"]);
  assert.deepEqual(splitIdentifier("MP3"), ["MP3"]);
  assert.deepEqual(splitIdentifier("OAUTH2"), ["OAUTH2"]);
  assert.deepEqual(splitIdentifier("COVID19"), ["COVID19"]);
  assert.deepEqual(splitIdentifier("IPV6"), ["IPV6"]);

  assert.deepEqual(tokenize("SHA256"), ["sha256"]);
  assert.deepEqual(tokenize("GPT4"), ["gpt4"]);
});

test("Tokenizer: acronym+PascalWord boundary splitting still works (no regression)", () => {
  assert.deepEqual(splitIdentifier("XMLParser"), ["XML", "Parser"]);
  assert.deepEqual(splitIdentifier("HTTPResponse"), ["HTTP", "Response"]);
  assert.deepEqual(splitIdentifier("URLShortener"), ["URL", "Shortener"]);
  assert.deepEqual(splitIdentifier("IOError"), ["IO", "Error"]);
  assert.deepEqual(splitIdentifier("JSONParser"), ["JSON", "Parser"]);
  assert.deepEqual(splitIdentifier("HTTPServerV2"), ["HTTP", "Server", "V2"]);

  // Acronym+digit+word compounds: digit-bearing word segment ("64Encoder",
  // "1Hash") still splits correctly since [a-z]+ (no digit needed) matches
  // the trailing lowercase run, and the digit stays attached to the acronym.
  assert.deepEqual(splitIdentifier("UTF8Encoder"), ["UTF8", "Encoder"]);
  assert.deepEqual(splitIdentifier("Base64Decoder"), ["Base64", "Decoder"]);
  assert.deepEqual(splitIdentifier("SHA1Hash"), ["SHA1", "Hash"]);
  assert.deepEqual(splitIdentifier("MD5Sum"), ["MD5", "Sum"]);
  assert.deepEqual(splitIdentifier("Log4jConfig"), ["Log4j", "Config"]);
  assert.deepEqual(splitIdentifier("Win32API"), ["Win32", "API"]);
});

