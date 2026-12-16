<!-- AI 健康问答（学习验证用，后续会删除） -->
<template>
  <div class="ai-health-page">
    <!-- 聊天面板 -->
    <div class="chat-panel">
      <div class="chat-header">
        <span>AI 健康问答</span>
        <div class="header-actions">
          <span class="status" :class="statusClass">{{ statusText }}</span>
          <span class="clear-warning" id="clear-session-warning">清空后，当前会话将永久丢失，无法恢复。</span>
          <el-button
            size="small"
            type="danger"
            text
            :disabled="streaming || clearing || !messages.length"
            :loading="clearing"
            aria-describedby="clear-session-warning"
            @click="clearAll"
          >清空</el-button>
        </div>
      </div>

      <el-scrollbar ref="scrollRef" class="message-scroll">
        <div class="message-list">
          <div v-if="messages.length === 0" class="empty">
            输入一个健康问题，观察右边的流式输出。
          </div>
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="message"
            :class="msg.role"
          >
            <div class="role">{{ msg.role === 'user' ? '我' : 'AI' }}</div>
            <div class="bubble">{{ msg.content || '…' }}</div>
          </div>
        </div>
      </el-scrollbar>

      <div class="input-area">
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          resize="none"
          placeholder="例如：高血压平时饮食要注意什么？ Enter 发送"
          @keydown.enter.exact.prevent="onSend"
        />
        <div class="input-actions">
          <span class="hint">{{ HEALTH_AI_ASK_URL }}</span>
          <div>
            <el-button v-if="streaming" size="small" @click="stop">停止</el-button>
            <el-button type="primary" size="small" :loading="streaming" :disabled="!inputText.trim()" @click="onSend">
              发送
            </el-button>
          </div>
        </div>
      </div>
    </div>

    <!-- 验证面板：原始分块日志 -->
    <div class="debug-panel">
      <div class="debug-header">
        <span>流式原始日志</span>
        <span class="debug-stat">共 {{ rawLogs.length }} 块 · {{ totalChars }} 字符</span>
      </div>
      <div v-if="errorMsg" class="error-box">{{ errorMsg }}</div>
      <el-scrollbar ref="logScrollRef" class="log-scroll">
        <div class="log-list">
          <div v-if="rawLogs.length === 0" class="log-empty">暂无数据，发送请求后这里会实时打印每个分块。</div>
          <div v-for="(item, i) in rawLogs" :key="i" class="log-item">
            <span class="log-meta">#{{ i + 1 }} · +{{ item.gap }}ms</span>
            <pre class="log-raw">{{ item.text }}</pre>
          </div>
        </div>
      </el-scrollbar>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { askHealthAi, clearHealthAiMemory, HEALTH_AI_ASK_URL } from '@/api/healthAi';

