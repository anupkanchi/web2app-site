import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  Plus,
  Shield,
  Trash2,
  Lock,
  Unlock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { api } from '../../lib/api';

interface AdminAdminsTabProps {
  currentUser: UserProfile | null;
  onRefresh: () => void;
}

export const AdminAdminsTab: React.FC<AdminAdminsTabProps> = ({ currentUser, onRefresh }) => {
  const [admins, setAdmins] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'moderator'>('admin');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      const data = await api.getAdminAdmins();
      setAdmins(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminName.trim() || !newAdminEmail.trim()) return;
    setCreating(true);
    try {
      await api.createAdminAccount({
        name: newAdminName.trim(),
        email: newAdminEmail.trim(),
        role: newAdminRole,
      });
      setShowCreate(false);
      setNewAdminName('');
      setNewAdminEmail('');
      setFeedback({ type: 'success', message: 'Administrator privileges granted.' });
      fetchAdmins();
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to provision admin: ' + (err?.message || 'Error') });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (admin: UserProfile) => {
    const nextStatus = admin.status === 'active' ? 'suspended' : 'active';
    try {
      await api.updateAdminAccount(admin.id, { status: nextStatus });
      setFeedback({ type: 'success', message: `Updated ${admin.email} privileges to ${nextStatus}.` });
      fetchAdmins();
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to update admin account: ' + (err?.message || 'Error') });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-amber-400" />
            <span>Administrator Privileges & RBAC Access</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Super Administrator console for managing platform moderators, administrators, and security keys.
          </p>
        </div>

        <button
          onClick={() => setShowCreate(true)}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm flex items-center gap-1.5 transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Authorize Administrator</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Administrator</th>
                <th className="px-4 py-3">Assigned Role</th>
                <th className="px-4 py-3">Account Status</th>
                <th className="px-4 py-3">Appointed Date</th>
                <th className="px-4 py-3 text-right">Access Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {admins.map((adm) => (
                <tr key={adm.id} className="hover:bg-slate-850/60 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center font-bold text-xs text-amber-400 uppercase">
                        {adm.name.charAt(0) || 'A'}
                      </div>
                      <div>
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <span>{adm.name}</span>
                          {adm.email === 'anupkanchi@gmail.com' && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">
                              PRIMARY SUPER ADMIN
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">{adm.email}</div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                        adm.role === 'super_admin'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : adm.role === 'admin'
                          ? 'bg-purple-950 text-purple-300 border border-purple-800'
                          : 'bg-sky-950 text-sky-300 border border-sky-800'
                      }`}
                    >
                      {adm.role.replace('_', ' ')}
                    </span>
                  </td>

                  <td className="px-4 py-3">
                    <span
                      className={`text-[11px] font-medium capitalize ${
                        adm.status === 'active' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {adm.status}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-[11px] text-slate-400">
                    {new Date(adm.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                  </td>

                  <td className="px-4 py-3 text-right">
                    {adm.role !== 'super_admin' && (
                      <button
                        onClick={() => handleToggleStatus(adm)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors ${
                          adm.status === 'active'
                            ? 'text-amber-400 hover:bg-amber-950/40'
                            : 'text-emerald-400 hover:bg-emerald-950/40'
                        }`}
                      >
                        {adm.status === 'active' ? 'Suspend Privileges' : 'Restore Privileges'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Provision Admin Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100">
            <h3 className="text-base font-bold text-white">Grant Administrator Privileges</h3>
            <p className="text-xs text-slate-400 mt-1">
              Authorized administrators have access to review queues, user moderation, and platform settings.
            </p>

            <form onSubmit={handleCreateAdmin} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  placeholder="e.g. Jordan Hayes"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="jordan@web2app.internal"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Role Permission Tier</label>
                <select
                  value={newAdminRole}
                  onChange={(e) => setNewAdminRole(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
                >
                  <option value="admin">Administrator (Full Review, CMS, Builds, Users)</option>
                  <option value="moderator">Moderator (Review Queue & Abuse Reports Only)</option>
                </select>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl"
                >
                  {creating ? 'Granting...' : 'Confirm Authorization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
