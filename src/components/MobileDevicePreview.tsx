import React, { useState, useRef, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  RotateCcw,
  Maximize2,
  Minimize2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  Smartphone,
  Apple,
  Wifi,
  Battery,
  AlertTriangle,
  ExternalLink,
  ChevronLeft,
  Home,
  Menu,
  Shield,
  Search,
  ShoppingCart,
  CheckCircle,
  X,
  QrCode,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import { AppProject, UrlValidationResult } from '../types';
import {
  downloadProjectPackage,
  getShareableAppDownloadUrl,
  registerShareableProjectSnapshot,
} from '../lib/packageDownloader';

interface MobileDevicePreviewProps {
  url: string;
  appName: string;
  targetPlatform?: 'android' | 'ios' | 'both';
  splashBg?: string;
  pullToRefresh?: boolean;
  iconUrl?: string;
  packageName?: string;
  version?: string;
  versionCode?: number;
  projectId?: string;
  validationResult?: UrlValidationResult | null;
  className?: string;
  onClose?: () => void;
  defaultShowQr?: boolean;
  onOpenModal?: () => void;
  allowAppDownloadQr?: boolean;
  allowQr?: boolean;
  simulatorOnly?: boolean;
}

export const MobileDevicePreview: React.FC<MobileDevicePreviewProps> = ({
  url,
  appName,
  targetPlatform = 'both',
  splashBg = '#0F172A',
  pullToRefresh = true,
  iconUrl,
  packageName,
  version,
  versionCode,
  projectId,
  validationResult,
  className = '',
  onClose,
  defaultShowQr = false,
  onOpenModal,
  allowAppDownloadQr = false,
  allowQr = false,
  simulatorOnly = false,
}) => {
  const canShowQr = Boolean(allowQr && !simulatorOnly && projectId && projectId !== 'draft');
  const canDownloadFromQr = Boolean(canShowQr && allowAppDownloadQr);

  const [deviceType, setDeviceType] = useState<'iphone' | 'android'>(
    targetPlatform === 'android' ? 'android' : 'iphone'
  );
  const [isLandscape, setIsLandscape] = useState(false);
  const [zoom, setZoom] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState<'live' | 'interactive_sim'>('live');
  const [useProxy, setUseProxy] = useState(true);
  const [iframeKey, setIframeKey] = useState(1);
  const [showQrPanel, setShowQrPanel] = useState(Boolean(defaultShowQr && canShowQr));
  const [qrMode, setQrMode] = useState<'app_download' | 'website_url'>(
    canDownloadFromQr ? 'app_download' : 'website_url'
  );
  const [qrDownloadFormat, setQrDownloadFormat] = useState<'apk' | 'aab' | 'ios'>(
    targetPlatform === 'ios' ? 'ios' : 'apk'
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrCopied, setQrCopied] = useState(false);
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShowQrPanel(Boolean(defaultShowQr && canShowQr));
  }, [defaultShowQr, canShowQr]);

  useEffect(() => {
    if (!canDownloadFromQr && qrMode !== 'website_url') {
      setQrMode('website_url');
    }
  }, [canDownloadFromQr, qrMode]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);

    const el = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (el) {
      setContainerWidth(el.clientWidth);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver((entries) => {
          const w = entries[0]?.contentRect?.width;
          if (w && w > 0) setContainerWidth(w);
        });
        observer.observe(el);
      }
    }

    return () => {
      window.removeEventListener('resize', onResize);
      if (observer) observer.disconnect();
    };
  }, [isFullscreen]);

  const formattedUrl = url
    ? /^https?:\/\//i.test(url)
      ? url
      : `https://${url}`
    : 'https://example.com';

  const [iframeUrl, setIframeUrl] = useState<string>(formattedUrl);
  const [displayUrl, setDisplayUrl] = useState<string>(formattedUrl);
  const [navStack, setNavStack] = useState<string[]>([formattedUrl]);
  const [navIndex, setNavIndex] = useState<number>(0);
  const [simBlocked, setSimBlocked] = useState<{ url: string; status?: number } | null>(null);

  const previewSrc = useProxy
    ? `/api/webview-proxy?url=${encodeURIComponent(iframeUrl)}`
    : iframeUrl;

  const previewProject = {
    id: projectId || 'draft',
    userId: 'anonymous',
    appName: appName || 'Web2App',
    websiteUrl: formattedUrl,
    iconUrl: iconUrl || '',
    developerName: 'web2app.site',
    targetPlatform,
    splashScreen: {
      bgColor: splashBg,
      durationSeconds: 2,
      mode: 'dark' as const,
    },
    androidConfig: {
      packageName: packageName || '',
      versionName: version || '1.0.0',
      versionCode: versionCode || 1,
      minSdk: 24,
      targetSdk: 35,
      format: 'apk' as const,
      orientation: 'portrait' as const,
      swipeNavigation: true,
      backButtonBehavior: 'history_or_confirm' as const,
      pullToRefresh,
      externalLinks: 'browser' as const,
      allowedDomains: [],
      fullScreenMode: 'normal' as const,
    },
    iosConfig: {
      bundleId: packageName || '',
      appName: appName || 'Web2App',
      version: version || '1.0.0',
      buildNumber: versionCode || 1,
      orientation: 'portrait' as const,
      statusBarStyle: 'default' as const,
      safeAreaHandling: true,
      externalLinks: 'browser' as const,
      allowedDomains: [],
    },
    permissions: {
      camera: false,
      microphone: false,
      location: false,
      photos: false,
      notifications: true,
      storage: false,
    },
    webViewEngine: {
      javaScriptEnabled: true,
      domStorageEnabled: true,
      databaseEnabled: true,
      geolocationEnabled: false,
      userAgent: '',
      allowFileAccess: true,
      cacheMode: 'default' as const,
    },
    status: 'ready' as const,
    reviewStatus: 'approved' as const,
    createdAt: new Date().toISOString(),
    lastModified: new Date().toISOString(),
  } as AppProject;

  const [qrShareId, setQrShareId] = useState<string | undefined>(undefined);

  const effectiveQrMode = canDownloadFromQr ? qrMode : 'website_url';

  useEffect(() => {
    if (!canDownloadFromQr || !showQrPanel || effectiveQrMode !== 'app_download') {
      if (!canDownloadFromQr) setQrShareId(undefined);
      return;
    }
    let cancelled = false;
    registerShareableProjectSnapshot(previewProject)
      .then((sid) => {
        if (!cancelled) setQrShareId(sid);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canDownloadFromQr, showQrPanel, effectiveQrMode, iconUrl, appName, formattedUrl, packageName, version, versionCode, projectId, splashBg]);

  const appDownloadQrUrl = getShareableAppDownloadUrl(previewProject, qrDownloadFormat, qrShareId);
  const activeQrTarget = effectiveQrMode === 'app_download' ? appDownloadQrUrl : formattedUrl;

  const qrFormatLabel =
    qrDownloadFormat === 'apk'
      ? '.APK'
      : qrDownloadFormat === 'aab'
      ? '.AAB'
      : 'iPhone / iOS';

  const handleDirectApkDownload = async () => {
    if (!canDownloadFromQr) return;
    setDownloadingApk(true);
    setDownloadError(null);
    try {
      await downloadProjectPackage(previewProject, qrDownloadFormat);
    } catch (err: any) {
      setDownloadError(err?.message || `${qrFormatLabel} download failed. Please try again.`);
    } finally {
      setDownloadingApk(false);
    }
  };

  // Generate QR code only for already created & built apps (never in Test in Simulator or for unbuilt drafts)
  useEffect(() => {
    if (!canShowQr) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeQrTarget, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [canShowQr, activeQrTarget]);

  // Sync navigation history whenever target root URL changes
  useEffect(() => {
    setIframeUrl(formattedUrl);
    setDisplayUrl(formattedUrl);
    setNavStack([formattedUrl]);
    setNavIndex(0);
    setSimBlocked(null);
    setIframeLoading(true);
  }, [formattedUrl]);

  // Listen to bridge messages from the proxied simulator iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'web2app-sim-ready') {
        setIframeLoading(false);
        if (typeof data.url === 'string' && data.url) {
          setDisplayUrl(data.url);
        }
      } else if (data.type === 'web2app-sim-nav' && typeof data.url === 'string') {
        const nextUrl = data.url;
        setSimBlocked(null);
        setIframeLoading(true);
        setDisplayUrl(nextUrl);
        setNavStack((prev) => {
          const base = prev.slice(0, navIndex + 1);
          if (base[base.length - 1] === nextUrl) return base;
          const updated = [...base, nextUrl];
          setNavIndex(updated.length - 1);
          return updated;
        });
      } else if (data.type === 'web2app-sim-blocked') {
        setIframeLoading(false);
        setSimBlocked({
          url: typeof data.url === 'string' ? data.url : displayUrl,
          status: typeof data.status === 'number' ? data.status : undefined,
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navIndex, displayUrl]);

  // Auto-dismiss loading overlay so simulator is never stuck
  useEffect(() => {
    setIframeLoading(true);
    const timer = setTimeout(() => {
      setIframeLoading(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [iframeKey, iframeUrl, useProxy, previewMode]);

  const handleRefresh = () => {
    setSimBlocked(null);
    setIframeLoading(true);
    setIframeUrl(displayUrl);
    setIframeKey((prev) => prev + 1);
  };

  const handleBack = () => {
    if (navIndex > 0) {
      const prevIdx = navIndex - 1;
      const prevUrl = navStack[prevIdx];
      setNavIndex(prevIdx);
      setDisplayUrl(prevUrl);
      setIframeUrl(prevUrl);
      setSimBlocked(null);
      setIframeLoading(true);
      setIframeKey((prev) => prev + 1);
      return;
    }
    if (iframeRef.current) {
      try {
        iframeRef.current.contentWindow?.history.back();
      } catch {
        // ignore cross-origin
      }
    }
  };

  const handleHome = () => {
    setSimBlocked(null);
    setNavStack([formattedUrl]);
    setNavIndex(0);
    setDisplayUrl(formattedUrl);
    setIframeUrl(formattedUrl);
    setIframeLoading(true);
    setIframeKey((prev) => prev + 1);
  };

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(prev + 10, 125));
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(prev - 10, 75));
  };

  // Dimensions based on device and orientation
  const phoneWidth = isLandscape ? 740 : 380;
  const phoneHeight = isLandscape ? 380 : 760;

  // Responsive auto-fit scale so device screen never clips off smaller viewports
  const fallbackAvailWidth = Math.max(220, viewport.width - (isFullscreen ? 36 : 76));
  const availWidth = containerWidth > 0 ? Math.max(220, containerWidth - 8) : fallbackAvailWidth;
  const availHeight = Math.max(360, viewport.height - (isFullscreen ? 140 : 210));
  const maxWidthScale = availWidth / phoneWidth;
  const autoFitScale = Math.min(1, maxWidthScale, availHeight / phoneHeight);
  const effectiveScale = Math.max(0.32, Math.min(1.25, maxWidthScale, autoFitScale * (zoom / 100)));

  const content = (
    <div
      ref={containerRef}
      className={`w-full max-w-full overflow-hidden flex flex-col items-center ${isFullscreen ? 'h-full justify-center p-4' : ''}`}
    >
      {/* Control Bar */}
      <div className="w-full max-w-2xl mb-3 flex flex-wrap items-center justify-center sm:justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-400">
        {/* Device Switcher */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
          <button
            type="button"
            onClick={() => setDeviceType('iphone')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all ${
              deviceType === 'iphone'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Apple className="w-3.5 h-3.5 shrink-0" />
            <span>iPhone 16 Pro</span>
          </button>
          <button
            type="button"
            onClick={() => setDeviceType('android')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all ${
              deviceType === 'android'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>Pixel 8 Pro</span>
          </button>
        </div>

        {/* View Controls */}
        <div className="flex flex-wrap items-center justify-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          {/* Mode toggle */}
          <button
            type="button"
            onClick={() => setPreviewMode(previewMode === 'live' ? 'interactive_sim' : 'live')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              previewMode === 'live'
                ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Toggle between Live Web and Interactive Simulation"
          >
            {previewMode === 'live' ? 'Live Web' : 'Simulated'}
          </button>

          {previewMode === 'live' && (
            <button
              type="button"
              onClick={() => {
                setUseProxy(!useProxy);
                setIframeKey((prev) => prev + 1);
              }}
              className={`px-2 py-0.5 text-[10px] font-mono rounded whitespace-nowrap transition-colors ${
                useProxy
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300 font-semibold'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
              }`}
              title="Toggle WebView Proxy (bypasses iframe restrictions)"
            >
              {useProxy ? 'Proxy ON' : 'Direct'}
            </button>
          )}

          <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={() => setIsLandscape(!isLandscape)}
            title="Rotate Device Orientation"
            className={`p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors ${
              isLandscape ? 'bg-white dark:bg-slate-700 text-indigo-600' : ''
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            title="Reload Web Content"
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${iframeLoading ? 'animate-spin' : ''}`} />
          </button>

          <a
            href={displayUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open website in new browser tab"
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= 75}
            title="Zoom Out"
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <span className="text-[11px] font-mono px-1 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">{zoom}%</span>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= 125}
            title="Zoom In"
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {canShowQr && (
            <>
              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />

              <button
                type="button"
                id="toggle-qr-preview-btn"
                onClick={() => setShowQrPanel((prev) => !prev)}
                title="Scan QR code on your phone"
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                  showQrPanel
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <QrCode className="w-3.5 h-3.5 shrink-0" />
                <span>Scan QR</span>
              </button>
            </>
          )}

          <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={() => (onOpenModal ? onOpenModal() : setIsFullscreen(!isFullscreen))}
            title={
              onOpenModal
                ? canShowQr
                  ? 'Open Preview Modal with QR Code'
                  : 'Open Simulator Modal'
                : isFullscreen
                ? 'Exit Full Screen'
                : 'Full Screen Preview'
            }
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-semibold text-xs whitespace-nowrap flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            title="Exit Simulator Preview"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Preview</span>
          </button>
        )}
      </div>

      {/* Scan QR Code on Mobile Device Card (only for already built apps outside Test in Simulator) */}
      {canShowQr && showQrPanel && (
        <div
          id="mobile-preview-qr-panel"
          className="w-full max-w-xl mb-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 shadow-lg flex flex-col sm:flex-row items-center gap-4 animate-in fade-in"
        >
          <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-xs shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for ${activeQrTarget}`}
                className="w-32 h-32 block"
              />
            ) : (
              <div className="w-32 h-32 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
          </div>
          <div className="w-full flex-1 min-w-0 text-center sm:text-left space-y-2">
            <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  {effectiveQrMode === 'app_download'
                    ? `Scan to Download App (${qrFormatLabel}) — No Login`
                    : 'Scan to Open Target Website'}
                </h4>
              </div>
            </div>

            {canDownloadFromQr && (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
                  <button
                    type="button"
                    id="qr-mode-download-btn"
                    onClick={() => setQrMode('app_download')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                      effectiveQrMode === 'app_download'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Download App
                  </button>
                  <button
                    type="button"
                    id="qr-mode-website-btn"
                    onClick={() => setQrMode('website_url')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                      effectiveQrMode === 'website_url'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Open Website URL
                  </button>
                </div>

                {effectiveQrMode === 'app_download' && (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
                    {(
                      [
                        { id: 'apk', label: 'Android .APK' },
                        { id: 'aab', label: 'Android .AAB' },
                        { id: 'ios', label: 'iPhone / iOS' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        id={`preview-qr-format-${opt.id}-btn`}
                        onClick={() => setQrDownloadFormat(opt.id)}
                        className={`px-2 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                          qrDownloadFormat === opt.id
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {effectiveQrMode === 'app_download'
                ? qrDownloadFormat === 'ios'
                  ? 'Scan with your iPhone camera to download the iOS Xcode project bundle with your custom AppIcon—no login required.'
                  : `Scan with your phone camera to download the ${qrFormatLabel} package with your updated icon directly—no login required.`
                : 'Point your iPhone or Android camera at this QR code to open the website URL on your physical device.'}
            </p>
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">
              {activeQrTarget}
            </div>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
              {canDownloadFromQr && (
                <button
                  type="button"
                  id="qr-direct-apk-download-btn"
                  onClick={handleDirectApkDownload}
                  disabled={downloadingApk}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingApk ? 'Building...' : `Download ${qrDownloadFormat === 'ios' ? 'iOS .ZIP' : qrFormatLabel}`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(activeQrTarget);
                    setQrCopied(true);
                    setTimeout(() => setQrCopied(false), 2000);
                  } catch {
                    // ignore
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {qrCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{qrCopied ? 'Copied!' : 'Copy Link'}</span>
              </button>
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`${(appName || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}-qr.png`}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save QR</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowQrPanel(false)}
                className="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 text-[11px] font-medium cursor-pointer"
              >
                Hide
              </button>
            </div>
            {downloadError && (
              <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Frame Warning & Mode Switcher if X-Frame-Options or WAF blocked */}
      {(simBlocked || (!useProxy && validationResult && !validationResult.canEmbed)) && (
        <div className="w-full max-w-xl mb-3 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              {simBlocked
                ? 'Target site firewall blocked proxy preview. Try Direct mode, Simulated view, or open directly:'
                : 'Direct framing is restricted by this site. Switch to Proxy ON or Simulated view:'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSimBlocked(null);
                setUseProxy((prev) => !prev);
                setIframeKey((prev) => prev + 1);
              }}
              className="px-2.5 py-1 rounded-md font-semibold text-[11px] bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-100 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"
            >
              {useProxy ? 'Try Direct' : 'Use Proxy'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode(previewMode === 'live' ? 'interactive_sim' : 'live')}
              className="px-2.5 py-1 rounded-md font-semibold text-[11px] bg-amber-200 dark:bg-amber-900/80 text-amber-900 dark:text-amber-100 hover:bg-amber-300 transition-colors cursor-pointer"
            >
              {previewMode === 'live' ? 'Show Sim' : 'Live URL'}
            </button>
            <a
              href={displayUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="p-1 rounded text-amber-700 hover:text-amber-900 dark:text-amber-300"
              title="Open website in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Realistic Device Frame */}
      <div
        className="relative mx-auto shrink-0"
        style={{
          width: `${Math.round(phoneWidth * effectiveScale)}px`,
          height: `${Math.round(phoneHeight * effectiveScale)}px`,
        }}
      >
        <div
          className="absolute top-0 left-0 transition-transform duration-200 origin-top-left"
          style={{
            width: `${phoneWidth}px`,
            height: `${phoneHeight}px`,
            transform: `scale(${effectiveScale})`,
          }}
        >
          <div
            className={`relative rounded-[46px] p-3 shadow-2xl transition-all duration-300 ${
              deviceType === 'iphone'
                ? 'bg-slate-900 ring-1 ring-slate-700 shadow-slate-950/50'
                : 'bg-zinc-800 ring-1 ring-zinc-700 shadow-zinc-950/50'
            }`}
            style={{
              width: `${phoneWidth}px`,
              height: `${phoneHeight}px`,
            }}
          >
            {/* Inner Screen Container */}
            <div className="relative w-full h-full bg-white dark:bg-slate-950 rounded-[36px] overflow-hidden flex flex-col select-none">
            {/* Top Status Bar */}
            <div className="relative z-30 h-10 px-6 flex items-center justify-between text-xs font-semibold tracking-tight text-slate-800 dark:text-white bg-white/80 dark:bg-slate-950/80 backdrop-blur-xs">
              <span>9:41</span>

              {/* Dynamic Island for iPhone */}
              {deviceType === 'iphone' && !isLandscape && (
                <div className="absolute left-1/2 -translate-x-1/2 top-1.5 h-6 w-28 bg-black rounded-full flex items-center justify-end px-2.5 shadow-xs">
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-900 ring-1 ring-slate-800 flex items-center justify-center">
                    <div className="w-1 h-1 rounded-full bg-blue-900" />
                  </div>
                </div>
              )}

              {/* Android Punch Hole Camera */}
              {deviceType === 'android' && !isLandscape && (
                <div className="absolute left-1/2 -translate-x-1/2 top-2 w-3.5 h-3.5 rounded-full bg-black ring-1 ring-zinc-800" />
              )}

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] tracking-normal font-mono">5G</span>
                <Wifi className="w-3.5 h-3.5" />
                <Battery className="w-4 h-4" />
              </div>
            </div>

            {/* App In-Container Header (Title & Secure Indicator) */}
            <div className="h-9 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-900 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                {iconUrl ? (
                  <img src={iconUrl} alt={appName} className="w-4 h-4 rounded-sm object-cover shrink-0" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span className="truncate">{appName || 'Mobile App'}</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono truncate max-w-[130px]">
                {displayUrl.replace(/^https?:\/\//i, '')}
              </div>
            </div>

            {/* Main Interactive WebView Content Area */}
            <div className="relative flex-1 min-h-0 bg-slate-50 dark:bg-slate-900 overflow-hidden">
              {iframeLoading && (
                <div
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center text-white"
                  style={{ backgroundColor: splashBg }}
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center mb-3 shadow-lg overflow-hidden">
                    {iconUrl ? (
                      <img src={iconUrl} alt={appName} className="w-full h-full object-cover" />
                    ) : (
                      <Smartphone className="w-6 h-6 text-white animate-pulse" />
                    )}
                  </div>
                  <div className="font-semibold text-sm">{appName || 'Loading App...'}</div>
                  <div className="text-xs text-white/70 mt-1 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    <span>Connecting to WebView container...</span>
                  </div>
                </div>
              )}

              {previewMode === 'live' ? (
                <iframe
                  ref={iframeRef}
                  key={`${iframeKey}-${useProxy}-${iframeUrl}`}
                  src={previewSrc}
                  onLoad={() => setIframeLoading(false)}
                  onError={() => setIframeLoading(false)}
                  title={`${appName} Mobile Preview`}
                  className="w-full h-full border-0 bg-white block"
                  sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
                  referrerPolicy="no-referrer"
                />
              ) : (
                /* Interactive Simulated Web App (Guaranteed responsive container preview) */
                <div className="w-full h-full overflow-y-auto p-4 bg-white dark:bg-slate-900 text-slate-900 dark:text-white space-y-4">
                  <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800">
                    <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-semibold text-xs">
                      <CheckCircle className="w-4 h-4" />
                      <span>Interactive Container Preview</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Simulating native WebView container behavior for <strong>{formattedUrl}</strong>.
                    </p>
                  </div>

                  {/* Simulated App Bar */}
                  <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-bold text-sm tracking-tight">{appName || 'Web Application'}</span>
                    <div className="flex items-center gap-2">
                      <Search className="w-4 h-4 text-slate-400" />
                      <ShoppingCart className="w-4 h-4 text-indigo-600" />
                    </div>
                  </div>

                  {/* Simulated Interactive Card */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-500 to-sky-500 text-white shadow-md">
                    <h4 className="font-bold text-sm">Seamless Native Experience</h4>
                    <p className="text-xs text-white/90 mt-1">
                      Your website runs smoothly with full hardware acceleration, push alerts, and local storage.
                    </p>
                    <div className="mt-3 px-3 py-1.5 rounded-lg bg-white/20 text-white font-medium text-xs flex items-center gap-2">
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Hardware Acceleration Enabled</span>
                    </div>
                  </div>

                  {/* Interactive Input Form */}
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                    <label className="block text-xs font-semibold mb-1">Live Input Validation</label>
                    <input
                      type="text"
                      placeholder="Type here to verify mobile keyboard behavior..."
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Bottom Navigation Bar */}
            <div className="h-12 px-6 border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 flex items-center justify-around text-slate-400 dark:text-slate-500">
              <button
                type="button"
                onClick={handleBack}
                className={`p-1 transition-colors cursor-pointer ${
                  navIndex > 0 ? 'text-slate-700 dark:text-slate-200 hover:text-indigo-600' : 'hover:text-indigo-600 opacity-60'
                }`}
                title="Back"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleHome}
                className="p-1 hover:text-indigo-600 transition-colors cursor-pointer"
                title="Home"
              >
                <Home className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                className="p-1 hover:text-indigo-600 transition-colors cursor-pointer"
                title="Reload"
              >
                <Menu className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom Hardware Indicator (Home bar for iPhone / pill for Android) */}
            <div className="h-4 flex items-center justify-center bg-white dark:bg-slate-950">
              {deviceType === 'iphone' ? (
                <div className="w-32 h-1 bg-slate-900/30 dark:bg-white/30 rounded-full" />
              ) : (
                <div className="w-20 h-1 bg-zinc-400 dark:bg-zinc-600 rounded-full" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Mandatory Technical Disclaimer */}
      <div className="w-full max-w-md mt-4 text-center">
        <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
          <strong>Important Note:</strong> This preview is an interactive responsive container approximation of the mobile application layout and does not guarantee identical rendering or sensor behavior across all physical hardware models.
        </p>
      </div>
    </div>
  );

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md overflow-y-auto flex items-center justify-center p-4">
        <div className="relative w-full h-full flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <Minimize2 className="w-5 h-5" />
          </button>
          {content}
        </div>
      </div>
    );
  }

  return <div className={`w-full ${className}`}>{content}</div>;
};
