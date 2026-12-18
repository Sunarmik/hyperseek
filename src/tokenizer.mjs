/**
 * HyperSeek Tokenizer
 * Unicode-aware, sub-word splitting, punctuation normalization & n-gram generation.
 */

export const DEFAULT_STOP_WORDS = new Set([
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

/**
 * Splits camelCase and PascalCase identifiers into tokens
 */
export function splitIdentifier(identifier) {
  if (!identifier) return [];
  // Split on transition from lower to upper, or digits
  return identifier
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z]+)/g, "$1 $2")
    .split(/[\s_\-./\\]+/)
    .filter(Boolean);
}

/**
 * Tokenizes text with punctuation normalization and stopword elimination
 */
export function tokenize(text, stopWords = DEFAULT_STOP_WORDS) {
  if (!text || typeof text !== "string") return [];

  // Normalize Unicode and punctuation
  const normalized = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[`"'()\[\]{}<>:;,?!=*#|~^@$%&+=/\\]/g, " ");

  const rawWords = normalized.split(/\s+/).filter(Boolean);
  const tokens = [];

  for (const word of rawWords) {
    const subWords = splitIdentifier(word);
    for (const sub of subWords) {
      const clean = sub.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
      if (clean.length > 1 && !stopWords.has(clean)) {
        tokens.push(clean);
      }
    }
  }

  return tokens;
}

/**
 * Generates contiguous bi-grams for exact phrase matching
 */
export function generateBigrams(tokens) {
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}
