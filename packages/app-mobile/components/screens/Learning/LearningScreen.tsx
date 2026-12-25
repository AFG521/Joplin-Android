import * as React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Dispatch } from 'redux';
import Icon from '../../Icon';
import { APP_NAME_ZH, APP_TAGLINE } from '../../../learning/brand';
import { useLearningState } from '../../../learning/useLearning';
import { getLearningService } from '../../../learning/service';
import { CaptureTab } from './CaptureTab';
import { CardsTab } from './CardsTab';
import { HomeTab } from './HomeTab';
import { PracticeTab } from './PracticeTab';
import { SettingsTab } from './SettingsTab';
import {
	EvidenceModal,
	LoadingRow,
	learningColors,
	type LearningTab,
} from './ui';

interface Props {
	themeId: number;
	dispatch: Dispatch;
}

const TABS: { key: LearningTab; label: string }[] = [
	{ key: 'home', label: '概览' },
	{ key: 'capture', label: '采集' },
	{ key: 'cards', label: '术语/卡片' },
	{ key: 'practice', label: '练习' },
	{ key: 'settings', label: '设置' },
];

export const LearningScreen: React.FC<Props> = ({ themeId, dispatch }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const snapshot = useLearningState();
	const [tab, setTab] = React.useState<LearningTab>('home');
	const [evidenceTarget, setEvidenceTarget] = React.useState<{ id: string; quote?: string } | null>(null);

	React.useEffect(() => {
		void service.load().catch(() => undefined);
	}, [service]);

	const openEvidence = (id: string, quote?: string): void => {
		if (!id) return;
		setEvidenceTarget({ id, quote });
	};

	const scrollRef = React.useRef<ScrollView>(null);

	return (
		<View style={{ flex: 1, backgroundColor: c.page }}>
			<View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 }}>
				<Pressable
					onPress={() => dispatch({ type: 'SIDE_MENU_OPEN', source: 'Learning' })}
					accessibilityRole='button'
					accessibilityLabel='打开侧边栏'
					style={{ padding: 6, marginRight: 4 }}
				>
					<Icon name='ionicon menu' style={{ color: c.text, fontSize: 24 }} accessibilityLabel={null} />
				</Pressable>
				<Text style={{ color: c.text, fontSize: (c.theme.fontSize ?? 15) + 2, fontWeight: '700' }}>{APP_NAME_ZH}</Text>
				<Text style={{ color: c.textSecondary, fontSize: 11, marginLeft: 8 }}>{APP_TAGLINE}</Text>
			</View>

			<View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} ref={scrollRef}>
					{TABS.map(item => {
						const active = tab === item.key;
						return (
							<Pressable
								key={item.key}
								onPress={() => setTab(item.key)}
								accessibilityRole='tab'
								accessibilityState={{ selected: active }}
								style={{
									paddingVertical: 6,
									paddingHorizontal: 12,
									borderRadius: 18,
									marginRight: 6,
									backgroundColor: active ? c.accent : c.soft,
								}}
							>
								<Text style={{ color: active ? c.onAccent : c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, fontWeight: active ? '600' : '400' }}>
									{item.label}
								</Text>
							</Pressable>
						);
					})}
				</ScrollView>
			</View>

			<ScrollView
				style={{ flex: 1 }}
				contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 36 }}
				keyboardShouldPersistTaps='handled'
			>
				{!snapshot.loaded ? (
					<LoadingRow themeId={themeId} />
				) : tab === 'home' ? (
					<HomeTab
						themeId={themeId}
						snapshot={snapshot}
						onGoTab={setTab}
						onOpenEvidence={openEvidence}
					/>
				) : tab === 'capture' ? (
					<CaptureTab themeId={themeId} snapshot={snapshot} />
				) : tab === 'cards' ? (
					<CardsTab themeId={themeId} snapshot={snapshot} onOpenEvidence={openEvidence} />
				) : tab === 'practice' ? (
					<PracticeTab themeId={themeId} snapshot={snapshot} onOpenEvidence={openEvidence} />
				) : (
					<SettingsTab themeId={themeId} settings={snapshot.settings} loaded={snapshot.loaded} />
				)}
			</ScrollView>

			<EvidenceModal
				evidenceId={evidenceTarget?.id ?? null}
				citedQuote={evidenceTarget?.quote}
				themeId={themeId}
				onClose={() => setEvidenceTarget(null)}
			/>
		</View>
	);
};

export default LearningScreen;
