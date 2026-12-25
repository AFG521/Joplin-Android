import * as RNFS from '@dr.pogodin/react-native-fs';
import { keepLocalCopy } from '@react-native-documents/picker';
import NetInfo from '@react-native-community/netinfo';
import { LearningApi } from './api';
import {
	clearPersistedState,
	deleteLocalFile,
	ensureLearningDirs,
	learningInboxDir,
	loadPersistedState,
	savePersistedState,
} from './storage';
import {
	createInitialState,
	mergeSettings,
	type CorrectionEntry,
	type LearningSettings,
	type LearningState,
	type QueuedMaterial,
	type TrackedJob,
} from './state';
import type {
	CorrectionPayload,
	CorrectionResult,
	Evidence,
	KnowledgeCard,
	MaterialType,
	PracticeGenerateResponse,
	PracticeItem,
	QaAnswer,
	QaRequest,
	Term,
	TermsRecognizeRequest,
} from './types';

const MIME_BY_EXTENSION: Record<string, string> = {
	m4a: 'audio/mp4',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	aac: 'audio/aac',
	ogg: 'audio/ogg',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	heic: 'image/heic',
	pdf: 'application/pdf',
	pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	txt: 'text/plain',
};

const extensionOf = (name: string): string => {
	const clean = name.split(/[?#]/)[0];
	const index = clean.lastIndexOf('.');
	return index >= 0 ? clean.slice(index + 1).toLowerCase() : '';
};

export const mimeTypeForName = (name: string, fallback?: string): string => {
	if (fallback && fallback.trim()) return fallback.trim();
	return MIME_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream';
};

export const inferMaterialType = (name: string, mimeType?: string): MaterialType => {
	const ext = extensionOf(name);
	if (['m4a', 'mp3', 'wav', 'aac', 'ogg'].includes(ext)) return 'audio';
	if (['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext)) return 'image';
	if (ext === 'pdf') return 'pdf';
	if (ext === 'pptx') return 'pptx';
	if (ext === 'docx') return 'docx';
	const type = (mimeType ?? '').toLowerCase();
	if (type.startsWith('audio/')) return 'audio';
	if (type.startsWith('image/')) return 'image';
	if (type.includes('pdf')) return 'pdf';
	if (type.includes('presentation')) return 'pptx';
	if (type.includes('word')) return 'docx';
	if (type.startsWith('text/')) return 'note';
	throw new Error('暂不支持该文件类型，请选择录音、图片、PDF、PPTX、DOCX 或文本文件。');
};

const stripFileScheme = (uri: string): string => {
	if (!uri.startsWith('file://')) return uri;
	const raw = uri.slice('file://'.length);
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
};

const sanitizeFileName = (name: string): string => {
	const base = name.split(/[\\/]/).pop() ?? '';
	const cleaned = base.replace(/[^A-Za-z0-9._\-\u4e00-\u9fff]/g, '_').trim();
	if (cleaned && cleaned !== '.' && cleaned !== '..') return cleaned;
	return `material-${Date.now()}`;
};

const createQueueId = (): string => `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const simpleHash = (value: string): string => {
	let hash = 0;
	for (let i = 0; i < value.length; i++) hash = ((hash * 31) + value.charCodeAt(i)) >>> 0;
	return hash.toString(36);
};

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const errorMessage = (error: unknown): string => {
	if (error instanceof Error) return error.message;
	return String(error);
};

const mergeDefined = <T extends object>(base: T | undefined, patch: T): T => {
	const result: Record<string, unknown> = { ...(base ?? {}) };
	for (const [key, value] of Object.entries(patch)) {
		if (value !== undefined) result[key] = value;
	}
	return result as T;
};

const ACTIVE_JOB_STATUSES = ['queued', 'running', 'pending'];

export class LearningService {
	private state: LearningState = createInitialState();
	private readonly listeners = new Set<() => void>();
	private readonly api: LearningApi;
	private flushing = false;
	private polling = false;
	private loadPromise: Promise<void> | null = null;
	private networkUnsubscribe: (() => void) | null = null;
	private readonly pollErrorCounts: Record<string, number> = {};

	constructor() {
		this.api = new LearningApi(() => ({
			serverUrl: this.state.settings.serverUrl,
			token: this.state.settings.token,
		}));
	}

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	getSnapshot = (): LearningState => this.state;

	private setState(patch: Partial<LearningState>): void {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	private async persist(): Promise<void> {
		await savePersistedState(this.state);
	}

	private updateQueueItem(queueId: string, patch: Partial<QueuedMaterial>): QueuedMaterial | null {
		let updated: QueuedMaterial | null = null;
		const queue = this.state.queue.map(item => {
			if (item.queueId !== queueId) return item;
			updated = mergeDefined(item, patch);
			return updated;
		});
		if (updated) this.setState({ queue });
		return updated;
	}

	private upsertJob(job: TrackedJob): void {
		const existing = this.state.jobs.find(item => item.jobId === job.jobId);
		const merged: TrackedJob = {
			...mergeDefined(existing, job),
			kind: job.kind ?? existing?.kind ?? 'other',
			updatedAt: Date.now(),
		};
		const rest = this.state.jobs.filter(item => item.jobId !== job.jobId);
		this.setState({ jobs: [merged, ...rest] });
	}

	async load(): Promise<void> {
		if (this.loadPromise) return this.loadPromise;
		this.loadPromise = (async () => {
			try {
				await ensureLearningDirs();
				const persisted = await loadPersistedState();
				if (persisted) {
					this.setState({
						...persisted,
						settings: persisted.settings ?? this.state.settings,
						loaded: true,
					});
				} else {
					this.setState({ loaded: true });
				}
				this.attachNetworkWatch();
				void this.flush();
			} catch (error) {
				this.setState({ loaded: true });
				throw error;
			}
		})();
		try {
			await this.loadPromise;
		} catch (error) {
			this.loadPromise = null;
			throw error;
		}
	}

	private attachNetworkWatch(): void {
		if (this.networkUnsubscribe) return;
		try {
			this.networkUnsubscribe = NetInfo.addEventListener(state => {
				if (state.isConnected) void this.flush();
			});
		} catch {
			this.networkUnsubscribe = null;
		}
	}

	async updateSettings(patch: Partial<LearningSettings>): Promise<LearningSettings> {
		const settings = mergeSettings(this.state.settings, patch);
		this.setState({ settings });
		await this.persist();
		if (settings.serverUrl) void this.flush();
		return settings;
	}

	async testConnection(): Promise<void> {
		await this.api.testConnection(this.state.settings.courseId);
	}

	private async copyToInbox(sourceUri: string, fileName: string, destPath: string): Promise<void> {
		if (!sourceUri) throw new Error('缺少文件路径');
		let localUri = sourceUri;
		if (sourceUri.startsWith('content://')) {
			const copies = await keepLocalCopy({
				destination: 'documentDirectory',
				files: [{ uri: sourceUri, fileName }],
			});
			const first = Array.isArray(copies) ? copies[0] : undefined;
			const local = first && 'localUri' in first ? first.localUri : undefined;
			if (!local) {
				const reason = first && 'copyError' in first ? String(first.copyError) : '未知原因';
				throw new Error(`无法读取所选文件：${reason}`);
			}
			localUri = local;
		}
		const sourcePath = stripFileScheme(localUri);
		if (sourcePath.startsWith('content://')) throw new Error('无法读取所选文件，请重新选择。');
		if (sourcePath === destPath) return;
		await RNFS.copyFile(sourcePath, destPath);
	}

	private buildQueueItem(input: {
		queueId: string;
		filePath: string;
		name: string;
		mimeType: string;
		materialType: MaterialType;
		source: QueuedMaterial['source'];
	}): QueuedMaterial {
		const settings = this.state.settings;
		return {
			queueId: input.queueId,
			lectureId: settings.lectureId,
			courseId: settings.courseId,
			materialType: input.materialType,
			filePath: input.filePath,
			name: input.name,
			mimeType: input.mimeType,
			source: input.source,
			consentGranted: settings.consentGranted,
			createdAt: Date.now(),
			status: 'pending',
			attempts: 0,
		};
	}

	async enqueueMaterial(params: {
		source: QueuedMaterial['source'];
		uri: string;
		name?: string;
		mimeType?: string;
		materialType?: MaterialType;
		consentGranted?: boolean;
	}): Promise<QueuedMaterial> {
		const rawName = params.name?.trim() || `material-${Date.now()}`;
		const fileName = sanitizeFileName(rawName);
		const materialType = params.materialType ?? inferMaterialType(fileName, params.mimeType);
		const queueId = createQueueId();
		const destPath = `${learningInboxDir()}/${queueId}-${fileName}`;
		await ensureLearningDirs();
		await this.copyToInbox(params.uri, fileName, destPath);
		const item = this.buildQueueItem({
			queueId,
			filePath: destPath,
			name: fileName,
			mimeType: mimeTypeForName(fileName, params.mimeType),
			materialType,
			source: params.source,
		});
		if (params.consentGranted) item.consentGranted = true;
		this.setState({ queue: [item, ...this.state.queue] });
		await this.persist();
		void this.flush();
		return item;
	}

	async enqueueTextNote(text: string): Promise<QueuedMaterial> {
		const content = text.trim();
		if (!content) throw new Error('输入内容为空。');
		const queueId = createQueueId();
		const fileName = `关键词笔记-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
		const destPath = `${learningInboxDir()}/${queueId}-${fileName}`;
		await ensureLearningDirs();
		await RNFS.writeFile(destPath, content, 'utf8');
		const item = this.buildQueueItem({
			queueId,
			filePath: destPath,
			name: fileName,
			mimeType: 'text/plain',
			materialType: 'note',
			source: 'note',
		});
		this.setState({ queue: [item, ...this.state.queue] });
		await this.persist();
		void this.flush();
		return item;
	}

	async approveUpload(queueId: string): Promise<void> {
		const item = this.state.queue.find(entry => entry.queueId === queueId);
		if (!item) throw new Error('未找到该材料。');
		this.updateQueueItem(queueId, { consentGranted: true, error: undefined });
		await this.persist();
		void this.flush();
	}

	async retryQueueItem(queueId: string): Promise<void> {
		const item = this.state.queue.find(entry => entry.queueId === queueId);
		if (!item) throw new Error('未找到该材料。');
		if (!item.consentGranted) throw new Error('该材料尚未授权上传，请先同意上传。');
		this.updateQueueItem(queueId, { status: 'pending', attempts: 0, error: undefined });
		await this.persist();
		void this.flush();
	}

	async removeQueueItem(queueId: string): Promise<void> {
		const item = this.state.queue.find(entry => entry.queueId === queueId);
		if (!item) return;
		if (item.status === 'uploading') throw new Error('正在上传中，请稍后再删除。');
		await deleteLocalFile(item.filePath);
		this.setState({ queue: this.state.queue.filter(entry => entry.queueId !== queueId) });
		await this.persist();
	}

	flush = async (): Promise<void> => {
		if (this.flushing) return;
		this.flushing = true;
		try {
			if (!this.state.settings.serverUrl) return;
			const candidates = this.state.queue.filter(item => item.status === 'pending' && item.consentGranted && item.attempts < 3);
			for (const candidate of candidates) {
				const current = this.state.queue.find(item => item.queueId === candidate.queueId);
				if (!current || current.status !== 'pending' || !current.consentGranted) continue;
				if (!current.lectureId.trim()) {
					this.updateQueueItem(current.queueId, { error: '缺少讲次 ID，请先在“设置”中填写 lecture_id 后再上传。' });
					await this.persist().catch(() => undefined);
					continue;
				}
				await this.uploadOne(current);
			}
		} catch {
			// A flush failure leaves items pending; they can be retried manually.
		} finally {
			this.flushing = false;
		}
	};

	private async uploadOne(item: QueuedMaterial): Promise<void> {
		this.updateQueueItem(item.queueId, { status: 'uploading', error: undefined });
		try {
			await this.persist();
		} catch {
			// Persisting the transient uploading state is best-effort.
		}
		try {
			const result = await this.api.uploadMaterial({
				filePath: item.filePath,
				name: item.name,
				mimeType: item.mimeType,
				materialType: item.materialType,
				courseId: item.courseId,
				lectureId: item.lectureId,
				consentGranted: item.consentGranted,
				source: item.source,
			});
			if (!result.materialId) throw new Error('服务器未返回 material_id，上传结果无法确认。');
			this.updateQueueItem(item.queueId, {
				status: 'uploaded',
				materialId: result.materialId,
				jobId: result.jobId,
				error: undefined,
			});
			if (result.jobId) {
				this.upsertJob({
					jobId: result.jobId,
					lectureId: item.lectureId,
					materialId: result.materialId,
					kind: 'upload',
					status: result.status ?? 'queued',
					updatedAt: Date.now(),
				});
			}
		} catch (error) {
			const attempts = item.attempts + 1;
			this.updateQueueItem(item.queueId, {
				status: attempts >= 3 ? 'failed' : 'pending',
				attempts,
				error: errorMessage(error),
			});
			this.setState({ queue: [...this.state.queue] });
		}
		await this.persist().catch(() => undefined);
		if (item.jobId || this.state.queue.find(entry => entry.queueId === item.queueId)?.jobId) void this.pollJobs();
	}

	async ingest(lectureId: string, materialIds: string[]): Promise<string[]> {
		const cleanLectureId = lectureId.trim();
		const cleanIds = materialIds.map(id => id.trim()).filter(Boolean);
		if (!cleanLectureId) throw new Error('缺少讲次 ID，请先在“设置”中填写 lecture_id。');
		if (cleanIds.length === 0) throw new Error('请先至少成功上传一份材料。');
		const result = await this.api.ingest(cleanLectureId, cleanIds);
		const known = new Map(result.jobs.map(job => [job.job_id, job]));
		for (const jobId of result.jobIds) {
			const job = known.get(jobId);
			this.upsertJob({
				jobId,
				lectureId: cleanLectureId,
				kind: 'ingest',
				status: job?.status ?? 'queued',
				progress: job?.progress,
				stage: job?.stage,
				error: job?.error,
				updatedAt: Date.now(),
			});
		}
		await this.persist();
		if (result.jobIds.length > 0) void this.pollJobs();
		return result.jobIds;
	}

	pollJobs = async (): Promise<void> => {
		if (this.polling) return;
		this.polling = true;
		try {
			const deadline = Date.now() + 10 * 60 * 1000;
			while (Date.now() < deadline) {
				const active = this.state.jobs.filter(job => ACTIVE_JOB_STATUSES.includes(job.status));
				if (active.length === 0) break;
				await sleep(2000);
				let changed = false;
				for (const job of active) {
					if (!this.state.jobs.some(item => item.jobId === job.jobId)) continue;
					try {
						const latest = await this.api.getJob(job.jobId);
						this.pollErrorCounts[job.jobId] = 0;
						this.upsertJob({
							jobId: job.jobId,
							kind: job.kind,
							lectureId: job.lectureId,
							materialId: job.materialId,
							status: latest.status,
							progress: latest.progress,
							stage: latest.stage,
							error: latest.error,
							updatedAt: Date.now(),
						});
						changed = true;
					} catch (error) {
						const count = (this.pollErrorCounts[job.jobId] ?? 0) + 1;
						this.pollErrorCounts[job.jobId] = count;
						this.upsertJob({
							jobId: job.jobId,
							kind: job.kind,
							lectureId: job.lectureId,
							materialId: job.materialId,
							status: count >= 3 ? 'failed' : job.status,
							error: errorMessage(error),
							updatedAt: Date.now(),
						});
						changed = true;
					}
				}
				if (changed) await this.persist().catch(() => undefined);
			}
		} finally {
			this.polling = false;
		}
	};

	private normalizeTerms(raw: Term[]): Term[] {
		const result: Term[] = [];
		const seen = new Set<string>();
		raw.forEach((item, index) => {
			if (!item || typeof item !== 'object') return;
			const record = item as unknown as Record<string, unknown>;
			const text = typeof record.text === 'string' ? record.text.trim() : '';
			if (!text) return;
			const id = typeof record.term_id === 'string' && record.term_id.trim()
				? record.term_id.trim()
				: `term-${simpleHash(text)}-${index}`;
			if (seen.has(id)) return;
			seen.add(id);
			result.push({ ...(record as unknown as Term), term_id: id, text });
		});
		return result;
	}

	async recognizeTerms(input: { lectureId?: string; text?: string; note?: string }): Promise<Term[]> {
		const lectureId = (input.lectureId ?? this.state.settings.lectureId).trim();
		if (!lectureId) throw new Error('请先在“设置”中填写讲次 ID（lecture_id）。');
		const text = input.text?.trim();
		const note = input.note?.trim();
		if (!text && !note) throw new Error('请输入文本或笔记内容。');
		const request: TermsRecognizeRequest = { lecture_id: lectureId };
		if (text) request.text = text;
		if (note) request.note = note;
		const terms = this.normalizeTerms(await this.api.recognizeTerms(request));
		const incomingIds = new Set(terms.map(term => term.term_id));
		const rest = this.state.terms.filter(term => !incomingIds.has(term.term_id));
		this.setState({ terms: [...terms, ...rest] });
		await this.persist();
		return terms;
	}

	async generateCard(termId: string): Promise<KnowledgeCard | null> {
		const lectureId = this.state.settings.lectureId.trim();
		if (!lectureId) throw new Error('请先在“设置”中填写讲次 ID（lecture_id）。');
		const result = await this.api.generateCards(termId, lectureId);
		if (result.card) {
			const card: KnowledgeCard = {
				...result.card,
				card_id: result.card.card_id || `card-${simpleHash(termId + Date.now())}`,
				term_id: result.card.term_id || termId,
			};
			const cards = [card, ...this.state.cards.filter(item => item.card_id !== card.card_id)];
			this.setState({ cards });
			await this.persist();
			return card;
		}
		if (result.jobId) {
			this.upsertJob({
				jobId: result.jobId,
				lectureId,
				kind: 'other',
				status: 'queued',
				updatedAt: Date.now(),
			});
			await this.persist();
			void this.pollJobs();
		}
		return null;
	}

	async ask(question: string, scope?: { lessonIdOverride?: string }): Promise<QaAnswer> {
		const clean = question.trim();
		if (!clean) throw new Error('请输入问题。');
		const request: QaRequest = { question: clean };
		const courseId = this.state.settings.courseId.trim();
		const lectureId = (scope?.lessonIdOverride ?? this.state.settings.lectureId).trim();
		if (courseId) request.course_id = courseId;
		if (lectureId) request.lecture_id = lectureId;
		return this.api.ask(request);
	}

	async generatePractice(input: { styleId?: string; topic: string; count: number }): Promise<PracticeGenerateResponse> {
		const styleId = (input.styleId ?? this.state.settings.styleId).trim();
		const topic = input.topic.trim();
		if (!styleId) throw new Error('请先在“设置”中填写风格 ID（style_id）。');
		if (!topic) throw new Error('请输入练习主题。');
		if (!Number.isFinite(input.count) || input.count < 1) throw new Error('题目数量至少为 1。');
		const count = Math.min(10, Math.floor(input.count));
		const response = await this.api.generatePractice({ style_id: styleId, topic, count });
		const items: PracticeItem[] = [];
		if (Array.isArray(response.items)) {
			response.items.forEach((raw, index) => {
				if (!raw || typeof raw !== 'object') return;
				const record = raw as unknown as Record<string, unknown>;
				const question = typeof record.question === 'string' ? record.question.trim() : '';
				if (!question) return;
				const id = typeof record.practice_id === 'string' && record.practice_id.trim()
					? record.practice_id.trim()
					: `practice-${index}-${Date.now()}`;
				items.push({ ...(record as unknown as PracticeItem), practice_id: id, question });
			});
		}
		this.setState({ practices: items });
		await this.persist();
		return { ...response, items };
	}

	async ensureEvidence(ids: string[]): Promise<void> {
		const clean = [...new Set(ids.map(id => id.trim()).filter(Boolean))];
		if (clean.length === 0) return;
		const missing = clean.filter(id => !this.state.evidence[id]);
		if (missing.length === 0) return;
		const list = await this.api.getEvidence(missing);
		if (!Array.isArray(list) || list.length === 0) return;
		const evidence = { ...this.state.evidence };
		let changed = false;
		for (const item of list) {
			if (item && typeof item.evidence_id === 'string' && item.evidence_id.trim()) {
				evidence[item.evidence_id] = item;
				changed = true;
			}
		}
		if (changed) {
			this.setState({ evidence });
			await this.persist().catch(() => undefined);
		}
	}

	async fetchEvidence(evidenceId: string): Promise<Evidence | null> {
		const cached = this.state.evidence[evidenceId];
		if (cached) return cached;
		await this.ensureEvidence([evidenceId]);
		return this.state.evidence[evidenceId] ?? null;
	}

	async submitCorrection(payload: CorrectionPayload): Promise<CorrectionResult> {
		const result = await this.api.submitCorrection(payload);
		const affected = (result.affected_ids ?? []).filter(id => typeof id === 'string' && id.trim());
		if (affected.length > 0) {
			const merged = [...this.state.needsReviewIds];
			for (const id of affected) if (!merged.includes(id)) merged.push(id);
			this.setState({ needsReviewIds: merged });
		}
		const entry: CorrectionEntry = {
			targetType: payload.target_type,
			targetId: payload.target_id,
			affectedIds: affected,
			createdAt: Date.now(),
		};
		this.setState({ corrections: [entry, ...this.state.corrections].slice(0, 50) });
		await this.persist();
		return result;
	}

	needsReview(id: string | undefined): boolean {
		return !!id && this.state.needsReviewIds.includes(id);
	}

	async clearLocalData(): Promise<void> {
		try {
			const entries = await RNFS.readDir(learningInboxDir());
			for (const entry of entries) {
				if (entry.isFile()) await deleteLocalFile(entry.path);
			}
		} catch {
			// inbox may not exist yet
		}
		await clearPersistedState();
		const initial = createInitialState();
		this.setState({ ...initial, loaded: true });
		await this.persist().catch(() => undefined);
	}
}

let singleton: LearningService | null = null;

export const getLearningService = (): LearningService => {
	if (!singleton) singleton = new LearningService();
	return singleton;
};
