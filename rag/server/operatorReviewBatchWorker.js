const { listOperatorReviewConfigs } = require('../config/operatorReviewConfig.js');

const API_BASE = process.env.OPERATOR_REVIEW_WORKER_API_BASE || 'http://127.0.0.1:8787';
const FETCH_RETRY_COUNT = Math.max(1, Number(process.env.OPERATOR_REVIEW_WORKER_FETCH_RETRY_COUNT || 3) || 3);
const FETCH_RETRY_DELAY_MS = Math.max(200, Number(process.env.OPERATOR_REVIEW_WORKER_FETCH_RETRY_DELAY_MS || 1000) || 1000);

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, options) {
    let lastError = null;
    for (let attempt = 1; attempt <= FETCH_RETRY_COUNT; attempt += 1) {
        try {
            return await fetch(url, options);
        } catch (error) {
            lastError = error;
            if (attempt >= FETCH_RETRY_COUNT) break;
            await sleep(FETCH_RETRY_DELAY_MS);
        }
    }
    throw lastError;
}

async function postJson(pathname, body) {
    const response = await fetchWithRetry(`${API_BASE}${pathname}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
    });
    const text = await response.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch (_) {
        json = { raw: text };
    }
    return {
        ok: response.ok,
        status: response.status,
        body: json,
    };
}

async function getJson(pathname) {
    const response = await fetchWithRetry(`${API_BASE}${pathname}`);
    const text = await response.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch (_) {
        json = { raw: text };
    }
    return {
        ok: response.ok,
        status: response.status,
        body: json,
    };
}

async function processFacility(facilityId) {
    const summary = {
        facilityId,
        reconsiderTriage: null,
        batch: null,
        evaluate: null,
        notifySlack: null,
        executeApproval: null,
    };
    summary.reconsiderTriage = await postJson('/admin/triage/reconsider', { facilityId });
    const batch = await getJson(`/operator-review/batch?facilityId=${encodeURIComponent(facilityId)}`);
    summary.batch = batch.body;

    if (batch.ok && batch.body && batch.body.shouldTrigger) {
        summary.evaluate = await postJson('/operator-review/batch/evaluate', { facilityId });
        if (summary.evaluate && summary.evaluate.ok) {
            summary.notifySlack = await postJson('/operator-review/batch/notify-slack', { facilityId });
        }
    }

    summary.executeApproval = await postJson('/operator-review/batch/execute-approval', { facilityId });

    return summary;
}

async function main() {
    const configs = listOperatorReviewConfigs();
    const facilities = configs.map((item) => item.facilityId).filter(Boolean);
    const results = [];
    for (const facilityId of facilities) {
        results.push(await processFacility(facilityId));
    }
    process.stdout.write(`${JSON.stringify({ ok: true, results }, null, 2)}\n`);
}

main().catch((error) => {
    process.stderr.write(`${error && error.stack ? error.stack : String(error)}\n`);
    process.exit(1);
});
