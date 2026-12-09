import { Link, useFocusEffect } from 'expo-router';
import { Compass, Plus, UsersRound } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { Avatar, PageHeader, SectionTitle, StatePanel } from '../../src/components/ui';
import { getProfile, listUserCommunities, type LocalCommunity } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import { SharingPanel } from '../../src/components/social';
import { useActivity } from '../../src/data/useActivity';
import { colors } from '../../src/theme';

type Community = { id: string; name: string; description: string; visibility?: string; role?: string; member_count: number; joined?: number };
export default function CommunityRoute() {
  const activity = useActivity();
  const [local, setLocal] = useState<LocalCommunity[]>([]);
  const [memberships, setMemberships] = useState<Community[]>([]);
  const [discover, setDiscover] = useState<Community[]>([]);
  const [account, setAccount] = useState<SharedUser | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const subject = await getOrCreateLocalSubjectId(); const profile = await getProfile(subject);
      setLocal(profile ? await listUserCommunities(profile.id) : []);
      const user = await getSharedUser(); setAccount(user);
      if (user) {
        const [joined, publicGroups] = await Promise.all([
          apiRequest<{ communities: Community[] }>('/v1/communities'),
          apiRequest<{ communities: Community[] }>('/v1/community-discovery'),
        ]);
        setMemberships(joined.communities); setDiscover(publicGroups.communities.filter(group => !group.joined));
      } else { setMemberships([]); setDiscover([]); }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Communities could not be refreshed.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const cards = account ? memberships : local;
  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
      <PageHeader eyebrow="WALK WITH YOUR PEOPLE" title="Community" intro="Find a steady walking rhythm with people who keep you moving." />
      <View style={styles.actions}>
        <Link href="/community/create" asChild><Pressable accessibilityRole="button" style={styles.primaryAction}><View style={styles.actionIcon}><Plus color={colors.forest} size={17}/></View><View style={styles.actionCopy}><Text style={styles.actionTitle}>Create a community</Text><Text style={styles.actionBody}>Start a private circle or open group</Text></View></Pressable></Link>
        <Link href="/community/join" asChild><Pressable accessibilityRole="button" style={styles.secondaryAction}><Text style={styles.secondaryText}>Join with an invitation</Text></Pressable></Link>
      </View>

      {account ? <SharingPanel activity={activity} /> : null}

      {error ? <StatePanel title="Couldn’t update communities" body={error} /> : null}
      <SectionTitle>My communities</SectionTitle>
      {loading && cards.length === 0 ? <StatePanel title="Loading your communities" body="Your memberships will appear here." /> : cards.length === 0 ? <StatePanel title="Your people are one step away" body={account ? 'Join a public group below, or use an invitation from someone you know.' : 'Create a private circle on this phone, or sign in to discover and invite other Walkers.'} /> : cards.map(item => {
        const community = account ? item as Community : item as unknown as LocalCommunity;
        const count = 'member_count' in community ? community.member_count : community.memberCount;
        return <Link key={community.id} href={{ pathname: '/community/[id]', params: { id: community.id } }} asChild><Pressable accessibilityRole="button" style={styles.communityRow}><Avatar name={community.name} size={43}/><View style={styles.communityCopy}><Text style={styles.communityName}>{community.name}</Text><Text style={styles.communityMeta}>{count} {count === 1 ? 'member' : 'members'} · {account ? 'shared' : 'on this phone'}</Text></View><Text style={styles.chevron}>›</Text></Pressable></Link>;
      })}

      {account ? <><SectionTitle aside={<Compass color={colors.moss} size={17}/>}>Discover</SectionTitle>{discover.length ? discover.map(item => <Link key={item.id} href={{ pathname: '/community/[id]', params: { id: item.id } }} asChild><Pressable accessibilityRole="button" style={styles.discoverCard}><View style={styles.discoverTop}><Text style={styles.communityName}>{item.name}</Text><Text style={styles.publicTag}>PUBLIC</Text></View><Text style={styles.description}>{item.description || 'A community for Walk members.'}</Text><Text style={styles.communityMeta}>{item.member_count} {item.member_count === 1 ? 'member' : 'members'}</Text></Pressable></Link>) : <StatePanel title="No open groups nearby yet" body="Public communities will appear here when they are available." />}</> : <View style={styles.privateNote}><UsersRound color={colors.forest} size={20}/><Text style={styles.privateTitle}>Private by default</Text><Text style={styles.privateBody}>Your activity and profile stay on this phone unless you choose a shared account. Wallets are optional.</Text><Link href="/auth" style={styles.signIn}>Sign in for shared communities</Link></View>}
      <Text style={styles.note}>Community rankings show activity accepted by Walk’s device verification. We never fill the board with sample people.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 36 }, actions: { gap: 8 }, primaryAction: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 17, flexDirection: 'row', gap: 12, padding: 15 }, actionIcon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 12, height: 35, justifyContent: 'center', width: 35 }, actionCopy: { flex: 1 }, actionTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' }, actionBody: { color: '#D6E0DA', fontSize: 11, marginTop: 3 }, secondaryAction: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 15, borderWidth: 1, justifyContent: 'center', minHeight: 47 }, secondaryText: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  communityRow: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, flexDirection: 'row', marginBottom: 8, padding: 13 }, communityCopy: { flex: 1, marginLeft: 12 }, communityName: { color: colors.ink, fontSize: 15, fontWeight: '900' }, communityMeta: { color: colors.muted, fontSize: 11, marginTop: 4 }, chevron: { color: colors.moss, fontSize: 27, paddingHorizontal: 4 }, discoverCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginBottom: 8, padding: 15 }, discoverTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, publicTag: { color: colors.moss, fontSize: 9, fontWeight: '900', letterSpacing: 1 }, description: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 6 }, privateNote: { alignItems: 'flex-start', backgroundColor: '#E8F0D6', borderRadius: 17, marginTop: 20, padding: 17 }, privateTitle: { color: colors.forest, fontSize: 15, fontWeight: '900', marginTop: 10 }, privateBody: { color: colors.forestSoft, fontSize: 12, lineHeight: 18, marginTop: 5 }, signIn: { color: colors.forest, fontSize: 12, fontWeight: '900', marginTop: 12 }, note: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 22 },
});
