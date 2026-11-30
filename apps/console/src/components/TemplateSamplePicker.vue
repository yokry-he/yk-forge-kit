<script setup lang="ts">
import { computed } from 'vue';
import { listProjectSamples } from '@forgekit/project-core';
import { getTemplateVisual } from '../utils/template-visuals';
const props = defineProps<{ templateId: string; modelValue?: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string | undefined] }>();
const samples = computed(() => listProjectSamples(props.templateId));
</script>
<template>
  <fieldset v-if="samples.length" class="sample-picker" data-testid="template-sample-picker">
    <legend>官方样板（可选）</legend>
    <p>选择适合场景的内容与功能，再填写公开配置。</p>
    <div role="radiogroup" aria-label="官方样板">
      <button type="button" role="radio" :aria-checked="!modelValue" :class="{ selected: !modelValue }" data-sample="" @click="emit('update:modelValue', undefined)"><strong>基础模板</strong><small>使用原始起步工程</small></button>
      <button v-for="sample in samples" :key="sample.id" type="button" role="radio" :aria-checked="sample.id === modelValue" :class="{ selected: sample.id === modelValue }" :data-sample="sample.id" @click="emit('update:modelValue', sample.id)">
        <strong><span aria-hidden="true" :style="{ color: getTemplateVisual(templateId).color }">{{ sample.icon }}</span> {{ sample.name }}</strong><small>{{ sample.description }}</small>
      </button>
    </div>
  </fieldset>
</template>
<style scoped>
.sample-picker { border: 1px solid var(--el-border-color); border-radius: 8px; margin: 1rem 0; padding: 1rem; }
[role=radiogroup] { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .75rem; }
button { text-align: left; padding: 1rem; border: 1px solid var(--el-border-color); background: var(--el-fill-color-blank); color: var(--el-text-color-primary); border-radius: 8px; cursor: pointer; }
button.selected { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
small { display: block; margin-top: .5rem; color: var(--el-text-color-regular); }
</style>
