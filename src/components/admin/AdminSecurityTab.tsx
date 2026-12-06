import React, { useState } from 'react';
import {
  Lock,
  AlertOctagon,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Globe,
  RefreshCw,
  X,
} from 'lucide-react';
import { SecurityEvent } from '../../types';
import { api } from '../../lib/api';

interface AdminSecurityTabProps {
  events: SecurityEvent[];
  onRefresh: () => void;
}

export const AdminSecurityTab: React.FC<AdminSecurityTabProps> = ({ events, onRefresh }) => {
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResolve = async (id: string) => {
    setResolvingId(id);
    setError(null);
    try {
      await api.resolveSecurityEvent(id);
      onRefresh();
    } catch (err: any) {
      setError('Failed to resolve security event: ' + (err?.message || 'Error'));
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Lock className="w-5 h-5 text-rose-400" />
            <span>Security Center & Threat Intelligence</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitors brute force login spikes, forbidden domains, crawler anomalies, and suspicious IP behaviors.
          </p>
        </div>

        <div className="text-xs font-mono text-slate-400">
          {events.filter((e) => !e.resolved).length} unresolved threats
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Target Entity</th>
                <th className="px-4 py-3">Origin IP</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No security anomalies logged. All ingress traffic verified.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-850/60 transition-colors">
                    <td className="px-4 py-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          ev.severity === 'critical'
                            ? 'bg-rose-950 text-rose-300 border border-rose-800'
                            : ev.severity === 'high'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800'
                            : ev.severity === 'medium'
                            ? 'bg-purple-950 text-purple-300 border border-purple-800'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {ev.severity}
                      </span>
                    </td>

                    <td className="px-4 py-3 font-semibold text-white">
                      {ev.type}
                    </td>

                    <td className="px-4 py-3 text-slate-300 font-mono text-[11px]">
                      {ev.target || 'Global Edge'}
                    </td>

                    <td className="px-4 py-3 font-mono text-slate-400 text-[11px]">
                      {ev.ipAddress}
                    </td>

                    <td className="px-4 py-3 text-slate-300 text-xs max-w-xs truncate">
                      {ev.details}
                    </td>

                    <td className="px-4 py-3 text-slate-400 text-[11px] whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>

                    <td className="px-4 py-3 text-right">
                      {ev.resolved ? (
                        <span className="text-[11px] text-emerald-400 flex items-center justify-end gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolved</span>
                        </span>
                      ) : (
                        <button
                          onClick={() => handleResolve(ev.id)}
                          disabled={resolvingId === ev.id}
                          className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 rounded-lg transition-colors"
                        >
                          {resolvingId === ev.id ? 'Resolving...' : 'Acknowledge'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
