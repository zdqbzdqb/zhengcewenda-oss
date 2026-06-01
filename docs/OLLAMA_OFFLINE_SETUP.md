# Ollama 离线部署指南（Windows）

> 本文档适用于 **无互联网环境** 的 Windows 服务器部署 Ollama 本地大模型服务，配合采购指令系统使用。

---

## 1. 安装前准备

### 1.1 硬件要求

| 组件 | 最低要求 | 推荐配置 |
|------|----------|----------|
| CPU | 4核+ | 8核+（支持 AVX2） |
| 内存 | 8 GB | 16 GB+ |
| 磁盘 | 10 GB 可用 | 20 GB+（含模型） |
| 操作系统 | Windows 10/11 或 Windows Server 2019+ | Windows Server 2022 |

> ⚠️ Ollama 运行时模型全部加载到内存，建议预留 2倍 模型大小的内存。

### 1.2 前置软件

| 软件 | 版本 | 说明 |
|------|------|------|
| Python | 3.10+ | 已随系统 Python 3.10 环境（`offline-deploy\2026-03-08_v2.1_python310`）安装 |
| GPU 驱动 | 最新 | 仅在使用 GPU 推理时需要 |
| Git | 任意版本 | 用于拉取仓库（如需） |

### 1.3 网络要求

- **目标机器**：必须能访问 `D:\workplace\policy-guide-system`（本地文件共享或直连）
- **模型获取**：在有网的电脑上提前下载模型文件，拷贝至目标机器

---

## 2. Windows Ollama 离线安装步骤

### 2.1 下载 Ollama 便携版（离线包）

> 在**有网环境**的电脑上操作：

1. 访问 Ollama 官网下载页面：
   ```
   https://ollama.com/download
   ```
2. 下载 `OllamaWindowsamd64.exe` 或 `OllamaWindowsarm64.exe`（按 CPU 架构选择）
3. 也可直接从 GitHub Releases 下载（更快）：
   ```
   https://github.com/ollama/ollama/releases
   ```
   找最新版本的 `ollama-windows-amd64.exe`（或 `.zip`）

### 2.2 拷贝至目标机器

将下载的 `ollama.exe` 拷贝到目标服务器，例如：
```
D:\workplace\policy-guide-system\ollama\ollama.exe
```

### 2.3 创建模型存储目录

```powershell
# 创建模型存放目录（建议大磁盘）
mkdir D:\ollama-models
```

### 2.4 设置环境变量

在系统环境变量中添加（**需要管理员权限**）：

```powershell
# PowerShell（管理员模式）
[System.Environment]::SetEnvironmentVariable(
  "OLLAMA_HOST", "127.0.0.1:11434",
  "Machine"
)
[System.Environment]::SetEnvironmentVariable(
  "OLLAMA_MODELS", "D:\ollama-models",
  "Machine"
)
[System.Environment]::SetEnvironmentVariable(
  "OLLAMA_NUM_PARALLEL", "4",
  "Machine"
)
```

或在「系统属性 → 高级 → 环境变量」中手动添加：

| 变量名 | 值 | 说明 |
|--------|-----|------|
| `OLLAMA_HOST` | `127.0.0.1:11434` | 监听地址（仅本机访问） |
| `OLLAMA_MODELS` | `D:\ollama-models` | 模型存放路径 |
| `OLLAMA_NUM_PARALLEL` | `4` | 最大并发数 |

### 2.5 验证安装

```powershell
# 启动 Ollama（前台）
.\ollama.exe serve

# 新开一个终端，测试
.\ollama.exe list
```

---

## 3. 模型离线下载方法

> ⚠️ 以下操作在**有网电脑**上执行，完成后将模型文件夹整体拷贝至目标服务器。

### 3.1 下载 Qwen2.5 对话模型

推荐版本：**Qwen2.5-7B**（7B 参数，INT4 量化，约 4.4 GB）

```bash
# 有网环境执行下载
ollama pull qwen2.5:7b

# 或指定量化版本（更小）
ollama pull qwen2.5:3b    # 约 1.8 GB
```

