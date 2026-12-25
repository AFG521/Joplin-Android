import * as React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Modal, Portal, TextInput } from 'react-native-paper';
import { themeStyle } from '../../global-style';
import { formatMs, validateQuoteSupport, verificationLabel } from '../../../learning/evidence';
import { getLearningService } from '../../../learning/service';
import type { Evidence } from '../../../learning/types';

export type LearningTab = 'home' | 'capture' | 'cards' | 'practice' | 'settings';

export const learningColors = (themeId: number) => {
	const theme = themeStyle(themeId);
	return {
		theme,
		page: theme.backgroundColor,
		card: theme.raisedBackgroundColor,
		soft: theme.backgroundColor3,
		text: theme.color,
		textSecondary: theme.colorFaded ?? theme.color3,
		border: theme.dividerColor,
		accent: theme.backgroundColor5,
		onAccent: theme.color5,
		danger: theme.destructiveColor,
		link: theme.urlColor,
	};
};

export const PageTitle: React.FC<{ text: string; sub?: string; themeId: number }> = ({ text, sub, themeId }) => {
	const c = learningColors(themeId);
	return (
		<View style={{ marginBottom: 10 }}>
			<Text style={{ color: c.text, fontSize: (c.theme.fontSizeLarger ?? 18) + 2, fontWeight: '700' }}>{text}</Text>
			{sub ? <Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginTop: 3, lineHeight: 19 }}>{sub}</Text> : null}
		</View>
	);
};

export const SectionTitle: React.FC<{ text: string; hint?: string; themeId: number }> = ({ text, hint, themeId }) => {
	const c = learningColors(themeId);
	return (
		<View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 14, marginBottom: 8 }}>
			<Text style={{ color: c.text, fontSize: (c.theme.fontSize ?? 16) + 1, fontWeight: '600' }}>{text}</Text>
			{hint ? <Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13 }}>{hint}</Text> : null}
		</View>
	);
};

export const CardBox: React.FC<{ children: React.ReactNode; themeId: number; style?: object }> = ({ children, themeId, style }) => {
	const c = learningColors(themeId);
	return (
		<View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }, style]}>
			{children}
		</View>
	);
};

export const Notice: React.FC<{ type?: 'error' | 'info' | 'success'; text: string | null; themeId: number }> = ({ type = 'error', text, themeId }) => {
	const c = learningColors(themeId);
	if (!text) return null;
	const color = type === 'error' ? c.danger : type === 'success' ? '#2e7d32' : c.textSecondary;
	const bg = type === 'error' ? 'rgba(198,40,40,0.10)' : type === 'success' ? 'rgba(46,125,50,0.10)' : c.soft;
	return (
		<View style={{ backgroundColor: bg, borderLeftWidth: 3, borderLeftColor: color, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 10 }}>
			<Text style={{ color, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 19 }}>{text}</Text>
		</View>
	);
};

export const Badge: React.FC<{ text: string; tone?: 'ok' | 'warn' | 'muted' | 'danger'; themeId: number }> = ({ text, tone = 'muted', themeId }) => {
	const c = learningColors(themeId);
	const colors: Record<string, { bg: string; fg: string }> = {
		ok: { bg: 'rgba(46,125,50,0.14)', fg: '#2e7d32' },
		warn: { bg: 'rgba(237,108,2,0.16)', fg: '#b25e00' },
		danger: { bg: 'rgba(198,40,40,0.14)', fg: c.danger },
		muted: { bg: c.soft, fg: c.textSecondary },
	};
	const chosen = colors[tone] ?? colors.muted;
	return (
		<View style={{ backgroundColor: chosen.bg, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, marginRight: 6, marginBottom: 4 }}>
			<Text style={{ color: chosen.fg, fontSize: (c.theme.fontSizeSmaller ?? 13) - 2, fontWeight: '600' }}>{text}</Text>
		</View>
	);
};

