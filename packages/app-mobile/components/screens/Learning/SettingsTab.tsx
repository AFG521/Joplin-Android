import * as React from 'react';
import { Alert, Text, View } from 'react-native';
import { Switch } from 'react-native-paper';
import { APP_NAME, APP_NAME_ZH, APP_TAGLINE, PLAN_VERSION, UPSTREAM_LICENSE, UPSTREAM_NAME } from '../../../learning/brand';
import { getLearningService } from '../../../learning/service';
import type { LearningSettings } from '../../../learning/state';
import {
	ActionButton,
	CardBox,
	Field,
	Notice,
	PageTitle,
	SectionTitle,
	learningColors,
} from './ui';

interface Props {
	themeId: number;
	settings: LearningSettings;
	loaded: boolean;
}

export const SettingsTab: React.FC<Props> = ({ themeId, settings, loaded }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const [local, setLocal] = React.useState<LearningSettings>(settings);
	const [saving, setSaving] = React.useState(false);
	const [testing, setTesting] = React.useState(false);
	const [notice, setNotice] = React.useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
	const syncedRef = React.useRef(false);

	React.useEffect(() => {
		if (loaded && !syncedRef.current) {
			syncedRef.current = true;
			setLocal(settings);
		}
	}, [loaded, settings]);

	const patch = (key: keyof LearningSettings, value: string | boolean): void => {
		setLocal(prev => ({ ...prev, [key]: value }));
	};

	const save = async (): Promise<void> => {
		if (saving) return;
		setNotice(null);
		setSaving(true);
		try {
			await service.updateSettings(local);
			syncedRef.current = true;
			setNotice({ type: 'success', text: '设置已保存到本机。已排队的材料会在网络可用时按新设置继续上传。' });
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setSaving(false);
		}
	};

	const test = async (): Promise<void> => {
		if (testing) return;
		setNotice(null);
		setTesting(true);
		try {
			await service.updateSettings(local);
			syncedRef.current = true;
			const result = await service.testConnection();
			setNotice({ type: 'success', text: result || '连接成功。' });
		} catch (error) {
			setNotice({ type: 'error', text: `连接测试失败：${error instanceof Error ? error.message : String(error)}` });
		} finally {
			setTesting(false);
		}
	};

	const clear = (): void => {
		Alert.alert(
			'清除本机学习数据',
			'会删除本机保存的队列、任务、术语、卡片、练习与证据缓存，服务器上的数据不会删除。设置也会一并清空。',
			[
				{ text: '取消', style: 'cancel' },
				{
					text: '清除',
					style: 'destructive',
					onPress: () => {
						void (async () => {
							try {
								await service.clearLocalData();
								syncedRef.current = false;
								setLocal(service.getSnapshot().settings);
								setNotice({ type: 'info', text: '本机学习数据已清除。' });
							} catch (error) {
								setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
							}
						})();
					},
				},
			],
		);
	};

	return (
		<View>
			<PageTitle
				text='学习设置'
				sub='配置学习服务、讲次与上传授权。没有服务器的材料仍可先保存在本机队列中，但不会自动上传。'
				themeId={themeId}
			/>

			{notice ? <Notice type={notice.type} text={notice.text} themeId={themeId} /> : null}

			<SectionTitle text='服务与讲次' themeId={themeId} />
			<CardBox themeId={themeId}>
				<Field
					label='服务地址（server_url）'
					value={local.serverUrl}
					onChangeText={value => patch('serverUrl', value)}
					themeId={themeId}
					placeholder='例如 http://192.168.1.20:8000'
					keyboardType='url'
				/>
				<Field
					label='访问令牌（token，可选）'
					value={local.token}
					onChangeText={value => patch('token', value)}
					themeId={themeId}
					secureTextEntry
					placeholder='Bearer token；本地开发可留空'
				/>
				<Field
					label='课程 ID（course_id，可选）'
					value={local.courseId}
					onChangeText={value => patch('courseId', value)}
					themeId={themeId}
					placeholder='用于查询讲次与上传归属'
				/>
				<Field
					label='讲次 ID（lecture_id，必填）'
					value={local.lectureId}
					onChangeText={value => patch('lectureId', value)}
					themeId={themeId}
					placeholder='材料上传与证据校验都依赖讲次 ID'
				/>
				<Field
					label='练习风格 ID（style_id，可选）'
					value={local.styleId}
					onChangeText={value => patch('styleId', value)}
					themeId={themeId}
					placeholder='留空时练习页需要手动填写'
				/>
				<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, lineHeight: 18, marginBottom: 8 }}>
					提示：支持 PDF / PPTX / DOCX 课件、课堂图片、录音（.m4a）与文本笔记。服务器地址会按 http/https 规范处理；请在同一网络下访问。
				</Text>
				<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
					<ActionButton
						label='保存设置'
						loading={saving}
						disabled={testing}
						onPress={() => { void save(); }}
						themeId={themeId}
						style={{ marginRight: 8, marginBottom: 8 }}
					/>
					<ActionButton
						label='保存并测试连接'
						mode='outlined'
						loading={testing}
						disabled={saving || !local.serverUrl.trim()}
						onPress={() => { void test(); }}
						themeId={themeId}
						style={{ marginBottom: 8 }}
					/>
				</View>
			</CardBox>

			<SectionTitle text='上传授权与隐私' themeId={themeId} />
			<CardBox themeId={themeId}>
				<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
					<View style={{ flex: 1, marginRight: 12 }}>
						<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, fontWeight: '600' }}>允许上传课堂材料</Text>
						<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginTop: 2 }}>
							我会先确认录音已征得授课方与在场人员同意。关闭后新采集的材料只会留在本机队列，不会上传到服务器；已有材料不会自动撤回。
						</Text>
					</View>
					<Switch
						value={local.consentGranted}
						onValueChange={value => patch('consentGranted', value)}
						color={c.accent}
					/>
				</View>
			</CardBox>

			<SectionTitle text='本机数据' themeId={themeId} />
			<CardBox themeId={themeId}>
				<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginBottom: 8 }}>
					本机保存了待上传队列、任务状态、术语/卡片/练习缓存与证据缓存；所有数据默认保存在应用私有目录中，不进入 {UPSTREAM_NAME} 笔记同步。
				</Text>
				<ActionButton
					label='清除本机学习数据'
					mode='outlined'
					onPress={clear}
					themeId={themeId}
				/>
			</CardBox>

			<SectionTitle text='关于' themeId={themeId} />
			<CardBox themeId={themeId}>
				<Text style={{ color: c.text, fontSize: c.theme.fontSize ?? 15, fontWeight: '600', marginBottom: 4 }}>
					{APP_NAME}（{APP_NAME_ZH}）· {APP_TAGLINE}
				</Text>
				<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginBottom: 6 }}>
					基于 {UPSTREAM_NAME} Android 上游定制构建（{UPSTREAM_LICENSE} 许可），保留上游 LICENSE、版权声明与致谢；本应用不是 {UPSTREAM_NAME} 官方发布，也不以 {UPSTREAM_NAME} 名称或图标作为产品标识。
				</Text>
				<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginBottom: 6 }}>
					学习模块按 {PLAN_VERSION} 方案实现：课堂材料采集与本地队列、术语识别、知识卡片、证据回溯、风格练习与修正传播，所有学习结果均受证据契约约束。
				</Text>
				<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20 }}>
					开源合规：发布修改后的源代码与构建说明；第三方组件及其许可证见仓库的 OPEN_SOURCE.md 与 NOTICE.md。
				</Text>
			</CardBox>
		</View>
	);
};
