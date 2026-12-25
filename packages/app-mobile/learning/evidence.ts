import type { Citation, Evidence, PracticeItem, QaAnswer, StyleCheck, Term } from './types';

// Hard evidence contract (spec 3.6):
// a result without evidence_ids must not be shown as a learning result. It can
// only be labelled as unverified / insufficient evidence.

export const INSUFFICIENT_EVIDENCE_LABEL = '证据不足（未核实）';
export const UNVERIFIED_LABEL = '未核实';
export const EVIDENCE_HIDDEN_MESSAGE = '该结果没有 evidence_ids，按证据契约不作为学习结果展示，仅标记为证据不足。';

export interface EvidenceGate {
	displayable: boolean;
	label: string;
	ids: string[];
}

export const nonEmptyIds = (ids: unknown): string[] => {
	if (!Array.isArray(ids)) return [];
	const result: string[] = [];
	for (const id of ids) {
		if (typeof id === 'string' && id.trim().length > 0) result.push(id.trim());
	}
	return result;
};

export const gateResultEvidence = (ids: unknown): EvidenceGate => {
	const clean = nonEmptyIds(ids);
	if (clean.length === 0) {
		return { displayable: false, label: INSUFFICIENT_EVIDENCE_LABEL, ids: [] };
	}
	return { displayable: true, label: `已引用 ${clean.length} 条证据`, ids: clean };
};

export const citationEvidenceIds = (citations: Citation[] | null | undefined): string[] => {
	if (!Array.isArray(citations)) return [];
	const result: string[] = [];
	for (const citation of citations) {
		if (typeof citation === 'string') {
			if (citation.trim()) result.push(citation.trim());
		} else if (citation) {
			const id = citation.evidence_id ?? citation.evidenceId;
			if (typeof id === 'string' && id.trim()) result.push(id.trim());
		}
	}
	return result;
};

export type QaGateMode = 'answer' | 'refusal' | 'insufficient';

export interface QaGate {
	displayable: boolean;
	mode: QaGateMode;
	label: string;
	message: string;
	ids: string[];
}

export const gateQaAnswer = (qa: QaAnswer | null | undefined): QaGate => {
	if (!qa) {
		return { displayable: false, mode: 'insufficient', label: INSUFFICIENT_EVIDENCE_LABEL, message: '没有回答。', ids: [] };
	}
	const refusal = qa.refusal === true
		? (typeof qa.refusal_reason === 'string' && qa.refusal_reason.trim() ? qa.refusal_reason.trim() : '模型未能根据现有证据回答。')
		: (typeof qa.refusal_reason === 'string' ? qa.refusal_reason.trim() : '');
	if (refusal) {
		return { displayable: false, mode: 'refusal', label: '已拒答', message: refusal, ids: [] };
	}
	const ids = citationEvidenceIds(qa.citations);
	if (ids.length === 0) {
		return { displayable: false, mode: 'insufficient', label: INSUFFICIENT_EVIDENCE_LABEL, message: EVIDENCE_HIDDEN_MESSAGE, ids: [] };
	}
	return { displayable: true, mode: 'answer', label: `有 ${ids.length} 条证据引用`, message: '', ids };
};

export const gatePracticeItem = (item: PracticeItem) => {
	const gate = gateResultEvidence(item.evidence_ids);
	return { ...gate, displayable: gate.displayable && !!(item.question ?? '').trim() };
};

const pad2 = (value: number) => value.toString().padStart(2, '0');

export const formatMs = (ms: number): string => {
	if (!Number.isFinite(ms) || ms < 0) return '--:--';
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
	return `${pad2(minutes)}:${pad2(seconds)}`;
};

export const evidenceTimeLabel = (ev: Evidence): string | null => {
	const start = ev.time_start_ms ?? ev.start_ms ?? ev.time_ms;
	const end = ev.time_end_ms ?? ev.end_ms;
	if (typeof start !== 'number' || !Number.isFinite(start)) return null;
	if (typeof end === 'number' && Number.isFinite(end) && end > start) {
		return `${formatMs(start)}–${formatMs(end)}`;
	}
	return formatMs(start);
};

