import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { classifyFaqReviewProposal } = require('../rag/server/faqProposalIntake.js');
const { upsertFaqReviewProposals, loadFaqReviewState } = require('../rag/server/faqReviewStore.js');

const INPUT_PATH = path.resolve(process.env.FAQ_POPULATION_BATCH_JSON || process.argv[2] || '');
const FACILITY_ID = String(process.env.FAQ_POPULATION_FACILITY_ID || 'HKN001GNSN').trim();

if (!INPUT_PATH) {
  console.error('Missing batch json path');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(INPUT_PATH, 'utf8'));
const results = Array.isArray(raw && raw.results) ? raw.results : [];

const keyProposals = [];
const documentProposals = [];
const skipped = [];

for (const result of results) {
  const classified = classifyFaqReviewProposal({ facilityId: FACILITY_ID, result });
  if (!classified || classified.kind === 'skip') {
    skipped.push({
      query: String(result && result.query || ''),
      reason: String(classified && classified.reason || 'skip'),
    });
    continue;
  }
  if (classified.kind === 'key' && classified.proposal) {
    keyProposals.push(classified.proposal);
    continue;
  }
  if (classified.kind === 'document' && classified.proposal) {
    documentProposals.push(classified.proposal);
  }
}

const saved = upsertFaqReviewProposals({
  facilityId: FACILITY_ID,
  keyProposals,
  documentProposals,
});

const summary = {
  facilityId: FACILITY_ID,
  inputPath: INPUT_PATH,
  imported: {
    key: keyProposals.length,
    document: documentProposals.length,
    skipped: skipped.length,
  },
  state: {
    key: Array.isArray(saved && saved.keyProposals) ? saved.keyProposals.length : 0,
    document: Array.isArray(saved && saved.documentProposals) ? saved.documentProposals.length : 0,
  },
};

console.log(JSON.stringify(summary, null, 2));
