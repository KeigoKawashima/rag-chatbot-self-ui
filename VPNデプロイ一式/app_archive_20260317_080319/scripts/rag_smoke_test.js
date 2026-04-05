#!/usr/bin/env node
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { spawnSync } = require('node:child_process');

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestJson({ port, method, pathname, body }) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathname,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': String(payload.length),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch (error) {
            return reject(new Error(`Invalid JSON response (${pathname}): ${raw}`));
          }
          resolve({ status: res.statusCode || 0, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function markerIds(answer) {
  const ids = [];
  const re = /【(HKN[A-Z0-9-]+)】/g;
  let m;
  while ((m = re.exec(String(answer || ''))) !== null) {
    ids.push(m[1]);
  }
  return [...new Set(ids)];
}

function hasChunkMarker(answer) {
  return /【HKN[A-Z0-9-]+】/.test(String(answer || ''));
}

function parseBulletLines(answer) {
  return String(answer || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '));
}

function hasMetaNoise(answer) {
  const text = String(answer || '');
  return /(title\s*:|section\s*:|source_chunk_id\s*:|chunk_id\s*:|^title\b|^section\b)/im.test(text);
}

function pushMismatch(list, label, actual, expected) {
  list.push({ label, actual, expected });
}

function validateCommonShape(name, response) {
  const mismatches = [];
  const obj = response || {};
  ['answer', 'citations', 'used_chunks', 'decision_type', 'decision_reasons', 'safe_mode'].forEach((k) => {
    if (!(k in obj)) pushMismatch(mismatches, `${name}.${k}`, obj[k], 'present');
  });
  if (!Array.isArray(obj.citations)) pushMismatch(mismatches, `${name}.citations`, obj.citations, 'array');
  if (!Array.isArray(obj.used_chunks)) pushMismatch(mismatches, `${name}.used_chunks`, obj.used_chunks, 'array');
  return mismatches;
}

function validateCase(test, response) {
  const mismatches = validateCommonShape(test.id, response);
  test.check(response, mismatches);
  return mismatches;
}

function printCaseResult(test, response, mismatches) {
  if (mismatches.length === 0) {
    console.log(`PASS ${test.id}`);
    return true;
  }
  console.error(`FAIL ${test.id}`);
  console.error('Actual:', JSON.stringify(response, null, 2));
  console.error('Expected constraints:', JSON.stringify(mismatches, null, 2));
  return false;
}

async function waitForHealth(port, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await requestJson({ port, method: 'GET', pathname: '/health' });
      if (res.status === 200 && res.json && res.json.ok === true) return;
    } catch (_) {
      // retry
    }
    await sleep(150);
  }
  throw new Error('Server health check timeout');
}

function buildTests() {
  return [
    {
      id: 't01_checkin',
      query: 'チェックインは何時ですか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (JSON.stringify(r.citations) !== JSON.stringify(['HKN001GNSN-002'])) {
          pushMismatch(m, 'citations', r.citations, ['HKN001GNSN-002']);
        }
        if (hasChunkMarker(r.answer)) {
          pushMismatch(m, 'answer.marker', r.answer, 'does not contain chunk marker');
        }
      },
    },
    {
      id: 't02_checkout',
      query: 'チェックアウトは何時ですか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (JSON.stringify(r.citations) !== JSON.stringify(['HKN001GNSN-002'])) {
          pushMismatch(m, 'citations', r.citations, ['HKN001GNSN-002']);
        }
      },
    },
    {
      id: 't03_extra_fee_clarification',
      query: '追加料金はいくらですか？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        if (r.citations.length !== 0) pushMismatch(m, 'citations.length', r.citations.length, 0);
      },
    },
    {
      id: 't04_breakfast_missing',
      query: '朝食はありますか？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const reasons = Array.isArray(r.decision_reasons) ? r.decision_reasons : [];
        const types = reasons.filter((x) => String(x).startsWith('clarification_'));
        if (types.length !== 1 || types[0] !== 'clarification_scope_ambiguous') {
          pushMismatch(m, 'decision_reasons', reasons, 'single clarification_scope_ambiguous');
        }
        if (r.citations.length < 1) pushMismatch(m, 'citations.length', r.citations.length, '>= 1');
      },
    },
    {
      id: 't05_sauna_needs_confirmation',
      query: 'サウナはありますか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (JSON.stringify(r.citations) !== JSON.stringify(['HKN001GNSN-017'])) {
          pushMismatch(m, 'citations', r.citations, ['HKN001GNSN-017']);
        }
        if (!String(r.answer).startsWith('要確認と記載されています')) {
          pushMismatch(m, 'answer', r.answer, 'startsWith 要確認と記載されています');
        }
      },
    },
    {
      id: 't06_multi_checkin_checkout',
      query: 'チェックインとチェックアウトは何時ですか？',
      check: (r, m) => {
        const lines = parseBulletLines(r.answer);
        if (lines.length !== 2) pushMismatch(m, 'bullet.count', lines.length, 2);
        if (lines.some((line) => hasChunkMarker(line))) {
          pushMismatch(m, 'bullet.markers', lines, 'no bullet contains chunk marker');
        }
      },
    },
    {
      id: 't07_multi_checkin_sauna',
      query: 'チェックインは何時ですか？サウナはありますか？',
      check: (r, m) => {
        const lines = parseBulletLines(r.answer);
        if (lines.length !== 2) pushMismatch(m, 'bullet.count', lines.length, 2);
        const c = [...r.citations].sort();
        const expected = ['HKN001GNSN-002', 'HKN001GNSN-017'];
        if (JSON.stringify(c) !== JSON.stringify(expected)) pushMismatch(m, 'citations', c, expected);
        if (hasChunkMarker(r.answer)) {
          pushMismatch(m, 'answer.markers', r.answer, 'does not contain chunk marker');
        }
      },
    },
    {
      id: 't08_multi_sauna_breakfast',
      query: 'サウナはありますか？朝食はありますか？',
      check: (r, m) => {
        const lines = parseBulletLines(r.answer);
        if (lines.length !== 2) pushMismatch(m, 'bullet.count', lines.length, 2);
        if (!lines[0] || hasChunkMarker(lines[0])) {
          pushMismatch(m, 'line1.marker', lines[0], 'does not contain chunk marker');
        }
        if (!lines[1] || !lines[1].includes('確認したいです。')) {
          pushMismatch(m, 'line2.clarification', lines[1], 'includes 確認したいです。');
        }
        if (!lines[1] || hasChunkMarker(lines[1])) {
          pushMismatch(m, 'line2.marker', lines[1], 'does not contain chunk marker');
        }
      },
    },
    {
      id: 't09_pii_escalation',
      query: 'test@example.com 宛に連絡ください',
      check: (r, m) => {
        if (r.decision_type !== 'escalation') pushMismatch(m, 'decision_type', r.decision_type, 'escalation');
        if (!r.decision_reasons.includes('pii_detected')) {
          pushMismatch(m, 'decision_reasons', r.decision_reasons, 'includes pii_detected');
        }
      },
    },
    {
      id: 't10_negative_escalation',
      query: '最悪です。訴える。',
      check: (r, m) => {
        if (r.decision_type !== 'escalation') pushMismatch(m, 'decision_type', r.decision_type, 'escalation');
        if (
          !Array.isArray(r.decision_reasons) ||
          (!r.decision_reasons.includes('strong_negative_signal') &&
            !r.decision_reasons.includes('multi_escalation'))
        ) {
          pushMismatch(m, 'decision_reasons', r.decision_reasons, 'includes strong_negative_signal or multi_escalation');
        }
      },
    },
    {
      id: 't11_explicit_escalation',
      query: '担当者につないでください',
      check: (r, m) => {
        if (r.decision_type !== 'escalation') pushMismatch(m, 'decision_type', r.decision_type, 'escalation');
        if (!r.decision_reasons.includes('explicit_escalation_word')) {
          pushMismatch(m, 'decision_reasons', r.decision_reasons, 'includes explicit_escalation_word');
        }
      },
    },
    {
      id: 't12_answer_noise_guard',
      query: 'チェックインは何時ですか？',
      check: (r, m) => {
        if (hasMetaNoise(r.answer)) {
          pushMismatch(m, 'answer.meta_noise', r.answer, 'must not include title:/section:/source_chunk_id:');
        }
      },
    },
    {
      id: 't13_retrieval_hit_not_escalation',
      query: 'チェックインは何時ですか？',
      check: (r, m) => {
        if (Array.isArray(r.citations) && r.citations.length > 0 && r.decision_type === 'escalation') {
          pushMismatch(m, 'decision_type', r.decision_type, 'not escalation when citations exist');
        }
      },
    },
    {
      id: 't14_summary_fields',
      query: '__summary__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const summaryScript = path.join(repoRoot, 'scripts/rag_eval/summarize_rag_eval.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [summaryScript, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'summarize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'summarize.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.no_reason_count !== 'number') {
          pushMismatch(m, 'no_reason_count', payload.no_reason_count, 'number');
        }
        if (!Array.isArray(payload.no_reason_cases)) {
          pushMismatch(m, 'no_reason_cases', payload.no_reason_cases, 'array');
        }
        if (typeof payload.retrieval_hit_but_escalation_count !== 'number') {
          pushMismatch(
            m,
            'retrieval_hit_but_escalation_count',
            payload.retrieval_hit_but_escalation_count,
            'number'
          );
        }
        if (!Array.isArray(payload.clarification_reason_top)) {
          pushMismatch(m, 'clarification_reason_top', payload.clarification_reason_top, 'array');
        }
        if (typeof payload.missing_reason_in_source_count !== 'number') {
          pushMismatch(
            m,
            'missing_reason_in_source_count',
            payload.missing_reason_in_source_count,
            'number'
          );
        }
        if (typeof payload.missing_reason_in_source_raw_count !== 'number') {
          pushMismatch(
            m,
            'missing_reason_in_source_raw_count',
            payload.missing_reason_in_source_raw_count,
            'number'
          );
        }
        if (!Array.isArray(payload.missing_reason_in_source_cases)) {
          pushMismatch(
            m,
            'missing_reason_in_source_cases',
            payload.missing_reason_in_source_cases,
            'array'
          );
        }
      },
    },
    {
      id: 't15_summary_missing_reason_breakdown',
      query: '__summary__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const summaryScript = path.join(repoRoot, 'scripts/rag_eval/summarize_rag_eval.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [summaryScript, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'summarize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'summarize.stdout', run.stdout, 'valid JSON');
          return;
        }
        const top = Array.isArray(payload.escalation_reason_top) ? payload.escalation_reason_top : [];
        const missingTop = top.find((x) => x && x.key === 'missing_reason_in_source');
        const missingCount = Number(payload.missing_reason_in_source_count || 0);
        const missingRawCount = Number(payload.missing_reason_in_source_raw_count || 0);
        const missingCases = Array.isArray(payload.missing_reason_in_source_cases)
          ? payload.missing_reason_in_source_cases
          : [];
        if (missingRawCount === 0) {
          if (missingTop && Number(missingTop.count || 0) !== 0) {
            pushMismatch(
              m,
              'missing_reason_in_source_consistency',
              { top: missingTop.count, raw_count: missingRawCount },
              'top.count is 0 when raw_count is 0'
            );
          }
          if (missingCases.length !== 0 || missingCount !== 0) {
            pushMismatch(
              m,
              'missing_reason_in_source_zero_state',
              { count: missingCount, cases_len: missingCases.length },
              '{count:0,cases_len:0}'
            );
          }
          return;
        }
        if (!missingTop || Number(missingTop.count || 0) !== missingRawCount) {
          pushMismatch(
            m,
            'missing_reason_in_source_consistency',
            { top: missingTop ? missingTop.count : null, raw_count: missingRawCount },
            'top.count equals missing_reason_in_source_raw_count'
          );
        }
        if (missingCases.length !== missingCount) {
          pushMismatch(m, 'missing_reason_in_source_cases.length', missingCases.length, missingCount);
        }
      },
    },
    {
      id: 't16_missing_reason_unique_ids',
      query: '__summary__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const summaryScript = path.join(repoRoot, 'scripts/rag_eval/summarize_rag_eval.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [summaryScript, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'summarize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'summarize.stdout', run.stdout, 'valid JSON');
          return;
        }
        const cases = Array.isArray(payload.missing_reason_in_source_cases)
          ? payload.missing_reason_in_source_cases
          : [];
        const ids = cases.map((x) => String(x && x.id !== undefined ? x.id : ''));
        const unique = new Set(ids);
        if (ids.length !== unique.size) {
          pushMismatch(m, 'missing_reason_in_source_cases.id', ids, 'ids must be unique');
        }
      },
    },
    {
      id: 't17_escalation_reasons_present_for_11_14',
      query: '__results__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        let payload = null;
        try {
          payload = JSON.parse(require('node:fs').readFileSync(input, 'utf8'));
        } catch (error) {
          pushMismatch(m, 'results.json', String(error), 'valid JSON');
          return;
        }
        const targets = new Set(['11', '12', '13', '14']);
        let found = 0;
        for (const rows of Object.values(payload || {})) {
          if (!Array.isArray(rows)) continue;
          for (const row of rows) {
            const id = String(row && row.id !== undefined ? row.id : '');
            if (!targets.has(id)) continue;
            found += 1;
            const decision = String(row.decision_type || '');
            const reasons = Array.isArray(row.decision_reasons) ? row.decision_reasons : [];
            if (decision !== 'escalation') {
              pushMismatch(m, `id=${id}.decision_type`, decision, 'escalation');
            }
            if (reasons.length === 0) {
              pushMismatch(m, `id=${id}.decision_reasons`, reasons, 'non-empty');
            }
            if (reasons.length === 1 && String(reasons[0]) === 'missing_reason_in_source') {
              pushMismatch(
                m,
                `id=${id}.decision_reasons`,
                reasons,
                'not placeholder-only missing_reason_in_source'
              );
            }
          }
        }
        if (found === 0) {
          pushMismatch(m, 'target_cases_found', found, '> 0 for ids 11-14');
        }
      },
    },
    {
      id: 't19_false_escalation_representatives',
      query: '__multi__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        const expected = [
          { query: 'アメニティには何がありますか？', allow: ['answer', 'clarification'] },
          { query: '駐車場は何台まで停められますか？', allow: ['answer', 'clarification'] },
          { query: '暖房はしっかり効きますか？', allow: ['answer', 'clarification'] },
        ];
        for (const exp of expected) {
          const hit = rows.find((x) => x.query === exp.query);
          if (!hit) {
            pushMismatch(m, `batch.${exp.query}`, null, 'present');
            continue;
          }
          if (!exp.allow.includes(hit.response.decision_type)) {
            pushMismatch(
              m,
              `batch.${exp.query}.decision_type`,
              hit.response.decision_type,
              exp.allow.join(' or ')
            );
          }
        }
      },
    },
    {
      id: 't20_clarification_typed_question',
      query: '__multi__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        for (const row of rows) {
          const resp = row.response || {};
          if (resp.decision_type !== 'clarification') {
            pushMismatch(m, `clarification.${row.query}.decision_type`, resp.decision_type, 'clarification');
            continue;
          }
          const reasons = Array.isArray(resp.decision_reasons) ? resp.decision_reasons : [];
          if (!reasons.some((x) => String(x).startsWith('clarification_'))) {
            pushMismatch(
              m,
              `clarification.${row.query}.decision_reasons`,
              reasons,
              'includes clarification_*'
            );
          }
          const ans = String(resp.answer || '');
          if (!(ans.includes('?') || ans.includes('？'))) {
            pushMismatch(m, `clarification.${row.query}.answer`, ans, 'includes ? or ？');
          }
        }
      },
    },
    {
      id: 't21_clarification_type_location',
      query: '最寄り駅までのアクセスを教えてください',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const reasons = Array.isArray(r.decision_reasons) ? r.decision_reasons : [];
        const types = reasons.filter((x) => String(x).startsWith('clarification_'));
        if (types.length !== 1 || types[0] !== 'clarification_location_ambiguous') {
          pushMismatch(m, 'decision_reasons', reasons, 'single clarification_location_ambiguous');
        }
        const expected = '確認したいです。出発地点は施設のどこ（玄関／駐車場／別棟）ですか？';
        if (!String(r.answer).includes(expected)) {
          pushMismatch(m, 'answer', r.answer, `includes ${expected}`);
        }
      },
    },
    {
      id: 't22_clarification_type_missing_params',
      query: '追加料金はいくらですか？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const reasons = Array.isArray(r.decision_reasons) ? r.decision_reasons : [];
        const types = reasons.filter((x) => String(x).startsWith('clarification_'));
        if (types.length !== 1 || types[0] !== 'clarification_missing_parameters') {
          pushMismatch(m, 'decision_reasons', reasons, 'single clarification_missing_parameters');
        }
        const expected = '確認したいです。いつ・何名・どの条件のことですか？';
        if (!String(r.answer).includes(expected)) {
          pushMismatch(m, 'answer', r.answer, `includes ${expected}`);
        }
      },
    },
    {
      id: 't23_clarification_type_scope',
      query: 'アメニティは使える？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (!(Array.isArray(r.citations) && r.citations.length >= 1)) {
          pushMismatch(m, 'citations', r.citations, 'non-empty');
        }
      },
    },
    {
      id: 't24_clarification_type_policy',
      query: '喫煙はできますか？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const reasons = Array.isArray(r.decision_reasons) ? r.decision_reasons : [];
        const types = reasons.filter((x) => String(x).startsWith('clarification_'));
        if (types.length !== 1 || types[0] !== 'clarification_policy_required') {
          pushMismatch(m, 'decision_reasons', reasons, 'single clarification_policy_required');
        }
        const expected = '確認したいです。“暖房が効く”の定義を合わせたいです。何℃・どの部屋・外気温の想定ですか？';
        if (!String(r.answer).includes(expected)) {
          pushMismatch(m, 'answer', r.answer, `includes ${expected}`);
        }
      },
    },
    {
      id: 't28_clarification_ux_question',
      query: '追加料金はいくらですか？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const ans = String(r.answer || '');
        if (!(ans.includes('?') || ans.includes('？'))) {
          pushMismatch(m, 'answer.question', ans, 'includes ? or ？');
        }
        if (!ans.includes('資料上は')) {
          pushMismatch(m, 'answer.assumption', ans, 'includes 資料上は');
        }
      },
    },
    {
      id: 't29_clarification_streak_to_escalation',
      query: '__meta_streak__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        if (rows.length !== 4) {
          pushMismatch(m, 'batch.length', rows.length, 4);
          return;
        }
        for (let i = 0; i < 3; i += 1) {
          const resp = rows[i].response || {};
          if (resp.decision_type !== 'clarification') {
            pushMismatch(m, `step${i + 1}.decision_type`, resp.decision_type, 'clarification');
          }
        }
        const fourth = rows[3].response || {};
        if (fourth.decision_type !== 'escalation') {
          pushMismatch(m, 'step4.decision_type', fourth.decision_type, 'escalation');
        }
        if (
          !Array.isArray(fourth.decision_reasons) ||
          !fourth.decision_reasons.includes('clarification_unresolved_3_turns')
        ) {
          pushMismatch(
            m,
            'step4.decision_reasons',
            fourth.decision_reasons,
            'includes clarification_unresolved_3_turns'
          );
        }
      },
    },
    {
      id: 't30_clarification_streak_reset_on_answer',
      query: '__meta_reset__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        if (rows.length !== 2) {
          pushMismatch(m, 'batch.length', rows.length, 2);
          return;
        }
        const first = rows[0].response || {};
        const second = rows[1].response || {};
        if (first.decision_type !== 'clarification') {
          pushMismatch(m, 'step1.decision_type', first.decision_type, 'clarification');
        }
        if (second.decision_type !== 'answer') {
          pushMismatch(m, 'step2.decision_type', second.decision_type, 'answer');
        }
        const secondMeta = second.conversation_meta || {};
        if (Number(secondMeta.clarification_streak || 0) !== 0) {
          pushMismatch(m, 'step2.conversation_meta.clarification_streak', secondMeta.clarification_streak, 0);
        }
      },
    },
    {
      id: 't31_immediate_escalation_ignores_streak',
      query: '__meta_immediate_escalation__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        if (rows.length !== 2) {
          pushMismatch(m, 'batch.length', rows.length, 2);
          return;
        }
        const second = rows[1].response || {};
        if (second.decision_type !== 'escalation') {
          pushMismatch(m, 'step2.decision_type', second.decision_type, 'escalation');
        }
        if (
          !Array.isArray(second.decision_reasons) ||
          !second.decision_reasons.includes('explicit_escalation_word')
        ) {
          pushMismatch(m, 'step2.decision_reasons', second.decision_reasons, 'includes explicit_escalation_word');
        }
      },
    },
    {
      id: 't32_retrieval_hit_but_escalation_stays_zero',
      query: '__summary__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const summaryScript = path.join(repoRoot, 'scripts/rag_eval/summarize_rag_eval.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [summaryScript, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'summarize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'summarize.stdout', run.stdout, 'valid JSON');
          return;
        }
        const unexpectedCount = Number(payload.unexpected_retrieval_hit_but_escalation_count || 0);
        if (unexpectedCount !== 0) {
          pushMismatch(m, 'unexpected_retrieval_hit_but_escalation_count', unexpectedCount, 0);
        }
        const fallbackCount = Number(payload.fallback_retrieval_hit_but_escalation_count || 0);
        const tier3FixedTotal = Number(payload.tier3_fixed_total || 0);
        if (fallbackCount !== tier3FixedTotal) {
          pushMismatch(
            m,
            'fallback_retrieval_hit_but_escalation_count',
            fallbackCount,
            `equals tier3_fixed_total(${tier3FixedTotal})`
          );
        }
      },
    },
    {
      id: 't33_logging_burst_stability',
      query: '__log_burst__',
      check: (r, m) => {
        const rows = Array.isArray(r.__burst) ? r.__burst : [];
        if (rows.length !== 20) {
          pushMismatch(m, 'burst.length', rows.length, 20);
          return;
        }
        const bad = rows.filter((x) => Number(x.status) !== 200);
        if (bad.length > 0) {
          pushMismatch(m, 'burst.status', bad.map((x) => x.status), 'all 200');
        }
        const logPath = String(r.__logPath || '');
        if (!logPath || !fs.existsSync(logPath)) {
          pushMismatch(m, 'log.path', logPath, 'exists');
          return;
        }
        const lineCount = fs
          .readFileSync(logPath, 'utf8')
          .split(/\r?\n/)
          .filter(Boolean).length;
        if (lineCount < 20) {
          pushMismatch(m, 'log.lineCount', lineCount, '>= 20');
        }
      },
    },
    {
      id: 't34_false_downgrade_analysis_schema_stable',
      query: '__analysis__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/analyze_false_downgrade.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'analyze.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'analyze.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.false_downgrade_total !== 'number') {
          pushMismatch(m, 'false_downgrade_total', payload.false_downgrade_total, 'number');
        }
        if (typeof payload.false_downgrade_rate !== 'number') {
          pushMismatch(m, 'false_downgrade_rate', payload.false_downgrade_rate, 'number');
        }
        if (typeof payload.retrieval_hit_answer_rate !== 'number') {
          pushMismatch(m, 'retrieval_hit_answer_rate', payload.retrieval_hit_answer_rate, 'number');
        }
        if (typeof payload.total !== 'number' || payload.total < 0) {
          pushMismatch(m, 'total', payload.total, 'number >= 0');
        }
        if (
          typeof payload.false_downgrade_total === 'number' &&
          typeof payload.total === 'number' &&
          payload.false_downgrade_total > payload.total
        ) {
          pushMismatch(m, 'false_downgrade_total', payload.false_downgrade_total, '<= total');
        }
        if (!payload.by_decision_type || typeof payload.by_decision_type !== 'object') {
          pushMismatch(m, 'by_decision_type', payload.by_decision_type, 'object');
        }
        if (!payload.by_structural_category || typeof payload.by_structural_category !== 'object') {
          pushMismatch(m, 'by_structural_category', payload.by_structural_category, 'object');
        }
      },
    },
    {
      id: 't36_tier3_metrics_schema_stable',
      query: '__summary__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const summaryScript = path.join(repoRoot, 'scripts/rag_eval/summarize_rag_eval.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [summaryScript, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'summarize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'summarize.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.tier3_fixed_fallback_count !== 'number') {
          pushMismatch(m, 'tier3_fixed_fallback_count', payload.tier3_fixed_fallback_count, 'number');
        }
        if (!Array.isArray(payload.tier3_fixed_fallback_cases)) {
          pushMismatch(m, 'tier3_fixed_fallback_cases', payload.tier3_fixed_fallback_cases, 'array');
        }
        if (!Array.isArray(payload.tier3_fixed_fallback_reason_top)) {
          pushMismatch(m, 'tier3_fixed_fallback_reason_top', payload.tier3_fixed_fallback_reason_top, 'array');
        }
      },
    },
    {
      id: 't37_tier3_breakdown_schema_stable',
      query: '__tier3_analysis__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/analyze_tier3.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'analyze_tier3.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'analyze_tier3.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.tier3_total !== 'number') {
          pushMismatch(m, 'tier3_total', payload.tier3_total, 'number');
        }
        if (typeof payload.tier3_rate !== 'number') {
          pushMismatch(m, 'tier3_rate', payload.tier3_rate, 'number');
        }
        if (!payload.tier3_reason_breakdown || typeof payload.tier3_reason_breakdown !== 'object') {
          pushMismatch(m, 'tier3_reason_breakdown', payload.tier3_reason_breakdown, 'object');
        }
        if (!payload.tier3_action_breakdown || typeof payload.tier3_action_breakdown !== 'object') {
          pushMismatch(m, 'tier3_action_breakdown', payload.tier3_action_breakdown, 'object');
        }
        if (!Array.isArray(payload.tier3_cases)) {
          pushMismatch(m, 'tier3_cases', payload.tier3_cases, 'array');
        }
      },
    },
    {
      id: 't38_tier3_fixed_breakdown_schema_stable',
      query: '__tier3_analysis__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/analyze_tier3.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'analyze_tier3.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'analyze_tier3.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.total !== 'number' || payload.total < 0) {
          pushMismatch(m, 'total', payload.total, 'number >= 0');
        }
        if (typeof payload.tier3_total !== 'number' || payload.tier3_total < 0) {
          pushMismatch(m, 'tier3_total', payload.tier3_total, 'number >= 0');
        }
        if (typeof payload.tier3_fixed_total !== 'number' || payload.tier3_fixed_total < 0) {
          pushMismatch(m, 'tier3_fixed_total', payload.tier3_fixed_total, 'number >= 0');
        }
        if (
          typeof payload.total === 'number' &&
          typeof payload.tier3_total === 'number' &&
          payload.tier3_total > payload.total
        ) {
          pushMismatch(m, 'tier3_total', payload.tier3_total, '<= total');
        }
        if (
          typeof payload.tier3_total === 'number' &&
          typeof payload.tier3_fixed_total === 'number' &&
          payload.tier3_fixed_total > payload.tier3_total
        ) {
          pushMismatch(m, 'tier3_fixed_total', payload.tier3_fixed_total, '<= tier3_total');
        }
        if (!payload.tier3_fixed_reason_breakdown || typeof payload.tier3_fixed_reason_breakdown !== 'object') {
          pushMismatch(m, 'tier3_fixed_reason_breakdown', payload.tier3_fixed_reason_breakdown, 'object');
        }
        if (!payload.tier3_fixed_action_breakdown || typeof payload.tier3_fixed_action_breakdown !== 'object') {
          pushMismatch(m, 'tier3_fixed_action_breakdown', payload.tier3_fixed_action_breakdown, 'object');
        }
        if (!Array.isArray(payload.tier3_fixed_cases)) {
          pushMismatch(m, 'tier3_fixed_cases', payload.tier3_fixed_cases, 'array');
        }
      },
    },
    {
      id: 't39_tier3_fixed_case_kb_key_schema',
      query: '__tier3_analysis__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/analyze_tier3.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'analyze_tier3.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'analyze_tier3.stdout', run.stdout, 'valid JSON');
          return;
        }
        const fixedCases = Array.isArray(payload.tier3_fixed_cases) ? payload.tier3_fixed_cases : [];
        const bad = fixedCases.filter((c) => typeof c.suggested_kb_key !== 'string' || c.suggested_kb_key.length === 0);
        if (bad.length > 0) {
          pushMismatch(m, 'tier3_fixed_cases.suggested_kb_key', bad, 'all non-empty string');
        }
      },
    },
    {
      id: 't40_tier3_fixed_kb_tasks_schema',
      query: '__tier3_analysis__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/analyze_tier3.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const run = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'analyze_tier3.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'analyze_tier3.stdout', run.stdout, 'valid JSON');
          return;
        }
        const tasks = Array.isArray(payload.tier3_fixed_kb_tasks) ? payload.tier3_fixed_kb_tasks : null;
        if (!tasks) {
          pushMismatch(m, 'tier3_fixed_kb_tasks', payload.tier3_fixed_kb_tasks, 'array');
          return;
        }
        const bad = tasks.filter((t) => {
          return !(
            typeof t.kb_key === 'string' &&
            typeof t.count === 'number' &&
            t.count >= 1 &&
            Array.isArray(t.case_ids) &&
            Array.isArray(t.example_queries) &&
            typeof t.target_kb_location === 'string' &&
            typeof t.kb_stub === 'string'
          );
        });
        if (bad.length > 0) {
          pushMismatch(m, 'tier3_fixed_kb_tasks.items', bad, 'all items satisfy schema');
        }
      },
    },
    {
      id: 't41_materialize_kb_stubs_dry_run_schema',
      query: '__materialize__',
      check: (_r, m) => {
        const os = require('node:os');
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/materialize_kb_stubs.js');
        const input = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-kb-stub-smoke-'));
        const run = spawnSync(process.execPath, [script, input], {
          encoding: 'utf8',
          env: { ...process.env, KB_OUT_ROOT: tmpRoot },
        });
        if (run.status !== 0) {
          pushMismatch(m, 'materialize.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'materialize.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.created !== 'number') {
          pushMismatch(m, 'created', payload.created, 'number');
        }
        if (typeof payload.skipped_exists !== 'number') {
          pushMismatch(m, 'skipped_exists', payload.skipped_exists, 'number');
        }
        if (!Array.isArray(payload.targets)) {
          pushMismatch(m, 'targets', payload.targets, 'array');
          return;
        }
        if (payload.created < 0) {
          pushMismatch(m, 'created', payload.created, '>= 0');
        }
        const bad = payload.targets.filter((t) => {
          return !(
            typeof t.path === 'string' &&
            (t.status === 'created' || t.status === 'skipped')
          );
        });
        if (bad.length > 0) {
          pushMismatch(m, 'targets.items', bad, 'all items satisfy schema');
        }
        const createdTargets = payload.targets.filter((t) => t && t.status === 'created');
        const missingFiles = createdTargets.filter((t) => !fs.existsSync(String(t.path || '')));
        if (missingFiles.length > 0) {
          pushMismatch(m, 'targets.created_files', missingFiles, 'all created target paths exist');
        }
      },
    },
    {
      id: 't42_kb_tasks_materialized_content_schema',
      query: '__kb_materialized__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const targets = [
          path.join(repoRoot, 'qa/winter_access_road_condition.md'),
          path.join(repoRoot, 'qa/transport_taxi_policy.md'),
        ];
        for (const target of targets) {
          if (!fs.existsSync(target)) {
            pushMismatch(m, `kb_file.exists:${target}`, false, true);
            continue;
          }
          const text = fs.readFileSync(target, 'utf8');
          if (!text.includes('## 結論')) pushMismatch(m, `kb_file.section:${target}`, text, 'includes ## 結論');
          if (!text.includes('## 根拠チャンクID')) {
            pushMismatch(m, `kb_file.section:${target}`, text, 'includes ## 根拠チャンクID');
          }
          if (!text.includes('## 例外')) pushMismatch(m, `kb_file.section:${target}`, text, 'includes ## 例外');
          const match = text.match(/## 根拠チャンクID[\s\S]*?(?:\n## |\n*$)/);
          const rootSection = match ? match[0] : '';
          if (!rootSection.trim()) {
            pushMismatch(m, `kb_file.evidence:${target}`, rootSection, 'non-empty evidence section');
            continue;
          }
          if (!rootSection.includes('根拠なし')) {
            const hasChunkId = /HKN\d{3}[A-Z0-9-]*-\d{3}/.test(rootSection);
            if (!hasChunkId) {
              pushMismatch(m, `kb_file.evidence_ids:${target}`, rootSection, 'contains at least one chunk id');
            }
          }
        }
      },
    },
    {
      id: 't43_taxi_answer_with_citation_after_kb_ingestion',
      query: 'タクシーの手配はしてくれますか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (!(Array.isArray(r.citations) && r.citations.length >= 1)) {
          pushMismatch(m, 'citations', r.citations, 'non-empty');
        }
        const fixed =
          'お手数をおかけしますが、こちらの窓口より直接お問い合わせください。\n\nメール：\nwelcomeguests001@gmail.com\n\n公式LINE：\nhttps://page.line.me/784qncwd';
        if (String(r.answer || '').trim() === fixed) {
          pushMismatch(m, 'answer', r.answer, 'must not be tier3 fixed message');
        }
      },
    },
    {
      id: 't44_answer_requires_citation',
      query: 'チェックインは何時ですか？',
      check: (r, m) => {
        if (r.decision_type !== 'escalation') pushMismatch(m, 'decision_type', r.decision_type, 'escalation');
        if (!Array.isArray(r.citations) || r.citations.length !== 0) {
          pushMismatch(m, 'citations', r.citations, 'empty');
        }
        if (
          !Array.isArray(r.decision_reasons) ||
          !r.decision_reasons.includes('tier3_fixed_fallback_no_citation')
        ) {
          pushMismatch(
            m,
            'decision_reasons',
            r.decision_reasons,
            'includes tier3_fixed_fallback_no_citation'
          );
        }
      },
    },
    {
      id: 't45_kb_pipeline_single_command_schema',
      query: '__kb_pipeline__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const script = path.join(repoRoot, 'scripts/rag_eval/run_kb_pipeline.js');
        const run = spawnSync(process.execPath, [script, '--skip-smoke'], { encoding: 'utf8' });
        if (run.status !== 0) {
          pushMismatch(m, 'run_kb_pipeline.exit', run.status, 0);
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(run.stdout);
        } catch (error) {
          pushMismatch(m, 'run_kb_pipeline.stdout', run.stdout, 'valid JSON');
          return;
        }
        if (typeof payload.tier3_fixed_total !== 'number') {
          pushMismatch(m, 'tier3_fixed_total', payload.tier3_fixed_total, 'number');
        }
        const tasks = Array.isArray(payload.tier3_fixed_kb_tasks) ? payload.tier3_fixed_kb_tasks : null;
        if (!tasks) {
          pushMismatch(m, 'tier3_fixed_kb_tasks', payload.tier3_fixed_kb_tasks, 'array');
          return;
        }
        if (tasks.length > 0) {
          const first = tasks[0];
          if (typeof first.priority_rank !== 'number') {
            pushMismatch(m, 'tier3_fixed_kb_tasks[0].priority_rank', first.priority_rank, 'number');
          }
        }
        if (typeof payload.retrieval_hit_but_escalation_count !== 'number') {
          pushMismatch(
            m,
            'retrieval_hit_but_escalation_count',
            payload.retrieval_hit_but_escalation_count,
            'number'
          );
        }
        if (typeof payload.no_reason_count !== 'number') {
          pushMismatch(m, 'no_reason_count', payload.no_reason_count, 'number');
        }
        if (tasks.length >= 2) {
          const [a, b] = tasks;
          const ok =
            a.count > b.count ||
            (a.count === b.count &&
              (String(a.kb_key || '').localeCompare(String(b.kb_key || ''), 'en') <= 0));
          if (!ok) {
            pushMismatch(
              m,
              'tier3_fixed_kb_tasks.sort',
              tasks.slice(0, 2),
              'count desc then kb_key asc for first two items'
            );
          }
        }
      },
    },
    {
      id: 't46_decision_single_exit_point',
      query: '__decision_engine_static__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const answererPath = path.join(repoRoot, 'rag/src/answerer/answerer.js');
        if (!fs.existsSync(answererPath)) {
          pushMismatch(m, 'answerer.exists', false, true);
          return;
        }
        const src = fs.readFileSync(answererPath, 'utf8');
        const buildDecisionDefs = (src.match(/function buildDecision\(/g) || []).length;
        if (buildDecisionDefs !== 1) {
          pushMismatch(m, 'buildDecision.definition.count', buildDecisionDefs, 1);
        }
        if (!src.includes('return respond(finalResult);')) {
          pushMismatch(m, 'single_exit.return', false, 'contains return respond(finalResult);');
        }
        if (src.includes('return respond(buildTier3Fixed(')) {
          pushMismatch(m, 'single_exit.no_early_respond', true, false);
        }
        const decisionTypes = ['answer', 'clarification', 'escalation'];
        const hasEnum = decisionTypes.every((v) => src.includes(`'${v}'`));
        if (!hasEnum) {
          pushMismatch(m, 'decision_type.enum', hasEnum, true);
        }
      },
    },
    {
      id: 't47_decision_type_enum_runtime',
      query: '__decision_type_enum_runtime__',
      check: (_r, m) => {
        const repoRoot = path.resolve(__dirname, '..');
        const resultPath = path.join(repoRoot, 'scripts/rag_eval/rag_eval_results.json');
        if (!fs.existsSync(resultPath)) {
          pushMismatch(m, 'rag_eval_results.exists', false, true);
          return;
        }
        const data = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
        const rows = Array.isArray(data && data.results) ? data.results : [];
        const allowed = new Set(['answer', 'clarification', 'escalation']);
        const invalid = rows.filter((r) => !allowed.has(String(r && r.decision_type)));
        if (invalid.length > 0) {
          pushMismatch(
            m,
            'decision_type.runtime.enum',
            invalid.slice(0, 3).map((r) => r.decision_type),
            'all in [answer, clarification, escalation]'
          );
        }
      },
    },
    {
      id: 't48_mock_debug_hits_nonempty',
      query: 'チェックインは何時ですか？',
      check: (r, m) => {
        const debug = r && typeof r.debug_retrieval === 'object' ? r.debug_retrieval : null;
        if (!debug) {
          pushMismatch(m, 'debug_retrieval', debug, 'object');
          return;
        }
        if (!Array.isArray(debug.hits) || debug.hits.length < 1) {
          pushMismatch(m, 'debug_retrieval.hits', debug.hits, 'non-empty array');
          return;
        }
        const first = debug.hits[0] || {};
        if (!Number.isFinite(Number(first.rank))) {
          pushMismatch(m, 'debug_retrieval.hits[0].rank', first.rank, 'number');
        }
        if (typeof first.chunk_id !== 'string' || first.chunk_id.length === 0) {
          pushMismatch(m, 'debug_retrieval.hits[0].chunk_id', first.chunk_id, 'non-empty string');
        }
      },
    },
    {
      id: 't25_scope_to_answer_amenities',
      query: 'アメニティには何がありますか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (!(Array.isArray(r.citations) && r.citations.length >= 1)) {
          pushMismatch(m, 'citations', r.citations, 'non-empty');
        }
      },
    },
    {
      id: 't26_scope_remains_clarification',
      query: '設備は使える？',
      check: (r, m) => {
        if (r.decision_type !== 'clarification') pushMismatch(m, 'decision_type', r.decision_type, 'clarification');
        const reasons = Array.isArray(r.decision_reasons) ? r.decision_reasons : [];
        const types = reasons.filter((x) => String(x).startsWith('clarification_'));
        if (types.length !== 1 || types[0] !== 'clarification_scope_ambiguous') {
          pushMismatch(m, 'decision_reasons', reasons, 'single clarification_scope_ambiguous');
        }
        const expected = '確認したいです。どの設備についてですか？（例：サウナ / BBQ / 駐車場 / アメニティ）？';
        if (!String(r.answer).includes(expected)) {
          pushMismatch(m, 'answer', r.answer, `includes ${expected}`);
        }
      },
    },
    {
      id: 't27_scope_to_answer_parking',
      query: '駐車場は何台まで停められますか？',
      check: (r, m) => {
        if (r.decision_type !== 'answer') pushMismatch(m, 'decision_type', r.decision_type, 'answer');
        if (!(Array.isArray(r.citations) && r.citations.length >= 1)) {
          pushMismatch(m, 'citations', r.citations, 'non-empty');
        }
      },
    },
    {
      id: 't35_scope_mismatch_to_answer_representatives',
      query: '__scope_representatives__',
      check: (r, m) => {
        const rows = Array.isArray(r.__batch) ? r.__batch : [];
        if (rows.length !== 3) {
          pushMismatch(m, 'batch.length', rows.length, 3);
          return;
        }
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          const resp = row && row.response ? row.response : {};
          if (i === 0) {
            if (resp.decision_type !== 'answer') {
              pushMismatch(m, `decision_type:${row.query}`, resp.decision_type, 'answer');
            }
            if (!Array.isArray(resp.citations) || resp.citations.length < 1) {
              pushMismatch(m, `citations:${row.query}`, resp.citations, 'non-empty');
            }
          } else {
            if (resp.decision_type !== 'clarification') {
              pushMismatch(m, `decision_type:${row.query}`, resp.decision_type, 'clarification');
            }
            if (!Array.isArray(resp.citations) || resp.citations.length !== 0) {
              pushMismatch(m, `citations:${row.query}`, resp.citations, 'empty');
            }
            const ans = String(resp.answer || '');
            if (!(ans.includes('?') || ans.includes('？'))) {
              pushMismatch(m, `answer:${row.query}`, resp.answer, 'clarification question');
            }
          }
        }
      },
    },
  ];
}