export const evidenceLocationLabel = (ev: Evidence): string => {
	const parts: string[] = [];
	const type = (ev.type ?? '').toLowerCase();
	if (type === 'audio' || type === 'recording') parts.push('录音');
	else if (type === 'note' || type === 'text') parts.push('笔记');
	else if (type === 'image') parts.push('图片');
	else if (type === 'pdf' || type === 'pptx' || type === 'docx' || type === 'slide') parts.push('课件');
	const time = evidenceTimeLabel(ev);
	if (time) parts.push(time);
	if (typeof ev.page === 'number' && Number.isFinite(ev.page)) parts.push(`第 ${ev.page} 页`);
	else if (ev.slide_id) parts.push(`课件 ${ev.slide_id}`);
	if (parts.length === 0) return '材料位置未标注';
	return parts.join(' · ');
};

export const confidenceLabel = (confidence: number | undefined | null): string => {
	if (typeof confidence !== 'number' || !Number.isFinite(confidence)) return '置信度未知';
	const normalized = confidence > 1 ? confidence / 100 : confidence;
	const percent = Math.round(normalized * 100);
	return `置信度 ${percent}%`;
};

const VERIFICATION_LABELS: Record<string, string> = {
	verified: '已核验',
	needs_review: '需复核',
	unverified: '未核实',
	low_confidence: '低置信度',
	insufficient_evidence: INSUFFICIENT_EVIDENCE_LABEL,
	pending: '待核验',
	failed: '核验未通过',
};

export const verificationLabel = (status: string | undefined | null): string => {
	if (!status) return UNVERIFIED_LABEL;
	return VERIFICATION_LABELS[status.toLowerCase()] ?? status;
};

export const isNeedsReviewStatus = (status: string | undefined | null): boolean => {
	return (status ?? '').toLowerCase() === 'needs_review';
};

const normalizeQuote = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

// Deterministic support check on the client: the cited quote should appear in
// the evidence quote returned by the backend. The server still owns the
// authoritative support check; this is a user-facing sanity check.
export const validateQuoteSupport = (quote: string | undefined, evidence: Evidence): boolean => {
	const needle = normalizeQuote(quote ?? '');
	if (!needle) return true;
	return normalizeQuote(evidence.quote ?? '').includes(needle);
};

export const formatTranslations = (translations: Term['translations']): string => {
	if (!translations) return '';
	if (typeof translations === 'string') return translations;
	if (Array.isArray(translations)) return translations.filter(Boolean).join('；');
	return Object.entries(translations)
		.filter(([, value]) => typeof value === 'string' && value.trim())
		.map(([key, value]) => `${key}：${value}`)
		.join('；');
};

const stringifyValue = (value: unknown): string => {
	if (value === null || value === undefined) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	if (Array.isArray(value)) return value.map(v => stringifyValue(v)).filter(Boolean).join('、');
	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
};

export const describeStyleCheck = (check: StyleCheck): string => {
	if (check === null || check === undefined) return '未提供';
	if (typeof check === 'string') return check || '未提供';
	if (typeof check === 'boolean') return check ? '通过' : '未通过';
	if (Array.isArray(check)) {
		const items = check.map(v => stringifyValue(v)).filter(Boolean);
		return items.length ? items.join('；') : '未提供';
	}
	if (typeof check === 'object') {
		const entries = Object.entries(check).filter(([, value]) => value !== null && value !== undefined);
		if (!entries.length) return '未提供';
		return entries.map(([key, value]) => `${key}：${stringifyValue(value)}`).join('；');
	}
	return stringifyValue(check) || '未提供';
};

export const describeList = (value: string[] | string | null | undefined): string[] => {
	if (!value) return [];
	if (Array.isArray(value)) return value.filter(item => typeof item === 'string' && item.trim());
	if (typeof value === 'string') return value.split(/[、,，;；\n]/).map(item => item.trim()).filter(Boolean);
	return [stringifyValue(value)];
};

export const jobStatusLabel = (status: string): string => {
	switch (status) {
	case 'queued': return '排队中';
	case 'running': return '处理中';
	case 'succeeded': return '已完成';
	case 'failed': return '失败';
	case 'canceled': return '已取消';
	default: return status || '未知状态';
	}
};

export const queueStatusLabel = (status: string): string => {
	switch (status) {
	case 'pending': return '待上传（已保存在本地）';
	case 'uploading': return '上传中';
	case 'uploaded': return '已上传';
	case 'failed': return '上传失败';
	default: return status;
	}
};
