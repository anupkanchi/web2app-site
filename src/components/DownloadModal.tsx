import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Download,
  Smartphone,
  Apple,
  FileCode,
  CheckCircle2,
  Package,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  QrCode,
  Copy,
  Check,
} from 'lucide-react';
import { AppProject } from '../types';
import {
  downloadProjectPackage,
  getProjectDownloadUrl,
  getShareableAppDownloadUrl,
  registerShareableProjectSnapshot,
} from '../lib/packageDownloader';

interface DownloadModalProps {
  isOpen: boolean;
  project: AppProject;
  onClose: () => void;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  isOpen,
  project,
  onClose,
}) => {
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showQrInstall, setShowQrInstall] = useState(true);
  const [qrFormat, setQrFormat] = useState<'apk' | 'aab' | 'ios'>(
    project.targetPlatform === 'ios' ? 'ios' : 'apk'
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrShareId, setQrShareId] = useState<string | undefined>(undefined);
  const [qrCopied, setQrCopied] = useState(false);

  const isBuiltProject = Boolean(
    project?.id &&
      project.id !== 'draft' &&
      (project.status === 'ready' || project.status === 'build_successful')
  );

  useEffect(() => {
    if (!isOpen || !isBuiltProject) {
      setQrShareId(undefined);
      return;
    }
    let cancelled = false;
    registerShareableProjectSnapshot(project)
      .then((sid) => {
        if (!cancelled) setQrShareId(sid);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    isBuiltProject,
    project.id,
    project.appName,
    project.websiteUrl,
    project.iconUrl,
    project.androidConfig?.versionName,
    project.androidConfig?.versionCode,
    project.splashScreen?.bgColor,
  ]);

  const shareableQrUrl = getShareableAppDownloadUrl(project, qrFormat, qrShareId);
  const qrFormatLabel = qrFormat === 'apk' ? '.APK' : qrFormat === 'aab' ? '.AAB' : 'iPhone / iOS';

  useEffect(() => {
    if (!isOpen || !isBuiltProject) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(shareableQrUrl, {
      width: 200,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isBuiltProject, shareableQrUrl]);

  if (!isOpen) return null;

  const handleDownload = async (type: 'apk' | 'aab' | 'ios' | 'source_zip') => {
    setDownloadingType(type);
    setDownloadSuccess(null);
    setDownloadError(null);
    try {
      await downloadProjectPackage(project, type);
      setDownloadSuccess(type);
      setTimeout(() => setDownloadSuccess(null), 8000);
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not generate package download. Please try again.');
    } finally {
      setDownloadingType(null);
    }
  };

  const versionName = project.androidConfig?.versionName || project.iosConfig?.version || '1.0.0';
  const minSdk = project.androidConfig?.minSdk || 24;
  const targetSdk = project.androidConfig?.targetSdk || 35;
  const safeName = (project.appName || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '_');

  const downloadLinks = {
    apk: {
      url: getProjectDownloadUrl(project, 'apk'),
      filename: `${safeName}-v${versionName}.apk`,
    },
    aab: {
      url: getProjectDownloadUrl(project, 'aab'),
      filename: `${safeName}-v${versionName}.aab`,
    },
    ios: {
      url: getProjectDownloadUrl(project, 'ios'),
      filename: `${safeName}-iOS-Xcode-v${versionName}.zip`,
    },
    source_zip: {
      url: getProjectDownloadUrl(project, 'source_zip'),
      filename: `${safeName}-native-source.zip`,
    },
  };

  return (
    <div
      id="download-app-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-850/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Download App Packages
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {project.appName} (v{versionName})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Options List */}
        <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto">
          {downloadError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          {downloadSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex flex-col gap-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Download started! Check your browser downloads folder.</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 ml-6">
                If the automatic download didn't pop up:{' '}
                <a
                  href={downloadLinks[downloadSuccess as keyof typeof downloadLinks]?.url}
                  download={downloadLinks[downloadSuccess as keyof typeof downloadLinks]?.filename}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 inline-flex items-center gap-1"
                >
                  Click here to download directly
                  <ExternalLink className="w-3 h-3 inline" />
                </a>
              </p>
            </div>
          )}

          {/* Scan QR to Download App (.APK / .AAB / iPhone iOS) Without Login - built apps only */}
          {isBuiltProject && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60">
            <button
              type="button"
              onClick={() => setShowQrInstall((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Scan QR to Download ({qrFormatLabel}) — No Login Required
                </span>
              </div>
              {showQrInstall ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showQrInstall && (
              <div className="mt-3 space-y-2.5">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/60 text-[11px]">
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
                      id={`download-modal-qr-${opt.id}-btn`}
                      onClick={() => setQrFormat(opt.id)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                        qrFormat === opt.id
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <div className="p-1.5 bg-white rounded-lg border border-slate-200 shrink-0">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt={`Scan to download ${qrFormatLabel}`} className="w-24 h-24 block" />
                    ) : (
                      <div className="w-24 h-24 flex items-center justify-center text-[10px] text-slate-400">
                        Loading...
                      </div>
                    )}
                  </div>
                  <div className="w-full text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 text-center sm:text-left min-w-0 flex-1">
                    <p className="leading-relaxed">
                      {qrFormat === 'ios'
                        ? <>Scan on your iPhone to download the iOS Xcode bundle for <strong>{project.appName}</strong> with your custom AppIcon—no login required.</>
                        : <>Scan on your phone to download the <strong>{qrFormatLabel}</strong> package for <strong>{project.appName}</strong> with your updated icon—no login required.</>}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <div className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] truncate text-slate-500 flex-1">
                        {shareableQrUrl}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(shareableQrUrl);
                            setQrCopied(true);
                            setTimeout(() => setQrCopied(false), 1800);
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-[10px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {qrCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{qrCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Option 1: Android APK */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600 bg-slate-50/60 dark:bg-slate-850/60 transition-all space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Android APK Package (.apk)
                    </h4>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold">
                      v1+v2+v3 Signed
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Binary AXML manifest, compiled Dalvik DEX, 4-byte zipaligned (SDK {minSdk}–{targetSdk}).
                  </p>
                  <div className="mt-1 flex items-center gap-3">
                    <a
                      href={downloadLinks.apk.url}
                      download={downloadLinks.apk.filename}
                      onClick={(e) => {
                        e.preventDefault();
                        handleDownload('apk');
                      }}
                      className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      Direct Link <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowInstallGuide((prev) => !prev)}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      <span>Install &amp; Play Protect Guide</span>
                      {showInstallGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                id="download-apk-btn"
                onClick={() => handleDownload('apk')}
                disabled={downloadingType === 'apk'}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {downloadingType === 'apk' ? (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Download .APK</span>
              </button>
            </div>

            {showInstallGuide && (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-white">Android Sideloading &amp; Play Protect Tips:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Enable <strong>Install unknown apps</strong> for Chrome or your Files app in Android Settings.</li>
                  <li>If an older build with the same package name (<code>{project.androidConfig?.packageName || 'com.web2app.app'}</code>) is installed, uninstall it first to avoid signature mismatch errors.</li>
                  <li>If Play Protect prompts for an unrecognized developer certificate, tap <strong>More details &rarr; Install anyway</strong>, or upload the <strong>.AAB</strong> to Play Console Internal Testing.</li>
                </ul>
              </div>
            )}
          </div>

          {/* Option 2: Google Play Bundle AAB */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 bg-slate-50/60 dark:bg-slate-850/60 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Google Play Bundle (.aab)
                  </h4>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                    Store Ready
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Optimized binary required for publishing to Google Play Console.
                </p>
                <div className="mt-1">
                  <a
                    href={downloadLinks.aab.url}
                    download={downloadLinks.aab.filename}
                    onClick={(e) => {
                      e.preventDefault();
                      handleDownload('aab');
                    }}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    Direct Link <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            </div>
            <button
              type="button"
              id="download-aab-btn"
              onClick={() => handleDownload('aab')}
              disabled={downloadingType === 'aab'}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {downloadingType === 'aab' ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download .AAB</span>
            </button>
          </div>

          {/* Option 3: iOS Xcode Project */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 bg-slate-50/60 dark:bg-slate-850/60 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-500/10 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Apple className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    iOS Xcode Project (.zip)
                  </h4>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                    Xcode Ready
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Open directly in Xcode on macOS to run on iOS Simulator or App Store.
                </p>
                <div className="mt-1">
                  <a
                    href={downloadLinks.ios.url}
                    download={downloadLinks.ios.filename}
                    onClick={(e) => {
                      e.preventDefault();
                      handleDownload('ios');
                    }}
                    className="text-[11px] text-slate-600 dark:text-slate-400 hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    Direct Link <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            </div>
            <button
              type="button"
              id="download-ios-btn"
              onClick={() => handleDownload('ios')}
              disabled={downloadingType === 'ios'}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 active:scale-95 text-white text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {downloadingType === 'ios' ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download iOS .ZIP</span>
            </button>
          </div>

          {/* Option 4: Full Native Source Code */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 bg-slate-50/60 dark:bg-slate-850/60 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <FileCode className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Full Native Source Code (.zip)
                  </h4>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-semibold">
                    Complete Source
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Kotlin MainActivity, AndroidManifest.xml, build.gradle, Swift App & assets.
                </p>
                <div className="mt-1">
                  <a
                    href={downloadLinks.source_zip.url}
                    download={downloadLinks.source_zip.filename}
                    onClick={(e) => {
                      e.preventDefault();
                      handleDownload('source_zip');
                    }}
                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    Direct Link <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            </div>
            <button
              type="button"
              id="download-source-btn"
              onClick={() => handleDownload('source_zip')}
              disabled={downloadingType === 'source_zip'}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {downloadingType === 'source_zip' ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download Source .ZIP</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
