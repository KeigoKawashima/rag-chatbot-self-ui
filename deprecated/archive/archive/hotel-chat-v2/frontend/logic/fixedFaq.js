
import { FIXED_FAQS } from './responses.js';

export function resolveIntentIdFromLabel(label) {
    const faq = FIXED_FAQS.find(item => item.label === label);
    return faq ? faq.id : null;
}

export const fixedFaq = {
    match: (query) => {
        // Tier1 only accepts exact intent_id.
        const idMatch = FIXED_FAQS.find(faq => faq.id === query);
        if (idMatch) {
            return { hit: true, answer: idMatch.answer };
        }

        return { hit: false, answer: null };
    }
};
