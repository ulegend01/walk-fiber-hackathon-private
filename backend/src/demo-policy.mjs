import { existsSync, readFileSync, watchFile, unwatchFile } from 'node:fs';

const CHALLENGE = /^chl_[a-z0-9-]{8,80}$/;
const USER = /^usr_[a-z0-9-]{8,80}$/;

function list(value, minimum, maximum, pattern, label) {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum
    || new Set(value).size !== value.length || !value.every(item => typeof item === 'string' && pattern.test(item))) {
    throw new Error(`The testnet demo policy needs ${minimum}-${maximum} distinct valid ${label}.`);
  }
  return value;
}

/** Validates the explicit demo allowlist. Several authorised demonstration campaigns are supported (up to 5);
 *  participants and reviewers must stay disjoint so nobody reviews their own evidence. Throws on anything invalid. */
export function parseDemoPolicy(raw) {
  if (!raw || raw.mode !== 'human-review-v1') throw new Error('The testnet demo policy mode must be human-review-v1.');
  const challengeIds = list(raw.challengeIds, 1, 5, CHALLENGE, 'challenge ids');
  const participantIds = list(raw.participantIds, 1, 5, USER, 'participant ids');
  const reviewerIds = list(raw.reviewerIds, 1, 2, USER, 'reviewer ids');
  if (participantIds.some(id => reviewerIds.includes(id))) throw new Error('Participants and sponsor reviewers must be different accounts.');
  const adminReviewerIds = raw.adminReviewerIds === undefined ? [] : list(raw.adminReviewerIds, 1, 1, USER, 'admin reviewer ids');
  if (adminReviewerIds.some(id => participantIds.includes(id))) throw new Error('An administrative reviewer cannot also be a participant.');
  return { mode: 'human-review-v1', challengeIds: new Set(challengeIds), participantIds: new Set(participantIds), reviewerIds: new Set(reviewerIds), adminReviewerIds: new Set(adminReviewerIds) };
}

export function loadDemoPolicyFile(path) {
  return existsSync(path) ? parseDemoPolicy(JSON.parse(readFileSync(path, 'utf8'))) : null;
}

/** Applies policy file changes without restarting the API. An invalid edit is rejected and the previous policy keeps applying. */
export function watchDemoPolicy(path, service, log = console, interval = 3000) {
  const apply = () => {
    try {
      const next = loadDemoPolicyFile(path);
      if (!next) { log.warn('Demo policy file is missing; keeping the policy already loaded.'); return; }
      service.demoPolicy = next;
      log.warn(`Testnet demo policy reloaded: ${next.challengeIds.size} challenge(s), ${next.participantIds.size} participant(s), ${next.reviewerIds.size} reviewer(s).`);
    } catch (error) { log.error(`Demo policy change rejected, keeping the previous policy: ${error.message}`); }
  };
  watchFile(path, { interval }, (current, previous) => { if (current.mtimeMs !== previous.mtimeMs) apply(); });
  return () => unwatchFile(path);
}
