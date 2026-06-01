import 'dotenv/config';
import { getPool } from '../src/models/mysqlModel.js';
import {
  ensurePolicyTagTables,
  upsertPolicyTaxonomy,
  tagAndSaveClause
} from '../src/services/policyTagRepository.js';

async function main() {
  const pool = await getPool();
  await ensurePolicyTagTables(pool);
  await upsertPolicyTaxonomy(pool);

  const [clauses] = await pool.execute(
    `SELECT id, title, content, category, chapter, parent_regulation_id,
            regulation_type, internal_level
     FROM regulations
     WHERE is_clause = TRUE AND status = 'active'
     ORDER BY parent_regulation_id, CAST(clause_number AS UNSIGNED), title`
  );

  let tagged = 0;
  let saved = 0;

  for (const clause of clauses) {
    const result = await tagAndSaveClause(pool, clause);
    if (result.tags.length > 0) tagged++;
    saved += result.saved;
  }

  console.log(`policy tags rebuilt: clauses=${clauses.length}, tagged=${tagged}, saved=${saved}`);
  process.exit(0);
}

main().catch(error => {
  console.error('rebuild policy tags failed:', error);
  process.exit(1);
});
