/**
 * AI 健康问答（流式）API
 *
 * 约定：POST JSON { content, memoryId }，响应为 SSE（text/event-stream）。
 * 同一会话的多轮请求复用同一个 memoryId。
 * 为了联调方便，解析器做了容错：
 *   - 兼容 `data: xxx` 的 SSE 行
 *   - 兼容裸文本分块 / NDJSON
 *   - data 内容如果是 JSON，会尝试取 content / text / delta 字段
 */

export const HEALTH_AI_ASK_URL = 'http://localhost:8100/nurti/healthAi/chat';
export const HEALTH_AI_MEMORY_URL = 'http://localhost:8100/nurti/healthAi/chat/memory';

export interface StreamHandlers {
  /** 解析后的增量文本 */
  onChunk: (text: string) => void;
  /** 原始解码片段（验证流式输出用） */
  onRaw?: (raw: string) => void;
  /** 流正常结束 */
  onDone?: () => void;
}

/** 从 data 行内容中尽量取出文本 */
function extractText(payload: string): string {
  const trimmed = payload.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed);
      if (typeof json === 'string') return json;
      const val = json.content ?? json.text ?? json.delta ?? json.message ?? json.data;
      if (typeof val === 'string') return val;
      return '';
    } catch {
      // 不是合法 JSON，按原文处理
    }
  }
  return payload;
}

/**
 * 清理后端保存的会话上下文。
 * 参数 memoryId 以 query 形式传递（DELETE /chat/memory?memoryId=xxx）。
 * 出错会抛出 Error，由调用方决定是否继续清空本地界面。
 */
export async function clearHealthAiMemory(memoryId: string): Promise<void> {
  const token = localStorage.getItem('userToken');
  const url = `${HEALTH_AI_MEMORY_URL}?${new URLSearchParams({ memoryId }).toString()}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (res.status === 401) {
    throw new Error('登录状态已失效（401），请重新登录后再试');
  }
  if (!res.ok) {
    throw new Error(`清理会话失败：HTTP ${res.status} ${res.statusText}`);
  }
}

/**
 * 发起一次流式问答。
 * 出错（含 CORS 失败）会抛出 Error，由调用方展示。
 */
export async function askHealthAi(
  content: string,
  memoryId: string,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  // 与 axios 实例 (src/api/request.ts) 保持一致：从 localStorage 读取 token
  const token = localStorage.getItem('userToken');

  const res = await fetch(HEALTH_AI_ASK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ content, memoryId }),
    signal,
  });

  if (res.status === 401) {
    throw new Error('登录状态已失效（401），请重新登录后再试');
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}（${res.headers.get('content-type') ?? '无 content-type'}）`);
  }
  if (!res.body) {
    throw new Error('响应没有 body，浏览器或后端不支持流式读取');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  const handleLine = (rawLine: string) => {
    if (finished) return;
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim()) return;

    // SSE 注释 / 非数据字段
    if (line.startsWith(':') || line.startsWith('event:') || line.startsWith('id:') || line.startsWith('retry:')) {
      return;
    }

    let payload = line;
    if (line.startsWith('data:')) {
      payload = line.slice(5).replace(/^ /, '');
    }

    if (payload.trim() === '[DONE]') {
      finished = true;
      return;
    }

    const text = extractText(payload);
    if (text) handlers.onChunk(text);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const raw = decoder.decode(value, { stream: true });
      handlers.onRaw?.(raw);
      buffer += raw;

      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        handleLine(line);
      }
    }
    // 处理最后残留的一行
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
  } finally {
    reader.releaseLock();
  }

  handlers.onDone?.();
}