interface Msg {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

function createMemoryId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

let memoryId = createMemoryId();
const messages = ref<Msg[]>([]);
const inputText = ref('');
const rawLogs = ref<{ text: string; gap: number }[]>([]);
const streaming = ref(false);
const clearing = ref(false);
const errorMsg = ref('');
const scrollRef = ref();
const logScrollRef = ref();

let controller: AbortController | null = null;
let seq = 0;
let lastTs = 0;

const statusText = computed(() => {
  if (errorMsg.value) return '出错';
  if (streaming.value) return '流式中';
  if (messages.value.length) return '已结束';
  return '就绪';
});
const statusClass = computed(() => ({
  error: !!errorMsg.value,
  streaming: streaming.value,
}));
const totalChars = computed(() => rawLogs.value.reduce((n, l) => n + l.text.length, 0));

async function scrollToBottom() {
  await nextTick();
  scrollRef.value?.setScrollTop(999999);
  logScrollRef.value?.setScrollTop(999999);
}

async function clearAll() {
  if (streaming.value || clearing.value) return;
  clearing.value = true;
  const currentMemoryId = memoryId;
  try {
    // 先清后端上下文，成功后再丢弃本地会话，失败时保留现场便于重试
    await clearHealthAiMemory(currentMemoryId);
    memoryId = createMemoryId();
    messages.value = [];
    rawLogs.value = [];
    errorMsg.value = '';
  } catch (e: any) {
    errorMsg.value = e?.message || String(e);
  } finally {
    clearing.value = false;
    await scrollToBottom();
  }
}

function stop() {
  controller?.abort();
}

async function onSend() {
  const text = inputText.value.trim();
  if (!text || streaming.value) return;
  inputText.value = '';
  errorMsg.value = '';
  rawLogs.value = [];
  lastTs = performance.now();

  messages.value.push({ id: ++seq, role: 'user', content: text });
  const aiId = ++seq;
  messages.value.push({ id: aiId, role: 'assistant', content: '' });

  controller = new AbortController();
  streaming.value = true;
  await scrollToBottom();

  try {
    await askHealthAi(
      text,
      memoryId,
      {
        onChunk: (chunk) => {
          const msg = messages.value.find((m) => m.id === aiId);
          if (msg) msg.content += chunk;
          scrollToBottom();
        },
        onRaw: (raw) => {
          const now = performance.now();
          rawLogs.value.push({ text: raw, gap: Math.round(now - lastTs) });
          lastTs = now;
          scrollToBottom();
        },
      },
      controller.signal
    );
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      errorMsg.value = '已手动停止';
    } else {
      // CORS 失败也走这里，提示用户去看控制台
      errorMsg.value = e?.message || String(e);
    }
  } finally {
    streaming.value = false;
    controller = null;
    await scrollToBottom();
  }
}
</script>

<style scoped lang="scss">
.ai-health-page {
  display: grid;
  grid-template-columns: 1fr 380px;
  gap: 16px;
  height: 100%;
}

.chat-panel,
.debug-panel {
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.chat-header,
.debug-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #ebeef5;
  font-weight: 600;
  color: #303133;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.clear-warning {
  padding: 4px 8px;
  border-radius: 4px;
  background: #fef0f0;
  color: #a12626;
  font-size: 12px;
  font-weight: 600;
}

.status {
  font-size: 12px;
  font-weight: normal;
  color: #909399;
  &.streaming { color: #409eff; }
  &.error { color: #f56c6c; }
}

.message-scroll {
  flex: 1;
  overflow: hidden;
}

.message-list {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.empty {
  color: #c0c4cc;
  font-size: 13px;
  text-align: center;
  margin-top: 60px;
}

.message {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 80%;

  &.user {
    align-self: flex-end;
    align-items: flex-end;
    .bubble { background: #409eff; color: #fff; }
  }
  &.assistant {
    align-self: flex-start;
    .bubble { background: #f4f4f5; color: #303133; }
  }

  .role {
    font-size: 12px;
    color: #909399;
  }
  .bubble {
    border-radius: 10px;
    padding: 10px 14px;
    line-height: 1.6;
    font-size: 14px;
    white-space: pre-wrap;
    word-break: break-word;
  }
}

.input-area {
  border-top: 1px solid #ebeef5;
  padding: 12px 16px;
  background: #fafafa;

  .input-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;

    .hint {
      font-size: 12px;
      color: #c0c4cc;
      font-family: monospace;
    }
  }
}

// 验证面板
.debug-stat {
  font-size: 12px;
  font-weight: normal;
  color: #909399;
}

.error-box {
  margin: 8px 12px 0;
  padding: 8px 10px;
  background: #fef0f0;
  color: #f56c6c;
  border: 1px solid #fde2e2;
  border-radius: 6px;
  font-size: 12px;
}

.log-scroll {
  flex: 1;
  overflow: hidden;
}

.log-list {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.log-empty {
  color: #c0c4cc;
  font-size: 12px;
  text-align: center;
  margin-top: 40px;
}

.log-item {
  border-left: 3px solid #409eff;
  padding-left: 8px;
}

.log-meta {
  font-size: 11px;
  color: #909399;
}

.log-raw {
  margin: 2px 0 0;
  font-size: 12px;
  font-family: 'Courier New', monospace;
  color: #303133;
  white-space: pre-wrap;
  word-break: break-all;
  background: #f7f8fa;
  border-radius: 4px;
  padding: 4px 6px;
}
</style>
