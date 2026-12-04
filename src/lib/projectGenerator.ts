import JSZip from 'jszip';
import { AppProject } from '../types';

export function generateAndroidProjectFiles(project: AppProject): Record<string, string> {
  const pkg = project.androidConfig?.packageName || 'com.web2app.app';
  const pkgPath = pkg.replace(/\./g, '/');
  const appName = project.appName || 'Web2App';
  let websiteUrl = project.websiteUrl || 'https://yourwebsite.com';
  if (!/^https?:\/\//i.test(websiteUrl)) {
    websiteUrl = 'https://' + websiteUrl;
  }

  let websiteHost = 'yourwebsite.com';
  try {
    websiteHost = new URL(websiteUrl).host;
  } catch {
    websiteHost = websiteUrl.replace(/^https?:\/\//i, '').split('/')[0] || 'yourwebsite.com';
  }

  const permissions = project.permissions || {
    camera: false,
    microphone: false,
    location: false,
    photos: false,
    notifications: true,
    storage: false,
  };

  const androidConfig = project.androidConfig || {
    packageName: pkg,
    versionName: '1.0.0',
    versionCode: 1,
    minSdk: 24,
    targetSdk: 35,
    format: 'apk',
    orientation: 'portrait',
    swipeNavigation: true,
    backButtonBehavior: 'history_or_confirm',
    pullToRefresh: true,
    externalLinks: 'browser',
    allowedDomains: [],
    fullScreenMode: 'normal',
  };

  const manifestPermissions: string[] = ['    <uses-permission android:name="android.permission.INTERNET" />', '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'];
  if (permissions.camera) {
    manifestPermissions.push('    <uses-permission android:name="android.permission.CAMERA" />');
    manifestPermissions.push('    <uses-feature android:name="android.hardware.camera" android:required="false" />');
  }
  if (permissions.microphone) {
    manifestPermissions.push('    <uses-permission android:name="android.permission.RECORD_AUDIO" />');
    manifestPermissions.push('    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />');
  }
  if (permissions.location) {
    manifestPermissions.push('    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />');
    manifestPermissions.push('    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />');
  }
  if (permissions.notifications) {
    manifestPermissions.push('    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
  }
  if (permissions.photos || permissions.storage) {
    manifestPermissions.push('    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />');
    manifestPermissions.push('    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />');
  }

  const orientationAttr =
    androidConfig.orientation === 'portrait'
      ? 'android:screenOrientation="portrait"'
      : androidConfig.orientation === 'landscape'
      ? 'android:screenOrientation="landscape"'
      : 'android:screenOrientation="unspecified"';

  const manifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools"
    package="${pkg}">

${manifestPermissions.join('\n')}

    <application
        android:allowBackup="true"
        android:dataExtractionRules="@xml/data_extraction_rules"
        android:fullBackupContent="@xml/backup_rules"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.Web2App"
        android:usesCleartextTraffic="false"
        tools:targetApi="34">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            ${orientationAttr}
            android:configChanges="orientation|screenSize|keyboardHidden|screenLayout"
            android:theme="@style/Theme.Web2App">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;

  const allowedDomainsList = (androidConfig.allowedDomains || []).map((d) => `, "${d}"`).join('');

  const mainActivity = `package ${pkg}

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.webkit.*
import android.widget.ProgressBar
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar

    private val targetUrl = "${websiteUrl}"
    private val allowedDomains = listOf(
        Uri.parse(targetUrl).host ?: "${websiteHost}"${allowedDomainsList}
    )

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        progressBar = findViewById(R.id.progressBar)

        setupWebView()
        setupBackNavigation()
        setupSwipeRefresh()

        if (savedInstanceState == null) {
            webView.loadUrl(targetUrl)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = ${project.webViewEngine.javaScriptEnabled}
        settings.domStorageEnabled = ${project.webViewEngine.domStorageEnabled}
        settings.databaseEnabled = ${project.webViewEngine.databaseEnabled}
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.textZoom = 100
        settings.setSupportMultipleWindows(true)
        settings.allowFileAccess = ${project.webViewEngine.allowFileAccess}
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        webView.scrollBarStyle = View.SCROLLBARS_INSIDE_OVERLAY
        ${project.webViewEngine.userAgent ? `settings.userAgentString = "${project.webViewEngine.userAgent}"` : '// Default user agent'}

        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                progressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host ?: ""

                val isAllowed = allowedDomains.any { host.contains(it, ignoreCase = true) }
                ${
                  project.androidConfig.externalLinks === 'browser'
                    ? `if (!isAllowed) {
                    val intent = Intent(Intent.ACTION_VIEW, uri)
                    startActivity(intent)
                    return true
                }`
                    : `// Internal routing configured for in-app navigation`
                }
                return false
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                ${project.permissions.location ? 'callback?.invoke(origin, true, false)' : 'callback?.invoke(origin, false, false)'}
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.grant(request.resources)
            }
        }
    }

    private fun setupSwipeRefresh() {
        swipeRefresh.isEnabled = ${project.androidConfig.pullToRefresh}
        swipeRefresh.setOnRefreshListener {
            webView.reload()
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    ${
                      project.androidConfig.backButtonBehavior === 'history_or_confirm'
                        ? `AlertDialog.Builder(this@MainActivity)
                        .setTitle("Exit App")
                        .setMessage("Do you want to exit ${appName}?")
                        .setPositiveButton("Exit") { _, _ -> finish() }
                        .setNegativeButton("Cancel", null)
                        .show()`
                        : 'finish()'
                    }
                }
            }
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }
}
`;

  const activityLayout = `<?xml version="1.0" encoding="utf-8"?>
