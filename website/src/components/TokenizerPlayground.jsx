import React, { useState } from 'react';

const DEFAULT_STOP_WORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and",
  "any", "are", "aren't", "as", "at", "be", "because", "been", "before", "being",
  "below", "between", "both", "but", "by", "can", "cannot", "could", "couldn't",
  "did", "didn't", "do", "does", "doesn't", "doing", "don't", "down", "during",
  "each", "few", "for", "from", "further", "had", "hadn't", "has", "hasn't",
  "have", "haven't", "having", "he", "her", "here", "hers", "herself", "him",
  "himself", "his", "how", "i", "if", "in", "into", "is", "isn't", "it", "it's",
  "its", "itself", "let's", "me", "more", "most", "mustn't", "my", "myself",
  "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "ought",
  "our", "ours", "ourselves", "out", "over", "own", "same", "shan't", "she",
  "should", "shouldn't", "so", "some", "such", "than", "that", "the", "their",
  "theirs", "them", "themselves", "then", "there", "these", "they", "this",
  "those", "through", "to", "too", "under", "until", "up", "very", "was",
  "wasn't", "we", "were", "weren't", "what", "when", "where", "which", "while",
  "who", "whom", "why", "with", "won't", "would", "wouldn't", "you", "your",
  "yours", "yourself", "yourselves"
]);

function splitIdentifier(identifier) {
  if (!identifier) return [];
  return identifier
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z\d]+)/g, "$1 $2")
    .split(/[\s_\-./\\]+/)
    .filter(Boolean);
}

function tokenize(text) {
  if (!text || typeof text !== "string") return [];
  const normalized = text
    .normalize("NFKD")
    .replace(/[`"'()\[\]{}<>:;,?!=*#|~^@$%&+=/\\]/g, " ");

  const rawWords = normalized.split(/\s+/).filter(Boolean);
  const tokens = [];

  for (const word of rawWords) {
    const subWords = splitIdentifier(word);
    for (const sub of subWords) {
      const clean = sub.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
      if (clean.length > 1 && !DEFAULT_STOP_WORDS.has(clean)) {
        tokens.push(clean);
      }
    }
  }
  return tokens;
}

function generateBigrams(tokens) {
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

export default function TokenizerPlayground() {
  const [inputText, setInputText] = useState("HyperSeekEngine parses camelCaseIdentifiers and markdown-formatted docs!");

  const tokens = tokenize(inputText);
  const bigrams = generateBigrams(tokens);

  return (
    <div className="playground-card">
      <h3>⚡ Live Tokenizer & Subword Playground</h3>
      <p>Type any code identifier or technical prose below to observe real-time identifier splitting, stopword removal, and bi-gram phrase generation:</p>
      
      <label htmlFor="tokenizer-input">Input Text:</label>
      <input
        id="tokenizer-input"
        type="text"
        value={inputText}
        onChange={(e) => setInputText(e.target.value)}
        placeholder="Enter identifier or phrase..."
      />

      <div style={{ marginTop: '1rem' }}>
        <strong>Normalized Subword Tokens ({tokens.length}):</strong>
        <div style={{ marginTop: '0.5rem' }}>
          {tokens.length > 0 ? (
            tokens.map((tok, idx) => (
              <span key={idx} className="playground-pill">{tok}</span>
            ))
          ) : (
            <em>No valid tokens generated (all stopwords or filtered out)</em>
          )}
        </div>
      </div>

      <div style={{ marginTop: '1rem' }}>
        <strong>Generated Bi-Grams ({bigrams.length}):</strong>
        <div style={{ marginTop: '0.5rem' }}>
          {bigrams.length > 0 ? (
            bigrams.map((bg, idx) => (
              <span key={idx} className="playground-pill" style={{ background: '#2563eb' }}>{bg}</span>
            ))
          ) : (
            <em>At least 2 tokens are required to generate bi-grams</em>
          )}
        </div>
      </div>
    </div>
  );
}
