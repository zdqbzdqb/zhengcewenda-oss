import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const evalPath = path.resolve(__dirname, 'eval/procurement_qa_regression.json');
const cases = JSON.parse(fs.readFileSync(evalPath, 'utf8'));

const ids = new Set();
const allowedRoutes = new Set([
  'method_decision',
  'process_guidance',
  'policy_lookup',
  'special_scenario',
  'materials_list',
  'risk_compliance',
  'off_topic'
]);

if (cases.length < 30) {
  throw new Error(`expected at least 30 regression cases, got ${cases.length}`);
}

for (const item of cases) {
  if (!item.id || ids.has(item.id)) throw new Error(`duplicate or empty id: ${item.id}`);
  ids.add(item.id);
  if (!item.question || item.question.length < 4) throw new Error(`invalid question for ${item.id}`);
  if (!allowedRoutes.has(item.expectedRoute)) throw new Error(`invalid route for ${item.id}: ${item.expectedRoute}`);
  if (!Array.isArray(item.expectedSignals) || item.expectedSignals.length === 0) {
    throw new Error(`expectedSignals missing for ${item.id}`);
  }
}

console.log(`[RegressionEvalSet] ok: ${cases.length} cases`);
