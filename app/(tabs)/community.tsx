import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { createLocalCommunity, getProfile, listUserCommunities, type LocalCommunity } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import { colors, spacing } from '../../src/theme';

type SharedCommunity = { id: string; name: string; description: string; role: string; member_count: number };
type Leader = { rank: number; user_id: string; display_name: string; handle: string; steps: number; active_days: number };

export default function CommunityRoute() {
  const [localCommunities, setLocalCommunities] = useState<LocalCommunity[]>([]);
  const [sharedCommunities, setSharedCommunities] = useState<SharedCommunity[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [sharedUser, setSharedUser] = useState<SharedUser | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [createdInvite, setCreatedInvite] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void (async () => {
      const subjectId = await getOrCreateLocalSubjectId();
      const profile = await getProfile(subjectId);
      setProfileId(profile?.id ?? null);
      setLocalCommunities(profile ? await listUserCommunities(profile.id) : []);
      const account = await getSharedUser();
      setSharedUser(account);
      if (!account) {
        setSharedCommunities([]);
        setLeaders([]);
        return;
      }
      try {
        const result = await apiRequest<{ communities: SharedCommunity[] }>('/v1/communities');
        setSharedCommunities(result.communities);
        if (result.communities[0]) {
          const board = await apiRequest<{ leaderboard: Leader[] }>(`/v1/communities/${result.communities[0].id}/leaderboard`);
          setLeaders(board.leaderboard);
        } else setLeaders([]);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not synchronise communities.');
      }
    })();
  }, []);
  useFocusEffect(refresh);

  async function createCommunity() {
    try {
      setError(null);
      if (sharedUser) {
        await apiRequest('/v1/communities', { method: 'POST', body: JSON.stringify({ name, description }) });
      } else {
        if (!profileId) return;
        await createLocalCommunity(profileId, { name, description, visibility: 'private' });
      }
      setName('');
      setDescription('');
      refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the community.');
    }
  }

  async function acceptInvite() {
    try {
      setError(null);
      await apiRequest('/v1/invitations/accept', { method: 'POST', body: JSON.stringify({ token: inviteToken.trim() }) });
      setInviteToken('');
      refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Invitation could not be accepted.');
    }
  }

  async function createInvite() {
    if (!sharedCommunities[0]) return;
    try {
      setError(null);
      const result = await apiRequest<{ token: string }>(`/v1/communities/${sharedCommunities[0].id}/invitations`, { method: 'POST', body: JSON.stringify({ maxUses: 1 }) });
      setCreatedInvite(result.token);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Invitation could not be created.');
    }
  }

  const communities = sharedUser ? sharedCommunities : localCommunities;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>TOGETHER, DAILY</Text>
      <Text style={styles.title}>Your circles</Text>
      <Text style={styles.intro}>{sharedUser ? `Synchronised as @${sharedUser.handle}` : 'Private on this device. Sign in whenever you want to invite people.'}</Text>

      <View style={styles.heroCard}>
        <Text style={styles.cardKicker}>{sharedUser ? 'SHARED COMMUNITY' : 'PRIVATE CIRCLE'}</Text>
        <Text style={styles.cardTitle}>Make movement social.</Text>
        <Text style={styles.darkBody}>Create a circle for friends, colleagues, or the people who keep you moving.</Text>
        <TextInput accessibilityLabel="Community name" maxLength={60} onChangeText={setName} placeholder="Weekend walkers" placeholderTextColor="#8FA199" style={styles.darkInput} value={name} />
        <TextInput accessibilityLabel="Community description" maxLength={300} multiline onChangeText={setDescription} placeholder="What brings your group together?" placeholderTextColor="#8FA199" style={[styles.darkInput, styles.description]} value={description} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TouchableOpacity disabled={!profileId || name.trim().length < 3} onPress={createCommunity} style={[styles.button, (!profileId || name.trim().length < 3) && styles.disabled]}>
          <Text style={styles.buttonText}>Create {sharedUser ? 'shared' : 'private'} circle</Text>
        </TouchableOpacity>
      </View>

      {!sharedUser ? <View style={styles.syncCard}>
        <Text style={styles.noteTitle}>Ready to walk together?</Text>
        <Text style={styles.body}>Shared accounts synchronise invitations and verified rankings without changing private fitness access.</Text>
        <Link href="/auth" style={styles.link}>Create account or sign in</Link>
      </View> : <View style={styles.inviteCard}>
        <Text style={styles.noteTitle}>Have an invitation?</Text>
        <View style={styles.inviteRow}>
          <TextInput autoCapitalize="none" onChangeText={setInviteToken} placeholder="Paste invitation token" placeholderTextColor={colors.muted} style={styles.lightInput} value={inviteToken} />
          <TouchableOpacity disabled={!inviteToken.trim()} onPress={acceptInvite} style={[styles.smallButton, !inviteToken.trim() && styles.disabled]}><Text style={styles.smallButtonText}>Join</Text></TouchableOpacity>
        </View>
        {sharedCommunities[0] ? <TouchableOpacity onPress={createInvite}><Text style={styles.createInvite}>Create one-use invite for {sharedCommunities[0].name}</Text></TouchableOpacity> : null}
        {createdInvite ? <Text selectable style={styles.inviteToken}>{createdInvite}</Text> : null}
      </View>}

      <Text style={styles.section}>Circles</Text>
      {communities.length === 0 ? <View style={styles.emptyCard}><Text style={styles.noteTitle}>Your circle starts empty</Text><Text style={styles.body}>No placeholder members or invented rankings are shown.</Text></View> : communities.map(community => (
        <View key={community.id} style={styles.communityCard}>
          <Text style={styles.visibility}>{sharedUser ? 'SYNCED' : 'ON DEVICE'} · {'member_count' in community ? community.member_count : community.memberCount} MEMBER</Text>
          <Text style={styles.communityName}>{community.name}</Text>
          {community.description ? <Text style={styles.body}>{community.description}</Text> : null}
        </View>
      ))}

      {sharedUser && sharedCommunities.length > 0 ? <>
        <Text style={styles.section}>Verified leaderboard</Text>
        <View style={styles.board}>
          {leaders.map(leader => <View key={leader.user_id} style={styles.leaderRow}>
            <Text style={styles.rank}>{leader.rank}</Text>
            <View style={styles.leaderCopy}><Text style={styles.leaderName}>{leader.display_name}</Text><Text style={styles.leaderHandle}>@{leader.handle} · {leader.active_days} active days</Text></View>
            <Text style={styles.steps}>{Number(leader.steps).toLocaleString()}</Text>
          </View>)}
          {leaders.length === 0 ? <Text style={styles.body}>Verified Health Connect activity will appear here after attested synchronisation.</Text> : null}
        </View>
      </> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 110, paddingTop: 64 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 38, fontWeight: '900', letterSpacing: -1.2, marginTop: 8 },
  intro: { color: colors.muted, fontSize: 14, marginTop: 6 },
  heroCard: { backgroundColor: colors.forest, borderRadius: 26, marginTop: 26, padding: 24 },
  cardKicker: { color: colors.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  cardTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 8 },
  darkBody: { color: '#D6E0DA', fontSize: 14, lineHeight: 22, marginTop: 8 },
  darkInput: { backgroundColor: '#14362A', borderColor: '#34584A', borderRadius: 12, borderWidth: 1, color: '#FFFFFF', marginTop: 14, paddingHorizontal: 14, paddingVertical: 13 },
  description: { minHeight: 72, textAlignVertical: 'top' },
  button: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 12, marginTop: 16, padding: 14 },
  buttonText: { color: colors.forest, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  error: { color: '#FFB4A8', fontSize: 13, marginTop: 10 },
  syncCard: { backgroundColor: '#E7F0D0', borderRadius: 18, marginTop: 14, padding: 20 },
  inviteCard: { backgroundColor: colors.card, borderRadius: 18, marginTop: 14, padding: 20 },
  inviteRow: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 12 },
  lightInput: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.forest, flex: 1, minHeight: 48, paddingHorizontal: 12 },
  smallButton: { backgroundColor: colors.forest, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 15 },
  smallButtonText: { color: '#FFFFFF', fontWeight: '800' },
  createInvite: { color: colors.forest, fontSize: 13, fontWeight: '800', marginTop: 16 },
  inviteToken: { backgroundColor: colors.background, borderRadius: 9, color: colors.muted, fontSize: 10, marginTop: 10, padding: 10 },
  link: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 12 },
  section: { color: colors.forest, fontSize: 19, fontWeight: '800', marginBottom: 12, marginTop: 28 },
  emptyCard: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 18, borderWidth: 1, padding: 20 },
  communityCard: { backgroundColor: colors.card, borderRadius: 18, marginBottom: 12, padding: 20 },
  visibility: { color: colors.moss, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  communityName: { color: colors.forest, fontSize: 20, fontWeight: '800', marginTop: 6 },
  noteTitle: { color: colors.forest, fontSize: 17, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  board: { backgroundColor: colors.card, borderRadius: 20, overflow: 'hidden', paddingHorizontal: 18 },
  leaderRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', paddingVertical: 16 },
  rank: { color: colors.moss, fontSize: 18, fontWeight: '900', width: 30 },
  leaderCopy: { flex: 1 },
  leaderName: { color: colors.forest, fontSize: 15, fontWeight: '800' },
  leaderHandle: { color: colors.muted, fontSize: 11, marginTop: 2 },
  steps: { color: colors.forest, fontSize: 15, fontWeight: '900' },
});
