import React, { useState, useRef, useEffect } from 'react';
import Mermaid from '@theme/Mermaid';

export default function DiagramViewer({ diagram, title }) {
  const [scale, setScale] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const dragStart = useRef({ x: 0, y: 0 });

  const handleZoomIn = () => setScale((prev) => Math.min(Math.round((prev + 0.2) * 10) / 10, 3.0));
  const handleZoomOut = () => setScale((prev) => Math.max(Math.round((prev - 0.2) * 10) / 10, 0.4));
  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
    handleReset();
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    if (isFullscreen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX - position.x, y: e.clientY - position.y };
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setPosition({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  return (
    <div className={`diagram-viewer-card ${isFullscreen ? 'diagram-viewer-fullscreen' : ''}`}>
      <div className="diagram-viewer-header">
        <span className="diagram-viewer-title">🔍 {title || 'Architecture Diagram'}</span>
        <div className="diagram-viewer-controls">
          <button type="button" onClick={handleZoomOut} title="Zoom Out" className="diagram-btn">
            －
          </button>
          <span className="diagram-zoom-level">{Math.round(scale * 100)}%</span>
          <button type="button" onClick={handleZoomIn} title="Zoom In" className="diagram-btn">
            ＋
          </button>
          <button type="button" onClick={handleReset} title="Reset Zoom and Position" className="diagram-btn diagram-btn-reset">
            Reset
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Expand to Full Screen'}
            className="diagram-btn diagram-btn-fullscreen"
          >
            {isFullscreen ? '✕ Exit Fullscreen' : '⛶ Full Screen'}
          </button>
        </div>
      </div>
      <div
        className="diagram-viewer-viewport"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        <div
          className="diagram-viewer-content"
          style={{
            transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
            transformOrigin: 'top center',
            transition: isDragging ? 'none' : 'transform 0.15s ease-out',
          }}
        >
          <Mermaid value={diagram} />
        </div>
      </div>
      <div className="diagram-viewer-footer">
        <span>💡 Click and drag to pan • Use <strong>＋</strong> / <strong>－</strong> to zoom • Click <strong>⛶ Full Screen</strong> for max space</span>
      </div>
    </div>
  );
}
