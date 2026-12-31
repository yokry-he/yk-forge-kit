<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import { ElButton, ElCheckbox } from 'element-plus';
import type { Deployment, BuildLogChunk, DeployStreamEnd } from '@forgekit/contracts';
import { useDeployLogStream } from '../../composables/useDeployLogStream';

import { translate, useI18n } from '../../i18n/useI18n';
const { t, locale } = useI18n();
const props = defineProps<{ projectId: string; deploymentId: string }>();
const emit = defineEmits<{
  status: [deployment: Deployment];
  end: [event: DeployStreamEnd];
  unauthorized: [];
  forbidden: [];
}>();

const projectIdRef = toRef(props, 'projectId');
const deploymentIdRef = toRef(props, 'deploymentId');

const {
  chunks,
  state,
  error,
  truncated,
  deployment,
  end,
  accessError,
  reconnect,
} = useDeployLogStream(projectIdRef, deploymentIdRef);

const autoScroll = ref(true);
const logContainer = ref<HTMLElement | null>(null);

function followScroll() {
  const region = logContainer.value;
  if (!region) return;
  // scrollTop 允许小数，保留少量像素容差以免缩放时误暂停。
  autoScroll.value = region.scrollHeight - region.clientHeight - region.scrollTop <= 4;
}
watch([autoScroll, () => chunks.value.at(-1)?.seq], () => {
  const region = logContainer.value;
  if (autoScroll.value && region) region.scrollTop = region.scrollHeight;
}, { flush: 'post' });

const failureText = computed(() => {
  const code = deployment.value?.errorMessage;
  if (!code) return '';
  const key = 'deploy.error.' + code;
  const translated = t(key);
  return translated === key ? code : translated;
});

watch(accessError, (err) => {
  if (err === 401) {
    emit('unauthorized');
  } else if (err === 403 || err === 404) {
    emit('forbidden');
  }
});

watch(deployment, (b) => {
  if (b) emit('status', b);
});

watch(end, (e) => {
  if (e) emit('end', e);
});

const stateText = computed(() => t('deploy.stream.' + state.value));
const reconnectLabel = computed(() => t(state.value === 'error' || state.value === 'closed' ? 'deploy.stream.reconnect' : 'deploy.stream.refresh'));

function streamLabel(stream: BuildLogChunk['stream']): string {
  return t('deploy.stream.' + stream);
}

// 仅翻译 Worker 的系统进度行。用户程序即使输出同样的标记，也保持原文。
const systemKeys = ['candidate', 'existing', 'unknown', 'mirrorHint', 'invalid', 'limitReached', 'tail']
  .map(name => 'deploy.stream.' + name);
const systemLabels = new Map(systemKeys.map(key => [translate('zh-CN', key) + '\n', key]));
function logText({ stream, content }: BuildLogChunk) {
  if (stream !== 'system' || locale.value !== 'en') return content;
  const key = systemLabels.get(content);
  if (key) return t(key) + '\n';
  const total = /^远端发布总时限已到（(\d+) 秒）。/.exec(content)?.[1];
  if (total) return t('deploy.stream.remoteTimeout', { seconds: total }) + '\n';
  const phase = /^\[(upload|build|pull|start|health|switch|cleanup)\] /.exec(content)?.[1];
  if (!phase) return content;
  if (phase === 'switch' || phase === 'cleanup') {
    const key = 'deploy.stream.' + phase;
    if (content === '[' + phase + '] ' + translate('zh-CN', key) + '\n') return t(key) + '\n';
  }
  const name = t('deploy.timeout.' + phase);
  const limit = /，时限 (\d+) 秒。\n?$/.exec(content)?.[1];
  if (limit) return t('deploy.stream.limit', { name, limit }) + '\n';
  const elapsed = /仍在进行，已用 (\d+) 秒。\n?$/.exec(content)?.[1];
  if (elapsed) return t('deploy.stream.running', { name, elapsed }) + '\n';
  const seconds = /超时（(\d+) 秒）。/.exec(content)?.[1];
  if (seconds) return t('deploy.stream.timeout', { name, seconds }) + ' ' + t('deploy.error.deploy_' + phase + '_timeout') + '\n';
  return content;
}

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'medium', hour12: false }));
</script>

