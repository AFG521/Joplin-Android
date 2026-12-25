import type {
	CorrectionPayload,
	CorrectionResult,
	Evidence,
	Job,
	KnowledgeCard,
	Lecture,
	MaterialType,
	PracticeItem,
	PracticeGenerateRequest,
	PracticeGenerateResponse,
	QaAnswer,
	QaRequest,
	Term,
	TermsRecognizeRequest,
} from './types';
import { normalizeServerUrl } from './state';

export class LearningApiError extends Error {
	readonly code: string;
	readonly status: number | null;
	readonly requestId: string | null;

	constructor(message: string, options?: { code?: string; status?: number | null; requestId?: string | null }) {
		super(message);
		this.name = 'LearningApiError';
		this.code = options?.code ?? 'REQUEST_FAILED';
		this.status = options?.status ?? null;
		this.requestId = options?.requestId ?? null;
	}
}

export interface LearningApiConfig {
	serverUrl: string;
	token: string;
	timeoutMs?: number;
}

export interface UploadMaterialInput {
	filePath: string;
	name: string;
	mimeType: string;
	materialType: MaterialType;
	courseId: string;
	lectureId: string;
	consentGranted: boolean;
	source: string;
}

export interface UploadResult {
	materialId?: string;
	jobId?: string;
	status?: string;
}

export interface IngestResult {
	jobIds: string[];
	jobs: Job[];
}

export interface CardsResult {
	card?: KnowledgeCard;
	status?: string;
	jobId?: string;
}

const DEFAULT_TIMEOUT_MS = 30000;
const UPLOAD_TIMEOUT_MS = 120000;

const createRequestId = (): string => `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const asRecord = (value: unknown): Record<string, unknown> | null => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
};

const asString = (value: unknown): string | undefined => {
	if (typeof value === 'string' && value.trim()) return value.trim();
	return undefined;
};

const toFileUri = (filePath: string): string => filePath.startsWith('file://') ? filePath : `file://${filePath}`;

export class LearningApi {
	constructor(private readonly getConfig: () => LearningApiConfig) {}