export const Field: React.FC<{
	label: string;
	value: string;
	onChangeText: (value: string) => void;
	themeId: number;
	placeholder?: string;
	multiline?: boolean;
	secureTextEntry?: boolean;
	keyboardType?: 'default' | 'number-pad' | 'url' | 'numeric';
	style?: object;
}> = ({ label, value, onChangeText, themeId, placeholder, multiline, secureTextEntry, keyboardType, style }) => {
	const c = learningColors(themeId);
	return (
		<TextInput
			mode='outlined'
			dense
			label={label}
			value={value}
			onChangeText={onChangeText}
			placeholder={placeholder}
			multiline={multiline}
			secureTextEntry={secureTextEntry}
			keyboardType={keyboardType ?? 'default'}
			autoCapitalize='none'
			autoCorrect={false}
			numberOfLines={multiline ? 3 : 1}
			style={[{ marginBottom: 8, backgroundColor: c.soft, fontSize: c.theme.fontSize ?? 15 }, style]}
			textColor={c.theme.normalText?.color ?? c.text}
			outlineColor={c.border}
			activeOutlineColor={c.accent}
		/>
	);
};

export const EmptyState: React.FC<{ text: string; themeId: number }> = ({ text, themeId }) => {
	const c = learningColors(themeId);
	return (
		<View style={{ paddingVertical: 18, alignItems: 'center' }}>
			<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, textAlign: 'center', lineHeight: 20 }}>{text}</Text>
		</View>
	);
};

export const LoadingRow: React.FC<{ themeId: number }> = ({ themeId }) => {
	const c = learningColors(themeId);
	return (
		<View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
			<ActivityIndicator size='small' color={c.accent} />
			<Text style={{ marginLeft: 8, color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13 }}>加载中…</Text>
		</View>
	);
};

export const ActionButton: React.FC<{
	label: string;
	onPress: () => void;
	themeId: number;
	mode?: 'contained' | 'outlined' | 'text';
	disabled?: boolean;
	loading?: boolean;
	compact?: boolean;
	style?: object;
}> = ({ label, onPress, themeId, mode = 'contained', disabled, loading, compact, style }) => {
	const c = learningColors(themeId);
	return (
		<Button
			mode={mode}
			onPress={onPress}
			disabled={disabled || loading}
			loading={loading}
			compact={compact}
			uppercase={false}
			style={[{ borderRadius: 10, marginBottom: 6 }, style]}
			contentStyle={{ paddingVertical: compact ? 2 : 4 }}
			labelStyle={{ fontSize: c.theme.fontSizeSmaller ?? 14 }}
			textColor={mode === 'contained' ? c.onAccent : c.accent}
			buttonColor={mode === 'contained' ? c.accent : undefined}
		>
			{label}
		</Button>
	);
};

export const EvidenceChips: React.FC<{
	ids: string[];
	themeId: number;
	onPress: (id: string) => void;
	emptyLabel?: string;
}> = ({ ids, themeId, onPress, emptyLabel = '证据不足（未核实）' }) => {
	const c = learningColors(themeId);
	if (!ids.length) return <Badge text={emptyLabel} tone='danger' themeId={themeId} />;
	return (
		<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
			{ids.map((id, index) => (
				<Pressable
					key={`${id}-${index}`}
					onPress={() => onPress(id)}
					accessibilityRole='button'
					accessibilityLabel={`查看证据 ${id}`}
					style={{ backgroundColor: c.soft, borderColor: c.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginBottom: 4 }}
				>
					<Text style={{ color: c.link, fontSize: (c.theme.fontSizeSmaller ?? 13) - 2 }}>引证 {index + 1} · 查看证据</Text>
				</Pressable>
			))}
		</View>
	);
};

