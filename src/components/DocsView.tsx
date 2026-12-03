import React, { useState } from 'react';
import {
  HelpCircle,
  BookOpen,
  Smartphone,
  Apple,
  Upload,
  ShieldCheck,
  CheckCircle2,
  Terminal,
  ExternalLink,
  ChevronRight,
  Layers,
  FileCode,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';

interface DocsViewProps {
  onOpenPrivacy?: () => void;
}

export const DocsView: React.FC<DocsViewProps> = ({ onOpenPrivacy }) => {
  const [activeSection, setActiveSection] = useState<'publishing' | 'best_practices' | 'build_formats' | 'troubleshooting'>('publishing');
  const [inspectingApk, setInspectingApk] = useState(false);
  const [apkReport, setApkReport] = useState<{
    filename: string;
    validZip: boolean;
    entryCount: number;
    hasBinaryManifest: boolean;
    hasResourcesArsc: boolean;
    hasValidDex: boolean;
    hasV1Signature: boolean;
    hasV2Signature: boolean;
    hasV3Signature: boolean;
    isZipAligned: boolean;
    issues: string[];
  } | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const handleInspectApkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspectingApk(true);
    setInspectError(null);
    setApkReport(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);
      const report = await api.inspectApk(base64);
      setApkReport({ filename: file.name, ...report });
    } catch (err: any) {
      setInspectError(err?.message || 'Failed to inspect selected APK file.');
    } finally {
      setInspectingApk(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
          <BookOpen className="w-4 h-4" />
          <span>Developer Guides &amp; Documentation</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">Web2App Knowledge Base</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Architecture reference, store publishing checklists, hardware APIs, and troubleshooting guides.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Sidebar Navigation */}
        <div className="md:col-span-4 space-y-2">
          {[
            { id: 'publishing', title: 'Store Publishing Guide', desc: 'Google Play & Apple App Store submission' },
            { id: 'best_practices', title: 'Mobile Web Best Practices', desc: 'Viewport, performance & PWA standards' },
            { id: 'build_formats', title: 'Understanding Build Formats', desc: 'APK vs AAB, IPA vs Xcode projects' },
            { id: 'troubleshooting', title: 'Troubleshooting & FAQs', desc: 'Frame headers, camera permissions & cookies' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id as any)}
              className={`w-full p-4 rounded-2xl text-left border transition-all ${
                activeSection === item.id
                  ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="font-bold text-xs text-slate-900 dark:text-white">{item.title}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
            </button>
          ))}

          {onOpenPrivacy && (
            <button
              onClick={onOpenPrivacy}
              className="w-full p-4 rounded-2xl text-left border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 hover:border-indigo-500/50 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="font-bold text-xs text-indigo-600 dark:text-indigo-400 group-hover:underline">
                  Privacy &amp; Security Policy
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Platform compliance, data protection &amp; operator contacts
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
            </button>
          )}
        </div>

        {/* Main Content Area */}
        <div className="md:col-span-8 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          {activeSection === 'publishing' && (
            <div className="space-y-4 animate-in fade-in text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Store Publishing Guide</h2>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  <span>Google Play Store (Android)</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1.5 text-[11px]">
                  <li>Create a Google Play Console developer account ($25 one-time registration).</li>
                  <li>In Web2App Studio, set the build format to <strong>AAB (Android App Bundle)</strong>.</li>
                  <li>Download the generated <code>.aab</code> artifact and upload to Google Play Production or Internal Testing.</li>
                  <li>Provide store listing assets: 512x512 app icon, 1024x500 feature graphic, and screenshots.</li>
                  <li>Complete Data Safety declarations (stating which permissions like Camera or Location your website uses).</li>
                </ol>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Apple className="w-4 h-4 text-slate-800 dark:text-white" />
                  <span>Apple App Store (iOS)</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1.5 text-[11px]">
                  <li>Enroll in the Apple Developer Program ($99/year).</li>
                  <li>Download the generated <strong>iOS Source Project ZIP</strong> from Web2App Studio.</li>
                  <li>Open <code>Web2App.xcodeproj</code> in Xcode on macOS.</li>
                  <li>Select your Team under &quot;Signing &amp; Capabilities&quot; to attach your Provisioning Profile.</li>
                  <li>Select <code>Product &rarr; Archive</code>, then validate and upload build to App Store Connect.</li>
                  <li>Ensure your website provides differentiated value (offline content, native push, or mobile-first navigation) to satisfy Guideline 4.2.</li>
                </ol>
              </div>
            </div>
          )}

          {activeSection === 'best_practices' && (
            <div className="space-y-4 animate-in fade-in text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Mobile Web Best Practices</h2>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-slate-900 dark:text-white mb-1">1. Viewport Meta Tag</h4>
                  <p className="text-[11px] text-slate-500">
                    Always include <code>&lt;meta name=&quot;viewport&quot; content=&quot;width=device-width, initial-scale=1.0, viewport-fit=cover&quot;&gt;</code> in your website header for edge-to-edge rendering around safe area insets.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-slate-900 dark:text-white mb-1">2. Touch Target Sizing</h4>
                  <p className="text-[11px] text-slate-500">
                    Buttons and links should have a minimum tappable area of 44x44 CSS pixels with generous padding to prevent accidental clicks on mobile screens.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-slate-900 dark:text-white mb-1">3. Disable iOS Double-Tap Zoom Delays</h4>
                  <p className="text-[11px] text-slate-500">
                    Use <code>touch-action: manipulation;</code> in your global CSS to eliminate the default 300ms mobile touch delay for hyper-responsive native clicks.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'build_formats' && (
            <div className="space-y-4 animate-in fade-in text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Understanding Build Formats</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <h4 className="font-bold text-slate-900 dark:text-white">APK (Android Package Kit)</h4>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Standard format for direct device installation, sideloading, or internal team QA. Can be emailed or hosted for direct download.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <h4 className="font-bold text-slate-900 dark:text-white">AAB (Android App Bundle)</h4>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Required format for Google Play. Google Play splits the bundle to deliver only the assets and code needed for each specific user device.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <h4 className="font-bold text-slate-900 dark:text-white">Xcode Swift Project</h4>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Source code repository containing <code>AppDelegate.swift</code>, <code>ViewController.swift</code>, and Assets catalog ready for Xcode code signing.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <h4 className="font-bold text-slate-900 dark:text-white">IPA (iOS App Store Package)</h4>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Compiled iOS binary produced when building with certified Apple Distribution certificates and provisioning profiles via CI/CD.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'troubleshooting' && (
            <div className="space-y-4 animate-in fade-in text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Troubleshooting Common Issues</h2>

              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-2.5">
                  <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>&quot;Can&apos;t install app. There&apos;s a problem with the app file&quot; / Parsing Error</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Android&apos;s Package Installer shows this error when an APK fails binary parsing, alignment, or signature verification before installation. Web-to-app converters most commonly trigger it when <code>AndroidManifest.xml</code> is stored as plain text instead of compiled Binary AXML, <code>classes.dex</code> or <code>resources.arsc</code> is malformed/missing, uncompressed resources are not 4-byte <code>zipalign</code>ed (Android 11+), or APK Signature Scheme v2/v3 is absent.
                  </p>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="font-semibold text-slate-900 dark:text-white">How to Inspect &amp; Re-sign Manually (Android SDK):</div>
                    <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[10px] overflow-x-auto leading-relaxed">{`# 1. Verify binary AndroidManifest.xml & minSdk/targetSdk
aapt2 dump badging app.apk
aapt2 dump xmltree app.apk --file AndroidManifest.xml

# 2. Align uncompressed entries to 4-byte boundaries (run BEFORE signing)
zipalign -p -f -v 4 app-unsigned.apk app-aligned.apk

# 3. Sign with v1 (JAR) + v2 + v3 (APK Signing Block) schemes
apksigner sign --ks release.keystore --ks-key-alias mykey \\
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \\
  --out app-signed.apk app-aligned.apk

# 4. Verify all signature schemes & alignment
apksigner verify --verbose --print-certs app-signed.apk`}</pre>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong>Play Protect &amp; Device Checks:</strong> Ensure <code>minSdkVersion</code> &le; your phone&apos;s Android API level, uninstall any prior debug-signed app with the same package name, allow <em>Install unknown apps</em> for your browser/Files app, and tap <em>More details &rarr; Install anyway</em> if Google Play Protect flags a new self-signed certificate.
                    </p>
                  </div>
                </div>

                {/* Interactive APK Inspector */}
                <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span>APK Package Diagnostic Inspector</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Select any <code>.apk</code> file to verify binary AXML manifest, DEX bytecode, 4-byte zipalign, and v1/v2/v3 signatures.
                      </p>
                    </div>
                    <label className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{inspectingApk ? 'Inspecting...' : 'Inspect .APK File'}</span>
                      <input
                        type="file"
                        accept=".apk,application/vnd.android.package-archive"
                        onChange={handleInspectApkFile}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {inspectError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300">
                      {inspectError}
                    </div>
                  )}

                  {apkReport && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>{apkReport.filename} ({apkReport.entryCount} entries)</span>
                        <span className={apkReport.issues.length === 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          {apkReport.issues.length === 0 ? 'All Checks Passed' : `${apkReport.issues.length} Issue(s) Found`}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {[
                          { label: 'Valid ZIP Archive', ok: apkReport.validZip },
                          { label: 'Binary AXML Manifest', ok: apkReport.hasBinaryManifest },
                          { label: 'Compiled resources.arsc', ok: apkReport.hasResourcesArsc },
                          { label: 'Valid classes.dex', ok: apkReport.hasValidDex },
                          { label: '4-Byte Zipaligned', ok: apkReport.isZipAligned },
                          { label: 'v1 + v2 + v3 Signatures', ok: apkReport.hasV1Signature && apkReport.hasV2Signature && apkReport.hasV3Signature },
                        ].map((check) => (
                          <div key={check.label} className="flex items-center gap-1.5">
                            {check.ok ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            )}
                            <span className="truncate">{check.label}</span>
                          </div>
                        ))}
                      </div>
                      {apkReport.issues.length > 0 && (
                        <ul className="list-disc pl-4 text-rose-600 dark:text-rose-400 space-y-0.5 pt-1">
                          {apkReport.issues.map((issue, idx) => (
                            <li key={idx}>{issue}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20">
                  <div className="font-bold text-rose-800 dark:text-rose-300">X-Frame-Options in Browser Simulator vs Native App</div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Web browsers block iframes from loading websites with <code>X-Frame-Options: SAMEORIGIN</code>. In the native Android APK and iOS IPA, <strong>native WKWebView / Android WebView does NOT enforce browser iframe restrictions</strong>; your website loads normally without issue.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="font-bold text-slate-900 dark:text-white">OAuth / Google Sign-In Inside WebView</div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Google restricts OAuth sign-in inside embedded WebViews for security. Configure our <strong>External Link Routing</strong> to open identity provider domains in the system browser tab or Custom Tabs.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
