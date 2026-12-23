import { Circle, Eraser, Scissors, Undo2 } from 'lucide-react';
import { type PointerEvent, useRef, useState } from 'react';
import type { ContourPoint, FocusContourConfig } from '../types/diorama';
import { createEllipseContour, simplifyContourPoints } from '../utils/contourMask';

export interface ContourSelectorProps {
  imageUrl: string;
  imageAlt: string;
  contour: FocusContourConfig;
  onChange: (next: FocusContourConfig) => void;
}

function getNormalizedPoint(
  event: PointerEvent<SVGSVGElement>,
  svg: SVGSVGElement,
): ContourPoint {
  const rect = svg.getBoundingClientRect();
  const width = rect.width || 1;
  const height = rect.height || 1;
  const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / width));
  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / height));
  return { x, y };
}

export function ContourSelector({
  imageUrl,
  imageAlt,
  contour,
  onChange,
}: ContourSelectorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDrawingFreehand, setIsDrawingFreehand] = useState(false);
  const strokePointsRef = useRef<ContourPoint[]>([]);
  const draggedRef = useRef(false);

  const hasClosedMask = contour.points.length >= 3;

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    if (typeof svg.setPointerCapture === 'function') {
      try {
        svg.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture errors in synthetic test environments
      }
    }
    const pt = getNormalizedPoint(event, svg);
    strokePointsRef.current = [pt];
    draggedRef.current = false;
    setIsDrawingFreehand(true);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!isDrawingFreehand || !svgRef.current) return;
    const pt = getNormalizedPoint(event, svgRef.current);
    const stroke = strokePointsRef.current;
    const last = stroke[stroke.length - 1];
    if (!last) return;

    const dx = pt.x - last.x;
    const dy = pt.y - last.y;
    if (dx * dx + dy * dy >= 0.00025) {
      draggedRef.current = true;
      stroke.push(pt);
      onChange({
        ...contour,
        points: simplifyContourPoints(stroke, 0.014),
      });
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingFreehand) return;
    setIsDrawingFreehand(false);

    if (!draggedRef.current && strokePointsRef.current.length === 1) {
      // Single click: append polygon vertex
      const clicked = strokePointsRef.current[0];
      onChange({
        ...contour,
        points: [...contour.points, clicked],
      });
    } else if (strokePointsRef.current.length >= 3) {
      onChange({
        ...contour,
        points: simplifyContourPoints(strokePointsRef.current, 0.016),
      });
    }
    strokePointsRef.current = [];
  };

  const handleApplyOvalPreset = () => {
    onChange({
      ...contour,
      points: createEllipseContour(0.5, 0.5, 0.3, 0.36, 24),
    });
  };

  const handleUndoPoint = () => {
    if (contour.points.length === 0) return;
    onChange({
      ...contour,
      points: contour.points.slice(0, -1),
    });
  };

  const handleClearContour = () => {
    onChange({
      ...contour,
      points: [],
    });
  };

  const polygonPointsAttr = contour.points
    .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
    .join(' ');

  return (
    <div data-testid="contour-selector" className="space-y-3">
      {/* Contour Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#e7dfd1]">
          <Scissors className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
          Trace or click contour around focus object
        </span>
        <div className="flex items-center gap-1.5">
          <button
            id="contour-oval-preset-btn"
            type="button"
            onClick={handleApplyOvalPreset}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#d6c198]/22 bg-[#1a1713] px-2.5 py-1 text-[11px] font-medium text-[#e5decb] transition hover:border-[#c9a461]/60"
          >
            <Circle className="h-3 w-3 text-[#c9a461]" aria-hidden="true" />
            Center Oval
          </button>
          <button
            id="contour-undo-btn"
            type="button"
            disabled={contour.points.length === 0}
            onClick={handleUndoPoint}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#d6c198]/18 bg-[#161411] px-2 py-1 text-[11px] text-[#c4baaa] transition hover:border-[#c9a461]/45 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3 w-3" aria-hidden="true" />
            Undo
          </button>
          <button
            id="contour-clear-btn"
            type="button"
            disabled={contour.points.length === 0}
            onClick={handleClearContour}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#d6c198]/18 bg-[#161411] px-2 py-1 text-[11px] text-[#c4baaa] transition hover:border-amber-500/45 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      {/* Interactive Image + SVG Contour Surface */}
      <div className="relative overflow-hidden rounded-xl border border-[#c9a461]/35 bg-[#0e0c0a]">
        <img
          src={imageUrl}
          alt={imageAlt}
          draggable={false}
          className="block max-h-[300px] w-full select-none object-contain"
        />

        <svg
          ref={svgRef}
          id="contour-svg-canvas"
          data-testid="contour-svg-canvas"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
          role="img"
          aria-label="Interactive contour selection overlay"
        >
          {/* Dimmed removed-background preview when a closed contour is active */}
          {hasClosedMask && (
            <>
              <defs>
                <mask id="contour-cutout-scrim-mask">
                  <rect x="0" y="0" width="100" height="100" fill="white" />
                  <polygon points={polygonPointsAttr} fill="black" />
                </mask>
              </defs>
              <rect
                x="0"
                y="0"
                width="100"
                height="100"
                fill="rgba(13, 12, 10, 0.72)"
                mask="url(#contour-cutout-scrim-mask)"
              />
              <polygon
                points={polygonPointsAttr}
                fill="rgba(201, 164, 97, 0.08)"
                stroke="#dfbe7f"
                strokeWidth="0.65"
                strokeDasharray="1.8 1.2"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}

          {/* Open polyline while user is placing first 2 points */}
          {!hasClosedMask && contour.points.length >= 2 && (
            <polyline
              points={polygonPointsAttr}
              fill="none"
              stroke="#dfbe7f"
              strokeWidth="0.65"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* Subtle vertex handles (capped cleanly for freehand paths) */}
          {contour.points.length <= 40 &&
            contour.points.map((pt, idx) => (
              <circle
                key={`${idx}-${pt.x.toFixed(3)}-${pt.y.toFixed(3)}`}
                cx={pt.x * 100}
                cy={pt.y * 100}
                r={idx === 0 ? 1.25 : 0.85}
                fill={idx === 0 ? '#f4d99b' : '#c9a461'}
                stroke="#0d0c0a"
                strokeWidth="0.35"
              />
            ))}
        </svg>

        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-[#0d0c0a]/82 px-2 py-1 text-[10px] font-medium text-[#e3c78d] backdrop-blur-sm">
          {hasClosedMask
            ? `Contour active (${contour.points.length} pts) · Darkened area will be removed`
            : 'Click vertices or drag freehand to cut out focus object'}
        </div>
      </div>

      {/* Edge Feather & Halo Trim Artifact Reduction Sliders */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#d6c198]/14 bg-[#13110e] p-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <label htmlFor="contour-feather-slider" className="text-[#cfc5b5]">
              Edge Feather Softness
            </label>
            <span className="font-mono text-[#dfc082]">{contour.featherPx}px</span>
          </div>
          <input
            id="contour-feather-slider"
            type="range"
            min={0}
            max={24}
            step={1}
            value={contour.featherPx}
            onChange={(e) => onChange({ ...contour, featherPx: parseInt(e.target.value, 10) })}
            className="museum-slider"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <label htmlFor="contour-trim-slider" className="text-[#cfc5b5]">
              Edge Trim (Reduce Fringe)
            </label>
            <span className="font-mono text-[#dfc082]">{contour.trimPx}px</span>
          </div>
          <input
            id="contour-trim-slider"
            type="range"
            min={0}
            max={16}
            step={1}
            value={contour.trimPx}
            onChange={(e) => onChange({ ...contour, trimPx: parseInt(e.target.value, 10) })}
            className="museum-slider"
          />
        </div>
      </div>
    </div>
  );
}
