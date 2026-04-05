
import { FIXED_FAQS } from './responses.js';

export const fixedFaq = {
    match: (query) => {
        // 1. Check exact match with label
        const labelMatch = FIXED_FAQS.find(faq => faq.label === query);
        if (labelMatch) {
            return { hit: true, answer: labelMatch.answer };
        }

        // 2. Check match with ID (for potential button clicks sending ID)
        const idMatch = FIXED_FAQS.find(faq => faq.id === query);
        if (idMatch) {
            return { hit: true, answer: idMatch.answer };
        }

        return { hit: false, answer: null };
    }
};
