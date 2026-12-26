<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n/useI18n';
import { dismissToast, pauseToasts, resumeToasts, useToastState } from '../toast/toast';

const { t } = useI18n();
const state = useToastState();
const visible = computed(() => state.items.slice(0, 3));

function styleFor(index: number, expanded: boolean): Record<string, string> {
  if (expanded) {
    return { transform: `translateY(${-index * 78}px) scale(1)`, opacity: '1', zIndex: String(30 - index) };
  }
  const offset = index * 12;
  const scale = 1 - index * 0.055;
  const opacity = index === 0 ? 1 : index === 1 ? 0.88 : 0.72;
  return { transform: `translateY(${-offset}px) scale(${scale})`, opacity: String(opacity), zIndex: String(30 - index) };
}
</script>

<template>
  <div class="sonner-viewport" aria-live="polite">
    <div class="sonner-stack" @mouseenter="pauseToasts" @mouseleave="resumeToasts">
      <div
        v-for="(item, index) in visible"
        :key="item.id"
        class="sonner-toast"
        :class="item.kind !== 'ok' ? `is-${item.kind}` : undefined"
        role="status"
        :style="styleFor(index, false)"
      >
        <div>
          <div class="sonner-title">{{ item.title }}</div>
          <div v-if="item.desc" class="sonner-desc">{{ item.desc }}</div>
        </div>
        <button type="button" class="sonner-close" :aria-label="t('toast.close')" @click="dismissToast(item.id)">×</button>
      </div>
    </div>
  </div>
</template>