### 3.2 下载 Embedding 模型

```bash
# nomic-embed-text（用于 RAG 向量化）
ollama pull nomic-embed-text
```

### 3.3 导出模型为离线文件

```bash
# 导出模型（生成单个 blob 文件）
# Linux/macOS:
OLLAMA_MODELS=/path/to/models ollama list

# Windows: 模型文件默认在 %USERPROFILE%\.ollama\models
# 路径示例：C:\Users\<用户名>\.ollama\models

# 拷贝整个 models 目录到目标机器
robocopy C:\Users\<用户名>\.ollama\models D:\ollama-models\ /E /MT:8
```

### 3.4 目标机器导入模型

```powershell
# 方法1：直接拷贝 blob 文件到模型目录
# 模型目录结构：
# D:\ollama-models\
#   └── manifests\
#         └── ollama.ai\
#               └── library\
#                     ├── qwen2.5\
#                     │   └── 7b  → 实际指向 blob
#                     └── nomic-embed-text\

# 方法2：创建软链接（推荐，省磁盘）
cmd /c mklink /D C:\Users\<用户名>\.ollama\models D:\ollama-models

# 验证
.\ollama.exe list
```

### 3.5 测试模型

```bash
# 测试对话
ollama run qwen2.5:7b "你好"

# 测试 embedding
ollama run nomic-embed-text "测试文本"
```

---

## 4. 开机自启配置（Windows 任务计划）

### 4.1 创建任务计划

使用 PowerShell（管理员）创建开机自启任务：

```powershell
# 创建 Ollama 自启任务
$Action = New-ScheduledTaskAction `
  -Execute "D:\workplace\policy-guide-system\ollama\ollama.exe" `
  -Argument "serve" `
  -WorkingDirectory "D:\workplace\policy-guide-system\ollama"

$Trigger = New-ScheduledTaskTrigger `
  -AtStartup

$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable:$false

$Principal = New-ScheduledTaskPrincipal `
  -UserId "SYSTEM" `
  -LogonType ServiceAccount `
  -RunLevel Highest

Register-ScheduledTask `
  -TaskName "OllamaService" `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Principal $Principal `
  -Description "Ollama 本地大模型服务"

# 查看任务状态
Get-ScheduledTask -TaskName "OllamaService" | Get-ScheduledTaskInfo
```

### 4.2 手动启动/停止

```powershell
# 启动
Start-ScheduledTask -TaskName "OllamaService"

# 停止（如需重启）
Stop-ScheduledTask -TaskName "OllamaService"

# 查看正在运行的 Ollama 进程
Get-Process -Name "ollama" -ErrorAction SilentlyContinue
```

### 4.3 日志输出（可选，排查问题用）

```powershell
# 将输出重定向到日志文件
$Action = New-ScheduledTaskAction `
  -Execute "D:\workplace\policy-guide-system\ollama\ollama.exe" `
  -Argument "serve >> D:\ollama-models\logs\ollama.log 2>&1" `
  -WorkingDirectory "D:\ollama-models"
```

---

## 5. 与系统对接（环境变量配置）

### 5.1 后端 LLM 配置

系统后端通过环境变量连接 Ollama，确保 `backend/.env`（或系统环境变量）中包含：

```env
# Ollama 连接配置
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_EMBED_MODEL=nomic-embed-text

# 向量库配置（ChromaDB 本地）
VECTOR_STORE_TYPE=chroma
CHROMA_HOST=127.0.0.1:8000

# 如使用 OpenAI 兼容模式
OPENAI_API_BASE=http://127.0.0.1:11434/v1
OPENAI_API_KEY=ollama
```

### 5.2 验证系统连接

```bash
# 测试后端是否能连上 Ollama
curl http://127.0.0.1:11434/api/tags

