"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Institution = { institution_id: string; institution_name: string };
type Group = { id: string; name: string; group_type: string; parent_group_id: string | null; created_at: string };
type Member = { user_id: string; membership_role: string; status: string; display_name: string; username: string | null };
type DirectoryUser = { user_id: string; email: string; display_name: string; username: string | null };

const ROLES = ["student", "teacher", "tutor", "staff", "administrator"] as const;
const GROUP_TYPES = ["class", "cohort", "department", "programme", "course", "club", "study_group", "other"] as const;

export default function SchoolAdminPage() {
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [groupId, setGroupId] = useState("");
  const [groupMembers, setGroupMembers] = useState<Member[]>([]);
  const [groupName, setGroupName] = useState("");
  const [groupType, setGroupType] = useState<(typeof GROUP_TYPES)[number]>("class");
  const [search, setSearch] = useState("");
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedRole, setSelectedRole] = useState<(typeof ROLES)[number]>("student");
  const [assignRole, setAssignRole] = useState<(typeof ROLES)[number]>("student");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedGroup = useMemo(() => groups.find((group) => group.id === groupId), [groups, groupId]);
  const selectedUser = useMemo(
    () => [...members.map((member) => ({ user_id: member.user_id, display_name: member.display_name, email: member.username ?? "" })), ...directoryUsers]
      .find((member) => member.user_id === selectedUserId),
    [members, directoryUsers, selectedUserId],
  );

  const loadInstitutions = useCallback(async () => {
    const response = await fetch("/api/school/finance/institutions", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load school administration access");
    const rows = (data.institutions ?? []) as Institution[];
    setInstitutions(rows);
    if (!institutionId && rows.length) setInstitutionId(rows[0].institution_id);
  }, [institutionId]);

  const loadWorkspace = useCallback(async (id: string) => {
    if (!id) return;
    const response = await fetch(`/api/school/admin?institutionId=${encodeURIComponent(id)}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load the school workspace");
    setGroups(data.groups ?? []);
    setMembers(data.members ?? []);
    if (!(data.groups ?? []).some((group: Group) => group.id === groupId)) setGroupId(data.groups?.[0]?.id ?? "");
  }, [groupId]);

  const loadGroupMembers = useCallback(async (id: string, selectedGroupId: string) => {
    if (!selectedGroupId) { setGroupMembers([]); return; }
    const response = await fetch(`/api/school/admin?institutionId=${encodeURIComponent(id)}&groupId=${encodeURIComponent(selectedGroupId)}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load this class roster");
    setGroupMembers(data.members ?? []);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/school/finance/institutions", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load school administration access");
        if (!alive) return;
        const rows = (data.institutions ?? []) as Institution[];
        setInstitutions(rows);
        if (rows.length) setInstitutionId(rows[0].institution_id);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not open School Administration");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!institutionId) return;
    let alive = true;
    loadWorkspace(institutionId).catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load school workspace"); });
    return () => { alive = false; };
  }, [institutionId, loadWorkspace]);

  useEffect(() => {
    if (!institutionId || !groupId) { setGroupMembers([]); return; }
    let alive = true;
    loadGroupMembers(institutionId, groupId).catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load class roster"); });
    return () => { alive = false; };
  }, [institutionId, groupId, loadGroupMembers]);

  async function submit(action: string, payload: Record<string, unknown>) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/school/admin", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, institutionId, ...payload }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The administration action failed");
      return data;
    } finally { setBusy(false); }
  }

  async function createGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const data = await submit("create_group", { name: groupName, groupType });
      setGroupName("");
      await loadWorkspace(institutionId);
      if (data.groupId) setGroupId(data.groupId);
      setNotice("Class or group created.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create group"); }
  }

  async function searchUsers(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const data = await submit("search_user", { query: search });
      setDirectoryUsers(data.users ?? []);
      setNotice(`${(data.users ?? []).length} matching account(s) found.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Account search failed"); }
  }

  async function addMember() {
    if (!selectedUserId) return;
    try {
      const existing = members.some((member) => member.user_id === selectedUserId);
      if (!existing) {
        await submit("add_member", { userId: selectedUserId, role: selectedRole });
        await loadWorkspace(institutionId);
      }
      setAssignRole(selectedRole);
      setNotice(existing ? "Existing institution member selected." : "Institution membership added.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not add institution member"); }
  }

  async function assignToGroup() {
    if (!selectedUserId || !groupId) return;
    try {
      await submit("assign_group_member", { groupId, userId: selectedUserId, role: assignRole });
      await Promise.all([loadWorkspace(institutionId), loadGroupMembers(institutionId, groupId)]);
      setNotice("Group membership saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not assign group membership"); }
  }

  if (loading) return <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[var(--muted-foreground)]">Opening School Administration…</main>;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-7 px-4 py-7 md:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--primary)]">School operations</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">School Administration</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">Manage institution membership, classes, cohorts, and group rosters.</p>
        </div>
        {institutions.length > 0 && <label className="min-w-56 text-xs font-medium text-[var(--muted-foreground)]">Institution
          <select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} className="mt-1 block w-full rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2.5 text-sm text-[var(--foreground)]">
            {institutions.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}
          </select>
        </label>}
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 px-4 py-3 text-sm">{notice}</div>}

      {!institutions.length ? (
        <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6">
          <h2 className="font-semibold">No administration workspace found</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">This account has no active school administrator or staff membership.</p>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
          <section className="space-y-5">
            <form onSubmit={createGroup} className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div><h2 className="font-semibold">Create a class or group</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">Create the structure before assigning learners and teachers.</p></div>
              <label className="block text-xs font-medium">Name<input required minLength={2} maxLength={100} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Form 3 Blue" className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm" /></label>
              <label className="block text-xs font-medium">Group type<select value={groupType} onChange={(event) => setGroupType(event.target.value as (typeof GROUP_TYPES)[number])} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm">{GROUP_TYPES.map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
              <button disabled={busy} className="w-full rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Create group</button>
            </form>

            <form onSubmit={searchUsers} className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div><h2 className="font-semibold">Find an account</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">Search by email, display name, or username. At least three characters.</p></div>
              <input value={search} onChange={(event) => setSearch(event.target.value)} minLength={3} maxLength={120} placeholder="Search accounts…" className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm" />
              <button disabled={busy || search.trim().length < 3} className="w-full rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Search directory</button>
              {directoryUsers.length > 0 && <div className="space-y-2">{directoryUsers.map((person) => <label key={person.user_id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--card-border)] p-3 text-sm"><input type="radio" name="directory-user" checked={selectedUserId === person.user_id} onChange={() => { setSelectedUserId(person.user_id); setSelectedRole("student"); }} className="mt-1" /><span className="min-w-0"><span className="block font-medium">{person.display_name}</span><span className="block truncate text-xs text-[var(--muted-foreground)]">{person.email}</span></span></label>)}</div>}
            </form>
          </section>

          <section className="space-y-5">
            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold">Institution members</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">{members.length} account(s) currently associated with this institution.</p></div></div>
              <div className="mt-4 max-h-56 space-y-2 overflow-y-auto">{members.map((member) => <label key={member.user_id} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] p-3 text-sm"><span className="flex min-w-0 items-center gap-2"><input type="radio" name="institution-member" checked={selectedUserId === member.user_id} onChange={() => { setSelectedUserId(member.user_id); setSelectedRole(member.membership_role as (typeof ROLES)[number]); setAssignRole(member.membership_role as (typeof ROLES)[number]); }} /><span className="min-w-0"><span className="block truncate font-medium">{member.display_name}</span><span className="block text-xs text-[var(--muted-foreground)]">{member.membership_role} · {member.status}</span></span></span><span className="text-xs text-[var(--muted-foreground)]">{member.username ?? ""}</span></label>)}</div>
              {selectedUser && <div className="mt-4 space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
                <p className="text-sm font-medium">Selected: {selectedUser.display_name}</p>
                <label className="block text-xs font-medium">Institution role<select value={selectedRole} onChange={(event) => setSelectedRole(event.target.value as (typeof ROLES)[number])} className="mt-1 w-full rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-3 py-2 text-sm">{ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></label>
                <button type="button" onClick={addMember} disabled={busy || members.some((member) => member.user_id === selectedUserId)} className="w-full rounded-lg border border-[var(--card-border)] px-3 py-2 text-sm font-medium disabled:opacity-50">Add to institution</button>
              </div>}
            </div>

            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
              <h2 className="font-semibold">Class and group rosters</h2>
              <label className="mt-3 block text-xs font-medium">Choose a group<select value={groupId} onChange={(event) => setGroupId(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-sm"><option value="">Select a group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.group_type}</option>)}</select></label>
              {selectedGroup && <p className="mt-2 text-xs text-[var(--muted-foreground)]">{groupMembers.length} active member(s) in {selectedGroup.name}.</p>}
              <div className="mt-3 space-y-2">{groupMembers.map((member) => <div key={member.user_id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] p-3 text-sm"><span className="font-medium">{member.display_name}</span><span className="text-xs text-[var(--muted-foreground)]">{member.membership_role}</span></div>)}</div>
              {selectedUserId && groupId && <div className="mt-4 space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
                <p className="text-sm font-medium">Assign selected account to {selectedGroup?.name ?? "group"}</p>
                <label className="block text-xs font-medium">Group role<select value={assignRole} onChange={(event) => setAssignRole(event.target.value as (typeof ROLES)[number])} className="mt-1 w-full rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-3 py-2 text-sm">{ROLES.filter((role) => role !== "administrator").map((role) => <option key={role} value={role}>{role}</option>)}</select></label>
                <button type="button" onClick={assignToGroup} disabled={busy} className="w-full rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Assign to group</button>
              </div>}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
