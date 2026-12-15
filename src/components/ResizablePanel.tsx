import React, { useEffect, useRef, useState } from 'react';

interface ResizablePanelProps {
  storageKey: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
  handleSide: 'left' | 'right';
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Horizontally draggable & double-click-expandable adaptive panel for Client Portal Web.
 * Adapts automatically on smaller screens (full width below lg when docked, clamped when floating).
 */
export const ResizablePanel: React.FC<ResizablePanelProps> = ({
  storageKey,
  defaultWidth,
  minWidth = 210,
  maxWidth = 560,
  handleSide,
  className = '',
  style,
  children,
}) => {
  const clamp = (w: number) => {
    const vpMax = typeof window !== 'undefined' ? Math.max(minWidth, Math.floor(window.innerWidth * 0.48)) : maxWidth;
    return Math.round(Math.max(minWidth, Math.min(maxWidth, vpMax, w)));
  };

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(`web.panel.${storageKey}`);
      if (saved) {
        const n = Number(saved);
        if (Number.isFinite(n) && n >= minWidth) return clamp(n);
      }
    } catch {
      // ignore storage errors
    }
    return clamp(defaultWidth);
  });
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const dragRef = useRef<{ x: number; w: number } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
      setWidth((w) => clamp(w));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(`web.panel.${storageKey}`, String(width));
    } catch {
      // ignore
    }
  }, [storageKey, width]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, w: width };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const next = handleSide === 'right' ? dragRef.current.w + dx : dragRef.current.w - dx;
    setWidth(clamp(next));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = null;
      setDragging(false);
    }
  };

  const onDoubleClick = () => {
    const expanded = clamp(Math.min(maxWidth, defaultWidth + 150));
    setWidth((cur) => (cur >= expanded - 22 ? clamp(defaultWidth) : expanded));
  };

  return (
    <aside
      data-testid={`web-resizable-panel-${storageKey}`}
      className={className}
      style={{
        ...(isDesktop ? { width, flexShrink: 0 } : {}),
        ...style,
      }}
    >
      {children}

      {isDesktop && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag horizontally to resize panel (double-click to expand)"
          title="Drag edge horizontally to resize • Double-click to expand / compact"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            [handleSide]: -4,
            width: 9,
            cursor: 'col-resize',
            zIndex: 35,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            touchAction: 'none',
            userSelect: 'none',
          }}
        >
          <div
            style={{
              width: dragging || hovered ? 3 : 2,
              height: dragging || hovered ? '72%' : 48,
              borderRadius: 99,
              background: dragging ? '#8C7758' : hovered ? 'rgba(140, 119, 88, 0.85)' : 'rgba(140, 119, 88, 0.34)',
              transition: dragging ? 'none' : 'all 140ms ease',
            }}
          />
        </div>
      )}
    </aside>
  );
};
