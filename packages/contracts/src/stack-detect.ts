import { z } from 'zod';
import { DeployConfigSchema, DeployModeSchema } from './deploy-config';
import { BuildIdSchema } from './builds';

// 识别原因码为稳定、可国际化的键，只出现在检测结果与文档中；展示文案由控制台映射。
export const StackReasonSchema = z.enum([
  'manifest_package_json', 'manifest_go_mod', 'manifest_pom_xml', 'manifest_build_gradle',
  'manifest_requirements_txt', 'manifest_pyproject_toml', 'manifest_composer_json', 'manifest_cargo_toml',
  'framework_vite', 'framework_vue', 'framework_react', 'framework_angular', 'framework_svelte', 'framework_astro',
  'framework_next', 'framework_nuxt', 'framework_nestjs', 'framework_express',
  'framework_fastapi', 'framework_django', 'framework_flask', 'framework_spring_boot', 'framework_laravel', 'framework_plain_php', 'framework_rust',
  'next_static_export', 'nuxt_static_generate', 'existing_dockerfile', 'existing_compose', 'monorepo_split',
  'package_manager_npm', 'package_manager_pnpm', 'package_manager_yarn', 'package_manager_bun',
  'package_manager_maven', 'package_manager_gradle', 'package_manager_pip', 'package_manager_composer', 'package_manager_cargo',
  'no_manifest_static_index', 'no_manifest_node_fallback',
]);
export type StackReason = z.infer<typeof StackReasonSchema>;

export const StackPackageManagerSchema = z.enum(['npm', 'pnpm', 'yarn', 'bun', 'maven', 'gradle', 'pip', 'composer', 'cargo', 'none']);
export type StackPackageManager = z.infer<typeof StackPackageManagerSchema>;

/** 单一运行单元：根目录单服务或 monorepo 中的前端/后端目录。 */
export const StackServiceSchema = z.strictObject({
  path: z.string().max(200).default(''),
  role: z.enum(['app', 'frontend']).default('app'),
  frameworks: z.array(z.string().min(1).max(40)),
  packageManager: StackPackageManagerSchema,
  buildCommand: z.string().max(200),
  outputDir: z.string().max(200),
  containerPort: z.number().int().min(1).max(65535),
  healthPath: z.string().max(200),
});
export type StackService = z.infer<typeof StackServiceSchema>;

export const StackDetectionSchema = z.strictObject({
  frameworks: z.array(z.string().min(1).max(40)),
  packageManager: StackPackageManagerSchema,
  mode: DeployModeSchema,
  services: z.array(StackServiceSchema),
  confidence: z.number().min(0).max(1),
  reasons: z.array(StackReasonSchema),
  files: z.strictObject({
    dockerfile: z.string().max(240).nullable(),
    compose: z.string().max(240).nullable(),
    staticDir: z.string().max(240).nullable(),
  }),
});
export type StackDetection = z.infer<typeof StackDetectionSchema>;

/** 生成器输出的一份文件；existing=true 表示源目录已存在同名文件，生成时绝不覆盖。 */
export const GeneratedFileSchema = z.strictObject({
  path: z.string().min(1).max(240),
  content: z.string().max(65536),
  existing: z.boolean(),
});
export type GeneratedFile = z.infer<typeof GeneratedFileSchema>;

/** 推荐生成的部署文件预览，config 即应用到目标的最终配置。 */
export const DeployFilePreviewSchema = z.strictObject({
  mode: DeployModeSchema,
  config: DeployConfigSchema,
  files: z.array(GeneratedFileSchema),
});
export type DeployFilePreview = z.infer<typeof DeployFilePreviewSchema>;

export const DeployAnalyzeRequestSchema = z.strictObject({ buildId: BuildIdSchema });
export type DeployAnalyzeRequest = z.infer<typeof DeployAnalyzeRequestSchema>;

export const DeployAnalysisSchema = z.strictObject({
  detection: StackDetectionSchema,
  preview: DeployFilePreviewSchema,
});
export type DeployAnalysis = z.infer<typeof DeployAnalysisSchema>;

// 仅接受构建标识，服务端重新计算推荐值，避免把任意配置或命令当成推荐值。
export const DeployApplyRecommendationSchema = DeployAnalyzeRequestSchema;
export type DeployApplyRecommendation = z.infer<typeof DeployApplyRecommendationSchema>;
