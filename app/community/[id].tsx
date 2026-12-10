import { router, useLocalSearchParams } from 'expo-router';
import { emitDataChanged, useRefreshOn } from '../../src/data/refresh';
import { ArrowLeft, Share2, UsersRound } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { ActionButton, Avatar, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { getLocalCommunity, getLocalCommunityMembers } from '../../src/data/database';
import { CommunityMovement } from '../../src/components/social';
import { dateKey } from '../../src/domain';
import { colors } from '../../src/theme';

type Member = { user_id: string; id?: string; display_name: string; handle: string; role: string; steps?: number; active_days?: number };
type Community = { id: string; slug: string; name: string; description: string; visibility: 'public' | 'private'; member_count: number; role: string | null; joined: boolean; leaderboard: Member[] };

export default function CommunityDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [community, setCommunity] = useState<Community | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [account, setAccount] = useState<SharedUser | null>(null);
  const [invite, setInvite] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError('');
    try {
      const local = await getLocalCommunity(id);
      if (local) {
        const localMembers = await getLocalCommunityMembers(id);
        setAccount(null);
        setCommunity({ id: local.id, slug: local.slug, name: local.name, description: local.description, visibility: local.visibility, member_count: local.memberCount, role: 'owner', joined: true, leaderboard: [] });
        setMembers(localMembers.map(member => ({ ...member, user_id: member.id })));
      } else {
        const user = await getSharedUser(); setAccount(user);
        const data = await apiRequest<Community>(`/v1/communities/${id}`); setCommunity(data);
        if (data.joined) {
          const result = await apiRequest<{ members: Member[] }>(`/v1/communities/${id}/members`);
          setMembers(result.members);
        } else setMembers([]);
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'This community could not be opened.'); }
    finally { setLoading(false); }
  }, [id]);
  useRefreshOn(refresh, { topics: ['community', 'friends', 'activity'] });

  async function joinPublic() {
    if (!community) return;
    try { setBusy(true); setError(''); await apiRequest(`/v1/communities/${community.id}/join`, { method: 'POST', body: '{}' }); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not join this group.'); }
    finally { setBusy(false); }
  }
  function leave() {
    if (!community) return;
    Alert.alert('Leave this community?', 'You will stop appearing in its totals and rankings. You can rejoin if it is public or if someone invites you again.', [{ text: 'Stay', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: async () => {
      try { setBusy(true); setError(''); await apiRequest(`/v1/communities/${community.id}/membership`, { method: 'DELETE' }); emitDataChanged('community'); router.back(); }
      catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not leave this community.'); }
      finally { setBusy(false); }
    } }]);
  }
  function removeMember(member: Member) {
    if (!community) return;
    Alert.alert(`Remove ${member.display_name}?`, 'They will leave this community and stop appearing in its totals and rankings. Their own step history and any rewards they have earned are not erased. They can rejoin if the community is public or they are invited again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => {
      try { setBusy(true); setError(''); await apiRequest(`/v1/communities/${community.id}/members/${member.user_id}`, { method: 'DELETE' }); emitDataChanged('community'); await refresh(); }
      catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not remove this member.'); }
      finally { setBusy(false); }
    } }]);
  }
  const canRemove = (member: Member) => Boolean(account) && member.user_id !== account?.id && member.role !== 'owner' && (community?.role === 'owner' || (community?.role === 'moderator' && member.role === 'member'));
  async function invitePeople() {
    if (!community) return;
    try {
      setBusy(true); setError('');
      const result = await apiRequest<{ token: string; expiresAt: string }>(`/v1/communities/${community.id}/invitations`, { method: 'POST', body: JSON.stringify({ maxUses: 1 }) });
      setInvite(result.token);
      await Share.share({ title: `Join ${community.name} on Walk`, message: `Join ${community.name} on Walk. Open Walk → Community → Join with an invitation and enter this one-use code: ${result.token}` }, { dialogTitle: 'Invite someone to Walk' });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create or share the invitation.'); }
    finally { setBusy(false); }
  }

  if (!community) return <SafeAreaView edges={['top']} style={styles.screen}><View style={styles.content}><Back onPress={() => router.back()}/><StatePanel title={loading ? 'Opening community' : 'Community unavailable'} body={error || 'Loading members and activity…'} /></View></SafeAreaView>;
  const joined = community.joined;
  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Back onPress={() => router.back()}/>
    <View style={styles.hero}><View style={styles.heroTop}><Avatar name={community.name} size={48}/><StatusPill label={community.visibility.toUpperCase()} tone={community.visibility === 'public' ? 'success' : 'neutral'}/></View><Text style={styles.title}>{community.name}</Text><Text style={styles.description}>{community.description || 'A place to keep moving together.'}</Text><View style={styles.meta}><UsersRound color={colors.lime} size={16}/><Text style={styles.metaText}>{community.member_count} {community.member_count === 1 ? 'member' : 'members'}</Text></View></View>
    {!joined && community.visibility === 'public' ? <View style={styles.join}><Text style={styles.joinText}>This group is open to Walk members.</Text><ActionButton busy={busy} label="Join community" onPress={joinPublic}/></View> : null}
    {!joined && community.visibility === 'private' ? <StatePanel title="Invitation required" body="Ask a member to share an invitation with you." /> : null}

    {joined ? <>
      <SectionTitle aside={community.role === 'owner' || community.role === 'moderator' ? <Pressable accessibilityRole="button" disabled={busy} onPress={invitePeople} style={styles.shareButton}><Share2 color={colors.forest} size={15}/><Text style={styles.shareText}>Invite</Text></Pressable> : undefined}>Members</SectionTitle>
      {invite ? <View style={styles.invite}><Text style={styles.inviteTitle}>One-use invitation</Text><Text selectable style={styles.inviteCode}>{invite}</Text><Text style={styles.inviteHelp}>Share sheet opened. This code expires after one use or seven days.</Text></View> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {members.length ? members.map(member => <View key={member.user_id} style={styles.memberRow}><Avatar name={member.display_name} size={38}/><View style={styles.memberCopy}><Text style={styles.memberName}>{member.display_name}</Text><Text style={styles.memberHandle}>@{member.handle} · {member.role}</Text></View>{canRemove(member) ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${member.display_name}`} disabled={busy} onPress={() => removeMember(member)} style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 10, justifyContent: 'center' }}><Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>Remove</Text></Pressable> : null}</View>) : <StatePanel title={loading ? 'Loading members' : 'No members to show'} body="Membership information will appear here." />}
      {account && community.role ? <><SectionTitle>Movement</SectionTitle><CommunityMovement communityId={community.id} today={dateKey(new Date())} canSetGoal={community.role === 'owner' || community.role === 'moderator'} /></> : null}
      {account && community.role ? <Pressable accessibilityRole="button" disabled={busy} onPress={leave} style={{ alignSelf: 'center', padding: 14, minHeight: 48, justifyContent: 'center' }}><Text style={{ color: colors.danger, fontWeight: '800', textDecorationLine: 'underline' }}>Leave community</Text></Pressable> : null}
    </> : null}
  </ScrollView></SafeAreaView>;
}

function Back({ onPress }: { onPress: () => void }) { return <Pressable accessibilityRole="button" onPress={onPress} style={styles.back}><ArrowLeft color={colors.forest} size={18}/><Text style={styles.backText}>Community</Text></Pressable>; }
const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 22, paddingTop: 12, paddingBottom: 38 }, back: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7, marginBottom: 16, minHeight: 42, paddingRight: 10 }, backText: { color: colors.forest, fontSize: 13, fontWeight: '800' }, hero: { backgroundColor: colors.forest, borderRadius: 21, padding: 19 }, heroTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, title: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: -0.6, marginTop: 15 }, description: { color: '#DAE4DE', fontSize: 13, lineHeight: 19, marginTop: 6 }, meta: { alignItems: 'center', borderTopColor: '#3B6050', borderTopWidth: 1, flexDirection: 'row', gap: 8, marginTop: 15, paddingTop: 13 }, metaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' }, join: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, gap: 12, marginTop: 16, padding: 16 }, joinText: { color: colors.ink, fontSize: 13, fontWeight: '700' }, shareButton: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 42, paddingHorizontal: 9 }, shareText: { color: colors.forest, fontSize: 12, fontWeight: '900' }, invite: { backgroundColor: '#E8F0D6', borderRadius: 14, marginBottom: 11, padding: 14 }, inviteTitle: { color: colors.forest, fontSize: 12, fontWeight: '900' }, inviteCode: { color: colors.ink, fontSize: 12, marginTop: 7 }, inviteHelp: { color: colors.forestSoft, fontSize: 10, marginTop: 5 }, error: { color: colors.danger, fontSize: 12, marginBottom: 10 }, memberRow: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', marginBottom: 7, padding: 11 }, memberCopy: { flex: 1, marginLeft: 11 }, memberName: { color: colors.ink, fontSize: 13, fontWeight: '900' }, memberHandle: { color: colors.muted, fontSize: 10, marginTop: 3 }, rankRow: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', marginBottom: 7, padding: 12 }, rank: { color: colors.moss, fontSize: 17, fontWeight: '900', width: 26 }, steps: { color: colors.forest, fontSize: 14, fontWeight: '900' }, localNote: { backgroundColor: '#E8F0D6', borderRadius: 15, marginTop: 18, padding: 15 }, localTitle: { color: colors.forest, fontSize: 13, fontWeight: '900' }, localBody: { color: colors.forestSoft, fontSize: 11, lineHeight: 17, marginTop: 5 } });
