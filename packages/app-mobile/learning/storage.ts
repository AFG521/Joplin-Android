import * as RNFS from '@dr.pogodin/react-native-fs';
import { sanitizeSettings, type LearningState } from './state';

const ROOT_DIR = `${RNFS.DocumentDirectoryPath}/learning`;
const INBOX_DIR = `${ROOT_DIR}/inbox`;
const STATE_PATH = `${ROOT_DIR}/state.json`;

export const learningRootDir = (): string => ROOT_DIR;
export const learningInboxDir = (): string => INBOX_DIR;
export const learningStatePath = (): string => STATE_PATH;

export const ensureLearningDirs = async (): Promise<void> => {
	await RNFS.mkdir(ROOT_DIR);
	await RNFS.mkdir(INBOX_DIR);
};

const records = (value: unknown): Record<string, unknown>[] => {
	if (!Array.isArray(value)) return [];
	return value.filter(item => item !== null && typeof item === 'object' && !Array.isArray(item)) as Record<string, unknown>[];
};

export const loadPersistedState = async (): Promise<Partial<LearningState> | null> => {
	try {
		if (!(await RNFS.exists(STATE_PATH))) return null;
		const raw = await RNFS.readFile(STATE_PATH, 'utf8');
		const parsed = JSON.parse(raw) as Record<string, unknown>;
		if (!parsed || typeof parsed !== 'object') return null;
		const evidenceSource = parsed.evidence && typeof parsed.evidence === 'object' && !Array.isArray(parsed.evidence)
			? parsed.evidence as Record<string, unknown>
			: {};
		const evidence: LearningState['evidence'] = {};
		for (const [id, item] of Object.entries(evidenceSource)) {
			if (item && typeof item === 'object') evidence[id] = item as LearningState['evidence'][string];
		}
		return {
			settings: sanitizeSettings(parsed.settings as Partial<LearningState['settings']> | undefined),
			queue: records(parsed.queue) as unknown as LearningState['queue'],
			jobs: records(parsed.jobs) as unknown as LearningState['jobs'],
			terms: records(parsed.terms) as unknown as LearningState['terms'],
			cards: records(parsed.cards) as unknown as LearningState['cards'],
			practices: records(parsed.practices) as unknown as LearningState['practices'],
			corrections: records(parsed.corrections) as unknown as LearningState['corrections'],
			evidence,
			needsReviewIds: Array.isArray(parsed.needsReviewIds) ? parsed.needsReviewIds.filter((id): id is string => typeof id === 'string') : [],
		};
	} catch {
		return null;
	}
};

export const savePersistedState = async (state: LearningState): Promise<void> => {
	await ensureLearningDirs();
	const payload = {
		settings: state.settings,
		queue: state.queue,
		jobs: state.jobs,
		terms: state.terms,
		cards: state.cards,
		practices: state.practices,
		corrections: state.corrections,
		evidence: state.evidence,
		needsReviewIds: state.needsReviewIds,
	};
	const tempPath = `${STATE_PATH}.tmp`;
	await RNFS.writeFile(tempPath, JSON.stringify(payload), 'utf8');
	if (await RNFS.exists(STATE_PATH)) await RNFS.unlink(STATE_PATH);
	await RNFS.moveFile(tempPath, STATE_PATH);
};

export const clearPersistedState = async (): Promise<void> => {
	try {
		if (await RNFS.exists(STATE_PATH)) await RNFS.unlink(STATE_PATH);
		const tempPath = `${STATE_PATH}.tmp`;
		if (await RNFS.exists(tempPath)) await RNFS.unlink(tempPath);
	} catch {
		// nothing to clear
	}
};

export const deleteLocalFile = async (filePath: string | undefined | null): Promise<void> => {
	if (!filePath) return;
	try {
		if (await RNFS.exists(filePath)) await RNFS.unlink(filePath);
	} catch {
		// best-effort cleanup of the local copy
	}
};
