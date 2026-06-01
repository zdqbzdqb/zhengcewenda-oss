import dotenv from 'dotenv';
import { getPool } from '../src/models/mysqlModel.js';
import {
  DEFAULT_KNOWLEDGE_AUDIT_QUERIES,
  auditKnowledgeBuild
} from '../src/services/knowledgeBuildAuditService.js';

dotenv.config();

function parseArgs(argv) {
  const args = { queries: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--query' || arg === '-q') {
      if (argv[i + 1]) args.queries.push(argv[++i]);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const queries = args.queries.length ? args.queries : DEFAULT_KNOWLEDGE_AUDIT_QUERIES;
  const pool = await getPool();
  const audit = await auditKnowledgeBuild({ pool, queries });

  console.log('=== Knowledge Build Stats ===');
  console.table(audit.stats);
  console.log('Score:', `${audit.score.percent}%`, audit.score.status, audit.score.checks);

  console.log('\n=== Retrieval Audit ===');
  for (const item of audit.retrieval) {
    console.log(`\n[Query] ${item.query}`);
    console.log('Sources:', JSON.stringify(item.sources));
    for (const evidence of item.top) {
      console.log(`#${evidence.rank} [${evidence.retrievalSource}] ${evidence.title} score=${Number(evidence.score || 0).toFixed(2)}`);
      console.log(`  ${evidence.preview}`);
    }
  }

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