<androidx.swiperefreshlayout.widget.SwipeRefreshLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/swipeRefresh"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:fitsSystemWindows="${androidConfig.fullScreenMode !== 'edge_to_edge'}">

    <RelativeLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent">

        <ProgressBar
            android:id="@+id/progressBar"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="4dp"
            android:layout_alignParentTop="true"
            android:visibility="gone"
            android:max="100" />

        <WebView
            android:id="@+id/webView"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:layout_below="@id/progressBar" />

    </RelativeLayout>
</androidx.swiperefreshlayout.widget.SwipeRefreshLayout>`;

  const appBuildGradle = `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "${pkg}"
    compileSdk = ${project.androidConfig.targetSdk || 35}

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = ${project.androidConfig.minSdk || 24}
        targetSdk = ${project.androidConfig.targetSdk || 35}
        versionCode = ${project.androidConfig.versionCode || 1}
        versionName = "${project.androidConfig.versionName || '1.0.0'}"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.11.0")
}`;

  const stringsXml = `<resources>
    <string name="app_name">${appName}</string>
</resources>`;

  const colorsXml = `<resources>
    <color name="primary">${project.splashScreen.bgColor || '#1E293B'}</color>
    <color name="white">#FFFFFFFF</color>
</resources>`;

  const themesXml = `<resources xmlns:tools="http://schemas.android.com/tools">
    <style name="Theme.Web2App" parent="Theme.MaterialComponents.DayNight.NoActionBar">
        <item name="colorPrimary">@color/primary</item>
        <item name="android:statusBarColor">@color/primary</item>
    </style>
</resources>`;

  const readme = `# ${appName} - Android Native Project

Generated with **Web2App Studio**.

## Quick Start
1. Open this directory in **Android Studio** (Hedgehog or newer).
2. Allow Gradle sync to complete.
3. Connect an Android device or start an emulator.
4. Click **Run** (Shift + F10).

## Generating Release Builds
- **APK**: \`./gradlew assembleRelease\`
- **AAB (App Bundle for Google Play)**: \`./gradlew bundleRelease\`

To sign release builds, configure your release keystore in \`app/build.gradle.kts\`.
`;

  return {
    'README.md': readme,
    'app/src/main/AndroidManifest.xml': manifest,
    [`app/src/main/java/${pkgPath}/MainActivity.kt`]: mainActivity,
    'app/src/main/res/layout/activity_main.xml': activityLayout,
    'app/src/main/res/values/strings.xml': stringsXml,
    'app/src/main/res/values/colors.xml': colorsXml,
    'app/src/main/res/values/themes.xml': themesXml,
    'app/build.gradle.kts': appBuildGradle,
    'build.gradle.kts': `// Top-level build file\nplugins {\n    alias(libs.plugins.android.application) apply false\n    alias(libs.plugins.kotlin.android) apply false\n}`,
    'settings.gradle.kts': `pluginManagement {\n    repositories {\n        google()\n        mavenCentral()\n        gradlePluginPortal()\n    }\n}\ndependencyResolutionManagement {\n    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n    repositories {\n        google()\n        mavenCentral()\n    }\n}\nrootProject.name = "${appName}"\ninclude(":app")`,
  };
}

