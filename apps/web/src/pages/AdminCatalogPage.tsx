import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Link2, Pencil, Shield, Trash2, X } from 'lucide-react';
import {
  CATEGORY_SCOPES,
  CategoryDto,
  CategoryScope,
  DepartmentDto,
  ROLE_LABELS,
  SystemDto,
  USER_ROLES,
  UserDto,
  UserInviteDto,
  UserRole,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';

type AdminTab = 'USERS' | 'DEPARTMENTS' | 'SYSTEMS' | 'CATEGORIES';

export const AdminCatalogPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canInvite = user?.role === 'ADMIN' || user?.role === 'GESTOR';
  const canManageCategories = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  const [tab, setTab] = useState<AdminTab>('USERS');
  const [users, setUsers] = useState<UserDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [systems, setSystems] = useState<SystemDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [invites, setInvites] = useState<UserInviteDto[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Convite
  const [invDeptId, setInvDeptId] = useState('');
  const [invMaxUses, setInvMaxUses] = useState(20);
  const [invDays, setInvDays] = useState(7);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Modal Liberar Setores à parte (Admin)
  const [editingAccessUser, setEditingAccessUser] = useState<UserDto | null>(null);
  const [selectedExtraDepts, setSelectedExtraDepts] = useState<string[]>([]);
  const [savingAccess, setSavingAccess] = useState(false);

  // Modal Editar Usuário / Resetar Senha (Admin)
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('FUNCIONARIO');
  const [editDeptId, setEditDeptId] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [savingUser, setSavingUser] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  // Forms
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('FUNCIONARIO');
  const [uDept, setUDept] = useState('');

  const [dName, setDName] = useState('');
  const [dCode, setDCode] = useState('');

  const [sName, setSName] = useState('');
  const [sSlug, setSSlug] = useState('');
  const [sDomains, setSDomains] = useState('');
  const [sDesc, setSDesc] = useState('');

  const [cName, setCName] = useState('');
  const [cScope, setCScope] = useState<CategoryScope>('BOTH');

  const loadAll = useCallback(async () => {
    const [u, d, s, c, inv] = await Promise.all([
      apiFetch<UserDto[]>('/users'),
      apiFetch<DepartmentDto[]>('/catalog/departments'),
      apiFetch<SystemDto[]>('/catalog/systems'),
      apiFetch<CategoryDto[]>('/catalog/categories'),
      canInvite ? apiFetch<UserInviteDto[]>('/users/invites') : Promise.resolve([]),
    ]);
    setUsers(u);
    setDepartments(d);
    setSystems(s);
    setCategories(c);
    setInvites(inv);
    setInvDeptId((prev) => prev || user?.departmentId || d[0]?.id || '');
  }, [canInvite, user?.departmentId]);

  useEffect(() => {
    loadAll().catch((e) => setFeedback(e.message));
  }, [loadAll]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: uName,
          email: uEmail,
          password: uPass,
          role: uRole,
          departmentId: uDept || null,
        }),
      });
      setUName('');
      setUEmail('');
      setUPass('');
      await loadAll();
      setFeedback('Usuário cadastrado e auditado com sucesso.');
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/catalog/departments', {
        method: 'POST',
        body: JSON.stringify({ name: dName, code: dCode }),
      });
      setDName('');
      setDCode('');
      await loadAll();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleCreateSystem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/catalog/systems', {
        method: 'POST',
        body: JSON.stringify({
          name: sName,
          slug: sSlug,
          mappedDomains: sDomains
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean),
          description: sDesc,
        }),
      });
      setSName('');
      setSSlug('');
      setSDomains('');
      setSDesc('');
      await loadAll();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/catalog/categories', {
        method: 'POST',
        body: JSON.stringify({ name: cName, scope: cScope }),
      });
      setCName('');
      await loadAll();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/users/invites', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: invDeptId || undefined,
          maxUses: invMaxUses,
          expiresInDays: invDays,
        }),
      });
      await loadAll();
      setFeedback('Link de convite gerado! Copie e envie para seus colaboradores.');
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleSaveUserDepts = async () => {
    if (!editingAccessUser) return;
    setSavingAccess(true);
    setFeedback(null);
    try {
      await apiFetch(`/users/${editingAccessUser.id}/departments`, {
        method: 'PUT',
        body: JSON.stringify({ departmentIds: selectedExtraDepts }),
      });
      setEditingAccessUser(null);
      await loadAll();
      setFeedback('Setores liberados atualizados com sucesso.');
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setSavingAccess(false);
    }
  };

  const openEditUserModal = (u: UserDto) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditRole(u.role);
    setEditDeptId(u.departmentId || '');
    setEditNewPassword('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        name: editName.trim(),
        email: editEmail.trim(),
        role: editRole,
        departmentId: editDeptId || null,
      };
      if (editNewPassword.trim()) {
        payload.newPassword = editNewPassword.trim();
      }
      await apiFetch(`/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const updatedName = editName.trim();
      const resetPwd = Boolean(editNewPassword.trim());
      setEditingUser(null);
      await loadAll();
      setFeedback(
        resetPwd
          ? `Usuário "${updatedName}" atualizado e senha redefinida com sucesso!`
          : `Dados de "${updatedName}" atualizados com sucesso!`,
      );
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setSavingUser(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Administração de Usuários, Setores, Sistemas e Categorias
        </h1>
        <p className="text-xs text-slate-500">
          Gerencie perfis RBAC e o mapeamento de domínios corporativos para a Extensão Chrome.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            ['USERS', 'Usuários & Perfis'],
            ['DEPARTMENTS', 'Setores / Áreas'],
            ['SYSTEMS', 'Sistemas & Domínios Chrome'],
            ['CATEGORIES', 'Categorias'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
              tab === key
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'USERS' && (
        <div className="space-y-4">
          {canInvite && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-indigo-600" />
                    Link de Convite para Colaboradores
                  </h2>
                  <p className="text-xs text-slate-500">
                    Gere um link com formulário pronto para seus colaboradores criarem a própria conta já vinculada ao setor.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateInvite} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="min-w-0 sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Setor do colaborador</label>
                  <select
                    value={invDeptId}
                    onChange={(e) => setInvDeptId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    {(isAdmin
                      ? departments
                      : departments.filter((d) =>
                          (user?.allowedDepartmentIds?.length
                            ? user.allowedDepartmentIds
                            : user?.departmentId
                              ? [user.departmentId]
                              : []
                          ).includes(d.id),
                        )
                    ).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">Validade (dias)</label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={invDays}
                    onChange={(e) => setInvDays(Number(e.target.value) || 7)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  />
                </div>
                <button type="submit" className="w-full px-4 py-2 text-xs btn-brand">
                  Gerar Link de Convite
                </button>
              </form>

              {invites.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  {invites.slice(0, 6).map((inv) => {
                    const url = `${window.location.origin}/convite/${inv.token}`;
                    const isRevoked = Boolean(inv.revokedAt);
                    const isExpired = new Date(inv.expiresAt).getTime() <= Date.now();
                    const active = !isRevoked && !isExpired && inv.usesCount < inv.maxUses;
                    return (
                      <div
                        key={inv.id}
                        className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                          active
                            ? 'bg-slate-50/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                            : 'opacity-55 bg-slate-100/60 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {inv.departmentName} • {inv.usesCount}/{inv.maxUses} usos
                          </div>
                          <div className="text-[11px] text-slate-500 truncate font-mono">
                            {url}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {isRevoked
                              ? 'Cancelado'
                              : isExpired
                                ? 'Expirado'
                                : `Expira em ${formatDateTimeBr(inv.expiresAt)}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {active && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(url);
                                setCopiedInviteId(inv.id);
                                setTimeout(() => setCopiedInviteId(null), 2000);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 font-medium hover:bg-indigo-50"
                            >
                              {copiedInviteId === inv.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  Copiado!
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copiar Link
                                </>
                              )}
                            </button>
                          )}
                          {!isRevoked && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/users/invites/${inv.id}`, {
                                  method: 'DELETE',
                                });
                                await loadAll();
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                              title="Cancelar convite"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isAdmin && (
            <form
              onSubmit={handleCreateUser}
              className="surface-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-end"
            >
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Nome *</label>
                <input
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">E-mail *</label>
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Senha Inicial *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={uPass}
                  onChange={(e) => setUPass(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Perfil RBAC</label>
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as UserRole)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                >
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Setor</label>
                <select
                  value={uDept}
                  onChange={(e) => setUDept(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                >
                  <option value="">Sem setor</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs btn-brand"
              >
                Cadastrar Usuário
              </button>
            </form>
          )}

          <div className="surface-card overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Pesquisar usuário por nome, e-mail ou setor..."
                className="w-full max-w-sm px-3 py-1.5 text-xs input-clean"
              />
              <span className="text-[11px] text-slate-500 shrink-0">
                {users.length} usuário(s)
              </span>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">Nome</th>
                  <th className="py-3 px-4">E-mail</th>
                  <th className="py-3 px-4">Perfil</th>
                  <th className="py-3 px-4">Setor Principal / Liberados</th>
                  <th className="py-3 px-4">2FA</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users
                  .filter((u) => {
                    const q = userSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      u.name.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q) ||
                      (u.departmentName || '').toLowerCase().includes(q)
                    );
                  })
                  .map((u) => {
                  const extraNames = (u.allowedDepartmentNames || []).filter(
                    (n) => n !== u.departmentName,
                  );
                  return (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium">{u.name}</td>
                    <td className="py-3 px-4">{u.email}</td>
                    <td className="py-3 px-4">{ROLE_LABELS[u.role]}</td>
                    <td className="py-3 px-4 space-y-1">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {u.departmentName || '—'}
                      </div>
                      {extraNames.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {extraNames.map((name) => (
                            <span
                              key={name}
                              className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px]"
                            >
                              +{name}
                            </span>
                          ))}
                        </div>
                      )}
                      {isAdmin && u.role !== 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccessUser(u);
                            setSelectedExtraDepts(u.allowedDepartmentIds || []);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                        >
                          <Shield className="w-3 h-3" />
                          Liberar Setores
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {u.twoFactorEnabled ? 'Ativo' : 'Desativado'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditUserModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              title="Editar dados ou redefinir senha"
                            >
                              <Pencil className="w-3 h-3 text-indigo-600" />
                              Editar / Senha
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/users/${u.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ isActive: !u.isActive }),
                                });
                                await loadAll();
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium ${
                                u.isActive
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {u.isActive ? 'Ativo' : 'Inativo'}
                            </button>
                          </>
                        ) : u.isActive ? (
                          'Ativo'
                        ) : (
                          'Inativo'
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'DEPARTMENTS' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={handleCreateDept}
              className="surface-card p-5 flex flex-wrap gap-3 items-end"
            >
              <div className="w-full sm:w-28 min-w-0">
                <label className="block text-xs font-medium mb-1">Sigla *</label>
                <input
                  required
                  value={dCode}
                  onChange={(e) => setDCode(e.target.value)}
                  placeholder="COM"
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="w-full sm:flex-1 min-w-0">
                <label className="block text-xs font-medium mb-1">Nome do Setor *</label>
                <input
                  required
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="Comercial e Relacionamento"
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <button
                type="submit"
                className="w-full sm:w-auto px-4 py-2 text-xs btn-brand"
              >
                Adicionar Setor
              </button>
            </form>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {departments.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <span className="font-mono text-xs font-bold text-indigo-600">
                  {d.code}
                </span>
                <div className="text-sm font-semibold mt-0.5">{d.name}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'SYSTEMS' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={handleCreateSystem}
              className="surface-card p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 items-end"
            >
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Nome do Sistema *</label>
                <input
                  required
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Prontuário Eletrônico"
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Slug *</label>
                <input
                  required
                  value={sSlug}
                  onChange={(e) => setSSlug(e.target.value)}
                  placeholder="prontuario-oftalmo"
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">
                  Domínios Mapeados (vírgula)
                </label>
                <input
                  value={sDomains}
                  onChange={(e) => setSDomains(e.target.value)}
                  placeholder="sistema.hospital.com.br"
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs btn-brand"
              >
                Cadastrar Sistema
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {systems.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="text-sm font-bold">{s.name}</div>
                <div className="text-xs text-slate-500">{s.description || s.slug}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {s.mappedDomains.map((dom) => (
                    <span
                      key={dom}
                      className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono text-[11px]"
                    >
                      {dom}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'CATEGORIES' && (
        <div className="space-y-4">
          {canManageCategories && (
            <form
              onSubmit={handleCreateCategory}
              className="surface-card p-5 flex flex-wrap gap-3 items-end"
            >
              <div className="w-full sm:flex-1 min-w-0">
                <label className="block text-xs font-medium mb-1">Nome da Categoria *</label>
                <input
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="w-full sm:w-44 min-w-0">
                <label className="block text-xs font-medium mb-1">Escopo</label>
                <select
                  value={cScope}
                  onChange={(e) => setCScope(e.target.value as CategoryScope)}
                  className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                >
                  {CATEGORY_SCOPES.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full sm:w-auto px-4 py-2 text-xs btn-brand"
              >
                Adicionar Categoria
              </button>
            </form>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {categories.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
              >
                <span className="text-xs font-semibold">{c.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {c.scope}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Liberar Setores à parte para o usuário */}
      {editingAccessUser && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[85vh] flex flex-col border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Liberar Setores para {editingAccessUser.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Setor principal: <strong>{editingAccessUser.departmentName || 'Nenhum'}</strong>. Marque outros setores que este usuário também pode acessar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccessUser(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {departments.map((d) => {
                const isPrimary = d.id === editingAccessUser.departmentId;
                const checked = isPrimary || selectedExtraDepts.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                      checked
                        ? 'border-indigo-300 bg-indigo-50/70 dark:border-indigo-700 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isPrimary}
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedExtraDepts((prev) => [...prev, d.id]);
                        } else {
                          setSelectedExtraDepts((prev) => prev.filter((id) => id !== d.id));
                        }
                      }}
                    />
                    <span className="truncate font-medium">
                      {d.name}
                      {isPrimary && (
                        <span className="ml-1 text-[10px] text-indigo-600 dark:text-indigo-400">
                          (Principal)
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="shrink-0 flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90">
              <button
                type="button"
                onClick={() => setEditingAccessUser(null)}
                className="px-4 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingAccess}
                onClick={handleSaveUserDepts}
                className="px-4 py-2 text-xs btn-brand"
              >
                {savingAccess ? 'Salvando...' : 'Salvar Permissões'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Editar Usuário / Resetar Senha */}
      {editingUser && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-indigo-600" />
                  Editar Usuário / Resetar Senha
                </h3>
                <p className="text-[11px] text-slate-500">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Nome completo *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">E-mail *</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-medium mb-1">Perfil</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full min-w-0 px-3 py-2 input-clean"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block font-medium mb-1">Setor Principal</label>
                  <select
                    value={editDeptId}
                    onChange={(e) => setEditDeptId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 input-clean"
                  >
                    <option value="">Sem setor</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-amber-900 dark:text-amber-200">
                    Redefinir Senha (opcional)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
                      let pwd = 'Hosp@';
                      for (let i = 0; i < 6; i++) {
                        pwd += chars[Math.floor(Math.random() * chars.length)];
                      }
                      setEditNewPassword(pwd);
                    }}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                  >
                    Gerar senha
                  </button>
                </div>
                <input
                  type="text"
                  minLength={8}
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  placeholder="Deixe em branco para manter a senha atual (mín. 8 caracteres)"
                  className="w-full px-3 py-2 input-clean font-mono"
                />
              </div>
            </div>

            <div className="shrink-0 flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="px-4 py-2 text-xs btn-brand"
              >
                {savingUser ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
