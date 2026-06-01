# QA Multi-turn State and Internal API Update

Date: 2026-05-08

## Conversation lifecycle

- Conversation state is intentionally short-lived and in-memory only.
- Backend restart clears all pending clarification state by design.
- The frontend no longer stores `policy_qa_session_id` in `sessionStorage`.
- Refreshing the page, closing the page, or opening a new page creates a fresh `sessionId` and starts a new conversation.
- Within one live page session, the frontend still sends the same `sessionId` so the backend can complete a short clarification loop:
  - assistant asks for missing fields;
  - user replies with only the missing fields;
  - backend merges the clarification into the original question and continues analysis.

## Internal company API configuration

Admin LLM settings now support `provider=internal` for an offline intranet deployment where a company compute center replaces the local Ollama service.

Backend changes:

- `backend/src/routes/settings.js`
  - Adds internal API settings:
    - `LLM_INTERNAL_API_URL`
    - `LLM_INTERNAL_API_KEY`
    - `LLM_INTERNAL_CHAT_MODEL`
    - `LLM_INTERNAL_EMBED_MODEL`
    - `LLM_INTERNAL_API_TYPE`
    - `LLM_INTERNAL_MAX_CONCURRENCY`
  - `GET /settings/llm` never returns the API key value; it only returns `apiKeyConfigured`.
  - `POST /settings/llm` updates the key only when `apiKey` is non-empty.
  - Fixes the old typo by saving embeddings to `LLM_EMBED_MODEL`, not `LLM_LLM_EMBED_MODEL`.
  - Adds `POST /settings/internal/test` for internal API connectivity testing.
- `backend/src/services/lawQAAgent.js`
  - When `LLM_PROVIDER=internal`, final answer generation supports both Ollama-compatible and OpenAI-compatible APIs.
  - The default internal protocol is `ollama-compatible`, which calls `/api/chat` and is suitable for a compute center serving DeepSeek through Ollama.
  - Supports both non-streaming and SSE streaming responses.
  - Does not log `Authorization` headers or API keys.
- `backend/src/services/ragService.js`
  - The legacy RAG path now supports internal API chat and embedding calls.
  - `ollama-compatible` uses `/api/chat` and `/api/embeddings`; `openai-compatible` uses `/chat/completions` and `/embeddings`.

Frontend changes:

- `frontend/src/views/Admin.vue`
  - Adds provider option: company internal API.
  - Adds fields for internal API URL, API key, chat model, embedding model, protocol type, and maximum concurrency.
  - Protocol choices are `Ollama Compatible` and `OpenAI Compatible`; default is `Ollama Compatible`.
  - For DeepSeek served by Ollama, set the chat model to the exact Ollama tag exposed by the compute center, for example `deepseek-r1:32b`, `deepseek-r1:70b`, or the company-defined tag.
  - Clears the API key input after saving.
  - Shows only configured/not configured state when loading settings.
- `frontend/src/views/PolicyQA.vue`
  - Keeps the session ID only in page memory.
  - Does not persist the session ID across refreshes.

Assumption:

- The company compute center primarily exposes an Ollama-compatible API because it runs DeepSeek through Ollama. If the center later adds an OpenAI-compatible gateway, switch the protocol in Admin settings without changing the rest of the QA flow.