<template>
  <section class="build-log-viewer" :aria-label="t('deploy.logs')">
    <div class="build-log-toolbar">
      <span class="build-log-status" role="status">{{ stateText }}</span>
      <span v-if="error" class="build-log-error" role="alert">{{ error }}</span>
      <ElCheckbox v-model="autoScroll" class="build-log-autoscroll">{{ t('deploy.runtime.auto') }}</ElCheckbox>
      <ElButton :disabled="state === 'connecting' || state === 'reconnecting'" @click="reconnect">{{ reconnectLabel }}</ElButton>
    </div>
    <p v-if="failureText" class="build-log-error" role="alert">{{ failureText }}</p>
    <div v-if="truncated" class="build-log-truncated" role="status">{{ t('deploy.stream.truncated') }}</div>

    <div
      ref="logContainer"
      class="build-log-container"
      @scroll.passive="followScroll"
      tabindex="0"
      role="region"
      :aria-label="t('deploy.stream.content')"
    >
      <pre v-if="chunks.length > 0" class="build-log-list"><span
        v-for="chunk in chunks" :key="chunk.seq" v-memo="[chunk, locale]"
        class="build-log-entry" :class="`build-log-${chunk.stream}`"
        :title="`${streamLabel(chunk.stream)} · ${dateFormat.format(new Date(chunk.ts))}`"
        role="group" :aria-label="streamLabel(chunk.stream)"
      >{{ logText(chunk) }}</span></pre>
      <p v-else class="build-log-empty">{{ t('deploy.stream.empty') }}</p>
    </div>
  </section>
</template>

<style scoped>
.build-log-viewer {
  --build-log-bg: #09090b;
  --build-log-accent: #8b5cf6;
  --build-log-stdout: #d4d4d8;
  --build-log-stderr: #f87171;
  --build-log-system: #22d3ee;
  margin-top: 1.5rem;
  font-family: inherit;
}

.build-log-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.build-log-status {
  font-weight: 500;
  color: var(--ink-primary);
}

.build-log-error {
  color: var(--danger-strong);
}

.build-log-autoscroll {
  margin-left: auto;
  margin-right: 0;
}

.build-log-truncated {
  background: #27272a;
  color: #a1a1aa;
  padding: 0.375rem 0.75rem;
  margin-bottom: 0.5rem;
  border-radius: 0.25rem;
}

.build-log-container {
  background: var(--build-log-bg);
  border: 1px solid #27272a;
  border-radius: 0.5rem;
  padding: 0.75rem;
  max-height: min(600px, 65dvh);
  overflow-y: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
  font-size: 0.875rem;
  line-height: 1.5;
  outline: none;
}

.build-log-container:focus-visible {
  border-color: var(--build-log-accent);
  box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.4);
}

.build-log-list {
  list-style: none;
  margin: 0;
  padding: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
}

.build-log-entry {
  display: inline;
}

.build-log-stream {
  display: inline-block;
  min-width: 4rem;
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.025em;
}

.build-log-time {
  color: #71717a;
  margin-left: 0.5rem;
  font-size: 0.75rem;
}

.build-log-content {
  margin: 0.25rem 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}

.build-log-stdout {
  color: var(--build-log-stdout);
}

.build-log-stderr {
  color: var(--build-log-stderr);
}

.build-log-system {
  color: var(--build-log-system);
  background-color: rgba(34, 211, 238, 0.08);
  border-radius: 0.25rem;

}

.build-log-empty {
  color: #71717a;
  margin: 1rem 0;
  text-align: center;
}
</style>
