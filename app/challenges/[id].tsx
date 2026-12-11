import { ActivityAccessNotice } from '../../src/components/healthAccess';
import { router, useLocalSearchParams } from 'expo-router';
import { emitDataChanged, useRefreshOn } from '../../src/data/refresh';
import { ArrowLeft, CalendarDays, Footprints, Users } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, apiRequest } from '../../src/api/client';
import { ActionButton, Avatar, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { joinLocalChallenge, type LocalChallenge } from '../../src/data/database';
import { FREE_CHALLENGES, type FreeChallengeStatus } from '../../src/domain';
import { loadLocalChallengeViews } from '../../src/data/localChallenges';
import { ActivityProgress, type MyActivity } from '../../src/components/activity-progress';
import { countReviewableSteps, submitChallengeActivityForTestnetReview } from '../../src/health/testnet-demo-evidence';
import { colors } from '../../src/theme';

type Challenge = {
  id: string; title: string; description: string; target_steps: number; reward_per_user?: string; reward_slots?: { total: number; remaining: number; explicit?: boolean }; claim_deadline?: string | null; allocation?: { policy: 'guaranteed-places' | 'first-valid-claim'; note: string; places?: { total: number; taken: number; available: number }; maxPerParticipantShannons?: string; yours?: { reservedShannons: string; claimedShannons: string; releasedShannons: string; remainingShannons: string } | null; closed?: boolean }; reward_model?: string; max_reward_per_person?: string; my_review?: { state: string; submittedAt: string; dueAt: string; decidedAt: string | null; resolvedByEscalation: boolean; claimUntil: string | null; reviewerRequest: string | null } | null; milestones?: { totals?: { maxPerPersonShannons: string; earnedShannons?: string; claimedShannons?: string; claimableShannons?: string; stillPossibleShannons?: string; next?: { title: string; targetSteps: number; remainingSteps: number } | null }; mode: 'cumulative' | 'highest'; maxRewarded: number | null; rewardedSoFar: number; items: { index: number; title: string; targetSteps: number; rewardShannons: string; reached: boolean | null; claimed: boolean }[] } | null;
  visibility?: 'public' | 'unlisted' | 'development'; budget_shannons?: string; reserved_shannons?: string; paid_shannons?: string;
  funding_status?: string; status?: string; phase?: string; sponsor_name?: string;
  lifecycle?: Lifecycle; cover?: string; reward_pool?: RewardPool; reward_summary?: RewardSummary; updates?: { summary: string; at: string }[];
  participant_count?: number; joined?: number; claimed?: number; can_manage_funding?: boolean;
  starts_on?: string; ends_on?: string; verified_steps?: number; my_activity?: MyActivity | null; joined_at?: string | null; funding_invoice?: string;
  activity_policy?: 'testnet-demo-human-review'; activity_review_status?: 'not-submitted' | 'pending' | 'approved' | 'rejected' | null;
};
import { campaignShareData, type Lifecycle, type RewardPool, type RewardSummary } from '../../src/components/campaign';
import { CoverArt } from '../../src/components/cover';
import { EventSummary } from '../../src/components/event-summary';
import { GuestCampaign, type PublicCampaign } from '../../src/components/guest-campaign';
import { clearCampaignIntent, peekCampaignIntent } from '../../src/data/campaignIntent';
import { track } from '../../src/data/analytics';
import { ShareSheet, type ShareCardData } from '../../src/components/share-card';
function poolIsExhausted(challenge: Challenge) {
  try {
    if (challenge.budget_shannons == null || !challenge.reward_per_user) return false;
    return BigInt(challenge.budget_shannons) - BigInt(challenge.reserved_shannons ?? '0') - BigInt(challenge.paid_shannons ?? '0') < BigInt(challenge.reward_per_user);
  } catch { return false; }
}

type Eligibility = { eligible: boolean; funded: boolean; joined: boolean; verifiedSteps: number; targetSteps: number; claimStatus: string | null; reason: string | null };
type Participant = { display_name: string; handle: string; joined_at: string; verified_steps: number; rank: number };
type DemoReview = { id: string; displayName: string; handle: string; totalSteps: number; status: 'pending' | 'approved' | 'rejected'; summary: { localDate: string; dataOrigin: string; recordingMethod: string; recordCount: number; steps: number; windowStart: string; windowEnd: string }[] };

export default function ChallengeDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Challenge | null>(null);
  const [local, setLocal] = useState<LocalChallenge | null>(null);
  const [localStatus, setLocalStatus] = useState<FreeChallengeStatus | null>(null);
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [demoReviews, setDemoReviews] = useState<DemoReview[]>([]);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [guest, setGuest] = useState<PublicCampaign | null>(null);
  const [achv, setAchv] = useState<ShareCardData | null>(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError('');
    try {
      const view = (await loadLocalChallengeViews()).find(item => item.challenge.id === id) ?? null;
      const localChallenge = view?.challenge ?? null;
      setLocal(localChallenge); setLocalStatus(view?.status ?? null);
      if (localChallenge) {
        setDetail(null); setEligibility(null);
        setParticipants([]);
        setDemoReviews([]);
        setProgress(view?.status?.value ?? 0);
      } else {
        let response: { challenge: Challenge };
        try { response = await apiRequest<{ challenge: Challenge }>(`/v1/challenges/${id}`); }
        catch (authError) {
          // Not signed in (or the session ended): anyone may still look at a public campaign. Joining is what asks for an account.
          if ((authError as { status?: number }).status !== 401) throw authError;
          const pub = await apiRequest<{ campaign: PublicCampaign }>(`/v1/public/campaigns/${id}`);
          setDetail(null); setGuest(pub.campaign); track('guest_campaign_viewed'); return;
        }
        setGuest(null);
        if ((await peekCampaignIntent()) === id) { track('campaign_intent_restored'); await clearCampaignIntent(); }
        setDetail(response.challenge); setProgress(response.challenge.verified_steps ?? 0);
        const reviewsPromise = response.challenge.activity_policy
          ? apiRequest<{ reviews: DemoReview[] }>(`/v1/testnet-demo/challenges/${id}/reviews`).catch(() => ({ reviews: [] as DemoReview[] }))
          : Promise.resolve({ reviews: [] as DemoReview[] });
        if (response.challenge.joined) {
          const [state, participantList, reviewList] = await Promise.all([
            apiRequest<Eligibility>(`/v1/challenges/${id}/eligibility`),
            apiRequest<{ participants: Participant[] }>(`/v1/challenges/${id}/participants`),
            reviewsPromise,
          ]);
          setEligibility(state); setParticipants(participantList.participants); setDemoReviews(reviewList.reviews);
        } else if (response.challenge.can_manage_funding) {
          const [participantList, reviewList] = await Promise.all([
            apiRequest<{ participants: Participant[] }>(`/v1/challenges/${id}/participants`),
            reviewsPromise,
          ]);
          setEligibility(null); setParticipants(participantList.participants); setDemoReviews(reviewList.reviews);
        } else { setEligibility(null); setParticipants([]); setDemoReviews([]); }
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Challenge details could not be loaded.'); }
    finally { setLoading(false); }
  }, [id]);
  useRefreshOn(refresh, { topics: ['challenges', 'claims'] });

  async function join() {
    if (!id) return;
    try { setBusy(true); setError(''); if (local) await joinLocalChallenge(local.id); else await apiRequest(`/v1/challenges/${id}/join`, { method: 'POST', body: '{}' }); emitDataChanged('challenges', 'community'); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not join this challenge.'); }
    finally { setBusy(false); }
  }
  async function claimMilestones() {
    if (!id) return;
    try { setBusy(true); setError(''); const result = await apiRequest<{ amountShannons: string; milestonesClaimed: number }>(`/v1/wallet/claim-milestones/${id}`, { method: 'POST', body: '{}' }); setNotice(`${result.milestonesClaimed} milestone${result.milestonesClaimed === 1 ? '' : 's'} credited to your Walk Wallet: ${formatCkb(result.amountShannons)} CKB (testnet).`); emitDataChanged('wallet', 'claims', 'challenges'); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not claim milestones.'); }
    finally { setBusy(false); }
  }
  async function verifyFunding() {
    if (!id) return;
    try { setBusy(true); setError(''); await apiRequest(`/v1/challenges/${id}/verify-funding`, { method: 'POST', body: '{}' }); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not check funding.'); }
    finally { setBusy(false); }
  }
  async function submitDemoActivity() {
    if (!detail?.starts_on || !detail.ends_on) return;
    try {
      setBusy(true); setError('');
      const submitted = await submitChallengeActivityForTestnetReview(detail.id, detail.starts_on, detail.ends_on, detail.joined_at ?? null);
      const timing = submitted.serverExcluded && (submitted.serverExcluded.beforeJoin || submitted.serverExcluded.afterWindow) ? ` ${submitted.serverExcluded.beforeJoin ? `${submitted.serverExcluded.beforeJoin} earlier than your join time` : ''}${submitted.serverExcluded.beforeJoin && submitted.serverExcluded.afterWindow ? ' and ' : ''}${submitted.serverExcluded.afterWindow ? `${submitted.serverExcluded.afterWindow} after the time window` : ''} did not count.` : '';
      const sharedNote = (submitted.excludedCount ? `Shared ${submitted.totalSteps.toLocaleString()} recorded steps from ${submitted.sourceUsed}. ${submitted.excludedCount} unclear Health Connect ${submitted.excludedCount === 1 ? 'entry was' : 'entries were'} left out (manual, overlapping or spanning midnight), so they do not count.` : `Shared ${submitted.totalSteps.toLocaleString()} recorded steps from ${submitted.sourceUsed} for review.`);
      setNotice(sharedNote + timing);
      emitDataChanged('challenges');
      await refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not prepare activity for review.'); }
    finally { setBusy(false); }
  }
  function confirmShareActivity() {
    Alert.alert('Share activity for test review?',
      'Walk will send the source app, time ranges and step counts of your Health Connect step entries for this challenge’s dates to the Walk service so the sponsor can review them. Record IDs are hashed on the server. Nothing is sent unless you choose Share.',
      [{ text: 'Not now', style: 'cancel' }, { text: 'Share', onPress: () => { void submitDemoActivity(); } }]);
  }
  async function shareCampaign() { if (detail) await Share.share({ message: `Join "${detail.title}" on Walk, a sponsored walking challenge (test network, no real money): ${API_URL}/c/${detail.id}`, title: 'Walk challenge' }); }
  async function shareInvoice() { if (detail?.funding_invoice) await Share.share({ message: detail.funding_invoice, title: 'Walk challenge funding invoice' }); }

  const [recorded, setRecorded] = useState<number | null>(null);
  const joinedAtMs = detail?.joined_at ? Date.parse(detail.joined_at) : null;
  useEffect(() => {
    if (!joinedAtMs) return;
    let live = true;
    if (detail?.starts_on && detail.ends_on) countReviewableSteps(detail.starts_on, detail.ends_on, detail.joined_at ?? null).then(steps => { if (live) setRecorded(steps); }).catch(() => undefined);
    return () => { live = false; };
  }, [joinedAtMs, detail?.starts_on, detail?.ends_on, detail?.joined_at, detail?.my_activity?.submissions]);
  const challenge = detail ?? local;
  if (guest && !detail && !local) return <GuestCampaign card={guest} />;
  if (loading && !challenge) return <SafeAreaView edges={['top']} style={styles.screen}><View style={styles.content}><Back onPress={() => router.back()} /><StatePanel title="Opening challenge" body="Loading its rules and verified progress…" /></View></SafeAreaView>;
  if (!challenge) { const missing = /not found/i.test(error); return <SafeAreaView edges={['top']} style={styles.screen}><View style={styles.content}><Back onPress={() => router.back()} /><StatePanel title={missing ? 'We could not find this campaign' : 'Challenge unavailable'} body={missing ? 'The link may be mistyped, or the campaign was cancelled or removed. You can browse the challenges that are open now.' : (error || 'This challenge could not be found.')} action={missing ? <ActionButton label="Browse challenges" onPress={() => router.replace('/(tabs)/challenges')} /> : <ActionButton label="Try again" onPress={refresh} />} /></View></SafeAreaView>; }

  const localTemplate = local ? FREE_CHALLENGES.find(item => item.id === local.id) : undefined;
  const target = detail?.target_steps ?? local!.targetSteps;
  const value = detail ? (detail.verified_steps ?? progress) : progress;
  const stepTarget = !local && detail?.milestones?.items?.length ? (detail.milestones.items.find(m => !m.reached)?.targetSteps ?? detail.milestones.items[detail.milestones.items.length - 1].targetSteps) : target;
  const percent = Math.min(value / Math.max(stepTarget, 1), 1);
  const isLocal = Boolean(local);
  const joined = detail ? Boolean(detail.joined) : Boolean(local?.joinedAt);
  const phase = detail?.phase ?? (localStatus ? (localStatus.state === 'active' ? 'active' : 'completed') : 'upcoming');
  const funded = detail?.funding_status === 'confirmed';
  const canVerifyFunding = Boolean(detail?.can_manage_funding && detail.funding_status !== 'confirmed');
  const demoParticipant = Boolean(detail?.activity_policy && joined);
  const demoReviewer = Boolean(detail?.activity_policy && detail.can_manage_funding);
  const demoStatus = detail?.activity_review_status ?? 'not-submitted';
  const canSubmitDemoActivity = demoParticipant && (detail?.my_activity ? detail.my_activity.canSubmitMore : !['pending', 'approved'].includes(demoStatus));
  const hostedId = detail?.id ?? String(id);
  const hostedTitle = detail?.title ?? challenge.title;
  const life = detail?.lifecycle;
  const phaseLabel = isLocal ? (localStatus?.state === 'completed' ? 'COMPLETED' : localStatus?.state === 'expired' ? 'NOT COMPLETED' : joined ? 'IN PROGRESS' : 'READY TO JOIN') : life ? life.label.toUpperCase() : phase === 'active' ? 'IN PROGRESS' : phase === 'upcoming' ? (funded === false && detail ? 'FUNDING IN PROGRESS' : 'COMING UP') : phase.toUpperCase();
  const organizer = life?.role === 'organizer';

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <Back onPress={() => router.back()} />
      <ActivityAccessNotice />
      <View style={styles.hero}>
        <View style={styles.heroTop}>{detail ? <CoverArt cover={detail.cover} size={44} /> : null}<StatusPill label={phaseLabel} tone={life ? (life.state === 'open' ? 'success' : ['upcoming', 'awaiting_funding', 'full'].includes(life.state) ? 'warning' : 'neutral') : phase === 'active' || (isLocal && joined) ? 'success' : phase === 'upcoming' || phase === 'funding' ? 'warning' : 'neutral'} />{detail?.sponsor_name ? <Text style={styles.byline}>with {detail.sponsor_name}</Text> : <Text style={styles.byline}>a free Walk challenge</Text>}</View>
        <Text style={styles.title}>{challenge.title}</Text>{detail?.visibility === 'development' ? <Text style={[styles.description, { color: colors.lime, fontWeight: '800' }]}>DEVELOPMENT TEST CAMPAIGN · created for testing Walk, not an open public campaign</Text> : detail?.visibility === 'unlisted' ? <Text style={[styles.description, { color: colors.lime, fontWeight: '800' }]}>Unlisted · only people with the link can find it</Text> : null}<Text style={styles.description}>{challenge.description}</Text>
        {detail && !funded ? <View style={styles.heroMeta}><View style={styles.heroMetaItem}><Users color={colors.lime} size={16}/><Text style={styles.heroMetaText}>{detail.participant_count ?? 0} participants</Text></View><View style={styles.heroMetaItem}><CalendarDays color={colors.lime} size={16}/><Text style={styles.heroMetaText}>{detail.starts_on ? formatDate(detail.starts_on) : 'Dates pending'} — {detail.ends_on ? formatDate(detail.ends_on) : ''}</Text></View></View> : local ? <View style={styles.heroMeta}><View style={styles.heroMetaItem}><CalendarDays color={colors.lime} size={16}/><Text style={styles.heroMetaText}>{local.durationDays} days · on this phone</Text></View></View> : null}
      </View>

      {!isLocal && detail && funded ? <EventSummary detail={detail} joined={joined} organizer={organizer} /> : null}
      {!isLocal && detail ? <View style={styles.actions}>{!isLocal && detail && !joined && !organizer && life?.canJoin ? <ActionButton busy={busy} label="Join challenge" onPress={join} /> : null}
        {!isLocal && detail && !joined && !organizer && !life && detail.phase === 'active' ? <ActionButton busy={busy} label="Join challenge" onPress={join} /> : null}
        {!isLocal && organizer ? <ActionButton label="Manage campaign" onPress={() => router.push({ pathname: '/campaign-manage', params: { id: hostedId } })} /> : null}
        {!isLocal && detail && detail.funding_status === 'confirmed' ? <><ActionButton label="Share image" tone="light" onPress={() => setShareOpen(true)} /><ActionButton label="Share link" tone="light" onPress={() => void shareCampaign()} /></> : null}</View> : null}

      {!isLocal && detail?.milestones ? <View style={styles.pool}><Text style={styles.poolTitle}>Milestone rewards</Text>
        <Text style={styles.poolNote}>{detail.milestones.mode === 'cumulative' ? 'Each milestone you reach pays its own reward, once.' : 'Only the highest milestone you reach is paid, once the campaign ends or you reach the top one.'} {detail.milestones.maxRewarded ? `${detail.milestones.rewardedSoFar} of ${detail.milestones.maxRewarded} participants rewarded so far.` : ''}</Text>
        {detail.milestones.totals ? <View style={{ marginTop: 8 }}>
          <Text style={styles.poolAmount}>{formatCkb(detail.milestones.totals.maxPerPersonShannons)} CKB <Text style={styles.poolSub}>{detail.milestones.mode === 'cumulative' ? (organizer ? 'most each person can earn (all milestones added together)' : 'most you can earn (all milestones added together)') : (organizer ? 'most each person can earn (the top milestone)' : 'most you can earn (the top milestone)')}</Text></Text>
          {joined && detail.milestones.totals.earnedShannons !== undefined ? <Text style={styles.poolNote}>Reached so far {formatCkb(detail.milestones.totals.earnedShannons)} CKB · ready to claim {formatCkb(detail.milestones.totals.claimableShannons ?? '0')} CKB · already claimed {formatCkb(detail.milestones.totals.claimedShannons ?? '0')} CKB · still possible {formatCkb(detail.milestones.totals.stillPossibleShannons ?? '0')} CKB.{detail.milestones.totals.next ? ` Next: ${detail.milestones.totals.next.title}, ${detail.milestones.totals.next.remainingSteps.toLocaleString()} more steps.` : ' You have reached every milestone.'}</Text> : null}
        </View> : null}
        {detail.milestones.items.map(m => <View key={m.index} style={{ marginTop: 8 }}><Text style={styles.poolSub}>{m.title}: {m.targetSteps.toLocaleString()} steps · {formatCkb(m.rewardShannons)} CKB · {m.claimed ? 'Claimed' : m.reached ? 'Reached, ready to claim' : 'Not reached yet'}</Text></View>)}
        {joined && detail.milestones.items.some(m => m.reached) ? <View style={{ marginTop: 10 }}><ActionButton label="Share my milestone" tone="light" onPress={() => { const reached = detail.milestones!.items.filter(m => m.reached); const top = reached[reached.length - 1]; setAchv({ kind: 'done', variant: 'milestone', eyebrow: 'Milestone reached', title: detail.title, big: top.targetSteps.toLocaleString(), unit: 'steps', line: `${reached.length} of ${detail.milestones!.items.length} milestones`, reward: top.claimed ? 'Reward claimed' : undefined }); }} /></View> : null}
        {joined && detail.milestones.items.some(m => m.reached && !m.claimed) ? <View style={{ marginTop: 12 }}><ActionButton busy={busy} label="Claim reached milestones to Walk Wallet" onPress={claimMilestones} tone="lime" /></View> : null}
        <Text style={styles.poolNote}>Rewards show as earned only after your activity is verified. Credits are internal Walk Wallet entries on the testnet.</Text></View> : null}

      {!organizer ? <>
      <SectionTitle>Progress</SectionTitle>
      <View style={styles.progressCard}><View style={styles.progressTop}><View style={styles.progressIcon}><Footprints color={colors.forest} size={17}/></View><Text style={styles.progressCaption}>{isLocal ? (localStatus?.unit === 'days' ? 'DAYS AT YOUR GOAL, IN A ROW' : 'STEPS RECORDED ON THIS PHONE') : (detail?.milestones ? 'STEPS THAT COUNT · NEXT MILESTONE' : 'STEPS THAT COUNT TOWARD REWARDS')}</Text></View><Text style={styles.progressValue}>{value.toLocaleString()} <Text style={styles.progressTarget}>/ {stepTarget.toLocaleString()} {isLocal && localStatus?.unit === 'days' ? 'days' : 'steps'}</Text></Text><View style={styles.track}><View style={[styles.fill, { width: `${Math.round(percent * 100)}%` }]} /></View><Text style={styles.helper}>{isLocal ? (localStatus ? `Joined ${shortDay(localStatus.joinedOn)} · ${localStatus.state === 'completed' ? `completed${localStatus.completedOn ? ' ' + shortDay(localStatus.completedOn) : ''}` : localStatus.state === 'expired' ? `ended ${shortDay(localStatus.endsOn)} without reaching the target` : `ends ${shortDay(localStatus.endsOn)} · ${localStatus.daysLeft} day${localStatus.daysLeft === 1 ? '' : 's'} left · ${localStatus.remaining.toLocaleString()} ${localStatus.unit} to go`}. Steps come from Health Connect on this phone and the whole day you joined counts. Free challenges never create reward eligibility.` : 'Join to start. Steps recorded on this phone count from the day you join, including that whole day. Free challenges never create reward eligibility.') : eligibility?.reason || (joined ? 'Verified Health Connect activity counts for this challenge.' : 'Join this challenge to begin tracking eligible progress.')}</Text></View>

      {!isLocal && joined && detail ? <ActivityProgress activity={detail.my_activity ?? { countedSteps: Number(detail.verified_steps ?? 0), submissions: 0, pendingSteps: 0, pendingCount: 0, approvedSteps: 0, approvedCount: 0, rejectedSteps: 0, rejectedCount: 0, lastSubmittedAt: null, canSubmitMore: true }} phoneNew={recorded === null || !detail.my_activity ? null : Math.max(0, recorded - (detail.my_activity ? detail.my_activity.pendingSteps + detail.my_activity.approvedSteps : 0))} target={target} milestones={detail.milestones?.items} cumulative={detail.milestones ? detail.milestones.mode === 'cumulative' : undefined} /> : null}
      {!isLocal && joined && demoParticipant && canSubmitDemoActivity ? <ActionButton busy={busy} label={(detail?.my_activity?.approvedCount ?? 0) + (detail?.my_activity?.pendingCount ?? 0) > 0 ? 'Submit new activity' : 'Submit activity'} onPress={confirmShareActivity} /> : null}
      {!isLocal && joined && demoParticipant && demoStatus === 'pending' && !canSubmitDemoActivity ? <Text style={styles.poolNote}>Your submitted activity is waiting for the sponsor. You can submit more once it has been reviewed.</Text> : null}
      </> : null}
      {organizer && detail ? <View style={styles.pool}><Text style={styles.poolTitle}>Your campaign at a glance</Text>
        <Text style={styles.poolNote}>{`${detail.participant_count ?? 0} ${detail.participant_count === 1 ? 'person has' : 'people have'} joined${detail.reward_pool?.known && detail.reward_pool.places ? ', ' + (detail.reward_pool.placesLeft ?? 0) + ' of ' + detail.reward_pool.places + ' places left' : ''}. Funded: ${formatCkb(detail.budget_shannons ?? '0')} CKB. Reserved for participants: ${formatCkb(detail.reserved_shannons ?? '0')} CKB. Paid out so far: ${formatCkb(detail.paid_shannons ?? '0')} CKB.`}</Text>
        {demoReviewer ? <Text style={styles.poolNote}>{demoReviews.filter(item => item.status === 'pending').length} activity {demoReviews.filter(item => item.status === 'pending').length === 1 ? 'submission is' : 'submissions are'} waiting for your review.</Text> : null}
      </View> : null}

      <SectionTitle>What to know</SectionTitle>
      <View style={styles.rules}><Rule label="Your goal" value={`${target.toLocaleString()} ${isLocal ? (localTemplate?.unit ?? 'steps') + ' (tracked on this phone)' : 'reward-eligible steps'}`} /><Rule label="Time window" value={detail?.starts_on && detail.ends_on ? `${formatDate(detail.starts_on)} to ${formatDate(detail.ends_on)}` : localStatus ? `${shortDay(localStatus.joinedOn)} to ${shortDay(localStatus.endsOn)} (${local?.durationDays} calendar days, including the day you joined)` : `${local?.durationDays} calendar days from the day you join, including that day`} /><Rule label="People walking" value={detail ? `${detail.participant_count ?? 0}` : 'Just you'} />{detail ? <Rule label="Total rewards to win" value={`${formatCkb(detail.reward_pool?.known && detail.reward_pool.poolShannons ? detail.reward_pool.poolShannons : (detail.budget_shannons ?? '0'))} CKB total`} /> : <Rule label="Cost" value="Free" />}</View>

      {!isLocal && detail?.funding_status === 'confirmed' && poolIsExhausted(detail) ? <View style={styles.pool}><Text style={styles.poolTitle}>Reward pool fully claimed</Text><Text style={styles.poolAmount}>{formatCkb(detail.paid_shannons ?? '0')} CKB <Text style={styles.poolSub}>paid out</Text></Text><Text style={styles.poolNote}>Every testnet reward in this challenge has been claimed. You can keep walking for fun, but no further rewards are available.</Text></View> : null}
      {!isLocal && !detail?.milestones && detail?.funding_status === 'confirmed' && !poolIsExhausted(detail) ? <View style={styles.pool}><Text style={styles.poolTitle}>Sponsor reward</Text><Text style={styles.poolAmount}>{formatCkb(detail.reward_per_user ?? '0')} CKB <Text style={styles.poolSub}>per eligible finisher</Text></Text>{detail.allocation?.policy === 'guaranteed-places' && detail.allocation.places ? <View>
          <Text style={styles.poolNote}>Guaranteed reward places: {detail.allocation.places.available} of {detail.allocation.places.total} still open to join.{detail.allocation.maxPerParticipantShannons ? ` Most you can earn: ${formatCkb(detail.allocation.maxPerParticipantShannons)} CKB.` : ''} Joining reserves your reward, so nobody can take it by claiming faster. When all places are taken, joining closes.</Text>
          {detail.allocation.yours ? <Text style={styles.poolNote}>Your reserved reward: {formatCkb(detail.allocation.yours.reservedShannons)} CKB · claimed {formatCkb(detail.allocation.yours.claimedShannons)} CKB · still possible {formatCkb(detail.allocation.yours.remainingShannons)} CKB{detail.claim_deadline ? ` · claim by ${detail.claim_deadline}` : ''}.</Text> : null}
        </View> : detail.reward_slots ? <Text style={styles.poolNote}>Older campaign: reward goes to the first valid claims until the pool is used up ({detail.reward_slots.remaining} of {detail.reward_slots.total} rewards unpaid). Finishing does not guarantee a reward once the pool is gone.</Text> : null}<Text style={styles.poolNote}>The pool is held against the sponsor’s confirmed funding. Rewards are only available after the activity and eligibility checks pass.</Text></View> : null}
      {demoParticipant ? <View style={styles.demoPanel}><Text style={styles.demoTitle}>Testnet demonstration · human review</Text><Text style={styles.demoCopy}>Walk reads recorded step entries from Health Connect. Manual and unknown entries, reused records, overlapping time ranges, entries spanning midnight and implausible rates are left out and never counted. A separate sponsor account reviews this evidence remotely: it sees your totals, sources, times and the checks Walk ran, never your location or other health data. This review is only for the listed testnet challenge; it is not device attestation or proof of movement. Production rewards remain locked.</Text><Text style={styles.demoCopy}>Why this can differ from Today: Today shows every step Health Connect reports. Reward-eligible steps count one step source only (your phone’s own sensor first), only inside the challenge dates, with overlapping, manual or midnight-spanning entries left out, and only after the sponsor approves. Your Today total is never changed.</Text>{demoStatus === 'pending' ? <Text style={styles.demoStatus}>Your activity is waiting for the sponsor’s review.</Text> : demoStatus === 'approved' ? <Text style={styles.demoStatus}>Your approved activity is counted in your progress. Walked more? Use Submit new activity near your progress.</Text> : demoStatus === 'rejected' ? <Text style={styles.demoStatus}>This activity was not approved. Sync new recorded activity and try again.</Text> : null}{canSubmitDemoActivity ? <ActionButton busy={busy} label="Submit new activity" onPress={confirmShareActivity} tone="light" /> : null}{notice ? <Text style={styles.demoStatus}>{notice}</Text> : null}{error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}</View> : null}
      {demoReviewer ? <><SectionTitle>Testnet activity review</SectionTitle>{demoReviews.filter(item => item.status === 'pending').length ? demoReviews.filter(item => item.status === 'pending').map(review => <View key={review.id} style={styles.reviewCard}><Text style={styles.reviewName}>{review.displayName} · @{review.handle}</Text><Text style={styles.reviewSteps}>{review.totalSteps.toLocaleString()} recorded steps</Text>{review.summary.map((item, index) => <Text key={`${item.localDate}-${index}`} style={styles.reviewSource}>{formatDate(item.localDate)} · {item.steps.toLocaleString()} steps · {item.dataOrigin} · {item.recordingMethod} · {item.recordCount} records · {formatTime(item.windowStart)}–{formatTime(item.windowEnd)}</Text>)}<Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/review/[id]', params: { id: review.id } })} style={[styles.reviewButton, styles.approveButton]}><Text style={styles.approveText}>Open evidence review</Text></Pressable></View>) : <StatePanel title="No activity awaiting review" body="A participant’s evidence appears here after they share recorded Health Connect activity." />}</> : null}
      {!isLocal && joined ? <><SectionTitle>Participants</SectionTitle>{participants.length ? participants.map(person => <View key={person.handle} style={styles.participant}><Text style={styles.participantRank}>{person.rank}</Text><Avatar name={person.display_name} size={36}/><View style={styles.participantCopy}><Text style={styles.participantName}>{person.display_name}</Text><Text style={styles.participantHandle}>@{person.handle}</Text></View><Text style={styles.participantSteps}>{person.verified_steps.toLocaleString()}</Text></View>) : <StatePanel title="You’re the first walker" body="Other participants appear here after they join. No sample profiles are added." />}</> : null}
      {!isLocal && detail && detail.funding_status !== 'confirmed' ? <View style={styles.waitPanel}><Text style={styles.waitTitle}>Waiting for sponsor funding</Text><Text style={styles.waitCopy}>This challenge stays closed until the full reward pool has been received.</Text>{detail.funding_invoice ? <><Text style={styles.invoiceLabel}>Funding invoice</Text><Text selectable style={styles.invoice}>{detail.funding_invoice}</Text><ActionButton label="Share funding invoice" onPress={shareInvoice} tone="light" /></> : null}{canVerifyFunding ? <ActionButton busy={busy} label="Check payment status" onPress={verifyFunding} tone="dark" /> : null}</View> : null}
      {error && !demoParticipant ? <Text style={styles.error}>{error}</Text> : null}
      {isLocal && !joined ? <ActionButton busy={busy} label="Join free challenge" onPress={join} /> : null}
      {!isLocal && detail?.updates?.length ? <View style={styles.pool}><Text style={styles.poolTitle}>Updates from the organizer</Text>{detail.updates.map(u => <Text key={u.at} style={styles.poolNote}>{formatDate(u.at.slice(0, 10))}: {u.summary}</Text>)}</View> : null}
      {!isLocal && joined && detail?.my_review ? <View style={styles.pool}><Text style={styles.poolTitle}>Your activity review</Text>
        <Text style={styles.poolNote}>{({ pending: 'Waiting for the sponsor to review.', overdue: 'The sponsor is past the 72-hour review deadline. The review has been escalated to the host\u2019s administrative reviewer where one is set up; nothing is approved or rejected automatically.', 'requires-clarification': 'The sponsor asked for more information.', approved: 'Approved.', rejected: 'Not approved.', 'resolved-through-escalation': detail.my_review.claimUntil ? 'Approved after escalation.' : 'Decided after escalation.' } as Record<string, string>)[detail.my_review.state] ?? detail.my_review.state}</Text>
        {detail.my_review.reviewerRequest ? <Text style={styles.poolNote}>Reviewer note: {detail.my_review.reviewerRequest}</Text> : null}
        <Text style={styles.poolNote}>Submitted {new Date(detail.my_review.submittedAt).toLocaleString()} · review due {new Date(detail.my_review.dueAt).toLocaleString()}{detail.my_review.decidedAt ? ` · decided ${new Date(detail.my_review.decidedAt).toLocaleString()}` : ''}.</Text>
        {detail.my_review.claimUntil ? <Text style={styles.poolNote}>You can claim until {new Date(detail.my_review.claimUntil).toLocaleString()}. That is the later of the campaign claim deadline and 72 hours after your approval.</Text> : null}
        <Text style={styles.poolNote}>This is a controlled testnet process with an administrator, not an independent dispute service.</Text></View> : null}
      {!isLocal && joined && !detail?.milestones && eligibility?.eligible ? <ActionButton label="Claim your reward" onPress={() => router.push({ pathname: '/claims', params: { challengeId: hostedId, title: hostedTitle } })} tone="lime" /> : null}
      {!isLocal && joined && eligibility && !eligibility.eligible && eligibility.claimStatus ? <ActionButton label="View claim receipt" onPress={() => router.push({ pathname: '/claims', params: { challengeId: hostedId, title: hostedTitle } })} tone="light" /> : null}
      {isLocal && joined && phase === 'completed' ? <View style={styles.success}><Text style={styles.successText}>Challenge complete. Your steps were read from Health Connect on this phone.</Text><ActionButton label="Share my result" tone="light" onPress={() => setAchv({ kind: 'done', variant: 'challenge', eyebrow: 'Challenge completed', title: challenge.title, big: target.toLocaleString(), unit: localStatus?.unit === 'days' ? 'days at goal' : 'steps' })} /></View> : null}
      <ShareSheet visible={Boolean(achv)} data={achv} onClose={() => setAchv(null)} />
    </ScrollView>
    {detail && detail.funding_status === 'confirmed' ? <ShareSheet visible={shareOpen} onClose={() => setShareOpen(false)} data={campaignShareData(detail, `${API_URL}/c/${detail.id}`)} /> : null}
  </SafeAreaView>;
}

function Back({ onPress }: { onPress: () => void }) { return <Pressable accessibilityRole="button" onPress={onPress} style={styles.back}><ArrowLeft color={colors.forest} size={18}/><Text style={styles.backText}>Challenges</Text></Pressable>; }
function Rule({ label, value }: { label: string; value: string }) { return <View style={styles.rule}><Text style={styles.ruleLabel}>{label}</Text><Text style={styles.ruleValue}>{value}</Text></View>; }
function formatDate(value: string) { return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
function formatTime(value: string) { return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function formatCkb(value: string) { return (Number(value) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }); }

const styles = StyleSheet.create({
  actions: { gap: 8, marginTop: 12 },
  recorded: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 10 },
  demoPanel: { backgroundColor: '#EAF0D7', borderRadius: 17, marginTop: 16, padding: 16 }, demoTitle: { color: colors.forest, fontSize: 14, fontWeight: '900' }, demoCopy: { color: colors.forestSoft, fontSize: 11, lineHeight: 17, marginTop: 7, marginBottom: 10 }, demoStatus: { color: colors.forest, fontSize: 12, fontWeight: '800', marginVertical: 8 }, reviewCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginBottom: 9, padding: 14 }, reviewName: { color: colors.ink, fontSize: 13, fontWeight: '900' }, reviewSteps: { color: colors.forest, fontSize: 18, fontWeight: '900', marginTop: 6 }, reviewSource: { color: colors.muted, fontSize: 10, lineHeight: 16, marginTop: 4 }, reviewNotice: { color: '#725A18', fontSize: 10, lineHeight: 15, marginTop: 9 }, reviewButtons: { flexDirection: 'row', gap: 8, marginTop: 11 }, reviewButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 11, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 42, padding: 7 }, approveButton: { backgroundColor: colors.lime, borderColor: colors.lime }, reviewButtonText: { color: colors.forest, fontSize: 11, fontWeight: '800' }, approveText: { color: colors.forest, fontSize: 11, fontWeight: '900' }, reviewDisabled: { opacity: 0.55 },
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 22, paddingTop: 12, paddingBottom: 36 }, back: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7, marginBottom: 17, minHeight: 42, paddingRight: 10 }, backText: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  hero: { backgroundColor: colors.forest, borderRadius: 22, padding: 20 }, heroTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, byline: { color: '#D6E0DA', fontSize: 11, fontWeight: '700' }, title: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', letterSpacing: -0.7, lineHeight: 30, marginTop: 16 }, description: { color: '#DAE4DE', fontSize: 14, lineHeight: 21, marginTop: 8 }, heroMeta: { borderTopColor: '#385E4F', borderTopWidth: 1, gap: 12, marginTop: 17, paddingTop: 14 }, heroMetaItem: { alignItems: 'center', flexDirection: 'row', gap: 8 }, heroMetaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  progressCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 18, borderWidth: 1, padding: 18 }, progressTop: { alignItems: 'center', flexDirection: 'row', gap: 9 }, progressIcon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 12, height: 32, justifyContent: 'center', width: 32 }, progressCaption: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, progressValue: { color: colors.forest, fontSize: 26, fontWeight: '900', marginTop: 14 }, progressTarget: { color: colors.muted, fontSize: 13, fontWeight: '700' }, track: { backgroundColor: '#E7EBE2', borderRadius: 7, height: 8, marginTop: 12, overflow: 'hidden' }, fill: { backgroundColor: colors.moss, borderRadius: 7, height: 8 }, helper: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 11 }, rules: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, paddingHorizontal: 16 }, rule: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 }, ruleLabel: { color: colors.muted, fontSize: 12 }, ruleValue: { color: colors.ink, fontSize: 12, fontWeight: '800', maxWidth: '58%', textAlign: 'right' }, pool: { backgroundColor: '#E8F0D6', borderRadius: 17, marginTop: 16, padding: 17 }, poolTitle: { color: colors.forest, fontSize: 14, fontWeight: '900' }, poolAmount: { color: colors.forest, fontSize: 22, fontWeight: '900', marginTop: 6 }, poolSub: { color: colors.forestSoft, fontSize: 12, fontWeight: '700' }, poolNote: { color: colors.forestSoft, fontSize: 12, lineHeight: 18, marginTop: 5 }, waitPanel: { backgroundColor: '#F5E7BD', borderRadius: 16, gap: 9, marginTop: 14, padding: 15 }, waitTitle: { color: '#624C15', fontSize: 14, fontWeight: '900' }, waitCopy: { color: '#624C15', fontSize: 12, lineHeight: 18 }, invoiceLabel: { color: '#624C15', fontSize: 11, fontWeight: '900', marginTop: 5 }, invoice: { backgroundColor: '#FFFEFA', borderRadius: 9, color: colors.ink, fontSize: 9, lineHeight: 15, padding: 9 }, participant: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, marginBottom: 7, padding: 10 }, participantRank: { color: colors.moss, fontSize: 14, fontWeight: '900', width: 18 }, participantCopy: { flex: 1 }, participantName: { color: colors.ink, fontSize: 12, fontWeight: '900' }, participantHandle: { color: colors.muted, fontSize: 10, marginTop: 3 }, participantSteps: { color: colors.forest, fontSize: 12, fontWeight: '900' }, error: { color: colors.danger, fontSize: 13, marginVertical: 10 }, success: { backgroundColor: '#E8F0D6', borderRadius: 15, marginTop: 15, padding: 15 }, successText: { color: colors.forest, fontSize: 13, fontWeight: '800', lineHeight: 19 },
});

function shortDay(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }
