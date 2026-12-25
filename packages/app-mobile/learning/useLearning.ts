import { useSyncExternalStore } from 'react';
import { getLearningService } from './service';
import type { LearningState } from './state';

export const useLearningState = (): LearningState => {
	const service = getLearningService();
	return useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
};