	private async fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeoutMs);
		try {
			return await fetch(url, { ...init, signal: controller.signal });
		} catch (error) {
			if ((error as { name?: string } | null)?.name === 'AbortError') {
				throw new LearningApiError('请求超时，请检查服务器地址或网络。', { code: 'TIMEOUT' });
			}
			const message = error instanceof Error ? error.message : String(error);
			throw new LearningApiError(`网络请求失败：${message}`, { code: 'NETWORK_ERROR' });
		} finally {
			clearTimeout(timer);
		}
	}

	private errorFromResponse(status: number, data: unknown, rawText: string, requestId: string): LearningApiError {
		const body = asRecord(data);
		const code = asString(body?.code) ?? `HTTP_${status}`;
		const detail = asString(body?.message)
			?? asString(body?.error)
			?? asString(body?.detail)
			?? rawText.trim().slice(0, 200);
		const message = detail ? `请求失败（HTTP ${status}）：${detail}` : `请求失败（HTTP ${status}）`;
		return new LearningApiError(message, { code, status, requestId });
	}

	private async parseResponse<T>(response: Response, requestId: string): Promise<T> {
		const text = await response.text();
		let data: unknown;
		if (text) {
			try {
				data = JSON.parse(text);
			} catch {
				data = undefined;
			}
		}
		if (!response.ok) {
			throw this.errorFromResponse(response.status, data, text, requestId);
		}
		return (data ?? {}) as T;
	}

	private async requestJson<T>(
		method: string,
		path: string,
		body?: unknown,
		options?: { timeoutMs?: number; requestId?: string },
	): Promise<T> {
		const config = this.getConfig();
		const base = normalizeServerUrl(config.serverUrl);
		if (!base) {
			throw new LearningApiError('未配置服务器地址，请先在“设置”中填写。', { code: 'NO_SERVER' });
		}
		const requestId = options?.requestId ?? createRequestId();
		const headers: Record<string, string> = {
			Accept: 'application/json',
			'X-API-Version': '1',
			'X-Request-Id': requestId,
		};
		if (config.token) headers.Authorization = `Bearer ${config.token}`;
		const init: RequestInit = { method, headers };
		if (body !== undefined) {
			headers['Content-Type'] = 'application/json';
			init.body = JSON.stringify(body);
		}
		const response = await this.fetchWithTimeout(`${base}${path}`, init, options?.timeoutMs ?? config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
		return this.parseResponse<T>(response, requestId);
	}

	async testConnection(courseId?: string): Promise<void> {
		const id = (courseId ?? '').trim();
		if (id) {
			await this.listLectures(id);
			return;
		}
		await this.requestJson<unknown>('GET', '/v1/health', undefined, { timeoutMs: 10000 });
	}

	async listLectures(courseId: string): Promise<Lecture[]> {
		const response = await this.requestJson<Lecture[] | { lectures?: Lecture[] }>('GET', `/v1/courses/${encodeURIComponent(courseId)}/lectures`);
		if (Array.isArray(response)) return response;
		return Array.isArray(response?.lectures) ? response.lectures : [];
	}

	async uploadMaterial(input: UploadMaterialInput): Promise<UploadResult> {
		const config = this.getConfig();
		const base = normalizeServerUrl(config.serverUrl);
		if (!base) {
			throw new LearningApiError('未配置服务器地址，请先在“设置”中填写。', { code: 'NO_SERVER' });
		}
		const requestId = createRequestId();
		const form = new FormData();
		form.append('file', {
			uri: toFileUri(input.filePath),
			name: input.name,
			type: input.mimeType,
		} as unknown as Blob);
		form.append('course_id', input.courseId);
		form.append('lecture_id', input.lectureId);
		form.append('material_type', input.materialType);
		form.append('source', input.source);
		form.append('consent_granted', input.consentGranted ? 'true' : 'false');
		const headers: Record<string, string> = {
			Accept: 'application/json',
			'X-API-Version': '1',
			'X-Request-Id': requestId,
		};
		if (config.token) headers.Authorization = `Bearer ${config.token}`;
		const response = await this.fetchWithTimeout(
			`${base}/v1/materials`,
			{ method: 'POST', headers, body: form as unknown as BodyInit },
			config.timeoutMs && config.timeoutMs > UPLOAD_TIMEOUT_MS ? config.timeoutMs : UPLOAD_TIMEOUT_MS,
		);
		const data = await this.parseResponse<Record<string, unknown>>(response, requestId);
		const material = asRecord(data.material) ?? data;
		const job = asRecord(data.job) ?? data;
		return {
			materialId: asString(material.material_id) ?? asString(material.id),
			jobId: asString(data.job_id) ?? asString(job.job_id),
			status: asString(material.status),
		};
	}

	async ingest(lectureId: string, materialIds: string[]): Promise<IngestResult> {
		const response = await this.requestJson<Record<string, unknown>>('POST', '/v1/ingest', {
			lecture_id: lectureId,
			material_ids: materialIds,
		}, { timeoutMs: 60000 });
		const jobIds: string[] = [];
		const jobs: Job[] = [];
		const pushJobId = (value: unknown) => {
			const id = asString(value);
			if (id && !jobIds.includes(id)) jobIds.push(id);
		};
		if (Array.isArray(response.job_ids)) response.job_ids.forEach(pushJobId);
		pushJobId(response.job_id);
		if (Array.isArray(response.jobs)) {
			for (const raw of response.jobs) {
				const record = asRecord(raw);
				const id = asString(record?.job_id) ?? asString(record?.id);
				if (!record || !id) continue;
				jobs.push({
					job_id: id,
					status: asString(record.status) ?? 'queued',
					progress: typeof record.progress === 'number' ? record.progress : undefined,
					stage: asString(record.stage),
					error: asString(record.error),
				});
				pushJobId(id);
			}
		}
		return { jobIds, jobs };
	}

	async getJob(jobId: string): Promise<Job> {
		const response = await this.requestJson<Record<string, unknown>>('GET', `/v1/jobs/${encodeURIComponent(jobId)}`);
		const record = asRecord(response.job) ?? response;
		return {
			job_id: asString(record.job_id) ?? jobId,
			status: asString(record.status) ?? 'unknown',
			progress: typeof record.progress === 'number' ? record.progress : undefined,
			stage: asString(record.stage),
			error: asString(record.error),
		};
	}

	async recognizeTerms(request: TermsRecognizeRequest): Promise<Term[]> {
		const response = await this.requestJson<Term[] | { terms?: Term[] }>('POST', '/v1/terms/recognize', request, { timeoutMs: 60000 });
		if (Array.isArray(response)) return response;
		return Array.isArray(response?.terms) ? response.terms : [];
	}

	async generateCards(termId: string, lectureId: string): Promise<CardsResult> {
		const response = await this.requestJson<Record<string, unknown>>('POST', '/v1/cards/generate', {
			term_id: termId,
			lecture_id: lectureId,
		}, { timeoutMs: 60000 });
		const record = asRecord(response.card) ?? response;
		const card = asString(record.card_id) || asString(record.term_id) ? record as unknown as KnowledgeCard : undefined;
		return {
			card,
			status: asString(record.status),
			jobId: asString(response.job_id),
		};
	}

	async ask(request: QaRequest): Promise<QaAnswer> {
		const response = await this.requestJson<QaAnswer>('POST', '/v1/qa', request, { timeoutMs: 60000 });
		return response ?? {};
	}

	async generatePractice(request: PracticeGenerateRequest): Promise<PracticeGenerateResponse> {
		const response = await this.requestJson<PracticeGenerateResponse & { items?: PracticeItem[] }>('POST', '/v1/practice/generate', request, { timeoutMs: 60000 });
		if (Array.isArray(response)) {
			return { items: response as unknown as PracticeItem[] };
		}
		return response ?? {};
	}

	async getEvidence(ids: string[]): Promise<Evidence[]> {
		const clean = ids.map(id => id.trim()).filter(Boolean);
		if (clean.length === 0) return [];
		const unique = [...new Set(clean)];
		const results = await Promise.all(unique.map(async id => {
			const response = await this.requestJson<Evidence | { evidence?: Evidence }>('GET', `/v1/evidence/${encodeURIComponent(id)}`);
			const record = asRecord(response);
			const nested = record && asRecord(record.evidence);
			const evidence = (nested ?? record) as unknown as Evidence | null;
			if (evidence && typeof evidence.evidence_id === 'string' && evidence.evidence_id.trim()) return evidence;
			return null;
		}));
		return results.filter((item): item is Evidence => item !== null);
	}

	async submitCorrection(payload: CorrectionPayload): Promise<CorrectionResult> {
		const response = await this.requestJson<Record<string, unknown>>('POST', '/v1/corrections', payload, { timeoutMs: 60000 });
		const record = asRecord(response.correction) ?? response;
		return {
			version: typeof record.version === 'number' ? record.version : undefined,
			affected_ids: Array.isArray(record.affected_ids) ? record.affected_ids.filter((id): id is string => typeof id === 'string') : undefined,
			correction_id: asString(record.correction_id),
		};
	}
}
