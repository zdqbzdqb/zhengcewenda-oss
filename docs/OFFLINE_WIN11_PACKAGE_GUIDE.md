# Win11 离线部署包制作说明

本项目的离线部署目标是公司内网 Windows 11 环境：

- 目标机器有 Node.js / npm，没有 pnpm。
- 目标机器不能访问公网。
- 目标机器已有 Ollama，并预置聊天模型和向量模型。
- 目标机器使用 XAMPP 统一管理软件，通过 phpMyAdmin 管理 MySQL，默认 root 空密码。
- 数据库推荐通过离线包内的 `import-database-xampp.bat` 导入；SQL 使用 UTF-8 / utf8mb4 编码，默认排序规则为 `utf8mb4_unicode_ci`。

## 生成离线包

在开发机项目根目录运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-offline-win11-package.ps1
```

默认输出：

```text
package-distribute/policy-guide-offline-win11/
package-distribute/policy-guide-offline-win11.zip
```

`package-distribute/` 已被 `.gitignore` 排除，原因是离线包包含 `node_modules` 和数据库快照，体积较大，不应进入 Git。

## 包内主要内容

- `backend/`：后端源码、`node_modules`、离线 `.env`
- `frontend/dist/`：已构建的前端静态文件
- `database/policy_guide_offline_utf8mb4.sql`：完整数据库快照
- `database/phpmyadmin_parts/`：phpMyAdmin 分片导入兜底 SQL，每片小于 100MB，但仍可能受 phpMyAdmin 上传大小或执行时间限制影响
- `backup-database-xampp.bat`：导入前备份目标机已有 `policy_guide` 库
- `import-database-xampp.bat`：XAMPP MySQL 一键导入脚本
- `start-server.bat`：启动服务脚本
- `check-offline-env.bat`：环境检查脚本
- `README-OFFLINE-DEPLOY.md`：给目标机器使用者看的部署说明

## 最新包说明

按当前项目状态重新制作的离线包包含以下本体修复：

- 管理员在流程图节点详情中编辑名称、说明、资料、风险提示等字段时，不会再把节点从当前采购类型/采购方式链路中移出。
- 流程图节点详情中的 `产出文档`、`常见问题`、`所需资料/材料` 会兼容字符串数组、对象数组、JSON 字符串和中文字段对象，避免只显示图标或序号。
- 管理模块的“一键清空知识库”已改为兼容目标机数据库结构：自动识别当前连接数据库、跳过不存在的旧表、按外键依赖顺序清空法规原文、知识块、Wiki、向量、图谱和标签数据，避免目标机出现 `/api/knowledge/clear-all 500`。
- 清空知识库后会同步清掉后端内存中的 BM25 索引，避免旧法规内容在未重启服务时继续参与智能问答检索。
- 智能问答最终证据排序已调整为 Wiki / RAG / Graph / Dense 优先，BM25 仅作为精确关键词辅助和兜底线索，避免高分通用条款压过内部细则。
- 内部限额、金额、提报路径类证据会被优先识别；本地 LLM 流式失败进入兜底回答时，也会引用命中的限额/提报原文要点。
- embedding 输入长度默认截短并可配置，减少目标机向量模型出现 `the input length exceeds the context length` 的问题。
- 多轮问答已修复“新问题被误合并到上一题”的问题；“我还有个问题”“换个问题”“我想整修/采购/维修/改造……”等会开启新问题，短句事实补充仍会接续上一题。
- 中标/成交公示期质疑场景会吸收“是参与采购活动的供应商”等补充事实，回答直接进入供应商质疑路径，不再重复追问反馈人身份。

## 数据库导出

制作脚本调用本机 `mysqldump` 导出 `policy_guide`，并做两项处理：

- 写入 `SET NAMES utf8mb4`，保证中文内容按 UTF-8/utf8mb4 导入。
- 将导出中可能出现的 `utf8mb4_0900_ai_ci` 统一替换为目标库使用的 `utf8mb4_unicode_ci`。
- 去掉 MySQL 8 dump 中可能出现的 `DEFAULT ENCRYPTION` 子句，避免目标 MySQL 版本不支持该语法时导入失败。
- 去掉全文索引中的 `WITH PARSER ngram` 子句，避免目标 MySQL 未启用 ngram parser 时导入失败。系统仍可使用 BM25、知识块、Wiki、向量和图谱检索。

默认开发机数据库参数：

```text
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=读取 backend/.env；如未配置则为空
DB_NAME=policy_guide
```

如果开发机参数不同，可显式传参：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-offline-win11-package.ps1 `
  -DbPassword "你的开发机MySQL密码" `
  -ChatModel "目标聊天模型名" `
  -EmbedModel "目标向量模型名"
