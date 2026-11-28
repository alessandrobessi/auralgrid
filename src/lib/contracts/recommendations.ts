/**
 * Recommendation DTO (roadmap §10.2, AG-039).
 */

import type { Recommendation, RecommendationText } from '../core/adaptive/recommendations.js';
import type { ExerciseConfig } from '../core/exercises/types.js';

export interface RecommendationDto {
	recommendation: Recommendation;
	text: RecommendationText;
	/** Configuration of the session the Start button creates (always adaptive). */
	config: ExerciseConfig;
	/** Trailing days of evidence considered. */
	windowDays: number;
}
