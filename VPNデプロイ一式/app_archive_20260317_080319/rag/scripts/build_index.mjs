import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildIndex } = require('../src/retriever/indexBuilder.js');

async function main() {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf('--in');
  const outputIdx = args.indexOf('--out');
  const facilityIdx = args.indexOf('--facility');

  const inputPath = inputIdx >= 0 ? args[inputIdx + 1] : undefined;
  const outputPath = outputIdx >= 0 ? args[outputIdx + 1] : undefined;
  const facilityId = facilityIdx >= 0 ? args[facilityIdx + 1] : 'HKN001GNSN';

  const result = await buildIndex({ inputPath, outputPath, facilityId });
  console.log('[build_index] done');
  console.log(`facility_id: ${facilityId}`);
  console.log(`input: ${result.inputPath}`);
  console.log(`output: ${result.outputPath}`);
  console.log(`records: ${result.records}`);
  console.log(`embedder: ${result.embedder.provider} (${result.embedder.model})`);
}

main().catch((error) => {
  console.error(`[build_index] failed: ${error.message}`);
  process.exit(1);
});