export function generateIosProjectFiles(project: AppProject): Record<string, string> {
  const iosConfig = project.iosConfig || {
    bundleId: 'com.web2app.app',
    appName: project.appName || 'Web2App',
    version: '1.0.0',
    buildNumber: 1,
    orientation: 'portrait',
    statusBarStyle: 'default',
    safeAreaHandling: true,
    externalLinks: 'browser',
    allowedDomains: [],
  };

  const webViewEngine = project.webViewEngine || {
    javaScriptEnabled: true,
    domStorageEnabled: true,
    databaseEnabled: true,
    geolocationEnabled: false,
    userAgent: '',
    allowFileAccess: true,
    cacheMode: 'default',
  };

  const permissions = project.permissions || {
    camera: false,
    microphone: false,
    location: false,
    photos: false,
    notifications: true,
    storage: false,
  };

  const bundleId = iosConfig.bundleId || 'com.web2app.app';
  const appName = project.appName || iosConfig.appName || 'Web2App';
  let websiteUrl = project.websiteUrl || 'https://yourwebsite.com';
  if (!/^https?:\/\//i.test(websiteUrl)) {
    websiteUrl = 'https://' + websiteUrl;
  }

  let websiteHostname = 'yourwebsite.com';
  try {
    websiteHostname = new URL(websiteUrl).hostname;
  } catch {
    websiteHostname = websiteUrl.replace(/^https?:\/\//i, '').split('/')[0] || 'yourwebsite.com';
  }

  const appSwift = `import SwiftUI

@main
struct Web2App: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
`;

  const contentViewSwift = `import SwiftUI
import WebKit

struct ContentView: View {
    @State private var isLoading = true
    @State private var canGoBack = false
    @State private var webView: WKWebView?

    var body: some View {
        ZStack {
            WebViewContainer(
                url: URL(string: "${websiteUrl}")!,
                isLoading: $isLoading,
                canGoBack: $canGoBack,
                webViewInstance: $webView
            )
            .edgesIgnoringSafeArea(${iosConfig.safeAreaHandling ? '[]' : '.all'})

            if isLoading {
                VStack {
                    ProgressView()
                        .scaleEffect(1.2)
                        .progressViewStyle(CircularProgressViewStyle(tint: .accentColor))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(UIColor.systemBackground).opacity(0.8))
            }
        }
    }
}

struct WebViewContainer: UIViewRepresentable {
    let url: URL
    @Binding var isLoading: Bool
    @Binding var canGoBack: Bool
    @Binding var webViewInstance: WKWebView?

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        let viewportScript = """
            var existing = document.querySelector('meta[name=viewport]');
            var target = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
            if (existing) {
                existing.setAttribute('content', target);
            } else if (document.head) {
                var meta = document.createElement('meta');
                meta.name = 'viewport';
                meta.content = target;
                document.head.appendChild(meta);
            }
        """
        let userScript = WKUserScript(source: viewportScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        configuration.userContentController.addUserScript(userScript)
        let preferences = WKWebpagePreferences()
        preferences.allowsContentJavaScript = ${webViewEngine.javaScriptEnabled ?? true}
        configuration.defaultWebpagePreferences = preferences

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.minimumZoomScale = 1.0
        webView.scrollView.maximumZoomScale = 1.0
        webView.scrollView.bouncesZoom = false

        DispatchQueue.main.async {
            self.webViewInstance = webView
        }

        let request = URLRequest(url: url)
        webView.load(request)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        var parent: WebViewContainer

        init(_ parent: WebViewContainer) {
            self.parent = parent
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = true
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
                self.parent.canGoBack = webView.canGoBack
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
            }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }

            ${
              iosConfig.externalLinks === 'browser'
                ? `if let host = url.host, !host.contains("${websiteHostname}") {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }`
                : '// Open allowed links inside webview'
            }

            decisionHandler(.allow)
        }
    }
}
`;

  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>${bundleId}</string>
    <key>CFBundleName</key>
    <string>${appName}</string>
    <key>CFBundleDisplayName</key>
    <string>${appName}</string>
    <key>CFBundleIconName</key>
    <string>AppIcon</string>
    <key>CFBundleShortVersionString</key>
    <string>${iosConfig.version || '1.0.0'}</string>
    <key>CFBundleVersion</key>
    <string>${iosConfig.buildNumber || 1}</string>
    <key>LSRequiresIPhoneOS</key>
    <true/>
    <key>NSAppTransportSecurity</key>
    <dict>
        <key>NSAllowsArbitraryLoads</key>
        <false/>
    </dict>
    ${permissions.camera ? '<key>NSCameraUsageDescription</key><string>This app requires camera access to upload photos and scan QR codes.</string>' : ''}
    ${permissions.microphone ? '<key>NSMicrophoneUsageDescription</key><string>This app requires microphone access for audio recording.</string>' : ''}
    ${permissions.location ? '<key>NSLocationWhenInUseUsageDescription</key><string>This app uses your location to provide personalized services.</string>' : ''}
    ${permissions.photos ? '<key>NSPhotoLibraryUsageDescription</key><string>This app allows you to upload photos from your library.</string>' : ''}
    <key>UILaunchScreen</key>
    <dict/>
    <key>UISupportedInterfaceOrientations</key>
    <array>
        <string>UIInterfaceOrientationPortrait</string>
        ${iosConfig.orientation !== 'portrait' ? '<string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string>' : ''}
    </array>
</dict>
</plist>`;

  const readme = `# ${appName} - iOS Swift Native Project

Generated with **Web2App Studio**.

## Requirements
- macOS with Xcode 15 or newer installed.
- Active Apple Developer Program enrollment (for App Store distribution / TestFlight).

## How to Build & Run
1. Open this folder in **Xcode** (select \`Web2App.xcodeproj\` or create an empty SwiftUI project and copy files).
2. Select your development team under **Signing & Capabilities**.
3. Choose an iPhone simulator or connected physical device.
4. Press **Cmd + R** to run.

## App Store Signing
Apple requires valid provisioning profiles and certificates to create a distributable \`.ipa\` archive.
Select **Product > Archive** in Xcode to submit to TestFlight or the App Store.
`;

  return {
    'README.md': readme,
    'Web2App/Web2App.swift': appSwift,
    'Web2App/ContentView.swift': contentViewSwift,
    'Web2App/Info.plist': infoPlist,
  };
}

function decodeDataUrlPngBytes(dataUrl?: string): Uint8Array | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  try {
    const bin = atob(match[1].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.length > 32 ? bytes : null;
  } catch {
    return null;
  }
}

async function resolveIconPngBytesFallback(src?: string, size = 512): Promise<Uint8Array | null> {
  const direct = decodeDataUrlPngBytes(src);
  if (direct) return direct;
  if (!src || typeof src !== 'string' || !src.trim() || typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const trimmed = src.trim();
  const load = (url: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 2500);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });

  let img = await load(trimmed);
  if (!img && /^https?:\/\//i.test(trimmed)) {
    img = await load(`/api/webview-proxy?url=${encodeURIComponent(trimmed)}`);
  }
  if (!img || img.width <= 0 || img.height <= 0) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const scale = Math.max(size / img.width, size / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
    return decodeDataUrlPngBytes(canvas.toDataURL('image/png'));
  } catch {
    return null;
  }
}

export async function createProjectZip(project: AppProject, target: 'android' | 'ios' | 'both'): Promise<Blob> {
  const zip = new JSZip();
  const iconBytes = await resolveIconPngBytesFallback(project.iconUrl, 512);
  const roundIconBytes = decodeDataUrlPngBytes((project as any).iconRoundUrl) || iconBytes;

  if (target === 'android' || target === 'both') {
    const androidFiles = generateAndroidProjectFiles(project);
    const androidFolder = target === 'both' ? zip.folder('android') : zip;
    for (const [filePath, content] of Object.entries(androidFiles)) {
      androidFolder?.file(filePath, content);
    }
    if (iconBytes && androidFolder) {
      const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
      for (const d of densities) {
        androidFolder.file(`app/src/main/res/mipmap-${d}/ic_launcher.png`, iconBytes);
        androidFolder.file(`app/src/main/res/mipmap-${d}/ic_launcher_round.png`, roundIconBytes || iconBytes);
      }
    }
  }

  if (target === 'ios' || target === 'both') {
    const iosFiles = generateIosProjectFiles(project);
    const iosFolder = target === 'both' ? zip.folder('ios') : zip;
    for (const [filePath, content] of Object.entries(iosFiles)) {
      iosFolder?.file(filePath, content);
    }
    if (iconBytes && iosFolder) {
      iosFolder.file(
        'Web2App/Assets.xcassets/Contents.json',
        JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2)
      );
      iosFolder.file('Web2App/Assets.xcassets/AppIcon.appiconset/AppIcon.png', iconBytes);
      iosFolder.file(
        'Web2App/Assets.xcassets/AppIcon.appiconset/Contents.json',
        JSON.stringify(
          {
            images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
            info: { author: 'xcode', version: 1 },
          },
          null,
          2
        )
      );
    }
  }

  // Root project manifest
  zip.file(
    'web2app.config.json',
    JSON.stringify(
      {
        generator: 'Web2App Studio v1.0',
        projectId: project.id,
        appName: project.appName,
        websiteUrl: project.websiteUrl,
        timestamp: new Date().toISOString(),
        settings: project,
      },
      null,
      2
    )
  );

  return await zip.generateAsync({ type: 'blob' });
}
