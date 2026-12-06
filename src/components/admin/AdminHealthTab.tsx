import React, { useState, useEffect } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Server,
  Zap,
} from 'lucide-react';
import { SystemServiceHealth } from '../../types';
import { api } from '../../lib/api';

export const AdminHealthTab: React.FC = () => {
  const [services, setServices] = useState<SystemServiceHealth[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const data = await api.getAdminSystemHealth();
      setServices(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
    const timer = setInterval(fetchHealth, 10000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-400" />
            <span>Infrastructure Health & Cluster Telemetry</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time latency heartbeats, database query benchmarks, and build worker daemon health checks.
          </p>
        </div>

        <button
          onClick={fetchHealth}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
          <span>Ping Clusters</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {services.map((svc) => (
          <div
            key={svc.id}
            className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-slate-400" />
                <span className="text-xs font-bold text-white">{svc.name}</span>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  svc.status === 'operational'
                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                    : svc.status === 'unavailable'
                    ? 'bg-rose-950 text-rose-400 border border-rose-800/60'
                    : 'bg-amber-950 text-amber-400 border border-amber-800/60'
                }`}
              >
                {svc.status}
              </span>
            </div>

            <div className="flex items-baseline justify-between pt-2 border-t border-slate-800/80">
              <span className="text-xs text-slate-400">Response Latency</span>
              <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1">
                <Zap className="w-3 h-3" /> {svc.latencyMs}ms
              </span>
            </div>

            <div className="text-[10px] text-slate-500 flex items-center justify-between">
              <span>Last Heartbeat:</span>
              <span className="font-mono">
                {svc.lastChecked ? new Date(svc.lastChecked).toLocaleTimeString() : '—'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
