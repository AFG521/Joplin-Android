import type { Evidence, JobStatus, KnowledgeCard, MaterialType, PracticeItem, Term } from './types';

export type QueueStatus = 'pending' | 'uploading' | 'uploaded' | 'failed';

export interface LearningSettings {
	serverUrl: string;
	token: string;
	lectureId: string;
	courseId: string;
	styleId: string;
	consentGranted: boolean;
}

export interface QueuedMaterial {
	queueId: string;
	lectureId: string;
	courseId: string;
	materialType: MaterialType;
	filePath: string;
	name: string;
	mimeType: string;
	source: 'recording' | 'camera' | 'gallery' | 'file' | 'note';
	consentGranted: boolean;
	createdAt: number;
	status: QueueStatus;
	attempts: number;
	error?: string;
	materialId?: string;
	jobId?: string;
}

export interface TrackedJob {
	jobId: string;
	lectureId?: string;
	materialId?: string;
	kind: 'ingest' | 'upload' | 'other';
	status: JobStatus;
	stage?: string;
	progress?: number;
	error?: string;
	updatedAt: number;
}

export interface CorrectionEntry {
	targetType: string;
	targetId: string;
	affectedIds: string[];
	createdAt: number;
}

export interface LearningState {
	loaded: boolean;
	settings: LearningSettings;
	queue: QueuedMaterial[];
	jobs: TrackedJob[];
	terms: Term[];
	cards: KnowledgeCard[];
	practices: PracticeItem[];
	corrections: CorrectionEntry[];
	evidence: Record<string, Evidence>;
	needsReviewIds: string[];
}

export const normalizeServerUrl = (url: string): string => url.trim().replace(/\/+$/, '');

export const createDefaultSettings = (): LearningSettings => ({
	serverUrl: '',
	token: '',
	lectureId: '',
	courseId: '',
	styleId: '',
	consentGranted: false,
});

export const sanitizeSettings = (input: Partial<LearningSettings> | null | undefined): LearningSettings => {
	const base = createDefaultSettings();
	const source = input ?? {};
	const pickString = (value: unknown, fallback: string) => typeof value === 'string' ? value.trim() : fallback;
	return {
		serverUrl: normalizeServerUrl(pickString(source.serverUrl, base.serverUrl)),
		token: pickString(source.token, base.token),
		lectureId: pickString(source.lectureId, base.lectureId),
		courseId: pickString(source.courseId, base.courseId),
		styleId: pickString(source.styleId, base.styleId),
		consentGranted: typeof source.consentGranted === 'boolean' ? source.consentGranted : base.consentGranted,
	};
};

export const mergeSettings = (current: LearningSettings, patch: Partial<LearningSettings>): LearningSettings => {
	const merged: LearningSettings = { ...current };
	for (const key of Object.keys(patch) as (keyof LearningSettings)[]) {
		const value = patch[key];
		if (value !== undefined) (merged as unknown as Record<string, unknown>)[key] = value;
	}
	return sanitizeSettings(merged);
};

export const createInitialState = (): LearningState => ({
	loaded: false,
	settings: createDefaultSettings(),
	queue: [],
	jobs: [],
	terms: [],
	cards: [],
	practices: [],
	corrections: [],
	evidence: {},
	needsReviewIds: [],
});