```

如果开发机 MySQL 密码为空，可以传 `-DbPassword ""`；不传时脚本会优先读取 `backend/.env` 里的 `DB_PASSWORD`。

## 目标机器部署

1. 解压 `policy-guide-offline-win11.zip`。
2. 启动 XAMPP 中的 MySQL，并可在 phpMyAdmin 中确认服务可用。
3. 双击 `check-offline-env.bat`。
4. 如果目标机已有旧库，先双击 `backup-database-xampp.bat`，备份文件会写到 `database\backups\`。
5. 双击 `import-database-xampp.bat` 导入 SQL。这是当前实测成功的推荐移植方式。
6. 只有在 bat 无法运行、且确认 phpMyAdmin 上传大小和执行时间足够时，才尝试按顺序导入 `database/phpmyadmin_parts/` 下的分片 SQL。
7. 按目标机器实际模型名修改 `backend\.env` 中的 `LLM_MODEL` 和 `LLM_EMBED_MODEL`。
   如果目标机使用 `nomic-embed-text-v1.5.f32:latest`，同步修改 `LLM_EMBED_MODEL` 后建议重建向量索引。
8. 双击 `start-server.bat`。
9. 浏览器访问 `http://localhost:3001`。

## 数据库导入建议

当前目标机移植已经验证：使用 `import-database-xampp.bat` 可以完成导入；通过 phpMyAdmin 直接导入 SQL 仍可能因为文件体积、PHP 上传限制、请求超时或浏览器中断失败。后续移植优先按 bat 路径执行。

bat 导入使用的是 XAMPP 自带 MySQL 命令行客户端：

```bat
C:\xampp\mysql\bin\mysql.exe -uroot --default-character-set=utf8mb4 < database\policy_guide_offline_utf8mb4.sql
```

如果目标机 MySQL root 不是空密码，需要同时修改：

- `import-database-xampp.bat`
- `backup-database-xampp.bat`
- `backend\.env`

## phpMyAdmin 兜底导入

兜底 SQL 目录：

```text
database/phpmyadmin_parts/
```

按文件名顺序导入：

```text
001_phpmyadmin_import.sql
002_phpmyadmin_import.sql
003_phpmyadmin_import.sql
...
```

不要跳过中间文件。如果某一步失败，建议修复后从 `001` 重新导入。每个分片都会设置 `SET NAMES utf8mb4`，并使用 `utf8mb4_unicode_ci`。

导入前建议先在 phpMyAdmin 里确认 MySQL 字符集支持 `utf8mb4`，并确认 PHP 配置中的 `upload_max_filesize`、`post_max_size` 和 `max_execution_time` 足够大。即使 SQL 分片小于 100MB，phpMyAdmin 仍可能失败；遇到这种情况不要继续拆更碎，改用 `import-database-xampp.bat`。

## 当前限制

- 离线包内不包含 Ollama 模型文件；目标机器需要预先具备模型。
- 如果目标机器的向量模型名称或维度与当前数据库缓存不同，建议在目标机器重建 `kb_embeddings`。
- 当前包以单机部署为主；如果要多人内网访问，需要把 `CORS_ORIGIN` 和访问地址改成目标机器局域网 IP。
## 2026-05-12 最新包内容

