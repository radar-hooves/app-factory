<!--
	Who shares the active workspace's data: the members list in the page, and
	in its aside what supports it. The workspace's name and the caller's role
	(an owner renames it), for an owner the form that invites someone, and the
	invitations waiting on the caller, to accept or decline. A row changes a role
	or retracts a membership or invitation (owner) or, on the caller's own, leaves.

	This is the screen the tenancy design recorded as not existing. Without it
	the only way to make the grant the whole primitive exists for was an API
	call carrying a UUID read off the database, which is not something the
	operator can do alone (master-project#291). Modelled on the members page
	comparable products keep under organisation settings (GitHub's People,
	Linear's Members): a list with a role beside each person, an add control
	that picks from people the app already knows, a remove per row, confirmed.

	Nothing here decides authorisation. The backend refuses a non-owner's invitation,
	a re-invitation, a demotion, removal or departure of the last owner, an acceptance by
	anyone but the invitee and a stranger's read; this surface only hides what the
	caller's role says cannot succeed.
-->
<script lang="ts" module>
	export type Person = { id: string; username: string; display_name: string | null };
	export type Member = { user: Person; role: 'owner' | 'member'; status: 'pending' | 'accepted' };

	/** What the app's own `MembersPanel` is given: the list as it now stands. */
	export interface MembersPanelProps {
		members: Member[];
	}
</script>

<script lang="ts">
	import type { Component } from 'svelte';
	import * as app from '#lib/settings/app.js';
	import Crown from '@poodle64/ui/icons/crown-simple';
	import Envelope from '@poodle64/ui/icons/envelope-simple';
	import Pencil from '@poodle64/ui/icons/pencil-simple';
	import User from '@poodle64/ui/icons/user';
	import UserPlus from '@poodle64/ui/icons/user-plus';
	import Users from '@poodle64/ui/icons/users';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import * as AlertDialog from '@poodle64/ui/alert-dialog';
	import { AppDialog } from '@poodle64/ui/app-dialog';
	import { PageAside, type PageColumnState } from '@poodle64/ui/app-shell';
	import { Badge } from '@poodle64/ui/badge';
	import { StatusBadge } from '@poodle64/ui/status-badge';
	import { Button } from '@poodle64/ui/button';
	import { EmptyState } from '@poodle64/ui/empty-state';
	import { ErrorState } from '@poodle64/ui/error-state';
	import { Input } from '@poodle64/ui/input';
	import * as Form from '@poodle64/ui/form';
	import { superForm, defaults, setError, type SuperValidated } from 'sveltekit-superforms';
	import { zod4, zod4Client } from 'sveltekit-superforms/adapters';
	import { workspaceNameSchema, workspaceInvitationSchema } from '#lib/schemas/workspaces.js';
	import { apiValidationErrors } from '#lib/api/validation.js';
	import { LoadingState } from '@poodle64/ui/loading-state';
	import { Panel } from '@poodle64/ui/panel';
	import * as Select from '@poodle64/ui/select';
	import { SettingsRow } from '@poodle64/ui/settings-row';
	import { api, describeApiError, toastApiError } from '#lib/api/index.js';
	import { auth } from '#lib/auth.svelte.js';

	let { label = 'Workspace' }: { label?: string } = $props();
	const noun = $derived(label.toLowerCase());
	const instanceId = $props.id();
	const { MembersPanel } = app as { MembersPanel?: Component<MembersPanelProps> };

	type Invitation = { workspace: { id: string; name: string }; role: 'owner' | 'member' };

	let members = $state<Member[]>([]);
	let invitations = $state<Invitation[]>([]);
	let people = $state<Person[]>([]);
	let loading = $state(true);
	let failure = $state<string | null>(null);

	const workspace = $derived(auth.activeWorkspace);
	const isOwner = $derived(auth.activeRole === 'owner');
	// Who can still be invited: everyone the app has seen who is not already here or invited.
	const candidates = $derived(people.filter((p) => !members.some((m) => m.user.id === p.id)));

	const acceptedCount = $derived(members.filter((m) => m.status === 'accepted').length);

	const ROLE_NAMES = { owner: 'Owner', member: 'Member' } as const;
	const aRole = (role: Member['role']) => (role === 'owner' ? 'an owner' : 'a member');

	const displayName = (p: Person) => p.display_name || p.username;

	async function load() {
		if (!workspace) return;
		loading = true;
		failure = null;
		const [listed, known, waiting] = await Promise.all([
			api.GET('/api/workspaces/{workspace_id}/members', {
				params: { path: { workspace_id: workspace.id } }
			}),
			api.GET('/api/users/'),
			api.GET('/api/workspaces/invitations')
		]);
		loading = false;
		if (listed.error) {
			failure = describeApiError(listed.error, 'Could not load members');
			return;
		}
		members = listed.data;
		people = known.data ?? [];
		invitations = waiting.data ?? [];
	}

	onMount(load);

	// ── Invite ──────────────────────────────────────────────────────────────
	const inviteForm = superForm(
		defaults({ user_id: '', role: 'member' }, zod4(workspaceInvitationSchema)),
		{
			SPA: true,
			applyAction: false,
			invalidateAll: false,
			resetForm: false,
			id: `invite-workspace-member-${instanceId}`,
			validators: zod4Client(workspaceInvitationSchema),
			onUpdate: async ({ form }) => {
				if (form.valid) await addMember(form);
			}
		}
	);
	const { form: inviteData, enhance: enhanceInvite } = inviteForm;
	let adding = $state(false);
	const chosenPerson = $derived(candidates.find((p) => p.id === $inviteData.user_id));

	async function addMember(form: SuperValidated<{ user_id: string; role: 'member' | 'owner' }>) {
		if (!workspace) return;
		adding = true;
		const { error, response } = await api.POST('/api/workspaces/{workspace_id}/members', {
			params: { path: { workspace_id: workspace.id } },
			body: form.data
		});
		adding = false;
		if (error) {
			if (response.status === 422) {
				for (const issue of apiValidationErrors(error)) {
					if (issue.field === 'user_id' || issue.field === 'role')
						setError(form, issue.field, issue.message);
				}
			}
			toastApiError(error, 'Could not send the invitation');
			return;
		}
		toast.success('Invitation sent', {
			description: `${chosenPerson ? displayName(chosenPerson) : 'They'} can see ${workspace.name} once they accept.`
		});
		form.data = { user_id: '', role: 'member' };
		await load();
	}

	// ── Retract ────────────────────────────────────────────────────────────
	let removing = $state<Member | null>(null);

	async function removeMember() {
		if (!workspace || !removing) return;
		const target = removing;
		removing = null;
		const { error } = await api.DELETE('/api/workspaces/{workspace_id}/members/{user_id}', {
			params: { path: { workspace_id: workspace.id, user_id: target.user.id } }
		});
		if (error) {
			toastApiError(error, 'Could not remove the member');
			return;
		}
		toast.success('Member removed', {
			description: `${displayName(target.user)} no longer sees ${workspace.name}. What they added stays.`
		});
		await load();
	}

	// ── Change a role ──────────────────────────────────────────────────────
	let changing = $state<Member | null>(null);
	const newRole = $derived(changing?.role === 'owner' ? 'member' : 'owner');
	// The only owner who has accepted stays one, so their row offers no change.
	const soleOwner = $derived(members.filter((m) => m.role === 'owner' && m.status === 'accepted'));

	async function changeRole() {
		if (!workspace || !changing) return;
		const target = changing;
		const role = newRole;
		changing = null;
		const { error } = await api.PATCH('/api/workspaces/{workspace_id}/members/{user_id}', {
			params: { path: { workspace_id: workspace.id, user_id: target.user.id } },
			body: { role }
		});
		if (error) {
			toastApiError(error, 'Could not change the role');
			return;
		}
		toast.success('Role changed', {
			description: `${displayName(target.user)} is now ${aRole(role)}.`
		});
		// The caller's own role may be what changed.
		await auth.refreshWorkspaces();
		await load();
	}

	// ── Answer an invitation, or leave ─────────────────────────────────────
	let leaving = $state(false);

	async function answer(invitation: Invitation, accept: boolean) {
		const params = { params: { path: { workspace_id: invitation.workspace.id } } };
		const { error } = accept
			? await api.POST('/api/workspaces/{workspace_id}/invitation/accept', params)
			: await api.POST('/api/workspaces/{workspace_id}/invitation/decline', params);
		if (error) {
			toastApiError(error, accept ? 'Could not accept the invitation' : 'Could not decline it');
			return;
		}
		await auth.refreshWorkspaces();
		await load();
		toast.success(accept ? 'Invitation accepted' : 'Invitation declined', {
			description: accept ? `${invitation.workspace.name} is now in your menu.` : undefined
		});
	}

	async function leave() {
		if (!workspace) return;
		const left = workspace;
		const { error } = await api.POST('/api/workspaces/{workspace_id}/leave', {
			params: { path: { workspace_id: left.id } }
		});
		leaving = false;
		if (error) {
			toastApiError(error, `Could not leave the ${noun}`);
			return;
		}
		await auth.refreshWorkspaces();
		toast.success(`Left ${left.name}`);
	}

	// ── Rename ─────────────────────────────────────────────────────────────
	let renameOpen = $state(false);
	const renameForm = superForm(defaults(zod4(workspaceNameSchema)), {
		SPA: true,
		applyAction: false,
		invalidateAll: false,
		resetForm: false,
		id: `rename-workspace-${instanceId}`,
		validators: zod4Client(workspaceNameSchema),
		onUpdate: async ({ form }) => {
			if (form.valid) await rename(form);
		}
	});
	const { form: renameData, enhance: enhanceRename, reset: resetRename } = renameForm;
	let renaming = $state(false);

	function openRename() {
		resetRename({ data: { name: workspace?.name ?? '' } });
		renameOpen = true;
	}

	async function rename(form: SuperValidated<{ name: string }>) {
		const name = form.data.name.trim();
		if (!workspace) return;
		renaming = true;
		const { error, response } = await api.PATCH('/api/workspaces/{workspace_id}', {
			params: { path: { workspace_id: workspace.id } },
			body: { name }
		});
		renaming = false;
		if (error) {
			if (response.status === 422) {
				for (const issue of apiValidationErrors(error)) {
					if (issue.field === 'name') setError(form, 'name', issue.message);
				}
			}
			toastApiError(error, `Could not rename the ${noun}`);
			return;
		}
		renameOpen = false;
		await auth.refreshWorkspaces();
		toast.success(`${label} renamed`, { description: `It is now called ${name}.` });
	}
</script>

{#if !workspace}
	<EmptyState title="No {noun} chosen" description="Pick one from the menu in the top bar." />
{:else if loading}
	<LoadingState message="Loading members…" />
{:else if failure}
	<ErrorState message={failure}>
		{#snippet action()}
			<Button variant="outline" onclick={load}>Try again</Button>
		{/snippet}
	</ErrorState>
{:else}
	<Panel
		title="Members"
		subtitle="{workspace.name} · {acceptedCount} {acceptedCount === 1 ? 'member' : 'members'}"
		icon={Users}
		pad={false}
		data-testid="workspace-members"
	>
		<ul>
			{#each members as member (member.user.id)}
				<li>
					<SettingsRow
						label={displayName(member.user)}
						description={member.user.display_name ? member.user.username : undefined}
						icon={member.role === 'owner' ? Crown : User}
						data-testid="workspace-member-row"
					>
						{#if member.role === 'owner'}
							<StatusBadge status="primary" label={ROLE_NAMES[member.role]} />
						{:else}
							<Badge variant="outline">{ROLE_NAMES[member.role]}</Badge>
						{/if}
						{#if member.status === 'pending'}
							<span data-testid="workspace-member-pending">
								<StatusBadge status="warning" label="Invited" />
							</span>
						{/if}
						<!-- Your own row offers Leave (any role; the backend keeps the last
				     owner and your last workspace); another's offers Remove, to an
				     owner, which on an invited row withdraws the invitation. -->
						{#if isOwner && !(soleOwner.length === 1 && soleOwner[0]?.user.id === member.user.id)}
							<Button
								variant="outline"
								size="sm"
								onclick={() => (changing = member)}
								data-testid="workspace-change-role"
							>
								Make {member.role === 'owner' ? 'member' : 'owner'}
							</Button>
						{/if}
						{#if member.user.id === auth.user?.id}
							<Button
								variant="destructive"
								size="sm"
								onclick={() => (leaving = true)}
								data-testid="workspace-leave"
							>
								Leave
							</Button>
						{:else if isOwner}
							<Button
								variant="destructive"
								size="sm"
								onclick={() => (removing = member)}
								data-testid="workspace-remove-member"
							>
								{member.status === 'pending' ? 'Withdraw' : 'Remove'}
							</Button>
						{/if}
					</SettingsRow>
				</li>
			{/each}
		</ul>
	</Panel>

	{#if MembersPanel}
		<div class="mt-6"><MembersPanel {members} /></div>
	{/if}

	<PageAside label="This {noun}" icon={Users} body={membersAside} />
	{#snippet membersAside(aside: PageColumnState)}
		<div class="space-y-6">
			<Panel
				title={workspace.name}
				subtitle="You are {aRole(auth.activeRole ?? 'member')}"
				icon={Users}
			>
				{#snippet action()}
					{#if isOwner}
						<Button
							variant="ghost"
							size="sm"
							onclick={() => {
								aside.close();
								openRename();
							}}
							data-testid="workspace-rename"
						>
							<Pencil />Rename
						</Button>
					{/if}
				{/snippet}
				<p class="text-muted-foreground text-sm">
					Everyone here sees everything in this {noun}.
				</p>
			</Panel>

			{#if isOwner}
				<Panel
					title="Add a member"
					subtitle="They see everything here once they accept."
					icon={UserPlus}
				>
					{#if candidates.length === 0}
						<p class="text-muted-foreground text-sm">
							No one else has signed in to this app yet, so there is no one to invite.
						</p>
					{:else}
						<form class="space-y-4" method="POST" use:enhanceInvite novalidate>
							<Form.Field form={inviteForm} name="user_id" class="space-y-2">
								<Form.Control>
									{#snippet children({ props })}
										<Form.Label>Person</Form.Label>
										<Select.Root type="single" name="user_id" bind:value={$inviteData.user_id}>
											<Select.Trigger {...props} class="w-full" data-testid="workspace-add-person">
												{chosenPerson ? displayName(chosenPerson) : 'Choose someone'}
											</Select.Trigger>
											<Select.Content>
												{#each candidates as person (person.id)}
													<Select.Item value={person.id} label={displayName(person)} />
												{/each}
											</Select.Content>
										</Select.Root>
									{/snippet}
								</Form.Control>
								<Form.FieldErrors />
								<p class="text-muted-foreground text-xs">
									Only someone who has signed in to this app at least once can be invited.
								</p>
							</Form.Field>
							<Form.Field form={inviteForm} name="role" class="space-y-2">
								<Form.Control>
									{#snippet children({ props })}
										<Form.Label>Role</Form.Label>
										<Select.Root type="single" name="role" bind:value={$inviteData.role}>
											<Select.Trigger {...props} class="w-full" data-testid="workspace-add-role">
												{ROLE_NAMES[$inviteData.role]}
											</Select.Trigger>
											<Select.Content>
												<Select.Item value="member" label={ROLE_NAMES.member} />
												<Select.Item value="owner" label={ROLE_NAMES.owner} />
											</Select.Content>
										</Select.Root>
									{/snippet}
								</Form.Control>
								<Form.FieldErrors />
								<p class="text-muted-foreground max-w-prose text-xs text-pretty">
									An owner may invite and remove members, change roles and rename the {noun}; that
									is all the role decides.
								</p>
							</Form.Field>
							<Button type="submit" disabled={adding} data-testid="workspace-add-member">
								Invite
							</Button>
						</form>
					{/if}
				</Panel>
			{/if}

			<Panel
				title="Invitations"
				subtitle="Nothing is shared with you until you accept."
				icon={Envelope}
			>
				{#if invitations.length === 0}
					<p class="text-muted-foreground text-sm">None waiting on you.</p>
				{:else}
					<ul class="divide-border divide-y">
						{#each invitations as invitation (invitation.workspace.id)}
							<li class="space-y-2 py-2 first:pt-0" data-testid="workspace-invitation">
								<div>
									<div class="font-medium">{invitation.workspace.name}</div>
									<div class="text-muted-foreground text-xs">as {aRole(invitation.role)}</div>
								</div>
								<div class="flex gap-2">
									<Button
										variant="ghost"
										size="sm"
										onclick={() => answer(invitation, false)}
										data-testid="workspace-invitation-decline"
									>
										Decline
									</Button>
									<Button
										size="sm"
										onclick={() => answer(invitation, true)}
										data-testid="workspace-invitation-accept"
									>
										Accept
									</Button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</Panel>
		</div>
	{/snippet}
{/if}

<AppDialog bind:open={renameOpen} title="Rename {noun}" size="xs">
	<form id="rename-workspace" class="space-y-2" method="POST" use:enhanceRename novalidate>
		<Form.Field form={renameForm} name="name">
			<Form.Control>
				{#snippet children({ props })}
					<Form.Label>Name</Form.Label>
					<Input {...props} bind:value={$renameData.name} data-testid="workspace-rename-name" />
				{/snippet}
			</Form.Control>
			<Form.FieldErrors />
		</Form.Field>
	</form>
	{#snippet footer()}
		<Button variant="outline" onclick={() => (renameOpen = false)}>Cancel</Button>
		<Button
			type="submit"
			form="rename-workspace"
			disabled={renaming}
			data-testid="workspace-rename-submit"
		>
			Rename
		</Button>
	{/snippet}
</AppDialog>

<AlertDialog.Root bind:open={leaving}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Leave {workspace?.name}?</AlertDialog.Title>
			<AlertDialog.Description>
				You will no longer see it. What you added stays, still attributed to you, and an owner can
				invite you back.
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				variant="destructive"
				onclick={leave}
				data-testid="workspace-leave-confirm"
			>
				Leave
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<AlertDialog.Root
	open={changing !== null}
	onOpenChange={(open) => {
		if (!open) changing = null;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				Make {changing ? displayName(changing.user) : ''}
				{aRole(newRole)}?
			</AlertDialog.Title>
			<AlertDialog.Description>
				{#if newRole === 'owner'}
					They will be able to invite and remove members, change roles and rename the {noun}.
				{:else}
					They will no longer be able to invite or remove members, change roles or rename the {noun}.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action onclick={changeRole} data-testid="workspace-change-role-confirm">
				{newRole === 'owner' ? 'Make owner' : 'Make member'}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<AlertDialog.Root
	open={removing !== null}
	onOpenChange={(open) => {
		if (!open) removing = null;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{removing?.status === 'pending' ? 'Withdraw the invitation to' : 'Remove'}
				{removing ? displayName(removing.user) : ''}?
			</AlertDialog.Title>
			<AlertDialog.Description>
				{#if removing?.status === 'pending'}
					They will not be able to accept it.
				{:else}
					They will no longer see {workspace?.name}. What they added stays, still attributed to
					them.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				variant="destructive"
				onclick={removeMember}
				data-testid="workspace-remove-confirm"
			>
				Remove
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
