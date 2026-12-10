// Friends and communities audit: complete journeys, permissions and counts, checked against real service behaviour and database state.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/database.mjs';
import { WalkService } from '../src/walk-service.mjs';

const make = () => { const database = openDatabase(':memory:'); const service = new WalkService({ walletEnabled: false, database, fiber: {}, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'disabled' }); return { database, service }; };
let n = 0;
const person = (service, name) => { n += 1; const tag = `${name}${n}`; const s = service.register({ email: `${tag}@walk.test`, password: 'a-secure-password', displayName: name, handle: `${name.toLowerCase()}_${n}` }); return { user: service.authenticate(s.token), handle: `${name.toLowerCase()}_${n}` }; };

test('FRIENDS: search, request, decline, re-request, accept, remove, privacy and counts all behave', () => {
  const { service } = make(); const a = person(service, 'Ada'), b = person(service, 'Bola'), c = person(service, 'Chidi');
  assert.deepEqual(service.searchPeople(a.user, 'bo').people, [], 'under 3 characters returns nothing');
  assert.equal(service.searchPeople(a.user, b.handle.slice(0, 4)).people[0].handle, b.handle, 'partial handle search finds discoverable people');
  assert.equal(service.sendFriendRequest(a.user, { handle: b.handle }).status, 'requested');
  assert.throws(() => service.sendFriendRequest(a.user, { handle: b.handle }), /already waiting/);
  assert.throws(() => service.sendFriendRequest(a.user, { handle: a.handle }), /yourself/);
  assert.throws(() => service.sendFriendRequest(a.user, { handle: 'nobody_here' }), /No Walk account/);
  const incoming = service.listFriends(b.user).incoming; assert.equal(incoming.length, 1); assert.equal(service.listFriends(a.user).outgoing.length, 1);
  assert.throws(() => service.respondToFriendRequest(c.user, incoming[0].requestId, { accept: true }), /not found/i, 'only the addressee can answer');
  service.respondToFriendRequest(b.user, incoming[0].requestId, { accept: false });
  assert.equal(service.listFriends(b.user).incoming.length, 0, 'declined requests vanish from the list');
  assert.throws(() => service.sendFriendRequest(a.user, { handle: b.handle }), /not accepted your earlier request/, 'the requester cannot spam after a decline');
  service.sendFriendRequest(b.user, { handle: a.handle }); // the decliner may change their mind and ask
  const back = service.listFriends(a.user).incoming; assert.equal(back.length, 1);
  service.respondToFriendRequest(a.user, back[0].requestId, { accept: true });
  assert.equal(service.listFriends(a.user).friends[0].handle, b.handle); assert.equal(service.listFriends(b.user).friends[0].handle, a.handle);
  assert.throws(() => service.sendFriendRequest(a.user, { handle: b.handle }), /already friends/);
  service.setFriendSettings(c.user, { discoverable: false });
  assert.deepEqual(service.searchPeople(a.user, c.handle.slice(0, 4)).people, [], 'a person who is not discoverable is hidden from partial search');
  assert.equal(service.searchPeople(a.user, c.handle).people[0].handle, c.handle, 'but exact handle still works');
  service.removeFriend(a.user, b.user.id);
  assert.equal(service.listFriends(a.user).friends.length, 0); assert.equal(service.listFriends(b.user).friends.length, 0, 'removal is mutual');
  assert.equal(service.sendFriendRequest(a.user, { handle: b.handle }).status, 'requested', 'former friends can start again');
});

