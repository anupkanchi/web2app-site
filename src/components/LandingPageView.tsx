import React, { useState } from 'react';
import {
  Smartphone,
  Apple,
  Globe,
  ArrowRight,
  Shield,
  Zap,
  Download,
  Sliders,
  CheckCircle2,
  ChevronDown,
  Layers,
  Sparkles,
  ExternalLink,
  Code2,
  Lock,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { MobileDevicePreview } from './MobileDevicePreview';
import { api } from '../lib/api';
import { AppProject, UrlValidationResult } from '../types';
import { deriveWebsiteName, normalizeUrl } from '../lib/websiteInfo';
import { downloadProjectPackage } from '../lib/packageDownloader';

interface LandingPageViewProps {
  onStartNow: (url?: string) => void;
  onOpenAuth: () => void;
  onPreviewModal?: (url: string, appName?: string) => void;
  isLoggedIn?: boolean;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onStartNow,
  onOpenAuth,
  onPreviewModal,
  isLoggedIn = false,
}) => {
  const [quickUrl, setQuickUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('https://example.com');
  const [previewAppName, setPreviewAppName] = useState('Web2App Preview');
  const [previewValidation, setPreviewValidation] = useState<UrlValidationResult | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const parseAndNormalizeInput = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const normalized = normalizeUrl(trimmed);
    try {
      const parsed = new URL(normalized);
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return null;
      }
      return normalized;
    } catch {
      return null;
    }
  };

  const triggerLivePreview = async (targetInput: string, scrollIntoView = true) => {
    const normalized = parseAndNormalizeInput(targetInput);
    if (!normalized) {
      setUrlError('Please enter a valid website link (e.g. www.example.com or example.com).');
      return;
    }
    setUrlError(null);
    setPreviewValidation(null);
    setPreviewUrl(normalized);
    setPreviewAppName(deriveWebsiteName(normalized) || 'Web2App Preview');
    setPreviewing(true);

    if (scrollIntoView) {
      const el = document.getElementById('live-interactive-simulator-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    try {
      const res = await api.validateUrl(normalized);
      setPreviewValidation(res);
      if (res.siteName || res.title) {
        setPreviewAppName(res.siteName || res.title || deriveWebsiteName(normalized) || 'Web2App Preview');
      }
    } catch {
      setPreviewValidation(null);
    } finally {
      setPreviewing(false);
    }
  };

  // Debounced auto-preview when user finishes typing a complete domain
  React.useEffect(() => {
    const candidate = parseAndNormalizeInput(quickUrl);
    if (!candidate) return;
    const tldPart = candidate.replace(/^https?:\/\//i, '').split('/')[0].split('.').pop() || '';
    if (tldPart.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setUrlError(null);
      setPreviewValidation(null);
      setPreviewUrl(candidate);
      setPreviewAppName(deriveWebsiteName(candidate) || 'Web2App Preview');
      try {
        const res = await api.validateUrl(candidate);
        if (!cancelled) {
          setPreviewValidation(res);
          if (res.siteName || res.title) {
            setPreviewAppName(res.siteName || res.title || deriveWebsiteName(candidate) || 'Web2App Preview');
          }
        }
      } catch {
        if (!cancelled) setPreviewValidation(null);
      }
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quickUrl]);

  const handleQuickPreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerLivePreview(quickUrl, true);
  };

  const handleConvertClick = () => {
    const typedNormalized = parseAndNormalizeInput(quickUrl);
    const targetUrl = typedNormalized || previewUrl;
    onStartNow(targetUrl);
  };

  const handleDownloadApkNoLogin = async () => {
    const typedNormalized = parseAndNormalizeInput(quickUrl);
    const targetUrl = typedNormalized || previewUrl;
    const derivedName = typedNormalized ? deriveWebsiteName(typedNormalized) || 'Web2App' : previewAppName || 'Web2App';
    setDownloadingApk(true);
    setDownloadError(null);
    try {
      const quickProject = {
        id: 'quick_apk',
        userId: 'anonymous',
        appName: derivedName,
        websiteUrl: targetUrl,
        developerName: 'web2app.site',
        targetPlatform: 'android' as const,
        splashScreen: { bgColor: '#4F46E5', durationSeconds: 2, mode: 'dark' as const },
        androidConfig: {
          packageName: `com.web2app.${derivedName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app'}`,
          versionName: '1.0.0',
          versionCode: 1,
          minSdk: 24,
          targetSdk: 35,
          format: 'apk' as const,
          orientation: 'portrait' as const,
          swipeNavigation: true,
          backButtonBehavior: 'history_or_confirm' as const,
          pullToRefresh: true,
          externalLinks: 'browser' as const,
          allowedDomains: [],
          fullScreenMode: 'normal' as const,
        },
        iosConfig: {
          bundleId: 'com.web2app.app',
          appName: derivedName,
          version: '1.0.0',
          buildNumber: 1,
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
      await downloadProjectPackage(quickProject, 'apk');
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not generate APK right now. Please try again.');
    } finally {
      setDownloadingApk(false);
    }
  };

  const faqs = [
    {
      q: 'Do I get the complete native source code for Android and iOS?',
      a: 'Yes! Web2App Studio generates full native source projects: Kotlin + Gradle for Android, and Swift + WKWebView for iOS. You can download the source archive ZIP anytime to open in Android Studio or Xcode.',
    },
    {
      q: 'Can I publish these generated applications to Google Play and Apple App Store?',
      a: 'Yes. For Android, you can generate release-ready AAB (Android App Bundle) or direct-install APK files. For iOS, we generate the signed Xcode project compliant with Apple App Store review guidelines.',
    },
    {
      q: 'How does the in-browser mobile preview work?',
      a: 'The preview renders your target website within a high-precision device viewport frame (iPhone 16 Pro and Pixel 8 Pro). You can interact with links, test touch responsiveness, change screen orientation, and test responsive layouts.',
    },
    {
      q: 'Can my mobile app access hardware features like the camera and GPS?',
      a: 'Yes. Our Permission Manager allows you to enable HTML5 Geolocation, Camera, Microphone, and Photo Gallery access, injecting the proper AndroidManifest.xml and iOS Info.plist entitlement keys automatically.',
    },
    {
      q: 'Does it support offline caching and local storage?',
      a: 'Yes. The underlying WebView engine is configured with DOM LocalStorage, SessionStorage, IndexedDB, and HTTP cache support so user sessions and state remain intact across app launches.',
    },
  ];

  return (
    <div className="w-full max-w-full overflow-x-clip space-y-14 sm:space-y-20 pb-16">
      {/* HERO SECTION */}
      <section className="relative pt-8 sm:pt-12 pb-12 sm:pb-20 px-4 sm:px-6 max-w-7xl mx-auto">
        <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] sm:text-xs font-semibold mb-5 sm:mb-6 shadow-xs max-w-full">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">Modern Native App Packaging Engine</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.15] break-words">
            Convert any website into a{' '}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-sky-600">
              native mobile app
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Turn your web application, e-commerce storefront, or dashboard into production-ready Android APK/AAB and iOS packages in minutes. Zero boilerplate required.
          </p>

          {/* Quick URL Preview Box (No http/https required, no login required) */}
          <form onSubmit={handleQuickPreviewSubmit} noValidate className="mt-8 max-w-xl mx-auto flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                id="landing-url-input"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={quickUrl}
                onChange={(e) => {
                  setQuickUrl(e.target.value);
                  if (urlError) setUrlError(null);
                }}
                placeholder="www.yourwebsite.com"
                className="w-full pl-10 pr-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 shadow-sm outline-none"
              />
            </div>
            <button
              id="landing-preview-btn"
              type="submit"
              disabled={previewing}
              className="py-3 px-6 rounded-xl font-semibold text-sm bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              <span>{previewing ? 'Loading...' : 'Preview'}</span>
            </button>
          </form>

          {urlError && (
            <div className="mt-2.5 max-w-xl mx-auto flex items-center justify-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{urlError}</span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> Google Play &amp; App Store Ready
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> Export Raw Kotlin &amp; Swift
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> Live Interactive Simulator
            </span>
          </div>
        </div>

        {/* Live Interactive Hero Demo Phone */}
        <div id="live-interactive-simulator-section" className="mt-8 sm:mt-10 flex justify-center">
          <div className="w-full max-w-3xl p-3 sm:p-6 rounded-2xl sm:rounded-3xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-sm flex flex-col items-center overflow-hidden">
            <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-4 px-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0 max-w-full">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider shrink-0">
                  Live Interactive Simulator
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  ({previewUrl.replace(/^https?:\/\//i, '')})
                </span>
              </div>
              {onPreviewModal && (
                <button
                  type="button"
                  id="landing-open-preview-modal-btn"
                  onClick={() => onPreviewModal(previewUrl, previewAppName)}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Open Simulator Modal</span>
                </button>
              )}
            </div>

            <MobileDevicePreview
              url={previewUrl}
              appName={previewAppName}
              targetPlatform="both"
              splashBg="#0F172A"
              validationResult={previewValidation}
              simulatorOnly={true}
              allowQr={false}
              allowAppDownloadQr={false}
              defaultShowQr={false}
              onOpenModal={onPreviewModal ? () => onPreviewModal(previewUrl, previewAppName) : undefined}
              className="w-full max-w-2xl"
            />

            {/* Bottom Action Bar */}
            <div className="w-full mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 px-2">
              <div className="text-center sm:text-left">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Ready to turn {previewUrl.replace(/^https?:\/\//i, '')} into a mobile app?
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isLoggedIn
                    ? 'Download an instant Android .APK right away or customize icons, splash screens & iOS builds in Studio.'
                    : 'Sign in to customize app icons, splash screens, and generate signed Android APK/AAB and iOS packages.'}
                </p>
              </div>
              <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2.5 shrink-0">
                {isLoggedIn && (
                  <button
                    id="landing-download-apk-btn"
                    type="button"
                    onClick={handleDownloadApkNoLogin}
                    disabled={downloadingApk}
                    className="w-full sm:w-auto py-3.5 px-5 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>{downloadingApk ? 'Building APK...' : 'Download .APK'}</span>
                  </button>
                )}
                <button
                  id="landing-convert-app-btn"
                  type="button"
                  onClick={handleConvertClick}
                  className="w-full sm:w-auto py-3.5 px-6 rounded-xl font-bold text-sm bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span>Convert App</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {downloadError && (
              <div className="w-full mt-3 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FEATURE HIGHLIGHTS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Everything needed to ship enterprise-grade mobile apps
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-2">
            Engineered with deep native hooks, compliant permission descriptors, and battle-tested WebView architecture.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              icon: Smartphone,
              title: 'Android APK & AAB Packages',
              desc: 'Generate sideloadable debug APKs for internal QA or optimized Android App Bundles (AAB) with Min SDK 24+ for Google Play distribution.',
            },
            {
              icon: Apple,
              title: 'iOS Swift & Xcode Workspace',
              desc: 'High-performance WKWebView container with safe-area insets, Dynamic Island adaptation, and human interface guidelines compliance.',
            },
            {
              icon: Sliders,
              title: 'Hardware Permission Manager',
              desc: 'Toggle access for Camera, Microphone, GPS Geolocation, Photo Library, and Push Notifications with clean user permission dialogs.',
            },
            {
              icon: Layers,
              title: 'Automated Asset Generator',
              desc: 'Upload a single 1024x1024 logo. We auto-generate all required Android mipmap densities (mdpi to xxxhdpi) and iOS AppIcon bundles.',
            },
            {
              icon: Zap,
              title: 'Pull-to-Refresh & Native Gestures',
              desc: 'Fluid touch gestures, native swipe-to-refresh, back-button history navigation, and edge-to-edge system bar immersion.',
            },
            {
              icon: Code2,
              title: 'Full Source Code Ownership',
              desc: 'Zero lock-in. Download complete source code archives anytime and modify Gradle files or Swift controllers to your exact specifications.',
            },
          ].map((feat, i) => {
            const Icon = feat.icon;
            return (
              <div
                key={i}
                className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-2">{feat.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="p-6 sm:p-12 rounded-2xl sm:rounded-3xl bg-slate-900 text-white shadow-xl relative overflow-hidden">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Four simple steps to your app store launch</h2>
            <p className="text-slate-400 text-xs sm:text-sm mt-2">
              From web URL to compiled native binaries ready for distribution.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-8">
            {[
              { step: '01', title: 'Enter Website URL', desc: 'Provide your website and verify mobile viewport rendering.' },
              { step: '02', title: 'Customize App Info', desc: 'Upload icons, customize native splash screen, and configure bundle identifiers.' },
              { step: '03', title: 'Select Permissions', desc: 'Enable camera, push notifications, or geolocation with one click.' },
              { step: '04', title: 'Build & Download', desc: 'Download native Android APK/AAB or Xcode Swift source project.' },
            ].map((s, idx) => (
              <div key={idx} className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60">
                <div className="text-indigo-400 font-mono text-xl font-black mb-2">{s.step}</div>
                <h4 className="font-bold text-sm text-white mb-1">{s.title}</h4>
                <p className="text-xs text-slate-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-400">
              No credit card required. Free tier includes unlimited project drafts and native code downloads.
            </div>
            <button
              onClick={() => onStartNow()}
              className="px-6 py-2.5 rounded-xl font-semibold text-xs bg-white text-slate-900 hover:bg-slate-100 transition-colors"
            >
              Get Started for Free
            </button>
          </div>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Frequently Asked Questions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Technical details regarding native wrappers, store policies, and build architecture.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
            >
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="w-full p-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-slate-900 dark:text-white"
              >
                <span>{faq.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${openFaq === i ? 'rotate-180' : ''}`}
                />
              </button>
              {openFaq === i && (
                <div className="px-4 pb-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-3">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* BOTTOM CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
        <div className="p-6 sm:p-12 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-sky-600 text-white shadow-xl">
          <h2 className="text-2xl sm:text-3xl font-bold">Ready to build your mobile application?</h2>
          <p className="mt-2 text-xs sm:text-sm text-indigo-100 max-w-xl mx-auto">
            Experience the ease of Web2App Studio. Test your website in the live mobile simulator and download your native Android or iOS project today.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => onStartNow()}
              className="px-6 py-3 rounded-xl font-semibold text-xs bg-white text-indigo-700 hover:bg-slate-100 shadow-md transition-colors"
            >
              Launch App Wizard
            </button>
            <button
              onClick={onOpenAuth}
              className="px-6 py-3 rounded-xl font-semibold text-xs bg-indigo-800/60 hover:bg-indigo-800 text-white border border-indigo-400/30 transition-colors flex items-center gap-2"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Sign In / Continue with Google</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