# 预期输出：{"models":[...]}
```

### 5.3 防火墙配置（如需远程访问）

```powershell
# 仅允许本机访问（推荐）
netsh advfirewall firewall add rule `
  -name "Ollama Local" `
  -dir in `
  -action block `
  -remoteip localsubnet `
  -program "D:\workplace\policy-guide-system\ollama\ollama.exe"
```

---

## 6. 常见问题排查表

| 现象 | 可能原因 | 解决方案 |
|------|----------|----------|
| `ollama: command not found` | 环境变量未生效 | 重启终端或重新登录系统 |
| 模型加载失败（OOM） | 内存不足 | 关闭其他进程，或使用更小的量化模型（如 3B） |
| 首次调用响应极慢 | 模型未完全加载到内存 | 等待 30s 后重试， Ollama 冷启动需 1-3 分钟 |
| ` Ollama 端口 11434 被占用` | 已有其他进程占用 | `netstat -ano \| findstr 11434`，kill 对应 PID |
| 模型 list 为空 | 模型未正确导入 | 检查 `%USERPROFILE%\.ollama\models` 或 `OLLAMA_MODELS` 路径 |
| 开机自启失败 | 任务计划权限不足 | 确认以 SYSTEM 或管理员账号创建 |
| embedding 返回空 | 模型未下载 | 执行 `ollama pull nomic-embed-text` |
| API 调用 404 | 模型名拼写错误 | 检查模型名，如 `qwen2.5:7b` 而非 `qwen2.5-7b` |
| 中文乱码 | 终端编码问题 | 设置 `$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8` |

### 快速诊断命令

```powershell
# 1. 检查 Ollama 进程
Get-Process -Name "ollama" -ErrorAction SilentlyContinue

# 2. 检查端口
netstat -ano | findstr 11434

# 3. 检查模型列表
ollama list

# 4. 检查环境变量
[System.Environment]::GetEnvironmentVariable("OLLAMA_MODELS", "Machine")

# 5. 查看任务计划状态
Get-ScheduledTask -TaskName "OllamaService" | Get-ScheduledTaskInfo
```

---

## 7. OCR 额外 Python 依赖说明

> OCR 功能依赖 `rapidocr_onnxruntime`，需在 Python 3.10 环境中额外安装。

### 7.1 依赖清单

| 包名 | 版本 | 用途 |
|------|------|------|
| `rapidocr_onnxruntime` | 最新 | OCR 引擎（离线推理） |
| `pdfplumber` | ≥0.10.0 | PDF 文字提取 |
| `mammoth` | ≥1.6.0 | DOCX 转 Markdown |

### 7.2 离线安装步骤

```bash
# 在有网环境下载 wheel 包
pip download rapidocr_onnxruntime pdfplumber mammoth -d D:\wheels

# 拷贝 wheels 目录到目标机器，然后离线安装
pip install --no-index --find-links=D:\wheels rapidocr_onnxruntime pdfplumber mammoth
```

### 7.3 验证 OCR

```bash
python -c "from rapidocr_onnxruntime import RapidOCR; print('OCR OK')"
python -c "import pdfplumber; print('pdfplumber OK')"
python -c "import mammoth; print('mammoth OK')"
```

### 7.4 OCR 调用方式

系统 OCR 通过 `backend/scripts/ocr_text.py` 调用：

```bash
# 基本用法
python backend/scripts/ocr_text.py <文件路径>

# 示例
python backend/scripts/ocr_text.py D:\docs\采购办法.pdf
python backend/scripts/ocr_text.py D:\docs\扫描件.png
```

---

## 附录：完整部署检查清单

```
□ Ollama 安装包已拷贝到目标机器
□ 模型文件已拷贝到 D:\ollama-models
□ 环境变量 OLLAMA_HOST, OLLAMA_MODELS 已配置
□ Ollama 开机自启任务已创建
□ 防火墙规则已配置（仅本地访问）
□ Python OCR 依赖已安装（rapidocr_onnxruntime, pdfplumber, mammoth）
□ 后端 .env 中 OLLAMA_BASE_URL 已配置
□ 后端能成功调用 Ollama API
□ OCR 功能测试通过
```
