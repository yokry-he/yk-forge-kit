<script setup lang="ts">
import { computed, nextTick, ref, toRef, watch } from 'vue';
import { useRuntimeLogStream } from '../../composables/useRuntimeLogStream';
import { useI18n } from '../../i18n/useI18n';
const { t } = useI18n();
const props = defineProps<{ projectId: string; sessionId: string; container?: boolean }>();
const emit = defineEmits<{ denied: [status: 401 | 403 | 404] }>();
const { chunks, state, error, session, accessError, stop } = useRuntimeLogStream(toRef(props, 'projectId'), toRef(props, 'sessionId'));
const text = computed(() => chunks.value.map(chunk => chunk.content).join(''));
const scroll = ref<HTMLElement | null>(null), follow = ref(true);
watch(accessError, status => { if (status) emit('denied', status); });
watch(text, async () => { if (follow.value) { await nextTick(); if (scroll.value) scroll.value.scrollTop = scroll.value.scrollHeight; } });
</script>
<template>
  <section :aria-label="t(container ? 'deploy.runtime' : 'deploy.runtime.site')">
    <p v-if="container">{{ t('deploy.runtime.snap') }}</p>
    <div class="toolbar">
      <span role="status">{{ t(container && state === 'connected' ? 'deploy.runtime.reading' : 'deploy.runtime.' + state) }}</span>
      <label><input v-model="follow" type="checkbox" /> {{ t('deploy.runtime.auto') }}</label>
      <button type="button" :disabled="['closed', 'ended'].includes(state)" @click="stop">{{ t(container ? 'deploy.runtime.cancel' : 'deploy.runtime.stop') }}</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="session?.errorCode" role="alert">{{ t('deploy.runtime.result', { code: session.errorCode }) }}</p>
    <pre ref="scroll" tabindex="0" :aria-label="t('deploy.runtime.content')">{{ text || t('deploy.runtime.noLogs') }}</pre>
    <p v-if="state === 'ended' || state === 'closed'">{{ t(container ? 'deploy.runtime.again' : 'deploy.runtime.restart') }}</p>
  </section>
</template>
<style scoped>
.toolbar { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; margin: 1rem 0; }
pre { background: #09090b; color: #d4d4d8; border: 1px solid #3f3f46; border-radius: .5rem; padding: 1rem; max-height: 600px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
pre:focus-visible { outline: 2px solid #8b5cf6; }
</style>
