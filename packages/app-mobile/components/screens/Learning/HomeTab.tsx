import * as React from 'react';
import { Pressable, Text, View } from 'react-native';
import { gatePracticeItem, gateResultEvidence, jobStatusLabel } from '../../../learning/evidence';
import type { LearningState } from '../../../learning/state';
import { ActionButton, Badge, CardBox, EvidenceChips, Notice, PageTitle, SectionTitle, learningColors, type LearningTab } from './ui';

interface Props {
	themeId: number;
	snapshot: LearningState;
	onGoTab: (tab: LearningTab) => void;
	onOpenEvidence: (id: string, quote?: string) => void;
}

export const HomeTab: React.FC<Props> = ({ themeId, snapshot, onGoTab, onOpenEvidence }) => {
	const c = learningColors(themeId);
	const uploaded = snapshot.queue.filter(item => item.status === 'uploaded');
	const pending = snapshot.queue.filter(item => item.status !== 'uploaded');
	const activeJobs = snapshot.jobs.filter(job => ['queued', 'running', 'pending'].includes(job.status));
	const recentCards = snapshot.cards.slice(0, 2);
	const recentPractices = snapshot.practices.slice(0, 2);
	const configured = !!snapshot.settings.serverUrl.trim();

	const stat = (label: string, value: string | number, tab: LearningTab, hint?: string) => (
		<Pressable
			key={label}
			onPress={() => onGoTab(tab)}
			accessibilityRole='button'
			accessibilityLabel={`${label} ${value}`}
			style={{ width: '31%', marginRight: '3.5%', marginBottom: 8, backgroundColor: c.soft, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 8, borderWidth: 1, borderColor: c.border }}
		>
			<Text style={{ color: c.text, fontSize: (c.theme.fontSizeLarger ?? 18) + 2, fontWeight: '700' }}>{value}</Text>
			<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2 }} numberOfLines={1}>{label}</Text>
			{hint ? <Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 3 }} numberOfLines={1}>{hint}</Text> : null}
		</Pressable>
	);

	return (
		<View>
			<PageTitle
				text='课堂证据链'
				sub='把课堂录音、课件与笔记收进一条可回溯的学习链：每个术语、卡片、练习和回答都能点开证据。'
				themeId={themeId}
			/>

			{!configured ? (
				<Notice
					type='info'
					themeId={themeId}
					text='还没有连接学习服务器：可以先把录音、图片和笔记保存在本机队列；上传前请先到“设置”填写服务器地址并同意上传。'
				/>
			) : null}

			{!snapshot.settings.lectureId.trim() ? (
				<Notice type='info' themeId={themeId} text='当前未设置讲次 ID（lecture_id），上传和处理前请先在“设置”中填写本讲的 lecture_id。' />
			) : null}

			<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
				{stat('本地材料', snapshot.queue.length, 'capture', `已上传 ${uploaded.length}`)}
				{stat('待上传', pending.length, 'capture', pending.length ? '含失败可重试' : '队列已清空')}
				{stat('进行中任务', activeJobs.length, 'capture')}
				{stat('术语', snapshot.terms.length, 'cards')}
				{stat('知识卡片', snapshot.cards.length, 'cards')}
				{stat('练习题', snapshot.practices.length, 'practice')}
			</View>

			<View style={{ flexDirection: 'row', marginTop: 2 }}>
				<View style={{ flex: 1, marginRight: 5 }}>
					<ActionButton label='采集课堂材料' onPress={() => onGoTab('capture')} themeId={themeId} />
				</View>
				<View style={{ flex: 1, marginLeft: 5 }}>
					<ActionButton label='术语与卡片' mode='outlined' onPress={() => onGoTab('cards')} themeId={themeId} />
				</View>
			</View>

			{activeJobs.length > 0 ? (
				<CardBox themeId={themeId} style={{ marginTop: 4 }}>
					<Text style={{ color: c.text, fontWeight: '600', marginBottom: 4 }}>正在处理</Text>
					{activeJobs.slice(0, 3).map(job => (
						<Text key={job.jobId} style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 2 }}>
							{job.kind === 'ingest' ? '解析材料' : job.kind === 'upload' ? '上传/处理' : '生成任务'} · {jobStatusLabel(job.status)}
							{typeof job.progress === 'number' ? ` ${Math.round(job.progress)}%` : ''}
						</Text>
					))}
				</CardBox>
			) : null}

			{snapshot.needsReviewIds.length > 0 ? (
				<Notice
					type='info'
					themeId={themeId}
					text={`有 ${snapshot.needsReviewIds.length} 个条目已提交修正，但状态仍是“需复核”；在复核完成前请不要把它们当作已核实结果。`}
				/>
			) : null}

			<SectionTitle text='最近生成的卡片' hint={snapshot.cards.length ? undefined : '还没有'} themeId={themeId} />
			{recentCards.length === 0 ? (
				<CardBox themeId={themeId}>
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20 }}>
						还没有知识卡片。先上传课堂材料并“开始处理”，再识别术语、生成卡片；没有证据引用的卡片不会被当作可用结果。
					</Text>
				</CardBox>
			) : recentCards.map(card => {
				const gate = gateResultEvidence(card.evidence_ids);
				return (
					<CardBox key={card.card_id} themeId={themeId}>
						<Text style={{ color: c.text, fontWeight: '700', fontSize: (c.theme.fontSize ?? 15) + 1, marginBottom: 2 }}>
							{card.term_text || card.term_id || '未命名卡片'}
						</Text>
						{card.definition ? (
							<Text style={{ color: c.text, fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }} numberOfLines={3}>{card.definition}</Text>
						) : null}
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							<Badge text={gate.label} tone={gate.displayable ? 'ok' : 'danger'} themeId={themeId} />
							{card.difficulty ? <Badge text={`难度 ${card.difficulty}`} themeId={themeId} /> : null}
							{snapshot.needsReviewIds.includes(card.card_id) || card.needs_review ? <Badge text='需复核' tone='warn' themeId={themeId} /> : null}
						</View>
						<EvidenceChips ids={gate.ids} themeId={themeId} onPress={id => onOpenEvidence(id)} />
					</CardBox>
				);
			})}

			<SectionTitle text='最近生成的练习' hint={snapshot.practices.length ? undefined : '还没有'} themeId={themeId} />
			{recentPractices.length === 0 ? (
				<CardBox themeId={themeId}>
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20 }}>
						还没有练习题。到“练习”页填写风格 ID 与主题，生成后会显示风格检查与证据引用。
					</Text>
				</CardBox>
			) : recentPractices.map(item => {
				const gate = gatePracticeItem(item);
				return (
					<CardBox key={item.practice_id} themeId={themeId}>
						<Text style={{ color: c.text, fontWeight: '600', fontSize: c.theme.fontSizeSmaller ?? 14, lineHeight: 21 }} numberOfLines={3}>{item.question}</Text>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
							<Badge text={gate.label} tone={gate.displayable ? 'ok' : 'danger'} themeId={themeId} />
						</View>
						<EvidenceChips ids={gate.ids} themeId={themeId} onPress={id => onOpenEvidence(id)} />
					</CardBox>
				);
			})}
		</View>
	);
};
