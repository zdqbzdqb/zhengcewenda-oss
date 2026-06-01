# OfficeCLI DOCX 导入增强说明

本项目已接入 iOfficeAI/OfficeCLI 作为可选的 DOCX 解析增强层，用于改善内部法规 Word 文档导入后的结构化质量。

## 作用范围

- 仅作为 `.docx` 首选解析器。
- 解析失败、未安装或未配置时，自动回退到项目内置 XML 表格解析和 mammoth 兜底。
- 不作为 `.doc` 旧格式的直接解析器；旧版 `.doc` 建议先另存为 `.docx` 或 PDF 后再导入。

## 启用方式

默认会尝试调用系统 PATH 中的 `officecli`：

```powershell
officecli --help
```

如果离线环境中将 OfficeCLI 放在固定目录，可在后端 `.env` 中指定：

```env
OFFICECLI_PATH=D:\tools\officecli\officecli.exe
ENABLE_OFFICECLI_DOCX=true
```

如需禁用该增强层：

```env
ENABLE_OFFICECLI_DOCX=false
```

## 当前接入策略

后端导入 `.docx` 时按以下顺序解析：

1. OfficeCLI：`view <file> annotated --json`
2. OfficeCLI：`view <file> annotated`
3. OfficeCLI：`view <file> text --json`
4. OfficeCLI：`view <file> text`
5. 内置 DOCX XML 表格解析
6. mammoth 原始文本兜底

OfficeCLI 不存在时会静默跳过并缓存状态，避免每次导入都重复报错。

## 后续可升级点

当前先接入 `view` 输出作为稳妥增强。后续如果在目标机验证 `dump` 的 JSON 结构稳定，可以进一步把 Word 标题层级、表格、脚注、批注等映射为更细的知识块元数据。
