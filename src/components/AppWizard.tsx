import React, { useState, useEffect, useRef } from 'react';
import {
  Globe,
  Smartphone,
  Layers,
  Sliders,
  Shield,
  FileCode,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Save,
  Download,
  Upload,
  Check,
  ExternalLink,
  Plus,
  Trash2,
  Info,
  Sparkles,
  RefreshCw,
  Settings,
  Lock,
  RotateCcw,
  User,
  Eye,
  Play,
  X,
  Crop,
} from 'lucide-react';
import {
  AppProject,
  UrlValidationResult,
  Platform,
  BuildFormat,
  UserProfile,
} from '../types';
import { api } from '../lib/api';
import { createProjectZip } from '../lib/projectGenerator';
import { downloadProjectPackage, getProjectDownloadUrl } from '../lib/packageDownloader';
import { DownloadModal } from './DownloadModal';
import { UpdateVersionModal } from './UpdateVersionModal';
import { MobileDevicePreview } from './MobileDevicePreview';
import { IconCropModal } from './IconCropModal';
import {
  cleanUrlDisplay,
  normalizeUrl,
  deriveWebsiteName,
  deriveWebsiteDescription,
  cleanExtractedTitle,
  extractDomain,
} from '../lib/websiteInfo';

interface AppWizardProps {
  initialProject?: AppProject | null;
  currentUser?: UserProfile | null;
  onSave: (project: AppProject) => void;
  onStartBuild: (projectId: string, platform: Platform, format?: BuildFormat) => void;
  onCancel: () => void;
  onPreviewApp?: (project: AppProject, options?: { simulatorOnly?: boolean }) => void;
}

