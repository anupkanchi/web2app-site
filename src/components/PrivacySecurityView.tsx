import React, { useState } from 'react';
import {
  Shield,
  ShieldCheck,
  Lock,
  FileText,
  Mail,
  User,
  Calendar,
  Search,
  Printer,
  Download,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface PrivacySecurityViewProps {
  onBack?: () => void;
}

interface PolicySection {
  number: number;
  title: string;
  content: string;
}

const POLICY_SECTIONS: PolicySection[] = [
  {
    number: 1,
    title: 'Introduction',
    content:
      'Web2App Studio (“Web2App Studio”, “we”, “us”, or “our”) provides a platform that allows users to configure and package websites and web applications into mobile application projects and, where supported by the build environment and required credentials, Android and iOS build artifacts. We are committed to protecting user information, securing our systems, and handling personal information responsibly.',
  },
  {
    number: 2,
    title: 'Scope',
    content:
      'This Privacy & Security Policy applies to information collected through the Web2App Studio website, dashboard, administrative systems, APIs, build services, and related platform services. It applies to registered users, administrators, moderators, and visitors where applicable.',
  },
  {
    number: 3,
    title: 'Information We Collect',
    content:
      'We may collect account information such as name, email address, authentication identifiers, and account status. We may collect project information including app name, website URL, package name, bundle identifier, version information, configuration settings, uploaded app assets, and build preferences. We may collect technical information such as IP address, browser/device information, operating system, timestamps, diagnostic information, security events, and service logs. We may also collect build records, build status, build logs, and error information necessary to operate and troubleshoot the service.',
  },
  {
    number: 4,
    title: 'Website URLs and Submitted Content',
    content:
      'When a user submits a website URL for conversion or preview, the URL may be processed by Web2App Studio and its build or security infrastructure. Submitted websites and uploaded files are treated as untrusted input. We may perform technical, compatibility, abuse-prevention, and security checks where appropriate. Users are responsible for ensuring that they have the legal rights and permissions required to submit and package the websites, content, images, trademarks, code, and other materials they provide.',
  },
  {
    number: 5,
    title: 'Authentication',
    content:
      'Web2App Studio uses secure email/password authentication with mandatory email verification upon registration and verified security recovery codes for password resets. Web2App Studio does not intentionally display or store users’ plaintext passwords. Authentication tokens, sessions, and related credentials are protected using appropriate security controls.',
  },
  {
    number: 6,
    title: 'How We Use Information',
    content:
      'Information may be used to create and manage accounts; save and restore projects; provide website previews; generate application configurations; submit and monitor builds; provide customer support; detect abuse, fraud, malicious activity, or security threats; maintain and improve the platform; send service-related notifications; enforce our Terms of Service and platform rules; maintain audit records; and comply with applicable legal obligations.',
  },
  {
    number: 7,
    title: 'App Moderation and Safety',
    content:
      'To protect the platform and its users, submitted apps may be subject to automated technical or security checks and, where configured, human review. Applications may be rejected, restricted, suspended, or disabled if they violate platform rules or present significant security, legal, deceptive, malicious, or inappropriate-content concerns. Moderation actions should be recorded in appropriate audit records. Where available, users may request correction or appeal a moderation decision.',
  },
  {
    number: 8,
    title: 'Administrator Access',
    content:
      'Authorized administrators may access limited user, project, build, and moderation information when necessary for support, security, platform administration, compliance, or abuse prevention. Administrator permissions are role-based. Administrators should not have access to user passwords, private authentication secrets, or private signing keys. Sensitive administrative actions should be logged for accountability.',
  },
  {
    number: 9,
    title: 'Build System Security',
    content:
      'Application builds may be processed by isolated build workers or CI/CD infrastructure. Build jobs should use sandboxing, resource limits, timeouts, temporary workspaces, and automatic cleanup. User-supplied URLs, files, and configuration must not be permitted to execute arbitrary commands on the primary application server. Build artifacts and temporary files should be protected from unauthorized access.',
  },
  {
    number: 10,
    title: 'Mobile Permissions',
    content:
      'Web2App Studio may allow users to configure permissions such as camera, microphone, location, photos/media, files, and notifications. Permissions should only be requested by generated applications when they are required by the app’s functionality and supported by the target platform. Users should understand that a generated app may request permissions on behalf of the website functionality they choose to package.',
  },
  {
    number: 11,
    title: 'Cookies, Local Storage and Similar Technologies',
    content:
      'The platform may use cookies, local storage, session technologies, and similar mechanisms to maintain authentication, remember preferences, secure sessions, provide functionality, analyze performance, and prevent abuse. Where legally required, appropriate consent or preference controls should be provided for non-essential technologies.',
  },
  {
    number: 12,
    title: 'Third-Party Services',
    content:
      'Web2App Studio may use third-party providers for authentication, cloud hosting, databases, storage, analytics, email, security monitoring, payment processing, build infrastructure, or other services. Such providers may process information on our behalf according to their applicable terms and privacy practices. The actual list of providers should be maintained and disclosed where required.',
  },
  {
    number: 13,
    title: 'Email Verification & Account Security',
    content:
      'To prevent unauthorized account creation, spam, and identity abuse, newly registered accounts require email verification prior to activation. Password recoveries are authenticated through single-use time-limited recovery codes sent directly to the registered account email address.',
  },
  {
    number: 14,
    title: 'Data Sharing',
    content:
      'We do not intend to sell personal information as a source of advertising revenue. Information may be disclosed to service providers necessary to operate the platform, to professional advisers where appropriate, to law enforcement or regulators when legally required, or in connection with a business transfer such as a merger, acquisition, restructuring, or sale of relevant assets. We may also disclose information where reasonably necessary to protect users, the public, our systems, or legal rights.',
  },
  {
    number: 15,
    title: 'Data Retention',
    content:
      'We retain information for as long as reasonably necessary to provide the service, maintain security, resolve disputes, enforce agreements, maintain required records, and meet legal obligations. Build artifacts, temporary files, logs, and inactive project data may be automatically deleted according to retention schedules. Specific retention periods should be configured based on the platform’s actual operational and legal requirements.',
  },
  {
    number: 16,
    title: 'Data Deletion',
    content:
      'Users may request deletion of their account and associated personal information, subject to legal, security, fraud-prevention, dispute-resolution, and legitimate operational requirements. Deleting an account may also delete or disable associated projects, build history, and stored assets. Backups may retain limited information for a reasonable period until overwritten according to the backup lifecycle.',
  },
  {
    number: 17,
    title: 'Data Security',
    content:
      'We use reasonable technical and organizational safeguards appropriate to the nature of the information handled. These may include encryption in transit, secure authentication, role-based access control, server-side authorization, secure secret management, access logging, rate limiting, input validation, file validation, isolated build environments, monitoring, backups, and security updates. No internet service can guarantee absolute security.',
  },
  {
    number: 18,
    title: 'API and Backend Security',
    content:
      'Critical authorization decisions must be enforced on the server. Frontend controls must not be treated as security boundaries. API endpoints should validate authentication, authorization, resource ownership, input data, rate limits, and permitted operations. Secrets such as API keys, database credentials, authentication secrets, and signing keys must not be hard-coded into public client applications.',
  },
  {
    number: 19,
    title: 'App Signing Credentials',
    content:
      'Android and Apple signing credentials are highly sensitive. Web2App Studio should not expose private signing keys, certificates, provisioning information, passwords, or other signing secrets through the user interface or ordinary logs. If signing credentials are supported, they should be encrypted at rest, access-controlled, used only for authorized builds, and removed or rotated according to appropriate security procedures.',
  },
  {
    number: 20,
    title: 'Children’s Privacy',
    content:
      'Web2App Studio is not intended to knowingly collect personal information from children in circumstances where such collection is prohibited by applicable law. If you believe a child has provided personal information inappropriately, contact us so the matter can be reviewed and addressed.',
  },
  {
    number: 21,
    title: 'International Data Processing',
    content:
      'Depending on the hosting and service providers used, information may be stored or processed in countries other than the user’s country of residence. Where required, appropriate safeguards should be used for international transfers.',
  },
  {
    number: 22,
    title: 'User Responsibilities',
    content:
      'Users are responsible for protecting their account credentials, maintaining control of their authentication methods, using only websites and content they are authorized to package, and ensuring that submitted applications comply with applicable laws, third-party rights, and Web2App Studio rules. Users should not submit passwords, private keys, payment-card information, or other unnecessary sensitive information into project fields or uploaded website content.',
  },
  {
    number: 23,
    title: 'Security Incidents',
    content:
      'If we identify a security incident affecting personal information, we will assess and respond according to applicable law and our incident-response procedures. Where legally required, affected users, regulators, or other parties will be notified within the required timeframe.',
  },
  {
    number: 24,
    title: 'Changes to This Policy',
    content:
      'We may update this Privacy & Security Policy when the platform, technology, legal requirements, or data practices change. The latest version will be published through the Web2App Studio website or application. The effective date at the beginning of this document indicates the current version.',
  },
  {
    number: 25,
    title: 'Contact Us',
    content:
      'For privacy, security, data-access, deletion, or other questions, contact:\n\nOperator: Anupkanchi\nEmail: anupkanchi@gmail.com\nPlatform: Web2App Studio',
  },
];

export const PrivacySecurityView: React.FC<PrivacySecurityViewProps> = ({ onBack }) => {
  const [search, setSearch] = useState('');
  const [activeSectionId, setActiveSectionId] = useState<number | null>(null);

  const filteredSections = POLICY_SECTIONS.filter(
    (s) =>
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.content.toLowerCase().includes(search.toLowerCase()) ||
      s.number.toString().includes(search)
  );

  const handleDownload = () => {
    const text = `Web2App Studio\nPrivacy & Security Policy\nWebsite-to-Mobile-App Platform\nEffective Date: 12 September 2026\nLast Updated: 12 September 2026\nPlatform: Web2App Studio\nOperator: Anupkanchi\nContact: anupkanchi@gmail.com\n\n` +
      POLICY_SECTIONS.map((s) => `${s.number}. ${s.title}\n\n${s.content}\n\n`).join('\n---\n\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Web2App_Studio_Privacy_and_Security_Policy.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 print:p-0">
      {/* Top Header & Action Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mb-2 print:hidden"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Previous View</span>
            </button>
          )}
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
            <Shield className="w-4 h-4" />
            <span>Official Policy &amp; Compliance</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1">
            Privacy &amp; Security Policy
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Web2App Studio — Website-to-Mobile-App Platform Governance
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto print:hidden">
          <button
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
            title="Print Policy"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            onClick={handleDownload}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors inline-flex items-center gap-1.5 shadow-xs"
            title="Download Policy as Text"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Copy</span>
          </button>
        </div>
      </div>

      {/* Metadata Card: Effective Date, Operator, Contact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
            <span className="font-medium">Effective Date</span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">12 September 2026</div>
          <div className="text-[11px] text-slate-400">Last Updated: 12 Sep 2026</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span className="font-medium">Platform</span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">Web2App Studio</div>
          <div className="text-[11px] text-slate-400">Website-to-Mobile-App</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <User className="w-3.5 h-3.5 text-amber-500" />
            <span className="font-medium">Operator</span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">Anupkanchi</div>
          <div className="text-[11px] text-slate-400">Platform Administrator</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Mail className="w-3.5 h-3.5 text-purple-500" />
            <span className="font-medium">Direct Contact</span>
          </div>
          <a
            href="mailto:anupkanchi@gmail.com"
            className="text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline truncate block"
          >
            anupkanchi@gmail.com
          </a>
          <div className="text-[11px] text-slate-400">Privacy &amp; Security Desk</div>
        </div>
      </div>

      {/* Important Disclaimer Notice Callout */}
      <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">Important Notice:</span> This document is a general privacy and security policy template for Web2App Studio. It should be reviewed and adapted to the actual business structure, hosting providers, jurisdictions, data practices, and legal requirements before publication.
        </div>
      </div>

      {/* Main Grid: Sticky TOC on Desktop + Policy Clauses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Table of Contents / Search (Desktop Sidebar) */}
        <div className="lg:col-span-4 space-y-4 print:hidden">
          <div className="sticky top-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Table of Contents ({POLICY_SECTIONS.length} Sections)
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter policy clauses..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="max-h-[55vh] overflow-y-auto space-y-1 pr-1 text-xs">
              {filteredSections.map((sec) => (
                <a
                  key={sec.number}
                  href={`#policy-section-${sec.number}`}
                  onClick={() => setActiveSectionId(sec.number)}
                  className={`block px-2.5 py-1.5 rounded-lg transition-colors truncate ${
                    activeSectionId === sec.number
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="font-mono text-slate-400 mr-1.5">{sec.number}.</span>
                  <span>{sec.title}</span>
                </a>
              ))}
              {filteredSections.length === 0 && (
                <div className="py-4 text-center text-slate-400 text-xs">
                  No sections match &quot;{search}&quot;
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clauses Document Body */}
        <div className="lg:col-span-8 space-y-6">
          {filteredSections.map((sec) => (
            <article
              key={sec.number}
              id={`policy-section-${sec.number}`}
              className="scroll-mt-24 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-3"
            >
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center font-mono">
                  {sec.number}
                </span>
                <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  {sec.title}
                </h2>
              </div>

              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line pl-8">
                {sec.content}
              </div>
            </article>
          ))}

          {/* Document End Sign-off */}
          <div className="p-6 rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-center space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Web2App Studio — Privacy &amp; Security Policy
            </div>
            <div className="text-xs text-slate-500">
              Platform Operator: <span className="font-bold text-slate-800 dark:text-slate-200">Anupkanchi</span> &bull; Direct Contact:{' '}
              <a href="mailto:anupkanchi@gmail.com" className="text-indigo-600 dark:text-indigo-400 hover:underline font-mono">
                anupkanchi@gmail.com
              </a>
            </div>
            <div className="text-[11px] text-slate-400 font-mono pt-2">
              — Document End —
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
