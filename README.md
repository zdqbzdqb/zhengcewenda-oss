# zhengcewenda

政务政策问答与采购流程指引系统。项目基于 Vue 3、Node.js、MySQL 和本地/兼容 OpenAI 的大模型接口，提供政策文档管理、采购流程导航、法规知识库检索、RAG 问答、问答历史、审计日志和多格式导出能力。

> This public repository is a sanitized open-source distribution. Runtime secrets, private deployment files, local uploads, test screenshots, full database dumps, and bundled regulation corpora were intentionally excluded.

## Features

- Policy and procurement workflow navigation by procurement type, method, and process node.
- Regulation knowledge base import with chunking, BM25 retrieval, optional dense retrieval, and QA evidence display.
- LLM-backed policy QA through Ollama or an OpenAI-compatible internal endpoint.
- Admin configuration for model settings, answer behavior, import jobs, and knowledge-base maintenance.
- QA history, audit logs, password policy hardening, backup/restore scripts, and export tools.
- Offline deployment notes for Windows-oriented environments.

## Tech Stack

| Layer | Stack |
| --- | --- |
| Frontend | Vue 3, Vite, Vue Router, Pinia, Element Plus, Vue Flow, ECharts |
| Backend | Node.js, Express, MySQL, JWT, Winston |
| Retrieval | BM25, optional ChromaDB/dense retrieval, policy graph retrieval |
| LLM | Ollama or OpenAI-compatible chat endpoint |
| Document processing | mammoth, pdf-parse, docx, xlsx, adm-zip |
| Tests | Jest and local verification scripts |

## Repository Layout

```text
backend/       Express API, services, models, migrations, tests
frontend/      Vue 3 application
database/      schema and migration scripts only
deploy/        offline/deployment-oriented source copy
docs/          architecture, import, export, QA, and deployment notes
```

## What Is Not Included

The private working repository contains local artifacts that are not suitable for a public OSS release. This repository excludes:

- `.env` files and deployment secrets.
- Feishu/external API test scripts that previously contained hard-coded credentials.
- Local uploads, proofshot artifacts, internal agent configuration, and workspace cache files.
- Full SQL dumps and data-only exports.
- Bundled regulation/source document corpus. Import your own public or licensed policy documents through the knowledge-base UI.

See [PUBLIC_DATA_NOTICE.md](PUBLIC_DATA_NOTICE.md) for the public data boundary.

## Quick Start

### Prerequisites

- Node.js 18+
- MySQL 8+
- Optional: Ollama for local LLM inference
- Optional: ChromaDB for dense retrieval

### Database

Create the database and load the schema:

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS policy_guide DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p policy_guide < database/schema.sql
```

Apply additional migrations in `database/migrations/` as needed for your deployment.

### Backend

```bash
cd backend
npm install
copy .env.example .env
npm run dev
```

Edit `backend/.env` before starting. At minimum configure `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, and your LLM settings.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

By default, the frontend expects the API to be reachable through the configured Vite proxy or `VITE_API_BASE_URL`.

## LLM Configuration

The backend supports:

- Ollama-compatible local inference, such as `http://localhost:11434`.
- OpenAI-compatible chat APIs through an internal base URL and optional API key.

Do not commit API keys. Keep all credentials in local `.env` files or your deployment secret manager.

## Development

Useful commands:

```bash
cd backend && npm test
cd frontend && npm run build
```

The frontend package is marked `private` to prevent accidental npm publication. The repository itself is open source under the MIT License.

## Security

Please do not open public issues containing credentials, private government data, or production logs. See [SECURITY.md](SECURITY.md).

## License

MIT License. See [LICENSE](LICENSE).
