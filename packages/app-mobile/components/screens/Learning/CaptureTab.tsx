import * as React from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import {
	AudioQuality,
	IOSOutputFormat,
	getRecordingPermissionsAsync,
	requestNotificationPermissionsAsync,
	requestRecordingPermissionsAsync,
	setAudioModeAsync,
	type RecordingOptions,
	useAudioRecorder as useExpoAudioRecorder,
	useAudioRecorderState,
} from 'expo-audio';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { isCancel, pick } from '@react-native-documents/picker';
import { formatMs, jobStatusLabel, queueStatusLabel } from '../../../learning/evidence';
import { getLearningService, inferMaterialType, mimeTypeForName } from '../../../learning/service';
import type { LearningState, QueuedMaterial } from '../../../learning/state';
import { ActionButton, Badge, CardBox, EmptyState, Field, Notice, PageTitle, SectionTitle, learningColors } from './ui';

const recordingOptions: RecordingOptions = {
	extension: '.m4a',
	isMeteringEnabled: false,
	sampleRate: 44100,
	numberOfChannels: 2,
	bitRate: 64000,
	android: {
		extension: '.m4a',
		outputFormat: 'mpeg4',
		audioEncoder: 'aac',
	},
	ios: {
		extension: '.m4a',
		audioQuality: AudioQuality.MIN,
		outputFormat: IOSOutputFormat.MPEG4AAC,
		linearPCMBitDepth: 16,
		linearPCMIsBigEndian: false,
		linearPCMIsFloat: false,
	},
	web: {
		mimeType: 'audio/webm',
		bitsPerSecond: 128000,
	},
};

const resetAudioMode = async (): Promise<void> => {
	try {
		await setAudioModeAsync({
			allowsRecording: false,
			allowsBackgroundRecording: false,
			playsInSilentMode: false,
			shouldPlayInBackground: false,
		});
	} catch {
		// audio mode reset is best-effort
	}
};

const materialTypeLabel = (type: QueuedMaterial['materialType']): string => {
	switch (type) {
	case 'audio': return '录音';
	case 'image': return '图片';
	case 'pdf': return 'PDF 课件';
	case 'pptx': return 'PPTX 课件';
	case 'docx': return 'DOCX 文档';
	case 'note': return '文本笔记';
	default: return type;
	}
};

const sourceLabel = (source: QueuedMaterial['source']): string => {
	switch (source) {
	case 'recording': return '录音';
	case 'camera': return '拍照';
	case 'gallery': return '相册';
	case 'file': return '文件';
	case 'note': return '关键词笔记';
	default: return source;
	}
};

const pickerFallbackName = (name: string | null | undefined, mime: string | null | undefined): string => {
	if (name) return name;
	const type = (mime ?? '').toLowerCase();
	if (type.includes('pdf')) return `文件-${Date.now()}.pdf`;
	if (type.includes('presentation')) return `文件-${Date.now()}.pptx`;
	if (type.includes('word')) return `文件-${Date.now()}.docx`;
	if (type.startsWith('image/')) return `图片-${Date.now()}.jpg`;
	if (type.startsWith('audio/')) return `音频-${Date.now()}.m4a`;
	if (type.startsWith('text/')) return `笔记-${Date.now()}.txt`;
	return `文件-${Date.now()}`;
};

const dateLabel = (timestamp: number): string => {
	try {
		return new Date(timestamp).toLocaleString();
	} catch {
		return '';
	}
};

interface Props {
	themeId: number;
	snapshot: LearningState;
}

