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
} from 'lucide-react';
import { MobileDevicePreview } from './MobileDevicePreview';

interface LandingPageViewProps {
  onStartNow: (url?: string) => void;
  onOpenAuth: () => void;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({ onStartNow, onOpenAuth }) => {
  const [quickUrl, setQuickUrl] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let url = quickUrl.trim();
    if (url) {
      if (!/^https?:\/\//i.test(url)) {
        url = 'https://' + url.replace(/^\/\//, '');
      }
      onStartNow(url);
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
    <div className="space-y-20 pb-16">
      {/* HERO SECTION */}
      <section className="relative pt-12 pb-20 px-4 sm:px-6 max-w-7xl mx-auto">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold mb-6 shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>Modern Native App Packaging Engine</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.15]">
            Convert any website into a{' '}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-sky-600">
              native mobile app
            </span>
          </h1>

          <p className="mt-4 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Turn your web application, e-commerce storefront, or dashboard into production-ready Android APK/AAB and iOS packages in minutes. Zero boilerplate required.
          </p>

          {/* Quick URL Launch Box */}
          <form onSubmit={handleQuickSubmit} className="mt-8 max-w-xl mx-auto flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="url"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="https://yourwebsite.com"
                className="w-full pl-10 pr-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 shadow-sm outline-none"
              />
            </div>
            <button
              type="submit"
              className="py-3 px-6 rounded-xl font-semibold text-sm bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2"
            >
              <span>Convert App</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-6 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Google Play &amp; App Store Ready
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Export Raw Kotlin &amp; Swift
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Live Interactive Simulator
            </span>
          </div>
        </div>

        {/* Live Interactive Hero Demo Phone */}
        <div className="mt-12 flex justify-center">
          <div className="p-4 sm:p-6 rounded-3xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-sm">
            <div className="text-center mb-4">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Live Interactive Simulator
              </span>
            </div>
            <MobileDevicePreview
              url={quickUrl}
              appName="Web2App Preview"
              targetPlatform="both"
              splashBg="#0F172A"
              className="max-w-md"
            />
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
        <div className="p-8 sm:p-12 rounded-3xl bg-slate-900 text-white shadow-xl relative overflow-hidden">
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
        <div className="p-8 sm:p-12 rounded-3xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-sky-600 text-white shadow-xl">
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
