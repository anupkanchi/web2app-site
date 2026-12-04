import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FlipHorizontal2,
  RotateCcw,
  Check,
  Maximize2,
  Minimize2,
  Move,
  Crop,
} from 'lucide-react';

interface IconCropModalProps {
  isOpen: boolean;
  imageSrc: string;
  splashBgColor?: string;
  onCancel: () => void;
  onApply: (croppedPngDataUrl: string) => void;
}

type BgMode = 'transparent' | 'white' | 'dark' | 'splash';

const OUTPUT_SIZE = 512;

export const IconCropModal: React.FC<IconCropModalProps> = ({
  isOpen,
  imageSrc,
  splashBgColor = '#0F172A',
  onCancel,
  onApply,
}) => {
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const androidPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const iosPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  const [imgReady, setImgReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [rotation, setRotation] = useState<number>(0); // 0, 90, 180, 270
  const [flipX, setFlipX] = useState<boolean>(false);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [bgMode, setBgMode] = useState<BgMode>('transparent');

  // Load image cleanly (with CORS proxy fallback for external URLs)
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    let cancelled = false;
    setImgReady(false);
    setLoadError(null);
    loadedImgRef.current = null;
    setZoom(1);
    setFitMode('cover');
    setRotation(0);
    setFlipX(false);
    setOffsetX(0);
    setOffsetY(0);
    setBgMode('transparent');

    const tryLoad = (src: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        if (!src.startsWith('data:')) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    (async () => {
      let img = await tryLoad(imageSrc);
      if (!img && /^https?:\/\//i.test(imageSrc)) {
        img = await tryLoad(`/api/webview-proxy?url=${encodeURIComponent(imageSrc)}`);
      }
      if (cancelled) return;
      if (!img || img.width <= 0 || img.height <= 0) {
        setLoadError('Unable to load this image into the crop editor. Try uploading a PNG, JPG, or WebP file.');
        return;
      }
      loadedImgRef.current = img;
      setImgReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, imageSrc]);

  const drawCroppedIcon = useCallback(
    (canvas: HTMLCanvasElement | null, size: number) => {
      const img = loadedImgRef.current;
      if (!canvas || !img) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, size, size);

      if (bgMode === 'white') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
      } else if (bgMode === 'dark') {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, size, size);
      } else if (bgMode === 'splash') {
        ctx.fillStyle = /^#[0-9A-Fa-f]{6}$/.test(splashBgColor) ? splashBgColor : '#0F172A';
        ctx.fillRect(0, 0, size, size);
      }

      const ratio = size / OUTPUT_SIZE;
      const isSwapped = rotation % 180 !== 0;
      const effW = isSwapped ? img.height : img.width;
      const effH = isSwapped ? img.width : img.height;

      const baseScale =
        fitMode === 'cover'
          ? Math.max(OUTPUT_SIZE / effW, OUTPUT_SIZE / effH)
          : Math.min(OUTPUT_SIZE / effW, OUTPUT_SIZE / effH);

      const totalScale = baseScale * zoom * ratio;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(size / 2 + offsetX * ratio, size / 2 + offsetY * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipX ? -totalScale : totalScale, totalScale);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    },
    [bgMode, splashBgColor, rotation, fitMode, zoom, offsetX, offsetY, flipX]
  );

  useEffect(() => {
    if (!isOpen || !imgReady) return;
    drawCroppedIcon(mainCanvasRef.current, OUTPUT_SIZE);
    drawCroppedIcon(androidPreviewRef.current, 128);
    drawCroppedIcon(iosPreviewRef.current, 128);
  }, [isOpen, imgReady, drawCroppedIcon]);

  if (!isOpen) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imgReady) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offsetX,
      origOffsetY: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.dragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleFactor = rect.width > 0 ? OUTPUT_SIZE / rect.width : 1;
    const dx = (e.clientX - dragStateRef.current.startX) * scaleFactor;
    const dy = (e.clientY - dragStateRef.current.startY) * scaleFactor;
    const clamp = OUTPUT_SIZE * 1.25;
    setOffsetX(Math.max(-clamp, Math.min(clamp, dragStateRef.current.origOffsetX + dx)));
    setOffsetY(Math.max(-clamp, Math.min(clamp, dragStateRef.current.origOffsetY + dy)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.dragging) {
      dragStateRef.current.dragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!imgReady) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.max(0.6, Math.min(3.5, Number((z + delta).toFixed(2)))));
  };

  const handleReset = () => {
    setZoom(1);
    setFitMode('cover');
    setRotation(0);
    setFlipX(false);
    setOffsetX(0);
    setOffsetY(0);
    setBgMode('transparent');
  };

  const handleApply = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas || !imgReady) return;
    drawCroppedIcon(canvas, OUTPUT_SIZE);
    try {
      const pngDataUrl = canvas.toDataURL('image/png');
      onApply(pngDataUrl);
    } catch {
      setLoadError('Browser blocked reading canvas pixels from this remote image. Please download and upload the file locally.');
    }
  };

  return (
    <div
      id="icon-crop-modal-backdrop"
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/60 dark:bg-slate-850/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Edit &amp; Crop App Icon
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Drag to reposition, zoom, or rotate for Android (.APK/.AAB) &amp; iPhone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loadError ? (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {loadError}
            </div>
          ) : (
            <>
              {/* Canvas Crop Area + Live Device Previews */}
              <div className="flex flex-col sm:flex-row items-center gap-5 justify-center">
                {/* Interactive Crop Canvas */}
                <div className="relative select-none">
                  <div
                    className="relative w-[240px] h-[240px] sm:w-[256px] sm:h-[256px] rounded-2xl overflow-hidden border-2 border-indigo-500/70 shadow-inner"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                    }}
                  >
                    <canvas
                      ref={mainCanvasRef}
                      id="icon-crop-canvas"
                      width={OUTPUT_SIZE}
                      height={OUTPUT_SIZE}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      onWheel={handleWheel}
                      className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
                    />

                    {/* Safe-Zone Guide Overlay (visual only, not exported) */}
                    <svg
                      viewBox="0 0 100 100"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <circle
                        cx="50"
                        cy="50"
                        r="47"
                        fill="none"
                        stroke="rgba(255,255,255,0.65)"
                        strokeWidth="0.7"
                        strokeDasharray="2.5 2.5"
                      />
                      <rect
                        x="2"
                        y="2"
                        width="96"
                        height="96"
                        rx="22"
                        fill="none"
                        stroke="rgba(99,102,241,0.55)"
                        strokeWidth="0.8"
                      />
                    </svg>
                  </div>

                  <div className="mt-1.5 flex items-center justify-center gap-1 text-[10px] text-slate-400">
                    <Move className="w-3 h-3" />
                    <span>Drag image to move • Scroll or slide to zoom</span>
                  </div>
                </div>

                {/* Live Android Round & iOS Squircle Previews */}
                <div className="flex sm:flex-col items-center gap-4">
                  <div className="text-center">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Android Round
                    </div>
                    <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md bg-white mx-auto">
                      <canvas
                        ref={androidPreviewRef}
                        width={128}
                        height={128}
                        className="w-full h-full block"
                      />
                    </div>
                  </div>

                  <div className="text-center">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      iPhone Squircle
                    </div>
                    <div className="w-16 h-16 rounded-[16px] overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md bg-white mx-auto">
                      <canvas
                        ref={iosPreviewRef}
                        width={128}
                        height={128}
                        className="w-full h-full block"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Zoom Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Zoom</span>
                  <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                    {Math.round(zoom * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <input
                    id="icon-crop-zoom-slider"
                    type="range"
                    min={0.6}
                    max={3.5}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    className="flex-1 accent-indigo-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.15).toFixed(2))))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Transform & Background Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                    Transform &amp; Fit
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFitMode((m) => (m === 'cover' ? 'contain' : 'cover'));
                        setOffsetX(0);
                        setOffsetY(0);
                        setZoom(1);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      title="Toggle between Fill (Cover) and Fit Whole Image"
                    >
                      {fitMode === 'cover' ? (
                        <>
                          <Minimize2 className="w-3 h-3" />
                          <span>Fit Whole</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3 h-3" />
                          <span>Fill Icon</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      title="Rotate 90°"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Rotate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipX((f) => !f)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                        flipX
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                      title="Flip Horizontal"
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      title="Reset Crop"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                    Background Fill
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'transparent', label: 'Clear' },
                        { id: 'white', label: 'White' },
                        { id: 'dark', label: 'Dark' },
                        { id: 'splash', label: 'Splash' },
                      ] as { id: BgMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBgMode(opt.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                          bgMode === opt.id
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            id="apply-icon-crop-btn"
            onClick={handleApply}
            disabled={!imgReady || Boolean(loadError)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply Icon (512×512 PNG)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
