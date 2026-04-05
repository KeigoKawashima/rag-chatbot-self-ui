
import { fixedFaq } from './fixedFaq.js';
import { aiClient } from '../ai/aiClient.js';

export function createEngine(deps) {
    const { fixedFaq, aiClient } = deps;

    return {
        process: async (query, meta = {}) => {
            if (!query || !query.trim()) {
                return await aiClient.answer(query, meta);
            }

            const source = meta && meta.source ? meta.source : 'text';

            // Layer 1: Fixed FAQ (button intent_id only)
            if (source === 'button') {
                const intentId = meta && typeof meta.intentId === 'string' ? meta.intentId : '';
                const faqResult = fixedFaq.match(intentId);
                if (faqResult.hit) {
                    return faqResult.answer;
                }
            }

            // Layer 2: AI (Fallback)
            return await aiClient.answer(query, meta);
        }
    };
}

export const engine = createEngine({ fixedFaq, aiClient });