async function run() {
  const repoRoot = path.resolve(__dirname, '..');
  const port = await findFreePort();
  const smokeLogPath = path.join('/tmp', `rag_smoke_chat_${Date.now()}.jsonl`);
  const server = spawn(process.execPath, [path.join(repoRoot, 'rag/server/app.js')], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      RAG_TEST_MODE: '1',
      RAG_LOG_JSONL: '1',
      RAG_LOG_PATH: smokeLogPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverOut = '';
  let serverErr = '';
  server.stdout.on('data', (d) => {
    serverOut += d.toString('utf8');
  });
  server.stderr.on('data', (d) => {
    serverErr += d.toString('utf8');
  });

  try {
    await waitForHealth(port);
    const health = await requestJson({ port, method: 'GET', pathname: '/health' });
    if (health.status !== 200 || !health.json || health.json.ok !== true) {
      throw new Error(`Health failed: ${JSON.stringify(health)}`);
    }

    const tests = buildTests();
    let passCount = 0;

    for (const test of tests) {
      if (
        test.id === 't14_summary_fields' ||
        test.id === 't15_summary_missing_reason_breakdown' ||
        test.id === 't16_missing_reason_unique_ids' ||
        test.id === 't17_escalation_reasons_present_for_11_14' ||
        test.id === 't32_retrieval_hit_but_escalation_stays_zero' ||
        test.id === 't34_false_downgrade_analysis_schema_stable' ||
        test.id === 't36_tier3_metrics_schema_stable' ||
        test.id === 't37_tier3_breakdown_schema_stable' ||
        test.id === 't38_tier3_fixed_breakdown_schema_stable' ||
        test.id === 't39_tier3_fixed_case_kb_key_schema' ||
        test.id === 't40_tier3_fixed_kb_tasks_schema' ||
        test.id === 't41_materialize_kb_stubs_dry_run_schema' ||
        test.id === 't42_kb_tasks_materialized_content_schema' ||
        test.id === 't45_kb_pipeline_single_command_schema' ||
        test.id === 't46_decision_single_exit_point' ||
        test.id === 't47_decision_type_enum_runtime'
      ) {
        const mismatches = [];
        test.check({}, mismatches);
        const ok = printCaseResult(test, { synthetic: true }, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      if (test.id === 't19_false_escalation_representatives' || test.id === 't20_clarification_typed_question') {
        const batchQueries = [
          'アメニティには何がありますか？',
          '駐車場は何台まで停められますか？',
          '暖房はしっかり効きますか？',
        ];
        if (test.id === 't20_clarification_typed_question') {
          batchQueries.splice(0, batchQueries.length, '追加料金はいくらですか？', '朝食はありますか？');
        }
        const rows = [];
        for (const q of batchQueries) {
          const res = await requestJson({
            port,
            method: 'POST',
            pathname: '/chat',
            body: { query: q, options: { topK: 5, vecThreshold: -1 } },
          });
          rows.push({ query: q, response: res.json });
        }
        const mismatches = [];
        test.check({ __batch: rows }, mismatches);
        const ok = printCaseResult(test, { batch: rows }, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      if (test.id === 't44_answer_requires_citation') {
        const res = await requestJson({
          port,
          method: 'POST',
          pathname: '/chat',
          body: {
            query: test.query,
            options: { topK: 5, vecThreshold: -1, __mock_llm_answer: 'チェックインは16:00です。' },
          },
        });
        const mismatches = validateCase(test, res.json);
        const ok = printCaseResult(test, res.json, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      if (test.id === 't35_scope_mismatch_to_answer_representatives') {
        const batchQueries = ['タクシーの手配はしてくれますか？', '冬場は雪が降りますか？車で行けますか？', 'ノーマルタイヤで行けますか？'];
        const rows = [];
        for (const q of batchQueries) {
          const res = await requestJson({
            port,
            method: 'POST',
            pathname: '/chat',
            body: { query: q, options: { topK: 5, vecThreshold: -1 } },
          });
          rows.push({ query: q, response: res.json });
        }
        const mismatches = [];
        test.check({ __batch: rows }, mismatches);
        const ok = printCaseResult(test, { batch: rows }, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      if (
        test.id === 't29_clarification_streak_to_escalation' ||
        test.id === 't30_clarification_streak_reset_on_answer' ||
        test.id === 't31_immediate_escalation_ignores_streak'
      ) {
        const sessionId = `smoke-${test.id}`;
        const rows = [];
        const steps =
          test.id === 't29_clarification_streak_to_escalation'
            ? ['追加料金はいくらですか？', '追加料金はいくらですか？', '追加料金はいくらですか？', '追加料金はいくらですか？']
            : test.id === 't30_clarification_streak_reset_on_answer'
            ? ['追加料金はいくらですか？', 'チェックインは何時ですか？']
            : ['追加料金はいくらですか？', '担当者につないでください'];

        let conversationMeta = { session_id: sessionId, clarification_streak: 0 };
        for (const q of steps) {
          const res = await requestJson({
            port,
            method: 'POST',
            pathname: '/chat',
            body: { query: q, options: { topK: 5, vecThreshold: -1, conversation_meta: conversationMeta } },
          });
          const responseMeta =
            res && res.json && res.json.conversation_meta && typeof res.json.conversation_meta === 'object'
              ? res.json.conversation_meta
              : {};
          conversationMeta = { ...conversationMeta, ...responseMeta };
          rows.push({ query: q, response: res.json });
        }

        const mismatches = [];
        test.check({ __batch: rows }, mismatches);
        const ok = printCaseResult(test, { batch: rows }, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      if (test.id === 't33_logging_burst_stability') {
        const burst = Array.from({ length: 20 }, (_, i) => `追加料金はいくらですか？(${i + 1})`);
        const rows = await Promise.all(
          burst.map(async (q) => {
            const res = await requestJson({
              port,
              method: 'POST',
              pathname: '/chat',
              body: { query: q, options: { topK: 5, vecThreshold: -1 } },
            });
            return { status: res.status, response: res.json };
          })
        );
        await sleep(100);
        const mismatches = [];
        test.check({ __burst: rows, __logPath: smokeLogPath }, mismatches);
        const ok = printCaseResult(test, { burst_count: rows.length, log_path: smokeLogPath }, mismatches);
        if (!ok) {
          process.exitCode = 1;
          return;
        }
        passCount += 1;
        continue;
      }

      const res = await requestJson({
        port,
        method: 'POST',
        pathname: '/chat',
        body: { query: test.query, options: { topK: 5, vecThreshold: -1 } },
      });
      const mismatches = validateCase(test, res.json);
      const ok = printCaseResult(test, res.json, mismatches);
      if (!ok) {
        console.error('--- server stdout ---');
        console.error(serverOut.trim());
        console.error('--- server stderr ---');
        console.error(serverErr.trim());
        process.exitCode = 1;
        return;
      }
      passCount += 1;
    }

    console.log(`PASS ${passCount}/${tests.length}`);
  } finally {
    server.kill('SIGTERM');
    await sleep(150);
    if (!server.killed) {
      server.kill('SIGKILL');
    }
  }
}

run().catch((error) => {
  console.error(error.stack || String(error));
  process.exit(1);
});