test('COMMUNITIES: public and private access, invitations, joining, leaving, organiser permissions and counts', () => {
  const { service } = make(); const owner = person(service, 'Owner'), mod = person(service, 'Mod'), m1 = person(service, 'Mem'), outsider = person(service, 'Out');
  const open = service.createCommunity(owner.user, { name: 'Open Walkers', description: 'everyone', visibility: 'public' });
  const closed = service.createCommunity(owner.user, { name: 'Closed Circle', description: 'invite only', visibility: 'private' });
  assert.throws(() => service.createCommunity(owner.user, { name: 'ab' }), /3.60 characters/);
  // Discovery lists public communities only, with correct membership flags.
  const found = service.discoverCommunities(outsider.user); assert.ok(found.some(c => c.id === open.id) && !found.some(c => c.id === closed.id), 'private communities are never discoverable');
  assert.equal(found.find(c => c.id === open.id).member_count, 1);
  // Private is invisible to non-members at the server, not merely hidden in the UI.
  assert.throws(() => service.communityDetail(outsider.user, closed.id), /not found/i);
  assert.throws(() => service.communityMembers(outsider.user, closed.id), /membership/i);
  assert.throws(() => service.joinPublicCommunity(outsider.user, closed.id), /not found/i, 'cannot join a private community without an invitation');
  assert.throws(() => service.createInvitation(outsider.user, closed.id), /moderator/i, 'non-members cannot invite');
  service.joinPublicCommunity(m1.user, open.id); service.joinPublicCommunity(m1.user, open.id); // repeat join is harmless
  assert.equal(service.communityDetail(owner.user, open.id).member_count ?? service.communityMembers(owner.user, open.id).length, 2);
  assert.throws(() => service.createInvitation(m1.user, open.id), /moderator/i, 'ordinary members cannot invite');
  const invite = service.createInvitation(owner.user, closed.id, { maxUses: 1 });
  service.acceptInvitation(m1.user, invite.token); assert.ok(service.communityDetail(m1.user, closed.id).joined);
  assert.throws(() => service.acceptInvitation(outsider.user, invite.token), /invalid, expired, or exhausted/, 'a one-use code works once');
  assert.throws(() => service.acceptInvitation(outsider.user, 'not-a-real-code'), /invalid/);
  // Goals: organiser only.
  assert.throws(() => service.setCommunityGoal(m1.user, open.id, { weeklySteps: 50000 }), /organiser|owner|moderator|forbidden|access/i);
  service.setCommunityGoal(owner.user, open.id, { weeklySteps: 50000 });
  // Leaving.
  assert.throws(() => service.leaveCommunity(owner.user, open.id), /cannot leave while other people/, 'the owner cannot abandon a community with members');
  assert.throws(() => service.leaveCommunity(outsider.user, open.id), /not a member/);
  service.leaveCommunity(m1.user, open.id);
  assert.equal(service.communityMembers(owner.user, open.id).length, 1, 'member count drops after leaving');
  assert.throws(() => service.communityMembers(m1.user, open.id), /membership/i, 'a former member loses access to the member list');
  assert.ok(!service.listCommunities(m1.user).some(c => c.id === open.id), 'it disappears from My communities');
  service.joinPublicCommunity(m1.user, open.id); assert.ok(service.communityDetail(m1.user, open.id).joined, 'a public community can be rejoined');
  // Removing members: permissions.
  service.joinPublicCommunity(mod.user, open.id);
  service.db.prepare("UPDATE community_memberships SET role='moderator' WHERE community_id=? AND user_id=?").run(open.id, mod.user.id);
  assert.throws(() => service.removeCommunityMember(m1.user, open.id, mod.user.id), /moderator access/i, 'members cannot remove anyone');
  assert.throws(() => service.removeCommunityMember(mod.user, open.id, owner.user.id), /owner cannot be removed/i);
  assert.throws(() => service.removeCommunityMember(mod.user, open.id, mod.user.id), /Leave community/);
  service.removeCommunityMember(mod.user, open.id, m1.user.id); assert.ok(!service.listCommunities(m1.user).some(c => c.id === open.id));
  service.joinPublicCommunity(m1.user, open.id);
  assert.throws(() => service.removeCommunityMember(outsider.user, open.id, m1.user.id), /moderator access/i);
  // A sole owner may leave an otherwise empty community.
  const solo = service.createCommunity(owner.user, { name: 'Just me', visibility: 'private' }); assert.deepEqual(service.leaveCommunity(owner.user, solo.id), { left: true });
});
