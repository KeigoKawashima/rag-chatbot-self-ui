import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from './engine.js';

test('button + intentId triggers Tier1 fixed FAQ', async () => {
    const calls = { fixedFaq: 0, ai: 0 };
    const engine = createEngine({
        fixedFaq: {
            match: (query) => {
                calls.fixedFaq += 1;
                assert.equal(query, 'early_checkin');
                return { hit: true, answer: 'TIER1_ANSWER' };
            }
        },
        aiClient: {
            answer: async () => {
                calls.ai += 1;
                return 'AI_ANSWER';
            }
        }
    });

    const result = await engine.process('アーリーチェックイン', {
        source: 'button',
        intentId: 'early_checkin'
    });
    assert.equal(result, 'TIER1_ANSWER');
    assert.equal(calls.fixedFaq, 1);
    assert.equal(calls.ai, 0);
});

test('text input does not trigger Tier1 and calls AI fallback', async () => {
    const calls = { fixedFaq: 0, ai: 0 };
    const engine = createEngine({
        fixedFaq: {
            match: () => {
                calls.fixedFaq += 1;
                return { hit: true, answer: 'SHOULD_NOT_USE' };
            }
        },
        aiClient: {
            answer: async (query) => {
                calls.ai += 1;
                return `AI:${query}`;
            }
        }
    });

    const result = await engine.process('チェックインは何時？', { source: 'text' });
    assert.equal(result, 'AI:チェックインは何時？');
    assert.equal(calls.fixedFaq, 0);
    assert.equal(calls.ai, 1);
});

test('metaなしは text 扱いで Tier1 をスキップし AI fallback する', async () => {
    const calls = { fixedFaq: 0, ai: 0 };
    const engine = createEngine({
        fixedFaq: {
            match: () => {
                calls.fixedFaq += 1;
                return { hit: true, answer: 'SHOULD_NOT_USE' };
            }
        },
        aiClient: {
            answer: async (query) => {
                calls.ai += 1;
                return `AI:${query}`;
            }
        }
    });

    const fromNoMeta = await engine.process('メタなしの質問');
    assert.equal(fromNoMeta, 'AI:メタなしの質問');
    assert.equal(calls.fixedFaq, 0);
    assert.equal(calls.ai, 1);
});

test('button without intentId does not trigger Tier1 answer', async () => {
    const calls = { fixedFaq: 0, ai: 0 };
    const engine = createEngine({
        fixedFaq: {
            match: (query) => {
                calls.fixedFaq += 1;
                assert.equal(query, '');
                return { hit: false, answer: null };
            }
        },
        aiClient: {
            answer: async () => {
                calls.ai += 1;
                return 'AI';
            }
        }
    });

    const result = await engine.process('ラベルだけ', { source: 'button' });
    assert.equal(result, 'AI');
    assert.equal(calls.fixedFaq, 1);
    assert.equal(calls.ai, 1);
});

test('text input with intentId still does not trigger Tier1', async () => {
    const calls = { fixedFaq: 0, ai: 0 };
    const engine = createEngine({
        fixedFaq: {
            match: () => {
                calls.fixedFaq += 1;
                return { hit: true, answer: 'SHOULD_NOT_USE' };
            }
        },
        aiClient: {
            answer: async () => {
                calls.ai += 1;
                return 'AI';
            }
        }
    });

    const result = await engine.process('自由入力', {
        source: 'text',
        intentId: 'early_checkin'
    });
    assert.equal(result, 'AI');
    assert.equal(calls.fixedFaq, 0);
    assert.equal(calls.ai, 1);
});
