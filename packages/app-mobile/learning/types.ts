// Data model and HTTP contract for the built-in learning module.
// Field names follow the v0.5 specification (3.5 / 3.6). Everything here is
// independent from Joplin's note model; Joplin is only the host application.

export type MaterialType = 'audio' | 'image' | 'pdf' | 'pptx' | 'docx' | 'note';

export type ConsentState = boolean;

export interface Course {
	course_id: string;
	name: string;
	language?: string;
	term?: string;
	outline?: string;
}

export interface Lecture {
	lecture_id: string;
	course_id?: string;
	title: string;
	date?: string;
	status?: string;
}

export interface Material {
	material_id: string;
	lecture_id: string;
	type: MaterialType | string;
	source?: string;
	consent_granted?: ConsentState;
	joplin_resource_id?: string;
	status?: string;
}

export interface Segment {
	segment_id: string;
	material_id: string;
	start_ms?: number;
	end_ms?: number;
	text: string;
	slide_id?: string;
	page?: number;
	confidence?: number;
}

export interface Evidence {
	evidence_id: string;
	material_id: string;
	type?: string;
	page?: number;
	slide_id?: string;
	time_start_ms?: number;
	time_end_ms?: number;
	start_ms?: number;
	end_ms?: number;
	time_ms?: number;
	quote: string;
	confidence?: number;
	verification_status?: string;
	version?: number;
}

export interface Term {
	term_id: string;
	course_id?: string;
	text: string;
	sense: string;
	translations?: Record<string, string> | string[] | string;
	confidence?: number;
	evidence_ids?: string[];
	status?: string;
}

export interface KnowledgeCard {
	card_id: string;
	term_id?: string;
	term_text?: string;
	definition?: string;
	key_points?: string[] | string;
	related?: string[] | string;
	prerequisites?: string[] | string;
	confusions?: string[] | string;
	course_emphasis?: string | string[];
	difficulty?: string;
	evidence_ids?: string[];
	version?: number;
	status?: string;
	needs_review?: boolean;
}

export interface StyleProfile {
	style_id: string;
	source_ids?: string[];
	dimensions?: Record<string, unknown> | string[] | string;
	rules?: string[] | string;
	exemplar_ids?: string[];
	updated_at?: string;
}

export type StyleCheck = boolean | string | string[] | Record<string, unknown> | null | undefined;

export interface PracticeItem {
	practice_id: string;
	style_id?: string;
	topic?: string;
	question: string;
	reference_answer?: string;
	difficulty?: string;
	emphasis_match?: string | boolean | number;
	style_check?: StyleCheck;
	verification_status?: string;
	non_copy_check?: StyleCheck;
	evidence_ids?: string[];
}

export interface CorrectionPayload {
	target_type: string;
	target_id: string;
	old: unknown;
	new: unknown;
	reason?: string;
}

export interface CorrectionResult {
	version?: number;
	affected_ids?: string[];
	correction_id?: string;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled' | string;

export interface Job {
	job_id: string;
	status: JobStatus;
	progress?: number;
	stage?: string;
	error?: string;
}

export interface QaCitation {
	evidence_id?: string;
	evidenceId?: string;
	quote?: string;
	[k: string]: unknown;
}

export type Citation = string | QaCitation;

export interface QaAnswer {
	answer?: string;
	citations?: Citation[];
	refusal_reason?: string | null;
	refusal?: boolean;
	request_id?: string;
}

export interface TermsRecognizeRequest {
	lecture_id: string;
	text?: string;
	note?: string;
}

export interface TermsRecognizeResponse {
	terms?: Term[];
}

export interface CardsGenerateRequest {
	term_id: string;
	lecture_id: string;
}

export interface CardsGenerateResponse {
	card?: KnowledgeCard;
	status?: string;
}

export interface QaRequest {
	question: string;
	course_id?: string;
	lecture_id?: string;
}

export interface PracticeGenerateRequest {
	style_id: string;
	topic: string;
	count: number;
}

export interface PracticeGenerateResponse {
	items?: PracticeItem[];
	style_check?: StyleCheck;
	verification?: unknown;
}
