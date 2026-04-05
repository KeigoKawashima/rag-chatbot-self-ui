
import { FIXED_FAQS } from './responses.js';

const DICTIONARY = {
    "check_time": ["チェックイン", "チェックアウト", "入室", "退室", "何時"],
    "early_checkin": ["アーリー", "早く", "前倒し", "早め"],
    "amenities": ["アメニティ", "設備", "備品", "タオル", "シャンプー", "ドライヤー", "キッチン", "冷蔵庫", "電子レンジ"],
    "parking": ["駐車場", "パーキング", "車", "駐車", "何台"]
};

export const dictionary = {
    match: (query) => {
        for (const [infoId, keywords] of Object.entries(DICTIONARY)) {
            if (keywords.some(keyword => query.includes(keyword))) {
                const faq = FIXED_FAQS.find(f => f.id === infoId);
                if (faq) {
                    return { hit: true, answer: faq.answer };
                }
            }
        }
        return { hit: false, answer: null };
    }
};