export const AppWizard: React.FC<AppWizardProps> = ({
  initialProject,
  currentUser,
  onSave,
  onStartBuild,
  onCancel,
  onPreviewApp,
}) => {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [downloadingQuickApk, setDownloadingQuickApk] = useState(false);
  const [quickDownloadSuccess, setQuickDownloadSuccess] = useState(false);
  const [showInlinePreview, setShowInlinePreview] = useState(false);
  const [inlineSimulatorOnly, setInlineSimulatorOnly] = useState(false);
  const [urlChecking, setUrlChecking] = useState(false);
  const [urlValidation, setUrlValidation] = useState<UrlValidationResult | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [iconPreview, setIconPreview] = useState<string>(initialProject?.iconUrl || '');
  const [rawUploadedIconSrc, setRawUploadedIconSrc] = useState<string>(initialProject?.iconUrl || '');
  const [cropModalSrc, setCropModalSrc] = useState<string | null>(null);
  const [iconDimensionWarning, setIconDimensionWarning] = useState<string | null>(null);
  const [activePlatformTab, setActivePlatformTab] = useState<'android' | 'ios'>('android');
  const [newAllowedDomain, setNewAllowedDomain] = useState('');

  // Auto-population tracking state
  const initialUrlDisplay = cleanUrlDisplay(initialProject?.websiteUrl || '');
  const [urlInputDisplay, setUrlInputDisplay] = useState<string>(initialUrlDisplay);

  const initialDevName = initialProject?.developerName || 'web2app.site';

  const [hasUserEditedName, setHasUserEditedName] = useState<boolean>(
    !!initialProject?.appName && initialProject.appName !== deriveWebsiteName(initialProject?.websiteUrl || '')
  );
  const [hasUserEditedDeveloper, setHasUserEditedDeveloper] = useState<boolean>(
    !!initialProject?.developerName && initialProject.developerName !== 'web2app.site'
  );
  const [hasUserEditedDescription, setHasUserEditedDescription] = useState<boolean>(
    !!initialProject?.shortDescription && !initialProject.shortDescription.startsWith('Official mobile application for')
  );
  const [isNameAutoDetected, setIsNameAutoDetected] = useState<boolean>(false);
  const [isDescriptionAutoDetected, setIsDescriptionAutoDetected] = useState<boolean>(false);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Form State
  const [project, setProject] = useState<Partial<AppProject>>({
    id: initialProject?.id,
    appName: initialProject?.appName || '',
    websiteUrl: initialProject?.websiteUrl || (initialUrlDisplay ? `https://${initialUrlDisplay}` : ''),
    shortDescription: initialProject?.shortDescription || '',
    developerName: initialDevName,
    targetPlatform: initialProject?.targetPlatform || 'both',
    iconUrl: initialProject?.iconUrl || '',
    splashScreen: initialProject?.splashScreen || {
      bgColor: '#0F172A',
      durationSeconds: 2,
      mode: 'dark',
      titleText: initialProject?.appName || '',
    },
    androidConfig: initialProject?.androidConfig || {
      packageName: 'com.example.app',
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
    },
    iosConfig: initialProject?.iosConfig || {
      bundleId: 'com.example.app',
      appName: initialProject?.appName || 'Web2App',
      version: '1.0.0',
      buildNumber: 1,
      orientation: 'portrait',
      statusBarStyle: 'default',
      safeAreaHandling: true,
      externalLinks: 'browser',
      allowedDomains: [],
    },
    permissions: initialProject?.permissions || {
      camera: false,
      microphone: false,
      location: false,
      photos: false,
      notifications: true,
      storage: false,
    },
    webViewEngine: initialProject?.webViewEngine || {
      javaScriptEnabled: true,
      domStorageEnabled: true,
      databaseEnabled: true,
      geolocationEnabled: false,
      userAgent: '',
      allowFileAccess: true,
      cacheMode: 'default',
    },
    status: initialProject?.status || 'draft',
  });

  // Automatically propose package name from app name
  const handleAppNameChange = (name: string) => {
    const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    setProject((prev) => ({
      ...prev,
      appName: name,
      splashScreen: {
        ...prev.splashScreen!,
        titleText: name,
      },
      androidConfig: {
        ...prev.androidConfig!,
        packageName:
          !prev.id &&
          (prev.androidConfig?.packageName === 'com.example.app' || prev.androidConfig?.packageName?.startsWith('com.company.')) &&
          clean
            ? `com.company.${clean}`
            : prev.androidConfig!.packageName,
      },
      iosConfig: {
        ...prev.iosConfig!,
        appName: name,
        bundleId:
          !prev.id &&
          (prev.iosConfig?.bundleId === 'com.example.app' || prev.iosConfig?.bundleId?.startsWith('com.company.')) &&
          clean
            ? `com.company.${clean}`
            : prev.iosConfig!.bundleId,
      },
    }));
  };

  // URL Verification and HTML Metadata Extraction
  const handleVerifyUrl = async (overrideUrl?: string, isSilent = false) => {
    const rawTarget = overrideUrl || project.websiteUrl || (urlInputDisplay ? `https://${urlInputDisplay}` : '');
    const targetUrl = normalizeUrl(rawTarget);
    if (!targetUrl) {
      if (!isSilent) setUrlError('Please enter a website address');
      return;
    }
    setUrlChecking(true);
    if (!isSilent) setUrlError(null);
    try {
      const result = await api.validateUrl(targetUrl);
      setUrlValidation(result);

      if (result.ok) {
        const liveTitle = result.siteName || cleanExtractedTitle(result.title || '');
        const liveDescription = result.description;

        if (liveTitle && (!hasUserEditedName || !project.appName)) {
          handleAppNameChange(liveTitle);
          setIsNameAutoDetected(true);
        }

        if (liveDescription && (!hasUserEditedDescription || !project.shortDescription)) {
          setProject((prev) => ({ ...prev, shortDescription: liveDescription }));
          setIsDescriptionAutoDetected(true);
        }

        if (result.iconUrl && !project.iconUrl) {
          setProject((prev) => ({ ...prev, iconUrl: result.iconUrl }));
          setIconPreview(result.iconUrl);
        }
      } else if (!isSilent) {
        setUrlError(result.warning || 'Website could not be reached. Ensure domain is public.');
      }
    } catch (e: any) {
      if (!isSilent) setUrlError(e.message || 'Validation request failed');
    } finally {
      setUrlChecking(false);
    }
  };

  // Handle URL input change (no need for https://)
  const handleUrlChange = (value: string) => {
    const cleaned = cleanUrlDisplay(value);
    setUrlInputDisplay(cleaned);

    const fullUrl = cleaned ? `https://${cleaned}` : '';
    const domain = extractDomain(cleaned);

    setUrlValidation(null);
    setUrlError(null);

    // Auto-derive App Name and Description if not manually edited by user
    const autoName = deriveWebsiteName(cleaned);
    const autoDesc = deriveWebsiteDescription(autoName, cleaned);

    setProject((prev) => {
      const shouldUpdateName = !hasUserEditedName || !prev.appName;
      const shouldUpdateDesc = !hasUserEditedDescription || !prev.shortDescription;

      const newAppName = shouldUpdateName && autoName ? autoName : (prev.appName || '');
      const newShortDesc = shouldUpdateDesc && autoDesc ? autoDesc : (prev.shortDescription || '');
      const cleanToken = newAppName.toLowerCase().replace(/[^a-z0-9]/g, '');

      return {
        ...prev,
        websiteUrl: fullUrl,
        appName: newAppName,
        shortDescription: newShortDesc,
        splashScreen: {
          ...prev.splashScreen!,
          titleText: newAppName || prev.splashScreen?.titleText || '',
        },
        androidConfig: {
          ...prev.androidConfig!,
          packageName:
            !prev.id &&
            (prev.androidConfig?.packageName === 'com.example.app' || prev.androidConfig?.packageName?.startsWith('com.company.')) &&
            cleanToken
              ? `com.company.${cleanToken}`
              : prev.androidConfig!.packageName,
          allowedDomains: domain && !prev.androidConfig?.allowedDomains?.includes(domain)
            ? [domain, ...(prev.androidConfig?.allowedDomains || [])]
            : prev.androidConfig!.allowedDomains,
        },
        iosConfig: {
          ...prev.iosConfig!,
          appName: newAppName || prev.iosConfig!.appName,
          bundleId:
            !prev.id &&
            (prev.iosConfig?.bundleId === 'com.example.app' || prev.iosConfig?.bundleId?.startsWith('com.company.')) &&
            cleanToken
              ? `com.company.${cleanToken}`
              : prev.iosConfig!.bundleId,
          allowedDomains: domain && !prev.iosConfig?.allowedDomains?.includes(domain)
            ? [domain, ...(prev.iosConfig?.allowedDomains || [])]
            : prev.iosConfig!.allowedDomains,
        },
      };
    });

    if (!hasUserEditedName && autoName) {
      setIsNameAutoDetected(true);
    }
    if (!hasUserEditedDescription && autoDesc) {
      setIsDescriptionAutoDetected(true);
    }

    // Debounced automatic background verification to fetch HTML metadata
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (domain && domain.includes('.') && domain.length >= 4) {
      debounceTimerRef.current = setTimeout(() => {
        handleVerifyUrl(fullUrl, true);
      }, 750);
    }
  };

  // Initial mount effect for preset URL
  useEffect(() => {
    if (initialProject?.websiteUrl) {
      const cleanDisplay = cleanUrlDisplay(initialProject.websiteUrl);
      setUrlInputDisplay(cleanDisplay);

      if (!initialProject.appName) {
        const autoName = deriveWebsiteName(cleanDisplay);
        if (autoName) {
          handleAppNameChange(autoName);
          setIsNameAutoDetected(true);
        }
      }
      if (!initialProject.shortDescription) {
        const autoName = initialProject.appName || deriveWebsiteName(cleanDisplay);
        const autoDesc = deriveWebsiteDescription(autoName, cleanDisplay);
        if (autoDesc) {
          setProject((prev) => ({ ...prev, shortDescription: autoDesc }));
          setIsDescriptionAutoDetected(true);
        }
      }

      handleVerifyUrl(initialProject.websiteUrl, true);
    }
  }, [initialProject?.websiteUrl]);

  // User manual edits handlers (allowing free user edits)
  const handleUserAppNameChange = (name: string) => {
    setHasUserEditedName(true);
    setIsNameAutoDetected(false);
    handleAppNameChange(name);
  };

  const handleUserDeveloperChange = (developer: string) => {
    setHasUserEditedDeveloper(true);
    setProject((prev) => ({ ...prev, developerName: developer }));
  };

  const handleUserDescriptionChange = (desc: string) => {
    setHasUserEditedDescription(true);
    setIsDescriptionAutoDetected(false);
    setProject((prev) => ({ ...prev, shortDescription: desc }));
  };

  const handleResetAppNameFromWebsite = () => {
    const derived = urlValidation?.siteName || cleanExtractedTitle(urlValidation?.title || '') || deriveWebsiteName(urlInputDisplay);
    if (derived) {
      setHasUserEditedName(false);
      setIsNameAutoDetected(true);
      handleAppNameChange(derived);
    }
  };

  const handleResetDescriptionFromWebsite = () => {
    const derived = urlValidation?.description || deriveWebsiteDescription(project.appName || '', urlInputDisplay);
    if (derived) {
      setHasUserEditedDescription(false);
      setIsDescriptionAutoDetected(true);
      setProject((prev) => ({ ...prev, shortDescription: derived }));
    }
  };

  const handleResetDeveloperToCurrentUser = () => {
    setHasUserEditedDeveloper(false);
    setProject((prev) => ({ ...prev, developerName: 'web2app.site' }));
  };

  // Icon Upload & Dimension Verification (opens interactive Crop/Zoom/Rotate editor -> crisp 512x512 PNG)
  const handleIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setIconDimensionWarning('Please upload an image file (PNG, JPG, WebP, GIF, or SVG).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setIconDimensionWarning('Icon file size must be under 10MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      const img = new Image();
      img.onload = () => {
        setIconDimensionWarning(null);
        setRawUploadedIconSrc(rawDataUrl);
        setCropModalSrc(rawDataUrl);
      };
      img.onerror = () => {
        setIconDimensionWarning('Could not decode image file. Please try another image.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleClearIcon = () => {
    setIconPreview('');
    setRawUploadedIconSrc('');
    setIconDimensionWarning(null);
    setProject((prev) => ({ ...prev, iconUrl: '' }));
  };

  // Preset Icons Generator
  const selectPresetIcon = (bgColor: string, emoji: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.arc(256, 256, 256, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '220px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emoji, 256, 270);

      const dataUrl = canvas.toDataURL('image/png');
      setIconPreview(dataUrl);
      setIconDimensionWarning(null);
      setProject((prev) => ({ ...prev, iconUrl: dataUrl }));
    }
  };

  // Allowed Domains Management
  const addAllowedDomain = () => {
    if (!newAllowedDomain.trim()) return;
    const cleanDomain = newAllowedDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const currentAndroid = project.androidConfig?.allowedDomains || [];
    const currentIos = project.iosConfig?.allowedDomains || [];

    if (!currentAndroid.includes(cleanDomain)) {
      setProject((prev) => ({
        ...prev,
        androidConfig: {
          ...prev.androidConfig!,
          allowedDomains: [...currentAndroid, cleanDomain],
        },
        iosConfig: {
          ...prev.iosConfig!,
          allowedDomains: [...currentIos, cleanDomain],
        },
      }));
    }
    setNewAllowedDomain('');
  };

  const removeAllowedDomain = (domain: string) => {
    setProject((prev) => ({
      ...prev,
      androidConfig: {
        ...prev.androidConfig!,
        allowedDomains: prev.androidConfig?.allowedDomains.filter((d) => d !== domain) || [],
      },
      iosConfig: {
        ...prev.iosConfig!,
        allowedDomains: prev.iosConfig?.allowedDomains.filter((d) => d !== domain) || [],
      },
    }));
  };

  // Save Project
  const handleSave = async (): Promise<AppProject | null> => {
    if (saving) return null;
    setActionError(null);

    const rawUrl = (project.websiteUrl || (urlInputDisplay ? `https://${urlInputDisplay}` : '')).trim();
    const normalizedWebsiteUrl = rawUrl ? normalizeUrl(rawUrl) : '';
    if (!normalizedWebsiteUrl) {
      setActionError('Please enter a website URL in Step 1 before saving or creating your app.');
      return null;
    }

    const derivedName = (project.appName || deriveWebsiteName(normalizedWebsiteUrl) || 'My Mobile App').trim();
    const payload: Partial<AppProject> = {
      ...project,
      appName: derivedName,
      websiteUrl: normalizedWebsiteUrl,
    };

    setSaving(true);
    setSaveSuccess(false);
    try {
      let saved: AppProject;
      if (payload.id) {
        saved = await api.updateProject(payload.id, payload);
      } else {
        saved = await api.createProject(payload);
      }
      setProject(saved);
      setSaveSuccess(true);
      onSave(saved);
      setTimeout(() => setSaveSuccess(false), 3000);
      return saved;
    } catch (err: any) {
      setActionError(err?.message || 'Failed to save project. Please try again.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Download Source Project Archive
  const handleDownloadProjectZip = async (target: 'android' | 'ios' | 'both') => {
    if (!project.appName || !project.websiteUrl) {
      setActionError('Please configure App Name and Website URL first.');
      return;
    }
    setActionError(null);
    try {
      const blob = await createProjectZip(project as AppProject, target);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.appName.replace(/[^a-zA-Z0-9]/g, '_')}_${target}_project.zip`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      document.body.removeChild(a);
    } catch (err: any) {
      setActionError('Error generating project files: ' + (err?.message || 'Unknown error'));
    }
  };

  // Steps Definition - Clean 7-step flow including result & download screen
  const steps = [
    { id: 1, name: 'Website Info', icon: Globe },
    { id: 2, name: 'Identity & Icons', icon: Layers },
    { id: 3, name: 'Platform Settings', icon: Sliders },
    { id: 4, name: 'Permissions', icon: Shield },
    { id: 5, name: 'Link Routing', icon: ExternalLink },
    { id: 6, name: 'Review & Build', icon: FileCode },
    { id: 7, name: 'App Result & Actions', icon: CheckCircle2 },
  ];

  // Validation before going to next step
  const canProceed = () => {
    if (currentStep === 1) {
      return !!project.websiteUrl && !!project.appName;
    }
    if (currentStep === 3) {
      // Validate Android Package format
      const pkg = project.androidConfig?.packageName || '';
      const pkgValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg);
      const bundleValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(project.iosConfig?.bundleId || '');
      return pkgValid && bundleValid;
    }
    return true;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Wizard Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
            <span>Mobile App Studio Wizard</span>
            <span>•</span>
            <span>{project.id ? 'Edit Project' : 'New Project'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {project.appName || 'Untitled Mobile Project'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure native WebView container parameters, assets, and Android/iOS build configurations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {project.websiteUrl && (
            <button
              type="button"
              id="wizard-test-simulator-btn"
              onClick={() => {
                if (onPreviewApp) {
                  onPreviewApp(project as AppProject, { simulatorOnly: true });
                } else {
                  setInlineSimulatorOnly(true);
                  setShowInlinePreview(true);
                }
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Test in Simulator</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            id="wizard-save-btn"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 transition-all flex items-center gap-2 shadow-xs"
          >
            {saving ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : saveSuccess ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? 'Saving...' : saveSuccess ? 'Saved!' : 'Save Project'}</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Stepper Navigation */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
        <div className="flex items-center justify-between min-w-[700px] gap-2">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isCompleted = currentStep > step.id;
            const isCurrent = currentStep === step.id;

            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  onClick={() => setCurrentStep(step.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                    isCurrent
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                      : isCompleted
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs ${
                      isCurrent
                        ? 'bg-white/20 text-white'
                        : isCompleted
                        ? 'bg-indigo-200 dark:bg-indigo-800 text-indigo-900 dark:text-indigo-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <span className="whitespace-nowrap">{step.name}</span>
                </button>
                {idx < steps.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 mx-1 transition-colors ${
                      isCompleted ? 'bg-indigo-400 dark:bg-indigo-700' : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* STEP CONTENT CONTAINER */}
      <div className="max-w-4xl mx-auto w-full">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm">
          {/* STEP 1: Website Info */}
          {currentStep === 1 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Website Information</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Enter the production or staging website you want to wrap into a mobile application.
                  </p>
                </div>

                {/* URL Input */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Website URL <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      No need to type <code className="text-indigo-600 dark:text-indigo-400 font-mono font-semibold">https://</code>
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-500 overflow-hidden shadow-xs">
                      <div className="inline-flex items-center gap-1.5 px-3.5 bg-slate-100 dark:bg-slate-800/90 border-r border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-mono font-medium select-none">
                        <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>https://</span>
                      </div>
                      <input
                        id="wizard-url-input"
                        type="text"
                        value={urlInputDisplay}
                        onChange={(e) => handleUrlChange(e.target.value)}
                        placeholder="yourwebsite.com or subdomain.store.io"
                        className="flex-1 px-3.5 py-2.5 text-sm bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      id="wizard-validate-url-btn"
                      onClick={() => handleVerifyUrl()}
                      disabled={urlChecking || !urlInputDisplay}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {urlChecking ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{urlChecking ? 'Verifying...' : 'Verify URL'}</span>
                    </button>
                  </div>

                  {urlError && (
                    <div className="mt-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{urlError}</span>
                    </div>
                  )}

                  {urlValidation && urlValidation.ok && (
                    <div className="mt-2.5 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <div className="flex-1">
                        <div className="flex items-center justify-between font-semibold">
                          <span>Website Reachable ({urlValidation.responseTimeMs}ms)</span>
                          {urlValidation.title && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-normal">Metadata synchronized</span>
                          )}
                        </div>
                        {urlValidation.warning && (
                          <div className="mt-1 text-slate-600 dark:text-slate-400">{urlValidation.warning}</div>
                        )}
                      </div>
                    </div>
                  )}

                  {project.websiteUrl && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="text-slate-600 dark:text-slate-300">Target Website:</span>
                        <span className="font-mono text-indigo-600 dark:text-indigo-400 font-medium truncate max-w-xs">{project.websiteUrl}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          id="wizard-step1-simulator-btn"
                          onClick={() => {
                            if (onPreviewApp) {
                              onPreviewApp(project as AppProject, { simulatorOnly: true });
                            } else {
                              setInlineSimulatorOnly(true);
                              setShowInlinePreview(true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors shadow-2xs cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Test in Simulator</span>
                        </button>
                        <a
                          href={project.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 hover:text-indigo-600 dark:hover:text-indigo-400 text-slate-700 dark:text-slate-200 font-medium transition-colors shadow-2xs"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open &amp; Check Website</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                {/* App Name & Developer */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Application Name <span className="text-rose-500">*</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {isNameAutoDetected && (
                          <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                            <Sparkles className="w-2.5 h-2.5" /> Auto-detected
                          </span>
                        )}
                        {hasUserEditedName && (
                          <button
                            type="button"
                            onClick={handleResetAppNameFromWebsite}
                            className="text-[10px] text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1 transition-colors"
                            title="Re-detect name from website"
                          >
                            <RotateCcw className="w-2.5 h-2.5" /> Re-detect
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      id="wizard-name-input"
                      type="text"
                      value={project.appName || ''}
                      onChange={(e) => handleUserAppNameChange(e.target.value)}
                      placeholder="e.g., Acme Mobile App"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Developer / Organization
                      </label>
                      <div className="flex items-center gap-2">
                        {!hasUserEditedDeveloper && (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md font-medium">
                            <User className="w-2.5 h-2.5 text-slate-400" /> Default: web2app.site
                          </span>
                        )}
                        {hasUserEditedDeveloper && (
                          <button
                            type="button"
                            onClick={handleResetDeveloperToCurrentUser}
                            className="text-[10px] text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1 transition-colors"
                            title="Reset to web2app.site"
                          >
                            <RotateCcw className="w-2.5 h-2.5" /> Reset to web2app.site
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      id="wizard-developer-input"
                      type="text"
                      value={project.developerName || ''}
                      onChange={(e) => handleUserDeveloperChange(e.target.value)}
                      placeholder="e.g., web2app.site"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Short Description */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Short Description
                    </label>
                    <div className="flex items-center gap-2">
                      {isDescriptionAutoDetected && (
                        <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                          <Sparkles className="w-2.5 h-2.5" /> Auto-detected
                        </span>
                      )}
                      {hasUserEditedDescription && (
                        <button
                          type="button"
                          onClick={handleResetDescriptionFromWebsite}
                          className="text-[10px] text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1 transition-colors"
                          title="Re-detect description from website"
                        >
                          <RotateCcw className="w-2.5 h-2.5" /> Re-detect
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    id="wizard-description-input"
                    rows={2}
                    value={project.shortDescription || ''}
                    onChange={(e) => handleUserDescriptionChange(e.target.value)}
                    placeholder="Brief summary of what the mobile app does..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                  />
                </div>

                {/* Target Platform Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Target Platforms
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: 'both', label: 'Android & iOS', desc: 'Recommended dual-target' },
                      { id: 'android', label: 'Android Only', desc: 'Google Play & APK/AAB' },
                      { id: 'ios', label: 'iOS Only', desc: 'Apple App Store & Xcode' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setProject((prev) => ({ ...prev, targetPlatform: p.id as Platform }))}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          project.targetPlatform === p.id
                            ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 ring-2 ring-indigo-600/20'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="font-semibold text-xs text-slate-900 dark:text-white">{p.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Identity & Icons / Splash Screen */}
            {currentStep === 2 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">App Icon &amp; Splash Screen</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Upload your high-resolution icon. The studio automatically generates required Android mipmap and iOS AppIcon bundles.
                  </p>
                </div>

                {/* Icon Uploader & Presets */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Upload Custom Icon (Any Size — Crop &amp; Zoom to Fit)
                    </label>
                    <div className="p-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center text-center bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100/60 dark:hover:bg-slate-800 transition-colors">
                      <Upload className="w-8 h-8 text-slate-400 mb-2" />
                      <label
                        htmlFor="icon-upload-input"
                        className="cursor-pointer text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Choose image file
                        <input
                          id="icon-upload-input"
                          type="file"
                          accept="image/*"
                          onChange={handleIconUpload}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-slate-400 mt-1">Any image size up to 10MB (auto-formatted on apply)</p>
                      {iconPreview && (
                        <div className="mt-2.5 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            id="wizard-edit-crop-icon-btn"
                            onClick={() => setCropModalSrc(rawUploadedIconSrc || iconPreview)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center gap-1 cursor-pointer"
                          >
                            <Crop className="w-3 h-3" />
                            <span>Edit / Crop Icon</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleClearIcon}
                            className="text-[11px] text-rose-500 hover:text-rose-600 font-medium underline cursor-pointer"
                          >
                            Remove custom icon
                          </button>
                        </div>
                      )}
                    </div>

                    {iconDimensionWarning && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                        <span>{iconDimensionWarning}</span>
                      </div>
                    )}

                    {/* Preset Generator Buttons */}
                    <div className="mt-4">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Or Pick a Preset Template</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {[
                          { bg: '#3B82F6', emoji: '🚀' },
                          { bg: '#10B981', emoji: '🛍️' },
                          { bg: '#8B5CF6', emoji: '⚡' },
                          { bg: '#F59E0B', emoji: '📈' },
                          { bg: '#EF4444', emoji: '🎯' },
                        ].map((preset, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => selectPresetIcon(preset.bg, preset.emoji)}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-lg hover:scale-110 transition-transform shadow-xs"
                            style={{ backgroundColor: preset.bg }}
                          >
                            {preset.emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Icon Previews in Android & iOS Shapes */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
                      Generated Icon Preview
                    </h3>

                    <div className="grid grid-cols-2 gap-4 text-center">
                      <div>
                        <div className="text-[11px] text-slate-500 mb-1.5 font-medium">Android (Adaptive)</div>
                        <div className="w-16 h-16 mx-auto rounded-full bg-slate-200 dark:bg-slate-700 p-0.5 shadow-md flex items-center justify-center overflow-hidden">
                          {iconPreview ? (
                            <img src={iconPreview} alt="Android Icon" className="w-full h-full object-cover" />
                          ) : (
                            <Smartphone className="w-8 h-8 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1 font-mono">ic_launcher_round</div>
                      </div>

                      <div>
                        <div className="text-[11px] text-slate-500 mb-1.5 font-medium">iOS (Squircle)</div>
                        <div className="w-16 h-16 mx-auto rounded-[18px] bg-slate-200 dark:bg-slate-700 p-0.5 shadow-md flex items-center justify-center overflow-hidden">
                          {iconPreview ? (
                            <img src={iconPreview} alt="iOS Icon" className="w-full h-full object-cover" />
                          ) : (
                            <Smartphone className="w-8 h-8 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1 font-mono">AppIcon (1024px)</div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                      <div>• Android Mipmaps: mdpi (48px), hdpi (72px), xhdpi (96px), xxhdpi (144px), xxxhdpi (192px)</div>
                      <div>• Google Play Store: 512x512px 32-bit PNG</div>
                      <div>• Apple App Store: 1024x1024px sRGB standard</div>
                    </div>
                  </div>
                </div>

                {/* Splash Screen Settings */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">Native Splash Screen</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    The splash screen is rendered by native Android 12+ SplashScreen API and iOS LaunchScreen while your website initializes.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Background Color
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={project.splashScreen?.bgColor || '#0F172A'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              splashScreen: { ...prev.splashScreen!, bgColor: e.target.value },
                            }))
                          }
                          className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer p-0.5 bg-transparent"
                        />
                        <input
                          type="text"
                          value={project.splashScreen?.bgColor || '#0F172A'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              splashScreen: { ...prev.splashScreen!, bgColor: e.target.value },
                            }))
                          }
                          className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Splash Duration ({project.splashScreen?.durationSeconds || 2}s)
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        step={0.5}
                        value={project.splashScreen?.durationSeconds || 2}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            splashScreen: { ...prev.splashScreen!, durationSeconds: parseFloat(e.target.value) },
                          }))
                        }
                        className="w-full mt-2"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Display Mode
                      </label>
                      <select
                        value={project.splashScreen?.mode || 'dark'}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            splashScreen: { ...prev.splashScreen!, mode: e.target.value as any },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="dark">Dark Mode</option>
                        <option value="light">Light Mode</option>
                        <option value="system">Follow System</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Platform Settings (Android & iOS) */}
            {currentStep === 3 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Platform Settings</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Configure package identifiers, SDK targets, and OS-specific hardware handling.
                  </p>
                </div>

                {/* Sub-tabs: Android / iOS */}
                <div className="flex border-b border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActivePlatformTab('android')}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
                      activePlatformTab === 'android'
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Android Configuration</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePlatformTab('ios')}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
                      activePlatformTab === 'ios'
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>iOS Configuration</span>
                  </button>
                </div>

                {/* ANDROID CONFIG */}
                {activePlatformTab === 'android' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Package Name (ApplicationId) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={project.androidConfig?.packageName}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, packageName: e.target.value.toLowerCase() },
                            }))
                          }
                          placeholder="com.example.myapp"
                          className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                        <div className="text-[10px] text-slate-400 mt-1">Must contain at least two segments (e.g., com.company.app).</div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Build Output Format
                          </label>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                            APK / AAB / Both
                          </span>
                        </div>
                        <select
                          value={project.androidConfig?.format || 'apk'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, format: e.target.value as any },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        >
                          <option value="apk">APK (Direct Device Testing / Sideload)</option>
                          <option value="aab">AAB (Android App Bundle for Google Play Store)</option>
                          <option value="both">Both APK &amp; AAB (Dual Output: Testing + Play Store)</option>
                        </select>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                          {project.androidConfig?.format === 'both'
                            ? 'Dual output: Generates both .apk for direct testing and .aab for Google Play publication.'
                            : project.androidConfig?.format === 'aab'
                            ? 'Google Play required format for all new store app submissions.'
                            : 'Installable APK package for local device testing and third-party app stores.'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Version Name
                        </label>
                        <input
                          type="text"
                          value={project.androidConfig?.versionName}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, versionName: e.target.value },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Version Code
                        </label>
                        <input
                          type="number"
                          value={project.androidConfig?.versionCode}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, versionCode: parseInt(e.target.value) || 1 },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Min SDK
                        </label>
                        <select
                          value={project.androidConfig?.minSdk || 24}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, minSdk: parseInt(e.target.value) },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value={24}>API 24 (Android 7.0)</option>
                          <option value={26}>API 26 (Android 8.0)</option>
                          <option value={28}>API 28 (Android 9.0)</option>
                          <option value={31}>API 31 (Android 12)</option>
                        </select>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Target SDK
                          </label>
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                            Play Store 2024+
                          </span>
                        </div>
                        <select
                          value={project.androidConfig?.targetSdk || 35}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, targetSdk: parseInt(e.target.value) },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium"
                        >
                          <option value={35}>API 35 (Android 15 - Current Market Standard)</option>
                          <option value={34}>API 34 (Android 14 - Google Play Minimum)</option>
                          <option value={36}>API 36 (Android 16 - Developer Preview)</option>
                        </select>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
                          <span>Updated to latest Google Play target standard</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Screen Orientation
                        </label>
                        <select
                          value={project.androidConfig?.orientation || 'portrait'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, orientation: e.target.value as any },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="portrait">Portrait Only</option>
                          <option value="landscape">Landscape Only</option>
                          <option value="both">Auto-Rotate (Both)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Android Back Button Behavior
                        </label>
                        <select
                          value={project.androidConfig?.backButtonBehavior || 'history_or_confirm'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, backButtonBehavior: e.target.value as any },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="history_or_confirm">WebView History Back &rarr; Exit Confirmation</option>
                          <option value="history_or_exit">WebView History Back &rarr; Immediate Exit</option>
                          <option value="always_exit">Always Exit App</option>
                        </select>
                      </div>
                    </div>

                    {/* Toggles */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 cursor-pointer">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">Pull-to-Refresh</div>
                          <div className="text-[11px] text-slate-500">Native swipe gesture to reload webview</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={project.androidConfig?.pullToRefresh}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: { ...prev.androidConfig!, pullToRefresh: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 text-indigo-600 rounded"
                        />
                      </label>

                      <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 cursor-pointer">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">Edge-to-Edge Display</div>
                          <div className="text-[11px] text-slate-500">Transparent status &amp; navigation bars</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={project.androidConfig?.fullScreenMode === 'edge_to_edge'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              androidConfig: {
                                ...prev.androidConfig!,
                                fullScreenMode: e.target.checked ? 'edge_to_edge' : 'normal',
                              },
                            }))
                          }
                          className="w-4 h-4 text-indigo-600 rounded"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* IOS CONFIG */}
                {activePlatformTab === 'ios' && (
                  <div className="space-y-4">
                    {/* Crucial Apple Disclaimer */}
                    <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-300">
                      <div className="flex items-center gap-2 font-semibold">
                        <Info className="w-4 h-4 text-sky-600" />
                        <span>Apple Developer &amp; App Store Signing Requirements</span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                        iOS builds and App Store distribution require Apple Developer credentials, provisioning profiles, and Apple&apos;s signing process. Web2App Studio generates an Xcode project with native Swift/WKWebView source code that you can open directly in Xcode or build via CI/CD.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Bundle Identifier <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={project.iosConfig?.bundleId}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              iosConfig: { ...prev.iosConfig!, bundleId: e.target.value.toLowerCase() },
                            }))
                          }
                          placeholder="com.example.myapp"
                          className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          iOS Status Bar Style
                        </label>
                        <select
                          value={project.iosConfig?.statusBarStyle || 'default'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              iosConfig: { ...prev.iosConfig!, statusBarStyle: e.target.value as any },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="default">Default (Auto adaptive)</option>
                          <option value="light">Light Content (White text)</option>
                          <option value="dark">Dark Content (Black text)</option>
                          <option value="hidden">Hidden</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Version (CFBundleShortVersionString)
                        </label>
                        <input
                          type="text"
                          value={project.iosConfig?.version}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              iosConfig: { ...prev.iosConfig!, version: e.target.value },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Build Number (CFBundleVersion)
                        </label>
                        <input
                          type="number"
                          value={project.iosConfig?.buildNumber}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              iosConfig: { ...prev.iosConfig!, buildNumber: parseInt(e.target.value) || 1 },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Safe-Area Inset Handling
                        </label>
                        <select
                          value={project.iosConfig?.safeAreaHandling ? 'enabled' : 'disabled'}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              iosConfig: { ...prev.iosConfig!, safeAreaHandling: e.target.value === 'enabled' },
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="enabled">Enabled (Recommended)</option>
                          <option value="disabled">Disabled (Full Bleed)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 4: Permissions & WebView Engine */}
            {currentStep === 4 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">App Permissions &amp; Web Engine</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Only request permissions that your website actually needs. Unnecessary permissions increase store rejection risks.
                  </p>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      id: 'camera',
                      name: 'Camera Access',
                      desc: 'Required only if your website takes photos, scans barcodes, or conducts video calls.',
                      platforms: 'Android & iOS',
                    },
                    {
                      id: 'microphone',
                      name: 'Microphone & Audio',
                      desc: 'Required if your web app records voice messages or WebRTC voice chats.',
                      platforms: 'Android & iOS',
                    },
                    {
                      id: 'location',
                      name: 'Geolocation',
                      desc: 'Allows HTML5 navigator.geolocation for maps, delivery, and store finders.',
                      platforms: 'Android & iOS',
                    },
                    {
                      id: 'photos',
                      name: 'Photo Library & Media',
                      desc: 'Enables file upload dialogs for image and video galleries.',
                      platforms: 'Android & iOS',
                    },
                    {
                      id: 'notifications',
                      name: 'Push & Local Notifications',
                      desc: 'Allows push alerts and background messaging prompts.',
                      platforms: 'Android & iOS',
                    },
                    {
                      id: 'storage',
                      name: 'File Storage / Downloads',
                      desc: 'Allows users to download PDF statements, invoices, and assets to device storage.',
                      platforms: 'Android',
                    },
                  ].map((perm) => (
                    <div
                      key={perm.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-slate-900 dark:text-white">{perm.name}</span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                            {perm.platforms}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{perm.desc}</p>
                      </div>

                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!(project.permissions as any)?.[perm.id]}
                          onChange={(e) =>
                            setProject((prev) => ({
                              ...prev,
                              permissions: {
                                ...prev.permissions!,
                                [perm.id]: e.target.checked,
                              },
                            }))
                          }
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  ))}
                </div>

                {/* WebView Engine Options */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-2">
                    Advanced WebView Engine Settings
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={project.webViewEngine?.domStorageEnabled}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            webViewEngine: { ...prev.webViewEngine!, domStorageEnabled: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Enable DOM LocalStorage &amp; SessionStorage</span>
                    </label>

                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={project.webViewEngine?.javaScriptEnabled}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            webViewEngine: { ...prev.webViewEngine!, javaScriptEnabled: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Enable JavaScript Execution</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: Link Routing & Navigation */}
            {currentStep === 5 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Link Routing &amp; External Links</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Control how the mobile app handles hyperlinks to external services (like payment gateways, social sign-ins, or partner sites).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    External Link Navigation Rule
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'browser', title: 'Open in System Browser', desc: 'Opens Safari or Chrome outside the app container' },
                      { id: 'in_app', title: 'Open Inside App', desc: 'Maintains all links within the WebView frame' },
                      { id: 'ask', title: 'Prompt User', desc: 'Displays a system dialog asking user preference' },
                    ].map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({
                            ...prev,
                            androidConfig: { ...prev.androidConfig!, externalLinks: mode.id as any },
                            iosConfig: { ...prev.iosConfig!, externalLinks: mode.id as any },
                          }))
                        }
                        className={`p-3 rounded-xl border text-left transition-all ${
                          project.androidConfig?.externalLinks === mode.id
                            ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 ring-2 ring-indigo-600/20'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="font-semibold text-xs text-slate-900 dark:text-white">{mode.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{mode.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Whitelist Domain Manager */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Internal In-App Whitelisted Domains
                  </label>
                  <p className="text-[11px] text-slate-400 mb-2">
                    These specific domains will always open inside the app container, regardless of external link rules (e.g. checkout.stripe.com, auth0.com).
                  </p>

                  <div className="flex gap-2 mb-3">
                    <input
                      type="text"
                      value={newAllowedDomain}
                      onChange={(e) => setNewAllowedDomain(e.target.value)}
                      placeholder="e.g., checkout.stripe.com"
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={addAllowedDomain}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Domain
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {project.androidConfig?.allowedDomains.map((dom) => (
                      <span
                        key={dom}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      >
                        <span>{dom}</span>
                        <button
                          type="button"
                          onClick={() => removeAllowedDomain(dom)}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 6: Review & Build */}
            {currentStep === 6 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Build Configuration &amp; Export</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Review your app specification sheet, save to your account, and submit to the automated build queue.
                  </p>
                </div>

                {/* Summary Spec Sheet */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden text-xs">
                  <div className="grid grid-cols-3 p-3 bg-slate-50 dark:bg-slate-800/50">
                    <span className="font-semibold text-slate-500">App Name</span>
                    <span className="col-span-2 font-bold text-slate-900 dark:text-white">{project.appName}</span>
                  </div>
                  <div className="grid grid-cols-3 p-3">
                    <span className="font-semibold text-slate-500">Website URL</span>
                    <span className="col-span-2 text-indigo-600 dark:text-indigo-400 truncate">{project.websiteUrl}</span>
                  </div>
                  <div className="grid grid-cols-3 p-3">
                    <span className="font-semibold text-slate-500">Android Package</span>
                    <span className="col-span-2 font-mono text-slate-700 dark:text-slate-300">
                      {project.androidConfig?.packageName} (v{project.androidConfig?.versionName})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 p-3">
                    <span className="font-semibold text-slate-500">iOS Bundle ID</span>
                    <span className="col-span-2 font-mono text-slate-700 dark:text-slate-300">
                      {project.iosConfig?.bundleId} (v{project.iosConfig?.version})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 p-3">
                    <span className="font-semibold text-slate-500">Permissions Active</span>
                    <span className="col-span-2 text-slate-700 dark:text-slate-300">
                      {Object.entries(project.permissions || {})
                        .filter(([_, active]) => active)
                        .map(([name]) => name)
                        .join(', ') || 'None (Zero extra permissions)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 p-3">
                    <span className="font-semibold text-slate-500">External Links</span>
                    <span className="col-span-2 text-slate-700 dark:text-slate-300 capitalize">
                      {project.androidConfig?.externalLinks.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                {/* Build Buttons Section */}
                <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-300 mb-1">
                    Automated Build Worker Dispatch
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
                    Launches background build pipelines with isolated Gradle/Xcode build runners.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      id="wizard-build-android-btn"
                      disabled={saving}
                      onClick={async () => {
                        const saved = await handleSave();
                        if (saved) onStartBuild(saved.id, 'android', project.androidConfig?.format);
                      }}
                      className="p-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 transition-all text-center disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Creating App...' : `Build Android (${project.androidConfig?.format === 'both' ? 'APK + AAB' : project.androidConfig?.format?.toUpperCase()})`}
                    </button>

                    <button
                      type="button"
                      id="wizard-build-ios-btn"
                      disabled={saving}
                      onClick={async () => {
                        const saved = await handleSave();
                        if (saved) onStartBuild(saved.id, 'ios', 'ios_project');
                      }}
                      className="p-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-xs shadow-sm transition-all text-center disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Creating App...' : 'Build iOS (Xcode / Swift)'}
                    </button>

                    <button
                      type="button"
                      id="wizard-build-both-btn"
                      disabled={saving}
                      onClick={async () => {
                        const saved = await handleSave();
                        if (saved) onStartBuild(saved.id, 'both');
                      }}
                      className="p-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white font-semibold text-xs shadow-md transition-all text-center disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Creating App...' : 'Build Both (Android & iOS)'}
                    </button>
                  </div>
                </div>

                {/* Instant Native Source Code Zip Generator */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">Export Native Source Projects</h4>
                      <p className="text-[11px] text-slate-500">
                        Download raw Kotlin/Gradle &amp; Swift/WKWebView source codes to edit in Android Studio or Xcode.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadProjectZip('android')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Android Zip
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadProjectZip('ios')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> iOS Zip
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 7: App Result & Actions Screen */}
            {currentStep === 7 && (
              <div className="space-y-6 animate-in fade-in">
                {/* Hero Success Card */}
                <div className="p-6 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-indigo-500/5 to-transparent border border-emerald-500/20 dark:border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-800 shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                      {project.iconUrl ? (
                        <img src={project.iconUrl} alt={project.appName} className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <Smartphone className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                          {project.appName}
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Auto-Approved
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span className="flex items-center gap-1">
                          <Globe className="w-3 h-3 text-slate-400" />
                          <span className="font-medium text-indigo-600 dark:text-indigo-400">{project.websiteUrl}</span>
                        </span>
                        <span>•</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {project.androidConfig?.packageName || 'com.web2app'} (v{project.androidConfig?.versionName || '1.0.0'})
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Edit Config
                    </button>
                    <button
                      type="button"
                      onClick={onCancel}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Dashboard
                    </button>
                  </div>
                </div>

                {/* 3 Primary Action Cards: Preview, Download, Update */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Action 1: Preview App */}
                  <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-indigo-400 dark:hover:border-indigo-600 transition-all">
                    <div>
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                        <Eye className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        1. Preview App
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        Interactive mobile simulator for iPhone 16 Pro &amp; Pixel 8 Pro with WebView container rendering and clear <strong>Exit Preview</strong> option.
                      </p>
                    </div>
                    <button
                      type="button"
                      id="result-preview-btn"
                      onClick={() => {
                        if (onPreviewApp) {
                          onPreviewApp(project as AppProject, { simulatorOnly: false });
                        } else {
                          setInlineSimulatorOnly(false);
                          setShowInlinePreview(true);
                        }
                      }}
                      className="mt-4 w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Launch Mobile Preview</span>
                    </button>
                  </div>

                  {/* Action 2: Download Packages */}
                  <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-emerald-400 dark:hover:border-emerald-600 transition-all">
                    <div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-3">
                        <Download className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        2. Download App
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        Download ready-to-install Android APK (.apk), Google Play App Bundle (.aab), iOS Xcode Project, or complete native source code.
                      </p>
                    </div>

                    <div className="mt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        id="quick-download-apk-btn"
                        onClick={async () => {
                          setActionError(null);
                          setDownloadingQuickApk(true);
                          try {
                            const saved = project.id ? project : await handleSave();
                            const targetProj = (saved || project) as AppProject;
                            await downloadProjectPackage(targetProj, 'apk');
                            setQuickDownloadSuccess(true);
                            setTimeout(() => setQuickDownloadSuccess(false), 5000);
                          } catch (err: any) {
                            setActionError('Download failed: ' + (err?.message || 'Unknown error'));
                          } finally {
                            setDownloadingQuickApk(false);
                          }
                        }}
                        disabled={downloadingQuickApk}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                      >
                        {downloadingQuickApk ? (
                          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>{downloadingQuickApk ? 'Generating APK...' : 'Download APK (.apk)'}</span>
                      </button>

                      {quickDownloadSuccess && (
                        <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>APK Download started!</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          id="result-download-btn"
                          onClick={() => setShowDownloadModal(true)}
                          className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>All Options (AAB, iOS, Zip)</span>
                        </button>

                        <a
                          href={getProjectDownloadUrl((project || { appName: 'app' }) as AppProject, 'apk')}
                          download={`${(project.appName || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}-v${project.androidConfig?.versionName || '1.0.0'}.apk`}
                          onClick={async (e) => {
                            e.preventDefault();
                            setActionError(null);
                            try {
                              await downloadProjectPackage(project as AppProject, 'apk');
                            } catch (err: any) {
                              setActionError('Download failed: ' + (err?.message || 'Unknown error'));
                            }
                          }}
                          className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-medium"
                        >
                          Direct link <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Action 3: Update {for new version} */}
                  <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-amber-400 dark:hover:border-amber-600 transition-all">
                    <div>
                      <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400 mb-3">
                        <RefreshCw className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        3. Update {'{for new version}'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        Bump release version (e.g. 1.0.0 → 1.0.1, code #2), attach change log release notes, and trigger an automated rebuild.
                      </p>
                    </div>
                    <button
                      type="button"
                      id="result-update-version-btn"
                      onClick={() => setShowUpdateModal(true)}
                      className="mt-4 w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Update for New Version</span>
                    </button>
                  </div>
                </div>

                {/* Direct Build Worker Launcher */}
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Cloud Build Worker
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Need binary artifacts compiled immediately on the automated queue?
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const saved = await handleSave();
                        if (saved) onStartBuild(saved.id, 'android');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Build Android
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const saved = await handleSave();
                        if (saved) onStartBuild(saved.id, 'both');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Build Both (Android &amp; iOS)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Stepper Footer Controls */}
            <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCurrentStep((prev) => Math.max(prev - 1, 1))}
                disabled={currentStep === 1}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Previous
              </button>

              {currentStep < 6 ? (
                <button
                  type="button"
                  id="wizard-next-step-btn"
                  onClick={() => setCurrentStep((prev) => Math.min(prev + 1, 6))}
                  disabled={!canProceed()}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : currentStep === 6 ? (
                <button
                  type="button"
                  id="wizard-complete-btn"
                  disabled={saving}
                  onClick={async () => {
                    const saved = await handleSave();
                    if (saved) setCurrentStep(7);
                  }}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{saving ? 'Creating App...' : 'Create App & View Result'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 transition-all cursor-pointer"
                >
                  Back to Dashboard
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Global Download Modal within Wizard */}
        {showDownloadModal && (
          <DownloadModal
            isOpen={showDownloadModal}
            project={
              {
                id: project.id || 'draft',
                appName: project.appName || 'My App',
                websiteUrl: project.websiteUrl || 'https://web2app.site',
                developerName: project.developerName || 'web2app.site',
                targetPlatform: project.targetPlatform || 'both',
                createdAt: project.createdAt || new Date().toISOString(),
                lastModified: project.lastModified || new Date().toISOString(),
                reviewStatus: project.reviewStatus || 'approved',
                androidConfig: project.androidConfig || {
                  packageName: 'com.web2app.app',
                  versionCode: 1,
                  versionName: '1.0.0',
                  minSdk: 24,
                  targetSdk: 35,
                },
                iosConfig: project.iosConfig || {
                  bundleId: 'com.web2app.app',
                  buildNumber: 1,
                  version: '1.0.0',
                },
                ...project,
              } as AppProject
            }
            onClose={() => setShowDownloadModal(false)}
          />
        )}

        {/* Global Update Version Modal within Wizard */}
        {showUpdateModal && project.appName && (
          <UpdateVersionModal
            isOpen={showUpdateModal}
            project={project as AppProject}
            currentUserEmail={currentUser?.email}
            onClose={() => setShowUpdateModal(false)}
            onUpdated={(updated) => {
              setProject(updated);
              setIconPreview(updated.iconUrl || '');
              onSave(updated);
            }}
            onBuildAndSave={(pid, platform) => {
              onStartBuild(pid, platform);
            }}
          />
        )}

        {/* Interactive Icon Crop / Zoom / Rotate Modal */}
        <IconCropModal
          isOpen={Boolean(cropModalSrc)}
          imageSrc={cropModalSrc || ''}
          splashBgColor={project.splashScreen?.bgColor || '#0F172A'}
          onCancel={() => setCropModalSrc(null)}
          onApply={(croppedPngDataUrl) => {
            setIconPreview(croppedPngDataUrl);
            setProject((prev) => ({ ...prev, iconUrl: croppedPngDataUrl }));
            setCropModalSrc(null);
          }}
        />

        {/* Inline Mobile Simulator Preview with Prominent Exit Option */}
        {showInlinePreview && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInlinePreview(false);
            }}
          >
            <div className="w-full max-w-4xl max-h-[95vh] overflow-y-auto bg-slate-900 rounded-3xl p-6 border border-slate-800 shadow-2xl relative flex flex-col items-center">
              <div className="w-full flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-white text-sm">
                    Mobile Simulator Preview • {project.appName}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800">
                    Auto-Approved
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInlinePreview(false)}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Exit Mobile Simulator"
                >
                  <X className="w-4 h-4" />
                  <span>Exit Preview</span>
                </button>
              </div>
              <MobileDevicePreview
                url={project.websiteUrl || 'https://example.com'}
                appName={project.appName || 'Mobile App'}
                targetPlatform={project.targetPlatform || 'both'}
                splashBg={project.splashScreen?.bgColor || '#0F172A'}
                pullToRefresh={project.androidConfig?.pullToRefresh ?? true}
                iconUrl={project.iconUrl}
                packageName={project.androidConfig?.packageName}
                version={project.androidConfig?.versionName}
                versionCode={project.androidConfig?.versionCode}
                projectId={project.id}
                validationResult={urlValidation}
                simulatorOnly={inlineSimulatorOnly}
                allowQr={
                  !inlineSimulatorOnly &&
                  Boolean(
                    project.id &&
                      project.id !== 'draft' &&
                      (project.status === 'ready' || project.status === 'build_successful')
                  )
                }
                defaultShowQr={false}
                allowAppDownloadQr={
                  !inlineSimulatorOnly &&
                  Boolean(currentUser) &&
                  Boolean(
                    project.id &&
                      project.id !== 'draft' &&
                      (project.status === 'ready' || project.status === 'build_successful')
                  )
                }
                onClose={() => setShowInlinePreview(false)}
              />
            </div>
          </div>
        )}
      </div>
    );
  };
