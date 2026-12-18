import React, { useState } from 'react';

const FIELD_CONFIGS = {
  path: { label: "File Path (Weight = 8.0, b = 0.3)", weight: 8.0, b: 0.3 },
  name: { label: "File Name (Weight = 6.0, b = 0.3)", weight: 6.0, b: 0.3 },
  keywords: { label: "Custom Keywords (Weight = 4.5, b = 0.3)", weight: 4.5, b: 0.3 },
  summary: { label: "Summary (Weight = 3.5, b = 0.5)", weight: 3.5, b: 0.5 },
  headings: { label: "Headings (Weight = 3.0, b = 0.4)", weight: 3.0, b: 0.4 },
  body: { label: "Body Content (Weight = 1.0, b = 0.75)", weight: 1.0, b: 0.75 },
};

export default function BM25FCalculator() {
  const [termFreq, setTermFreq] = useState(2);
  const [selectedField, setSelectedField] = useState('path');
  const [docLength, setDocLength] = useState(150);
  const [avgLength, setAvgLength] = useState(200);
  const [totalDocs, setTotalDocs] = useState(1000);
  const [docFreq, setDocFreq] = useState(10);
  const [signal, setSignal] = useState('none'); // 'none', 'positive', 'negative'

  const k1 = 1.2;
  const { weight: fieldWeight, b } = FIELD_CONFIGS[selectedField];

  // IDF calculation: Math.log(1 + (N - df + 0.5) / (df + 0.5))
  const idf = Math.log(1 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5));
  
  // Composite TF per BM25F: (weight * tf) / (1 - b + b * (len / avglen))
  const normLen = docLength / (avgLength || 1);
  const compositeTf = (fieldWeight * termFreq) / (1 - b + b * normLen);
  const tfComponent = (compositeTf * (k1 + 1)) / (k1 + compositeTf);

  let rawScore = idf * tfComponent;
  
  let multiplier = 1.0;
  if (signal === 'positive') multiplier = 1.3;
  if (signal === 'negative') multiplier = 0.5;

  const finalScore = rawScore * multiplier;

  return (
    <div className="playground-card">
      <h3>🧮 Interactive BM25F Score Calculator & Multiplier Playground</h3>
      <p>Tweak scoring parameters below to see how BM25F field weighting, IDF, and agent feedback multipliers dynamically calculate document search rank:</p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
        <div>
          <label>Field (Weight & b):</label>
          <select 
            value={selectedField} 
            onChange={(e) => setSelectedField(e.target.value)}
            style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'var(--ifm-background-color)', color: 'var(--ifm-font-color-base)' }}
          >
            {Object.entries(FIELD_CONFIGS).map(([key, config]) => (
              <option key={key} value={key}>{config.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label>Agent Feedback Signal:</label>
          <select 
            value={signal} 
            onChange={(e) => setSignal(e.target.value)}
            style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'var(--ifm-background-color)', color: 'var(--ifm-font-color-base)' }}
          >
            <option value="none">Neutral (1.0x)</option>
            <option value="positive">Positive Signal (1.3x Multiplier)</option>
            <option value="negative">Negative Signal (0.5x Multiplier)</option>
          </select>
        </div>

        <div>
          <label>Term Frequency (tf in field): {termFreq}</label>
          <input 
            type="range" 
            min="1" 
            max="20" 
            value={termFreq} 
            onChange={(e) => setTermFreq(parseInt(e.target.value))} 
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label>Document Frequency (df across corpus): {docFreq}</label>
          <input 
            type="range" 
            min="1" 
            max="500" 
            value={docFreq} 
            onChange={(e) => setDocFreq(parseInt(e.target.value))} 
            style={{ width: '100%' }}
          />
        </div>
      </div>

      <div style={{ background: 'var(--ifm-background-color)', padding: '1rem', borderRadius: '6px', borderLeft: '4px solid var(--ifm-color-primary)' }}>
        <div><strong>Calculated IDF:</strong> {idf.toFixed(4)}</div>
        <div><strong>Normalized Composite TF:</strong> {compositeTf.toFixed(2)}</div>
        <div><strong>Raw BM25F Score:</strong> {rawScore.toFixed(4)}</div>
        <div><strong>Applied Signal Multiplier:</strong> {multiplier}x</div>
        <div style={{ marginTop: '0.5rem', fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--ifm-color-primary)' }}>
          Final Calculated Score: {finalScore.toFixed(4)}
        </div>
      </div>
    </div>
  );
}
