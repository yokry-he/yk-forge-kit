<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps<{
  modelValue: string;
  tabs: { id: string; label: string }[];
  label: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const shell = ref<HTMLElement | null>(null);
const pill = ref({ x: 0, w: 0 });

function measure(): void {
  const root = shell.value;
  if (!root) return;
  const active = root.querySelector<HTMLElement>(`[data-tab="${props.modelValue}"]`);
  if (!active) return;
  pill.value = { x: active.offsetLeft, w: active.offsetWidth };
}

onMounted(() => {
  measure();
  window.addEventListener('resize', measure);
});
onUnmounted(() => window.removeEventListener('resize', measure));
watch(() => [props.modelValue, props.tabs.map((tab) => tab.label).join('|')], async () => {
  await nextTick();
  measure();
});
</script>

<template>
  <div ref="shell" class="tab-shell" role="tablist" :aria-label="label">
    <span class="tab-pill" aria-hidden="true" :style="{ width: `${pill.w}px`, transform: `translateX(${pill.x}px)` }" />
    <div class="tab-list">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="tab-btn"
        role="tab"
        :data-tab="tab.id"
        :aria-selected="tab.id === modelValue"
        @click="emit('update:modelValue', tab.id)"
      >{{ tab.label }}</button>
    </div>
  </div>
</template>