export const CaptureTab: React.FC<Props> = ({ themeId, snapshot }) => {
	const c = learningColors(themeId);
	const service = getLearningService();
	const recorder = useExpoAudioRecorder(recordingOptions);
	const recorderStatus = useAudioRecorderState(recorder, 250);
	const [isRecording, setIsRecording] = React.useState(false);
	const [busyAction, setBusyAction] = React.useState<string | null>(null);
	const [notice, setNotice] = React.useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
	const [noteText, setNoteText] = React.useState('');

	const consentHint = snapshot.settings.consentGranted
		? '已同意上传：新材料会保存到本地队列后自动上传。'
		: '尚未授权上传：材料只会保存在本地队列，点击“同意并上传”或到设置中授权后才会发送到服务器。';

	const doAction = async (key: string, action: () => Promise<void>, successMessage?: string): Promise<void> => {
		if (busyAction) return;
		setBusyAction(key);
		setNotice(null);
		try {
			await action();
			if (successMessage) setNotice({ type: 'success', text: successMessage });
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const startRecording = async (): Promise<void> => {
		if (busyAction) return;
		setBusyAction('record-start');
		setNotice(null);
		try {
			let permission = await getRecordingPermissionsAsync();
			if (!permission.granted) {
				permission = await requestRecordingPermissionsAsync();
				if (!permission.granted) throw new Error('未获得麦克风权限，无法录音。');
			}
			let allowsBackground = false;
			if (Platform.OS === 'android') {
				try {
					const notificationPermission = await requestNotificationPermissionsAsync();
					allowsBackground = !!notificationPermission.granted;
				} catch {
					allowsBackground = false;
				}
			}
			await setAudioModeAsync({
				allowsRecording: true,
				allowsBackgroundRecording: allowsBackground,
				playsInSilentMode: true,
				shouldPlayInBackground: true,
				interruptionMode: 'doNotMix',
			});
			await recorder.prepareToRecordAsync();
			recorder.record();
			setIsRecording(true);
			setNotice({
				type: 'info',
				text: allowsBackground
					? '正在录音（已请求通知权限，可在后台继续）。再次点击停止并保存。'
					: '正在录音。未授予通知权限时，切到后台可能中断录音。再次点击停止并保存。',
			});
		} catch (error) {
			setIsRecording(false);
			await resetAudioMode();
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const stopRecording = async (): Promise<void> => {
		if (busyAction) return;
		setBusyAction('record-stop');
		setNotice(null);
		try {
			await recorder.stop();
			const uri = recorder.uri;
			setIsRecording(false);
			await resetAudioMode();
			if (!uri) throw new Error('录音文件未生成，请重新录制。');
			const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
			const name = `录音-${stamp}.m4a`;
			await service.enqueueMaterial({
				source: 'recording',
				uri,
				name,
				mimeType: 'audio/mp4',
				materialType: 'audio',
			});
			setNotice({ type: 'success', text: '录音已保存到本地队列，可以继续采集或开始处理。' });
		} catch (error) {
			setIsRecording(false);
			await resetAudioMode();
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const pickImage = async (source: 'camera' | 'gallery'): Promise<void> => {
		if (busyAction) return;
		setBusyAction(source);
		setNotice(null);
		try {
			const options = { mediaType: 'photo' as const, selectionLimit: 1, quality: 0.8 };
			const result = source === 'camera' ? await launchCamera(options) : await launchImageLibrary(options);
			if (result.didCancel) return;
			if (result.errorCode) throw new Error(`无法获取图片：${result.errorMessage ?? result.errorCode}`);
			const asset = result.assets?.[0];
			if (!asset?.uri) throw new Error('未选择图片。');
			const name = asset.fileName || `照片-${Date.now()}.jpg`;
			const mimeType = asset.type || mimeTypeForName(name, undefined);
			await service.enqueueMaterial({ source, uri: asset.uri, name, mimeType, materialType: 'image' });
			setNotice({ type: 'success', text: '图片已保存到本地队列。' });
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const pickDocument = async (): Promise<void> => {
		if (busyAction) return;
		setBusyAction('file');
		setNotice(null);
		try {
			const [file] = await pick({ allowMultiSelection: false });
			if (!file) return;
			const name = pickerFallbackName(file.name, file.type);
			const mimeType = file.type ?? mimeTypeForName(name, undefined);
			const materialType = inferMaterialType(name, mimeType);
			await service.enqueueMaterial({ source: 'file', uri: file.uri, name, mimeType, materialType });
			setNotice({ type: 'success', text: '文件已保存到本地队列。' });
		} catch (error) {
			if (isCancel(error)) return;
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const saveNote = async (): Promise<void> => {
		if (busyAction) return;
		if (!noteText.trim()) {
			setNotice({ type: 'error', text: '请输入关键词笔记内容。' });
			return;
		}
		setBusyAction('note');
		setNotice(null);
		try {
			await service.enqueueTextNote(noteText);
			setNoteText('');
			setNotice({ type: 'success', text: '关键词笔记已保存到本地队列。' });
		} catch (error) {
			setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyAction(null);
		}
	};

	const confirmDelete = (item: QueuedMaterial): void => {
		Alert.alert(
			'删除本地材料',
			`确定从本地队列删除“${item.name}”吗？已上传到服务器的材料不会被删除。`,
			[
				{ text: '取消', style: 'cancel' },
				{
					text: '删除',
					style: 'destructive',
					onPress: () => {
						void doAction(`delete-${item.queueId}`, () => service.removeQueueItem(item.queueId), '已删除本地材料。');
					},
				},
			],
		);
	};

	const uploadedItems = snapshot.queue.filter(item => item.status === 'uploaded' && item.materialId);
	const uploadedIds = uploadedItems.map(item => item.materialId as string);
	const activeJobs = snapshot.jobs.filter(job => ['queued', 'running', 'pending'].includes(job.status));

	const startProcessing = async (): Promise<void> => {
		await doAction('ingest', async () => {
			const ids = await service.ingest(snapshot.settings.lectureId, uploadedIds);
			if (ids.length === 0) throw new Error('服务器未返回任务 ID，无法跟踪处理进度。');
		}, '材料处理任务已提交，下方会显示任务进度。');
	};

	const renderQueueItem = (item: QueuedMaterial) => {
		const statusTone: 'ok' | 'warn' | 'danger' = item.status === 'uploaded' ? 'ok' : item.status === 'failed' ? 'danger' : 'warn';
		const busy = !!busyAction;
		return (
			<CardBox key={item.queueId} themeId={themeId}>
				<View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4 }}>
					<Text style={{ flex: 1, color: c.text, fontWeight: '600', fontSize: c.theme.fontSize ?? 15, marginRight: 8 }} numberOfLines={2}>
						{item.name}
					</Text>
					<Badge text={queueStatusLabel(item.status)} tone={statusTone} themeId={themeId} />
				</View>
				<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
					<Badge text={materialTypeLabel(item.materialType)} themeId={themeId} />
					<Badge text={sourceLabel(item.source)} themeId={themeId} />
					<Badge
						text={item.consentGranted ? '已授权上传' : '未授权：仅本地保存'}
						tone={item.consentGranted ? 'ok' : 'warn'}
						themeId={themeId}
					/>
					{item.attempts > 0 ? <Badge text={`已尝试 ${item.attempts} 次`} tone={item.status === 'failed' ? 'danger' : 'muted'} themeId={themeId} /> : null}
					{item.materialId ? <Badge text={`材料 ID ${item.materialId}`} tone='ok' themeId={themeId} /> : null}
				</View>
				<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2 }}>
					{sourceLabel(item.source)} · {dateLabel(item.createdAt)}
				</Text>
				{item.error ? (
					<Text style={{ color: c.danger, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 4, lineHeight: 18 }}>{item.error}</Text>
				) : null}
				<View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
					{!item.consentGranted ? (
						<ActionButton
							compact
							mode='outlined'
							label='同意并上传'
							disabled={busy}
							loading={busyAction === `approve-${item.queueId}`}
							onPress={() => {
								void doAction(`approve-${item.queueId}`, () => service.approveUpload(item.queueId), '已同意上传，正在尝试上传。');
							}}
							themeId={themeId}
							style={{ marginRight: 8 }}
						/>
					) : null}
					{item.consentGranted && item.status !== 'uploaded' && item.status !== 'uploading' ? (
						<ActionButton
							compact
							mode='outlined'
							label='重试上传'
							disabled={busy}
							loading={busyAction === `retry-${item.queueId}`}
							onPress={() => {
								void doAction(`retry-${item.queueId}`, () => service.retryQueueItem(item.queueId), '已重新加入上传队列。');
							}}
							themeId={themeId}
							style={{ marginRight: 8 }}
						/>
					) : null}
					{item.status !== 'uploading' ? (
						<ActionButton
							compact
							mode='text'
							label='删除'
							disabled={busy}
							onPress={() => confirmDelete(item)}
							themeId={themeId}
						/>
					) : null}
				</View>
			</CardBox>
		);
	};

	return (
		<View>
			<PageTitle
				text='采集课堂材料'
				sub='录音、拍照、选文件或记下关键词，统一进入本地队列；上传前先确认已获得录音与拍摄授权。'
				themeId={themeId}
			/>

			<Notice type={snapshot.settings.consentGranted ? 'success' : 'info'} text={consentHint} themeId={themeId} />
			{notice ? <Notice type={notice.type} text={notice.text} themeId={themeId} /> : null}

			<CardBox themeId={themeId}>
				<Text style={{ color: c.text, fontWeight: '600', marginBottom: 8, fontSize: c.theme.fontSize ?? 15 }}>课堂录音</Text>
				{isRecording ? (
					<View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
						<Badge text='正在录音' tone='danger' themeId={themeId} />
						<Text style={{ color: c.text, fontSize: (c.theme.fontSizeLarger ?? 18), fontWeight: '700', marginLeft: 4 }}>
							{formatMs(Number(recorderStatus?.durationMillis ?? 0))}
						</Text>
					</View>
				) : (
					<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, marginBottom: 8 }}>
						录音会保存为 .m4a 文件到本机队列；切换底部页签不会中断录音。
					</Text>
				)}
				<ActionButton
					label={isRecording ? '停止录音并保存' : '开始录音'}
					mode={isRecording ? 'outlined' : 'contained'}
					disabled={!!busyAction && busyAction !== 'record-stop' && busyAction !== 'record-start'}
					loading={busyAction === 'record-start' || busyAction === 'record-stop'}
					onPress={() => {
						if (isRecording) void stopRecording();
						else void startRecording();
					}}
					themeId={themeId}
				/>
			</CardBox>

			<SectionTitle text='照片与课件' themeId={themeId} />
			<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
				<View style={{ width: '50%', paddingRight: 4 }}>
					<ActionButton
						label='拍照'
						mode='outlined'
						disabled={!!busyAction}
						loading={busyAction === 'camera'}
						onPress={() => { void pickImage('camera'); }}
						themeId={themeId}
					/>
				</View>
				<View style={{ width: '50%', paddingLeft: 4 }}>
					<ActionButton
						label='从相册选择'
						mode='outlined'
						disabled={!!busyAction}
						loading={busyAction === 'gallery'}
						onPress={() => { void pickImage('gallery'); }}
						themeId={themeId}
					/>
				</View>
				<View style={{ width: '50%', paddingRight: 4 }}>
					<ActionButton
						label='选择文件'
						mode='outlined'
						disabled={!!busyAction}
						loading={busyAction === 'file'}
						onPress={() => { void pickDocument(); }}
						themeId={themeId}
					/>
				</View>
			</View>
			<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2, marginBottom: 4 }}>
				支持录音、图片、PDF、PPTX、DOCX 与文本文件；不支持的类型会被拒绝并提示。
			</Text>

			<SectionTitle text='关键词笔记' themeId={themeId} />
			<Field
				label='课堂关键词或短笔记'
				value={noteText}
				onChangeText={setNoteText}
				themeId={themeId}
				multiline
				placeholder='例如：拉格朗日乘子法、KKT 条件、约束最优化……'
			/>
			<ActionButton
				label='保存为文本笔记并加入队列'
				disabled={!!busyAction || !noteText.trim()}
				loading={busyAction === 'note'}
				onPress={() => { void saveNote(); }}
				themeId={themeId}
			/>

			<SectionTitle text='本地材料队列' hint={`${snapshot.queue.length} 份`} themeId={themeId} />
			{snapshot.queue.length === 0 ? (
				<CardBox themeId={themeId}>
					<EmptyState text='还没有材料。可以开始一段录音，或拍摄课件、选择文件。' themeId={themeId} />
				</CardBox>
			) : snapshot.queue.map(renderQueueItem)}

			<SectionTitle text='材料处理任务' hint={`${activeJobs.length} 个进行中`} themeId={themeId} />
			<CardBox themeId={themeId}>
				<Text style={{ color: c.textSecondary, fontSize: c.theme.fontSizeSmaller ?? 13, lineHeight: 20, marginBottom: 8 }}>
					已上传成功的材料共 {uploadedItems.length} 份。点击“开始处理”后，服务器会抽取材料、生成课堂时间轴与结构笔记；处理后才能生成术语、卡片与问答。
				</Text>
				<ActionButton
					label={uploadedItems.length ? `开始处理已上传材料（${uploadedItems.length}）` : '开始处理（请先上传材料）'}
					disabled={!!busyAction || uploadedItems.length === 0 || !snapshot.settings.lectureId.trim()}
					loading={busyAction === 'ingest'}
					onPress={() => { void startProcessing(); }}
					themeId={themeId}
				/>
				<ActionButton
					label='刷新任务状态'
					mode='outlined'
					disabled={snapshot.jobs.length === 0}
					onPress={() => {
						setNotice({ type: 'info', text: '正在刷新任务状态…' });
						void service.pollJobs();
					}}
					themeId={themeId}
				/>
				{snapshot.jobs.length === 0 ? (
					<EmptyState text='提交材料处理后，这里会显示任务阶段、进度和错误原因。' themeId={themeId} />
				) : snapshot.jobs.slice(0, 8).map(job => (
					<View key={job.jobId} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6, marginTop: 6 }}>
						<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
							<Badge text={job.kind === 'ingest' ? '材料处理' : job.kind === 'upload' ? '上传处理' : '异步任务'} themeId={themeId} />
							<Badge
								text={jobStatusLabel(job.status)}
								tone={job.status === 'succeeded' ? 'ok' : job.status === 'failed' || job.status === 'canceled' ? 'danger' : 'warn'}
								themeId={themeId}
							/>
							{typeof job.progress === 'number' ? <Badge text={`进度 ${Math.round(job.progress)}%`} themeId={themeId} /> : null}
						</View>
						<Text style={{ color: c.textSecondary, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1 }}>
							{job.jobId}{job.stage ? ` · 阶段：${job.stage}` : ''}
						</Text>
						{job.error ? <Text style={{ color: c.danger, fontSize: (c.theme.fontSizeSmaller ?? 13) - 1, marginTop: 2 }}>{job.error}</Text> : null}
					</View>
				))}
			</CardBox>
		</View>
	);
};
