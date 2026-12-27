import { runInNewContext } from 'node:vm';
import { transpileModule, ModuleKind, ScriptTarget } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import fixtures from '../../../scripts/fixtures/template-samples.json';
import { createProjectPlan, listProjectSamples, listProjectTemplates, renderPinnedProjectFiles, renderProjectFiles, resolveTemplateConfiguration, resolveTemplateVariables, scanTemplateVariables, validateTemplateValues, type ProjectTemplateId } from '../src/index.js';
import { renderUnresolvedProjectFiles } from '../src/registry.js';
import { sampleProcessingPolicy } from '../src/samples/index.js';
import type { TemplateValues } from '@forgekit/contracts';

describe('six official compositions', () => {
  it('keeps base IDs, exposes copied Chinese metadata and rejects incompatible selection', async () => {
    expect(listProjectSamples().map(s => s.id)).toEqual(fixtures.map(f => f.sampleId));
    expect(listProjectTemplates()).toHaveLength(6); // Five bases plus the existing demonstration fixture.
    for (const sample of listProjectSamples()) {
      expect(sample.name).toMatch(/[\u4e00-\u9fff]/); expect(sample.description).toBeTruthy(); expect(sample.icon).toBeTruthy();
      expect(listProjectTemplates().find(t => t.id === sample.templateId)!.samples).toContainEqual(sample);
    }
    const copy = listProjectSamples(); copy[0]!.name = 'changed'; expect(listProjectSamples()[0]!.name).not.toBe('changed');
    await expect(resolveTemplateVariables({ name: 'sample-demo', template: 'vue-web', features: [], sampleId: 'company-site' })).rejects.toMatchObject({ code: 'unsupported_sample' });
  });
  for (const fixture of fixtures) {
    it(`detects, enriches and safely serializes ${fixture.sampleId} in every feature variant`, async () => {
      const template = listProjectTemplates().find(t => t.id === fixture.template)!;
      for (let mask = 0; mask < 2 ** template.features.length; mask++) {
        const input = { name: 'sample-demo', template: fixture.template as ProjectTemplateId, sampleId: fixture.sampleId,
          features: template.features.filter((_, index) => mask & (1 << index)).map(f => f.id), templateVariables: fixture.values as TemplateValues };
        const files = renderUnresolvedProjectFiles(input);
        const descriptor = await resolveTemplateVariables(input, undefined, true);
        expect(descriptor.sampleId).toBe(fixture.sampleId);
        const fields = descriptor.groups.flatMap(g => g.fields);
        expect(fields.map(f => f.path).sort()).toEqual(Object.keys(fixture.values).sort());
        for (const [path, text] of Object.entries(files)) {
          if (!text.includes('$M{')) continue;
          expect(sampleProcessingPolicy(fixture.sampleId).jsonFiles!.some(pattern => pattern === path || (pattern === '**/template-config.json' && path.endsWith('/template-config.json'))), path).toBe(true);
          // Replacing whole values yields valid JSON; string/key/substrings fail the scanner.
          expect(() => JSON.parse(text.replace(/\$M\{[a-zA-Z.]+\}/g, 'null'))).not.toThrow();
        }
        if (fixture.sampleId === 'h5-event') {
          expect(files['forgekit.template.json']).toBeUndefined();
          for (const field of fields) expect(field).toMatchObject({ label: field.path, type: 'string', required: true });
          expect(fields.every(f => !Object.hasOwn(f, 'default'))).toBe(true);
          expect(() => validateTemplateValues(descriptor.groups, {})).toThrow(/missing_keys/);
        } else {
          expect(fields.every(f => f.label !== f.path && Object.hasOwn(f, 'default'))).toBe(true);
          const manifest = JSON.parse(files['forgekit.template.json']!);
          manifest.variables['unused.path'] = { label: '编写错误' };
          expect(() => scanTemplateVariables({ ...files, 'forgekit.template.json': JSON.stringify(manifest) }, sampleProcessingPolicy(fixture.sampleId))).toThrow(/undetected_enrichment/);
        }
        const output = await renderPinnedProjectFiles(input);
        expect(output).toEqual(renderProjectFiles(input));
        const views = Object.entries(output).filter(([path]) => /\.(vue|html)$/.test(path));
        for (const [path, source] of views) {
          expect(source, path).not.toMatch(/<(?:select|picker)(?=[\s/>])/i);
        }
        const menu = views.find(([, source]) => source.includes('role="listbox"'))?.[1];
        expect(menu).toContain('aria-haspopup="listbox"');
        expect(menu).toContain('role="option"');
        expect(menu).toContain('aria-selected');
        expect(createProjectPlan(input).files).toEqual(Object.keys(output).sort());
        expect(output['forgekit.template.json']).toBeUndefined();
        expect(Object.values(output).join('')).not.toContain('$M{');
        const configPath = Object.keys(output).find(path => path.endsWith('/template-config.json'))!;
        const config = JSON.parse(output[configPath]!);
        expect(Object.values(config).sort()).toEqual(Object.values(fixture.values).sort());
        const tricky = '中文 " <script>\n$M{literal.value}';
        const escaped = await renderPinnedProjectFiles({ ...input, templateVariables: { ...input.templateVariables, 'app.name': tricky } });
        expect(JSON.parse(escaped[configPath]!).name).toBe(tricky);
        const configuration = await resolveTemplateConfiguration(input);
        expect(configuration.sampleId).toBe(fixture.sampleId);
      }
    });
  }
  it('企业首页在末节无法贴齐页头时仍更新导航，减弱动效及卸载时清理视差和吸附', () => {
    const files = renderProjectFiles({ name: 'company-demo', template: 'nuxt-site', sampleId: 'company-site', features: [] });
    const { outputText } = transpileModule(files['app/composables/useHomeScroll.ts']!, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 }
    });
    const motion = { value: 'spring' };
    const layer = { dataset: { depth: '0.1' }, style: { transform: '', removeProperty: vi.fn() } };
    const sections = [62, 840, 1510].map((top, i) => ({
      getBoundingClientRect: vi.fn(() => ({ top })),
      querySelectorAll: () => i === 0 ? [layer] : [],
      scrollIntoView: vi.fn()
    }));
    const classes = new Set<string>();
    const listeners = new Map<string, () => void>();
    const window = { innerHeight: 900, scrollY: 0, addEventListener: listeners.set.bind(listeners), removeEventListener: listeners.delete.bind(listeners) };
    let paint: () => void, unmount: () => void, changeMotion: (mode: string) => void;
    const api = {} as { useHomeScroll(page: unknown): { active: { value: number }; jump(i: number): void } };
    runInNewContext(outputText, {
      exports: api, window, ref: (value: number) => ({ value }), useAppearance: () => ({ motion }),
      document: { documentElement: { scrollHeight: 2100, classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) } } },
      requestAnimationFrame: (fn: () => void) => { paint = fn; return 1; }, cancelAnimationFrame: vi.fn(),
      onMounted: (fn: () => void) => fn(), onBeforeUnmount: (fn: () => void) => { unmount = fn; },
      watch: (_: unknown, fn: typeof changeMotion) => { changeMotion = fn; }
    });
    const home = api.useHomeScroll({ value: { querySelectorAll: () => sections } });
    expect(classes.has('home-snap')).toBe(true);
    paint!();
    const initial = layer.style.transform;
    for (const [y, expected] of [[768, 1], [1200, 2]] as const) {
      window.scrollY = y;
      listeners.get('scroll')!();
      paint!();
      expect(home.active.value).toBe(expected);
    }
    expect(layer.style.transform).not.toBe(initial);
    expect(sections[0]!.getBoundingClientRect).toHaveBeenCalledTimes(1);
    motion.value = 'reduced';
    changeMotion!(motion.value);
    expect(layer.style.removeProperty).toHaveBeenCalledWith('transform');
    home.jump(1);
    expect(sections[1]!.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    unmount!();
    expect(classes.size).toBe(0);
    expect(listeners.size).toBe(0);
  });
  it('运营侧栏保留可拖动的折叠按钮和图标提示，账户菜单仅在顶栏显示', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const app = files['src/App.vue']!;
    const navigation = app.match(/<nav class="ops-navigation"[\s\S]*?<\/nav>/)?.[0];
    expect(app).not.toContain('fold-nav');
    expect(app).toMatch(/<header class="ops-header">[\s\S]*?<IdentityMenu[^>]*\/>[\s\S]*?<\/header>/);
    expect(navigation).not.toContain('IdentityMenu');
    expect(navigation).toContain('class="nav-edge-toggle"');
    expect(navigation).toContain(':aria-expanded="!rail"');
    for (const event of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'click']) {
      expect(navigation).toContain('@' + event);
    }
    expect(app).toContain("state.value.layout = rail.value ? 'sidebar' : 'rail'");
    expect(navigation).toContain(':aria-label="item.title"');
    expect(navigation).toMatch(/<el-tooltip\b[^>]*:disabled="!rail"/);
    expect(navigation).toContain(':content="item.title"');
    expect(navigation).toContain(`:trigger="['hover','focus']"`);
    expect(navigation).toContain(':trigger-keys="[]"');
  });
  it('运营侧栏区分点击和拖动，仅在拖动结束时保存限位后的比例，取消时还原', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const { outputText } = transpileModule(files['src/composables/useNavEdge.ts']!, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 }
    });
    const admin = { storageError: false };
    const storage = new Map<string, string>();
    const toggle = vi.fn();
    const button = { offsetHeight: 28, offsetParent: { clientHeight: 252 }, setPointerCapture: vi.fn() };
    const pointer = (clientY: number, clientX = 0) => ({
      currentTarget: button, isPrimary: true, button: 0, pointerId: 1, clientX, clientY
    });
    type Handler = (event: ReturnType<typeof pointer>) => void;
    const api = {} as { useNavEdge: (toggle: () => void) => {
      down: Handler; move: Handler; up: Handler; cancel: Handler;
      click: (event: { detail: number }) => void; ratio: { value: number };
    } };
    runInNewContext(outputText, {
      exports: api, location: { pathname: '/' },
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: storage.set.bind(storage) },
      require: () => ({ ref: (value: unknown) => ({ value }), useAdmin: () => admin, default: { name: 'ops', mode: 'mock' } })
    });
    const edge = api.useNavEdge(toggle);
    edge.down(pointer(100));
    edge.up(pointer(104));
    edge.click({ detail: 1 });
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(storage.size).toBe(0);

    const initial = edge.ratio.value;
    edge.down(pointer(100));
    edge.move(pointer(100, 5));
    edge.up(pointer(100));
    edge.click({ detail: 1 });
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(edge.ratio.value).toBe(initial);
    edge.down(pointer(100));
    edge.move(pointer(200));
    expect(edge.ratio.value).toBeCloseTo(initial + .5);
    expect(api.useNavEdge(toggle).ratio.value).toBe(initial);
    edge.up(pointer(200));
    edge.click({ detail: 1 });
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(api.useNavEdge(toggle).ratio.value).toBeCloseTo(initial + .5);
    edge.click({ detail: 0 });
    expect(toggle).toHaveBeenCalledTimes(2);

    edge.down(pointer(200));
    edge.move(pointer(-500));
    expect(edge.ratio.value).toBe(0);
    edge.cancel(pointer(-500));
    expect(edge.ratio.value).toBeCloseTo(initial + .5);
    edge.down(pointer(200));
    edge.up(pointer(800));
    expect(api.useNavEdge(toggle).ratio.value).toBe(1);
    expect(admin.storageError).toBe(false);
    storage.forEach((_, key) => storage.set(key, 'NaN'));
    expect(api.useNavEdge(toggle).ratio.value).toBe(initial);
    expect(admin.storageError).toBe(true);
  });
  it('运营侧栏按内容浮动，超出可用高度时仅滚动菜单列表', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const css = files['src/style.css']!;
    const sidebar = css.match(/\.operations > \.ops-navigation\s*\{([^}]*)\}/)?.[1];
    expect(sidebar).toMatch(/left:\s*var\(--ops-gutter\)/);
    expect(sidebar).toMatch(/top:\s*calc\(var\(--header\) \+ var\(--ops-top\)\)/);
    expect(sidebar).toMatch(/max-height:\s*calc\(100dvh - var\(--header\) - var\(--ops-top\) - var\(--ops-gutter\)\)/);
    expect(sidebar).not.toMatch(/\bbottom:\s*0/);
    expect(sidebar).toMatch(/border-radius:\s*16px/);
    expect(sidebar).toMatch(/overflow:\s*visible/);
    expect(css).toMatch(/\.nav-list\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/\.nav-list\s*\{[^}]*scrollbar-width:\s*thin/);
    expect(css).toMatch(/--nav-space:\s*calc\(var\(--side\) \+ var\(--ops-gutter\)\)/);
    expect(css).toMatch(/\.operations\s*\{[^}]*padding-left:\s*var\(--nav-space\)/);
  });
  it('运营工作区铺满可用宽度，避开侧栏按钮，标签栏与页面仅留 8px 间距', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const css = files['src/style.css']!;
    expect(css).toMatch(/--ops-gutter:\s*13px/);
    expect(css).toMatch(/\.ops-main\s*\{[^}]*var\(--ops-gutter\)[^}]*max-width:\s*100%[^}]*width:\s*var\(--yk-content-pct,100%\)[^}]*gap:\s*8px/);
    expect(css).toMatch(/\.ops-navigation ~ \.ops-main[^{]*\{[^}]*padding-left:\s*24px/);
    expect(css).toMatch(/\.workspace-bar\s*\{[^}]*border-bottom:\s*0;[^}]*padding-bottom:\s*0/);
    expect(css).not.toMatch(/\.ops-main:has\(> \.yk-fill\)\s*\{[^}]*\bgap:/);
  });
  it('运营筛选区共用带计数的圆形箭头，浮层展开时保持字段原点不变', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const query = files['src/components/YkQueryBar.vue']!;
    const css = files['src/style.css']!;
    const toggle = query.match(/<el-button\b[^>]*class="yk-filter-toggle"[\s\S]*?<\/el-button>/)?.[0];
    expect(toggle).toContain('circle');
    expect(toggle).toContain(':title="toggleLabel"');
    expect(toggle).toContain(':aria-label="toggleLabel"');
    expect(toggle).toContain(':aria-expanded="expanded"');
    expect(toggle).toContain('yk-filter-chevron');
    expect(toggle).toContain('yk-badge');
    expect(toggle).not.toMatch(/yk-toggle-label|\{\{\s*(?:tr\(|toggleLabel)/);
    expect(query).toContain("tr('更多筛选','More filters')");
    expect(query).toContain("tr('收起筛选','Collapse filters')");
    expect(css).toMatch(/\.yk-filter-chevron\s*\{[^}]*rotate\(180deg\)/);
    const panel = css.match(/\.yk-filter-panel\s*\{([^}]*)\}/)?.[1];
    expect(panel).toContain('top:calc(-1 * var(--table-pad-y))');
    expect(panel).toContain('inset-inline:calc(-1 * var(--card-padding))');
    expect(panel).toContain('padding:var(--table-pad-y) var(--card-padding)');
  });
  it('运营日期面板仅上下翻转，居中时保留 16px 安全距离，贴边时保持同侧对齐', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const fields = files['src/components/YkQueryFields.vue']!;
    expect(fields).toContain(':placement="positions.get(field.key)?.placement');
    expect(fields).toContain(':fallback-placements="positions.get(field.key)?.fallback');
    // 直接执行样板的定位函数，覆盖刚好容纳面板和越界 1px 的两侧临界值。
    const source = fields.match(/function calendarPosition\b[\s\S]*?\n}/)![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const position = runInNewContext(outputText + '\ncalendarPosition', { window: { innerWidth: 1000 } });
    const at = (center: number, width = 648) => position({ left: center - 100, width: 200 }, width);
    expect(at(339)).toEqual({ placement: 'bottom-start', fallback: ['top-start'] });
    expect(at(340)).toEqual({ placement: 'bottom', fallback: ['top'] });
    expect(at(660)).toEqual({ placement: 'bottom', fallback: ['top'] });
    expect(at(661)).toEqual({ placement: 'bottom-end', fallback: ['top-end'] });
    expect(at(661, 324)).toEqual({ placement: 'bottom', fallback: ['top'] });
  });
  it('操作列按最宽可见内容和实际内边距定宽，空表保留表头，未渲染时回退', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const source = files['src/composables/useActionWidth.ts']!.match(/function measureActionWidth\b[\s\S]*?\n}/)![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const measure = runInNewContext(outputText + '\nmeasureActionWidth', { getComputedStyle: (cell: object) => cell });
    const item = (offsetWidth: number, padding = '11.2px') => ({
      offsetWidth, parentElement: { paddingLeft: padding, paddingRight: padding }
    });
    expect(measure([item(27), item(110), item(30)])).toBe(135);
    expect(measure([item(27, '6px'), item(88, '6px')])).toBe(102);
    expect(measure([item(54), item(30)])).toBe(79);
    expect(measure([item(27)])).toBe(52);
    expect(measure([item(0)])).toBeUndefined();
  });
  it('确认框上下翻转和左右贴边后，箭头仍指向触发按钮中心', () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const source = files['src/components/YkPopover.vue']!.match(/function arrowPosition\b[\s\S]*?\n}/)![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const position = runInNewContext(outputText + '\narrowPosition', { innerHeight: 600 });
    const at = (left: number, bottom: number, radius = 10) => position({ left, width: 30, top: bottom - 28, bottom }, 240, 90, 960, radius);
    expect(at(400, 489)).toEqual({ left: 295, top: 500, x: 120, side: 'bottom' });
    expect(at(900, 490)).toEqual({ left: 710, top: 361, x: 205, side: 'top' });
    expect(at(30, 100)).toMatchObject({ left: 10, x: 35, side: 'bottom' });
    const soft = at(912, 100, 16);
    expect(soft.left + soft.x).toBe(927);
    expect(240 - soft.x).toBeGreaterThanOrEqual(16 + 8 + 1);
  });
  function loadTableHelpers(exports: object) {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const compilerOptions = { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 };
    runInNewContext(transpileModule(files['src/components/dataTable.ts']!, { compilerOptions }).outputText, { exports });
  }
  it('按列语义对齐运营表格，恢复旧偏好时将操作列固定在末尾', () => {
    type Column = { key: string; kind?: string };
    const exports: {
      columnPresentation?: (column: Column) => { align: string; tabular: boolean; actions: boolean };
      preferences?: (columns: Column[], saved: unknown) => { key: string; visible: boolean; pin: string }[];
    } = {};
    loadTableHelpers(exports);
    const present = exports.columnPresentation!;
    expect(present({ key: 'id' })).toMatchObject({ align: 'left', actions: false });
    expect(present({ key: 'orderedAt', kind: 'time' })).toMatchObject({ align: 'left', tabular: true });
    expect(present({ key: 'members', kind: 'number' })).toMatchObject({ align: 'right', tabular: true });
    for (const kind of ['status', 'switch', 'index', 'selection', 'expand', 'icon', 'avatar']) {
      expect(present({ key: 'control', kind }).align, kind).toBe('center');
    }
    for (const column of [{ key: 'actions' }, { key: 'details', kind: 'actions' }]) {
      expect(present(column)).toMatchObject({ align: 'left', actions: true });
      // 历史配置允许移动和左固定操作列。恢复时仍应保留用户的显隐选择。
      const saved = [{ key: column.key, visible: false, pin: 'left' }];
      expect(exports.preferences!([{ key: 'id' }, column], saved)).toMatchObject([
        { key: 'id', visible: true }, { key: column.key, visible: false, pin: 'right' }
      ]);
    }
  });
  it('仅在横向滚动仍有内容被遮挡的一侧启用固定列底色和阴影', () => {
    const exports: {
      scrollEdges?: (body: { clientWidth: number; scrollWidth: number; scrollLeft: number }) => { left: boolean; right: boolean };
    } = {};
    loadTableHelpers(exports);
    const at = (scrollLeft: number, scrollWidth = 900) => exports.scrollEdges!({ clientWidth: 600, scrollWidth, scrollLeft });
    expect(at(0, 600)).toEqual({ left: false, right: false });
    expect(at(0)).toEqual({ left: false, right: true });
    expect(at(120)).toEqual({ left: true, right: true });
    expect(at(299.75)).toEqual({ left: true, right: false });
    expect(at(300)).toEqual({ left: true, right: false });
    expect(at(0, 480)).toEqual({ left: false, right: false });
  });
  it('运营行操作先过滤隐藏和无权项，再按查看、工作流、危险操作稳定排序', () => {
    const run = vi.fn();
    const actions = [
      { key: 'refund', kind: 'danger', permission: 'orders:refund' },
      { key: 'ship', kind: 'workflow' },
      { key: 'hidden', visible: false },
      { key: 'inspect', kind: 'view' },
      { key: 'export', kind: 'workflow', permission: 'orders:export' },
    ].map(action => ({ ...action, label: action.key, run }));
    const exports: { visibleActions?: (items: typeof actions, can: (code: string) => boolean) => typeof actions } = {};
    loadTableHelpers(exports);
    expect(exports.visibleActions!(actions, code => code === 'orders:export').map(a => a.key)).toEqual(['inspect', 'ship', 'export']);
    expect(exports.visibleActions!(actions, () => true).map(a => a.key)).toEqual(['inspect', 'ship', 'export', 'refund']);
    expect(run).not.toHaveBeenCalled();
  });
  it('switches the operations adapter between isolated demo data and validated live responses', async () => {
    const files = renderProjectFiles({ name: 'ops-demo', template: 'vue-admin', sampleId: 'operations-dashboard', features: [] });
    const config = JSON.parse(files['src/template-config.json']!);
    const liveData = { orders: [{ id: 'live-1', customer: '测试客户', amount: 12, status: '待处理' }], users: [{ id: 'u1', name: '客户', email: 'user@example.org' }] };
    const fetch = vi.fn(async () => ({ ok: true, json: async () => liveData }));
    const exports: { loadOperations?: () => Promise<{ orders: { amount: number }[] }> } = {};
    runInNewContext(transpileModule(files['src/api/operations.ts']!, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText, { exports, require: () => ({ default: config }), URL, fetch, structuredClone, AbortSignal });
    const first = await exports.loadOperations!(); first.orders[0]!.amount = -1;
    expect((await exports.loadOperations!()).orders[0]!.amount).toBeGreaterThan(0);
    expect(fetch).not.toHaveBeenCalled();
    config.mode = 'live'; config.baseUrl = 'https://api.example.org/v2';
    expect(await exports.loadOperations!()).toEqual(liveData);
    expect(fetch).toHaveBeenCalledWith('https://api.example.org/v2/operations', expect.objectContaining({ credentials: 'omit' }));
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ orders: [{ amount: 'invalid' }], users: [] }) } as never);
    await expect(exports.loadOperations!()).rejects.toThrow('接口数据格式无效');
    fetch.mockResolvedValueOnce({ ok: false, json: async () => liveData });
    await expect(exports.loadOperations!()).rejects.toThrow('接口请求失败');
  });
  it('loads mini-program products without browser URL globals and keeps the cart local', async () => {
    const files = renderProjectFiles({ name: 'shop-demo', template: 'uniapp', sampleId: 'mini-program-storefront', features: [] });
    const config = JSON.parse(files['src/template-config.json']!);
    const request = vi.fn((input: { success: (response: { statusCode: number; data: unknown }) => void }) => input.success({ statusCode: 200, data: [{ id: 'live-cup', name: '随行杯', description: '公开商品', price: 12 }] }));
    const exports: { loadProducts?: () => Promise<void>; products?: { id: string }[]; cart?: Record<string, number>; add?: (id: string) => void; money?: (value: number) => string } = {};
    runInNewContext(transpileModule(files['src/shop.ts']!, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText, { exports, require: (id: string) => id === 'vue' ? { reactive: (value: unknown) => value } : { default: config }, uni: { request } });
    await exports.loadProducts!(); expect(exports.products!.length).toBe(3); expect(request).not.toHaveBeenCalled();
    exports.add!('cup'); exports.add!('cup'); expect(exports.cart!.cup).toBe(2);
    exports.add!('constructor'); expect(exports.cart!.constructor).toBe(1);
    expect(exports.money!(12)).toBe('¥12.00'); config.currency = 'USD'; expect(exports.money!(12)).toBe('$12.00');
    config.mode = 'live'; config.baseUrl = 'https://api.example.org/v2';
    await exports.loadProducts!(); expect(exports.products).toEqual([{ id: 'live-cup', name: '随行杯', description: '公开商品', price: 12 }]);
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://api.example.org/v2/products', timeout: 10000 }));
    request.mockImplementationOnce(input => input.success({ statusCode: 200, data: [{ id: 'bad' }] }));
    await expect(exports.loadProducts!()).rejects.toThrow('商品数据格式无效');
    config.baseUrl = 'javascript:alert(1)'; await expect(exports.loadProducts!()).rejects.toThrow('接口地址无效');
  });
  it('handles invalid event dates/navigation and untrusted text as data', () => {
    const files = renderProjectFiles({ name: 'event-demo', template: 'vue-web', sampleId: 'h5-event', features: [], templateVariables: {
      'app.name': '<script>not executable</script>', 'event.startsAt': 'invalid', 'registration.url': 'javascript:alert(1)', 'event.description': 'demo',
    } });
    const exports: { eventDate?: (value: string) => string | null; registrationLink?: (value: string) => string | null } = {};
    // Execute only this repository-owned pure helper, independently of the manifest and UI.
    runInNewContext(transpileModule(files['src/event.ts']!, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText, { exports, URL, Date });
    for (const value of ['invalid', '2030-02-31T10:00:00Z', '2030-01-01', '', '2030-13-10T10:00:00Z']) expect(exports.eventDate!(value)).toBeNull();
    expect(exports.eventDate!('2032-02-29T10:00:00Z')).toBeTruthy();
    for (const value of ['javascript:alert(1)', 'data:text/html,x', '//example.org', 'https://user:pass@example.org', 'invalid']) expect(exports.registrationLink!(value)).toBeNull();
    expect(exports.registrationLink!('https://example.org/register')).toBe('https://example.org/register');
    expect(files['src/App.vue']).not.toContain('v-html');
    expect(JSON.parse(files['src/template-config.json']!).name).toBe('<script>not executable</script>');
  });
  it('validates URL/email, enums, integer bounds, AppID and desktop identifier', async () => {
    const invalid: Record<string, TemplateValues[]> = {
      'company-site': [{ 'site.url': 'javascript:alert(1)' }, { 'contact.email': 'invalid' }],
      'operations-dashboard': [{ 'api.mode': 'other' }, { 'table.pageSize': 0 }, { 'table.pageSize': 2.5 }, { 'features.export': 'true' }, { 'api.baseUrl': 'ftp://example.org' }],
      'editorial-blog': [{ 'blog.pageSize': -1 }, { 'blog.pageSize': 1.5 }],
      'mini-program-storefront': [{ 'weapp.appId': 'invalid' }, { 'shop.currency': 'EUR' }],
      'desktop-utility': [{ 'desktop.identifier': 'not an identifier' }, { 'editor.fontSize': 99 }, { 'appearance.theme': 'other' }],
    };
    for (const fixture of fixtures) {
      const descriptor = await resolveTemplateVariables({ name: 'test-sample', template: fixture.template as ProjectTemplateId, sampleId: fixture.sampleId, features: [] });
      for (const patch of invalid[fixture.sampleId] ?? []) expect(() => validateTemplateValues(descriptor.groups, { ...fixture.values, ...patch })).toThrow(/invalid_value/);
      if (fixture.sampleId === 'mini-program-storefront') expect(validateTemplateValues(descriptor.groups, {})['weapp.appId']).toBe('');
    }
  });
  it('propagates repeated native values and keeps Tauri permissions unchanged', async () => {
    for (const fixture of fixtures.filter(f => ['desktop-utility', 'mini-program-storefront'].includes(f.sampleId))) {
      const output = await renderPinnedProjectFiles({ name: 'native-demo', template: fixture.template as ProjectTemplateId, sampleId: fixture.sampleId, features: [], templateVariables: fixture.values as TemplateValues });
      if (fixture.sampleId === 'desktop-utility') {
        expect(JSON.parse(output['src-tauri/tauri.conf.json']!)).toMatchObject({ productName: fixture.values['app.name'], identifier: fixture.values['desktop.identifier'] });
        const base = renderProjectFiles({ name: 'native-demo', template: 'tauri-desktop', features: [] });
        expect(output['src-tauri/capabilities/main.json']).toBe(base['src-tauri/capabilities/main.json']);
        expect(JSON.parse(output['src-tauri/tauri.conf.json']!).app.security).toEqual(JSON.parse(base['src-tauri/tauri.conf.json']!).app.security);
      } else expect(JSON.parse(output['src/manifest.json']!)).toMatchObject({ name: fixture.values['app.name'], 'mp-weixin': { appid: fixture.values['weapp.appId'] } });
    }
  });
});
