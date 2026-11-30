<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { ElForm, ElFormItem, ElInput, ElInputNumber, ElSwitch, ElSelect, ElOption } from 'element-plus';
import type { TemplateDescriptor, TemplateValues } from '@forgekit/contracts';
import { validateTemplateValues, TemplateVariableError, type ProjectFeature, type ProjectOptions } from '@forgekit/project-core';
import { getTemplateVariables } from '../api/template-variables';

const props = defineProps<{ templateId: string; features: ProjectFeature[]; sampleId?: string;
  descriptor?: TemplateDescriptor; initialValues?: TemplateValues; disabled?: boolean }>();
const emit = defineEmits<{ change: [input: Pick<ProjectOptions, 'templateVersion' | 'templateDigest' | 'templateVariables' | 'sampleId'> | undefined] }>();
const descriptor = ref<TemplateDescriptor>(), values = ref<TemplateValues>({}), loading = ref(false), error = ref('');
const touched = ref(false), confirmed = ref(true);
let epoch = 0, lastPaths: string | undefined;
onUnmounted(() => { epoch++; });
watch(() => [props.templateId, [...props.features], props.sampleId, props.descriptor, props.initialValues], async () => {
  const request = ++epoch;
  loading.value = true; error.value = ''; descriptor.value = undefined; values.value = {}; touched.value = false;
  emit('change', undefined);
  try {
    const next = props.descriptor ?? await getTemplateVariables(props.templateId, props.features, props.sampleId);
    if (request !== epoch) return;
    const paths = JSON.stringify(next.groups.flatMap(group => group.fields.map(field => field.path)));
    confirmed.value = lastPaths === undefined || paths === lastPaths; lastPaths = paths;
    descriptor.value = next;
    values.value = Object.fromEntries(next.groups.flatMap(group => group.fields.map(field => [field.path,
      props.initialValues?.[field.path] ?? field.default ?? (field.type === 'boolean' ? false : field.type === 'number' ? 0 : '')])));
  } catch (reason) { if (request === epoch) error.value = reason instanceof Error ? reason.message : '模板变量加载失败。'; }
  finally { if (request === epoch) loading.value = false; }
}, { immediate: true, deep: true });
const validation = computed(() => {
  if (!descriptor.value || !confirmed.value) return { input: undefined, paths: [] as string[] };
  try { return { input: validateTemplateValues(descriptor.value.groups, values.value), paths: [] as string[] }; }
  catch (reason) { return { input: undefined, paths: reason instanceof TemplateVariableError ? reason.paths : [] as string[] }; }
});
watch([validation, descriptor, loading], () => {
  if (!descriptor.value || !validation.value.input || loading.value || error.value) { emit('change', undefined); return; }
  emit('change', { sampleId: descriptor.value.sampleId, templateVersion: descriptor.value.templateVersion,
    templateDigest: descriptor.value.fileMapDigest, templateVariables: validation.value.input });
}, { deep: true });
function update(path: string, value: unknown) {
  touched.value = true;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') values.value = { ...values.value, [path]: value };
  else { const next = { ...values.value }; delete next[path]; values.value = next; }
}
</script>
<template>
  <section class="template-variables" data-testid="template-variables-form" aria-label="公开模板配置" :aria-busy="loading"
    :data-ready="!loading && !error && !!validation.input">
    <p v-if="loading" role="status">正在检测模板变量…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="descriptor && !confirmed" role="status">变量字段已变化，请检查并确认新的字段。</p>
    <button v-if="descriptor && !confirmed" type="button" @click="confirmed = true">确认变量字段</button>
    <template v-if="descriptor?.groups.length">
      <h2>公开模板配置</h2>
      <p>这些值会写入源码、构建产物及预览页面。请勿填写密码、密钥或其他凭证。</p>
      <ElForm label-position="top" @submit.prevent>
        <fieldset v-for="group in descriptor.groups" :key="group.name" :disabled="disabled">
          <legend>{{ group.name }}</legend>
          <ElFormItem v-for="field in group.fields" :key="field.path" :label="field.label" :for="`template-var-${field.path}`"
            :required="field.required" :error="touched && validation.paths.includes(field.path) ? '请填写符合字段规则的值。' : ''">
            <ElInput v-if="field.type === 'string'" :id="`template-var-${field.path}`" :model-value="String(values[field.path] ?? '')" :disabled="disabled" @update:model-value="update(field.path, $event)" />
            <ElInputNumber v-else-if="field.type === 'number'" :id="`template-var-${field.path}`" :model-value="typeof values[field.path] === 'number' ? values[field.path] as number : undefined"
              :min="field.validation?.min" :max="field.validation?.max" :precision="field.validation?.integer ? 0 : undefined" :disabled="disabled" @update:model-value="update(field.path, $event)" />
            <ElSwitch v-else-if="field.type === 'boolean'" :id="`template-var-${field.path}`" :model-value="values[field.path] === true" :aria-label="field.label" :disabled="disabled" @update:model-value="update(field.path, $event)" />
            <ElSelect v-else :id="`template-var-${field.path}`" :model-value="String(values[field.path] ?? '')" :disabled="disabled" @update:model-value="update(field.path, $event)">
              <ElOption v-for="option in field.options" :key="option" :label="option" :value="option" />
            </ElSelect>
            <small v-if="field.description">{{ field.description }}</small>
          </ElFormItem>
        </fieldset>
      </ElForm>
    </template>
  </section>
</template>
<style scoped>
.template-variables { margin: 1.5rem 0; } fieldset { border: 1px solid var(--el-border-color); border-radius: 8px; margin: 1rem 0; padding: 1rem; }
</style>