export const EvidenceModal: React.FC<{
	evidenceId: string | null;
	citedQuote?: string;
	themeId: number;
	onClose: () => void;
}> = ({ evidenceId, citedQuote, themeId, onClose }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const [evidence, setEvidence] = React.useState<Evidence | null>(null);
	const [loading, setLoading] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	React.useEffect(() => {
		if (!evidenceId) {
			setEvidence(null);
			return;
		}
		let cancelled = false;
		setLoading(true);
		setError(null);
		setEvidence(null);
		service.fetchEvidence(evidenceId).then(result => {
			if (cancelled) return;
			setEvidence(result);
			if (!result) setError('服务器未返回该证据的详情。');
		}).catch(e => {
			if (cancelled) return;
			setError(e instanceof Error ? e.message : String(e));
		}).finally(() => {
			if (!cancelled) setLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [evidenceId, service]);

	const quoteSupported = evidence && citedQuote ? validateQuoteSupport(citedQuote, evidence) : null;

	return (
		<Portal>
			<Modal visible={!!evidenceId} onDismiss={onClose} contentContainerStyle={{ marginHorizontal: 14 }}>
				<View style={{ backgroundColor: c.card, borderRadius: 14, padding: 16, maxHeight: '80%' }}>
					<Text style={{ color: c.text, fontSize: (c.theme.fontSizeLarger ?? 18), fontWeight: '700', marginBottom: 4 }}>证据详情</Text>
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 10 }} numberOfLines={2}>{evidenceId}</Text>
					{loading ? <LoadingRow themeId={themeId} /> : null}
					{error ? <Notice text={error} themeId={themeId} /> : null}
					{evidence ? (
						<View>
							<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
								<Badge text={`关联材料 ${evidence.material_id ?? '未知'}`} themeId={themeId} />
								<Badge text={verificationLabel(evidence.verification_status)} tone={evidence.verification_status === 'verified' ? 'ok' : 'warn'} themeId={themeId} />
								{typeof evidence.confidence === 'number' ? <Badge text={`置信度 ${Math.round(evidence.confidence * 100)}%`} themeId={themeId} /> : null}
							</View>
							<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, lineHeight: 22, marginBottom: 8 }}>
								{evidence.quote || '（无引文）'}
							</Text>
							<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>
								{typeof evidence.time_start_ms === 'number' || typeof evidence.start_ms === 'number' || typeof evidence.time_ms === 'number'
									? `时间：${formatMs(evidence.time_start_ms ?? evidence.start_ms ?? evidence.time_ms ?? 0)}${typeof evidence.time_end_ms === 'number' ? `–${formatMs(evidence.time_end_ms)}` : ''}`
									: ''}
							</Text>
							{typeof evidence.page === 'number' ? (
								<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>页码：第 {evidence.page} 页</Text>
							) : null}
							{evidence.slide_id ? (
								<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>课件页：{evidence.slide_id}</Text>
							) : null}
							{typeof evidence.version === 'number' ? (
								<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 4 }}>版本：v{evidence.version}</Text>
							) : null}
							{citedQuote ? (
								<View style={{ marginTop: 8 }}>
									<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13 }}>结果引用的原句：</Text>
									<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, lineHeight: 21, marginTop: 2 }}>{citedQuote}</Text>
									<Badge
										text={quoteSupported ? '引文与证据原文一致' : '引文未在证据原文中找到，请核对'}
										tone={quoteSupported ? 'ok' : 'danger'}
										themeId={themeId}
									/>
								</View>
							) : null}
						</View>
					) : null}
					<ActionButton label='关闭' mode='outlined' onPress={onClose} themeId={themeId} style={{ marginTop: 10 }} />
				</View>
			</Modal>
		</Portal>
	);
};

export const Divider: React.FC<{ themeId: number }> = ({ themeId }) => {
	const c = learningColors(themeId);
	return <View style={{ height: 1, backgroundColor: c.border, marginVertical: 8 }} />;
};

const styles = StyleSheet.create({
	card: {
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: 12,
		padding: 12,
		marginBottom: 10,
	},
});
