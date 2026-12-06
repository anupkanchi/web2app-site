import React, { useState, useEffect } from 'react';
import { AlertTriangle, ShieldAlert, Send, X } from 'lucide-react';

interface SendWarningModalProps {
  isOpen: boolean;
  userName: string;
  userEmail: string;
  appName?: string;
  onSend: (payload: { title: string; message: string; severity: 'warning' | 'critical' }) => Promise<void>;
  onClose: () => void;
}

const WARNING_PRESETS = [
  {
    label: 'Guideline Violation',
    title: 'App Guideline Compliance Warning',
    message:
      'Your application has been flagged for violating platform content or store packaging guidelines. Please review and update your website content or app configuration immediately to avoid removal.',
    severity: 'warning' as const,
  },
  {
    label: 'Broken / Unsafe URL',
    title: 'Unsafe or Non-Compliant Website Target',
    message:
      'The website URL linked to this app fails platform safety or HTTPS requirements. Update the app endpoint to a compliant, reachable website.',
    severity: 'warning' as const,
  },
  {
    label: 'Final Suspension Notice',
    title: 'Critical Policy Violation — Action Required',
    message:
      'Repeated or severe violations of Web2App Terms of Service have been detected on your account. Remove prohibited content immediately or your app and account may be permanently deleted.',
    severity: 'critical' as const,
  },
];

export const SendWarningModal: React.FC<SendWarningModalProps> = ({
  isOpen,
  userName,
  userEmail,
  appName,
  onSend,
  onClose,
}) => {
  const [title, setTitle] = useState('App Guideline Compliance Warning');
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState<'warning' | 'critical'>('warning');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(appName ? `Guideline Warning: ${appName}` : 'Account Guideline Compliance Warning');
      setMessage(
        appName
          ? `Your app "${appName}" does not follow platform guidelines. Please update or remove the non-compliant content to prevent deletion.`
          : 'Your account has received a guideline warning from platform administration. Please ensure all applications comply with our Terms of Service.'
      );
      setSeverity('warning');
      setError(null);
      setSending(false);
    }
  }, [isOpen, appName, userName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      setError('Both a warning title and message are required.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend({
        title: title.trim(),
        message: message.trim(),
        severity,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to send warning message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      id="send-warning-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-900 dark:text-slate-100">
        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 mb-4 pr-6">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              severity === 'critical'
                ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
            }`}
          >
            {severity === 'critical' ? <ShieldAlert className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Send Popup Warning to User
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Target: <strong className="text-slate-800 dark:text-slate-200">{userName}</strong> ({userEmail})
              {appName && (
                <>
                  {' '}• App: <strong className="text-indigo-600 dark:text-indigo-400">{appName}</strong>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="mb-3">
          <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            Quick Templates
          </span>
          <div className="flex flex-wrap gap-1.5">
            {WARNING_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setTitle(appName ? `${preset.title} (${appName})` : preset.title);
                  setMessage(preset.message);
                  setSeverity(preset.severity);
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Warning Title <span className="text-rose-500">*</span>
              </label>
              <input
                id="warn-user-title-input"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Warning headline..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Severity
              </label>
              <select
                id="warn-user-severity-select"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'warning' | 'critical')}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="warning">Warning (Amber)</option>
                <option value="critical">Critical (Red)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Warning Message (Displayed as Popup on User Account) <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="warn-user-message-input"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Explain the guideline issue and what the user must fix..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="warn-user-submit-btn"
              type="submit"
              disabled={sending}
              className={`px-4 py-2 text-xs font-semibold rounded-xl text-white flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 ${
                severity === 'critical' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Sending...' : 'Send Popup Warning'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
