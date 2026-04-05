import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildChunkspecDatasetConfig,
  runSelfTests,
  writeDatasetFromChunkspec,
} = require('../src/kb/chunkspecDataset.js');

const DEFAULT_FACILITY_ID = 'HKN001GNSN';

function parseArgs(argv) {
  const args = argv.slice(2);
  const facilityIdx = args.indexOf('--facility');
  return {
    facilityId: facilityIdx >= 0 ? args[facilityIdx + 1] : DEFAULT_FACILITY_ID,
  };
}

function main() {
  const options = parseArgs(process.argv);
  const config = buildChunkspecDatasetConfig({ facilityId: options.facilityId });
  runSelfTests();
  try {
    const result = writeDatasetFromChunkspec({
      facilityId: config.facilityId,
      inputPath: config.inputPath,
      outputPath: config.outputPath,
    });
    console.log(`facility_id: ${config.facilityId}`);
    console.log(`Input file: ${config.inputPath}`);
    console.log(`Output records: ${result.records}`);
    console.log(`Wrote: ${config.outputPath}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

main();
