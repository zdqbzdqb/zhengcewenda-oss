<template>
  <div class="admin-page">
    <div class="page-header">
      <h2>系统管理</h2>
      <div class="header-actions">
        <el-button type="primary" @click="showPasswordDialog = true">
          <el-icon><Lock /></el-icon>修改密码
        </el-button>
      </div>
    </div>

    <el-tabs v-model="activeTab">
      <!-- LLM配置 -->
      
<el-tab-pane label="LLM智能问答" name="llm">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>LLM模型配置</span>
              <el-button type="primary" @click="saveLLMConfig" :loading="saving">
                <el-icon><Check /></el-icon>保存配置
              </el-button>
            </div>
          </template>
          
          <el-form :model="llmConfig" label-width="120px" class="llm-form">
            <el-form-item label="启用LLM">
              <el-switch v-model="llmConfig.enabled" />
              <span class="form-tip">关闭后仅使用关键词检索，不启用AI生成</span>
            </el-form-item>
            
            <el-form-item label="模型提供商">
              <el-radio-group v-model="llmConfig.provider">
                <el-radio value="ollama">本地Ollama</el-radio>
                <el-radio value="internal">公司内部API</el-radio>
                <el-radio value="openai">OpenAI API</el-radio>
                <el-radio value="custom">自定义API</el-radio>
              </el-radio-group>
            </el-form-item>
            
            <el-form-item label="API地址" v-if="llmConfig.provider !== 'internal'">
              <el-input 
                v-model="llmConfig.apiUrl" 
                placeholder="http://localhost:11434"
              >
                <template #append>
                  <el-button @click="testLLMConnection" :loading="testing">
                    测试连接
                  </el-button>
                </template>
              </el-input>
              <div class="form-tip">本地Ollama: http://localhost:11434 或 http://本机IP:11434</div>
            </el-form-item>
            
            <template v-if="llmConfig.provider === 'internal'">
              <el-form-item label="内部API地址">
                <el-input
                  v-model="llmConfig.internalApiUrl"
                  placeholder="http://llm-api.internal/v1"
                >
                  <template #append>
                    <el-button @click="testLLMConnection" :loading="testing">
                      测试连接
                    </el-button>
                  </template>
                </el-input>
                <div class="form-tip">兼容 OpenAI Chat Completions，例如 http://host:port/v1</div>
              </el-form-item>

              <el-form-item label="内部API Key">
                <el-input
                  v-model="llmConfig.apiKey"
                  type="password"
                  show-password
                  :placeholder="llmConfig.apiKeyConfigured ? '已配置，留空则不修改' : '如内部API需要鉴权，请填写'"
                />
                <div class="form-tip">密钥只会写入后端配置，读取配置时不会回显。</div>
              </el-form-item>

              <el-form-item label="内部对话模型">
                <el-input v-model="llmConfig.internalChatModel" placeholder="例如 deepseek-r1:32b / deepseek-r1:70b" />
              </el-form-item>

              <el-form-item label="内部向量模型">
                <el-input v-model="llmConfig.internalEmbedModel" placeholder="例如 bge-m3 或 text-embedding" />
              </el-form-item>

              <el-form-item label="API协议">
                <el-select v-model="llmConfig.internalApiType" style="width: 100%;">
                  <el-option label="Ollama Compatible" value="ollama-compatible" />
                  <el-option label="OpenAI Compatible" value="openai-compatible" />
                </el-select>
              </el-form-item>

              <el-form-item label="最大并发">
                <el-input-number v-model="llmConfig.internalMaxConcurrency" :min="1" :max="128" :step="1" />
                <div class="form-tip">记录算力中心支持的并发能力，后续可用于队列和限流。</div>
              </el-form-item>
            </template>

            <el-form-item label="可用模型" v-if="chatModels.length > 0 && llmConfig.provider === 'ollama'">
              <el-select v-model="llmConfig.model" placeholder="选择模型">
                <el-option 
                  v-for="m in chatModels" 
                  :key="m.name" 
                  :label="m.name" 
                  :value="m.name"
                >
                  <span>{{ m.name }}</span>
                  <span style="color: #999; font-size: 12px; margin-left: 10px;">
                    {{ (m.size / 1024 / 1024 / 1024).toFixed(1) }}GB
                  </span>
                </el-option>
              </el-select>
              <el-button text type="primary" @click="fetchOllamaModels" :loading="loadingModels">
                <el-icon><Refresh /></el-icon>刷新模型列表
              </el-button>
            </el-form-item>
            
            <el-form-item label="手动输入模型" v-else-if="llmConfig.provider !== 'internal'">
              <el-input v-model="llmConfig.model" placeholder="如: qwen2.5:32b" />
              <div class="form-tip">如果下拉列表为空，请先点击"测试连接"获取可用模型</div>
            </el-form-item>
            
            <el-form-item label="对话模型" v-if="llmConfig.provider === 'ollama'">
              <el-select v-model="llmConfig.model" placeholder="选择对话模型" style="width: 100%;">
                <el-option 
                  v-for="m in chatModels" 
                  :key="m.name" 
                  :label="m.name" 
                  :value="m.name"
                >
                  <span>{{ m.name }}</span>
                  <span style="color: #999; font-size: 12px; margin-left: 10px;">
                    {{ (m.size / 1024 / 1024 / 1024).toFixed(1) }}GB
                  </span>
                </el-option>
              </el-select>
              <div class="form-tip">用于智能问答和链路生成的对话模型</div>
            </el-form-item>

            <el-form-item label="向量模型" v-if="llmConfig.provider === 'ollama'">
              <el-select v-model="llmConfig.embedModel" placeholder="选择向量模型" style="width: 100%;">
                <el-option 
                  v-for="m in embedModels" 
                  :key="m.name" 
                  :label="m.name" 
                  :value="m.name"
                >
                  <span>{{ m.name }}</span>
                  <span style="color: #999; font-size: 12px; margin-left: 10px;">
                    {{ (m.size / 1024 / 1024).toFixed(0) }}MB
                  </span>
                </el-option>
              </el-select>
              <div class="form-tip">用于语义检索和法规向量匹配</div>
            </el-form-item>
            
            <el-form-item label="Temperature">
              <el-slider v-model="llmConfig.temperature" :min="0" :max="1" :step="0.1" show-stops />
              <span class="slider-value">{{ llmConfig.temperature }}</span>
              <div class="form-tip">生成随机性，0更稳定，1更有创意</div>
            </el-form-item>
            
            <el-form-item label="最大Token">
              <el-input-number v-model="llmConfig.maxTokens" :min="100" :max="8000" :step="100" />
            </el-form-item>
            
            <el-alert 
              v-if="testResult" 
              :title="testResult.success ? '连接成功' : '连接失败'"
              :type="testResult.success ? 'success' : 'error'"
              :description="testResult.message"
              show-icon
              :closable="false"
              style="margin-bottom: 20px;"
            />
          </el-form>
        </el-card>
        
        <el-card class="help-card">
          <template #header>
            <span>配置帮助</span>
          </template>
          <el-collapse>
            <el-collapse-item title="如何部署本地Ollama？" name="ollama-deploy">
              <ol>
                <li>从 <a href="https://ollama.com" target="_blank">ollama.com</a> 下载安装Ollama</li>
                <li>打开终端，运行 <code>ollama run qwen2.5:32b</code> 下载并运行模型</li>
                <li>确保Ollama服务运行在 11434 端口</li>
                <li>在内网环境下，Ollama需部署在能访问到的服务器上</li>
              </ol>
            </el-collapse-item>
            <el-collapse-item title="如何在内网使用？" name="inner-net">
              <p>在内网环境下：</p>
              <ul>
                <li>将Ollama部署在可访问的服务器上</li>
                <li>将API地址改为服务器IP，如 <code>http://192.168.1.100:11434</code></li>
                <li>确保防火墙开放11434端口</li>
              </ul>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!-- BM25索引管理 -->
        <el-card style="margin-top: 20px;">
          <template #header>
            <div class="card-header">
              <span>BM25索引管理</span>
              <el-button type="primary" @click="refreshIndex" :loading="refreshing">
                <el-icon><Refresh /></el-icon>刷新索引
              </el-button>
            </div>
          </template>

          <el-descriptions :column="2" border>
            <el-descriptions-item label="文档数量">
              {{ indexStatus.documentCount || 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="最后更新">
              {{ formatTime(indexStatus.lastRefreshTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="索引大小">
              {{ formatBytes(indexStatus.indexSizeBytes) }}
            </el-descriptions-item>
            <el-descriptions-item label="状态">
              <el-tag :type="indexStatus.isReady ? 'success' : 'danger'">
                {{ indexStatus.isReady ? '正常' : '未初始化' }}
              </el-tag>
            </el-descriptions-item>
          </el-descriptions>

          <el-alert type="info" style="margin-top: 16px;" :closable="false">
            <template #title>
              <span style="font-size: 13px;">索引说明</span>
            </template>
            <div style="font-size: 12px; line-height: 1.6;">
              BM25索引用于法规条款的全文检索。导入或删除法规后会自动刷新（5秒防抖），也可手动刷新。
            </div>
          </el-alert>
        </el-card>
      </el-tab-pane>

      <!-- 知识库管理 -->
      <el-tab-pane label="知识库" name="regulations">
        <Knowledge />
      </el-tab-pane>

      <!-- 法规导入 -->
      <el-tab-pane label="单个导入" name="import">
        <el-card style="margin-bottom: 16px;">
          <template #header>
            <div class="card-header">
              <span>📥 法规导入</span>
              <el-tag type="info">向知识库批量导入法规文档</el-tag>
            </div>
          </template>

          <el-steps :active="importStep" finish-status="success" align-center style="margin-bottom: 24px;">
            <el-step title="上传文件" />
            <el-step title="解析结构" />
            <el-step title="内容预览" />
            <el-step title="导入完成" />
          </el-steps>

          <!-- Step 0: 上传Word文件 -->
          <div v-if="importStep === 0" class="import-step">
            <!-- 法规类型选择 -->
            <el-card style="margin-bottom: 16px;" shadow="never">
              <template #header>
                <span style="font-weight: 600;">📋 法规分类</span>
              </template>
              <el-form :inline="true">
                <el-form-item label="法规类型">
                  <el-select v-model="importRegulationType" style="width: 160px;" @change="onRegulationTypeChange">
                    <el-option label="国家法规" value="national" />
                    <el-option label="内部法规" value="internal" />
                  </el-select>
                </el-form-item>
                <el-form-item v-if="importRegulationType === 'internal'" label="内部级别">
                  <el-select v-model="importInternalLevel" style="width: 160px;" placeholder="选择级别">
                    <el-option v-for="level in internalLevels" :key="level.id" :label="level.level_name" :value="level.level_number" />
                  </el-select>
                </el-form-item>
              </el-form>
            </el-card>

            <el-upload
              ref="importUploadRef"
              class="import-uploader"
              drag
              :auto-upload="false"
              :limit="1"
              :on-change="handleImportFileChange"
              accept=".docx,.pdf,.txt,.md"
            >
              <el-icon size="56" color="#667eea"><UploadFilled /></el-icon>
              <div class="import-upload-text">拖拽法规文档到这里，或点击上传</div>
              <div class="import-upload-hint">支持 .docx, .pdf, .txt, .md；旧版 .doc 请先另存为 .docx 或 .pdf</div>
            </el-upload>
            <div style="text-align: center; margin-top: 20px;">
              <el-button type="primary" size="large" @click="startParseDoc" :disabled="!importFile" :loading="importing">
                解析并预览 <el-icon><Document /></el-icon>
              </el-button>
            </div>
          </div>

          <!-- Step 1: 解析预览 -->
          <div v-if="importStep === 1" class="import-step">
            <el-alert v-if="importDocInfo" type="success" show-icon style="margin-bottom: 16px;">
              文档已解析：约 {{ importDocInfo.pageEstimate }} 页，{{ importDocInfo.totalChars }} 字，检测到 {{ importDocInfo.chapters }} 个章节
            </el-alert>
            <el-alert v-if="importWarning" type="warning" show-icon style="margin-bottom: 16px;">
              {{ importWarning }}
            </el-alert>
            <el-alert v-if="importErrorMsg" type="error" show-icon style="margin-bottom: 16px;">
              {{ importErrorMsg }}
            </el-alert>
            
            <div style="margin-bottom: 16px;">
              <h4>法规内容预览</h4>
              <el-input
                v-model="importPreview"
                type="textarea"
                :rows="20"
                placeholder="法规内容"
                style="font-family: monospace; font-size: 13px;"
                readonly
              />
            </div>
            
            <div style="text-align: center;">
              <el-button @click="importStep = 0">重新上传</el-button>
              <el-button type="primary" @click="confirmImport" :loading="importing">
                确认导入知识库 <el-icon><Check /></el-icon>
              </el-button>
            </div>
          </div>

          <!-- Step 2: 导入中 -->
          <div v-if="importStep === 2" class="import-step">
            <div style="text-align: center; padding: 60px 40px;">
              <el-icon class="is-loading" size="64" color="#667eea"><Loading /></el-icon>
              <h3 style="margin: 20px 0 8px;">正在导入中...</h3>
              <p style="color: #909399;">请勿关闭页面</p>
            </div>
          </div>

          <!-- Step 3: 完成 -->
          <div v-if="importStep === 3" class="import-step">
            <el-result icon="success" :title="importSuccessTitle">
              <template #sub-title>
                <div>{{ importSuccessMessage }}</div>
              </template>
              <template #extra>
                <el-button type="primary" @click="goToKnowledge" style="margin-top: 16px;">前往知识库查看</el-button>
                <el-button @click="resetImport" style="margin-top: 16px;">继续导入</el-button>
              </template>
            </el-result>
          </div>
        </el-card>

      </el-tab-pane>

      <!-- 批量导入 -->
      <el-tab-pane label="批量导入" name="batch-import">
        <el-card style="margin-bottom: 16px;">
          <template #header>
            <div class="card-header">
              <span>📦 批量导入法规</span>
              <el-tag type="info">支持ZIP批量上传和Excel元数据导入</el-tag>
            </div>
          </template>

          <el-tabs v-model="batchImportMode" type="border-card">
            <!-- ZIP批量上传 -->
            <el-tab-pane label="ZIP批量上传" name="zip">
              <el-alert type="info" style="margin-bottom: 20px;" show-icon>
                <template #title>使用说明</template>
                <div style="font-size: 13px; line-height: 1.8;">
                  1. 将多个法规文档（.pdf, .docx, .txt, .md）打包成ZIP文件（最大100MB）；旧版 .doc 请先另存为 .docx 或 .pdf<br>
                  2. 选择法规类型和级别（所有文件使用相同分类）<br>
                  3. 上传ZIP文件，系统自动解压并批量导入<br>
                  4. 查看导入结果，失败的文件可单独重试
                </div>
              </el-alert>

              <!-- 法规分类 -->
              <el-card style="margin-bottom: 16px;" shadow="never">
                <template #header>
                  <span style="font-weight: 600;">📋 法规分类</span>
                </template>
                <el-form :inline="true">
                  <el-form-item label="法规类型">
                    <el-select v-model="batchRegulationType" style="width: 160px;" @change="onBatchRegulationTypeChange">
                      <el-option label="国家法规" value="national" />
                      <el-option label="内部法规" value="internal" />
                    </el-select>
                  </el-form-item>
                  <el-form-item v-if="batchRegulationType === 'internal'" label="内部级别">
                    <el-select v-model="batchInternalLevel" style="width: 160px;" placeholder="选择级别">
                      <el-option v-for="level in internalLevels" :key="level.id" :label="level.level_name" :value="level.level_number" />
                    </el-select>
                  </el-form-item>
                </el-form>
              </el-card>

              <!-- 上传区域 -->
              <el-upload
                ref="batchZipUploadRef"
                class="batch-uploader"
                drag
                :auto-upload="false"
                :limit="1"
                :on-change="handleBatchZipChange"
                accept=".zip"
              >
                <el-icon size="56" color="#667eea"><UploadFilled /></el-icon>
                <div class="import-upload-text">拖拽ZIP文件到这里，或点击上传</div>
                <div class="import-upload-hint">支持 .zip 格式，最大100MB</div>
              </el-upload>

              <div style="text-align: center; margin-top: 20px;">
                <el-button type="primary" size="large" @click="startBatchZipImport" :disabled="!batchZipFile" :loading="batchImporting">
                  开始批量导入 <el-icon><Upload /></el-icon>
                </el-button>
              </div>

              <!-- 导入进度 -->
              <div v-if="batchImporting" style="margin-top: 20px;">
                <el-progress :percentage="batchProgress" :status="batchProgress === 100 ? 'success' : undefined">
                  <span>{{ batchProcessed }} / {{ batchTotal }}</span>
                </el-progress>
              </div>

              <!-- 导入结果 -->
              <div v-if="batchResult" style="margin-top: 20px;">
                <el-alert :type="batchResult.failed.length === 0 ? 'success' : 'warning'" show-icon style="margin-bottom: 16px;">
                  <template #title>
                    导入完成：成功 {{ batchResult.success.length }} 个，失败 {{ batchResult.failed.length }} 个
                  </template>
                </el-alert>

                <el-tabs type="border-card">
                  <el-tab-pane :label="`成功 (${batchResult.success.length})`">
                    <el-table :data="batchResult.success" stripe max-height="400">
                      <el-table-column prop="fileName" label="文件名" min-width="200" />
                      <el-table-column prop="title" label="法规名称" min-width="200" />
                      <el-table-column prop="chapters" label="章节数" width="100" align="center" />
                      <el-table-column prop="chars" label="字数" width="100" align="center" />
                      <el-table-column label="状态" width="100" align="center">
                        <template #default>
                          <el-tag type="success">成功</el-tag>
                        </template>
                      </el-table-column>
                    </el-table>
                  </el-tab-pane>

                  <el-tab-pane :label="`失败 (${batchResult.failed.length})`" v-if="batchResult.failed.length > 0">
                    <el-table :data="batchResult.failed" stripe max-height="400">
                      <el-table-column prop="fileName" label="文件名" min-width="200" />
                      <el-table-column prop="reason" label="失败原因" min-width="300" />
                      <el-table-column label="操作" width="120" align="center">
                        <template #default="{ row }">
                          <el-button size="small" type="primary" @click="retryFailedFile(row)">
                            重试
                          </el-button>
                        </template>
                      </el-table-column>
                    </el-table>
                  </el-tab-pane>
                </el-tabs>

                <div style="text-align: center; margin-top: 20px;">
                  <el-button @click="resetBatchImport">继续导入</el-button>
                  <el-button type="primary" @click="goToKnowledge">前往知识库查看</el-button>
                </div>
              </div>
            </el-tab-pane>

            <!-- Excel批量导入 -->
            <el-tab-pane label="Excel批量导入" name="excel">
              <el-alert type="info" style="margin-bottom: 20px;" show-icon>
                <template #title>使用说明</template>
                <div style="font-size: 13px; line-height: 1.8;">
                  1. 下载Excel模板，填写法规元数据（文件名、法规名称、分类、级别、生效日期）<br>
                  2. 将所有法规文档打包成ZIP文件<br>
                  3. 同时上传Excel和ZIP文件<br>
                  4. 系统根据Excel元数据批量导入，支持不同文件使用不同分类和级别
                </div>
              </el-alert>

              <!-- 下载模板 -->
              <div style="text-align: center; margin-bottom: 20px;">
                <el-button type="success" size="large" @click="downloadExcelTemplate">
                  <el-icon><Download /></el-icon>下载Excel模板
                </el-button>
              </div>

              <!-- 上传区域 -->
              <el-row :gutter="20">
                <el-col :span="12">
                  <el-card shadow="never">
                    <template #header>
                      <span style="font-weight: 600;">1. 上传Excel元数据</span>
                    </template>
                    <el-upload
                      ref="excelUploadRef"
                      class="batch-uploader-small"
                      drag
                      :auto-upload="false"
                      :limit="1"
                      :on-change="handleExcelChange"
                      accept=".xlsx,.xls"
                    >
                      <el-icon size="40" color="#67c23a"><Document /></el-icon>
                      <div class="import-upload-text" style="font-size: 14px;">上传Excel文件</div>
                      <div class="import-upload-hint">支持 .xlsx, .xls</div>
                    </el-upload>
                  </el-card>
                </el-col>

                <el-col :span="12">
                  <el-card shadow="never">
                    <template #header>
                      <span style="font-weight: 600;">2. 上传ZIP文件包</span>
                    </template>
                    <el-upload
                      ref="excelZipUploadRef"
                      class="batch-uploader-small"
                      drag
                      :auto-upload="false"
                      :limit="1"
                      :on-change="handleExcelZipChange"
                      accept=".zip"
                    >
                      <el-icon size="40" color="#409eff"><FolderOpened /></el-icon>
                      <div class="import-upload-text" style="font-size: 14px;">上传ZIP文件</div>
                      <div class="import-upload-hint">包含所有法规文档</div>
                    </el-upload>
                  </el-card>
                </el-col>
              </el-row>

              <div style="text-align: center; margin-top: 20px;">
                <el-button type="primary" size="large" @click="startExcelBatchImport" :disabled="!excelFile || !excelZipFile" :loading="excelBatchImporting">
                  开始批量导入 <el-icon><Upload /></el-icon>
                </el-button>
              </div>

              <!-- 导入进度 -->
              <div v-if="excelBatchImporting" style="margin-top: 20px;">
                <el-progress :percentage="excelBatchProgress" :status="excelBatchProgress === 100 ? 'success' : undefined">
                  <span>{{ excelBatchProcessed }} / {{ excelBatchTotal }}</span>
                </el-progress>
              </div>

              <!-- 导入结果 -->
              <div v-if="excelBatchResult" style="margin-top: 20px;">
                <el-alert :type="excelBatchResult.failed.length === 0 ? 'success' : 'warning'" show-icon style="margin-bottom: 16px;">
                  <template #title>
                    导入完成：成功 {{ excelBatchResult.success.length }} 个，失败 {{ excelBatchResult.failed.length }} 个
                  </template>
                </el-alert>

                <el-tabs type="border-card">
                  <el-tab-pane :label="`成功 (${excelBatchResult.success.length})`">
                    <el-table :data="excelBatchResult.success" stripe max-height="400">
                      <el-table-column prop="fileName" label="文件名" min-width="200" />
                      <el-table-column prop="title" label="法规名称" min-width="200" />
                      <el-table-column prop="chapters" label="章节数" width="100" align="center" />
                      <el-table-column prop="chars" label="字数" width="100" align="center" />
                      <el-table-column label="状态" width="100" align="center">
                        <template #default>
                          <el-tag type="success">成功</el-tag>
                        </template>
                      </el-table-column>
                    </el-table>
                  </el-tab-pane>

                  <el-tab-pane :label="`失败 (${excelBatchResult.failed.length})`" v-if="excelBatchResult.failed.length > 0">
                    <el-table :data="excelBatchResult.failed" stripe max-height="400">
                      <el-table-column prop="fileName" label="文件名" min-width="200" />
                      <el-table-column prop="reason" label="失败原因" min-width="300" />
                    </el-table>
                  </el-tab-pane>
                </el-tabs>

                <div style="text-align: center; margin-top: 20px;">
                  <el-button @click="resetExcelBatchImport">继续导入</el-button>
                  <el-button type="primary" @click="goToKnowledge">前往知识库查看</el-button>
                </div>
              </div>
            </el-tab-pane>
          </el-tabs>
        </el-card>
      </el-tab-pane>

      <!-- 内部法规级别管理 -->
      <el-tab-pane label="级别管理" name="levels">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>📑 内部法规级别管理</span>
              <el-tag type="warning">编辑各级别名称</el-tag>
            </div>
          </template>

          <el-alert type="info" style="margin-bottom: 20px;" show-icon>
            设置内部法规的级别名称，这些级别将用于法规导入时的分类，以及智能问答时的层级匹配。
          </el-alert>

          <el-table :data="internalLevels" stripe>
            <el-table-column prop="level_number" label="级别编号" width="120">
              <template #default="{ row }">
                <el-tag>{{ row.level_number }}级</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="级别名称" min-width="200">
              <template #default="{ row }">
                <el-input v-model="row.level_name" size="small" placeholder="输入级别名称" @change="saveLevelName(row)" />
              </template>
            </el-table-column>
            <el-table-column label="级别描述" min-width="300">
              <template #default="{ row }">
                <el-input v-model="row.description" size="small" placeholder="输入描述" @change="saveLevelDesc(row)" />
              </template>
            </el-table-column>
            <el-table-column prop="sort_order" label="排序" width="100" />
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 问答统计 -->
      <el-tab-pane label="问答统计" name="qa-stats">
        <el-card style="margin-bottom: 20px;">
          <template #header>
            <div class="card-header">
              <span>导出问答历史</span>
            </div>
          </template>
          <el-form :inline="true">
            <el-form-item label="时间范围">
              <el-date-picker
                v-model="qaExportDateRange"
                type="daterange"
                range-separator="至"
                start-placeholder="开始日期"
                end-placeholder="结束日期"
                value-format="YYYY-MM-DD"
                style="width: 280px;"
              />
            </el-form-item>
            <el-form-item label="导出格式">
              <el-radio-group v-model="qaExportFormat">
                <el-radio value="csv">CSV</el-radio>
                <el-radio value="excel">Excel</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="showQAExportDialog" :loading="exportingQA">
                <el-icon><Download /></el-icon>导出历史
              </el-button>
            </el-form-item>
          </el-form>
          <el-alert type="info" :closable="false">
            导出内容包含：问题、答案、引用法规、响应时间、提问时间（最多100条）
          </el-alert>
        </el-card>

        <el-row :gutter="20" style="margin-bottom: 20px;">
          <el-col :span="8">
            <el-card>
              <el-statistic title="总问答数" :value="qaStats.totalCount || 0" />
            </el-card>
          </el-col>
          <el-col :span="8">
            <el-card>
              <el-statistic
                title="平均响应时间"
                :value="qaStats.avgResponseTime?.avg_response_time || 0"
                suffix="ms"
                :precision="0"
              />
            </el-card>
          </el-col>
          <el-col :span="8">
            <el-card>
              <el-statistic
                title="最快响应"
                :value="qaStats.avgResponseTime?.min_response_time || 0"
                suffix="ms"
                :precision="0"
              />
            </el-card>
          </el-col>
        </el-row>

        <el-card style="margin-bottom: 20px;">
          <template #header>
            <div class="card-header">
              <span>高频问题 Top 10</span>
            </div>
          </template>
          <el-table :data="qaStats.topQuestions || []" stripe>
            <el-table-column type="index" label="#" width="60" />
            <el-table-column prop="question" label="问题" />
            <el-table-column prop="count" label="提问次数" width="120" align="center">
              <template #default="{ row }">
                <el-tag type="success">{{ row.count }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card>
          <template #header>
            <div class="card-header">
              <span>每日问答量（最近7天）</span>
            </div>
          </template>
          <el-table :data="qaStats.dailyCount || []" stripe>
            <el-table-column prop="date" label="日期" width="150" />
            <el-table-column prop="count" label="问答数" align="center">
              <template #default="{ row }">
                <el-progress
                  :percentage="Math.min((row.count / maxDailyCount) * 100, 100)"
                  :format="() => row.count"
                />
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 审计日志 -->
      <el-tab-pane label="审计日志" name="audit-logs">
        <el-card style="margin-bottom: 20px;">
          <el-form :inline="true">
            <el-form-item label="操作类型">
              <el-select v-model="auditFilter.action" clearable placeholder="全部" style="width: 150px;">
                <el-option label="登录" value="login" />
                <el-option label="登出" value="logout" />
                <el-option label="导入" value="import" />
                <el-option label="删除" value="delete" />
                <el-option label="更新设置" value="update_settings" />
                <el-option label="刷新索引" value="refresh_index" />
                <el-option label="创建用户" value="create_user" />
                <el-option label="更新用户" value="update_user" />
                <el-option label="删除用户" value="delete_user" />
              </el-select>
            </el-form-item>

            <el-form-item label="用户名">
              <el-input v-model="auditFilter.username" clearable placeholder="输入用户名" style="width: 150px;" />
            </el-form-item>

            <el-form-item label="时间范围">
              <el-date-picker
                v-model="auditFilter.dateRange"
                type="daterange"
                range-separator="至"
                start-placeholder="开始日期"
                end-placeholder="结束日期"
                value-format="YYYY-MM-DD"
                style="width: 280px;"
              />
            </el-form-item>

            <el-form-item>
              <el-button type="primary" @click="loadAuditLogs">
                <el-icon><Search /></el-icon>查询
              </el-button>
              <el-button @click="resetAuditFilter">
                <el-icon><RefreshLeft /></el-icon>重置
              </el-button>
              <el-button @click="exportAuditLogs" :loading="exporting">
                <el-icon><Download /></el-icon>导出CSV
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>

        <el-card>
          <el-table :data="auditLogs" border stripe v-loading="loadingAuditLogs">
            <el-table-column prop="id" label="ID" width="80" />
            <el-table-column prop="username" label="用户" width="120" />
            <el-table-column prop="action" label="操作" width="140">
              <template #default="{ row }">
                <el-tag :type="getActionType(row.action)">
                  {{ getActionText(row.action) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="target_type" label="目标类型" width="120" />
            <el-table-column prop="target_id" label="目标ID" width="100" />
            <el-table-column prop="ip_address" label="IP地址" width="150" />
            <el-table-column prop="created_at" label="操作时间" width="180" />
            <el-table-column label="操作" width="100" fixed="right">
              <template #default="{ row }">
                <el-button size="small" @click="showAuditDetails(row)">
                  查看详情
                </el-button>
              </template>
            </el-table-column>
          </el-table>

          <el-pagination
            v-model:current-page="auditPage"
            v-model:page-size="auditPageSize"
            :total="auditTotal"
            :page-sizes="[20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            @current-change="loadAuditLogs"
            @size-change="loadAuditLogs"
            style="margin-top: 20px; justify-content: center;"
          />
        </el-card>
      </el-tab-pane>

    </el-tabs>

    <!-- 审计日志详情对话框 -->
    <el-dialog v-model="auditDetailsVisible" title="操作详情" width="700px">
      <el-descriptions :column="1" border v-if="currentAuditLog">
        <el-descriptions-item label="ID">{{ currentAuditLog.id }}</el-descriptions-item>
        <el-descriptions-item label="用户">{{ currentAuditLog.username || '未知' }}</el-descriptions-item>
        <el-descriptions-item label="操作类型">
          <el-tag :type="getActionType(currentAuditLog.action)">
            {{ getActionText(currentAuditLog.action) }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="目标类型">{{ currentAuditLog.target_type || '-' }}</el-descriptions-item>
        <el-descriptions-item label="目标ID">{{ currentAuditLog.target_id || '-' }}</el-descriptions-item>
        <el-descriptions-item label="IP地址">{{ currentAuditLog.ip_address || '-' }}</el-descriptions-item>
        <el-descriptions-item label="用户代理">{{ currentAuditLog.user_agent || '-' }}</el-descriptions-item>
        <el-descriptions-item label="操作时间">{{ currentAuditLog.created_at }}</el-descriptions-item>
        <el-descriptions-item label="详细信息">
          <pre style="max-height: 300px; overflow-y: auto; background: #f5f5f5; padding: 10px; border-radius: 4px;">{{ JSON.stringify(currentAuditLog.details, null, 2) }}</pre>
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>

    <!-- 法规编辑对话框 -->
    <el-dialog v-model="regDialogVisible" :title="editingReg?.id ? '编辑法规' : '新增法规'" width="700px">
      <el-form :model="regForm" label-width="100px">
        <el-form-item label="标题" required>
          <el-input v-model="regForm.title" />
        </el-form-item>
        <el-form-item label="分类">
          <el-select v-model="regForm.category">
            <el-option label="法律" value="法律" />
            <el-option label="行政法规" value="行政法规" />
            <el-option label="部门规章" value="部门规章" />
            <el-option label="地方性法规" value="地方性法规" />
            <el-option label="内部制度" value="内部制度" />
          </el-select>
        </el-form-item>
        <el-form-item label="生效日期">
          <el-date-picker v-model="regForm.effective_date" type="date" value-format="YYYY-MM-DD" />
        </el-form-item>
        <el-form-item label="状态">
          <el-switch v-model="regForm.status" active-value="active" inactive-value="expired" />
          <span style="margin-left: 10px;">{{ regForm.status === 'active' ? '有效' : '失效' }}</span>
        </el-form-item>
        <el-form-item label="内容" required>
          <el-input v-model="regForm.content" type="textarea" rows="6" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="regDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveRegulation">保存</el-button>
      </template>
    </el-dialog>

    <!-- 修改密码对话框 -->
    <ChangePassword
      v-model:visible="showPasswordDialog"
      :is-forced="false"
      @success="handlePasswordChangeSuccess"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { UploadFilled, Loading, Check, Document, Refresh, Search, RefreshLeft, Download, Lock, Upload, FolderOpened } from '@element-plus/icons-vue';
import Knowledge from './Knowledge.vue';
import ChangePassword from '@/components/ChangePassword.vue';
// import ConflictReview from './ConflictReview.vue';  // removed: 链路生成
// import FlowGenerate from './FlowGenerate.vue';  // removed: 链路生成
import api from '../api';
import { apiClient } from '../api';

const activeTab = ref('llm');
const regulations = ref([]);
const config = ref({});

// Fetch knowledge documents
const fetchKnowledgeDocuments = async () => {
  try {
    const res = await api.getKnowledgeDocuments();
    if (res.data.success) {
      regulations.value = res.data.data;
    }
  } catch (e) {
    console.error('Fetch documents failed:', e);
  }
};

// 法规操作
const regDialogVisible = ref(false);
const editingReg = ref(null);
const regForm = ref({
  title: '', category: '部门规章', effective_date: '', status: 'active', content: ''
});

const showRegDialog = (reg = null) => {
  editingReg.value = reg;
  if (reg) {
    regForm.value = { ...reg };
  } else {
    regForm.value = { title: '', category: '部门规章', effective_date: new Date().toISOString().split('T')[0], status: 'active', content: '' };
  }
  regDialogVisible.value = true;
};

const saveRegulation = async () => {
  try {
    ElMessage.success('保存成功');
    regDialogVisible.value = false;
    fetchData();
  } catch (error) {
    ElMessage.error('保存失败');
  }
};

const deleteRegulation = async (id) => {
  try {
    await ElMessageBox.confirm('确定删除此法规?', '确认');
    ElMessage.success('删除成功');
    fetchData();
  } catch (error) {
    if (error !== 'cancel') ElMessage.error('删除失败');
  }
};

// 配置操作
/* saveConfig removed

const saveConfig = async () => {
  ElMessage.success('配置已保存（页面刷新后生效）');
};
*/


// LLM配置
const llmConfig = ref({
  enabled: false,
  provider: 'ollama',
  apiUrl: 'http://localhost:11434',
  model: 'qwen2.5:32b',
  embedModel: 'nomic-embed-text:latest',
  temperature: 0.7,
  maxTokens: 2000,
  internalApiUrl: '',
  internalChatModel: '',
  internalEmbedModel: '',
  internalApiType: 'ollama-compatible',
  internalMaxConcurrency: 8,
  apiKeyConfigured: false,
  apiKey: ''
});

const chatModels = ref([]);
const embedModels = ref([]);
const saving = ref(false);
const testing = ref(false);
const loadingModels = ref(false);
const testResult = ref(null);

const fetchLLMConfig = async () => {
  try {
    const res = await apiClient.get('/settings/llm');
    const data = res.data;
    if (data.success) {
      llmConfig.value = {
        ...llmConfig.value,
        ...data.data,
        apiKey: ''
      };
      if (llmConfig.value.provider === 'ollama' && llmConfig.value.apiUrl) {
        fetchOllamaModels();
      }
    }
  } catch (e) {
    console.error('获取LLM配置失败:', e);
  }
};

const fetchOllamaModels = async () => {
  if (llmConfig.value.provider !== 'ollama' || !llmConfig.value.apiUrl) return;
  loadingModels.value = true;
  try {
    const res = await apiClient.get('/settings/ollama/models', { params: { url: llmConfig.value.apiUrl } });
    const data = res.data;
    if (data.success && data.data) {
      const all = data.data;
      embedModels.value = all.filter(m => m.name.includes('embed') || m.name.includes('e5') || m.name.includes('bge'));
      chatModels.value = all.filter(m => !embedModels.value.some(e => e.name === m.name));
    }
  } catch (e) {
    chatModels.value = [];
    embedModels.value = [];
  } finally {
    loadingModels.value = false;
  }
};

const testLLMConnection = async () => {
  testing.value = true;
  testResult.value = null;
  try {
    const endpoint = llmConfig.value.provider === 'internal'
      ? '/settings/internal/test'
      : '/settings/ollama/test';
    const payload = llmConfig.value.provider === 'internal'
      ? {
          apiUrl: llmConfig.value.internalApiUrl || llmConfig.value.apiUrl,
          internalApiUrl: llmConfig.value.internalApiUrl,
          model: llmConfig.value.internalChatModel || llmConfig.value.model,
          internalChatModel: llmConfig.value.internalChatModel,
          internalApiType: llmConfig.value.internalApiType,
          apiKey: llmConfig.value.apiKey
        }
      : { apiUrl: llmConfig.value.apiUrl };
    const res = await apiClient.post(endpoint, payload);
    const data = res.data;
    testResult.value = data;
    if (data.success && llmConfig.value.provider === 'ollama') {
      fetchOllamaModels();
    }
  } catch (e) {
    testResult.value = { success: false, message: e.message };
  } finally {
    testing.value = false;
  }
};

const saveLLMConfig = async () => {
  saving.value = true;
  try {
    if (llmConfig.value.provider === 'internal') {
      llmConfig.value.apiUrl = llmConfig.value.internalApiUrl || llmConfig.value.apiUrl;
      llmConfig.value.model = llmConfig.value.internalChatModel || llmConfig.value.model;
      llmConfig.value.embedModel = llmConfig.value.internalEmbedModel || llmConfig.value.embedModel;
    }
    const res = await apiClient.post('/settings/llm', llmConfig.value);
    const data = res.data;
    if (data.success) {
      if (llmConfig.value.apiKey) {
        llmConfig.value.apiKeyConfigured = true;
        llmConfig.value.apiKey = '';
      }
      ElMessage.success('LLM配置已保存，页面刷新后生效');
    } else {
      ElMessage.error('保存失败: ' + data.error);
    }
  } catch (e) {
    ElMessage.error('保存失败: ' + e.message);
  } finally {
    saving.value = false;
  }
};

// ===== BM25索引管理 =====
const indexStatus = ref({
  documentCount: 0,
  lastRefreshTime: null,
  indexSizeBytes: 0,
  isReady: false
});
const refreshing = ref(false);

const loadIndexStatus = async () => {
  try {
    const res = await api.getBM25IndexStatus();
    if (res.data.success) {
      indexStatus.value = res.data.status;
    }
  } catch (error) {
    console.error('获取索引状态失败:', error);
  }
};

const refreshIndex = async () => {
  refreshing.value = true;
  try {
    const res = await api.refreshBM25Index();
    if (res.data.success) {
      ElMessage.success('索引刷新成功');
      await loadIndexStatus();
    }
  } catch (error) {
    ElMessage.error('索引刷新失败: ' + (error.response?.data?.details || error.message));
  } finally {
    refreshing.value = false;
  }
};

const formatTime = (isoString) => {
  if (!isoString) return '未初始化';
  const date = new Date(isoString);
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
};

const getApiErrorMessage = (error, fallback = '请求失败') => {
  return error?.response?.data?.error
    || error?.response?.data?.details
    || error?.message
    || fallback;
};

// ===== 法规导入相关状态 =====
const importStep = ref(0);  // 0=上传 1=预览 2=导入中 3=完成
const importing = ref(false);
const importFile = ref(null);
const importDocInfo = ref(null);
const importPreview = ref('');
const importResult = ref(null);
const currentImportTaskId = ref(null);
const importWarning = ref('');
const importErrorMsg = ref('');
const importSuccessTitle = ref('');
const importSuccessMessage = ref('');
const importTasks = ref([]);

// 法规类型和级别
const importRegulationType = ref('national');
const importInternalLevel = ref(null);
const internalLevels = ref([]);

const onRegulationTypeChange = () => {
  if (importRegulationType.value === 'national') {
    importInternalLevel.value = null;
  }
};

const fetchInternalLevels = async () => {
  try {
    const res = await apiClient.get('/regulation-levels');
    const data = res.data;
    if (data.success) {
      internalLevels.value = data.data;
    }
  } catch (e) {
    console.error('获取内部法规级别失败:', e);
  }
};

const saveLevelName = async (row) => {
  try {
    const res = await apiClient.put(`/regulation-levels/${row.id}`, {
      level_name: row.level_name,
      description: row.description,
      sort_order: row.sort_order
    });
    const data = res.data;
    if (data.success) {
      ElMessage.success(`级别名称已保存`);
    }
  } catch (e) {
    ElMessage.error('保存失败: ' + e.message);
  }
};

const saveLevelDesc = async (row) => {
  try {
    const res = await apiClient.put(`/regulation-levels/${row.id}`, {
      level_name: row.level_name,
      description: row.description,
      sort_order: row.sort_order
    });
    const data = res.data;
    if (data.success) {
      ElMessage.success(`级别描述已保存`);
    }
  } catch (e) {
    ElMessage.error('保存失败: ' + e.message);
  }
};

// Convert flat toc to tree for el-tree
const buildTocTree = (toc) => {
  return toc.map(section => ({
    label: section.title + ' (' + section.charCount + '字)',
    children: (section.children || []).map(child => ({
      label: child.title + ' (' + child.charCount + '字)',
    }))
  }));
};

// Handle import file selection
const handleImportFileChange = (file) => {
  importFile.value = file;
};

// 上传并解析
const startParseDoc = async () => {
  if (!importFile.value) return;
  importing.value = true;
  importErrorMsg.value = '';
  importWarning.value = '';
  
  try {
    const formData = new FormData();
    formData.append('file', importFile.value.raw);
    formData.append('regulation_type', importRegulationType.value);
    if (importRegulationType.value === 'internal' && importInternalLevel.value) {
      formData.append('internal_level', String(importInternalLevel.value));
    }
    
    const uploadRes = await apiClient.post('/import/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    const uploadData = uploadRes.data;
    
    if (!uploadData.success) {
      importErrorMsg.value = uploadData.error || '解析失败';
      importing.value = false;
      return;
    }

    currentImportTaskId.value = uploadData.data.taskId;
    importDocInfo.value = {
      totalChars: uploadData.data.totalChars,
      pageEstimate: uploadData.data.pageEstimate,
      chapters: uploadData.data.chapters
    };
    importPreview.value = uploadData.data.preview;
    
    importStep.value = 1;
  } catch (e) {
    const message = getApiErrorMessage(e, '解析失败');
    importErrorMsg.value = message;
    ElMessage.error('解析失败: ' + message);
  } finally {
    importing.value = false;
  }
};

// 确认导入
const confirmImport = async () => {
  if (!currentImportTaskId.value) return;
  importing.value = true;
  importStep.value = 2;
  
  try {
    const res = await apiClient.post('/import/' + currentImportTaskId.value + '/import');
    const data = res.data;
    
    if (!data.success) {
      ElMessage.error(data.error || '导入失败');
      importStep.value = 1;
      importing.value = false;
      return;
    }

    importSuccessTitle.value = '导入成功！';
    importSuccessMessage.value = `法规"${data.data.title}"已成功导入知识库，共${data.data.chapters}个章节，${data.data.totalChars}字。`;
    importStep.value = 3;
  } catch (e) {
    ElMessage.error('导入失败: ' + getApiErrorMessage(e, '导入失败'));
    importStep.value = 1;
  } finally {
    importing.value = false;
  }
};

// Poll import status
const pollImportStatus = async () => {
  const check = async () => {
    try {
      const res = await apiClient.get('/import/' + currentImportTaskId.value + '/status');
      const data = res.data;
      if (data.success) {
        importProgress.value = data.data.progressPercent || 0;
        processedChunks.value = data.data.processedChunks || 0;
        totalChunks.value = data.data.totalChunks || totalChunks.value;

        if (data.data.status === 'completed') {
          importResult.value = data.data.result;
          importStep.value = 4;
          importing.value = false;
          ElMessage.success('法规导入完成！');
          return;
        }
        if (data.data.status === 'failed') {
          ElMessage.error('导入失败: ' + data.data.error);
          importing.value = false;
          return;
        }

        setTimeout(check, 3000);
      }
    } catch (e) {
      console.error('Poll error:', e);
    }
  };
  await check();
};

// Get import status tag type
const getImportStatusType = (status) => {
  const map = {
    'pending': 'info',
    'parsing': 'warning',
    'chunking': 'warning',
    'processing': 'warning',
    'importing': 'warning',
    'completed': 'success',
    'failed': 'danger'
  };
  return map[status] || 'info';
};

// Reset import
const resetImport = () => {
  importStep.value = 0;
  importFile.value = null;
  importDocInfo.value = null;
  importToc.value = [];
  importTocTree.value = [];
  markdownPreview.value = null;
  importProgress.value = 0;
  processedChunks.value = 0;
  totalChunks.value = 0;
  importResult.value = null;
  currentImportTaskId.value = null;
  importWarning.value = '';
  importErrorMsg.value = '';
  importRegulationType.value = 'national';
  importInternalLevel.value = null;
};

// Load import tasks list
const fetchImportTasks = async () => {
  try {
    const res = await apiClient.get('/import/tasks');
    const data = res.data;
    if (data.success) {
      importTasks.value = data.data || [];
    }
  } catch (e) {
    console.error('Fetch import tasks failed:', e);
  }
};

// Go to knowledge page
const goToKnowledge = () => {
  activeTab.value = 'regulations';
};

// ===== 批量导入相关状态 =====
const batchImportMode = ref('zip');

// ZIP批量上传
const batchZipFile = ref(null);
const batchRegulationType = ref('national');
const batchInternalLevel = ref(null);
const batchImporting = ref(false);
const batchProgress = ref(0);
const batchProcessed = ref(0);
const batchTotal = ref(0);
const batchResult = ref(null);

const onBatchRegulationTypeChange = () => {
  if (batchRegulationType.value === 'national') {
    batchInternalLevel.value = null;
  }
};

const handleBatchZipChange = (file) => {
  batchZipFile.value = file;
};

const startBatchZipImport = async () => {
  if (!batchZipFile.value) return;

  batchImporting.value = true;
  batchProgress.value = 0;
  batchProcessed.value = 0;
  batchTotal.value = 0;
  batchResult.value = null;

  try {
    const formData = new FormData();
    formData.append('file', batchZipFile.value.raw);
    formData.append('regulation_type', batchRegulationType.value);
    if (batchRegulationType.value === 'internal' && batchInternalLevel.value) {
      formData.append('internal_level', String(batchInternalLevel.value));
    }

    const res = await apiClient.post('/import/batch-zip', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });

    const data = res.data;
    if (data.success) {
      batchResult.value = data.data;
      batchTotal.value = data.data.total;
      batchProcessed.value = data.data.success.length + data.data.failed.length;
      batchProgress.value = 100;

      if (data.data.failed.length === 0) {
        ElMessage.success(`批量导入成功！共导入 ${data.data.success.length} 个法规`);
      } else {
        ElMessage.warning(`导入完成：成功 ${data.data.success.length} 个，失败 ${data.data.failed.length} 个`);
      }
    } else {
      ElMessage.error(data.error || '批量导入失败');
    }
  } catch (error) {
    ElMessage.error('批量导入失败: ' + getApiErrorMessage(error, '批量导入失败'));
  } finally {
    batchImporting.value = false;
  }
};

const resetBatchImport = () => {
  batchZipFile.value = null;
  batchProgress.value = 0;
  batchProcessed.value = 0;
  batchTotal.value = 0;
  batchResult.value = null;
  batchRegulationType.value = 'national';
  batchInternalLevel.value = null;
};

const retryFailedFile = (row) => {
  ElMessage.info('请将该文件单独上传重试');
};

// Excel批量导入
const excelFile = ref(null);
const excelZipFile = ref(null);
const excelBatchImporting = ref(false);
const excelBatchProgress = ref(0);
const excelBatchProcessed = ref(0);
const excelBatchTotal = ref(0);
const excelBatchResult = ref(null);

const handleExcelChange = (file) => {
  excelFile.value = file;
};

const handleExcelZipChange = (file) => {
  excelZipFile.value = file;
};

const downloadExcelTemplate = async () => {
  try {
    const res = await apiClient.get('/import/template', {
      responseType: 'blob'
    });

    const blob = new Blob([res.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = 'import-template.xlsx';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    ElMessage.success('模板下载成功');
  } catch (error) {
    ElMessage.error('模板下载失败: ' + error.message);
  }
};

const startExcelBatchImport = async () => {
  if (!excelFile.value || !excelZipFile.value) return;

  excelBatchImporting.value = true;
  excelBatchProgress.value = 0;
  excelBatchProcessed.value = 0;
  excelBatchTotal.value = 0;
  excelBatchResult.value = null;

  try {
    const formData = new FormData();
    formData.append('excel', excelFile.value.raw);
    formData.append('zip', excelZipFile.value.raw);

    const res = await apiClient.post('/import/batch-excel', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });

    const data = res.data;
    if (data.success) {
      excelBatchResult.value = data.data;
      excelBatchTotal.value = data.data.total;
      excelBatchProcessed.value = data.data.success.length + data.data.failed.length;
      excelBatchProgress.value = 100;

      if (data.data.failed.length === 0) {
        ElMessage.success(`批量导入成功！共导入 ${data.data.success.length} 个法规`);
      } else {
        ElMessage.warning(`导入完成：成功 ${data.data.success.length} 个，失败 ${data.data.failed.length} 个`);
      }
    } else {
      ElMessage.error(data.error || '批量导入失败');
    }
  } catch (error) {
    ElMessage.error('批量导入失败: ' + getApiErrorMessage(error, '批量导入失败'));
  } finally {
    excelBatchImporting.value = false;
  }
};

const resetExcelBatchImport = () => {
  excelFile.value = null;
  excelZipFile.value = null;
  excelBatchProgress.value = 0;
  excelBatchProcessed.value = 0;
  excelBatchTotal.value = 0;
  excelBatchResult.value = null;
};

// 审计日志
const auditLogs = ref([]);
const auditTotal = ref(0);
const auditPage = ref(1);
const auditPageSize = ref(50);
const loadingAuditLogs = ref(false);
const auditFilter = ref({
  action: '',
  username: '',
  dateRange: null,
  targetType: ''
});
const auditDetailsVisible = ref(false);
const currentAuditLog = ref(null);
const exporting = ref(false);

const loadAuditLogs = async () => {
  loadingAuditLogs.value = true;
  try {
    const params = {
      page: auditPage.value,
      pageSize: auditPageSize.value
    };

    if (auditFilter.value.action) {
      params.action = auditFilter.value.action;
    }
    if (auditFilter.value.username) {
      params.username = auditFilter.value.username;
    }
    if (auditFilter.value.targetType) {
      params.targetType = auditFilter.value.targetType;
    }
    if (auditFilter.value.dateRange && auditFilter.value.dateRange.length === 2) {
      params.startDate = auditFilter.value.dateRange[0];
      params.endDate = auditFilter.value.dateRange[1];
    }

    const res = await api.getAuditLogs(params);
    if (res.data.success) {
      auditLogs.value = res.data.data.list;
      auditTotal.value = res.data.data.total;
    }
  } catch (error) {
    ElMessage.error('加载审计日志失败: ' + error.message);
  } finally {
    loadingAuditLogs.value = false;
  }
};

const resetAuditFilter = () => {
  auditFilter.value = {
    action: '',
    username: '',
    dateRange: null,
    targetType: ''
  };
  auditPage.value = 1;
  loadAuditLogs();
};

const showAuditDetails = async (row) => {
  try {
    const res = await api.getAuditLogDetail(row.id);
    if (res.data.success) {
      currentAuditLog.value = res.data.data;
      auditDetailsVisible.value = true;
    }
  } catch (error) {
    ElMessage.error('加载详情失败: ' + error.message);
  }
};

const exportAuditLogs = async () => {
  if (!auditFilter.value.dateRange || auditFilter.value.dateRange.length !== 2) {
    ElMessage.warning('请先选择时间范围');
    return;
  }

  exporting.value = true;
  try {
    const params = {
      startDate: auditFilter.value.dateRange[0],
      endDate: auditFilter.value.dateRange[1]
    };

    if (auditFilter.value.action) {
      params.action = auditFilter.value.action;
    }
    if (auditFilter.value.username) {
      params.username = auditFilter.value.username;
    }

    const res = await api.exportAuditLogs(params);

    // 创建下载链接
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `audit_logs_${params.startDate}_${params.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    ElMessage.success('导出成功');
  } catch (error) {
    ElMessage.error('导出失败: ' + error.message);
  } finally {
    exporting.value = false;
  }
};

const getActionType = (action) => {
  const typeMap = {
    'login': 'success',
    'logout': 'info',
    'import': 'primary',
    'delete': 'danger',
    'update_settings': 'warning',
    'refresh_index': 'info',
    'create_user': 'success',
    'update_user': 'warning',
    'delete_user': 'danger'
  };
  return typeMap[action] || 'info';
};

const getActionText = (action) => {
  const textMap = {
    'login': '登录',
    'logout': '登出',
    'import': '导入',
    'delete': '删除',
    'update_settings': '更新设置',
    'refresh_index': '刷新索引',
    'create_user': '创建用户',
    'update_user': '更新用户',
    'delete_user': '删除用户'
  };
  return textMap[action] || action;
};

// 问答统计
const qaStats = ref({
  topQuestions: [],
  avgResponseTime: {},
  dailyCount: [],
  totalCount: 0
});

const maxDailyCount = computed(() => {
  if (!qaStats.value.dailyCount || qaStats.value.dailyCount.length === 0) return 1;
  return Math.max(...qaStats.value.dailyCount.map(d => d.count));
});

const fetchQAStats = async () => {
  try {
    const res = await api.getQAStats();
    if (res.data.success) {
      qaStats.value = res.data.data;
    }
  } catch (error) {
    console.error('获取问答统计失败:', error);
  }
};

onMounted(async () => {
  fetchLLMConfig();
  fetchKnowledgeDocuments();
  fetchImportTasks();
  fetchInternalLevels();
  loadIndexStatus();
  fetchQAStats();
});

// ========== 密码管理 ==========
const showPasswordDialog = ref(false);

const handlePasswordChangeSuccess = () => {
  showPasswordDialog.value = false;
  ElMessage.success('密码修改成功');
};

// ========== 问答历史导出 ==========

const qaExportDateRange = ref(null);
const qaExportFormat = ref('csv');
const exportingQA = ref(false);

const showQAExportDialog = async () => {
  if (!qaExportDateRange.value || qaExportDateRange.value.length !== 2) {
    ElMessage.warning('请先选择时间范围');
    return;
  }

  exportingQA.value = true;
  try {
    const [startDate, endDate] = qaExportDateRange.value;

    const res = await fetch('/api/knowledge/export-qa-history', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        startDate,
        endDate,
        format: qaExportFormat.value
      })
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || '导出失败');
    }

    // 获取文件名
    const contentDisposition = res.headers.get('Content-Disposition');
    let filename = `qa_history.${qaExportFormat.value === 'csv' ? 'csv' : 'xls'}`;
    if (contentDisposition) {
      const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(contentDisposition);
      if (matches && matches[1]) {
        filename = decodeURIComponent(matches[1].replace(/['"]/g, ''));
      }
    }

    // 下载文件
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    ElMessage.success('导出成功');
  } catch (e) {
    ElMessage.error('导出失败: ' + e.message);
  } finally {
    exportingQA.value = false;
  }
};
</script>

<style scoped>
.admin-page {
  padding: 20px;
}

.page-header {
  margin-bottom: 20px;
  padding: 20px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.06),
              0px 4px 16px rgba(0, 0, 0, 0.03);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-actions {
  display: flex;
  gap: 12px;
}

.page-header h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #1f2937;
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
  gap: 10px;
}

:deep(.el-card) {
  border-radius: 16px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.05);
  border: none;
}

:deep(.el-card__header) {
  border-bottom: 1px solid #f3f4f6;
  padding: 16px 20px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.llm-form {
  max-width: 800px;
}

.form-tip {
  display: block;
  font-size: 12px;
  color: #909399;
  margin-top: 4px;
}

.slider-value {
  min-width: 40px;
  text-align: center;
  margin-left: 10px;
}

.help-card {
  margin-top: 20px;
}

.help-card ol, .help-card ul {
  padding-left: 20px;
}

.help-card code {
  background: #f5f7fa;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: monospace;
}

/* 法规导入样式 */
.import-step {
  max-width: 800px;
  margin: 0 auto;
  padding: 20px;
}

.import-uploader {
  text-align: center;
}

.import-uploader :deep(.el-upload-dragger) {
  padding: 40px 20px;
  border-radius: 12px;
  border: 2px dashed #e5e7eb;
  background: #f9fafb;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.import-uploader :deep(.el-upload-dragger:hover) {
  border-color: #667eea;
  background: rgba(102, 126, 234, 0.05);
}

.import-upload-text {
  font-size: 16px;
  color: #1f2937;
  margin-top: 16px;
}

.import-upload-hint {
  font-size: 12px;
  color: #6b7280;
  margin-top: 8px;
}

.chunk-preview-list {
  max-height: 400px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.chunk-card {
  border-radius: 8px;
}

.chunk-card .chunk-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 4px;
}

.chunk-card .chunk-meta {
  font-size: 12px;
  color: #909399;
}

/* 批量导入样式 */
.batch-uploader {
  text-align: center;
}

.batch-uploader :deep(.el-upload-dragger) {
  padding: 40px 20px;
  border-radius: 12px;
  border: 2px dashed #e5e7eb;
  background: #f9fafb;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.batch-uploader :deep(.el-upload-dragger:hover) {
  border-color: #667eea;
  background: rgba(102, 126, 234, 0.05);
}

.batch-uploader-small {
  text-align: center;
}

.batch-uploader-small :deep(.el-upload-dragger) {
  padding: 30px 15px;
  border-radius: 12px;
  border: 2px dashed #e5e7eb;
  background: #f9fafb;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.batch-uploader-small :deep(.el-upload-dragger:hover) {
  border-color: #667eea;
  background: rgba(102, 126, 234, 0.05);
}

</style>
