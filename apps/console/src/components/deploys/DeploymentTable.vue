<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ElButton, ElPopconfirm, ElTag } from 'element-plus';
import type { Deployment, DeployTarget } from '@forgekit/contracts';
import { useI18n } from '../../i18n/useI18n';
import './deploy-tables.css';

const scrolled = ref(false);
const props = defineProps<{
  slug: string; rows: Deployment[]; targets: DeployTarget[]; canRun: boolean;
  busy: boolean; activeTarget: (id: string) => boolean; releases?: boolean;
}>();
const emit = defineEmits<{ rollback: [job: Deployment] }>();
const { t, locale } = useI18n();
const target = (job: Deployment) => props.targets.find(item => item.id === job.deployTargetId);
function errorText(code: string) {
  const key = 'deploy.error.' + code;
  const translated = t(key);
  return translated === key ? code : translated;
}
</script>

<template>
  <div class="deploy-table-scroll" tabindex="0" :class="{ 'is-scrolled': scrolled }"
      @scroll.passive="scrolled = ($event.currentTarget as HTMLElement).scrollLeft > 0">
    <table class="deploy-table" :aria-label="t(releases ? 'deploy.releases' : 'deploy.history')">
      <thead><tr>
        <th class="deploy-cell deploy-cell--head">{{ t('deploy.releaseId') }}</th>
        <th v-if="!releases" class="deploy-cell deploy-cell--head">{{ t('deploy.targets') }}</th>
        <th class="deploy-cell deploy-cell--head deploy-cell--status">{{ t('cloud.status') }}</th>
        <th class="deploy-cell deploy-cell--head">{{ t('deploy.created') }}</th>
        <th v-if="canRun" class="deploy-cell deploy-cell--head deploy-cell--actions">{{ t('cloud.actions') }}</th>
      </tr></thead>
      <tbody>
        <tr v-for="job in rows" :key="job.id" class="deploy-data-row">
          <td class="deploy-cell">
            <RouterLink class="inline-link" :to="{ name: 'project-deployments', params: { slug, deploymentId: job.id } }">
              {{ t(job.action === 'rollback' ? 'deploy.rollback' : 'deploy.release') }} {{ job.releaseId || job.id }}
            </RouterLink>
            <p v-if="job.errorMessage" class="deploy-error job-error">{{ errorText(job.errorMessage) }}</p>
          </td>
          <td v-if="!releases" class="deploy-cell">{{ target(job)?.name || t('deploy.removed') }}</td>
          <td class="deploy-cell deploy-cell--status">
            <ElTag :type="job.status === 'failed' ? 'danger' : job.status === 'succeeded' ? 'success' : 'primary'">
              {{ t(releases && target(job)?.currentReleaseId === job.releaseId ? 'deploy.active' : 'deploy.status.' + job.status) }}
            </ElTag>
          </td>
          <td class="deploy-cell">{{ new Date(job.createdAt).toLocaleString(locale) }}</td>
          <td v-if="canRun" class="deploy-cell deploy-cell--actions">
            <ElPopconfirm v-if="job.retained && job.status === 'succeeded' && job.action === 'deploy' && target(job)"
              :title="t('deploy.confirmRollback')" :confirm-button-text="t('deploy.rollback')" :cancel-button-text="t('cloud.cancel')" @confirm="emit('rollback', job)">
              <template #reference><ElButton :disabled="busy || activeTarget(job.deployTargetId)">{{ t('deploy.restore') }}</ElButton></template>
            </ElPopconfirm>
            <template v-else>—</template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.job-error { white-space: normal; max-width: 24rem; margin: .375rem 0 0; }
</style>
