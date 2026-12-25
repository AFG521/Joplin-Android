import * as React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Modal, Portal } from 'react-native-paper';
import {
	confidenceLabel,
	describeList,
	gateQaAnswer,
	gateResultEvidence,
	isNeedsReviewStatus,
	verificationLabel,
} from '../../../learning/evidence';
import { getLearningService } from '../../../learning/service';
import type { LearningState } from '../../../learning/state';
import type { CorrectionResult, KnowledgeCard, QaAnswer, Term } from '../../../learning/types';
import {
	ActionButton,
	Badge,
	CardBox,
	EmptyState,
	EvidenceChips,
	Field,
	Notice,
	PageTitle,
	SectionTitle,
	learningColors,
} from './ui';

interface CorrectionTarget {
	targetType: 'term' | 'card';
	targetId: string;
	title: string;
	initialValue: string;
}

const CorrectionModal: React.FC<{
	target: CorrectionTarget | null;
	themeId: number;
	onClose: () => void;
	onDone: (result: CorrectionResult) => void;
}> = ({ target, themeId, onClose, onDone }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const [value, setValue] = React.useState('');
	const [reason, setReason] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	React.useEffect(() => {
		setValue(target?.initialValue ?? '');
		setReason('');
		setError(null);
		setBusy(false);
	}, [target]);

	const submit = async (): Promise<void> => {
		if (!target) return;
		if (!value.trim()) {
			setError('请填写修正后的内容。');
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const result = await service.submitCorrection({
				target_type: target.targetType,
				target_id: target.targetId,
				old: target.initialValue,
				new: value.trim(),
				reason: reason.trim() || undefined,
			});
			onDone(result);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Portal>
			<Modal visible={!!target} onDismiss={onClose} contentContainerStyle={{ marginHorizontal: 14 }}>
				<View style={{ backgroundColor: c.card, borderRadius: 14, padding: 16 }}>
					<Text style={{ color: c.text, fontSize: c.theme.fontSizeLarger ?? 18, fontWeight: '700', marginBottom: 4 }}>提交修正</Text>
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 10 }}>
						{target?.title}（{target?.targetType === 'term' ? '术语解释' : '知识卡片'}）
					</Text>
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>原内容：{target?.initialValue || '（空）'}</Text>
					<Field
						label='修正后的内容'
						value={value}
						onChangeText={setValue}
						themeId={themeId}
						multiline
					/>
					<Field
						label='修正原因（可选）'
						value={reason}
						onChangeText={setReason}
						themeId={themeId}
						placeholder='例如：课件第 3 页的写法与卡片不一致'
					/>
					{error ? <Notice type='error' text={error} themeId={themeId} /> : null}
					<View style={{ flexDirection: 'row', marginTop: 4 }}>
						<View style={{ flex: 1, marginRight: 4 }}>
							<ActionButton label='取消' mode='outlined' onPress={onClose} disabled={busy} themeId={themeId} />
						</View>
						<View style={{ flex: 1, marginLeft: 4 }}>
							<ActionButton label='提交修正' loading={busy} onPress={() => { void submit(); }} themeId={themeId} />
						</View>
					</View>
				</View>
			</Modal>
		</Portal>
	);
};

interface Props {
	themeId: number;
	snapshot: LearningState;
	onOpenEvidence: (id: string, quote?: string) => void;
}

