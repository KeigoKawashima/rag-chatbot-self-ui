import { createIsolatedResultFinalizerHelpers } from '../src/answerer/isolatedResultFinalizer.js';

const { finalizeIsolatedResult } = createIsolatedResultFinalizerHelpers({
  buildTier3Fixed: () => ({
    answer: 'この件についてはこの場では確認できませんでした。',
    decision_type: 'escalation',
    escalation_mode: 'full_contact',
  }),
  sanitizeAnswerText: (text) => String(text || '').trim(),
});

const input = {
  answer: '当施設にはプロジェクターが2台あり、2階リビングではスクリーンをご利用いただけます。',
  decision_type: 'answer',
  escalation_mode: 'partial_answer_with_contact',
  debug_retrieval: {
    generation_handoff: {
      unsupported_items: [
        {
          label: '音響設備の詳細',
          escalation_label: '音響設備',
        },
      ],
    },
  },
};

const actual = finalizeIsolatedResult(input, {
  supportEmail: '',
  incomingStreak: 0,
  isSubcall: false,
});

const pass =
  /プロジェクター/.test(actual.answer) &&
  /音響設備についてはこの場では確認できませんでした。/.test(actual.answer);

const emergencyFaq = finalizeIsolatedResult(
  {
    answer: '予約変更・予約確認・滞在中のお問い合わせは、運営までメールでご連絡ください。\n連絡先は welcomeguests001@gmail.com です。',
    decision_type: 'answer',
    escalation_mode: 'none',
    support_assessment: 'faq_tier1',
    decision_reasons: ['faq_tier1_selector_1_hit'],
  },
  {
    supportEmail: 'welcomeguests001@gmail.com',
    incomingStreak: 0,
    isSubcall: false,
  },
);

const emergencyPass = /welcomeguests001@gmail\.com/.test(emergencyFaq.answer);

console.log(
  JSON.stringify(
    {
      pass: pass && emergencyPass,
      answer: actual.answer,
      emergency_answer: emergencyFaq.answer,
    },
    null,
    2,
  ),
);
