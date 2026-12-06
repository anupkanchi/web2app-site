import React, { useState } from 'react';
import {
  Users,
  Search,
  Plus,
  Lock,
  Unlock,
  Trash2,
  FileText,
  Shield,
  Layers,
  Cpu,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { api } from '../../lib/api';
import { AdminConfirmModal } from './AdminConfirmModal';
import { SendWarningModal } from '../SendWarningModal';

interface AdminUsersTabProps {
  users: (UserProfile & { appCount: number; buildCount: number })[];
  onRefresh: () => void;
  isSuperAdmin?: boolean;
  currentUserRole?: string;
  currentUserId?: string;
  currentUserEmail?: string;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  onRefresh,
  isSuperAdmin = true,
  currentUserRole = 'super_admin',
  currentUserId,
  currentUserEmail,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    action: (reason?: string) => Promise<void>;
    isDestructive: boolean;
    requiresReason: boolean;
  }>({
    isOpen: false,
    title: '',
    message: '',
    action: async () => {},
    isDestructive: false,
    requiresReason: false,
  });

  // Create User Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState('user');
  const [newUserPlan, setNewUserPlan] = useState('pro');
  const [creating, setCreating] = useState(false);

  // Warning Modal state
  const [warnTargetUser, setWarnTargetUser] = useState<UserProfile | null>(null);

  // Note Drawer state
  const [selectedUserForNote, setSelectedUserForNote] = useState<UserProfile | null>(null);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const filteredUsers = users.filter((u) => {
    const uStatus = u.status || 'active';
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    if (statusFilter !== 'all' && uStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    }
    return true;
  });

  const currentEmail = (currentUserEmail || '').trim().toLowerCase();
  const isOwnUser = (u: UserProfile) => {
    if (currentUserId && u.id === currentUserId) return true;
    if (currentEmail && u.email && u.email.trim().toLowerCase() === currentEmail) return true;
    return false;
  };

  const canDeleteUser = (u: UserProfile) => {
    if (!isSuperAdmin) return false;
    if (isOwnUser(u)) return false;
    if (u.role === 'super_admin') return false;
    return true;
  };

  const handleUpdateStatus = (user: UserProfile, newStatus: string) => {
    setConfirmModal({
      isOpen: true,
      title: `${newStatus === 'active' ? 'Reactivate' : 'Update Status'} for "${user.name}"`,
      message: `Are you sure you want to change status to "${newStatus}" for ${user.email}?`,
      isDestructive: newStatus !== 'active',
      requiresReason: newStatus !== 'active',
      action: async (reason) => {
        try {
          await api.updateAdminUserStatus(user.id, newStatus, reason);
          setFeedback({ type: 'success', message: `Updated ${user.name}'s status to ${newStatus}.` });
          onRefresh();
        } catch (err: any) {
          setFeedback({ type: 'error', message: 'Failed to update status: ' + (err?.message || 'Error') });
        }
      },
    });
  };

  const handleDeleteUser = (user: UserProfile) => {
    setConfirmModal({
      isOpen: true,
      title: `Permanently Delete User: ${user.name}`,
      message: `WARNING: This action is permanent. All apps and builds belonging to ${user.email} will be deleted. Reason is recorded in the immutable audit log.`,
      isDestructive: true,
      requiresReason: true,
      action: async (reason) => {
        try {
          await api.deleteAdminUser(user.id, reason);
          setFeedback({ type: 'success', message: `Deleted user account ${user.email}.` });
          onRefresh();
        } catch (err: any) {
          setFeedback({ type: 'error', message: 'Failed to delete user: ' + (err?.message || 'Error') });
        }
      },
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) return;
    setCreating(true);
    try {
      await api.createAdminUser({
        name: newUserName.trim(),
        email: newUserEmail.trim(),
        role: newUserRole,
        plan: newUserPlan,
      });
      setShowCreateModal(false);
      setNewUserName('');
      setNewUserEmail('');
      setFeedback({ type: 'success', message: 'Developer account created successfully.' });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to create user: ' + (err?.message || 'Error') });
    } finally {
      setCreating(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedUserForNote || !noteText.trim()) return;
    setSavingNote(true);
    try {
      const updatedNotes = await api.addUserInternalNote(selectedUserForNote.id, noteText.trim());
      setNoteText('');
      setSelectedUserForNote((prev) => (prev ? { ...prev, internalNotes: updatedNotes } : prev));
      setFeedback({ type: 'success', message: 'Internal admin note recorded.' });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to add note: ' + (err?.message || 'Error') });
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-400" />
            <span>User Account Management</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage developer accounts, send account warnings, toggle status, and record audit notes.
          </p>
        </div>

        {isSuperAdmin && (
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center gap-1.5 transition-colors self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Provision User</span>
          </button>
        )}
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

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or domain..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-none"
          >
            <option value="all">All Roles</option>
            <option value="user">User</option>
            <option value="moderator">Moderator</option>
            <option value="admin">Admin</option>
            {isSuperAdmin && <option value="super_admin">Super Admin</option>}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="banned">Banned</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Apps</th>
                <th className="px-4 py-3">Builds</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No users match the active filter criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const ownUser = isOwnUser(user);
                  return (
                  <tr key={user.id} className="hover:bg-slate-850/60 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-slate-300 uppercase shrink-0">
                          {user.name.charAt(0) || 'U'}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate max-w-[180px] flex items-center gap-1.5">
                            <span className="truncate">{user.name}</span>
                            {ownUser && (
                              <span className="text-[10px] font-medium text-indigo-400 shrink-0">(You)</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span className="truncate max-w-[130px]">{user.email}</span>
                            {user.emailVerified !== false ? (
                              <span className="shrink-0 text-[9px] font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-1 rounded">
                                Verified
                              </span>
                            ) : (
                              <span className="shrink-0 text-[9px] font-semibold text-amber-400 bg-amber-950/60 border border-amber-800/60 px-1 rounded">
                                Unverified
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          user.role === 'super_admin'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
                            : user.role === 'admin'
                            ? 'bg-purple-950 text-purple-300 border border-purple-800/60'
                            : user.role === 'moderator'
                            ? 'bg-sky-950 text-sky-300 border border-sky-800/60'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {user.role.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-[11px] font-mono capitalize text-slate-300 bg-slate-800/80 px-2 py-0.5 rounded">
                        {user.plan}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                          user.status === 'active'
                            ? 'text-emerald-400'
                            : user.status === 'pending'
                            ? 'text-amber-400'
                            : user.status === 'suspended'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            user.status === 'active'
                              ? 'bg-emerald-400'
                              : user.status === 'pending'
                              ? 'bg-amber-400'
                              : user.status === 'suspended'
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                          }`}
                        />
                        <span className="capitalize">{user.status}</span>
                      </span>
                    </td>

                    <td className="px-4 py-3 font-mono text-slate-300">
                      {user.appCount ?? 0}
                    </td>

                    <td className="px-4 py-3 font-mono text-slate-300">
                      {user.buildCount ?? 0}
                    </td>

                    <td className="px-4 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(user.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {ownUser ? (
                        <span className="text-[11px] text-slate-500 italic">Your account</span>
                      ) : !isSuperAdmin ? (
                        <span className="text-[11px] text-slate-500 italic">View only</span>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setWarnTargetUser(user)}
                            className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-950/40 transition-colors"
                            title="Send Warning Popup to User"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => setSelectedUserForNote(user)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            title="View / Add Internal Notes"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>

                          {(user.status || 'active') === 'active' ? (
                            <button
                              onClick={() => handleUpdateStatus(user, 'suspended')}
                              className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-950/40 transition-colors"
                              title="Suspend User"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleUpdateStatus(user, 'active')}
                              className="p-1.5 rounded-lg text-emerald-400 hover:bg-emerald-950/40 transition-colors"
                              title="Reactivate User"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canDeleteUser(user) && (
                            <button
                              onClick={() => handleDeleteUser(user)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                              title="Delete User Account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Internal Notes Modal */}
      {selectedUserForNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100">
            <h3 className="text-base font-bold text-white">Internal Notes: {selectedUserForNote.name}</h3>
            <p className="text-xs text-slate-400 mt-1">
              Internal notes are strictly private to administrators and never visible to the developer.
            </p>

            <div className="mt-4 max-h-48 overflow-y-auto space-y-2 divide-y divide-slate-800/80">
              {selectedUserForNote.internalNotes && selectedUserForNote.internalNotes.length > 0 ? (
                selectedUserForNote.internalNotes.map((note) => (
                  <div key={note.id} className="pt-2 text-xs">
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{note.adminEmail}</span>
                      <span>{new Date(note.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="text-slate-200 mt-0.5">{note.note}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">No internal notes recorded yet.</p>
              )}
            </div>

            <div className="mt-4">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Type new internal admin note..."
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                onClick={() => setSelectedUserForNote(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 rounded-xl"
              >
                Close
              </button>
              <button
                onClick={handleSaveNote}
                disabled={savingNote || !noteText.trim()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl disabled:opacity-50"
              >
                {savingNote ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100">
            <h3 className="text-base font-bold text-white">Provision New Developer Account</h3>
            <p className="text-xs text-slate-400 mt-1">
              Creates an account in the database. A temporary password and setup instructions are generated.
            </p>

            <form onSubmit={handleCreateUser} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="e.g. Sarah Connor"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="developer@domain.com"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
                  >
                    <option value="user">User (Developer)</option>
                    <option value="moderator">Moderator</option>
                    {isSuperAdmin && <option value="admin">Admin</option>}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Plan</label>
                  <select
                    value={newUserPlan}
                    onChange={(e) => setNewUserPlan(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
                  >
                    <option value="free">Free</option>
                    <option value="pro">Pro</option>
                    <option value="business">Business</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl"
                >
                  {creating ? 'Provisioning...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Send Warning Modal */}
      <SendWarningModal
        isOpen={Boolean(warnTargetUser)}
        userName={warnTargetUser?.name || ''}
        userEmail={warnTargetUser?.email || ''}
        onSend={async ({ title, message, severity }) => {
          if (!warnTargetUser) return;
          await api.warnUser(warnTargetUser.id, { title, message, severity });
          setFeedback({ type: 'success', message: `Warning popup dispatched to ${warnTargetUser.email}.` });
        }}
        onClose={() => setWarnTargetUser(null)}
      />

      {/* Confirmation Modal */}
      <AdminConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        isDestructive={confirmModal.isDestructive}
        requiresReason={confirmModal.requiresReason}
        onConfirm={(reason) => {
          confirmModal.action(reason);
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        }}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
