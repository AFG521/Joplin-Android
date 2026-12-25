import * as React from 'react';
import { Text, View } from 'react-native';
import { describeStyleCheck, gatePracticeItem, verificationLabel } from '../../../learning/evidence';
import { getLearningService } from '../../../learning/service';
import type { LearningState } from '../../../learning/state';
import type { PracticeGenerateResponse, StyleCheck } from '../../../learning/types';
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

const valueLabel = (value: unknown): string => {
	if (value === null || value === undefined) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
};

interface Props {
	themeId: number;
	snapshot: LearningState;
	onOpenEvidence: (id: string, quote?: string) => void;
}

export const PracticeTab: React.FC<Props> = ({ themeId, snapshot, onOpenEvidence }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const [styleId, setStyleId] = React.useState(snapshot.settings.styleId);
	const [topic, setTopic] = React.useState('');
	const [countText, setCountText] = React.useState('3');
	const [generating, setGenerating] = React.useState(false);
	const [notice, setNotice] = React.useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
	const [lastResponse, setLastResponse] = React.useState<PracticeGenerateResponse | null>(null);

	React.useEffect(() => {
		if (!styleId && snapshot.settings.styleId) setStyleId(snapshot.settings.styleId);
	}, [snapshot.settings.styleId, styleId]);

	const generate = async (): Promise<void> => {
		if (generating) return;
		setNotice(null);
		const parsedCount = Number.parseInt(countText, 10);
		if (!Number.isFinite(parsedCount) || parsedCount < 1) {
			setNotice({ type: 'error', text: '题目数量需要是 1–10 的整数。' });
			return;
		}
		setGenerating(true);
		try {
			const response = await service.generatePractice({ styleId, topic, count: parsedCount });
			setLastResponse(response);
			const items = response.items ?? [];
			if (items.length === 0) {
				setNotice({ type: 'error', text: '请求成功，但没有返回可用的练习题目。' });
			} else {
				setNotice({
					type: 'success',
					text: `已生成 ${items.length} 道练习。请先看每题的证据引用与风格/非照抄检查。`,
				});
			}
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setGenerating(false);
		}
	};

	return (
		<View>
			<PageTitle
				text='课堂练习'
				sub='按课程风格与主题生成练习；每题都要有 evidence_ids，否则只显示“证据不足”，不展示题干与参考答案。'
				themeId={themeId}
			/>

			{notice ? <Notice type={notice.type} text={notice.text} themeId={themeId} /> : null}

			<CardBox themeId={themeId}>
				<Field
					label='风格 ID（style_id）'
					value={styleId}
					onChangeText={setStyleId}
					themeId={themeId}
					placeholder='默认使用设置中的 style_id'
				/>
				<Field
					label='练习主题'
					value={topic}
					onChangeText={setTopic}
					themeId={themeId}
					placeholder='例如：约束最优化与拉格朗日乘子法'
				/>
				<Field
					label='题目数量（1–10）'
					value={countText}
					onChangeText={setCountText}
					themeId={themeId}
					keyboardType='number-pad'
				/>
				<ActionButton
					label='生成练习'
					disabled={generating || !topic.trim() || !styleId.trim()}
					loading={generating}
					onPress={() => { void generate(); }}
					themeId={themeId}
				/>
			</CardBox>

			{lastResponse ? (
				<View>
					<SectionTitle text='本次风格检查' themeId={themeId} />
					<CardBox themeId={themeId}>
						<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }}>
							风格检查：{describeStyleCheck(lastResponse.style_check as StyleCheck)}
						</Text>
						{lastResponse.verification !== undefined && lastResponse.verification !== null ? (
							<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginTop: 4 }}>
								核验结果：{describeStyleCheck(lastResponse.verification as StyleCheck)}
							</Text>
						) : null}
					</CardBox>
				</View>
			) : null}

			<SectionTitle text='题目列表' hint={`${snapshot.practices.length} 题`} themeId={themeId} />
			{snapshot.practices.length === 0 ? (
				<CardBox themeId={themeId}>
					<EmptyState text='还没有练习题。填写主题并生成；生成前请先在设置中完成服务器与讲次配置。' themeId={themeId} />
				</CardBox>
			) : snapshot.practices.map((item, index) => {
				const gate = gatePracticeItem(item);
				const needsReview = snapshot.needsReviewIds.includes(item.practice_id);
				if (!gate.displayable) {
					return (
						<CardBox key={item.practice_id} themeId={themeId}>
							<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, fontWeight: '600', marginBottom: 6 }}>
								第 {index + 1} 题
							</Text>
							<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
								<Badge text={gate.label} tone='danger' themeId={themeId} />
							</View>
							<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20 }}>
								该题没有 evidence_ids，题干与参考答案不作为学习结果展示。
							</Text>
						</CardBox>
					);
				}
				return (
					<CardBox key={item.practice_id} themeId={themeId}>
						<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
							<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, fontWeight: '600' }}>第 {index + 1} 题</Text>
							<Badge text={gate.label} tone='ok' themeId={themeId} />
						</View>
						<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }}>{item.question}</Text>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							{item.difficulty ? <Badge text={`难度 ${valueLabel(item.difficulty)}`} themeId={themeId} /> : null}
							{item.emphasis_match !== undefined && item.emphasis_match !== null ? <Badge text={`重点覆盖 ${valueLabel(item.emphasis_match)}`} themeId={themeId} /> : null}
							{item.verification_status ? <Badge text={verificationLabel(item.verification_status)} tone={item.verification_status === 'verified' ? 'ok' : 'warn'} themeId={themeId} /> : null}
							{needsReview ? <Badge text='需复核' tone='warn' themeId={themeId} /> : null}
						</View>
						<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, lineHeight: 19, marginTop: 4 }}>
							风格检查：{describeStyleCheck(item.style_check)}
						</Text>
						<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, lineHeight: 19, marginTop: 2 }}>
							非照抄检查：{describeStyleCheck(item.non_copy_check)}
						</Text>
						<EvidenceChips ids={gate.ids} themeId={themeId} onPress={id => onOpenEvidence(id)} />
						<View style={{ marginTop: 8, backgroundColor: c.soft, borderRadius: 8, padding: 8 }}>
							<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, fontWeight: '600', marginBottom: 2 }}>参考答案</Text>
							<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }}>{item.reference_answer || '（没有参考答案）'}</Text>
						</View>
					</CardBox>
				);
			})}
		</View>
	);
};