本次离线包同步包含以下项目本体修复和增强：

- 智能问答证据选择修复：Wiki、知识块、图谱、向量召回到的内部制度细则优先于 BM25 高分通用条款；BM25 仍保留为精确字面匹配和兜底线索，但不再主导最终答案。
- 多轮上下文修复：显式新问题不再被合并到上一轮；短句补充仍保留多轮能力；供应商质疑场景会吸收身份补充并收敛回答。
- 小上下文模型适配：离线 `.env` 默认写入 `QA_CLAUSE_TEXT_LIMIT=650`，减少 qwen3.5 等模型在 prompt 接近上下文上限时流式空输出。
- 内部限额/提报路径增强：如“金额达到100万元的物资、服务采购项目，按照通专类别分别提报……”这类证据会被识别并进入确定性兜底回答。
- embedding 长度控制：离线 `.env` 默认写入 `KB_EMBED_INPUT_LIMIT=900`、`KB_EMBED_SOURCE_TEXT_LIMIT=1200`，用于适配目标机上下文较短的向量模型。
- 管理模块“一键清空知识库”修复：目标机数据库缺少旧表或存在外键依赖时，不会再因为固定删除表顺序导致 500；接口会按当前实际库表执行清空，并返回已清空/跳过的表清单。
- 智能问答的 `off-topic` 判断后移：初判不明确时先做知识库粗筛，只有知识库也没有可靠证据时才提示非采购/非政策相关。
- 内部制度细则类问题增强：如“价格虚高问题处理”“追缴款项”“调查核实”“从轻处理”“加重处理”等短语会进入风险/处置类检索。
- 智能问答新增本地 LLM 证据重排、结构化证据包和回答后校验：混合检索结果会先在候选证据池内二次重排，再把直接证据/辅助证据/弱证据注入回答 prompt；回答后校验是否编造金额或标准、遗漏用户事实、引用无证据内容。相关开关为 `ENABLE_LLM_EVIDENCE_RERANK`、`QA_LLM_RERANK_CANDIDATES`、`ENABLE_ANSWER_VALIDATION`，默认启用且 fail-open。
- DOCX 导入新增 OfficeCLI 可选增强层：如目标机安装或放置 iOfficeAI/OfficeCLI，可优先使用其结构化解析能力；未安装时自动回退到内置 XML 表格解析和 mammoth。
- 离线包内新增 `docs/OFFICECLI_DOCX_IMPORT.md`，说明 OfficeCLI 的启用方式、环境变量和回退策略。
- 离线包内新增 `docs/QA_QUALITY_LAYER.md`，说明问答质量层的处理链路和配置方式。

OfficeCLI 不随离线包强制携带。如果目标机另行准备 OfficeCLI，可在 `backend\.env` 中增加：

```env
OFFICECLI_PATH=D:\tools\officecli\officecli.exe
ENABLE_OFFICECLI_DOCX=true
```

如不使用 OfficeCLI，无需修改配置；系统会自动使用内置 DOCX 解析链路。

## 2026-05-14 链路页国产浏览器兼容修复

本次离线包同步包含链路流程图页面的布局兼容修复，针对部分国产化终端或国产浏览器访问内网服务时出现的“流程图和节点详情区域很短、下方大量空白、有效内容显示不全”问题。

- `ProcessFlow.vue` 不再依赖 `100dvh` 计算页面高度，改用兼容性更好的 `100vh` 和内容自然撑开。
- 流程图、导图、列表区域增加明确最小高度，避免嵌套 flex 和 `height: 100%` 在旧 Chromium 内核下计算塌陷。
- Vue Flow 容器增加独立高度兜底，避免节点画布被压缩。
- 节点详情、编辑面板和右侧详情栏改用 `100vh` 计算最大高度，内容较长时在面板内部滚动，不再被异常裁切。
- 已执行 `frontend` 构建验证，离线包内 `frontend/dist` 会包含本次修复后的静态文件。
