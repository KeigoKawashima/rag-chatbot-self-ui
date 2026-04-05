
import { fixedFaq } from './fixedFaq.js';
import { dictionary } from './dictionary.js';
import { aiClient } from '../ai/aiClient.js';

export const engine = {
    process: async (query) => {
        if (!query || !query.trim()) {
            return await aiClient.answer(query);
        }

        // Layer 1: Fixed FAQ
        const faqResult = fixedFaq.match(query);
        if (faqResult.hit) {
            return faqResult.answer;
        }

        // Layer 2: Dictionary
        const dictResult = dictionary.match(query);
        if (dictResult.hit) {
            return dictResult.answer;
        }

        // Layer 3: AI (Fallback)
        return await aiClient.answer(query);
    }
};