export const CardsTab: React.FC<Props> = ({ themeId, snapshot, onOpenEvidence }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const [notice, setNotice] = React.useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
	const [termInput, setTermInput] = React.useState('');
	const [mode, setMode] = React.useState<'text' | 'note'>('text');
	const [recognizing, setRecognizing] = React.useState(false);
	const [generatingTermId, setGeneratingTermId] = React.useState<string | null>(null);
	const [correctionTarget, setCorrectionTarget] = React.useState<CorrectionTarget | null>(null);
	const [qaQuestion, setQaQuestion] = React.useState('');
	const [qaAnswer, setQaAnswer] = React.useState<QaAnswer | null>(null);
	const [askedQuestion, setAskedQuestion] = React.useState('');
	const [asking, setAsking] = React.useState(false);

	const runRecognize = async (): Promise<void> => {
		if (recognizing) return;
		setNotice(null);
		setRecognizing(true);
		try {
			const terms = await service.recognizeTerms(
				mode === 'text' ? { text: termInput } : { note: termInput },
			);
			setNotice({ type: 'success', text: terms.length ? `已识别 ${terms.length} 个术语。` : '请求成功，但没有返回可用的术语。' });
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setRecognizing(false);
		}
	};

	const generateCard = async (term: Term): Promise<void> => {
		if (generatingTermId) return;
		setNotice(null);
		setGeneratingTermId(term.term_id);
		try {
			const card = await service.generateCard(term.term_id);
			if (card) {
				setNotice({ type: 'success', text: `已为“${term.text}”生成知识卡片。` });
			} else {
				setNotice({ type: 'info', text: `已提交“${term.text}”的卡片生成任务，完成后可再次点击或查看任务状态。` });
			}
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setGeneratingTermId(null);
		}
	};

	const askQuestion = async (): Promise<void> => {
		if (asking) return;
		const question = qaQuestion.trim();
		if (!question) {
			setNotice({ type: 'error', text: '请输入问题。' });
			return;
		}
		setNotice(null);
		setAsking(true);
		try {
			const answer = await service.ask(question);
			setQaAnswer(answer);
			setAskedQuestion(question);
			const gate = gateQaAnswer(answer);
			if (gate.displayable) {
				void service.ensureEvidence(gate.ids).catch(() => undefined);
			}
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setAsking(false);
		}
	};

	const qaGate = qaAnswer ? gateQaAnswer(qaAnswer) : null;
	const citations = Array.isArray(qaAnswer?.citations) ? qaAnswer?.citations ?? [] : [];

	const onCorrectionDone = (result: CorrectionResult): void => {
		const count = result.affected_ids?.length ?? 0;
		setCorrectionTarget(null);
		setNotice({
			type: 'info',
			text: count > 0
				? `修正已提交。受影响的 ${count} 个条目已标记为“需复核”，复核完成前不会当作已核实结果。`
				: '修正已提交，等待服务器确认受影响条目。',
		});
	};

	return (
		<View>
			<PageTitle
				text='术语与知识卡片'
				sub='先识别术语，再为术语生成卡片；每个学习结果都应按证据引用核验，缺少证据的结果只显示“证据不足（未核实）”。'
				themeId={themeId}
			/>

			{notice ? <Notice type={notice.type} text={notice.text} themeId={themeId} /> : null}

			<SectionTitle text='识别术语' hint={snapshot.terms.length ? `已有 ${snapshot.terms.length} 个` : undefined} themeId={themeId} />
			<CardBox themeId={themeId}>
				<View style={{ flexDirection: 'row', marginBottom: 8 }}>
					<Pressable
						onPress={() => setMode('text')}
						accessibilityRole='button'
						style={{ paddingVertical: 5, paddingHorizontal: 10, borderRadius: 16, marginRight: 6, backgroundColor: mode === 'text' ? c.accent : c.soft }}
					>
						<Text style={{ color: mode === 'text' ? c.onAccent : c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13 }}>课堂文本</Text>
					</Pressable>
					<Pressable
						onPress={() => setMode('note')}
						accessibilityRole='button'
						style={{ paddingVertical: 5, paddingHorizontal: 10, borderRadius: 16, backgroundColor: mode === 'note' ? c.accent : c.soft }}
					>
						<Text style={{ color: mode === 'note' ? c.onAccent : c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13 }}>关键词笔记</Text>
					</Pressable>
				</View>
				<Field
					label={mode === 'text' ? '课堂文本（text）' : '关键词笔记（note）'}
					value={termInput}
					onChangeText={setTermInput}
					themeId={themeId}
					multiline
					placeholder={mode === 'text' ? '粘贴课堂转写文本或结构笔记……' : '输入课堂关键词或短笔记……'}
				/>
				<ActionButton
					label='识别术语'
					disabled={recognizing || !termInput.trim()}
					loading={recognizing}
					onPress={() => { void runRecognize(); }}
					themeId={themeId}
				/>
			</CardBox>

			<SectionTitle text='术语' hint={`${snapshot.terms.length} 个`} themeId={themeId} />
			{snapshot.terms.length === 0 ? (
				<CardBox themeId={themeId}>
					<EmptyState text='还没有识别到术语。先完成材料处理，再在上方粘贴课堂文本或关键词笔记。' themeId={themeId} />
				</CardBox>
			) : snapshot.terms.map(term => {
				const gate = gateResultEvidence(term.evidence_ids);
				const needsReview = isNeedsReviewStatus(term.status) || snapshot.needsReviewIds.includes(term.term_id);
				return (
					<CardBox key={term.term_id} themeId={themeId}>
						<Text style={{ color: c.text, fontSize: (c.theme.fontSize ?? 15) + 1, fontWeight: '700', marginBottom: 2 }}>{term.text}</Text>
						<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }}>{term.sense || '（没有释义）'}</Text>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							<Badge text={gate.label} tone={gate.displayable ? 'ok' : 'danger'} themeId={themeId} />
							{term.status ? <Badge text={verificationLabel(term.status)} tone={needsReview ? 'warn' : 'muted'} themeId={themeId} /> : null}
							{typeof term.confidence === 'number' ? <Badge text={confidenceLabel(term.confidence)} themeId={themeId} /> : null}
							{needsReview ? <Badge text='需复核' tone='warn' themeId={themeId} /> : null}
						</View>
						<EvidenceChips ids={gate.ids} themeId={themeId} onPress={id => onOpenEvidence(id)} />
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
							<ActionButton
								compact
								mode='outlined'
								label='生成知识卡片'
								disabled={!!generatingTermId}
								loading={generatingTermId === term.term_id}
								onPress={() => { void generateCard(term); }}
								themeId={themeId}
								style={{ marginRight: 8 }}
							/>
							<ActionButton
								compact
								mode='text'
								label='修正释义'
								disabled={!!generatingTermId}
								onPress={() => setCorrectionTarget({
									targetType: 'term',
									targetId: term.term_id,
									title: term.text,
									initialValue: term.sense ?? '',
								})}
								themeId={themeId}
							/>
						</View>
					</CardBox>
				);
			})}

			<SectionTitle text='知识卡片' hint={`${snapshot.cards.length} 张`} themeId={themeId} />
			{snapshot.cards.length === 0 ? (
				<CardBox themeId={themeId}>
					<EmptyState text='还没有知识卡片。为一个术语点击“生成知识卡片”。' themeId={themeId} />
				</CardBox>
			) : snapshot.cards.map(card => {
				const gate = gateResultEvidence(card.evidence_ids);
				const needsReview = snapshot.needsReviewIds.includes(card.card_id) || card.needs_review || isNeedsReviewStatus(card.status);
				const keyPoints = describeList(card.key_points);
				const related = describeList(card.related);
				const prerequisites = describeList(card.prerequisites);
				const confusions = describeList(card.confusions);
				const emphasis = describeList(card.course_emphasis);
				return (
					<CardBox key={card.card_id} themeId={themeId}>
						<Text style={{ color: c.text, fontSize: (c.theme.fontSize ?? 15) + 1, fontWeight: '700', marginBottom: 2 }}>
							{card.term_text || card.term_id || '未命名卡片'}
						</Text>
						{card.definition ? (
							<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }}>{card.definition}</Text>
						) : null}
						{keyPoints.length > 0 ? (
							<View style={{ marginTop: 6 }}>
								<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, fontWeight: '600' }}>要点</Text>
								{keyPoints.map((point, index) => (
									<Text key={`${point}-${index}`} style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 20 }}>· {point}</Text>
								))}
							</View>
						) : null}
						{prerequisites.length > 0 ? (
							<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 4, lineHeight: 19 }}>前置：{prerequisites.join('；')}</Text>
						) : null}
						{related.length > 0 ? (
							<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2, lineHeight: 19 }}>关联：{related.join('；')}</Text>
						) : null}
						{confusions.length > 0 ? (
							<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2, lineHeight: 19 }}>易混：{confusions.join('；')}</Text>
						) : null}
						{emphasis.length > 0 ? (
							<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2, lineHeight: 19 }}>课程强调：{emphasis.join('；')}</Text>
						) : null}
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							<Badge text={gate.label} tone={gate.displayable ? 'ok' : 'danger'} themeId={themeId} />
							{card.difficulty ? <Badge text={`难度 ${card.difficulty}`} themeId={themeId} /> : null}
							{card.status ? <Badge text={verificationLabel(card.status)} tone={needsReview ? 'warn' : 'muted'} themeId={themeId} /> : null}
							{typeof card.version === 'number' ? <Badge text={`v${card.version}`} themeId={themeId} /> : null}
							{needsReview ? <Badge text='需复核' tone='warn' themeId={themeId} /> : null}
						</View>
						<EvidenceChips ids={gate.ids} themeId={themeId} onPress={id => onOpenEvidence(id)} />
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
							<ActionButton
								compact
								mode='text'
								label='修正卡片内容'
								onPress={() => setCorrectionTarget({
									targetType: 'card',
									targetId: card.card_id,
									title: card.term_text || card.term_id || card.card_id,
									initialValue: card.definition ?? '',
								})}
								themeId={themeId}
							/>
						</View>
					</CardBox>
				);
			})}

			<SectionTitle text='课堂问答' hint='带证据引用，否则拒答/标记证据不足' themeId={themeId} />
			<CardBox themeId={themeId}>
				<Field
					label='你的问题'
					value={qaQuestion}
					onChangeText={setQaQuestion}
					themeId={themeId}
					multiline
					placeholder='例如：老师说的“约束最优化”和上一讲的“无约束最优化”有什么关系？'
				/>
				<ActionButton
					label='提问并查找证据'
					disabled={asking || !qaQuestion.trim()}
					loading={asking}
					onPress={() => { void askQuestion(); }}
					themeId={themeId}
				/>
				{!qaAnswer ? (
					<EmptyState text='回答只会引用课堂上真实出现过的材料位置。没有证据引用的回答不会作为学习结果展示。' themeId={themeId} />
				) : qaGate && !qaGate.displayable ? (
					<View>
						<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>问题：{askedQuestion}</Text>
						<Notice
							type={qaGate.mode === 'refusal' ? 'info' : 'error'}
							text={qaGate.mode === 'refusal'
								? `已拒答：${qaGate.message || '该问题超出当前课堂材料范围，或材料不足以回答。'}`
								: `${qaGate.message}（该回答按证据契约不作为学习结果展示。）`}
							themeId={themeId}
						/>
						<Badge text={qaGate.label} tone='danger' themeId={themeId} />
					</View>
				) : (
					<View>
						<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>问题：{askedQuestion}</Text>
						<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, lineHeight: 22 }}>{qaAnswer?.answer || '（回答内容为空）'}</Text>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							<Badge text={qaGate?.label ?? '有证据引用'} tone='ok' themeId={themeId} />
						</View>
						{citations.map((citation, index) => {
							const id = typeof citation === 'string' ? citation : (citation?.evidence_id ?? citation?.evidenceId ?? '');
							const quote = typeof citation === 'object' && citation ? citation.quote : undefined;
							return (
								<Pressable
									key={`${id}-${index}`}
									onPress={() => onOpenEvidence(id, quote)}
									accessibilityRole='button'
									accessibilityLabel={`查看引证 ${index + 1} 的证据 ${id}`}
									style={{ backgroundColor: c.soft, borderColor: c.border, borderWidth: 1, borderRadius: 10, padding: 8, marginTop: 6 }}
								>
									<Text style={{ color: c.link, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, fontWeight: '600' }}>
										引证 {index + 1} · 查看证据
									</Text>
									{quote ? (
										<Text style={{ color: c.text, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, lineHeight: 18, marginTop: 2 }}>“{quote}”</Text>
									) : null}
									<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 2 }}>{id}</Text>
								</Pressable>
							);
						})}
					</View>
				)}
			</CardBox>

			<CorrectionModal
				key={correctionTarget?.targetId ?? 'none'}
				target={correctionTarget}
				themeId={themeId}
				onClose={() => setCorrectionTarget(null)}
				onDone={onCorrectionDone}
			/>
		</View>
	);
};
