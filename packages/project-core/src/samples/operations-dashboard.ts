import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  "index.html": "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n  <head>\n    <meta charset=\"UTF-8\" />\n    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n    <title>运营工作台</title>\n    <script>\n      (function () {\n        try {\n          var s = JSON.parse(localStorage.getItem('yk-theme-i18n') || '{}') || {};\n          var n = s.contentWidthPct;\n          var pct = typeof n === 'number' && isFinite(n) ? Math.min(100, Math.max(60, Math.round(n)))\n            : s.width === 'centered' ? 85 : 100;\n          document.documentElement.style.setProperty('--yk-content-pct', pct + '%');\n          var h = s.headerWidthPct;\n          var hpct = typeof h === 'number' && isFinite(h) ? Math.min(100, Math.max(60, Math.round(h))) : 100;\n          document.documentElement.style.setProperty('--yk-header-pct', hpct + '%');\n        } catch (e) {}\n      })();\n    </script>\n  </head>\n  <body>\n    <div id=\"app\"></div>\n    <script type=\"module\" src=\"/src/main.ts\"></script>\n  </body>\n</html>\n",
  ...spaAppearance('sidebar'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"baseUrl\": $M{api.baseUrl},\n  \"mode\": $M{api.mode},\n  \"pageSize\": $M{table.pageSize},\n  \"allowExport\": $M{features.export}\n}\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"运营工作台\"\n    },\n    \"api.baseUrl\": {\n      \"label\": \"接口地址\",\n      \"default\": \"https://api.example.com\",\n      \"validation\": {\n        \"format\": \"http-url\"\n      }\n    },\n    \"api.mode\": {\n      \"label\": \"接口模式\",\n      \"default\": \"mock\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"mock\",\n        \"live\"\n      ]\n    },\n    \"table.pageSize\": {\n      \"label\": \"每页条数\",\n      \"default\": 20,\n      \"type\": \"number\",\n      \"validation\": {\n        \"min\": 1,\n        \"max\": 100,\n        \"integer\": true\n      }\n    },\n    \"features.export\": {\n      \"label\": \"允许导出\",\n      \"default\": false,\n      \"type\": \"boolean\"\n    }\n  }\n}",
  'src/api/operations.ts': String.raw`import config from '../template-config.json'

export interface Order {
  id: string
  customer: string
  amount: number
  status: string
  channel?: string
  createdAt?: string
}
export interface Customer { id: string; name: string; email: string }
export interface OperationsData { orders: Order[]; users: Customer[] }

export const channels = ['web', 'app', 'store', 'partner']
const names = ['林晓', '陈宇', '周宁', '沈晴', '叶舟', '苏禾', '李晨', '徐望']
const demo: OperationsData = {
  orders: Array.from({ length: 180 }, (_, i) => ({
    id: 'DEMO-' + (1180 - i),
    customer: names[(i * 5 + Math.floor(i / 4)) % names.length]!,
    amount: 89 + i * 257 % 1800 + (i % 3) * .5,
    status: ['pending', 'paid', 'shipped', 'completed', 'paid', 'completed', 'refunded', 'completed', 'shipped'][i % 9]!,
    channel: channels[i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3]!,
    createdAt: new Date(Date.now() - (i * 4 + Math.sin(i / 4) * 10) * 3600000).toISOString()
  })),
  users: names.map((name, i) => ({ id: String(i), name, email: 'buyer' + i + '@example.com' }))
}

function validData(value: unknown): value is OperationsData {
  if (!value || typeof value !== 'object' || !('orders' in value) || !('users' in value)
    || !Array.isArray(value.orders) || !Array.isArray(value.users)) return false
  const ids = new Set<string>()
  return value.orders.every((row: Order) => {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) return false
    ids.add(row.id)
    return typeof row.customer === 'string' && Number.isFinite(row.amount) && typeof row.status === 'string'
      && (row.channel === undefined || typeof row.channel === 'string')
      && (row.createdAt === undefined || (typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt))))
  }) && value.users.every((row: Customer) => row && typeof row.id === 'string'
    && typeof row.name === 'string' && typeof row.email === 'string')
}

// 保持原有只读接口。生产写入与鉴权应由业务后端实现。
export async function loadOperations(): Promise<OperationsData> {
  if (config.mode === 'mock') return structuredClone(demo)
  const url = new URL(config.baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('接口地址无效')
  const response = await fetch(url.href.replace(/\/$/, '') + '/operations', { signal: AbortSignal.timeout(10000), credentials: 'omit' })
  if (!response.ok) throw new Error('接口请求失败')
  const data: unknown = await response.json()
  if (!validData(data)) throw new Error('接口数据格式无效')
  return data
}
`,
  'src/domain.ts': "import type { PageSchema, PageRow } from './builder/schema'\nimport type { Order } from './api/operations'\nimport config from './template-config.json'\nimport { Grid, List, User, Key, Menu, Document, Setting, Bell, DataAnalysis, Edit, Shop, Tickets, OfficeBuilding, Collection } from '@element-plus/icons-vue'\n\nexport const icons = { Grid, List, User, Key, Menu, Document, Setting, Bell, DataAnalysis, Edit, Shop, Tickets, OfficeBuilding, Collection }\nexport const builtin = {\n  DashboardView: 'dashboard:view', OrdersView: 'orders:view', UsersView: 'users:view',\n  DepartmentsView: 'departments:read', DictsView: 'dicts:read',\n  RolesView: 'roles:view', MenusView: 'menus:view', PageBuilderView: 'menus:manage', AuditView: 'audit:view', SettingsView: 'settings:view'\n}\nexport const templates = ['ConfigurableKpiPage','ConfigurableTablePage','ConfigurableFormPage','ConfigurableNoticePage'] as const\nexport type View = keyof typeof builtin | typeof templates[number]\nexport interface Label { zh: string; en: string }\nexport interface MenuEntry extends Label {\n  id: string\n  path: string\n  component: View\n  icon: keyof typeof icons\n  sort: number\n  visible: boolean\n  keepAlive: boolean\n  permission: string\n}\nexport interface Role extends Label { id: string; permissions: string[] }\nexport interface Department {\n  id:string; parentId:string|null; name:string; nameEn:string; code:string; leader:string\n  sort:number; status:'enabled'|'disabled'\n}\nexport const dictTones = ['primary','success','warning','danger','info','neutral'] as const\nexport type DictTone = typeof dictTones[number]\nexport interface DictItem {\n  id:string; value:string; label:string; labelEn:string; tone:DictTone; sort:number; enabled:boolean\n}\nexport interface DictType { id:string; code:string; name:string; nameEn:string; items:DictItem[] }\nexport interface Account {\n  departmentId: string\n  id: string; name: string; email: string; role: string; active: boolean\n  title?: string; bio?: string; sessions?: { time:string; device:string }[]\n}\nexport type WorkspaceTab = Pick<MenuEntry,'id'|'path'|'zh'|'en'> & { component:View|'ProfileView' }\nexport const profileTab:WorkspaceTab = {\n  id:'/profile', path:'/profile', component:'ProfileView', zh:'个人中心', en:'Profile'\n}\nexport interface Audit {\n  actor: string; role: string; time: string; category: string; action: Label; target: string\n}\nexport interface Ticket { id: string; title: string; owner: string; done: boolean; readers?: string[] }\nexport interface Sale extends Order {\n  channel: string\n  note: string\n  updatedAt?: string\n  operator?: string\n  history: { time?: string; status: string; actor?: string; note?: Label }[]\n}\nexport function normalize(order: Order): Sale {\n  const statuses = new Map([['待处理','pending'],['已支付','paid'],['已发货','shipped'],['已完成','completed'],['已退款','refunded']])\n  const status = statuses.get(order.status) ?? order.status\n  return { ...order, status, channel: order.channel || 'unknown', note:'', history: [{ time: order.createdAt, status }] }\n}\nconst eventNotes = new Map<string,Label>([\n  ['pending',{ zh:'订单已登记，等待付款',en:'Order registered, awaiting payment.' }],\n  ['paid',{ zh:'已核对到账金额',en:'Payment amount verified.' }],\n  ['shipped',{ zh:'已出库并交付承运商',en:'Parcel handed to the carrier.' }],\n  ['completed',{ zh:'已确认签收，订单完成',en:'Delivery confirmed and order closed.' }],\n  ['refunded',{ zh:'退款已原路退回',en:'Refund issued to the original payment method.' }]\n])\nexport function orderEvent(status:string, actor:string, time:string) {\n  return { status,actor,time,note:eventNotes.get(status) }\n}\n\n// 旧演示数据的第一个事件只有当前状态和下单时间。仅补齐这一段，保留之后的真实操作和备注。\nexport function prepareDemoOrder(order:Sale) {\n  order.note ??= ''\n  order.history ??= []\n  const first = order.history[0] ?? { status:order.status }\n  const start = Date.parse(order.createdAt ?? first.time ?? '')\n  if (!first.actor && Number.isFinite(start)) {\n    const refund = first.status === 'refunded'\n    const path:[string,string,number][] = [\n      ['pending',order.customer,0], ['paid','Leo Wu',8], ['shipped','Mia Lin',145],\n      refund ? ['refunded','Leo Wu',640] : ['completed','June Xu',1080]\n    ]\n    const end = path.findIndex(([status]) => status === first.status)\n    if (end >= 0) {\n      // 新近下单时按比例缩短间隔，补出的时间不能晚于已有操作或当前时刻。\n      const next = Date.parse(order.history[1]?.time ?? '')\n      const limit = Number.isFinite(next) ? Math.min(next,Date.now()) : Date.now()\n      const scale = Math.max(0,Math.min(60000,(limit - start) / (path[end][2] || 1)))\n      order.history.splice(0,1,...path.slice(0,end + 1).map(([status,actor,minutes]) =>\n        orderEvent(status,actor,new Date(start + minutes * scale).toISOString())))\n    }\n  }\n  for (const event of order.history) event.note ??= eventNotes.get(event.status)\n  order.updatedAt ??= order.history.at(-1)?.time\n  order.operator ??= order.history.at(-1)?.actor\n  return order\n}\nexport const workflow = [\n  { from: ['pending'], to: 'paid', code: 'orders:approve', zh: '确认收款', en: 'Approve' },\n  { from: ['paid'], to: 'shipped', code: 'orders:ship', zh: '发货', en: 'Ship' },\n  { from: ['shipped'], to: 'completed', code: 'orders:ship', zh: '完成', en: 'Complete' },\n  { from: ['paid','shipped'], to: 'refunded', code: 'orders:refund', zh: '退款', en: 'Refund' }\n]\nexport const orderNotePermissions = ['orders:create','orders:approve','orders:ship','orders:refund']\nexport const codes = [...Object.values(builtin), 'orders:create','orders:approve','orders:ship','orders:refund',\n  'departments:write','dicts:write','orders:export','users:manage','roles:manage','settings:manage']\nexport function basePermission(key: View) {\n  return Object.hasOwn(builtin, key) ? builtin[key as keyof typeof builtin] : ''\n}\nexport function validMenu(item: MenuEntry, menus: MenuEntry[]) {\n  return !!item.zh.trim() && !!item.en.trim() && Object.hasOwn(icons, item.icon)\n    && (basePermission(item.component) || templates.some(key => key === item.component))\n    && /^\\/[a-z0-9_-]+(?:\\/[a-z0-9_-]+)*$/.test(item.path)\n    && !['/login','/403','/404','/500',profileTab.path].includes(item.path)\n    && !menus.some(m => m.id !== item.id && m.path === item.path)\n    && /^[a-z][a-z0-9_.-]*(?::[a-z][a-z0-9_.-]*)+$/.test(item.permission)\n    && Number.isSafeInteger(item.sort) && item.sort >= 0\n}\nexport const validEmail = (email: string) => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)\nexport const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,9)\nexport const now = () => new Date().toISOString()\nexport const demoRoles = ['super_admin','ops_manager','finance_auditor','support_agent']\n\nfunction seedDepartments():Department[] {\n  const rows:[string,string|null,string,string,string,number][] = [\n    ['hq',null,'总部','Headquarters','Alex Chen',10],\n    ['rd','hq','研发中心','R&D Center','Eric Li',10],\n    ['frontend','rd','前端组','Frontend Team','Nina Hu',10],\n    ['backend','rd','后端组','Backend Team','Evan Zhou',20],\n    ['ops','hq','运营中心','Operations Center','Mia Lin',20],\n    ['growth','ops','增长组','Growth Team','Zoey Sun',10],\n    ['support','ops','客服组','Support Team','June Xu',20],\n    ['finance','hq','财务与风控部','Finance & Risk','Leo Wu',30]\n  ]\n  return rows.map(([id,parentId,name,nameEn,leader,sort]) =>\n    ({ id,parentId,name,nameEn,code:id.toUpperCase(),leader,sort,status:'enabled' }))\n}\nexport function defaultDepartment(role:string) {\n  switch (role) {\n    case 'ops_manager': return 'ops'\n    case 'finance_auditor': return 'finance'\n    case 'support_agent': return 'support'\n    default: return 'hq'\n  }\n}\n\ntype DictSeed = [string,string,string,[string,string,string,DictTone][]]\nconst dictionaries:DictSeed[] = [\n  ['order_status','订单状态','Order status',[\n    ['pending','待处理','Pending','warning'], ['paid','已支付','Paid','primary'],\n    ['shipped','已发货','Shipped','info'], ['completed','已完成','Completed','success'],\n    ['refunded','已退款','Refunded','danger']\n  ]],\n  ['order_channel','业务渠道','Order channel',[\n    ['web','官网','Web','primary'], ['app','移动端','App','success'],\n    ['store','门店','Retail','info'], ['partner','合作伙伴','Partner','warning']\n  ]],\n  ['user_status','用户状态','User status',[\n    ['active','正常','Active','success'], ['disabled','停用','Disabled','neutral']\n  ]],\n  ['role_level','角色等级','Role level',[\n    ['admin','管理员','Administrator','primary'], ['manager','经理','Manager','success'],\n    ['member','成员','Member','info']\n  ]]\n]\nexport const isBuiltinDict = (code:string) => dictionaries.some(([key]) => code === key)\nfunction seedDicts():DictType[] {\n  return dictionaries.map(([code,name,nameEn,rows]) => ({\n    id:code,code,name,nameEn,\n    items:rows.map(([value,label,labelEn,tone],i) =>\n      ({ id:code + ':' + value,value,label,labelEn,tone,sort:(i+1)*10,enabled:true }))\n  }))\n}\n\nexport function defaults() {\n  const roles: Role[] = [\n    { id:'super_admin', zh:'超级管理员', en:'Super Admin', permissions:[...codes] },\n    { id:'ops_manager', zh:'运营经理', en:'Ops Manager', permissions:codes.filter(c => !c.endsWith(':manage') && !c.endsWith(':write')) },\n    { id:'finance_auditor', zh:'财务审计', en:'Finance Auditor', permissions:['dashboard:view','orders:view','orders:refund','orders:export','audit:view'] },\n    { id:'support_agent', zh:'客服专员', en:'Support Agent', permissions:['dashboard:view','orders:view','orders:create','users:view','departments:read'] }\n  ]\n  const users: Account[] = roles.map(({ id }, i) => ({\n    id: String(i), role: id, departmentId:defaultDepartment(id), name: ['Alex Chen','Mia Lin','Leo Wu','June Xu'][i]!,\n    email: ['admin','ops','finance','support'][i] + '@example.com', active: true\n  }))\n  const entries: [keyof typeof builtin, string, string, string, keyof typeof icons][] = [\n    ['DashboardView','运营概览','Overview','/dashboard','Grid'],\n    ['OrdersView','订单管理','Orders','/orders','List'],\n    ['UsersView','用户管理','Users','/system/users','User'],\n    ['DepartmentsView','部门管理','Departments','/system/departments','OfficeBuilding'],\n    ['DictsView','数据字典','Dictionaries','/system/dicts','Collection'],\n    ['RolesView','角色权限','Roles','/system/roles','Key'],\n    ['MenusView','菜单与页面','Menus & pages','/system/menus','Menu'],\n    ['PageBuilderView','页面构建器','Page Builder','/system/page-builder','Edit'],\n    ['AuditView','审计日志','Audit logs','/system/audit','Document'],\n    ['SettingsView','系统设置','Settings','/system/settings','Setting']\n  ]\n  const menus: MenuEntry[] = entries.map(([component,zh,en,path,icon], i) => ({\n    id: component, component, path, zh, en, icon, permission: builtin[component],\n    sort: (i+1)*10, visible: true, keepAlive: component === 'OrdersView'\n  }))\n  return {\n    roles, users, menus, departments:seedDepartments(), dicts:seedDicts(), accountId: '0', locked:false, logs: [] as Audit[], orders: [] as Sale[],\n    ordersInitialized:false, pages: {} as Record<string, Ticket[]>,\n    pageSchemas:{} as Record<string,PageSchema>, pageRecords:{} as Record<string,PageRow[]>,\n    settings: { name: config.name, pageSize: config.pageSize, idle: 0, notifications: true, watermark: false }\n  }\n}\nexport type Workspace = ReturnType<typeof defaults>\n",
  'src/stores/admin.ts': String.raw`import { configurable, menuFor, metadata, pageError, validValue, type PageSchema, type PageRow } from '../builder/schema'
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { loadOperations, type Customer } from '../api/operations'
import config from '../template-config.json'
import { useNotifications } from './notifications'
import {
  defaultDepartment, dictTones, isBuiltinDict, type Department, type DictItem, type DictType,
  basePermission, defaults, normalize, now, orderEvent, orderNotePermissions, prepareDemoOrder, uid, validEmail, validMenu, workflow,
  type Account, type MenuEntry, type Role, type Sale, type Ticket, type View, type Workspace
} from '../domain'

const storageKey = 'ops:v3:' + location.pathname + ':' + config.name + ':' + config.mode
export const mock = config.mode === 'mock'

// 以集合缺失识别旧版本，空数组表示用户已主动清空。只迁移本次新增模块的内置权限。
function upgradeWorkspace(saved:Workspace) {
  const seed = defaults()
  const additions = new Set<string>()
  if (!saved.departments) {
    saved.departments = seed.departments
    additions.add('departments')
  }
  if (!saved.dicts) {
    saved.dicts = seed.dicts
    additions.add('dicts')
  }
  saved.pageSchemas ??= {}
  saved.pageRecords ??= {}
  saved.settings.watermark = saved.settings.watermark === true
  if (mock) {
    saved.ordersInitialized ??= saved.orders.length > 0
    saved.orders.forEach(prepareDemoOrder)
  }
  for (const account of saved.users) {
    if (saved.departments.some(d => d.id === account.departmentId)) continue
    const preferred = defaultDepartment(account.role)
    account.departmentId = (saved.departments.find(d => d.id === preferred) ?? saved.departments[0])?.id ?? ''
  }
  for (const role of saved.roles) {
    const original = seed.roles.find(r => r.id === role.id)
    for (const permission of original?.permissions ?? []) {
      if (additions.has(permission.split(':')[0]!) && !role.permissions.includes(permission))
        role.permissions.push(permission)
    }
  }
  const newMenus = seed.menus.filter(m => additions.has(m.permission.split(':')[0]!)
    && !saved.menus.some(old => old.id === m.id))
  if (!saved.menus.some(m => m.component === 'PageBuilderView')) {
    const builder = seed.menus.find(m => m.component === 'PageBuilderView')!
    if (saved.menus.some(m => m.id === builder.id)) builder.id = uid()
    // 不重排旧菜单，默认位于菜单管理和审计日志之间。
    builder.sort = (saved.menus.find(m => m.component === 'MenusView')?.sort ?? 70) + 1
    newMenus.push(builder)
  }
  // 旧菜单可能占用新增的系统路径，保留其 ID、授权及页面记录。
  const reserved = new Set(['/login','/403','/404','/profile','/500',...newMenus.map(m => m.path)])
  for (const item of saved.menus) {
    if (!reserved.has(item.path)) continue
    const base = '/custom' + item.path
    let suffix = 1
    item.path = base
    while (saved.menus.some(m => m !== item && m.path === item.path)) item.path = base + '-' + suffix++
  }
  saved.menus.push(...newMenus)
}

export const useAdmin = defineStore('admin', () => {
  const storageError = ref(false)
  function restore(): Workspace {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return defaults()
      const saved: Workspace = JSON.parse(raw)
      upgradeWorkspace(saved)
      saved.locked = saved.locked === true && !!saved.accountId
      if (!saved.menus.every(m => validMenu(m, saved.menus))
        || !saved.roles.every(r => Array.isArray(r.permissions)) || !saved.roles.some(r => r.id === 'super_admin')
        || !saved.users.some(u => u.id === '0' && u.active && u.role === 'super_admin')
        || !Array.isArray(saved.logs) || !Array.isArray(saved.orders) || !saved.pages || !saved.settings)
        throw new Error('无效的工作区快照')
      return saved
    } catch {
      storageError.value = true
      return defaults()
    }
  }
  const db = ref(restore())
  const session = ref(0)
  const customers = ref<Customer[]>([])
  const busy = ref(false)
  const error = ref('')
  const user = computed(() => db.value.users.find(u => u.id === db.value.accountId && u.active))
  const role = computed(() => db.value.roles.find(r => r.id === user.value?.role))
  const authenticated = computed(() => !!user.value && !!role.value)
  const can = (code: string) => !!role.value && (role.value.id === 'super_admin' || role.value.permissions.includes(code))
  const permitted = computed(() => [...db.value.menus].sort((a,b) => a.sort - b.sort)
    .filter(m => can(m.permission) && (!basePermission(m.component) || can(basePermission(m.component)))))
  const notifications = useNotifications(db,storageError,storageKey,permitted)
  const { pushNotification } = notifications
  const page = (key: View) => permitted.value.find(m => m.component === key)
  const home = computed(() => page('DashboardView')?.path ?? permitted.value[0]?.path ?? '/403')
  watch(db, value => {
    try {
      // 接口返回的订单和客户不写入本机存储。
      localStorage.setItem(storageKey, JSON.stringify(mock ? value : { ...value, orders: [] }))
    } catch { storageError.value = true }
  }, { deep:true, immediate:!storageError.value })

  function log(category: string, zh: string, en: string, target = '') {
    db.value.logs.unshift({ category, action:{ zh,en }, target, time:now(),
      actor:user.value?.name ?? '—', role:role.value?.id ?? '—' })
    db.value.logs.splice(500)
  }
  let request = 0
  async function load() {
    if (!authenticated.value) return
    const current = ++request
    error.value = ''
    busy.value = true
    try {
      const data = await loadOperations()
      if (current !== request) return
      customers.value = data.users
      // 删除最后一笔后空列表仍是有效快照，只有首次加载或重置时才填充示例。
      if (!mock) db.value.orders = data.orders.map(normalize)
      else if (!db.value.ordersInitialized) {
        db.value.orders = data.orders.map(row => prepareDemoOrder(normalize(row)))
        db.value.ordersInitialized = true
      }
    } catch (reason) {
      if (current === request) error.value = reason instanceof Error ? reason.message : '接口请求失败'
    } finally {
      if (current === request) busy.value = false
    }
  }
  const locked = computed(() => authenticated.value && db.value.locked)
  function lock() {
    if (authenticated.value) db.value.locked = true
  }
  function unlock(password:string) {
    if (!locked.value || password !== '123456') return false
    db.value.locked = false
    return true
  }
  function recordSession(account:Account) {
    const ua = navigator.userAgent
    const browser = /Edg/.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox'
      : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Web'
    const system = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android'
      : /Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
    const sessions = account.sessions ??= []
    sessions.unshift({ time:now(), device:[browser,system].filter(Boolean).join(' · ') })
    sessions.splice(8)
  }
  function signIn(id: string) {
    if (locked.value) return false
    const next = db.value.users.find(u => u.id === id && u.active)
    if (!next) return false
    if (user.value) log('auth','切换身份','Switch identity',next.name + ' · ' + next.role)
    else {
      db.value.accountId = id
      log('auth','登录','Sign in',next.email)
    }
    db.value.accountId = id
    recordSession(next)
    session.value++
    return true
  }
  function signOut(expired = false) {
    log('auth',expired ? '会话超时' : '退出登录',expired ? 'Session expired' : 'Sign out')
    db.value.locked = false
    db.value.accountId = ''
    session.value++
    request++
    busy.value = false
    customers.value = []
    if (!mock) db.value.orders = []
  }
  function login(email: string, password: string) {
    const match = db.value.users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.active)
    // 本地演示只检查格式，不接收或保存真实凭据。
    if (validEmail(email) && password.trim().length >= 6 && match) return signIn(match.id)
    log('auth','登录失败','Sign-in failed')
    return false
  }
  function saveProfile(input:{ name:string; email:string; title:string; bio:string }) {
    const account = user.value
    const email = input.email.trim(), name = input.name.trim()
    if (!account || locked.value || !name || !validEmail(email)
      || db.value.users.some(u => u.id !== account.id && u.email.toLowerCase() === email.toLowerCase())) return false
    // 自助编辑只接受个人资料字段，不能借此调整账号权限、状态或登录记录。
    Object.assign(account,{ name,email,title:input.title.trim(),bio:input.bio.trim() })
    log('users','更新个人资料','Update profile',account.id)
    return true
  }
  function saveUser(input: Account) {
    const target = db.value.users.find(u => u.id === input.id)
    if (!can('users:manage') || !input.name.trim() || !validEmail(input.email)
      || db.value.users.some(u => u.id !== input.id && u.email.toLowerCase() === input.email.toLowerCase())
      || !db.value.roles.some(r => r.id === input.role)
      || !db.value.departments.some(d => d.id === input.departmentId &&
        (d.status === 'enabled' || target?.departmentId === d.id))
      || (target?.id === '0' && (!input.active || input.role !== 'super_admin'))
      || (role.value?.id !== 'super_admin' && [target?.role,input.role].includes('super_admin'))) return false
    const verb = !target ? ['创建用户','Create user'] : target.active !== input.active
      ? input.active ? ['启用账户','Enable account'] : ['停用账户','Disable account'] : ['编辑用户','Edit user']
    log('users',verb[0]!,verb[1]!,input.email + ' · ' + input.role)
    const { name,email,role:roleId,active,departmentId } = input
    const fields = { name,email,role:roleId,active,departmentId }
    if (target) Object.assign(target,fields)
    else db.value.users.push({ ...fields,id:uid() })
    pushNotification(verb[0] + ' · ' + name,verb[1] + ' · ' + name,page('UsersView')?.id)
    if (target && target.id === db.value.accountId && !target.active) signOut()
    return true
  }
  function setUsersActive(ids:string[],active:boolean) {
    if (locked.value || !can('users:manage')) return false
    const selected = new Set(ids)
    // 只修改当前工作区的状态字段，排除本人、内置管理员及无权管理的其他超级管理员。
    const targets = db.value.users.filter(u => selected.has(u.id) && u.active !== active
      && u.id !== '0' && u.id !== db.value.accountId
      && (u.role !== 'super_admin' || role.value?.id === 'super_admin'))
    if (targets.length) {
      const zh = active ? '批量启用' : '批量停用'
      const en = active ? 'Enable accounts' : 'Disable accounts'
      for (const target of targets) target.active = active
      log('users',zh,en,targets.map(u => u.id).join(', '))
      pushNotification(zh + ' · ' + targets.length,en + ' · ' + targets.length,page('UsersView')?.id)
    }
    return targets.length
  }
  function recordChange(module:'departments'|'dicts', zh:string, en:string, name:string, nameEn:string) {
    log(module,zh,en,name)
    pushNotification(zh + ' · ' + name,en + ' · ' + nameEn,
      page(module === 'departments' ? 'DepartmentsView' : 'DictsView')?.id)
  }
  function saveDepartment(input:Department) {
    const list = db.value.departments
    const target = list.find(d => d.id === input.id)
    const { id,parentId,name,nameEn,leader,code,sort,status } = input
    if (!can('departments:write') || (id && !target) || !name.trim() || !nameEn.trim() || !leader.trim()
      || !code.trim() || list.some(d => d.id !== id && d.code.toLowerCase() === code.trim().toLowerCase())
      || !Number.isSafeInteger(sort) || sort < 0 || !['enabled','disabled'].includes(status)) return false
    // 从新父级沿祖先链回溯，拒绝不存在的父级、自引用和把节点移到自身下方。
    const parents = new Map(list.map(d => [d.id,d.parentId]))
    const visited = new Set([id])
    let parent = parentId
    while (parent !== null) {
      if (!parents.has(parent) || visited.has(parent)) return false
      visited.add(parent)
      parent = parents.get(parent)!
    }
    const verb = !target ? ['创建部门','Create department'] : target.status === status
      ? ['编辑部门','Edit department'] : status === 'enabled'
        ? ['启用部门','Enable department'] : ['停用部门','Disable department']
    const fields = { parentId,name:name.trim(),nameEn:nameEn.trim(),code:code.trim(),leader:leader.trim(),sort,status }
    if (target) Object.assign(target,fields)
    else list.push({ ...fields,id:uid() })
    recordChange('departments',verb[0]!,verb[1]!,name,nameEn)
    return true
  }
  function deleteDepartment(id:string) {
    const target = db.value.departments.find(d => d.id === id)
    if (!can('departments:write') || !target) return 'denied'
    if (db.value.departments.some(d => d.parentId === id)) return 'children'
    if (db.value.users.some(u => u.departmentId === id)) return 'users'
    db.value.departments = db.value.departments.filter(d => d.id !== id)
    recordChange('departments','删除部门','Delete department',target.name,target.nameEn)
    return 'deleted'
  }
  function saveDictType(input:Omit<DictType,'items'>) {
    const { id,code,name,nameEn } = input
    const list = db.value.dicts
    const target = list.find(d => d.id === id)
    if (!can('dicts:write') || (id && !target) || !name.trim() || !nameEn.trim()
      || !/^[a-z][a-z0-9_]*$/.test(code) || list.some(d => d.id !== id && d.code === code)
      || (target && isBuiltinDict(target.code) && target.code !== code)) return false
    const fields = { name:name.trim(),nameEn:nameEn.trim(),code }
    if (target) Object.assign(target,fields)
    else list.push({ ...fields,id:uid(),items:[] })
    recordChange('dicts',target ? '编辑字典' : '创建字典',target ? 'Edit dictionary' : 'Create dictionary',name,nameEn)
    return true
  }
  function deleteDictType(id:string) {
    const target = db.value.dicts.find(d => d.id === id)
    if (!can('dicts:write') || !target) return false
    db.value.dicts = db.value.dicts.filter(d => d.id !== id)
    recordChange('dicts','删除字典','Delete dictionary',target.name,target.nameEn)
    return true
  }
  function saveDictItem(typeId:string,input:DictItem) {
    const type = db.value.dicts.find(d => d.id === typeId)
    if (!can('dicts:write') || !type) return false
    const target = type.items.find(item => item.id === input.id)
    const { id,value,label,labelEn,tone,sort,enabled } = input
    // 内置值与业务记录绑定，修改文案和色调不应重写订单状态或历史记录。
    if ((id && !target) || !value.trim() || !label.trim() || !labelEn.trim() || !dictTones.includes(tone)
      || !Number.isSafeInteger(sort) || sort < 0 || typeof enabled !== 'boolean'
      || type.items.some(item => item.id !== id && item.value === value.trim())
      || (target && isBuiltinDict(type.code) && target.value !== value)) return false
    const verb = !target ? ['新增字典项','Add item'] : target.enabled === enabled
      ? ['编辑字典项','Edit item'] : enabled ? ['启用字典项','Enable item'] : ['停用字典项','Disable item']
    const fields = { value:value.trim(),label:label.trim(),labelEn:labelEn.trim(),tone,sort,enabled }
    if (target) Object.assign(target,fields)
    else type.items.push({ ...fields,id:uid() })
    recordChange('dicts',verb[0]!,verb[1]!,type.name + ' · ' + label,type.nameEn + ' · ' + labelEn)
    return true
  }
  function deleteDictItem(typeId:string,id:string) {
    const type = db.value.dicts.find(d => d.id === typeId)
    const target = type?.items.find(item => item.id === id)
    if (!can('dicts:write') || !type || !target) return false
    type.items = type.items.filter(item => item.id !== id)
    recordChange('dicts','删除字典项','Delete item',type.name + ' · ' + target.label,type.nameEn + ' · ' + target.labelEn)
    return true
  }
  function saveRole(input: Role, creating: boolean) {
    const target = db.value.roles.find(r => r.id === input.id)
    if (!can('roles:manage') || input.id === 'super_admin' || !!target === creating
      || !/^[a-z][a-z0-9_-]*$/.test(input.id) || !input.zh.trim() || !input.en.trim()) return false
    log('roles',creating ? '创建角色' : '修改权限',creating ? 'Create role' : 'Edit permissions',
      input.id + ' · ' + input.permissions.join(', '))
    const copy = { ...input,permissions:[...input.permissions] }
    if (target) Object.assign(target,copy)
    else db.value.roles.push(copy)
    pushNotification((creating ? '创建角色' : '修改权限') + ' · ' + input.zh,
      (creating ? 'Create role' : 'Edit permissions') + ' · ' + input.en,page('RolesView')?.id)
    return true
  }
  function deleteRole(id: string) {
    if (!can('roles:manage') || id === 'super_admin' || db.value.users.some(u => u.role === id)) return
    const target = db.value.roles.find(r => r.id === id)
    if (!target) return
    db.value.roles = db.value.roles.filter(r => r.id !== id)
    log('roles','删除角色','Delete role',id)
    pushNotification('删除角色 · ' + target.zh,'Delete role · ' + target.en,page('RolesView')?.id)
  }
  // 草稿只在当前会话交接，发布前不修改菜单、权限或已有记录。
  const builderRequest = ref<{ schema:PageSchema; id:string }>()
  watch(session,() => { builderRequest.value = undefined })
  function importPage(schema:PageSchema,id='') {
    if (can('menus:manage') && !locked.value) builderRequest.value = { schema:JSON.parse(JSON.stringify(schema)),id }
  }
  function publishPage(schema:PageSchema,id='') {
    const { menus,pageSchemas,pageRecords } = db.value
    const current = menus.find(m => m.id === id)
    if (locked.value || !can('menus:manage') || (id && (!current || !configurable(current)))
      || pageError(schema,menus,db.value.dicts,id,zh => zh)) return
    const entry = menuFor(schema,menus,id || uid())
    if (current) Object.assign(current,entry)
    else menus.push(entry)
    pageSchemas[entry.id] = JSON.parse(JSON.stringify(schema))
    pageRecords[entry.id] ??= []
    log('menus','发布页面','Publish page',entry.path)
    return entry
  }
  function writePageRow(id:string,row:PageRow,remove=false) {
    const entry = permitted.value.find(m => m.id === id)
    const schema = db.value.pageSchemas[id]
    if (locked.value || !entry || !configurable(entry) || !schema) return false
    const rows = db.value.pageRecords[id] ??= []
    const old = rows.find(r => r.id === row.id)
    if ((row.id && !old) || (schema.type === 'form' && (row.id || remove))) return false
    if (remove) {
      if (!old) return false
      rows.splice(rows.indexOf(old),1)
      log('pages','删除记录','Delete record',entry.path + ' · ' + row.id)
      return true
    }
    if (!schema.fields.every(f => validValue(f,row.values[f.key],db.value.dicts,old?.values[f.key]))) return false
    // 移除或更名的字段留在旧记录中，恢复原标识仍可读取。
    const values = Object.fromEntries(schema.fields.map(f => [f.key,row.values[f.key] ?? '']))
    if (old) Object.assign(old.values,values)
    else rows.unshift({ id:uid(),values })
    log('pages','保存记录','Save record',entry.path)
    return true
  }
  function saveMenu(input: MenuEntry) {
    if (!can('menus:manage') || !validMenu(input,db.value.menus)
      || (input.id === 'MenusView' && input.component !== 'MenusView')) return false
    const entry = db.value.menus.find(m => m.id === input.id)
    if ((entry?.component === 'PageBuilderView' || input.component === 'PageBuilderView')
      && (entry?.component !== input.component || entry.path !== input.path || entry.permission !== input.permission)) return false
    const schema = db.value.pageSchemas[input.id]
    if (schema && input.component !== entry?.component) return false
    if (schema) Object.assign(schema,metadata(input))
    if (entry) Object.assign(entry,input)
    else db.value.menus.push({ ...input,id:uid() })
    log('menus',entry ? '更新菜单' : '创建菜单',entry ? 'Update menu' : 'Create menu',
      [input.path,input.component,input.permission,input.sort,input.visible,input.keepAlive].join(' · '))
    return true
  }
  function moveMenu(id: string, delta: number) {
    const list = [...db.value.menus].sort((a,b) => a.sort-b.sort)
    const i = list.findIndex(m => m.id === id)
    if (!can('menus:manage') || i < 0 || !list[i+delta]) return
    const entry = list.splice(i,1)[0]!
    list.splice(i+delta,0,entry)
    list.forEach((m,index) => { m.sort = (index+1)*10 })
    log('menus','调整顺序','Reorder',entry.path + ' → ' + (i+delta+1))
  }
  function deleteMenu(entry: MenuEntry) {
    if (entry.id === 'MenusView' || db.value.menus.some(m => m.id === entry.id && m.component === 'PageBuilderView') || !can('menus:manage')) return
    db.value.menus = db.value.menus.filter(m => m.id !== entry.id)
    delete db.value.pages[entry.id]
    delete db.value.pageSchemas[entry.id]
    delete db.value.pageRecords[entry.id]
    log('menus','删除页面','Delete page',entry.path)
  }
  function addOrder(customer: string, amount: number, channel: string) {
    if (!mock || !can('orders:create') || !customer.trim() || !Number.isFinite(amount) || amount < .01
      || !db.value.dicts.find(type => type.code === 'order_channel')?.items.some(i => i.enabled && i.value === channel)) return false
    const id = 'ORD-' + uid().toUpperCase()
    const sale = normalize({ id,customer,amount,channel,status:'pending',createdAt:now() })
    sale.history[0]!.actor = user.value!.name
    db.value.orders.unshift(prepareDemoOrder(sale))
    log('orders','创建订单','Create order',id + ' · ¥' + amount)
    pushNotification('已创建订单 · ' + id,'Order created · ' + id,page('OrdersView')?.id)
    return true
  }
  function saveOrderNote(row:Sale,note:string) {
    if (!mock || locked.value || !db.value.orders.includes(row) || note.length > 500 ||
      !orderNotePermissions.some(can)) return false
    row.note = note
    row.updatedAt = now()
    row.operator = user.value!.name
    log('orders','更新内部备注','Update internal note',row.id)
    return true
  }
  function deleteOrders(rows:Sale[]) {
    if (!mock || locked.value || !can('orders:approve') || !rows.length) return false
    const selected = new Set(rows)
    const remaining = db.value.orders.filter(o => !selected.has(o))
    if (db.value.orders.length - remaining.length !== rows.length) return false
    db.value.orders = remaining
    log('orders','批量删除订单','Delete orders',rows.map(o => o.id).join(', '))
    pushNotification('已删除订单 · ' + rows.length,'Orders deleted · ' + rows.length,page('OrdersView')?.id)
    return true
  }
  function transition(rows: Sale[], to: string) {
    const step = workflow.find(s => s.to === to)
    if (!mock || locked.value || !step || !can(step.code) || !rows.length || new Set(rows).size !== rows.length ||
      !rows.every(o => db.value.orders.includes(o) && step.from.includes(o.status))) return false
    for (const row of rows) {
      row.status = to
      row.updatedAt = now()
      row.operator = user.value!.name
      row.history.push(orderEvent(to,row.operator,row.updatedAt))
      log('orders',step.zh,step.en,row.id)
    }
    const target = rows.length === 1 ? rows[0]!.id : rows.length
    pushNotification(step.zh + ' · ' + target,step.en + ' · ' + target,page('OrdersView')?.id)
    return true
  }
  function saveTicket(id: string, ticket: Ticket) {
    const entry = permitted.value.find(m => m.id === id)
    if (!entry || !ticket.title.trim()) return
    const rows = db.value.pages[id] ??= []
    const old = rows.find(t => t.id === ticket.id)
    if (entry.component === 'ConfigurableNoticePage') {
      if (!can('menus:manage') || old) return
      rows.unshift({ ...ticket,id:uid(),readers:[] })
      log('pages','发布公告','Post notice',entry.path)
      pushNotification('新公告 · ' + ticket.title,'New announcement · ' + ticket.title,id,'announcement')
      return
    }
    if (old) Object.assign(old,ticket)
    else rows.unshift({ ...ticket,id:uid() })
    log('pages','保存记录','Save record',entry.path + ' · ' + ticket.title)
  }
  function acknowledge(id: string, ticketId: string) {
    const entry = permitted.value.find(m => m.id === id && m.component === 'ConfigurableNoticePage')
    const ticket = db.value.pages[id]?.find(t => t.id === ticketId)
    if (!entry || !ticket || !user.value) return
    const readers = ticket.readers ??= []
    if (readers.includes(user.value.id)) return
    readers.push(user.value.id)
    log('pages','确认已读','Acknowledge notice',entry.path + ' · ' + ticketId)
  }
  function saveSettings(input: Workspace['settings']) {
    if (!can('settings:manage') || !input.name.trim() || !Number.isInteger(input.pageSize)
      || input.pageSize < 1 || input.pageSize > 100 || !Number.isInteger(input.idle) || input.idle < 0) return false
    db.value.settings = { ...input }
    log('settings','更新工作区','Update workspace',input.name + ' · ' + input.pageSize + ' · ' + input.idle + ' min · ' + input.notifications)
    return true
  }
  function resetDemoData() {
    if (role.value?.id !== 'super_admin') return
    const actor = user.value?.name
    db.value = defaults()
    session.value++
    storageError.value = false
    notifications.resetNotifications()
    recordSession(db.value.users[0]!)
    log('settings','重置演示数据','Reset demo data',actor)
    void load()
  }
  if (user.value && !user.value.sessions?.length) recordSession(user.value)
  if (authenticated.value && !db.value.logs.length) log('auth','工作区已就绪','Workspace ready')
  return { db, session, user, role, authenticated, can, permitted, page, home, log, storageError, busy, error, customers,
    builderRequest, importPage, publishPage, writePageRow,
    ...notifications, locked, lock, unlock, saveProfile,
    load, signIn, login, signOut, saveUser, saveRole, deleteRole, saveMenu, moveMenu, deleteMenu, addOrder,
    saveDepartment, deleteDepartment, saveDictType, deleteDictType, saveDictItem, deleteDictItem,
    transition, saveOrderNote, deleteOrders, setUsersActive, saveSettings, resetDemoData, saveTicket, acknowledge }
})
`,
  'src/composables/usePermission.ts': String.raw`import { watchEffect, type ObjectDirective } from 'vue'
import { useAdmin } from '../stores/admin'

export function usePermission() {
  const { can } = useAdmin()
  return { can, canAny: (codes: readonly string[]) => codes.some(can) }
}

// 权限变化可能不触发宿主组件渲染，单独监听并在元素卸载时释放。
const listeners = new WeakMap<HTMLElement, () => void>()
function bind(el: HTMLElement, code: string | string[] | undefined) {
  listeners.get(el)?.()
  if (code === undefined) { el.removeAttribute('hidden'); return }
  const { can,canAny } = usePermission()
  listeners.set(el, watchEffect(() => el.toggleAttribute('hidden', !(Array.isArray(code) ? canAny(code) : can(code)))))
}
export const permission: ObjectDirective<HTMLElement,string | string[] | undefined> = {
  mounted: (el,b) => bind(el,b.value),
  updated(el,b) { if (b.oldValue !== b.value) bind(el,b.value) },
  unmounted(el) { listeners.get(el)?.(); listeners.delete(el) }
}
`,
  'src/composables/useLabels.ts': String.raw`import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAdmin } from '../stores/admin'
import type { Label } from '../domain'
import { useAppearance } from './useAppearance'

export function useLabels() {
  const admin = useAdmin()
  const { tr,en,state } = useAppearance()
  const title = (item?: Label) => item ? tr(item.zh,item.en) : '—'
  const workspace = computed(() => admin.db.settings.name === '运营工作台' ? tr('运营工作台','Operations') : admin.db.settings.name)
  const roleName = (id?: string) => title(admin.db.roles.find(r => r.id === id))
  const date = (time?: string) => time ? new Date(time).toLocaleString(en.value ? 'en-US' : 'zh-CN',{ dateStyle:'short',timeStyle:'medium' }) : '—'
  const money = (value: number) => '¥' + value.toLocaleString(en.value ? 'en-US' : 'zh-CN',{ maximumFractionDigits:2 })
  const labels = computed<Record<string,string>>(() => ({
    pending:tr('待处理','Pending'), paid:tr('已支付','Paid'), shipped:tr('已发货','Shipped'),
    completed:tr('已完成','Completed'), refunded:tr('已退款','Refunded'),
    web:tr('官网','Web'), app:tr('移动端','App'), store:tr('门店','Retail'), partner:tr('合作伙伴','Partner'),
    unknown:tr('未标注','Unknown'), auth:tr('身份','Identity'), settings:tr('设置','Settings'),
    orders:tr('订单','Orders'), users:tr('用户','Users'), roles:tr('角色','Roles'), menus:tr('菜单','Menus'),
    departments:tr('部门','Departments'),dicts:tr('数据字典','Dictionaries'),
    pages:tr('页面','Pages'), audit:tr('审计','Audit'), dashboard:tr('概览','Overview'),
    '接口数据格式无效':tr('接口数据格式无效','Invalid response'), '接口地址无效':tr('接口地址无效','Invalid API URL')
  }))
  function label(key: string) { return Object.hasOwn(labels.value,key) ? labels.value[key]! : key }
  function options(keys: string[], all: string): [string,string][] {
    return [['',all], ...[...new Set(keys)].map((k): [string,string] => [k,label(k)])]
  }
  function notify(success = true) {
    if (!success) ElMessage.error(tr('操作失败，请检查输入、权限或当前状态','Check the input, permissions or status'))
    else if (admin.db.settings.notifications) ElMessage.success(tr('操作成功','Done'))
    return success
  }
  return { tr,en,state,workspace,title,label,options,money,date,roleName,notify }
}
`,
  'src/main.ts': String.raw`import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import './style.css'
import App from './App.vue'
import { registerDirectives } from './directives'
import { permission } from './composables/usePermission'
import { createAdminRouter } from './router'

const app = createApp(App)
app.use(createPinia())
app.use(ElementPlus)
app.directive('permission', permission)
registerDirectives(app)
app.use(createAdminRouter())
app.mount('#app')
`,
  'src/router/index.ts': String.raw`import { watch } from 'vue'
import { createRouter, createWebHashHistory, START_LOCATION } from 'vue-router'
import { useAdmin } from '../stores/admin'
import { profileTab, type View } from '../domain'
import AdminLayout from '../layouts/AdminLayout.vue'
import ErrorPage from '../views/NotFoundView.vue'

const views = {
  DashboardView: () => import('../views/DashboardView.vue'),
  OrdersView: () => import('../views/OrdersView.vue'),
  UsersView: () => import('../views/UsersView.vue'),
  DepartmentsView: () => import('../views/DepartmentsView.vue'),
  DictsView: () => import('../views/DictsView.vue'),
  RolesView: () => import('../views/RolesView.vue'),
  MenusView: () => import('../views/MenusView.vue'),
  PageBuilderView: () => import('../views/PageBuilderView.vue'),
  AuditView: () => import('../views/AuditView.vue'),
  SettingsView: () => import('../views/SettingsView.vue'),
  ConfigurableKpiPage: () => import('../views/ConfigurableKpiPage.vue'),
  ConfigurableTablePage: () => import('../views/ConfigurableTablePage.vue'),
  ConfigurableFormPage: () => import('../views/ConfigurableFormPage.vue'),
  ConfigurableNoticePage: () => import('../views/ConfigurableNoticePage.vue')
} satisfies Record<View, () => Promise<unknown>>

export function createAdminRouter() {
  const admin = useAdmin()
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path:'/login', component:() => import('../views/LoginView.vue') },
      { path:'/', name:'AdminLayout', component:AdminLayout, children:[
        { path:profileTab.path, name:'ProfileView', component:() => import('../views/ProfileView.vue') },
        { path:'/403', component:() => import('../views/ForbiddenView.vue') },
        { path:'/404', component:ErrorPage },
        { path:'/500', component:() => import('../views/ServerErrorView.vue') }
      ] },
      { path:'/:pathMatch(.*)*', name:'missing', component:ErrorPage }
    ],
    scrollBehavior: () => ({ top:0 })
  })
  const removers: (() => void)[] = []
  function syncDynamicRoutes() {
    removers.splice(0).forEach(remove => remove())
    for (const item of admin.permitted) {
      removers.push(router.addRoute('AdminLayout', {
        path:item.path, name:'page:' + item.id, component:views[item.component],
        props:{ pageId:item.id }, meta:{ id:item.id, permission:item.permission }
      }))
    }
  }
  router.beforeEach(to => {
    if (!admin.authenticated) return to.path === '/login' || '/login'
    if (to.path === '/' || to.path === '/login') return admin.home
    if (['/403','/404','/500',profileTab.path].includes(to.path)) return true
    const entry = admin.db.menus.find(m => m.path === to.path)
    if (!entry) return { path:'/404',query:{ from:to.path } }
    if (!admin.can(entry.permission) || !admin.permitted.some(m => m.id === entry.id))
      return { path:'/403',query:{ from:to.path } }
    if (to.meta.id !== entry.id) return to.fullPath
    return true
  })
  // 菜单隐藏只影响导航，权限变化才会撤销路由。重新解析当前地址，避免保留旧组件。
  watch(() => JSON.stringify([admin.session,admin.authenticated,admin.permitted.map(m =>
    [m.id,m.path,m.component,m.permission])]), () => {
    syncDynamicRoutes()
    const current = router.currentRoute.value
    if (current === START_LOCATION) return
    const renamed = admin.permitted.find(m => m.id === current.meta.id)
    const destination = !admin.authenticated ? '/login'
      : current.path === '/login' || current.path === '/403' ? admin.home
      : renamed?.path && renamed.path !== current.path ? renamed.path : current.fullPath
    void router.replace(destination)
  }, { immediate:true })
  return router
}
`,
  'src/composables/useNavEdge.ts': String.raw`import { ref } from 'vue'
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'

const key = ['ops:nav-edge',location.pathname,config.name,config.mode].join(':')
const inset = 12

export function useNavEdge(toggle:() => void) {
  const admin = useAdmin()
  const ratio = ref(.06)
  try {
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      const saved = Number(raw)
      if (raw.trim() && saved >= 0 && saved <= 1) ratio.value = saved
      else admin.storageError = true
    }
  } catch { admin.storageError = true }

  const dragging = ref(false)
  let start: { id:number; x:number; y:number; ratio:number } | undefined
  let moved = false
  function down(event:PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || start) return
    const button = event.currentTarget as HTMLElement
    button.setPointerCapture(event.pointerId)
    start = { id:event.pointerId, x:event.clientX, y:event.clientY, ratio:ratio.value }
    moved = false
  }
  function move(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    const dy = event.clientY - start.y
    if (!moved && Math.hypot(event.clientX - start.x,dy) <= 4) return
    moved = true
    dragging.value = true
    const button = event.currentTarget as HTMLElement
    const travel = (button.offsetParent?.clientHeight ?? 0) - button.offsetHeight - 2 * inset
    if (travel > 0) ratio.value = Math.min(1,Math.max(0,start.ratio + dy / travel))
  }
  function up(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    move(event)
    start = undefined
    dragging.value = false
    if (!moved) return
    try { localStorage.setItem(key,String(ratio.value)) }
    catch { admin.storageError = true }
  }
  function cancel(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    ratio.value = start.ratio
    start = undefined
    dragging.value = false
    moved = true
  }
  function click(event:MouseEvent) {
    // 捕获指针后，拖动结束也可能产生 click。键盘和辅助技术激活的 detail 为 0。
    if (!moved || event.detail === 0) toggle()
  }
  return { ratio, inset, dragging, down, move, up, cancel, click }
}
`,
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { Lock, Menu } from '@element-plus/icons-vue'
import enLocale from 'element-plus/es/locale/lang/en'
import zhLocale from 'element-plus/es/locale/lang/zh-cn'
import CommandPalette from './components/CommandPalette.vue'
import AiAssistant from './components/AiAssistant.vue'
import NotificationCenter from './components/NotificationCenter.vue'
import PageWatermark from './components/PageWatermark.vue'
import LockScreen from './components/LockScreen.vue'
import AppearanceButton from './components/AppearanceButton.vue'
import IdentityMenu from './components/IdentityMenu.vue'
import { useNavEdge } from './composables/useNavEdge'
import { useAppearanceRuntime } from './composables/useAppearance'
import { useLabels } from './composables/useLabels'
import { mock, useAdmin } from './stores/admin'
import { icons, profileTab } from './domain'

useAppearanceRuntime()
const admin = useAdmin()
const route = useRoute()
const { tr,en,state,title,workspace } = useLabels()
const mobile = ref(false)
const rail = computed(() => state.value.layout === 'rail')
const edge = useNavEdge(() => { state.value.layout = rail.value ? 'sidebar' : 'rail' })
const nav = computed(() => admin.permitted.filter(m => m.visible)
  .map((m,index,items) => {
    const system = m.path.startsWith('/system/')
    const separator = index > 0 && items[index-1].path.startsWith('/system/') !== system
    return { path:m.path, title:title(m), icon:icons[m.icon],system,separator }
  }))
const current = computed(() => admin.permitted.find(m => m.path === route.path))
const heading = computed(() => current.value ? title(current.value)
  : route.path === profileTab.path ? title(profileTab)
  : route.path === '/login' ? tr('登录','Sign in') : route.path.slice(1))
watchEffect(() => { document.title = heading.value + ' · ' + workspace.value })
watch(() => route.fullPath, () => { mobile.value = false })
watch(() => admin.authenticated, active => { if (active) void admin.load() }, { immediate:true })
watchEffect(cleanup => {
  const minutes = admin.db.settings.idle
  if (!admin.authenticated || !minutes) return
  let timer: number
  function reset() {
    clearTimeout(timer)
    timer = window.setTimeout(() => admin.signOut(true), minutes * 60000)
  }
  reset()
  window.addEventListener('pointerdown',reset)
  window.addEventListener('keydown',reset)
  cleanup(() => {
    clearTimeout(timer)
    window.removeEventListener('pointerdown',reset)
    window.removeEventListener('keydown',reset)
  })
})
</script>
<template>
  <el-config-provider :locale="en ? enLocale : zhLocale">
    <div :class="admin.authenticated ? 'operations' : 'signed-out'">
      <header class="ops-header">
        <router-link class="ops-brand" to="/" :aria-label="workspace">
          <svg class="ops-mark" viewBox="0 0 36 36" aria-hidden="true" fill="currentColor">
            <path d="M2 27 12 7h8L10 27zM14 27l9-18 4 8-5 10z"/><path d="m25 27 4-8 4 8z"/>
          </svg>
          <span class="brand-title">{{ workspace }}</span>
        </router-link>
        <nav v-if="admin.authenticated && state.layout === 'topnav'" class="ops-navigation" :aria-label="tr('主导航','Main navigation')">
          <router-link v-for="item in nav" :key="item.path" class="nav-entry" :to="item.path">{{ item.title }}</router-link>
        </nav>
        <div v-else-if="admin.authenticated" class="crumbs">
          {{ route.path.startsWith('/system/') ? tr('系统管理','System') : tr('工作空间','Workspace') }}
          <span class="separator">/</span> {{ heading }}
        </div>
        <span class="environment"><i class="live-indicator"></i>{{ mock ? tr('演示环境','Demo') : tr('实时只读','Live · read only') }}</span>
        <CommandPalette v-if="admin.authenticated" :key="'commands:' + admin.session" />
        <AiAssistant v-if="admin.authenticated" :key="'ai:' + admin.session" />
        <NotificationCenter v-if="admin.authenticated" :key="'inbox:' + admin.session" />
        <el-button v-if="admin.authenticated" class="icon-btn header-tool" :icon="Lock"
          :aria-label="tr('锁屏','Lock Screen')" :data-hint="tr('锁屏','Lock Screen')" @click="admin.lock" />
        <AppearanceButton />
        <IdentityMenu v-if="admin.authenticated" />
        <el-button v-if="admin.authenticated" class="mobile-nav" :icon="Menu" :aria-expanded="mobile" aria-controls="nav-dialog"
          :aria-label="tr('打开导航','Open navigation')" @click="mobile = true" />
      </header>
      <nav class="ops-navigation" v-if="admin.authenticated && state.layout !== 'topnav'" :aria-label="tr('主导航','Main navigation')">
        <el-button class="nav-edge-toggle" circle :class="{ dragging:edge.dragging.value }"
          :style="{ '--edge-ratio':edge.ratio.value, '--edge-inset':edge.inset + 'px' }"
          @pointerdown="edge.down" @pointermove="edge.move" @pointerup="edge.up"
          @pointercancel="edge.cancel" @lostpointercapture="edge.cancel" @click="edge.click"
          :aria-label="rail ? tr('展开导航','Expand navigation') : tr('折叠导航','Collapse navigation')"
          :aria-expanded="!rail">
          <svg class="nav-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </el-button>
        <span v-if="!rail" class="nav-caption">{{ nav[0]?.system ? tr('系统管理','System') : tr('工作空间', 'Workspace') }}</span>
        <div class="nav-list">
          <!-- 将提示传送到滚动区外，保留链接原生的 Enter 跳转。 -->
          <template v-for="item in nav" :key="item.path">
            <span v-if="!rail && item.separator" class="nav-caption">{{ item.system ? tr('系统管理','System') : tr('工作空间','Workspace') }}</span>
            <el-tooltip :content="item.title" :disabled="!rail"
              :trigger="['hover','focus']" :trigger-keys="[]" placement="right" :offset="32" :show-after="80">
              <router-link class="nav-entry" :to="item.path" :aria-label="item.title">
                <el-icon class="nav-icon" :size="19"><component :is="item.icon" /></el-icon>
                <span class="nav-title">{{ item.title }}</span>
              </router-link>
            </el-tooltip>
          </template>
        </div>
      </nav>
      <el-drawer v-model="mobile" :title="workspace" size="min(20rem,90%)" append-to-body>
        <nav id="nav-dialog">
          <router-link v-for="item in nav" :key="item.path" class="nav-entry" :to="item.path" @click="mobile = false">
            <el-icon :size="19"><component :is="item.icon" /></el-icon>{{ item.title }}
          </router-link>
        </nav>
      </el-drawer>
      <main class="ops-main">
        <el-alert v-if="admin.storageError" type="warning" :closable="false"
          :title="tr('无法恢复或保存本地数据，请检查浏览器存储','Could not restore or save data. Check browser storage.')" />
        <router-view :key="admin.session" />
      </main>
      <el-backtop :right="16" :bottom="20" :aria-label="tr('回到顶部','Back to top')" />
    </div>
    <PageWatermark v-if="admin.authenticated && admin.db.settings.watermark" />
    <LockScreen />
  </el-config-provider>
</template>
`,
  'src/components/IdentityMenu.vue': String.raw`<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ArrowDown, Lock, User } from '@element-plus/icons-vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const admin = useAdmin()
const router = useRouter()
const { title,tr,roleName } = useLabels()
function choose(id: string) {
  if (id === 'logout') admin.signOut()
  else if (id === 'profile') void router.push('/profile')
  else if (id === 'lock') admin.lock()
  else admin.signIn(id)
}
</script>
<template>
  <div class="top-identity">
    <el-dropdown trigger="click" :max-height="360" @command="choose">
      <button class="identity" :aria-label="tr('切换身份','Switch identity') + ' · ' + title(admin.role)">
        <span class="ops-avatar">{{ admin.user?.name.slice(0,2).toUpperCase() }}</span>
        <span class="nav-title">{{ title(admin.role) }}</span>
        <el-icon><ArrowDown /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="profile" :icon="User">{{ tr('个人中心','Profile') }}</el-dropdown-item>
          <el-dropdown-item command="lock" :icon="Lock">{{ tr('锁屏','Lock Screen') }}</el-dropdown-item>
          <el-dropdown-item v-for="(u,i) in admin.db.users" :divided="i === 0" :key="u.id" :command="u.id" :disabled="!u.active || u.id === admin.user?.id">
            {{ roleName(u.role) }} · {{ u.name }}
          </el-dropdown-item>
          <el-dropdown-item divided command="logout">{{ tr('退出登录','Sign out') }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>
`,
  'src/views/LoginView.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { demoRoles, validEmail } from '../domain'
const admin = useAdmin()
const { tr,roleName } = useLabels()
const email = ref(admin.db.users[0]?.email ?? '')
const password = ref('')
const failed = ref(false)
const account = (id: string) => admin.db.users.find(u => u.active && u.role === id)
function submit() { failed.value = !admin.login(email.value,password.value) }
</script>
<template>
  <section class="ops-card auth-panel stack">
    <h1 class="ops-title">{{ tr('登录工作台','Sign in') }}</h1>
    <div class="ops-note">{{ tr('本地演示，请输入任意 6 位以上测试密码。请勿使用真实密码。','Local demo. Enter 6+ test characters. Never use a real password.') }}</div>
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item :label="tr('邮箱','Email')"><el-input v-model.trim="email" autocomplete="username" /></el-form-item>
      <el-form-item :label="tr('测试密码','Test password')">
        <el-input v-model="password" type="password" show-password autocomplete="off" />
      </el-form-item>
      <p v-if="failed" class="error" role="alert">{{ !validEmail(email) ? tr('邮箱格式无效','Invalid email') :
        password.trim().length < 6 ? tr('至少输入 6 位','Enter at least 6 characters') : tr('用户不存在或已停用','Unknown or disabled account') }}</p>
      <el-button class="full" type="primary" native-type="submit">{{ tr('登录','Sign in') }}</el-button>
    </el-form>
    <strong>{{ tr('快速体验角色','Try a demo role') }}</strong>
    <div class="pair">
      <el-button v-for="id in demoRoles" :key="id" :disabled="!account(id)" @click="admin.signIn(account(id)!.id)">{{ roleName(id) }}</el-button>
    </div>
  </section>
</template>
`,
  'src/views/NotFoundView.vue': String.raw`<script setup lang="ts">
import { DocumentDelete } from '@element-plus/icons-vue'
import { useLabels } from '../composables/useLabels'
import ExceptionCard from '../components/ExceptionCard.vue'
const { tr } = useLabels()
</script>
<template>
  <ExceptionCard code="404" :icon="DocumentDelete" :heading="tr('找不到此页面','Page not found')"
    :message="tr('请检查链接，页面可能已移动或删除。','Check the link. The page may have moved or been deleted.')" />
</template>
`,
  'src/layouts/AdminLayout.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { profileTab } from '../domain'
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import TabsView from '../components/TabsView.vue'

const admin = useAdmin()
const route = useRoute()
const router = useRouter()
const { tr,label } = useLabels()
const versions = ref<Record<string,number>>({})
const available = computed(() => [...admin.permitted,profileTab])
const current = computed(() => available.value.find(m => m.path === route.path))
const exception = computed(() => ['/403','/404','/500'].includes(route.path))
const listPage = computed(() => current.value &&
  ['OrdersView','UsersView','DepartmentsView','DictsView','RolesView','AuditView'].includes(current.value.component))

// 菜单路径可编辑，按身份和菜单 ID 保存固定项，恢复时仍以当前权限为准。
const pinKey = ['ops:pins',location.pathname,config.name,config.mode,admin.db.accountId].join(':')
function restorePins(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(pinKey) ?? '[]')
    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) return [...new Set<string>(ids)]
    admin.storageError = true
  } catch { admin.storageError = true }
  return []
}
const pins = ref(restorePins())
const opened = ref([...pins.value])
const tabs = computed(() => {
  const entries = opened.value.flatMap(id => available.value.filter(m => m.id === id))
  return entries.sort((a,b) => Number(pins.value.includes(b.id)) - Number(pins.value.includes(a.id)))
})
watch([current, available], () => {
  const next = opened.value.filter(id => available.value.some(m => m.id === id))
  if (current.value && !next.includes(current.value.id)) next.push(current.value.id)
  opened.value = next
}, { immediate:true })

function togglePin(id: string) {
  pins.value = pins.value.includes(id) ? pins.value.filter(key => key !== id) : [...pins.value,id]
  try { localStorage.setItem(pinKey,JSON.stringify(pins.value)) }
  catch { admin.storageError = true }
}
function close(ids: string[], destination?: string) {
  const before = tabs.value
  const keep = before.filter(tab => pins.value.includes(tab.id) || !ids.includes(tab.id))
  if (!keep.length && !destination) return
  opened.value = keep.map(tab => tab.id)
  if (destination) void router.push(destination)
  else if (!keep.some(tab => tab.path === route.path)) {
    const index = before.findIndex(tab => tab.path === route.path)
    const previous = before.slice(0,index).reverse().find(tab => keep.includes(tab))
    void router.push(previous?.path ?? keep[0]?.path ?? admin.home)
  }
}
async function refresh(path: string) {
  if (route.path !== path) await router.push(path)
  if (route.path !== path || !current.value) return
  versions.value[current.value.id] = (versions.value[current.value.id] ?? 0) + 1
  if (['DashboardView','OrdersView'].includes(current.value.component)) void admin.load()
}
</script>
<template>
  <TabsView v-if="tabs.length && !exception" :tabs="tabs" :pins="pins" :home="admin.home" @close="close" @pin="togglePin" @refresh="refresh" />
  <el-alert v-if="admin.error" type="error" :closable="false">
    {{ ['接口数据格式无效','接口地址无效'].includes(admin.error) ? label(admin.error) : tr('接口请求失败','Request failed') }}
    <el-button @click="admin.load">{{ tr('重试','Retry') }}</el-button>
  </el-alert>
  <el-skeleton v-if="admin.busy && !listPage" animated :rows="3" />
  <router-view v-slot="{ Component }">
    <!-- 每个标签单独持有缓存。关闭或刷新只销毁对应实例。 -->
    <keep-alive v-for="tab in tabs" :key="[tab.id,tab.component,versions[tab.id] ?? 0].join(':')">
      <component v-if="tab.path === route.path" :is="Component" :key="tab.id" />
    </keep-alive>
    <component v-if="exception" :is="Component" />
  </router-view>
</template>
`,
  'src/components/dataTable.ts': String.raw`import type { CsvField } from '../utils/exportCsv'

export type Option = [string,string]
export type Criteria = Record<string,string>
export interface Field {
  key:string
  label:string
  type:'text' | 'select' | 'number-range' | 'date-range'
  options?:Option[]
  placeholder?:string
}
export interface Filter<T> extends Field { value:(row:T) => string | number }
export type ColumnKind = 'text' | 'time' | 'number' | 'status' | 'switch' | 'selection' | 'index' | 'expand' | 'icon' | 'avatar' | 'actions'
export interface Column<T> {
  key:string
  kind?:ColumnKind
  label:string
  width:number
  compactWidth?:number
  value?:(row:T) => string | number
  exportValue?:(row:T) => string | number
  // 复合单元格可拆成相邻的多个字段；未配置时沿用列名和排序值。
  exportFields?:CsvField<T>[]
  sortable?:boolean
  filterable?:boolean
  options?:Option[]
  hidden?:boolean
}
// 金额、计数和百分比统一使用 number，订单号等标识即使全是数字也按文本展示。
export function columnPresentation({ key,kind }:Pick<Column<unknown>,'key'|'kind'>) {
  const type = kind ?? (key === 'actions' ? 'actions' : 'text')
  const actions = type === 'actions'
  const align = type === 'number' ? 'right' : actions || type === 'time' || type === 'text' ? 'left' : 'center'
  return { align,tabular:type === 'number' || type === 'time',actions }
}

export function scrollEdges({ scrollLeft,scrollWidth,clientWidth }:Pick<HTMLElement,'scrollLeft'|'scrollWidth'|'clientWidth'>) {
  // scrollLeft 可含小数，宽度则按整像素取整，避免滚到尽头仍残留阴影。
  const max = scrollWidth - clientWidth
  return { left:max > 0 && scrollLeft > 0.5,right:max > 0 && max - scrollLeft > 0.5 }
}

export interface RowAction {
  key:string
  label:string
  kind?:'view' | 'workflow' | 'danger'
  permission?:string
  visible?:boolean
  disabled?:boolean
  confirm?:string
  run:() => void
}
export function visibleActions(actions:RowAction[], can:(code:string) => boolean) {
  const rank = { view:0,workflow:1,danger:2 }
  return actions.filter(a => a.visible !== false && (!a.permission || can(a.permission)))
    .sort((a,b) => rank[a.kind ?? 'workflow'] - rank[b.kind ?? 'workflow'])
}

export interface Preference {
  fixedAction:boolean
  key:string
  visible:boolean
  pin:'' | 'left' | 'right'
}

export const contains = (value:string | number, query:string) =>
  String(value).toLowerCase().includes(query.trim().toLowerCase())

// 区间上限使用独立的 .end 键。日期按用户所在时区的自然日计算，包含首尾两天。
export function matches<T>(row:T, filter:Filter<T>, criteria:Criteria) {
  const start = criteria[filter.key]?.trim()
  const end = criteria[filter.key + '.end']
  if (!start && !end) return true
  const value = filter.value(row)
  if (filter.type === 'select') return value === start
  if (filter.type === 'text') return contains(value,start)
  if (filter.type === 'number-range')
    return (!start || Number(value) >= Number(start)) && (!end || Number(value) <= Number(end))
  const time = new Date(value).getTime()
  const until = new Date(end + 'T00:00:00')
  until.setDate(until.getDate() + 1)
  return (!start || time >= Date.parse(start + 'T00:00:00')) && (!end || time < until.getTime())
}

export function preferences<T>(columns:Column<T>[], saved:unknown = []) {
  // 操作列始终排在其他固定列之后。只恢复它的显隐，忽略旧版本保存的顺序和固定方向。
  const defaults = columns.map<Preference>(c => {
    const fixedAction = columnPresentation(c).actions
    return { key:c.key, visible:!c.hidden, pin:fixedAction ? 'right' : '', fixedAction }
  })
  const pending = new Map(defaults.map(c => [c.key,c]))
  const result:Preference[] = []
  for (const item of Array.isArray(saved) ? saved : []) {
    const pref = pending.get(item?.key)
    if (!pref || typeof item.visible !== 'boolean' || !['','left','right'].includes(item.pin)) continue
    result.push({ ...pref,visible:item.visible,pin:pref.fixedAction ? 'right' : item.pin })
    pending.delete(pref.key)
  }
  result.push(...pending.values())
  const restored = result.some(c => c.visible) ? result : defaults
  return restored.sort((a,b) => Number(a.fixedAction) - Number(b.fixedAction))
}
`,
  'src/composables/useActionWidth.ts': String.raw`import { ref, watch, type Ref } from 'vue'

// 表头和按钮组均按 max-content 布局，避免把单元格当前的剩余空间算进内容宽度。
function measureActionWidth(items:HTMLElement[]) {
  let widest = 0
  for (const item of items) {
    const content = item.offsetWidth
    if (!content || !item.parentElement) continue
    const cell = getComputedStyle(item.parentElement)
    widest = Math.max(widest,content + parseFloat(cell.paddingLeft) + parseFloat(cell.paddingRight))
  }
  return widest ? Math.ceil(widest) + 2 : undefined
}

export function useActionWidth(root:Ref<HTMLElement | undefined>) {
  const width = ref<number>()
  watch(root,(table,_,cleanup) => {
    if (!table) return
    let items:HTMLElement[] = []
    const measure = () => { width.value = measureActionWidth(items) }
    const sizes = new ResizeObserver(measure)
    // 翻页、刷新和权限变化都可能替换整组按钮，空表只保留表头作为下限。
    const observeItems = () => {
      sizes.disconnect()
      sizes.observe(table)
      items = Array.from(table.querySelectorAll<HTMLElement>('.yk-action-heading,.yk-row-actions'))
      items.forEach(item => sizes.observe(item))
      measure()
    }
    const changes = new MutationObserver(observeItems)
    changes.observe(table,{ childList:true,subtree:true })
    observeItems()
    document.fonts.addEventListener('loadingdone',measure)
    cleanup(() => {
      sizes.disconnect()
      changes.disconnect()
      document.fonts.removeEventListener('loadingdone',measure)
    })
  },{ flush:'post' })
  return width
}
`,
  'src/components/YkPopover.vue': String.raw`<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ anchor: HTMLElement | { x:number; y:number }; align?:'start'|'end'; arrow?:boolean }>()
const emit = defineEmits<{ close:[] }>()
const panel = ref<HTMLElement>()
const origin = props.anchor instanceof HTMLElement ? props.anchor : document.activeElement

// 面板靠近卡片边缘时向内平移，箭头仍以按钮中心为基准。定位时不读取入场动画的缩放尺寸。
function arrowPosition(rect:DOMRect,width:number,height:number,right:number,radius:number) {
  const center = rect.left + rect.width / 2
  // 箭头在圆角内侧还需 8px，另留边框与宽度取整余量。窄屏优先缩小面板右间距，避免箭头被 clamp 推偏。
  const gap = Math.max(0,Math.min(10,right - center - radius - 10))
  const left = Math.max(10,Math.min(center - width / 2,right - width - gap))
  const below = rect.bottom + 11, above = rect.top - height - 11
  const flip = below + height > innerHeight - 10 && above >= 10
  const top = Math.max(10,Math.min(flip ? above : below,innerHeight - height - 10))
  return { left,top,x:center - left,side:flip ? 'top' : 'bottom' }
}
function position() {
  const box = panel.value
  if (!box) return
  const anchor = props.anchor
  const viewport = document.documentElement.clientWidth
  if (props.arrow && anchor instanceof HTMLElement) {
    const edge = anchor.closest('.ops-card')?.getBoundingClientRect().right ?? viewport
    const right = Math.min(viewport,edge)
    box.style.maxWidth = Math.max(0,right - 20) + 'px'
    const radius = parseFloat(getComputedStyle(box).borderTopRightRadius)
    const pos = arrowPosition(anchor.getBoundingClientRect(),box.offsetWidth,box.offsetHeight,right,radius)
    box.style.left = pos.left + 'px'
    box.style.top = pos.top + 'px'
    box.style.setProperty('--arrow-x',pos.x - box.clientLeft + 'px')
    box.dataset.side = pos.side
    return
  }
  const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor
  const end = props.align === 'end' && rect instanceof DOMRect
  const clamp = (n:number, max:number) => Math.max(10,Math.min(n,max - 10))
  // 直接定位右边缘，避免字号缩放时 offsetWidth 取整造成偏移。窄屏只向左收窄。
  const right = end ? Math.min(rect.right,viewport - 10) : 0
  box.style.maxWidth = end ? Math.max(0,right - 10) + 'px' : ''
  box.style.right = end ? viewport - right + 'px' : ''
  box.style.left = end ? '' : clamp(rect.x,innerWidth - box.offsetWidth) + 'px'
  const y = rect instanceof DOMRect ? rect.bottom + 6 : rect.y
  const above = (rect instanceof DOMRect ? rect.top - 6 : y) - box.offsetHeight
  box.style.top = clamp(y + box.offsetHeight > innerHeight - 10 && above >= 10 ? above : y,innerHeight - box.offsetHeight) + 'px'
}
function outside(e:PointerEvent) {
  if (panel.value?.contains(e.target as Node)) return
  if (props.anchor instanceof HTMLElement && props.anchor.contains(e.target as Node)) return
  emit('close')
}
function escape(e:KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  e.preventDefault()
  e.stopPropagation()
  emit('close')
  if (origin instanceof HTMLElement) origin.focus({ preventScroll:true })
}
const observer = new ResizeObserver(position)
watch([() => props.anchor,() => props.align],position,{ flush:'post' })
onMounted(() => {
  position()
  observer.observe(panel.value!)
  if ((props.align === 'end' || props.arrow) && props.anchor instanceof HTMLElement) {
    // 侧栏过渡时，已达到最大宽度的工具栏仍会平移，需同时观察外层内容宽度。
    const workspace = props.anchor.closest('.operations')
    if (workspace) observer.observe(workspace)
    observer.observe(props.anchor.closest('.yk-toolbar') ?? props.anchor)
    const card = props.anchor.closest('.ops-card')
    if (props.arrow && card) observer.observe(card)
  }
  panel.value!.focus({ preventScroll:true })
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape)
  window.addEventListener('resize',position)
  window.addEventListener('scroll',position,true)
})
onBeforeUnmount(() => {
  observer.disconnect()
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('keydown',escape)
  window.removeEventListener('resize',position)
  window.removeEventListener('scroll',position,true)
})
defineOptions({ inheritAttrs:false })
</script>
<template>
  <Teleport to="body">
    <div ref="panel" class="yk-popover" tabindex="-1" v-bind="$attrs"><slot /></div>
  </Teleport>
</template>
`,
  'src/components/YkRowActions.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import { visibleActions, type RowAction } from './dataTable'
import YkPopover from './YkPopover.vue'

const props = withDefaults(defineProps<{ actions:RowAction[]; inlineLimit?:number }>(),{ inlineLimit:3 })
const { tr } = useLabels()
const { can } = usePermission()
const visible = computed(() => visibleActions(props.actions,can))
const inline = computed(() => visible.value.slice(0,props.inlineLimit))
const overflow = computed(() => visible.value.slice(props.inlineLimit))
const more = computed(() => tr('更多操作','More actions'))
const menu = ref<HTMLElement>()
// 确认态只记录键，执行时取当前仍有权限的操作。菜单内确认沿用“更多”作为定位和焦点锚点。
const pop = shallowRef<{ anchor:HTMLElement; confirmKey?:string }>()
const pending = computed(() => visible.value.find(a => a.key === pop.value?.confirmKey && !a.disabled))
function close(restore = false) {
  const anchor = pop.value?.anchor
  pop.value = undefined
  if (restore) anchor?.focus({ preventScroll:true })
}
watch(visible,() => {
  if (!pop.value) return
  const confirming = pop.value.confirmKey !== undefined
  if (confirming ? !pending.value : !overflow.value.length) close()
})
onDeactivated(() => close())
function activate(action:RowAction,event:MouseEvent) {
  if (action.disabled) return
  if (action.kind === 'danger' || action.confirm) {
    if (pop.value?.confirmKey === action.key) return close(true)
    pop.value = { anchor:pop.value?.anchor ?? event.currentTarget as HTMLElement,confirmKey:action.key }
  } else {
    close(true)
    action.run()
  }
}
function confirm() {
  const action = pending.value
  close(true)
  action?.run()
}
function focusItem(key:string) {
  const items = Array.from(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])
  if (!items.length) return
  const current = items.indexOf(document.activeElement as HTMLElement)
  const index = key === 'Home' ? 0 : key === 'End' ? items.length - 1 : current + (key === 'ArrowDown' ? 1 : -1)
  items[(index + items.length) % items.length]?.focus()
}
function toggle(event:Event,last = false) {
  if (pop.value) return close(true)
  pop.value = { anchor:event.currentTarget as HTMLElement }
  nextTick(() => focusItem(last ? 'End' : 'Home'))
}
</script>
<template>
  <div v-if="visible.length" class="yk-row-actions">
    <el-button v-for="a in inline" :key="a.key" v-auth="a.permission" link class="yk-action" :disabled="a.disabled"
      :type="a.kind === 'danger' ? 'danger' : 'primary'" @click="activate(a,$event)">{{ a.label }}</el-button>
    <el-button v-if="overflow.length" link type="primary" class="yk-action yk-more" aria-haspopup="menu"
      :aria-label="more" :aria-expanded="!!pop && !pending" @click="toggle($event)"
      @keydown.down.prevent="toggle($event)" @keydown.up.prevent="toggle($event,true)">···</el-button>
    <YkPopover v-if="pop && pending" arrow :anchor="pop.anchor" role="dialog" :aria-label="tr('确认操作','Confirm action')"
      class="yk-confirm" @close="close()" @focusout="$event.relatedTarget && !$event.currentTarget.contains($event.relatedTarget) && close()">
      {{ pending.confirm || tr('确认执行','Confirm ') + pending.label + '?' }}
      <div class="actions yk-panel-actions">
        <el-button size="small" @click="close(true)">{{ tr('取消','Cancel') }}</el-button>
        <el-button v-auth="pending.permission" size="small" :type="pending.kind === 'danger' ? 'danger' : 'primary'" @click="confirm">{{ tr('确认','Confirm') }}</el-button>
      </div>
    </YkPopover>
    <YkPopover v-else-if="pop" :anchor="pop.anchor" @close="close()" @keydown.tab="close(true)">
      <div ref="menu" role="menu" :aria-label="more" class="yk-action-menu"
        @keydown.down.prevent="focusItem('ArrowDown')" @keydown.up.prevent="focusItem('ArrowUp')"
        @keydown.home.prevent="focusItem('Home')" @keydown.end.prevent="focusItem('End')">
        <el-button v-for="a in overflow" :key="a.key" v-auth="a.permission" text role="menuitem" tabindex="-1" class="yk-action"
          :type="a.kind === 'danger' ? 'danger' : 'default'" :disabled="a.disabled" @click="activate(a,$event)">
          {{ a.label }}
        </el-button>
      </div>
    </YkPopover>
  </div>
</template>
`,
  'src/components/YkQueryFields.vue': String.raw`<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch, watchPostEffect } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { useLabels } from '../composables/useLabels'
import type { Field, Criteria, Option } from './dataTable'
import YkSelect from './YkSelect.vue'

const props = defineProps<{ fields:Field[]; columns:number; visibleCount:number }>()
const draft = defineModel<Criteria>({ required:true })
const { tr } = useLabels()
const narrow = matchMedia('(max-width: 680px)')
const singleMonth = ref(narrow.matches)
type CalendarPosition = {
  placement:'bottom' | 'bottom-start' | 'bottom-end'
  fallback:('top' | 'top-start' | 'top-end')[]
}
// 保留网格列的亚像素坐标。仅在贴边后仍越界时，允许 Popper 将面板移回视口。
const calendarOptions = { modifiers:[
  { name:'computeStyles', options:{ roundOffsets:false } },
  { name:'preventOverflow', options:{ padding:0, altAxis:false } }
] }
const dateFields = ref<HTMLElement[]>([])
const positions = ref(new Map<string,CalendarPosition>())
function calendarPosition(rect:DOMRect,width:number):CalendarPosition {
  const center = rect.left + rect.width / 2, pad = 16
  if (center + width / 2 > window.innerWidth - pad) return { placement:'bottom-end', fallback:['top-end'] }
  if (center - width / 2 < pad) return { placement:'bottom-start', fallback:['top-start'] }
  return { placement:'bottom', fallback:['top'] }
}
function positionCalendars() {
  if (!dateFields.value.length) return
  // 各字段共享同一种面板宽度，但输入框可能分布在不同列。隐藏面板的宽度为零。
  const panel = Array.from(document.querySelectorAll<HTMLElement>('.yk-date-popper')).find(el => el.offsetWidth)
  const width = panel?.offsetWidth || (singleMonth.value ? 330 : 646)
  for (const field of dateFields.value) {
    const rect = field.querySelector('.yk-dates')?.getBoundingClientRect()
    if (rect?.width && field.dataset.key) positions.value.set(field.dataset.key,calendarPosition(rect,width))
  }
}
function resizeCalendar() {
  singleMonth.value = narrow.matches
  nextTick(positionCalendars)
}
watch(() => props.visibleCount,positionCalendars,{ flush:'post' })
// 侧栏过渡期间网格可能在窗口 resize 事件之后换行。
watchPostEffect(cleanup => {
  const observer = new ResizeObserver(positionCalendars)
  dateFields.value.forEach(field => observer.observe(field))
  cleanup(() => observer.disconnect())
})
window.addEventListener('resize',resizeCalendar)
onBeforeUnmount(() => window.removeEventListener('resize',resizeCalendar))

function options(field:Field):Option[] {
  const current = draft.value[field.key]
  const list = field.options ?? []
  const items:Option[] = [['',field.placeholder ?? tr('全部' + field.label,field.label)], ...list]
  if (current && !list.some(([value]) => value === current)) items.push([current,current])
  return items
}
function dateRange(key:string):[string,string] | undefined {
  const start = draft.value[key], end = draft.value[key + '.end']
  return start && end ? [start,end] : undefined
}
function setDates(key:string,range:string[] | null) {
  draft.value[key] = range?.[0] ?? ''
  draft.value[key + '.end'] = range?.[1] ?? ''
}
</script>
<template>
  <div class="yk-fields" :style="{ '--columns':columns }"
    :class="{ 'yk-full-rows':visibleCount % columns === 0,'yk-full-pairs':visibleCount % 2 === 0 }">
    <div v-for="(field,index) in fields" v-show="index < visibleCount" :key="field.key" class="yk-field">
      <span class="yk-field-label">{{ field.label }}</span>
      <YkSelect v-if="field.type === 'select'" :label="field.label" :options="options(field)"
        :model-value="draft[field.key] || ''" @update:model-value="draft[field.key] = $event" />
      <el-input v-else-if="field.type === 'text'" v-model="draft[field.key]" :aria-label="field.label"
        :placeholder="field.placeholder ?? field.label" clearable :prefix-icon="Search" />
      <div v-else-if="field.type === 'date-range'" ref="dateFields" :data-key="field.key"
        @pointerdown.capture="positionCalendars" @focusin.capture="positionCalendars">
        <el-date-picker class="yk-dates" type="daterange" :placement="positions.get(field.key)?.placement ?? 'bottom'"
          :fallback-placements="positions.get(field.key)?.fallback ?? ['top']" :popper-options="calendarOptions"
          @visible-change="$event && positionCalendars()"
          value-format="YYYY-MM-DD" range-separator="–" popper-class="yk-date-popper" :single-panel="singleMonth"
          :start-placeholder="tr('开始日期','Start date')" :end-placeholder="tr('结束日期','End date')"
          :aria-label="field.label" :model-value="dateRange(field.key)" @update:model-value="setDates(field.key,$event)" />
      </div>
      <div v-else class="yk-range">
        <el-input v-model="draft[field.key]" type="number"
          :aria-label="field.label + tr('下限',' from')" :placeholder="tr('最小','Min')" step="any" />
        <span>–</span>
        <el-input v-model="draft[field.key + '.end']" type="number"
          :aria-label="field.label + tr('上限',' to')" :placeholder="tr('最大','Max')" step="any" />
      </div>
    </div>
    <slot />
  </div>
</template>
`,
  'src/components/YkQueryBar.vue': String.raw`<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { ArrowDown, Search } from '@element-plus/icons-vue'
import { useLabels } from '../composables/useLabels'
import type { Criteria, Field } from './dataTable'
import YkQueryFields from './YkQueryFields.vue'

const props = defineProps<{
  filters:Field[]; defaultVisibleCount:number; columnsPerRow:number; expandMode:'popover'|'inline'
}>()
const applied = defineModel<Criteria>({ required:true })
const emit = defineEmits<{ reset:[] }>()
const { tr } = useLabels()
const draft = ref({ ...applied.value })
const form = ref<HTMLFormElement>()
const rowHeight = ref(0)
const trigger = ref<HTMLElement>()
const expanded = ref(false)
const toggleLabel = computed(() => expanded.value ? tr('收起筛选','Collapse filters') : tr('更多筛选','More filters'))
const extra = computed(() => props.filters.slice(props.defaultVisibleCount))
const floating = computed(() => props.expandMode === 'popover' && extra.value.length > 0)
const active = computed(() => props.filters.filter(f => applied.value[f.key]?.trim() || applied.value[f.key + '.end']))
const count = computed(() => active.value.filter(f => extra.value.includes(f)).length)
watch(applied,value => { draft.value = { ...value }; expanded.value = false })
onDeactivated(() => { expanded.value = false })
// 收起时测量整个网格（窄屏可能有多行），展开期间冻结占位高度，避免推开工具栏。
watch(() => floating.value && !expanded.value && form.value,(row,_,cleanup) => {
  if (!row) return
  const measure = () => { rowHeight.value = row.getBoundingClientRect().height }
  const observer = new ResizeObserver(measure)
  measure()
  observer.observe(row)
  cleanup(() => observer.disconnect())
},{ flush:'post' })

watch(() => floating.value && expanded.value,(open,_,cleanup) => {
  if (!open) return
  function outside(event:PointerEvent) {
    const target = event.target
    if (target instanceof Element && (form.value?.contains(target) || target.closest('.yk-date-popper'))) return
    expanded.value = false
  }
  function escape(event:KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    expanded.value = false
    trigger.value?.focus({ preventScroll:true })
  }
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape)
  cleanup(() => {
    document.removeEventListener('pointerdown',outside,true)
    document.removeEventListener('keydown',escape)
  })
})
function toggle(event:MouseEvent) {
  trigger.value = event.currentTarget as HTMLElement
  expanded.value = !expanded.value
}
function remove(key:string) {
  const next = { ...applied.value }
  delete next[key]
  delete next[key + '.end']
  applied.value = next
}
function describe(field:Field) {
  const start = applied.value[field.key]
  const end = applied.value[field.key + '.end']
  if (field.type.endsWith('-range')) return (start || '…') + ' – ' + (end || '…')
  return field.options?.find(([key]) => key === start)?.[1] ?? start
}
</script>
<template>
  <div class="yk-query" :style="{ paddingTop:floating ? rowHeight + 'px' : undefined }">
    <form ref="form" class="yk-query-form" :class="{ 'yk-floating':floating,'yk-filter-panel':floating && expanded }"
      @submit.prevent="applied = { ...draft }">
      <YkQueryFields v-model="draft" :fields="filters" :columns="columnsPerRow"
        :visible-count="expanded ? filters.length : Math.min(defaultVisibleCount,filters.length)">
        <div class="actions yk-query-actions">
          <el-button type="primary" :icon="Search" native-type="submit">{{ tr('查询','Search') }}</el-button>
          <el-button @click="emit('reset')">{{ tr('重置','Reset') }}</el-button>
          <el-button v-if="extra.length" class="yk-filter-toggle" circle :class="{ 'has-filters':count }"
            :title="toggleLabel" :aria-label="toggleLabel" :aria-expanded="expanded" @click="toggle">
            <el-icon class="yk-filter-chevron" :size="16" aria-hidden="true"><ArrowDown /></el-icon>
            <b class="yk-badge" v-if="count">+{{ count }}</b>
          </el-button>
        </div>
      </YkQueryFields>
    </form>
    <div v-if="active.length || $slots.chips" class="actions yk-chips">
      <el-tag v-for="field in active" :key="field.key" closable @close="remove(field.key)">
        {{ field.label }} · {{ describe(field) }}
      </el-tag>
      <slot name="chips" />
    </div>
  </div>
</template>
`,
  'src/components/YkColumnFilter.vue': String.raw`<script setup lang="ts">
import { ref, onDeactivated } from 'vue'
import { useLabels } from '../composables/useLabels'
import type { Option } from './dataTable'
import YkPopover from './YkPopover.vue'

const props = defineProps<{ label:string; options?:Option[] }>()
const active = defineModel<string[]>({ required:true })
const { tr } = useLabels()
const anchor = ref<HTMLElement>()
const values = ref<string[]>([])
const keyword = ref('')
function toggle(event:MouseEvent) {
  values.value = [...active.value]
  keyword.value = active.value[0] ?? ''
  anchor.value = anchor.value ? undefined : event.currentTarget as HTMLElement
}
function apply(reset = false) {
  active.value = reset ? [] : props.options ? values.value : [keyword.value.trim()].filter(Boolean)
  anchor.value = undefined
}
onDeactivated(() => { anchor.value = undefined })
</script>
<template>
  <button class="yk-funnel" :class="{ highlighted:active.length }" :aria-label="tr('筛选','Filter ') + label"
    :aria-expanded="!!anchor" @click.stop="toggle">
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 3h16l-6.4 7.5v5L8.4 17v-6.5Z" />
    </svg>
  </button>
  <YkPopover v-if="anchor" class="yk-column-panel" :anchor="anchor" @close="anchor = undefined" role="dialog" :aria-label="label">
    <form @submit.prevent="apply()">
      <strong>{{ label }}</strong>
      <el-checkbox-group class="yk-enum" v-if="options" v-model="values">
        <el-checkbox v-for="[value,text] in options" :key="value" :value="value">{{ text }}</el-checkbox>
      </el-checkbox-group>
      <el-input v-else v-model="keyword" clearable :aria-label="label" :placeholder="tr('输入关键词','Keyword')" />
      <div class="actions yk-panel-actions">
        <el-button @click="apply(true)">{{ tr('重置','Reset') }}</el-button>
        <el-button type="primary" native-type="submit">{{ tr('确定','Confirm') }}</el-button>
      </div>
    </form>
  </YkPopover>
</template>
`,
  'src/components/YkColumnSettings.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUp, ArrowDown, Back, Right, Rank } from '@element-plus/icons-vue'
import type { Preference } from './dataTable'
import { useLabels } from '../composables/useLabels'

const props = defineProps<{ columns:{ key:string; label:string }[] }>()
defineEmits<{ reset:[] }>()
const items = defineModel<Preference[]>({ required:true })
const { tr } = useLabels()
const labels = computed(() => new Map(props.columns.map(c => [c.key,c.label])))
const visible = computed(() => items.value.filter(c => c.visible).length)
const dragging = ref(-1), target = ref(-1)
function toggleAll(checked:boolean|string|number) {
  // 保留一列，避免整张表失去可操作的表头。
  items.value.forEach((item,i) => { item.visible = !!checked || i === 0 })
}
function move(from:number,to:number) {
  if (from < 0 || from === to || items.value[from]?.fixedAction || items.value[to]?.fixedAction) return
  const next = items.value.slice()
  next.splice(to,0,next.splice(from,1)[0]!)
  items.value = next
}
function start(e:DragEvent,i:number) {
  dragging.value = i
  e.dataTransfer?.setData('text/plain',items.value[i].key)
}
function stop() { dragging.value = target.value = -1 }
</script>
<template>
  <div class="section-heading yk-settings-head">
    <el-checkbox :model-value="visible === items.length" :indeterminate="visible > 0 && visible < items.length"
      @change="toggleAll">{{ tr('全选','Select all') }}</el-checkbox>
    <el-button link type="primary" @click="$emit('reset')">{{ tr('恢复默认','Reset defaults') }}</el-button>
  </div>
  <div v-for="(item,i) in items" :key="item.key" class="yk-setting" :class="{ dropping:target === i }"
    :draggable="!item.fixedAction" @dragstart="start($event,i)" @dragover.prevent="target = item.fixedAction ? -1 : i"
    @drop.prevent="move(dragging,i); stop()" @dragend="stop">
    <el-icon class="yk-grip" v-if="!item.fixedAction"><Rank /></el-icon>
    <el-checkbox v-model="item.visible" :disabled="item.visible && visible === 1">{{ labels.get(item.key) }}</el-checkbox>
    <span v-if="item.fixedAction" class="ops-note">{{ tr('固定在最右侧','Fixed at right') }}</span>
    <div v-else class="yk-tools">
      <el-button text circle :icon="ArrowUp" :disabled="i === 0" :aria-label="tr('上移','Move up') + ' ' + labels.get(item.key)" @click="move(i,i-1)" />
      <el-button text circle :icon="ArrowDown" :disabled="i === items.length-1 || items[i+1]?.fixedAction" :aria-label="tr('下移','Move down') + ' ' + labels.get(item.key)" @click="move(i,i+1)" />
      <el-button v-for="side in (['left','right'] as const)" :key="side" text circle :icon="side === 'left' ? Back : Right"
        :title="side === 'left' ? tr('固定到左侧','Pin left') : tr('固定到右侧','Pin right')"
        :aria-label="(side === 'left' ? tr('固定到左侧','Pin left') : tr('固定到右侧','Pin right')) + ' ' + labels.get(item.key)"
        :aria-pressed="item.pin === side" @click="item.pin = item.pin === side ? '' : side" />
    </div>
  </div>
</template>
`,
  'src/components/YkDataTable.vue': "<script setup lang=\"ts\" generic=\"T extends { id:string }\">\nimport { computed, onDeactivated, ref, watch, watchEffect } from 'vue'\nimport { ArrowRight, Check, Download, FullScreen, Operation, Refresh, ScaleToOriginal, Setting } from '@element-plus/icons-vue'\nimport { ElMessage } from 'element-plus'\nimport config from '../template-config.json'\nimport { useLabels } from '../composables/useLabels'\nimport { usePermission } from '../composables/usePermission'\nimport { exportCsv } from '../utils/exportCsv'\nimport { useActionWidth } from '../composables/useActionWidth'\nimport { columnPresentation, contains, matches, preferences, scrollEdges, type Column, type Criteria, type Filter, type Option } from './dataTable'\nimport YkColumnSettings from './YkColumnSettings.vue'\nimport YkColumnFilter from './YkColumnFilter.vue'\nimport YkQueryBar from './YkQueryBar.vue'\nimport YkSelect from './YkSelect.vue'\nimport YkPopover from './YkPopover.vue'\n\nconst props = withDefaults(defineProps<{\n  tableKey:string; rows:T[]; columns:Column<T>[]; filters:Filter<T>[]\n  heightMode?:'fill'|'auto'; defaultVisibleCount?:number; columnsPerRow?:3|4; expandMode?:'popover'|'inline'\n  query?:Criteria; pageSize?:number; loading?:boolean; emptyText?:string; selectable?:boolean\n  exportPermission?:string\n}>(),{ heightMode:'fill',defaultVisibleCount:3,columnsPerRow:4,expandMode:'popover',pageSize:20 })\nconst emit = defineEmits<{ refresh:[]; exported:[count:number] }>()\nconst slots = defineSlots<{\n  toolbar?(props:{ selected:T[]; filtered:T[]; clearSelection:()=>void }):unknown\n  batch?(props:{ selected:T[]; clearSelection:()=>void; inlineLimit:number }):unknown\n  detail?(props:{ row:T }):unknown\n} & Record<string,(props:{ row:T }) => unknown>>()\nconst { tr, state, en } = useLabels()\nconst { can } = usePermission()\nconst body = ref<HTMLElement>()\nconst measuredWidth = useActionWidth(body)\nconst revision = ref(0)\nconst page = ref(1), size = ref(String(props.pageSize))\nconst sizes = computed<Option[]>(() => [...new Set([10,20,50,100,props.pageSize])].sort((a,b) => a-b)\n  .map(n => [String(n),n + tr(' 条/页',' / page')]))\nwatch(() => props.pageSize,n => { size.value = String(n) })\nconst query = ref<Criteria>({})\nconst headers = ref<Record<string,string[]>>({})\nconst sort = ref<{key:string; direction:1|-1}>()\nconst selectedIds = ref<string[]>([]), expanded = ref('')\nconst batchBar = ref<HTMLElement>()\nfunction clearSelection() {\n  if (batchBar.value?.contains(document.activeElement)) body.value?.focus({ preventScroll:true })\n  selectedIds.value = []\n}\nfunction reset(value:Criteria = {}) {\n  query.value = { ...value }\n  headers.value = {}\n  page.value = 1\n}\nwatch(() => props.query,value => { reset(value); sort.value = undefined },{ immediate:true })\nwatch([query,headers,size,sort],() => { page.value = 1 },{ deep:true })\nfunction cycle(key:string) {\n  sort.value = sort.value?.key !== key ? { key,direction:1 } :\n    sort.value.direction === 1 ? { key,direction:-1 } : undefined\n}\nconst activeHeaders = computed(() => props.columns.filter(c => headers.value[c.key]?.length))\nconst filtered = computed(() => {\n  const result = props.rows.filter(row => props.filters.every(f => matches(row,f,query.value))\n    && activeHeaders.value.every(c => {\n      const values = headers.value[c.key]\n      const cell = c.value?.(row) ?? ''\n      return c.options ? values.includes(String(cell)) : contains(cell,values[0])\n    }))\n  const order = sort.value\n  const read = props.columns.find(c => c.key === order?.key)?.value\n  if (read && order) {\n    const collator = new Intl.Collator(undefined,{ numeric:true })\n    result.sort((a,b) => {\n      const x = read(a), y = read(b)\n      return order.direction * (typeof x === 'number' && typeof y === 'number' ? x-y : collator.compare(String(x),String(y)))\n    })\n  }\n  return result\n})\nwatch(() => filtered.value.length,total => { page.value = Math.min(page.value,Math.ceil(total / +size.value) || 1) })\nconst rowsOnPage = computed(() => {\n  const start = (page.value - 1) * Number(size.value)\n  return filtered.value.slice(start,start + Number(size.value))\n})\nconst selected = computed(() => rowsOnPage.value.filter(r => selectedIds.value.includes(r.id)))\nconst batching = computed(() => !!props.selectable && selected.value.length > 0)\nwatch(() => props.selectable,clearSelection)\nwatch(rowsOnPage,() => {\n  clearSelection()\n  expanded.value = ''\n  body.value?.scrollTo({ top:0 })\n})\n// 本地表格重新挂载行视图，远程表格由父页面同步拉取数据。\nfunction refresh() {\n  revision.value++\n  clearSelection()\n  expanded.value = ''\n  body.value?.scrollTo({ top:0,left:0 })\n  emit('refresh')\n}\nfunction select(id:string, checked:boolean) {\n  selectedIds.value = checked ? [...selectedIds.value,id] : selectedIds.value.filter(key => key !== id)\n}\n\nconst storageKey = ['ops:columns',location.pathname,config.name,config.mode,props.tableKey].join(':')\nfunction storageWarning() { ElMessage.warning(tr('无法读取或保存列设置','Could not load or save column settings')) }\nfunction restore() {\n  try { return preferences(props.columns,JSON.parse(localStorage.getItem(storageKey) ?? '[]')) }\n  catch { storageWarning(); return preferences(props.columns) }\n}\nconst settings = ref(restore())\nwatch(settings,value => {\n  try { localStorage.setItem(storageKey,JSON.stringify(value)) }\n  catch { storageWarning() }\n},{ deep:true })\nconst viewport = ref(0)\n// 按表格可用宽度收纳操作，英文长标签和大字号需要更多空间。\nconst batchLimit = computed(() => {\n  const thresholds = en.value ? [535,625,755,850,920] : [415,490,560,630,690]\n  return thresholds.filter(min => viewport.value >= min).length\n})\nconst compact = computed(() => viewport.value > 0 && viewport.value < 600)\nconst miniWidth = computed(() => compact.value ? 28 : 40)\nconst miniTotal = computed(() => miniWidth.value * (Number(!!props.selectable) + Number(!!slots.detail)))\nconst visible = computed(() => {\n  const rank = { left:0,'':1,right:2 }\n  const cols = settings.value.filter(s => s.visible).sort((a,b) => rank[a.pin]-rank[b.pin])\n    .map(s => {\n      const column = props.columns.find(c => c.key === s.key)!\n      const fallback = compact.value ? column.compactWidth ?? column.width : column.width\n      const width = s.fixedAction ? measuredWidth.value ?? fallback : fallback\n      return { ...column,pin:s.pin,width,...columnPresentation(column) }\n    })\n  // fixed 布局会按比例放大所有已声明宽度的列。先把宽屏余量分给普通列，操作列保持实测宽度。\n  const ordinary = cols.filter(c => !c.actions)\n  const extra = viewport.value - miniTotal.value - cols.reduce((sum,c) => sum + c.width,0)\n  if (extra > 0) {\n    for (const c of ordinary) c.width += extra / ordinary.length\n  }\n  // 窄屏仅保留操作列固定，其余固定列恢复滚动，避免遮住数据。\n  const sticky = cols.reduce((w,c) => w + (c.pin ? c.width : 0),0) + 120 < viewport.value\n  return cols.map((c,i) => {\n    const before = c.pin === 'right' ? cols.slice(i+1) : cols.slice(0,i)\n    const offset = before.reduce((sum,col) => sum + col.width,0)\n    const { align,tabular,actions } = c\n    const fixed = actions || (sticky && !!c.pin)\n    const neighbor = cols[c.pin === 'right' ? i-1 : i+1]\n    const classes = ['yk-align-' + align,{\n      'yk-tabular':tabular,'yk-actions-column':actions,'yk-fixed':fixed,\n      'yk-fixed-left':fixed && c.pin === 'left','yk-fixed-right':fixed && c.pin === 'right',\n      'yk-fixed-edge':fixed && (!sticky || neighbor?.pin !== c.pin)\n    }]\n    return { ...c,classes,style:c.pin ? { [c.pin]:offset + 'px' } : undefined }\n  })\n})\nconst columnsWidth = computed(() => visible.value.reduce((sum,c) => sum + c.width,miniTotal.value))\nconst csvFields = computed(() => visible.value.flatMap(c =>\n  c.actions ? [] : c.exportFields ?? (c.value ? [{ label:c.label,value:c.exportValue ?? c.value }] : [])))\nconst exportDisabled = computed(() => props.loading || !filtered.value.length || !csvFields.value.length)\nfunction download() {\n  if (!props.exportPermission || !can(props.exportPermission) || exportDisabled.value) return\n  const rows = selected.value.length ? selected.value : filtered.value\n  try {\n    exportCsv(props.tableKey,csvFields.value,rows)\n    emit('exported',rows.length)\n    ElMessage.success(tr(`已导出 ${rows.length} 条记录`,`Exported ${rows.length} records`))\n  } catch {\n    ElMessage.error(tr('无法导出 CSV，请重试','Could not export CSV. Please try again.'))\n  }\n}\nconst actionWidth = computed(() => visible.value.find(c => c.actions)?.width ?? 0)\nconst grid = ref<HTMLTableElement>()\nconst canScrollLeft = ref(false), canScrollRight = ref(false)\nfunction updateScroll() {\n  if (!body.value) return\n  const edges = scrollEdges(body.value)\n  canScrollLeft.value = edges.left\n  canScrollRight.value = edges.right\n}\nwatchEffect(cleanup => {\n  if (!body.value) return\n  // 列显隐、按钮宽度或加载状态变化时，表格宽度可能变化而滚动容器保持不变。\n  const observer = new ResizeObserver(entries => {\n    for (const entry of entries) if (entry.target === body.value) viewport.value = entry.contentRect.width\n    updateScroll()\n  })\n  observer.observe(body.value)\n  if (grid.value) observer.observe(grid.value)\n  cleanup(() => observer.disconnect())\n})\nconst fullscreen = ref(false)\nconst pop = ref<{ kind:'density'|'columns'; anchor:HTMLElement }>()\nconst densities = computed(() => [\n  ['compact',tr('紧凑','Compact')],['comfortable',tr('标准','Standard')],['spacious',tr('宽松','Comfortable')]\n])\nconst densityKey = 'yk-table-density:' + props.tableKey\nfunction restoreDensity() {\n  try {\n    const saved = localStorage.getItem(densityKey)\n    return densities.value.find(([key]) => key === saved)?.[0]\n  } catch { ElMessage.warning(tr('无法读取行密度','Could not load row density')) }\n}\nconst density = ref(restoreDensity())\nfunction chooseDensity(value:string) {\n  density.value = value\n  try { localStorage.setItem(densityKey,value) }\n  catch { ElMessage.warning(tr('无法保存行密度','Could not save row density')) }\n  pop.value?.anchor.focus({ preventScroll:true })\n  pop.value = undefined\n}\nfunction toggle(kind:'density'|'columns',e:MouseEvent) {\n  pop.value = pop.value?.kind === kind ? undefined : { kind,anchor:e.currentTarget as HTMLElement }\n}\nwatch(fullscreen,(active,_,cleanup) => {\n  if (!active) return\n  function escape(e:KeyboardEvent) {\n    if (e.key !== 'Escape' || e.defaultPrevented || [...document.querySelectorAll('[aria-modal=\"true\"]')].some(el => el.getClientRects().length)) return\n    e.preventDefault()\n    fullscreen.value = false\n  }\n  window.addEventListener('keydown',escape)\n  cleanup(() => window.removeEventListener('keydown',escape))\n})\nonDeactivated(() => { fullscreen.value = false; pop.value = undefined })\n</script>\n<template>\n  <section class=\"ops-card yk-table\" :class=\"{ 'yk-fill':heightMode === 'fill','yk-table-fullscreen':fullscreen }\"\n    :data-table-density=\"density ?? state.density\" :data-table-key=\"tableKey\">\n    <YkQueryBar v-model=\"query\" :filters=\"filters\" :default-visible-count=\"defaultVisibleCount\"\n      :columns-per-row=\"columnsPerRow\" :expand-mode=\"expandMode\" @reset=\"reset()\">\n      <template #chips>\n        <el-tag v-for=\"c in activeHeaders\" :key=\"c.key\" closable @close=\"delete headers[c.key]\">\n          {{ c.label }} · {{ headers[c.key].map(v => c.options?.find(o => o[0] === v)?.[1] ?? v).join(' / ') }}\n        </el-tag>\n      </template>\n    </YkQueryBar>\n    <div class=\"yk-toolbar\">\n      <div class=\"actions yk-business\" :inert=\"batching\">\n        <slot name=\"toolbar\" :selected=\"selected\" :filtered=\"filtered\" :clear-selection=\"clearSelection\" />\n      </div>\n      <div class=\"yk-tools\" :inert=\"batching\">\n        <el-button v-if=\"exportPermission\" v-auth=\"exportPermission\" text circle :icon=\"Download\" :disabled=\"exportDisabled\"\n          :aria-label=\"tr('导出 CSV','Export CSV')\" :title=\"tr('导出 CSV','Export CSV')\" @click=\"download\" />\n        <el-button text circle :icon=\"Refresh\" :disabled=\"loading\" :aria-label=\"tr('刷新表格','Refresh table')\" :title=\"tr('刷新','Refresh')\" @click=\"refresh\" />\n        <el-button text circle :icon=\"Operation\" :aria-label=\"tr('行密度','Density')\" :title=\"tr('行密度','Density')\" :aria-expanded=\"pop?.kind === 'density'\" @click=\"toggle('density',$event)\" />\n        <el-button text circle :icon=\"fullscreen ? ScaleToOriginal : FullScreen\" :aria-pressed=\"fullscreen\"\n          :aria-label=\"fullscreen ? tr('退出表格全屏','Exit table fullscreen') : tr('表格全屏','Table fullscreen')\"\n          :title=\"fullscreen ? tr('退出全屏','Exit fullscreen') : tr('表格全屏','Table fullscreen')\" @click=\"fullscreen = !fullscreen\" />\n        <el-button text circle :icon=\"Setting\" :aria-label=\"tr('列设置','Column settings')\" :title=\"tr('列设置','Column settings')\" :aria-expanded=\"pop?.kind === 'columns'\" @click=\"toggle('columns',$event)\" />\n      </div>\n      <Transition name=\"yk-batch\">\n        <div v-if=\"batching\" ref=\"batchBar\" class=\"yk-batch\" role=\"group\" :aria-label=\"tr('批量操作','Batch actions')\">\n          <strong class=\"yk-batch-count\" aria-live=\"polite\">{{ tr(`已选 ${selected.length} 项`,`${selected.length} selected`) }}</strong>\n          <div class=\"actions yk-batch-actions\">\n            <slot name=\"batch\" :selected=\"selected\" :clear-selection=\"clearSelection\" :inline-limit=\"batchLimit\" />\n            <el-button v-if=\"exportPermission\" v-auth=\"exportPermission\" class=\"yk-export-selected\" link type=\"primary\"\n              :icon=\"Download\" :disabled=\"exportDisabled\" :title=\"tr('导出所选','Export selected')\"\n              :aria-label=\"tr('导出所选','Export selected')\" @click=\"download\">\n              <template v-if=\"viewport >= (en ? 360 : 325)\">{{ tr('导出所选','Export selected') }}</template>\n            </el-button>\n          </div>\n          <el-button class=\"yk-batch-clear\" text size=\"small\" @click=\"clearSelection\">{{ tr('清空选择','Clear') }}</el-button>\n        </div>\n      </Transition>\n      <YkPopover v-if=\"pop\" :anchor=\"pop.anchor\" :align=\"pop.kind === 'columns' ? 'end' : 'start'\"\n        :class=\"'yk-' + pop.kind\" @close=\"pop = undefined\">\n        <YkColumnSettings v-if=\"pop.kind === 'columns'\" v-model=\"settings\" :columns=\"columns\" @reset=\"settings = preferences(columns)\" />\n        <template v-else>\n          <el-button v-for=\"[value,text] in densities\" :key=\"value\" text class=\"yk-density-option\"\n            :aria-pressed=\"(density ?? state.density) === value\" @click=\"chooseDensity(value)\">\n            {{ text }}\n            <el-icon v-if=\"(density ?? state.density) === value\" class=\"yk-density-check\"><Check /></el-icon>\n          </el-button>\n        </template>\n      </YkPopover>\n    </div>\n    <div class=\"yk-body\" ref=\"body\" :class=\"{ 'can-scroll-left':canScrollLeft,'can-scroll-right':canScrollRight }\"\n      @scroll.passive=\"updateScroll\" :style=\"{ '--action-width':actionWidth + 'px' }\" :aria-busy=\"loading\" tabindex=\"0\">\n      <el-skeleton v-if=\"loading\" animated :rows=\"8\" class=\"yk-loading\" />\n      <table v-else ref=\"grid\" class=\"yk-grid\" :class=\"{ 'yk-compact-grid':compact }\"\n        :style=\"{ width:columnsWidth + 'px' }\">\n        <colgroup>\n          <col v-if=\"selectable\" :width=\"miniWidth\" />\n          <col v-if=\"$slots.detail\" :width=\"miniWidth\" />\n          <col v-for=\"c in visible\" :key=\"c.key\" :width=\"c.width\" />\n        </colgroup>\n        <thead class=\"yk-head\">\n          <tr>\n            <th class=\"yk-mini yk-align-center\" v-if=\"selectable\">\n              <el-checkbox :aria-label=\"tr('全选本页','Select page')\" :disabled=\"!rowsOnPage.length\"\n                :model-value=\"!!selected.length && selected.length === rowsOnPage.length\"\n                :indeterminate=\"!!selected.length && selected.length < rowsOnPage.length\"\n                @change=\"selectedIds = $event ? rowsOnPage.map(r => r.id) : []\" />\n            </th>\n            <th class=\"yk-mini yk-align-center\" v-if=\"$slots.detail\"><span class=\"sr\">{{ tr('展开','Expand') }}</span></th>\n            <th v-for=\"c in visible\" :key=\"c.key\" scope=\"col\" class=\"yk-heading\" :class=\"c.classes\" :style=\"c.style\"\n              :aria-sort=\"sort?.key === c.key ? (sort.direction === 1 ? 'ascending' : 'descending') : undefined\">\n              <div class=\"yk-heading-inner\" :class=\"{ 'yk-action-heading':c.actions }\">\n                <button v-if=\"c.sortable\" class=\"yk-sort\" :class=\"{ highlighted:sort?.key === c.key }\" @click=\"cycle(c.key)\">\n                  {{ c.label }}\n                  <svg width=\"12\" height=\"18\" viewBox=\"0 0 12 18\" aria-hidden=\"true\" fill=\"currentColor\">\n                    <path d=\"M1 7 6 1l5 6Z\" :opacity=\"sort?.key === c.key && sort.direction !== 1 ? .25 : 1\" />\n                    <path d=\"m1 11 5 6 5-6Z\" :opacity=\"sort?.key === c.key && sort.direction !== -1 ? .25 : 1\" />\n                  </svg>\n                </button>\n                <template v-else>{{ c.label }}</template>\n                <YkColumnFilter v-if=\"c.filterable\" :model-value=\"headers[c.key] ?? []\" :options=\"c.options\" :label=\"c.label\"\n                  @update:model-value=\"headers[c.key] = $event\" />\n              </div>\n            </th>\n          </tr>\n        </thead>\n        <tbody :key=\"revision\">\n          <template v-for=\"row in rowsOnPage\" :key=\"row.id\">\n            <tr class=\"yk-row\" :class=\"{ chosen:selectedIds.includes(row.id) }\">\n              <td v-if=\"selectable\" class=\"yk-mini yk-align-center\">\n                <el-checkbox :model-value=\"selectedIds.includes(row.id)\" :aria-label=\"tr('选择 ','Select ') + row.id\" @change=\"select(row.id,!!$event)\" />\n              </td>\n              <td v-if=\"$slots.detail\" class=\"yk-mini yk-align-center\">\n                <el-button text circle size=\"small\" :icon=\"ArrowRight\" class=\"yk-expand\" :aria-expanded=\"expanded === row.id\"\n                  :aria-label=\"tr('展开详情 ','Expand details ') + row.id\" @click=\"expanded = expanded === row.id ? '' : row.id\" />\n              </td>\n              <td v-for=\"c in visible\" :key=\"c.key\" class=\"yk-cell\" :class=\"c.classes\" :style=\"c.style\">\n                <slot :name=\"'cell-' + c.key\" :row=\"row\">{{ c.value?.(row) }}</slot>\n              </td>\n            </tr>\n            <tr v-if=\"$slots.detail\" :inert=\"expanded !== row.id\">\n              <td class=\"yk-detail\" :colspan=\"visible.length + (selectable ? 2 : 1)\">\n                <div class=\"yk-reveal\" :class=\"{ shown:expanded === row.id }\">\n                  <div class=\"yk-clip\"><div class=\"yk-detail-inner\"><slot name=\"detail\" :row=\"row\" /></div></div>\n                </div>\n              </td>\n            </tr>\n          </template>\n        </tbody>\n      </table>\n      <el-empty v-if=\"!loading && !rowsOnPage.length\" :image-size=\"76\" :description=\"emptyText ?? tr('暂无数据','No data')\" />\n    </div>\n    <footer class=\"yk-pager\">\n      <span class=\"ops-note\">{{ tr('共计','Total') }} {{ filtered.length }}</span>\n      <YkSelect v-model=\"size\" :options=\"sizes\" :label=\"tr('每页条数','Page size')\" />\n      <el-pagination v-model:current-page=\"page\" :page-size=\"+size\" :total=\"filtered.length\" layout=\"prev, pager, next\"\n        :size=\"viewport < 600 ? 'small' : 'default'\" :pager-count=\"5\" />\n    </footer>\n  </section>\n</template>\n",
  'src/components/TabsView.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Close, CircleClose, DArrowLeft, DArrowRight, FullScreen, MoreFilled,
  Refresh, Remove, ScaleToOriginal, TopRight } from '@element-plus/icons-vue'
import type { WorkspaceTab } from '../domain'
import { useLabels } from '../composables/useLabels'
import YkPopover from '../components/YkPopover.vue'

const props = defineProps<{ tabs:WorkspaceTab[]; pins:string[]; home:string }>()
const emit = defineEmits<{ close:[ids:string[],destination?:string]; refresh:[path:string]; pin:[id:string] }>()
const { title,tr,state } = useLabels()
const route = useRoute(), router = useRouter()
const strip = ref<HTMLElement>(), menu = ref<HTMLElement>()
const fullscreen = ref(false)
const popup = shallowRef<{ tab:WorkspaceTab; anchor:HTMLElement | { x:number; y:number } }>()
const pinPath = 'M15 3l6 6-3 1-4 5v4l-9-9h4l5-4zM9.5 14.5 3 21'
const pinned = (tab:WorkspaceTab) => props.pins.includes(tab.id)
const closable = (tab:WorkspaceTab) => !pinned(tab) && props.tabs.length > 1
function closeTab(tab:WorkspaceTab) {
  if (closable(tab)) emit('close',[tab.id])
}
function openMenu(tab:WorkspaceTab, anchor:HTMLElement | { x:number; y:number }) {
  popup.value = { tab,anchor }
  nextTick(() => menu.value?.querySelector<HTMLElement>('.tab-command')?.focus({ preventScroll:true }))
}
function more(event: MouseEvent) {
  const tab = props.tabs.find(t => t.path === route.path)
  if (popup.value) popup.value = undefined
  else if (tab) openMenu(tab,event.currentTarget as HTMLElement)
}
const commands = computed(() => {
  if (!popup.value) return []
  const { tab } = popup.value
  const index = props.tabs.indexOf(tab)
  const removable = (items:WorkspaceTab[]) => items.filter(t => !pinned(t)).map(t => t.id)
  const left = removable(props.tabs.slice(0,index))
  const right = removable(props.tabs.slice(index+1))
  const others = [...left,...right]
  const all = removable(props.tabs.filter(t => t.path !== props.home))
  return [
    { label:tr('刷新当前页','Refresh page'), icon:Refresh, run:() => emit('refresh',tab.path) },
    { label:pinned(tab) ? tr('取消固定','Unpin tab') : tr('固定标签','Pin tab'), run:() => emit('pin',tab.id) },
    { label:tr('关闭当前','Close tab'), icon:Close, divider:true, disabled:!closable(tab), run:() => closeTab(tab) },
    { label:tr('关闭其他','Close others'), icon:Remove, disabled:!others.length, run:() => emit('close',others,tab.path) },
    { label:tr('关闭左侧','Close to the left'), icon:DArrowLeft, disabled:!left.length, run:() => emit('close',left) },
    { label:tr('关闭右侧','Close to the right'), icon:DArrowRight, disabled:!right.length, run:() => emit('close',right) },
    { label:tr('关闭全部','Close all'), icon:CircleClose, run:() => emit('close',all,props.home) },
    { label:fullscreen.value ? tr('退出全屏','Exit fullscreen') : tr('内容区全屏','Content fullscreen'),
      icon:fullscreen.value ? ScaleToOriginal : FullScreen, divider:true, run:() => { fullscreen.value = !fullscreen.value } },
    { label:tr('在新标签页打开','Open in new tab'), icon:TopRight,
      run:() => window.open(router.resolve(tab.path).href,'_blank','noopener,noreferrer') }
  ]
})
function moveFocus(event:KeyboardEvent) {
  const items = Array.from(menu.value?.querySelectorAll<HTMLElement>('.tab-command:not(:disabled)') ?? [])
  const index = items.indexOf(document.activeElement as HTMLElement)
  const delta = event.key === 'ArrowDown' ? 1 : -1
  items[(index + delta + items.length) % items.length]?.focus()
}
function scrollTabs(event:WheelEvent) {
  const list = strip.value
  if (!list || list.scrollWidth <= list.clientWidth || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
  event.preventDefault()
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1
  const reduced = state.value.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches
  list.scrollBy({ left:event.deltaY * unit, behavior:reduced ? 'instant' : 'smooth' })
}
watch([() => route.path,() => props.tabs], () => {
  popup.value = undefined
  nextTick(() => strip.value?.querySelector('.tab.active')?.scrollIntoView({ block:'nearest',inline:'nearest' }))
}, { immediate:true })
function escape(event:KeyboardEvent) {
  if (!fullscreen.value || event.key !== 'Escape' || event.defaultPrevented || popup.value) return
  // 抽屉关闭后可能仍留在 DOM 中，只有可见的上层控件优先处理 Esc。
  const layers = document.querySelectorAll('.yk-table-fullscreen, [role="dialog"][aria-modal="true"], .yk-trigger[aria-expanded="true"]')
  if (![...layers].some(el => el.getClientRects().length)) fullscreen.value = false
}
onMounted(() => window.addEventListener('keydown',escape))
onBeforeUnmount(() => window.removeEventListener('keydown',escape))
</script>
<template>
  <div class="workspace-bar" :class="{ 'content-fullscreen':fullscreen }">
    <div class="tabs" ref="strip" @wheel="scrollTabs">
      <div v-for="tab in tabs" :key="tab.id" class="tab" :class="{ active:route.path === tab.path, pinned:pinned(tab) }"
        @contextmenu.prevent="openMenu(tab,{ x:$event.clientX,y:$event.clientY })"
        @keydown.shift.f10.prevent="openMenu(tab,$event.currentTarget as HTMLElement)"
        @mousedown.middle.prevent @auxclick.middle.prevent="closeTab(tab)">
        <router-link class="tab-label" :to="tab.path" aria-haspopup="menu">
          <svg v-if="pinned(tab)" class="tab-pin" viewBox="0 0 24 24" role="img" :aria-label="tr('已固定','Pinned')">
            <path :d="pinPath" />
          </svg>
          <span class="tab-title">{{ title(tab) }}</span>
        </router-link>
        <el-button v-if="!pinned(tab)" text circle size="small" :icon="Close" :disabled="!closable(tab)"
          :aria-label="tr('关闭 ','Close ') + title(tab)" @click="closeTab(tab)" />
      </div>
    </div>
    <el-button text circle :icon="Refresh" :aria-label="tr('刷新标签','Refresh tab')" @click="emit('refresh',route.path)" />
    <el-button v-if="fullscreen" text circle :icon="ScaleToOriginal" :aria-label="tr('退出全屏','Exit fullscreen')" @click="fullscreen=false" />
    <el-button text circle :icon="MoreFilled" :aria-label="tr('标签操作','Tab actions')" aria-haspopup="menu"
      :aria-expanded="!!popup" @click="more" />
    <YkPopover v-if="popup" :anchor="popup.anchor" @close="popup=undefined">
      <div ref="menu" role="menu" :aria-label="title(popup.tab)" class="tab-menu" @contextmenu.prevent
        @keydown.down.prevent="moveFocus" @keydown.up.prevent="moveFocus">
        <template v-for="command in commands" :key="command.label">
          <div v-if="command.divider" class="tab-divider" role="separator"></div>
          <el-button class="tab-command" text role="menuitem" :disabled="command.disabled"
            @click="command.run(); popup=undefined">
            <el-icon v-if="command.icon" :size="16"><component :is="command.icon" /></el-icon>
            <svg v-else class="tab-pin" viewBox="0 0 24 24" aria-hidden="true"><path :d="pinPath" /></svg>
            <span class="tab-command-text">{{ command.label }}</span>
          </el-button>
        </template>
      </div>
    </YkPopover>
  </div>
</template>
`,
  'src/components/ResetDemo.vue': String.raw`<script setup lang="ts">
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const admin = useAdmin()
const { tr } = useLabels()
</script>
<template>
  <el-popconfirm v-if="admin.role?.id === 'super_admin'" width="260"
    :title="tr('清除本机订单、配置和日志，恢复示例？','Erase local orders, settings and logs and restore defaults?')" @confirm="admin.resetDemoData">
    <template #reference><el-button type="danger" plain>{{ tr('重置演示数据','Reset demo data') }}</el-button></template>
  </el-popconfirm>
</template>
`,
  'src/views/SettingsView.vue': String.raw`<script setup lang="ts">
import { reactive,watch } from 'vue'
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'
import { usePermission } from '../composables/usePermission'
import { useLabels } from '../composables/useLabels'
import ResetDemo from '../components/ResetDemo.vue'
const admin = useAdmin()
const { can } = usePermission()
const { tr,notify } = useLabels()
const draft = reactive({ ...admin.db.settings })
watch(() => admin.db.settings, settings => Object.assign(draft,settings))
</script>
<template>
  <el-form class="ops-card stack" label-position="top" :disabled="!can('settings:manage')" @submit.prevent="notify(admin.saveSettings(draft))">
    <h2 class="ops-heading">{{ tr('工作空间','Workspace') }}</h2>
    <div class="pair">
      <el-form-item :label="tr('应用名称','Application name')"><el-input v-model.trim="draft.name" maxlength="50" /></el-form-item>
      <el-form-item :label="tr('每页订单数','Orders per page')"><el-input-number v-model="draft.pageSize" :min="1" :max="100" :precision="0" /></el-form-item>
    </div>
    <h2 class="ops-heading">{{ tr('安全与通知','Security & notifications') }}</h2>
    <div class="pair">
      <el-form-item :label="tr('闲置退出（分钟，0 关闭）','Idle sign-out (minutes, 0 disables)')">
        <el-input-number v-model="draft.idle" :min="0" :max="1440" :precision="0" />
      </el-form-item>
      <el-form-item :label="tr('操作成功通知','Success notifications')"><el-switch v-model="draft.notifications" /></el-form-item>
      <el-form-item :label="tr('页面水印','Page watermark')">
        <el-switch v-model="draft.watermark" :aria-label="tr('页面水印','Page watermark')" />
        <span class="ops-note watermark-hint">{{ tr('显示姓名、角色和日期','Show name, role and date') }}</span>
      </el-form-item>
    </div>
    <div class="ops-note">{{ tr('接口地址','API URL') }} · {{ config.baseUrl }}<br>
      {{ tr('CSV 导出','CSV export') }} · {{ tr('按角色权限开放','Available by role permission') }}</div>
    <div class="actions">
      <el-button type="primary" native-type="submit" v-permission="'settings:manage'">{{ tr('保存设置','Save settings') }}</el-button>
      <ResetDemo />
    </div>
  </el-form>
</template>

<style scoped>
.watermark-hint { margin-inline-start:.6rem; }
</style>
`,
  'src/views/UsersView.vue': "<script setup lang=\"ts\">\nimport { computed, onDeactivated, ref, watch } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport { CopyDocument, Expand, Fold, Plus } from '@element-plus/icons-vue'\nimport { useAdmin } from '../stores/admin'\nimport { useNarrow } from '../composables/useNarrow'\nimport { useLabels } from '../composables/useLabels'\nimport { usePermission } from '../composables/usePermission'\nimport type { Account } from '../domain'\nimport DepartmentTree from '../components/DepartmentTree.vue'\nimport YkSelect from '../components/YkSelect.vue'\nimport { useDepartments } from '../composables/useDepartments'\nimport { useDict } from '../composables/useDict'\nimport YkDataTable from '../components/YkDataTable.vue'\nimport YkRowActions from '../components/YkRowActions.vue'\nimport type { Column, Filter, RowAction } from '../components/dataTable'\n\ndefineProps<{ pageId:string }>()\nconst admin = useAdmin()\nconst { en,tr,title,roleName,notify } = useLabels()\nconst { can } = usePermission()\nconst roles = computed<[string,string][]>(() => admin.db.roles.map(r => [r.id,title(r)]))\nconst userStatus = useDict('user_status')\nconst statuses = userStatus.options\nconst { flat,subtree,name } = useDepartments()\nconst selected = ref('')\nconst collapsed = ref(false), mobileTree = ref(false)\nconst workspace = ref<HTMLElement>()\nconst narrow = useNarrow(workspace,850)\nwatch(narrow,() => { mobileTree.value = false })\nonDeactivated(() => { mobileTree.value = false })\nwatch(flat,rows => {\n  if (!rows.some(d => d.id === selected.value)) selected.value = ''\n})\nconst users = computed(() => {\n  if (!selected.value) return admin.db.users\n  const ids = subtree(selected.value)\n  return admin.db.users.filter(u => ids.has(u.departmentId))\n})\nconst status = (user:Account) => user.active ? 'active' : 'disabled'\nconst filters = computed<Filter<Account>[]>(() => [\n  { key:'q', label:tr('用户','User'), type:'text', placeholder:tr('姓名或邮箱','Name or email'), value:u => u.name + ' ' + u.email },\n  { key:'role', label:tr('角色','Role'), type:'select', placeholder:tr('全部角色','All roles'), options:roles.value, value:u => u.role },\n  { key:'status', label:tr('账户状态','Account status'), type:'select', placeholder:tr('全部状态','All statuses'), options:statuses.value, value:status }\n])\nconst columns = computed<Column<Account>[]>(() => [\n  { key:'name', kind:'text', label:tr('用户','User'), width:220, sortable:true, filterable:true, value:u => u.name,\n    exportFields:[{ label:tr('姓名','Name'),value:u => u.name },{ label:tr('邮箱','Email'),value:u => u.email }] },\n  { key:'department', kind:'text', label:tr('部门','Department'), width:152, sortable:true, value:u => name(u.departmentId) },\n  { key:'role', kind:'text', label:tr('角色','Role'), width:145, filterable:true, options:roles.value, value:u => u.role,\n    exportValue:u => roleName(u.role) },\n  { key:'active', kind:'switch', label:tr('用户状态','Status'), width:150, filterable:true, options:statuses.value, value:status,\n    exportValue:u => userStatus.label(status(u)) },\n  { key:'actions', kind:'actions', label:tr('操作','Actions'), width:215, compactWidth:en.value ? 162 : 136 }\n])\nfunction batchActions(rows:Account[],clear:()=>void):RowAction[] {\n  return [true,false].map(active => ({\n    key:active ? 'enable' : 'disable',permission:'users:manage',\n    label:active ? tr('批量启用','Batch enable') : tr('批量停用','Batch disable'),\n    run:() => {\n      const count = admin.setUsersActive(rows.map(u => u.id),active)\n      if (count === false) return void notify(false)\n      const skipped = rows.length - count\n      const message = active ? tr(`已启用 ${count} 个账户`,`Enabled ${count} accounts`) : tr(`已停用 ${count} 个账户`,`Disabled ${count} accounts`)\n      ElMessage({ type:count ? 'success' : 'info', message:message + (skipped ? tr(`，跳过 ${skipped} 个`,`, skipped ${skipped}`) : '') })\n      clear()\n    }\n  }))\n}\nfunction userActions(row:Account):RowAction[] {\n  return [\n    { key:'edit',label:tr('编辑','Edit'),permission:'users:manage',run:() => edit(row) },\n    { key:'login',label:tr('以此身份登录','Sign in as user'),permission:'users:manage',\n      disabled:!row.active || row.id === admin.user?.id,run:() => admin.signIn(row.id) }\n  ]\n}\nconst open = ref(false)\nconst draft = ref<Account>()\nconst originalDepartment = computed(() => admin.db.users.find(u => u.id === draft.value?.id)?.departmentId)\nconst departments = computed<[string,string][]>(() => flat.value\n  .filter(d => d.status === 'enabled' || d.id === originalDepartment.value)\n  .map(d => [d.id,'　'.repeat(d.depth) + name(d.id) + (d.status === 'disabled' ? tr('（停用）',' (disabled)') : '')]))\nfunction edit(u?: Account) {\n  draft.value = u ? { ...u } : { id:'',name:'',email:'',active:true,departmentId:'',role:admin.db.roles.at(-1)!.id }\n  if (!u) draft.value.departmentId = departments.value.find(([id]) => id === selected.value)?.[0] ?? departments.value[0]?.[0] ?? ''\n  open.value = true\n}\nfunction submit() {\n  if (draft.value && notify(admin.saveUser(draft.value))) open.value = false\n}\n</script>\n<template>\n  <div ref=\"workspace\" class=\"yk-fill users-workspace\">\n    <div v-if=\"!narrow\" class=\"tree-slot\" :class=\"{ collapsed }\" :inert=\"collapsed\">\n      <aside class=\"ops-card tree-card\">\n        <header class=\"section-heading\">\n          <h2 class=\"ops-heading\">{{ tr('部门','Departments') }}</h2>\n          <el-button text circle :icon=\"Fold\" :aria-label=\"tr('收起部门树','Collapse departments')\" :aria-expanded=\"true\" @click=\"collapsed = true\" />\n        </header>\n        <DepartmentTree v-model=\"selected\" />\n      </aside>\n    </div>\n    <YkDataTable table-key=\"users\" :rows=\"users\" :columns=\"columns\" :filters=\"filters\"\n      :selectable=\"can('users:manage')\" export-permission=\"users:manage\" @exported=\"admin.log('users','导出 CSV','Export CSV',String($event))\"\n      :page-size=\"admin.db.settings.pageSize\" :empty-text=\"tr('没有匹配的用户','No matching users')\">\n      <template #toolbar>\n        <el-button v-if=\"narrow || collapsed\" :icon=\"Expand\" :aria-expanded=\"mobileTree\" :aria-label=\"tr('展开部门树','Expand departments')\"\n          @click=\"narrow ? mobileTree = true : collapsed = false\">{{ tr('部门','Departments') }}</el-button>\n        <el-button type=\"primary\" v-auth=\"'users:manage'\" :icon=\"Plus\" @click=\"edit()\">{{ tr('新建用户','Create user') }}</el-button>\n        <el-tag v-if=\"selected\" class=\"department-filter\" closable @close=\"selected = ''\"><span class=\"department-filter-text\" :title=\"name(selected)\">{{ name(selected) }}</span></el-tag>\n      </template>\n      <template #batch=\"{ selected:accounts,clearSelection,inlineLimit }\">\n        <YkRowActions :actions=\"batchActions(accounts,clearSelection)\" :inline-limit=\"inlineLimit\" />\n      </template>\n      <template #cell-name=\"{ row }\">\n        <b>{{ row.name }}</b>\n        <div class=\"ops-note\"><button class=\"ops-copy\" v-copy=\"row.email\" :title=\"tr('复制邮箱','Copy email')\" :aria-label=\"tr('复制邮箱 ','Copy email ') + row.email\">\n          {{ row.email }}<el-icon class=\"copy-icon\"><CopyDocument /></el-icon>\n        </button></div>\n      </template>\n      <template #cell-role=\"{ row }\">{{ roleName(row.role) }}</template>\n      <template #cell-active=\"{ row }\">\n        <div class=\"user-status\">\n          <span class=\"order-tag\" :data-tone=\"userStatus.tone(status(row))\">{{ userStatus.label(status(row)) }}</span>\n          <el-switch v-auth=\"'users:manage'\" :model-value=\"row.active\" :aria-label=\"row.name\" :disabled=\"!can('users:manage') || row.id === '0'\"\n            @change=\"notify(admin.saveUser({ ...row,active:!row.active }))\" />\n        </div>\n      </template>\n      <template #cell-actions=\"{ row }\">\n        <YkRowActions :actions=\"userActions(row)\" />\n      </template>\n    </YkDataTable>\n  </div>\n  <el-drawer v-if=\"narrow && $route.meta.id === pageId\" v-model=\"mobileTree\" :title=\"tr('部门','Departments')\"\n    direction=\"ltr\" size=\"min(88vw,320px)\" append-to-body>\n    <DepartmentTree v-model=\"selected\" @update:model-value=\"mobileTree = false\" />\n  </el-drawer>\n  <el-dialog v-if=\"$route.meta.id === pageId\" v-model=\"open\" width=\"min(92vw,460px)\" :title=\"draft?.id ? tr('编辑用户','Edit user') : tr('新建用户','Create user')\" append-to-body>\n    <el-form v-if=\"draft\" label-position=\"top\" @submit.prevent=\"submit\">\n      <el-form-item :label=\"tr('姓名','Name')\"><el-input v-model.trim=\"draft.name\" maxlength=\"40\" /></el-form-item>\n      <el-form-item :label=\"tr('邮箱（不可重复）','Email (unique)')\"><el-input v-model.trim=\"draft.email\" maxlength=\"120\" /></el-form-item>\n      <el-form-item :label=\"tr('角色','Role')\">\n        <el-input v-if=\"draft.id === '0'\" :model-value=\"roleName(draft.role)\" disabled />\n        <YkSelect v-else v-model=\"draft.role\" class=\"ops-form-select\" :options=\"roles\" :label=\"tr('角色','Role')\" />\n      </el-form-item>\n      <el-form-item :label=\"tr('部门','Department')\">\n        <YkSelect v-if=\"departments.length\" v-model=\"draft.departmentId\" class=\"ops-form-select\" :options=\"departments\" :label=\"tr('部门','Department')\" />\n        <span v-else class=\"ops-note\">{{ tr('请先启用一个部门','Enable a department first') }}</span>\n      </el-form-item>\n      <el-button native-type=\"submit\" type=\"primary\" :disabled=\"!departments.some(([id]) => id === draft?.departmentId)\" v-auth=\"'users:manage'\">{{ tr('保存','Save') }}</el-button>\n    </el-form>\n  </el-dialog>\n</template>\n\n<style scoped>\n.users-workspace { display:flex; min-width:0; --tree-width:clamp(240px,17vw,300px); }\n.tree-slot {\n  flex:none; width:calc(var(--tree-width) + var(--ops-gutter)); min-height:0;\n  transition:width var(--nav-motion),opacity var(--nav-motion);\n}\n.tree-slot.collapsed { width:0; opacity:0; pointer-events:none; }\n.tree-card {\n  display:flex; flex-direction:column; gap:.8rem; height:100%; width:var(--tree-width);\n  padding:min(1rem,var(--card-padding)); font-size:.87rem;\n}\n.department-filter-text { display:block; overflow:hidden; text-overflow:ellipsis; max-width:min(12rem,42vw); }\n.user-status { display:flex; gap:.45rem; align-items:center; justify-content:center; }\n@media (max-height:520px) { .users-workspace { min-height:22rem; } }\n</style>\n",
  'src/views/RolesView.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { Plus } from '@element-plus/icons-vue'
import { codes, type Role } from '../domain'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Filter, RowAction } from '../components/dataTable'

defineProps<{ pageId:string }>()
const admin = useAdmin()
const { en,tr,title,label,notify } = useLabels()
const { can } = usePermission()
const open = ref(false), creating = ref(false)
const draft = ref<Role>({ id:'',zh:'',en:'',permissions:[] })
const locked = computed(() => !can('roles:manage') || (!creating.value && draft.value.id === 'super_admin'))
const groups = computed(() => {
  const result = new Map<string,string[]>()
  for (const code of new Set([...codes,...admin.db.menus.map(m => m.permission),...draft.value.permissions])) {
    const name = codes.includes(code) ? code.split(':')[0]! : 'pages'
    result.set(name,[...(result.get(name) ?? []),code])
  }
  return result
})
function edit(role?: Role) {
  creating.value = !role
  draft.value = role ? { ...role, permissions:[...role.permissions] } : { id:'',zh:'',en:'',permissions:[] }
  if (role?.id === 'super_admin') draft.value.permissions = [...groups.value.values()].flat()
  open.value = true
}
function submit() {
  if (!locked.value && notify(admin.saveRole(draft.value,creating.value))) open.value = false
}
const actions = computed<Record<string,string>>(() => ({
  read:tr('读取','Read'), write:tr('写入','Write'),
  view:tr('查看','View'), manage:tr('管理','Manage'), create:tr('创建','Create'),
  approve:tr('确认收款','Approve'), ship:tr('发货及完成','Ship and complete'),
  refund:tr('退款','Refund'), export:tr('导出','Export')
}))
const memberCounts = computed(() => {
  const counts = new Map<string,number>()
  for (const user of admin.db.users) counts.set(user.role,(counts.get(user.role) ?? 0) + 1)
  return counts
})
const members = (id:string) => memberCounts.value.get(id) ?? 0
function roleActions(row:Role):RowAction[] {
  const inspect = row.id === 'super_admin' || !can('roles:manage')
  return [
    { key:'permissions',permission:inspect ? 'roles:view' : 'roles:manage',kind:inspect ? 'view' : 'workflow',label:inspect ? tr('查看','Inspect') : tr('编辑权限','Edit permissions'),
      run:() => edit(row) },
    { key:'delete',kind:'danger',permission:'roles:manage',label:tr('删除','Delete'),visible:row.id !== 'super_admin',
      disabled:!!members(row.id),confirm:tr('删除角色？','Delete role?'),run:() => admin.deleteRole(row.id) }
  ]
}
const filters = computed<Filter<Role>[]>(() => [
  { key:'q', label:tr('角色','Role'), type:'text', placeholder:tr('角色名称或标识','Role name or ID'), value:r => [r.zh,r.en,r.id].join(' ') },
  { key:'members', label:tr('成员','Members'), type:'select', placeholder:tr('成员分配情况','Assignment'),
    options:[['assigned',tr('有成员','Assigned')],['empty',tr('无成员','Unassigned')]], value:r => members(r.id) ? 'assigned' : 'empty' },
  { key:'code', label:tr('权限','Permissions'), type:'text', placeholder:tr('搜索权限标识','Permission ID'),
    value:r => (r.id === 'super_admin' ? [...codes,...admin.db.menus.map(m => m.permission)] : r.permissions).join(' ') }
])
const columns = computed<Column<Role>[]>(() => [
  { key:'role', kind:'text', label:tr('角色','Role'), width:215, sortable:true, filterable:true, value:r => title(r) },
  { key:'members', kind:'number', label:tr('成员','Members'), width:130, sortable:true, value:r => members(r.id) },
  { key:'permissions', kind:'number', label:tr('权限','Permissions'), width:140, value:r => r.id === 'super_admin' ? tr('全部','All') : r.permissions.length },
  { key:'actions', kind:'actions', label:tr('操作','Actions'), width:230, compactWidth:en.value ? 168 : 120 }
])
</script>
<template>
  <YkDataTable table-key="roles" :rows="admin.db.roles" :columns="columns" :filters="filters"
    :page-size="admin.db.settings.pageSize" :empty-text="tr('没有匹配的角色','No matching roles')">
    <template #toolbar>
      <el-button type="primary" :icon="Plus" v-auth="'roles:manage'" @click="edit()">{{ tr('创建角色','Create role') }}</el-button>
      <span class="ops-note">{{ tr('删除前请先转移成员。超级管理员保留全部权限。','Reassign members before deletion. Super Admin retains all permissions.') }}</span>
    </template>
    <template #cell-role="{ row }"><strong>{{ title(row) }}</strong><div class="ops-note">{{ row.id }}</div></template>
    <template #cell-actions="{ row }">
      <YkRowActions :actions="roleActions(row)" />
    </template>
  </YkDataTable>
  <el-drawer v-if="$route.meta.id === pageId" v-model="open" size="min(94vw,650px)" :title="tr('权限矩阵','Permission matrix')" append-to-body>
    <el-form :disabled="locked" label-position="top" @submit.prevent="submit">
      <el-form-item :label="tr('角色标识（小写字母开头）','Role ID (start with a lowercase letter)')">
        <el-input v-model.trim="draft.id" :disabled="!creating" maxlength="48" />
      </el-form-item>
      <div class="pair">
        <el-form-item label="简体中文"><el-input v-model.trim="draft.zh" maxlength="40" /></el-form-item>
        <el-form-item label="English"><el-input v-model.trim="draft.en" maxlength="40" /></el-form-item>
      </div>
      <el-checkbox-group v-model="draft.permissions">
        <div class="matrix-row" v-for="[name,list] in groups" :key="name">
          <strong>{{ label(name) }}</strong>
          <div class="actions"><el-checkbox v-for="code in list" :key="code" :value="code">
          {{ codes.includes(code) ? actions[code.split(':')[1]!] : '' }} <span class="ops-note">{{ code }}</span></el-checkbox></div>
        </div>
      </el-checkbox-group>
    </el-form>
    <template #footer><el-button v-if="!locked" type="primary" v-auth="'roles:manage'" @click="submit">{{ tr('保存','Save') }}</el-button></template>
  </el-drawer>
</template>
`,
  'src/views/MenusView.vue': String.raw`<script setup lang="ts">
import { useRouter } from 'vue-router'
import { configurable, editSchema } from '../builder/schema'
import { computed, ref } from 'vue'
import { ArrowUp, ArrowDown, Plus } from '@element-plus/icons-vue'
import { builtin, basePermission, icons, templates, validMenu, type MenuEntry, type View } from '../domain'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import { useAdmin } from '../stores/admin'
import YkSelect from '../components/YkSelect.vue'
import ResetDemo from '../components/ResetDemo.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { RowAction } from '../components/dataTable'
import { useNarrow } from '../composables/useNarrow'
import { useActionWidth } from '../composables/useActionWidth'
defineProps<{ pageId:string }>()
const menuCard = ref<HTMLElement>()
const actionWidth = useActionWidth(menuCard)
const narrow = useNarrow(menuCard,500)
const router = useRouter()
const admin = useAdmin()
const { tr,title,notify } = useLabels()
const { can } = usePermission()
const menus = computed(() => [...admin.db.menus].sort((a,b) => a.sort-b.sort))
const views = (Object.keys(builtin) as View[]).filter(key => key !== 'PageBuilderView').concat(...templates).map(key => [key,key] as const)
const iconOptions = (Object.keys(icons) as (keyof typeof icons)[]).map(key => [key,key] as const)
const open = ref(false)
const draft = ref<MenuEntry>()
function menuActions(row:MenuEntry):RowAction[] {
  return [
    { key:'edit',label:tr('编辑','Edit'),permission:'menus:manage',run:() => edit(row) },
    { key:'builder',label:tr('在构建器中编辑','Open in Builder'),permission:'menus:manage',
      visible:configurable(row) || !!admin.db.pageSchemas[row.id],run:() => {
        admin.importPage(editSchema(row,admin.db.pageSchemas[row.id]),row.id)
        void router.push('/system/page-builder')
      } },
    { key:'delete',kind:'danger',label:tr('删除','Delete'),permission:'menus:manage',disabled:row.id === 'MenusView' || row.component === 'PageBuilderView',
      confirm:tr('删除菜单和页面记录？','Delete page and records?'),run:() => admin.deleteMenu(row) }
  ]
}
function edit(entry?: MenuEntry) {
  draft.value = entry ? { ...entry } : {
    id:'', zh:'', en:'', path:'/custom/', component:'ConfigurableKpiPage', icon:'DataAnalysis',
    sort:(menus.value.at(-1)?.sort ?? 0)+10, visible:true, keepAlive:true, permission:'custom:kpi'
  }
  open.value = true
}
function submit() {
  if (draft.value && notify(admin.saveMenu(draft.value))) open.value = false
}
</script>
<template>
  <section ref="menuCard" class="ops-card ops-menu-card">
    <div class="section-heading">
      <el-button type="primary" :icon="Plus" v-auth="'menus:manage'" @click="edit()">{{ tr('新增页面','Add page') }}</el-button>
      <ResetDemo />
    </div>
    <!-- 固定列切换遮挡底色时必须立即生效，避免默认的单元格过渡短暂透出下层文字。 -->
    <el-table :data="menus" class="ops-menu-table" :cell-style="{ transition:'none' }">
      <el-table-column :label="tr('页面','Page')" min-width="175">
        <template #default="{ row }">
          <div class="actions"><el-icon><component :is="icons[row.icon as keyof typeof icons]" /></el-icon>
            <router-link class="ops-link" :to="row.path">{{ title(row) }}</router-link>
          </div>
          <div class="ops-note">{{ row.path }}</div>
        </template>
      </el-table-column>
      <el-table-column :label="tr('组件与权限','View & permission')" min-width="191">
        <template #default="{ row }">{{ row.component }}<div class="ops-note">{{ row.permission }}</div></template>
      </el-table-column>
      <el-table-column :label="tr('排序','Sort')" width="129" align="right">
        <template #default="{ row,$index }">
          {{ row.sort }}
          <el-button :icon="ArrowUp" circle text size="small" v-auth="'menus:manage'" :disabled="$index === 0" :aria-label="tr('上移','Move up')" @click="admin.moveMenu(row.id,-1)" />
          <el-button :icon="ArrowDown" circle text size="small" v-auth="'menus:manage'" :disabled="$index === menus.length-1" :aria-label="tr('下移','Move down')" @click="admin.moveMenu(row.id,1)" />
        </template>
      </el-table-column>
      <el-table-column v-for="field in (['visible','keepAlive'] as const)" :key="field" :label="field === 'visible' ? tr('显示','Visible') : tr('缓存','Cache')" width="82" align="center">
        <template #default="{ row }">
          <el-switch :model-value="row[field]" :disabled="!can('menus:manage')" :aria-label="title(row) + field" @change="admin.saveMenu({ ...row,[field]:!row[field] })" />
        </template>
      </el-table-column>
      <el-table-column :label="tr('操作','Actions')" :width="actionWidth ?? 140" fixed="right" align="left">
        <template #header="{ column }"><div class="yk-action-heading">{{ column.label }}</div></template>
        <template #default="{ row }"><YkRowActions :actions="menuActions(row)" :inline-limit="narrow ? 1 : 3" /></template>
      </el-table-column>
    </el-table>
    <p class="ops-note">{{ tr('隐藏仅影响导航。新权限可在角色矩阵中分配；内置页面同时校验原有查看权限。','Hidden pages remain routable. Assign new codes in Roles. Built-in views also require their own view permission.') }}</p>
    <p class="ops-note">{{ tr('所有打开的标签均保留页面状态，缓存选项仅作为菜单配置保存。','All open tabs retain their state. The cache flag is stored as menu metadata.') }}</p>
    <el-dialog v-if="$route.meta.id === pageId" v-model="open" :title="tr('页面配置','Page configuration')" width="min(94vw,620px)" append-to-body>
      <el-form v-if="draft" label-position="top" @submit.prevent="submit">
        <div class="pair">
          <el-form-item label="简体中文 · zh-CN"><el-input v-model.trim="draft.zh" maxlength="48" /></el-form-item>
          <el-form-item label="English · en-US"><el-input v-model.trim="draft.en" maxlength="48" /></el-form-item>
        </div>
        <el-form-item :label="tr('路由路径（小写且唯一）','Route path (lowercase, unique)')">
          <el-input v-model.trim="draft.path" :disabled="draft.component === 'PageBuilderView'" maxlength="120" placeholder="/custom/campaign-kpi" />
        </el-form-item>
        <el-form-item :label="tr('组件','Component')">
          <el-input v-if="draft.id === 'MenusView' || draft.component === 'PageBuilderView' || admin.db.pageSchemas[draft.id]" :model-value="draft.component" disabled />
          <YkSelect v-else v-model="draft.component" class="ops-form-select" :options="views" :label="tr('组件','Component')" />
        </el-form-item>
        <el-form-item :label="tr('权限码','Permission code') + (basePermission(draft.component) ? ' + ' + basePermission(draft.component) : '')">
          <el-input v-model.trim="draft.permission" :disabled="draft.component === 'PageBuilderView'" maxlength="80" placeholder="campaign:view" />
        </el-form-item>
        <div class="pair">
          <el-form-item :label="tr('图标','Icon')">
            <el-icon><component :is="icons[draft.icon]" /></el-icon>
            <YkSelect v-model="draft.icon" style="flex:1;margin-left:8px" class="ops-form-select" :options="iconOptions" :label="tr('图标','Icon')" />
          </el-form-item>
          <el-form-item :label="tr('排序','Sort')"><el-input-number v-model="draft.sort" :min="0" :precision="0" /></el-form-item>
          <el-checkbox v-model="draft.visible">{{ tr('显示在导航','Show in navigation') }}</el-checkbox>
          <el-checkbox v-model="draft.keepAlive">{{ tr('缓存页面','Keep alive') }}</el-checkbox>
        </div>
        <el-button type="primary" native-type="submit" v-auth="'menus:manage'" :disabled="!validMenu(draft,menus)">{{ tr('保存','Save') }}</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>
`,
  'src/views/AuditView.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import type { Audit } from '../domain'
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Filter, RowAction } from '../components/dataTable'

defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr,title,label,date,options } = useLabels()
const selected = ref<Audit>(), open = ref(false)
type AuditRow = Audit & { id:string }
// 同一毫秒内的批量操作可能有多条日志。以逆序位置区分，不改动存储格式。
const rows = computed<AuditRow[]>(() => admin.db.logs.map((log,index,logs) => ({
  ...log, id:log.time + '-' + (logs.length - index)
})))
const categories = computed(() => options(admin.db.logs.map(l => l.category),'').slice(1))
function auditActions(row:AuditRow):RowAction[] {
  return [{ key:'inspect',kind:'view',label:tr('查看','Inspect'),permission:'audit:view',
    run:() => { selected.value = row; open.value = true } }]
}
const filters = computed<Filter<AuditRow>[]>(() => [
  { key:'q', label:tr('日志','Event'), type:'text', placeholder:tr('搜索操作者、动作或对象','Actor, action or target'),
    value:l => [l.actor,l.target,l.role,title(l.action)].join(' ') },
  { key:'category', label:tr('事件类型','Event type'), type:'select', placeholder:tr('所有模块','All modules'),
    options:categories.value, value:l => l.category },
  { key:'time', label:tr('时间范围','Date range'), type:'date-range', value:l => l.time }
])
const columns = computed<Column<AuditRow>[]>(() => [
  { key:'time', kind:'time', label:tr('时间','Time'), width:210, sortable:true, value:l => l.time },
  { key:'actor', kind:'text', label:tr('操作者','Actor'), width:155, sortable:true, filterable:true, value:l => l.actor },
  { key:'category', kind:'text', label:tr('模块','Module'), width:135, filterable:true, options:categories.value, value:l => l.category },
  { key:'action', kind:'text', label:tr('动作','Action'), width:180, filterable:true, value:l => title(l.action) },
  { key:'details', kind:'actions', label:tr('详情','Details'), width:100, compactWidth:76 }
])
</script>
<template>
  <YkDataTable table-key="audit" :rows="rows" :columns="columns" :filters="filters"
    :page-size="admin.db.settings.pageSize" :empty-text="tr('暂无日志','No events')">
    <template #cell-time="{ row }">{{ date(row.time) }}</template>
    <template #cell-category="{ row }">{{ label(row.category) }}</template>
    <template #cell-details="{ row }">
      <YkRowActions :actions="auditActions(row)" />
    </template>
  </YkDataTable>
  <el-drawer v-if="$route.meta.id === pageId" v-model="open" size="min(92vw,460px)" :title="tr('事件详情','Event details')" append-to-body>
    <div v-if="selected" class="stack">
      <strong>{{ title(selected.action) }}</strong>
      {{ date(selected.time) }} · {{ label(selected.category) }}
      <div>{{ selected.actor }} · {{ selected.role }}</div>
      <div class="ops-note">{{ selected.target || '—' }}</div>
    </div>
  </el-drawer>
</template>
`,
  'src/components/OrderActions.vue': "<script setup lang=\"ts\">\nimport { computed } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport { workflow, type Sale } from '../domain'\nimport type { RowAction } from './dataTable'\nimport { useAdmin, mock } from '../stores/admin'\nimport { usePermission } from '../composables/usePermission'\nimport { useLabels } from '../composables/useLabels'\n\nconst props = defineProps<{ rows:Sale[]; batch?:boolean }>()\nconst emit = defineEmits<{ done:[] }>()\nconst admin = useAdmin()\nconst { can } = usePermission()\nconst { tr,title,notify } = useLabels()\nconst actions = computed<RowAction[]>(() => {\n  const result:RowAction[] = []\n  if (!mock) return result\n  for (const step of workflow) {\n    if (!can(step.code)) continue\n    // 混选按动作确定可操作集合，确认文案和写入共用同一批行，提交时 store 再校验。\n    const eligible = props.rows.filter(row => step.from.includes(row.status))\n    if (!eligible.length) continue\n    const label = props.batch ? tr('批量' + step.zh,'Batch ' + (step.to === 'paid' ? 'confirm payment' : step.en.toLowerCase())) : title(step)\n    result.push({\n      key:step.to,permission:step.code,label,kind:step.to === 'refunded' ? 'danger' : 'workflow',\n      confirm:props.batch ? tr(`对 ${eligible.length} 笔符合条件的订单执行「${label}」？`,\n        `${label} for ${eligible.length} eligible ${eligible.length === 1 ? 'order' : 'orders'}?`) : undefined,\n      run:() => {\n        if (!admin.transition(eligible,step.to)) return void notify(false)\n        if (props.batch) ElMessage.success(tr(`已更新 ${eligible.length} 笔订单`,`Updated ${eligible.length} orders`))\n        else notify()\n        emit('done')\n      }\n    })\n  }\n  return result\n})\n</script>\n<template>\n  <slot :actions=\"actions\">\n    <template v-for=\"action in actions\" :key=\"action.key\">\n      <el-popconfirm v-if=\"action.kind === 'danger'\" width=\"220\"\n        :title=\"tr('确认退款？','Confirm refund?')\" @confirm=\"action.run\">\n        <template #reference>\n          <el-button v-auth=\"action.permission\" type=\"danger\" plain>{{ action.label }}</el-button>\n        </template>\n      </el-popconfirm>\n      <el-button v-else v-auth=\"action.permission\" type=\"primary\" @click=\"action.run\">\n        {{ action.key === 'paid' ? tr('确认收款','Confirm payment') : action.label }}\n      </el-button>\n    </template>\n  </slot>\n</template>\n",
  'src/views/OrdersView.vue': "<script setup lang=\"ts\">\nimport { computed, ref, watch } from 'vue'\nimport { useRoute, useRouter } from 'vue-router'\nimport { CopyDocument, Plus } from '@element-plus/icons-vue'\nimport { ElMessage } from 'element-plus'\nimport OrderDetailDrawer from '../components/OrderDetailDrawer.vue'\nimport { useDict } from '../composables/useDict'\nimport YkSelect from '../components/YkSelect.vue'\nimport type { Sale } from '../domain'\nimport { mock,useAdmin } from '../stores/admin'\nimport { useLabels } from '../composables/useLabels'\nimport { usePermission } from '../composables/usePermission'\nimport OrderActions from '../components/OrderActions.vue'\nimport YkDataTable from '../components/YkDataTable.vue'\nimport YkRowActions from '../components/YkRowActions.vue'\nimport type { Column, Criteria, Filter, Option, RowAction } from '../components/dataTable'\n\nconst props = defineProps<{ pageId:string }>()\nconst admin = useAdmin()\nconst { en,tr,date,money,notify } = useLabels()\nconst { can,canAny } = usePermission()\nconst route = useRoute(), router = useRouter()\nconst query = ref<Criteria>({})\nconst detailId = ref<string>()\nconst detail = computed(() => admin.db.orders.find(o => o.id === detailId.value))\nconst drawer = ref(false), creating = ref(false)\nfunction inspect(row:Sale) {\n  detailId.value = row.id\n  drawer.value = true\n}\nfunction detailsAction(row:Sale):RowAction {\n  return { key:'details',kind:'view',label:tr('详情','Details'),permission:'orders:view',run:() => inspect(row) }\n}\nconst buyer = ref(''), amount = ref(100), source = ref('web')\nconst orderStatus = useDict('order_status')\nconst channel = useDict('order_channel')\nconst statuses = orderStatus.options\nconst sources = channel.options\nwatch(sources,options => {\n  if (!options.some(([value]) => value === source.value)) source.value = options[0]?.[0] ?? ''\n}, { immediate:true })\n// 补充维度仅用于演示。保留原始订单对象，状态流转依赖 store 中的对象身份。\nconst payments = computed<Option[]>(() => [\n  ['wechat',tr('微信支付','WeChat Pay')],['alipay',tr('支付宝','Alipay')],['card',tr('银行卡','Bank card')]\n])\nconst owners:Option[] = ['林晓','陈宇','沈晴','苏禾'].map(name => [name,name])\nconst cities = computed<Option[]>(() => [\n  ['sh',tr('上海','Shanghai')],['sz',tr('深圳','Shenzhen')],['hz',tr('杭州','Hangzhou')],\n  ['bj',tr('北京','Beijing')],['cd',tr('成都','Chengdu')]\n])\nfunction dimension(row:Sale, list:Option[]) {\n  let hash = 0\n  for (const ch of row.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0\n  return list[hash % list.length]!\n}\nconst filters = computed<Filter<Sale>[]>(() => [\n  { key:'q',label:tr('订单','Order'),type:'text',placeholder:tr('搜索订单号或客户','Order ID or customer'),value:o => o.id + ' ' + o.customer },\n  { key:'status',label:tr('状态','Status'),type:'select',placeholder:tr('全部状态','All statuses'),options:statuses.value,value:o => o.status },\n  { key:'channel',label:tr('渠道','Channel'),type:'select',placeholder:tr('全部渠道','All channels'),options:sources.value,value:o => o.channel },\n  { key:'payment',label:tr('支付方式','Payment'),type:'select',options:payments.value,value:o => dimension(o,payments.value)[0] },\n  { key:'amount',label:tr('金额范围','Amount range'),type:'number-range',value:o => o.amount },\n  { key:'owner',label:tr('负责人','Owner'),type:'select',options:owners,value:o => dimension(o,owners)[0] },\n  { key:'city',label:tr('城市','City'),type:'select',options:cities.value,value:o => dimension(o,cities.value)[0] },\n  { key:'created',label:tr('下单日期','Order date'),type:'date-range',value:o => o.createdAt ?? '' }\n])\nconst columns = computed<Column<Sale>[]>(() => [\n  { key:'id', kind:'text', label:tr('订单号 / 客户','Order / Customer'),width:176,sortable:true,value:o => o.id,\n    exportFields:[{ label:tr('订单号','Order ID'),value:o => o.id },{ label:tr('客户','Customer'),value:o => o.customer }] },\n  { key:'channel', kind:'text', label:tr('渠道','Channel'),width:112,filterable:true,options:sources.value,value:o => o.channel,\n    exportValue:o => channel.label(o.channel) },\n  { key:'amount', kind:'number', label:tr('金额','Amount'),width:114,sortable:true,value:o => o.amount },\n  { key:'status', kind:'status', label:tr('状态','Status'),width:138,sortable:true,filterable:true,options:statuses.value,value:o => o.status,\n    exportValue:o => orderStatus.label(o.status) },\n  { key:'time', kind:'time', label:tr('下单时间','Ordered at'),width:183,sortable:true,value:o => o.createdAt ? Date.parse(o.createdAt) : 0,\n    exportValue:o => date(o.createdAt) },\n  { key:'payment', kind:'text', label:tr('支付方式','Payment'),width:132,hidden:true,value:o => dimension(o,payments.value)[1] },\n  { key:'owner', kind:'text', label:tr('负责人','Owner'),width:104,hidden:true,value:o => dimension(o,owners)[1] },\n  { key:'city', kind:'text', label:tr('城市','City'),width:104,hidden:true,value:o => dimension(o,cities.value)[1] },\n  { key:'actions', kind:'actions', label:tr('操作','Actions'),width:212,compactWidth:en.value ? 178 : 144 }\n])\nfunction create() {\n  drawer.value = false\n  if (creating.value) return\n  buyer.value = ''\n  amount.value = 100\n  source.value = sources.value[0]?.[0] ?? ''\n  creating.value = true\n}\nfunction submit() {\n  if (!notify(admin.addOrder(buyer.value,amount.value,source.value))) return\n  creating.value = false\n  query.value = {}\n}\nwatch(() => route.fullPath, () => {\n  if (props.pageId !== route.meta.id || !Object.keys(route.query).length) return\n  // 仅打开创建弹窗时保留订单标签中已有的筛选条件和分页。\n  if (['q','status','channel'].some(key => key in route.query)) {\n    query.value = { q:String(route.query.q ?? ''),status:String(route.query.status ?? ''),channel:String(route.query.channel ?? '') }\n  }\n  if ('create' in route.query && mock && can('orders:create')) create()\n  void router.replace({ path:route.path })\n}, { immediate:true })\n\nfunction deleteAction(rows:Sale[],clear:()=>void):RowAction {\n  const count = rows.length\n  return {\n    key:'delete',kind:'danger',permission:'orders:approve',visible:mock,label:tr('批量删除','Batch delete'),\n    confirm:tr(`确定删除所选的 ${count} 笔演示订单？此操作无法撤销。`,`Delete ${count} selected demo orders? This cannot be undone.`),\n    run:() => {\n      if (!admin.deleteOrders(rows)) return void notify(false)\n      ElMessage.success(tr(`已删除 ${count} 笔订单`,`Deleted ${count} orders`))\n      clear()\n    }\n  }\n}\n</script>\n<template>\n  <YkDataTable table-key=\"orders\" :rows=\"admin.db.orders\" :columns=\"columns\" :filters=\"filters\" :query=\"query\"\n    :default-visible-count=\"3\" :columns-per-row=\"4\" expand-mode=\"popover\" :page-size=\"admin.db.settings.pageSize\"\n    :loading=\"admin.busy\" :empty-text=\"tr('暂无匹配订单','No matching orders')\" @refresh=\"admin.load\"\n    export-permission=\"orders:export\" @exported=\"admin.log('orders','导出 CSV','Export CSV',String($event))\"\n    :selectable=\"(mock && canAny(['orders:approve','orders:ship','orders:refund'])) || can('orders:export')\">\n    <template #toolbar>\n      <el-button v-if=\"mock\" type=\"primary\" v-auth=\"'orders:create'\" :icon=\"Plus\" @click=\"create\">{{ tr('创建订单','Create order') }}</el-button>\n    </template>\n    <template #batch=\"{ selected,clearSelection,inlineLimit }\">\n      <OrderActions v-if=\"mock\" :rows=\"selected\" batch @done=\"clearSelection\" v-slot=\"{ actions }\">\n        <YkRowActions :actions=\"[...actions,deleteAction(selected,clearSelection)]\" :inline-limit=\"inlineLimit\" />\n      </OrderActions>\n    </template>\n    <template #cell-id=\"{ row }\">\n      <button class=\"order-id ops-copy\" v-copy=\"row.id\" :title=\"tr('复制订单号','Copy order ID')\" :aria-label=\"tr('复制订单号 ','Copy order ID ') + row.id\">\n        {{ row.id }}<el-icon class=\"copy-icon\"><CopyDocument /></el-icon>\n      </button>\n      <div class=\"ops-note\">{{ row.customer }}</div>\n      <div class=\"yk-mobile-summary\">{{ money(row.amount) }} · {{ orderStatus.label(row.status) }}</div>\n    </template>\n    <template #cell-channel=\"{ row }\">{{ channel.label(row.channel) }}</template>\n    <template #cell-amount=\"{ row }\"><b>{{ money(row.amount) }}</b></template>\n    <template #cell-status=\"{ row }\"><span class=\"order-tag\" :data-tone=\"orderStatus.tone(row.status)\">{{ orderStatus.label(row.status) }}</span></template>\n    <template #cell-time=\"{ row }\">{{ date(row.createdAt) }}</template>\n    <template #cell-actions=\"{ row }\">\n      <OrderActions :rows=\"[row]\" v-slot=\"{ actions }\">\n        <YkRowActions :actions=\"[detailsAction(row), ...actions]\" />\n      </OrderActions>\n    </template>\n    <template #detail=\"{ row }\">\n      <strong>{{ tr('演示信息','Demo data') }}</strong>\n      <span>{{ tr('支付方式','Payment') }} · {{ dimension(row,payments)[1] }}</span>\n      <span>{{ tr('负责人','Owner') }} · {{ dimension(row,owners)[1] }}</span>\n      <span>{{ tr('城市','City') }} · {{ dimension(row,cities)[1] }}</span>\n    </template>\n  </YkDataTable>\n  <!-- 弹层传送到 body，标签失活时只卸载弹层，保留表单草稿。 -->\n  <el-dialog v-if=\"$route.meta.id === pageId\" v-model=\"creating\" width=\"min(92vw,460px)\" :title=\"tr('创建订单','Create order')\" append-to-body>\n    <el-form label-position=\"top\" @submit.prevent=\"submit\">\n      <el-form-item :label=\"tr('客户','Customer')\"><el-input v-model.trim=\"buyer\" maxlength=\"80\" /></el-form-item>\n      <el-form-item :label=\"tr('金额（元）','Amount (CNY)')\"><el-input-number v-model=\"amount\" :precision=\"2\" :min=\"0.01\" :step=\"0.01\" :max=\"99999999\" /></el-form-item>\n      <el-form-item :label=\"tr('渠道','Channel')\">\n        <YkSelect v-if=\"sources.length\" v-model=\"source\" class=\"ops-form-select\" :options=\"sources\" :label=\"tr('渠道','Channel')\" />\n        <span v-else class=\"ops-note\">{{ tr('暂无启用的业务渠道','No enabled channels') }}</span>\n      </el-form-item>\n      <el-button native-type=\"submit\" type=\"primary\" v-auth=\"'orders:create'\" :disabled=\"!buyer || !source\">{{ tr('创建','Create') }}</el-button>\n    </el-form>\n  </el-dialog>\n  <OrderDetailDrawer v-if=\"$route.meta.id === pageId && detail\" v-model=\"drawer\" :order=\"detail\" />\n</template>\n",
  'src/components/KpiCard.vue': String.raw`<script setup lang="ts">
import { ref, watch, type Component } from 'vue'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ name:string; value:number; icon:Component; currency?:boolean; hint:string; interactive:boolean }>()
const { money,state } = useLabels()
const count = ref(0)
watch(() => props.value, (end,_,cleanup) => {
  if (state.value.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    count.value = end
    return
  }
  const start = performance.now(), from = count.value
  let frame = 0
  function tick(time:number) {
    const t = Math.min(1,Math.max(0,(time-start)/650))
    count.value = t === 1 ? end : Math.round(from + (end-from)*(1-(1-t)**3))
    if (t < 1) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  cleanup(() => cancelAnimationFrame(frame))
}, { immediate:true })
function spotlight(event:PointerEvent) {
  if (event.pointerType !== 'mouse') return
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const x = (event.clientX-rect.left)/rect.width, y = (event.clientY-rect.top)/rect.height
  el.style.setProperty('--x',x*100+'%')
  el.style.setProperty('--y',y*100+'%')
  el.style.setProperty('--rx',(0.5-y)*7+'deg')
  el.style.setProperty('--ry',(x-0.5)*7+'deg')
}
</script>
<template>
  <component :is="interactive ? 'button' : 'article'" class="ops-card kpi" @pointermove="spotlight">
    <span class="kpi-head">{{ name }}<el-icon class="kpi-icon" :size="20"><component :is="icon" /></el-icon></span>
    <strong class="kpi-value">{{ currency ? money(count) : count.toLocaleString() }}</strong>
    <small class="ops-note">{{ hint }}</small>
  </component>
</template>
`,
  'src/components/TrendChart.vue': String.raw`<script setup lang="ts">
import { computed,ref,useId,watch } from 'vue'
import { useLabels } from '../composables/useLabels'
import type { Sale } from '../domain'
const props = defineProps<{ orders:Sale[] }>()
const { tr,money } = useLabels()
const days = ref(7), hover = ref<number>()
const revenue = ref(true)
const id = 'fill-' + useId()
watch(days,() => { hover.value = undefined })
function dayKey(d:Date) { return d.getFullYear() + '/' + (d.getMonth()+1) + '/' + d.getDate() }
const points = computed(() => {
  const daily = new Map<string,{ amount:number; count:number }>()
  for (const row of props.orders) {
    if (!row.createdAt) continue
    const key = dayKey(new Date(row.createdAt))
    const sum = daily.get(key) ?? { amount:0,count:0 }
    sum.count++
    if (['paid','shipped','completed'].includes(row.status)) sum.amount += row.amount
    daily.set(key,sum)
  }
  return Array.from({ length:days.value },(_,i) => {
    const d = new Date()
    d.setDate(d.getDate()-days.value+1+i)
    const key = dayKey(d)
    const { amount,count } = daily.get(key) ?? { amount:0,count:0 }
    return { date:key.slice(5), amount,count, value:revenue.value ? amount : count, x:i*100/(days.value-1) }
  })
})
const scale = computed(() => Math.ceil(Math.max(1,...points.value.map(p => p.value))/4)*4)
const coords = computed(() => points.value.map(p => ({ ...p, y:100-p.value/scale.value*100 })))
const line = computed(() => coords.value.map(p => (p.x*6) + ',' + (p.y*2)).join(' '))
const active = computed(() => hover.value == null ? undefined : coords.value[hover.value])
function track(event:PointerEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  hover.value = Math.round((event.clientX-rect.left)/rect.width*(days.value-1))
}
</script>
<template>
  <section class="ops-card stack">
    <div class="section-heading">
      <h2 class="ops-heading">{{ tr('经营趋势','Performance') }}</h2>
      <div class="segment">
        <button v-for="n in [7,14,30]" :key="n" class="segment-option" :aria-pressed="days === n" @click="days=n">{{ n }}{{ tr('天','d') }}</button>
      </div>
    </div>
    <div class="actions">
      <button class="metric" :aria-pressed="revenue" @click="revenue=true">{{ tr('净收入','Revenue') }}</button>
      <button class="metric" :aria-pressed="!revenue" @click="revenue=false">{{ tr('订单量','Orders') }}</button>
    </div>
    <div v-if="points.some(p => p.count)" class="plot" :class="{ secondary:!revenue }">
      <div class="axis"><span v-for="i in 5" :key="i">{{ (scale*(5-i)/4).toLocaleString() }}</span></div>
      <div class="graph" @pointermove="track" @pointerleave="hover=undefined">
        <svg class="trend" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient :id="id" x2="0" y2="1">
            <stop stop-color="currentColor" stop-opacity=".26" /><stop offset="100%" stop-color="currentColor" stop-opacity=".01" />
          </linearGradient></defs>
          <path v-for="i in 5" :key="i" :d="'M0 '+(i-1)*50+'h600'" stroke="var(--line)" stroke-dasharray="4 4" />
          <polygon :points="'0,200 '+line+' 600,200'" :fill="'url(#'+id+')'" />
          <polyline :points="line" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="3" vector-effect="non-scaling-stroke" fill="none" />
        </svg>
        <template v-for="(p,i) in coords" :key="p.date">
          <button class="point" :class="{ highlighted:hover===i, dense:days>14 }" :style="{ left:p.x+'%',top:p.y+'%' }"
            :aria-label="p.date+' · '+money(p.amount)+' · '+p.count" @focus="hover=i" @blur="hover=undefined" @click="hover=i" />
          <span v-if="i % Math.ceil((days-1)/5)===0 || i===days-1" class="tick" :style="{ left:p.x+'%' }">{{ p.date }}</span>
        </template>
        <div v-if="active" class="hover-line" :style="{ left:active.x+'%' }">
          <div class="plot-tip" :class="{ flip:active.x>50 }">
            {{ active.date }}<br><b>{{ money(active.amount) }}</b><br>{{ tr('订单量','Orders') }} · {{ active.count }}
          </div>
        </div>
      </div>
    </div>
    <el-empty v-else :description="tr('时段内无带日期的订单','No dated orders in this period')" />
  </section>
</template>
`,
  'src/components/ChannelChart.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useDict } from '../composables/useDict'
import { useLabels } from '../composables/useLabels'
import type { Sale } from '../domain'
const props = defineProps<{ orders:Sale[] }>()
const { tr } = useLabels()
const { label } = useDict('order_channel')
const active = ref('')
const slices = computed(() => {
  const counts = new Map<string,number>()
  for (const row of props.orders) counts.set(row.channel,(counts.get(row.channel) ?? 0)+1)
  let offset = 0
  return [...counts].sort((a,b) => b[1]-a[1]).map(([key,count],i) => {
    const ratio = 100*count/props.orders.length
    const slice = { key,count,ratio,offset,color:'var(--series'+i%4+')' }
    offset += ratio
    return slice
  })
})
const chosen = computed(() => slices.value.find(s => s.key === active.value))
</script>
<template>
  <section class="ops-card stack">
    <h2 class="ops-heading">{{ tr('订单渠道','Order channels') }}</h2>
    <div class="donut">
      <svg class="donut-ring" viewBox="0 0 120 120" @pointerleave="active=''">
        <circle v-for="s in slices" :key="s.key" cx="60" cy="60" r="48" fill="none" pathLength="100"
          :stroke="s.color" :stroke-width="active === s.key ? 17 : 13" :stroke-dashoffset="-s.offset"
          :stroke-dasharray="Math.max(s.ratio*.7,s.ratio-.7)+' 100'" @pointerenter="active=s.key" />
      </svg>
      <strong class="donut-value">{{ chosen?.count ?? orders.length }}</strong>
      <span class="ops-note">{{ chosen ? label(chosen.key) : tr('订单总量','All orders') }}</span>
    </div>
    <div class="legend">
      <button v-for="s in slices" :key="s.key" class="legend-item" @focus="active=s.key" @blur="active=''"
        @pointerenter="active=s.key" @pointerleave="active=''" @click="active=s.key">
        <i class="series-dot" :style="{ background:s.color }"></i>{{ label(s.key) }}<b class="share">{{ s.ratio.toFixed(1) }}%</b>
      </button>
    </div>
  </section>
</template>
`,
  'src/views/DashboardView.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'
import { Coin,List,Timer,TrendCharts,Plus } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { mock,useAdmin } from '../stores/admin'
import { useDict } from '../composables/useDict'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import KpiCard from '../components/KpiCard.vue'
import TrendChart from '../components/TrendChart.vue'
import ChannelChart from '../components/ChannelChart.vue'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const router = useRouter()
const { tr,title,money,date } = useLabels()
const { can } = usePermission()
const orderStatus = useDict('order_status')
const orders = computed(() => admin.db.orders)
const destination = computed(() => admin.page('OrdersView')?.path)
const paid = computed(() => orders.value.filter(o => ['paid','shipped','completed'].includes(o.status)))
const revenue = computed(() => paid.value.reduce((n,o) => n+o.amount,0))
const metrics = computed(() => [
  { name:tr('净收入','Net revenue'), value:revenue.value, currency:true, icon:Coin, hint:tr('已扣除退款','Excludes refunds'), status:'' },
  { name:tr('订单总量','Total orders'), value:orders.value.length, icon:List, hint:tr('全部渠道','All channels'), status:'' },
  { name:orderStatus.label('pending'), value:orders.value.filter(o => o.status==='pending').length, icon:Timer, hint:tr('等待确认收款','Awaiting payment'), status:'pending' },
  { name:tr('平均客单价','Avg. order'), value:paid.value.length ? revenue.value/paid.value.length : 0, currency:true, icon:TrendCharts, hint:tr('按有效支付计算','Per paid order'), status:'' }
])
const stages = computed(() => [
  { name:tr('下单','Placed'), count:orders.value.length },
  { name:tr('有效支付','Net paid'), count:paid.value.length },
  { name:tr('发货','Dispatched'), count:paid.value.filter(o => o.status !== 'paid').length },
  { name:tr('完成','Completed'), count:paid.value.filter(o => o.status === 'completed').length }
].map(s => ({ ...s, rate:s.count/Math.max(1,orders.value.length) })))
function go(query: Record<string,string>) {
  if (destination.value) void router.push({ path:destination.value, query })
}
</script>
<template>
  <div class="stack">
    <div class="stats">
      <KpiCard v-for="m in metrics" :key="m.name" :name="m.name" :value="m.value" :icon="m.icon" :currency="m.currency" :hint="m.hint"
        :interactive="!!destination && can('orders:view')" :aria-label="m.status === 'pending' && destination && can('orders:view') ? tr('查看待处理订单','View pending orders') : undefined"
        @click="go({status:m.status})" />
    </div>
    <div class="insights">
      <TrendChart :orders="orders" />
      <ChannelChart :orders="orders" />
    </div>
    <div class="insights">
      <section v-if="can('orders:view')" class="ops-card">
        <div class="section-heading">
          <h2 class="ops-heading">{{ tr('最近订单','Recent orders') }}</h2>
          <div class="actions recent-order-actions">
            <el-button v-if="mock && destination" type="primary" size="small" :icon="Plus" v-permission="'orders:create'" @click="go({create:'1'})">{{ tr('创建订单','Create order') }}</el-button>
            <router-link v-if="destination" class="ops-link" :to="{path:destination,query:{status:''}}">{{ tr('全部订单','All orders') }} →</router-link>
          </div>
        </div>
        <el-table :data="orders.slice(0,5)">
          <el-table-column :label="tr('订单号','Order ID')" min-width="126">
            <template #default="{ row }">
              <button class="order-id" :disabled="!destination" @click="go({q:row.id})">{{ row.id }}</button>
              <div class="ops-note">{{ row.customer }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="tr('金额','Amount')" min-width="90" align="right"><template #default="{ row }">{{ money(row.amount) }}</template></el-table-column>
          <el-table-column :label="tr('状态','Status')" min-width="108" align="center">
            <template #default="{ row }"><span class="order-tag" :data-tone="orderStatus.tone(row.status)">{{ orderStatus.label(row.status) }}</span></template>
          </el-table-column>
        </el-table>
      </section>
      <section class="ops-card stack">
        <h2 class="ops-heading">{{ tr('转化漏斗','Conversion funnel') }}</h2>
        <div v-for="(s,i) in stages" :key="s.name">
          <div class="section-heading">{{ s.name }} <strong>{{ s.count }} · {{ (s.rate*100).toFixed(1) }}%</strong></div>
          <svg class="funnel" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
            <polygon :points="[50-s.rate*50,0,50+s.rate*50,0,50+s.rate*46,10,50-s.rate*46,10].join(' ')" :fill="'var(--series'+i+')'" />
          </svg>
        </div>
      </section>
    </div>
    <section class="ops-card stack" v-if="can('audit:view')">
      <div class="section-heading"><h2 class="ops-heading">{{ tr('最近动态','Recent activity') }}</h2>
        <router-link class="ops-link" v-if="admin.page('AuditView')" :to="admin.page('AuditView')!.path">{{ tr('审计日志','Audit logs') }} →</router-link>
      </div>
      <div class="section-heading" v-for="(event,i) in admin.db.logs.slice(0,4)" :key="i">
        <span>{{ event.actor }} · {{ title(event.action) }}</span><time class="ops-note">{{ date(event.time) }}</time>
      </div>
    </section>
  </div>
</template>
`,
  'src/views/ConfigurableKpiPage.vue': String.raw`<script setup lang="ts">
import { computed,ref,watch } from 'vue'
import { useAdmin } from '../stores/admin'
import { useDict } from '../composables/useDict'
import { useLabels } from '../composables/useLabels'
import TrendChart from '../components/TrendChart.vue'
import YkSelect from '../components/YkSelect.vue'
const admin = useAdmin()
const { tr } = useLabels()
const { options } = useDict('order_channel')
const channels = computed<[string,string][]>(() => [['',tr('全部渠道','All channels')],...options.value])
const channel = ref('')
watch(channels,list => {
  if (!list.some(([value]) => value === channel.value)) channel.value = ''
})
const orders = computed(() => admin.db.orders.filter(o => !channel.value || o.channel === channel.value))
</script>
<template>
  <section v-if="admin.can('dashboard:view')" class="stack">
    <div class="ops-card section-heading">
      <strong>{{ tr('订单量','Orders') }} · {{ orders.length }}</strong>
      <YkSelect v-model="channel" :label="tr('渠道','Channel')" :options="channels" />
    </div>
    <TrendChart :orders="orders" />
  </section>
  <el-empty v-else :description="tr('需要概览权限','Dashboard access required')" />
</template>
`,
  'src/views/ConfigurableTablePage.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import SchemaPage from '../builder/SchemaPage.vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr } = useLabels()
const query = ref(''), task = ref('')
const rows = computed(() => (admin.db.pages[props.pageId] ?? []).filter(r => r.title.includes(query.value)))
function add() {
  admin.saveTicket(props.pageId,{ id:'',title:task.value,owner:admin.user!.name,done:false })
  task.value = ''
}
</script>
<template>
  <SchemaPage v-if="admin.db.pageSchemas[pageId]" :page-id="pageId" :schema="admin.db.pageSchemas[pageId]" />
  <section v-else class="ops-card">
    <div class="filters">
      <el-input v-model="query" clearable :placeholder="tr('搜索任务','Search tasks')" />
      <el-input v-model.trim="task" maxlength="120" :placeholder="tr('任务名称','Task name')" @keyup.enter="add" />
      <el-button type="primary" :disabled="!task" @click="add">{{ tr('添加任务','Add task') }}</el-button>
    </div>
    <el-table :data="rows">
      <el-table-column prop="title" align="left" sortable :label="tr('任务','Task')" />
      <el-table-column prop="owner" align="left" :label="tr('负责人','Owner')" />
      <el-table-column align="center" :label="tr('完成','Done')"><template #default="{ row }">
        <el-switch :model-value="row.done" :aria-label="row.title" @change="admin.saveTicket(pageId,{...row,done:!row.done})" />
      </template></el-table-column>
    </el-table>
  </section>
</template>
`,
  'src/views/ConfigurableFormPage.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import SchemaPage from '../builder/SchemaPage.vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr,notify } = useLabels()
const content = ref(''), owner = ref(admin.user?.name ?? '')
function submit() {
  if (!content.value || !owner.value) return
  admin.saveTicket(props.pageId,{ id:'',title:content.value,owner:owner.value,done:false })
  content.value = ''
  notify()
}
</script>
<template>
  <SchemaPage v-if="admin.db.pageSchemas[pageId]" :page-id="pageId" :schema="admin.db.pageSchemas[pageId]" />
  <section v-else class="ops-card stack">
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item :label="tr('申请人','Applicant')"><el-input v-model.trim="owner" maxlength="60" /></el-form-item>
      <el-form-item :label="tr('申请内容','Request')"><el-input v-model.trim="content" type="textarea" :rows="4" maxlength="500" /></el-form-item>
      <el-button type="primary" native-type="submit" :disabled="!content || !owner">{{ tr('提交','Submit') }}</el-button>
    </el-form>
    <h2 class="ops-heading">{{ tr('提交记录','Submissions') }}</h2>
    <div v-for="item in admin.db.pages[pageId]" :key="item.id">{{ item.owner }} · {{ item.title }}</div>
  </section>
</template>
`,
  'src/views/ConfigurableNoticePage.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr } = useLabels()
const message = ref('')
function publish() {
  admin.saveTicket(props.pageId,{ id:'',title:message.value,owner:admin.user!.name,done:false })
  message.value = ''
}
</script>
<template>
  <section class="ops-card stack">
    <div v-if="admin.can('menus:manage')" class="filters">
      <el-input v-model.trim="message" maxlength="300" :placeholder="tr('公告内容','Notice text')" />
      <el-button type="primary" :disabled="!message" @click="publish">{{ tr('发布公告','Post notice') }}</el-button>
    </div>
    <el-empty v-if="!admin.db.pages[pageId]?.length" :description="tr('暂无公告','No notices')" />
    <article class="section-heading" v-for="item in admin.db.pages[pageId]" :key="item.id">
      <div><strong>{{ item.title }}</strong><div class="ops-note">{{ item.owner }}</div></div>
      <el-button :disabled="item.readers?.includes(admin.db.accountId)" @click="admin.acknowledge(pageId,item.id)">
        {{ item.readers?.includes(admin.db.accountId) ? tr('已确认','Acknowledged') : tr('确认已读','Acknowledge') }}
      </el-button>
    </article>
  </section>
</template>
`,
  'src/style.css': String.raw`@import './appearance.css';

html:root {
  --el-color-primary: var(--brand);
  --el-color-primary-light-9: var(--tint);
  --el-bg-color: var(--surface);
  --el-bg-color-overlay: var(--surface);
  --el-bg-color-page: var(--paper);
  --el-text-color-primary: var(--ink);
  --el-text-color-regular: var(--ink);
  --el-text-color-secondary: var(--muted);
  --el-text-color-placeholder: var(--muted);
  --el-border-color: var(--line);
  --el-border-color-light: var(--line);
  --el-border-color-lighter: var(--line);
  --el-fill-color: var(--tint);
  --el-fill-color-light: var(--tint);
  --el-fill-color-blank: var(--panel);
  --el-border-radius-base: var(--radius);
  --el-transition-duration: var(--duration);
  --tint: color-mix(in srgb,var(--yk-primary) 10%,var(--surface));
  --series0: var(--yk-primary);
  --series1: var(--yk-secondary);
  --series2: #f8a641;
  --series3: #e774a4;
  --side: 228px;
  --nav-motion: var(--duration) var(--ease);
  --header: 62px;
  --ops-gutter: 13px;
  --ops-top: 8px;
  scroll-padding-top:calc(var(--header) + 1rem);
  --gap: 1.25rem;
}
html[data-density='compact'] { --gap: .85rem; }
html[data-density='spacious'] { --gap: 1.6rem; }
html[data-layout='rail'] { --side: 72px; }
html[data-layout='topnav'] { --side: 0px; }
.operations {
  --nav-space:calc(var(--side) + var(--ops-gutter));
  padding-left:var(--nav-space); font-variant-numeric:tabular-nums; font-size:.93rem;
  transition:padding-left var(--nav-motion);
}
[data-layout='topnav'] .operations { --nav-space:0px; }
.ops-navigation,.ops-card {
  background:var(--panel); backdrop-filter:var(--frost); border:1px solid var(--line);
}
.ops-header,.ops-brand,.nav-entry,.section-heading,.environment,.ops-link,.filters,.legend-item {
  display:flex; align-items:center; gap:.75rem;
}
.ops-header {
  position:sticky; top:0; z-index:40; height:var(--header);
  background:color-mix(in srgb, var(--panel) 82%, transparent);
  -webkit-backdrop-filter:blur(16px) saturate(1.3);
  backdrop-filter:blur(16px) saturate(1.3);
  border-bottom:1px solid var(--line); padding-right:var(--ops-gutter);
}
.ops-header :is(.appearance-btn,.ops-avatar,.mobile-nav) { flex:none; width:34px; height:34px; }
.ops-brand {
  width:var(--side); padding:0 19px; gap:.45rem; font-weight:750; font-size:1.18rem; min-width:0;
  transition:width var(--nav-motion),gap var(--nav-motion);
}
.brand-title,.nav-title {
  white-space:nowrap; overflow:hidden; max-width:228px; opacity:1;
  transition:max-width var(--nav-motion),opacity var(--nav-motion);
}
.brand-title { text-overflow:ellipsis; }
.ops-mark { width:34px; height:34px; flex:none; color:var(--yk-primary); }
.environment { color:var(--muted); font-size:.82rem; margin-left:auto; margin-right:.5rem; gap:.5rem; white-space:nowrap; }
.live-indicator { background:#10b889; height:8px; width:8px; border-radius:50%; box-shadow:0 0 0 4px #10b8891f; }
.ops-header .mobile-nav { display:none; }
.operations > .ops-navigation {
  position:fixed; top:calc(var(--header) + var(--ops-top)); left:var(--ops-gutter); z-index:15;
  width:var(--side); min-height:54px; max-height:calc(100dvh - var(--header) - var(--ops-top) - var(--ops-gutter));
  display:flex; flex-direction:column; gap:.75rem; padding:13px; border-radius:16px;
  box-shadow:0 10px 28px -10px #10142724,0 2px 6px #1014270a;
  overflow:visible; transition:width var(--nav-motion);
}
.nav-caption { flex:none; white-space:nowrap; overflow:hidden; font-size:.8rem; color:var(--muted); margin:.35rem 1rem 0; }
.nav-list {
  display:flex; flex-direction:column; gap:.38rem; min-height:0;
  overflow-y:auto; overflow-x:hidden; scrollbar-width:thin; overscroll-behavior:contain;
}
.nav-list .nav-entry:focus-visible { outline-offset:-3px; }
.ops-navigation .nav-edge-toggle {
  --edge-size:28px;
  /* 百分比取自侧栏内高，菜单或视口改变时自动按可移动距离重新定位。 */
  position:absolute; right:-15px; z-index:20;
  top:calc(var(--edge-inset) + var(--edge-ratio) * (100% - var(--edge-size) - 2 * var(--edge-inset)));
  width:var(--edge-size); height:var(--edge-size); padding:0; border-radius:50%;
  cursor:grab; touch-action:none; user-select:none; overflow:hidden;
  color:white; border:1px solid var(--surface);
  background:linear-gradient(135deg,var(--yk-primary),var(--fill) 52%,color-mix(in srgb,var(--yk-secondary) 80%,var(--fill)));
  box-shadow:0 2px 7px color-mix(in srgb,var(--yk-primary) 32%,transparent);
  transition:transform var(--nav-motion),box-shadow var(--nav-motion);
}
.nav-edge-toggle:is(:hover,:focus-visible,.dragging) {
  box-shadow:0 0 0 4px color-mix(in srgb,var(--yk-primary) 14%,transparent),
    0 3px 13px color-mix(in srgb,var(--yk-secondary) 48%,transparent);
}
.nav-edge-toggle:focus-visible { outline:2px solid var(--brand); outline-offset:3px; }
.nav-edge-toggle:is(:active,.dragging) { cursor:grabbing; }
.nav-chevron { transition:transform var(--nav-motion); }
.nav-edge-toggle[aria-expanded='false'] .nav-chevron { transform:rotate(180deg); }
@media (prefers-reduced-motion:no-preference) {
  html:not([data-motion='reduced']) .nav-edge-toggle:is(:hover,:focus-visible) { transform:scale(1.09); }
  html:not([data-motion='reduced']) .nav-edge-toggle:active { transform:scale(.92); }
  html:not([data-motion='reduced']) .nav-edge-toggle.dragging { transform:scale(1.12); }
  html:not([data-motion='reduced']) .nav-edge-toggle:is(:hover,:focus-visible,.dragging)::after {
    content:''; position:absolute; inset:0; pointer-events:none;
    background:linear-gradient(110deg,transparent 30%,#fff6,transparent 70%);
    animation:nav-shimmer 560ms ease-out both;
  }
}
@keyframes nav-shimmer { from { transform:translateX(-100%); } to { transform:translateX(100%); } }
.nav-entry {
  position:relative; border-radius:var(--radius); min-height:44px; padding:.55rem 1rem; color:var(--muted); font-weight:550;
  transition:background var(--duration) var(--ease),color var(--duration) var(--ease),
    padding-inline var(--nav-motion),gap var(--nav-motion);
}
.nav-icon,.ops-avatar { flex:none; }
.nav-entry:hover,.nav-entry[aria-current] { background:var(--tint); color:var(--brand); }
.ops-avatar {
  display:grid; place-items:center; width:36px; height:36px; border-radius:50%;
  font-size:.82rem; font-weight:700; color:var(--brand); background:var(--tint);
}
@media (width > 1000px) and (height > 500px) {
  [data-layout='rail'] :is(.brand-title,.nav-title) { max-width:0; opacity:0; }
  [data-layout='rail'] :is(.ops-brand,.nav-entry) { gap:0; }
  [data-layout='rail'] .nav-list .nav-entry { padding-inline:0; justify-content:center; }
}
.ops-header .ops-navigation {
  display:flex; align-items:center; gap:4px; min-width:0;
  overflow-x:auto; scrollbar-width:thin; width:auto; padding:6px; border:0;
  background:none; backdrop-filter:none;
}
.ops-header .nav-entry { min-height:0; height:32px; padding:0 12px; font-size:.875rem; font-weight:500; white-space:nowrap; }
.ops-header .nav-entry:hover:not([aria-current]) { background:color-mix(in srgb,var(--ink) 5%,transparent); }
.ops-main {
  padding:var(--ops-top) var(--ops-gutter) 3rem; max-width:100%;
  width:var(--yk-content-pct,100%); margin-inline:auto;
  display:grid; grid-template-columns:minmax(0,1fr); gap:8px;
}
.section-heading { justify-content:space-between; }
.ops-title,.ops-heading { margin:0; line-height:1.4; font-weight:700; }
.ops-title { font-size:1.65rem; }

.ops-heading { font-size:1.06rem; }
.ops-card {
  --card-padding:var(--gap); --card-radius:calc(var(--radius) * 1.2);
  min-width:0; padding:var(--card-padding); border-radius:var(--card-radius); box-shadow:var(--shadow);
}
.ops-note { font-size:.8rem; color:var(--muted); }
.ops-link { color:var(--brand); font-size:.85rem; font-weight:600; gap:.2rem; }
.filters { flex-wrap:wrap; }
.filters .el-input { max-width:21rem; flex:1 1 12rem; }

/* Element Plus 将订单、角色菜单挂到 body，限定为本样板的选择弹层，升级时复查状态类。 */
.el-select__popper.el-popper {
  --el-bg-color-overlay: var(--panel);
  --el-popper-border-radius: var(--radius);
  backdrop-filter: var(--frost);
}
.el-select__popper .el-select-dropdown__list { padding: 5px; }
.el-select__popper .el-select-dropdown__item {
  border-radius: max(3px, calc(var(--radius) - 4px));
  padding-inline: .7rem 2rem;
}
.el-select__popper .el-select-dropdown__item.is-hovering {
  background: color-mix(in srgb, var(--yk-primary) 7%, transparent);
}
.el-select__popper .el-select-dropdown__item.is-selected {
  background: var(--tint);
  color: var(--brand);
}
.el-select__popper .el-select-dropdown__item.is-selected::after {
  content: '';
  position: absolute;
  right: .85rem;
  top: 50%;
  width: 6px;
  height: 11px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-65%) rotate(45deg);
}
.ops-card .el-table { margin-top:1rem; --el-table-bg-color:transparent; --el-table-tr-bg-color:transparent; --el-table-header-bg-color:color-mix(in srgb,var(--ink) 4%,transparent); --el-table-header-text-color:var(--muted); }
/* 表格卡片与滚动遮挡层共用实色。玻璃模式按面板透明度混合页面底色，避免壁纸在列边界断开。 */
.yk-table,.ops-menu-card {
  --card-solid:var(--surface);
  --head-bg:color-mix(in srgb,var(--ink) 4%,var(--card-solid));
  --row-hover:color-mix(in srgb,var(--brand) 4%,var(--card-solid));
  background:var(--card-solid); backdrop-filter:none;
}
@media (prefers-reduced-transparency: no-preference) {
  html:is([data-surface='glass'],[data-visual-style='wallpaper'][data-wallpaper-mode='full']) :is(.yk-table,.ops-menu-card) {
    --card-solid:color-mix(in srgb,var(--surface) calc(var(--yk-glass) * 100%),var(--paper));
  }
}
.ops-card .ops-menu-table {
  --el-table-bg-color:var(--card-solid); --el-table-tr-bg-color:var(--card-solid);
  --el-table-header-bg-color:var(--head-bg); --el-table-row-hover-bg-color:var(--row-hover);
}
/* Element Plus 固定单元格继承行底色。沿用其边缘阴影的滚动状态，升级时复查这两个状态类。 */
.ops-menu-table:is(.is-scrolling-none,.is-scrolling-right) { --el-table-tr-bg-color:transparent; }
.order-id { color:var(--brand); font-weight:600; overflow-wrap:anywhere; white-space:normal; text-align:left; min-height:26px; }
.order-id:hover { text-decoration:underline; }
.order-tag { color:var(--brand); padding:.3rem .6rem; border-radius:calc(var(--radius)*.65); background:var(--tint); font-size:.78rem; }
.order-tag[data-status='completed'] { background:#0db7881c; color:#057458; }
.order-tag[data-status='pending'] { background:#ffb12924; color:#985407; }
[data-mode='dark'] .order-tag[data-status='completed'] { color:#57e8c0; }
[data-mode='dark'] .order-tag[data-status='pending'] { color:#ffcf83; }
.stats,.insights { display:grid; gap:var(--gap); grid-template-columns:repeat(4,minmax(0,1fr)); }
.insights { grid-template-columns:minmax(0,1.55fr) minmax(340px,1fr); }
button.kpi { cursor:pointer; }
button.kpi:focus-visible { outline:2px solid var(--brand); outline-offset:2px; }
.recent-order-actions { gap:.6rem; }
.kpi { --tone:var(--series0); transition:transform var(--duration) var(--ease); position:relative; }
.kpi:nth-child(2) { --tone:var(--series1); }
.kpi:nth-child(3) { --tone:var(--series2); }
.kpi:nth-child(4) { --tone:#1db883; }

.kpi:hover::after {
  content:''; position:absolute; inset:0; border-radius:inherit;
  pointer-events:none; background:radial-gradient(circle at var(--x,50%) var(--y,50%),color-mix(in srgb,var(--tone) 11%,transparent),transparent 74%);
}
.kpi-value { display:block; margin-top:.3rem; font-size:1.75rem; line-height:1.25; letter-spacing:-.03em; }
.kpi .kpi-icon { width:36px; height:36px; flex:none; border-radius:var(--radius); background:color-mix(in srgb,var(--tone) 12%,transparent); color:var(--tone); }
.donut { display:grid; align-content:center; justify-items:center; width:min(100%,10rem); justify-self:center; aspect-ratio:1; position:relative; flex:none; }
.donut-ring { position:absolute; inset:0; width:100%; transform:rotate(-90deg); }
.legend { display:grid; gap:.8rem; }
.legend-item { font-size:.85rem; gap:.5rem; }

.series-dot { width:9px; height:9px; flex:none; border-radius:50%; }
@media (max-width:1150px) {
  .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .insights { grid-template-columns:minmax(0,1fr); }
}
@media (max-width:1000px),(max-height:500px) {
  .operations { padding-left:0; }
  .ops-header .mobile-nav { display:flex; padding:0; }
  .operations > .ops-navigation,.ops-header .ops-navigation { display:none; }
  .ops-header .ops-brand { width:auto; padding:0 0 0 1rem; }
}
@media (max-width:600px) {
  .operations { --gap:.85rem; }
  .ops-header { gap:.55rem; }
  .environment { display:none; }
  .ops-brand { margin-right:auto; }
  .ops-main { padding-top:var(--ops-top); }
  .ops-title { font-size:1.35rem; }
  .kpi-value { font-size:1.36rem; }
  .kpi .kpi-icon { width:32px; height:32px; }
  .kpi { gap:.25rem; }

  .order-tag { padding:.2rem .45rem; font-size:.76rem; }
}
@media (max-width:380px) {
  .kpi .kpi-icon { display:none; }
  .ops-main { padding-inline:.6rem; }
}

html:root {
  --el-fill-color-lighter:var(--tint);
  --el-fill-color-dark:var(--line);
  --el-disabled-bg-color:color-mix(in srgb,var(--surface) 85%,var(--ink));
  --el-disabled-text-color:var(--muted);
  --el-color-primary-light-3:color-mix(in srgb,var(--brand) 85%,var(--surface));
  --el-color-primary-light-5:color-mix(in srgb,var(--brand) 60%,var(--surface));
  --el-color-primary-light-7:color-mix(in srgb,var(--brand) 30%,var(--surface));
  --el-color-primary-light-8:var(--tint);
  --el-color-primary-dark-2:var(--fill);
}
[hidden] { display:none !important; }
.el-button--primary:not(.is-link,.is-text,.is-plain) {
  --el-button-bg-color:var(--fill); --el-button-border-color:var(--fill);
  --el-button-hover-bg-color:color-mix(in srgb,var(--fill) 90%,black);
  --el-button-hover-border-color:var(--el-button-hover-bg-color);
}
.nav-title,.tab-label { text-overflow:ellipsis; }
.ops-brand { flex:none; }
.nav-entry { flex:none; }
.crumbs { color:var(--muted); font-size:.86rem; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.separator { padding:0 .6rem; opacity:.6; }
.identity { display:flex; align-items:center; gap:.55rem; font-weight:600; text-align:left; max-width:100%; color:var(--ink); }
.identity .nav-title { max-width:128px; }
.top-identity { flex:none; }
.signed-out { --side:228px; }
.auth-panel { width:min(100%,440px); margin:6vh auto; padding:clamp(1.3rem,3vw,2.2rem); }
.error-code { color:var(--brand); font-size:4rem; letter-spacing:-.05em; line-height:1; }
.error { color:var(--el-color-danger); }
.stack,.pair { display:grid; gap:var(--gap); min-width:0; grid-template-columns:minmax(0,1fr); align-content:start; }
.pair { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.8rem; }
.full { width:100%; }
.section-heading { flex-wrap:wrap; }
.actions,.workspace-bar,.tabs,.tab,.kpi-head,.segment { display:flex; align-items:center; gap:.55rem; }
.actions { flex-wrap:wrap; }
:is(.actions,.filters,.pair,.stack) > .el-button + .el-button { margin-left:0; }
.workspace-bar { min-width:0; border-bottom:0; padding-bottom:0; }
.tabs { margin-right:auto; min-width:0; overflow:auto; scrollbar-width:thin; }
.tab { flex:none; padding:3px 4px 3px .75rem; color:var(--muted); border:1px solid var(--line); border-radius:var(--radius); font-size:.84rem; background:var(--panel); }
.tab.active { color:var(--brand); background:var(--tint); border-color:color-mix(in srgb,var(--brand) 24%,transparent); }
.tab-label { overflow:hidden; max-width:13rem; white-space:nowrap; }
.ops-card:has(.yk-trigger[aria-expanded=true]) { position:relative; z-index:4; }
.tab-label:focus-visible { outline-offset:-1px; }
.filters { gap:.65rem; --select-padding:.4rem .75rem; }
.filters .yk-select { min-width:9rem; max-width:100%; }
.filters .el-input,.filters .el-button { min-height:36px; }
.matrix-row { display:grid; gap:.55rem; padding:1rem 0; border-top:1px solid var(--line); font-size:.9rem; }
.matrix-row .el-checkbox { margin-right:.5rem; white-space:normal; height:auto; min-height:30px; }
.order-tag[data-status='refunded'] { background:#ea53601c; color:color-mix(in srgb,#e95360 70%,var(--ink)); }
.order-tag[data-status='shipped'] { background:#009ac91c; color:color-mix(in srgb,#009ac9 55%,var(--ink)); }
.kpi { text-align:left; display:grid; gap:.25rem; white-space:normal; }
.kpi-head { font-size:.9rem; justify-content:space-between; color:var(--muted); }
.kpi-value { font-variant-numeric:tabular-nums; }
@media (hover:hover) and (prefers-reduced-motion:no-preference) {
  html:not([data-motion='reduced']) .kpi:hover {
    transform:perspective(720px) translateY(var(--lift)) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));
  }
}
.segment { gap:.2rem; padding:3px; background:var(--paper); border-radius:var(--radius); }
.segment-option,.metric { font-weight:600; font-size:.81rem; color:var(--muted); }
.segment-option { padding:.22rem .6rem; border-radius:max(3px,calc(var(--radius) - 3px)); }
.segment-option[aria-pressed=true] { color:var(--brand); background:var(--surface); box-shadow:var(--shadow); }
.metric { display:flex; align-items:center; gap:.35rem; margin-right:.55rem; }
.metric::before { content:''; width:9px; height:9px; border-radius:50%; background:var(--series0); }
.metric + .metric::before { background:var(--series1); }
.metric[aria-pressed=true] { color:var(--ink); }
.metric[aria-pressed=false] { font-weight:400; }
.plot { display:flex; height:12rem; margin:.6rem 1.25rem 1.7rem 0; gap:1.25rem; color:var(--muted); font-size:.72rem; }
.axis { display:flex; flex-direction:column; justify-content:space-between; line-height:0; text-align:right; }
.graph { flex:1; position:relative; color:var(--series0); }
.secondary .graph { color:var(--series1); }
.trend { width:100%; height:100%; overflow:visible; }
.point { position:absolute; transform:translate(-50%,-50%); border:2px solid var(--surface); background:currentColor; width:10px; height:10px; border-radius:100%; }
.point.dense { opacity:0; }
.point.highlighted { opacity:1; box-shadow:0 0 0 4px color-mix(in srgb,currentColor 20%,transparent); }
.tick { position:absolute; top:calc(100% + .7rem); color:var(--muted); transform:translateX(-50%); white-space:nowrap; }
.hover-line { position:absolute; top:0; bottom:0; border-left:1px dashed currentColor; pointer-events:none; }
.plot-tip { position:absolute; top:10%; left:.5rem; padding:.55rem .85rem; color:var(--ink); background:var(--surface); box-shadow:var(--shadow); border:1px solid var(--line); border-radius:var(--radius); white-space:nowrap; font-size:.83rem; }
.plot-tip.flip { left:auto; right:.5rem; }
.donut-value { font-size:1.65rem; font-weight:750; line-height:1.2; }
.legend { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.6rem 1rem; }
.legend-item { white-space:normal; text-align:left; }
.legend-item:hover { color:var(--brand); }
.share { margin-left:auto; font-size:.8rem; }
.funnel { width:100%; height:1.6rem; display:block; margin-top:.45rem; }
@media (width > 1000px) and (height > 500px) {
  [data-layout='rail'] .top-identity .nav-title { max-width:128px; opacity:1; }
  /* 顶栏跨过左侧导航占位，折叠动画与正文保持同步。 */
  .operations .ops-header { margin-left:calc(-1 * var(--nav-space)); transition:margin-left var(--nav-motion); }
  /* 侧栏按钮向外伸出约 14px，首个标签和卡片再留 10px 净距。 */
  .ops-navigation ~ .ops-main:not(:has(> .content-fullscreen)) { padding-left:24px; }
  [data-layout='topnav'] .ops-header { padding-inline:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2) + var(--ops-gutter)); }
  /* 侧栏/图标栏布局：顶栏横跨整个视口，按顶栏宽度百分比对称收进内部内容。 */
  html:not([data-layout='topnav']) .operations .ops-header {
    padding-left:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2));
    padding-right:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2) + var(--ops-gutter));
  }
  [data-layout='topnav'] .ops-brand { width:auto; max-width:16%; padding:0; }
  .signed-out .brand-title { max-width:160px; opacity:1; }
}
@media (max-width:1000px),(max-height:500px) {
  .ops-header .ops-brand { flex:0 1 auto; }
  .crumbs { display:none; }
}
@media (max-width:700px) {
  .pair { grid-template-columns:minmax(0,1fr); }
  .top-identity .nav-title,.top-identity .el-icon,.environment { display:none; }
  .ops-header { padding-right:.75rem; gap:.35rem; }
  .ops-header .ops-brand { margin-right:auto; }
  .filters .el-input { max-width:100%; flex-basis:100%; }
  .filters .yk-select { flex:1 1 8rem; min-width:0; }
  .kpi .ops-note { font-size:.73rem; }
  .plot { height:10rem; font-size:.65rem; margin-right:.8rem; gap:1rem; }
  .workspace-bar { gap:.15rem; }
}
@media (max-width:420px) {
  .ops-header .brand-title { font-size:1rem; }
  .legend { grid-template-columns:1fr; }
  .kpi .kpi-icon { display:none; }
  .kpi-value { font-size:1.22rem; }
  .tick:nth-of-type(even):not(:last-of-type) { display:none; }
}

.operations:has(.workspace-bar.content-fullscreen) { --nav-space:0px; --header:0px; }
.operations:has(.workspace-bar.content-fullscreen) > :is(.ops-header,.ops-navigation) { display:none; }
.operations:has(.workspace-bar.content-fullscreen) .ops-main { width:100%; max-width:none; }
.workspace-bar { flex:none; }
.workspace-bar > .el-button + .el-button { margin-left:0; }
.tabs { overscroll-behavior-x:contain; }
.tab.pinned { padding-right:.75rem; }
.tab .tab-label { display:flex; align-items:center; gap:.35rem; min-height:24px; }
.tab-title { overflow:hidden; text-overflow:ellipsis; }
.tab-pin { width:16px; height:16px; flex:none; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.tab-label .tab-pin { color:var(--brand); }
.tab-menu { display:grid; min-width:11.5rem; margin:-6px; }
.tab-menu .tab-command {
  margin:0; height:2.15rem; justify-content:flex-start; padding-inline:.75rem;
  color:var(--ink); border-radius:max(3px,calc(var(--radius) - 3px)); font-size:.875rem;
  transition:color var(--duration) var(--ease),background-color var(--duration) var(--ease);
}
.tab-menu .tab-command:not(:disabled):is(:hover,:focus-visible) { background:var(--tint); color:var(--brand); }
.tab-command-text { margin-left:.55rem; }
.tab-divider { margin:.32rem .55rem; border-top:1px solid var(--line); }

/* 只有填充型列表接管剩余高度，普通路由和 auto 模式延续文档滚动。 */
.ops-main:has(> .yk-fill) {
  display:flex; flex-direction:column; min-height:0; height:calc(100dvh - var(--header));
  padding-block:var(--ops-top) 1rem;
}
.yk-table {
  --table-pad-y:var(--card-padding);
  display:flex; flex-direction:column; min-height:0; gap:1rem; padding-block:var(--table-pad-y) .8rem;
  --select-padding:.36rem .72rem; --row-space:.64rem; --el-checkbox-height:24px;
}
.yk-table[data-table-density='compact'] { --row-space:.3rem; }
.yk-table[data-table-density='spacious'] { --row-space:1rem; }
.yk-fill,.yk-fill .yk-body,.yk-table-fullscreen .yk-body { flex:1; min-height:0; }
html:has(.yk-table-fullscreen) { overflow:hidden; }
.ops-main .yk-table.yk-table-fullscreen {
  --card-radius:0px;
  position:fixed; inset:0; z-index:90; max-width:none;
}
.yk-popover {
  position:fixed; z-index:1900; max-width:calc(100vw - 20px); max-height:calc(100dvh - 20px);
  overflow:auto; overscroll-behavior:contain; padding:12px;
  color:var(--ink); background:var(--panel); backdrop-filter:var(--frost);
  border:1px solid var(--line); border-radius:var(--radius);
  box-shadow:0 14px 48px -12px #0b133642,0 2px 8px #0b133611;
  font-size:.9rem; font-variant-numeric:tabular-nums; transform-origin:top;
  animation:yk-arrive var(--duration) var(--ease);
}
.yk-popover:focus { outline:none; }
.yk-popover[data-side] { overflow:visible; --arrow-inset:calc(var(--radius) + 8px); }
.yk-popover[data-side]::before {
  content:''; position:absolute; pointer-events:none; width:12px; height:12px; box-sizing:border-box;
  left:clamp(var(--arrow-inset),var(--arrow-x),100% - var(--arrow-inset));
  background:var(--panel); border:solid var(--line); border-width:1px 0 0 1px;
}
.yk-popover[data-side='bottom']::before { top:-7px; transform:translateX(-50%) rotate(45deg); }
.yk-popover[data-side='top']::before { bottom:-7px; transform:translateX(-50%) rotate(225deg); }
@keyframes yk-arrive { from { opacity:0; transform:translateY(-5px) scale(.98); } }
.yk-query {
  position:relative; container-type:inline-size; --select-padding:.36rem .72rem;
  border-bottom:1px solid var(--line); padding-bottom:1rem;
}
.yk-toolbar,.yk-tools,.yk-pager,.yk-setting,.yk-heading-inner,.yk-sort,.yk-funnel,.yk-detail-inner {
  display:flex; align-items:center; gap:.6rem;
}
.yk-floating {
  position:absolute; top:0; inset-inline:0; z-index:25;
}
/* 浮层填满卡片内沿，负偏移与内边距相抵，保持网格的原点和可用宽度。 */
.yk-filter-panel {
  top:calc(-1 * var(--table-pad-y)); inset-inline:calc(-1 * var(--card-padding));
  padding:var(--table-pad-y) var(--card-padding) .75rem;
  background:var(--surface); border-radius:var(--card-radius) var(--card-radius) 0 0;
  border-bottom:1px solid var(--line); box-shadow:0 14px 32px -12px #0b133633;
}
.yk-fields {
  display:grid; grid-template-columns:repeat(var(--columns),minmax(0,1fr)); align-items:start;
  gap:.75rem .85rem; min-width:0;
}
.yk-field { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:.32rem; }
.yk-field-label { color:var(--muted); font-size:.8rem; font-weight:550; }
.yk-field .el-input { min-height:2.25rem; }
.yk-field .yk-trigger { overflow:hidden; text-align:left; white-space:normal; line-height:1.3; }
.yk-field .yk-list { max-width:100%; }
.yk-range { display:grid; min-width:0; align-items:center; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); gap:.3rem; color:var(--muted); }
.yk-range .el-input { min-width:0; }
.yk-field .yk-dates { width:100%; min-width:0; min-height:2.25rem; }
.yk-date-popper { --el-border-color-extra-light:var(--tint); --el-disabled-border-color:var(--line); }
@media (max-width:340px) {
  .yk-date-popper { max-width:calc(100vw - 12px); overflow:auto; }
}
/* 仅指定末列，让网格按字段顺序自动选行，末行已满时才另起一行。 */
.yk-query-actions {
  grid-column:-2 / -1; justify-self:end; align-self:end; justify-content:flex-end;
  width:max-content; max-width:100%; gap:.35rem;
}
.yk-query-actions .el-button { height:34px; padding-inline:.6rem; }
/* 独占新行时，按钮可向左利用整行空间，避免在窄列中折行。 */
@container (width > 610px) {
  .yk-full-rows .yk-query-actions { max-width:100cqi; }
}
.yk-query-actions .yk-filter-toggle.el-button {
  position:relative; flex:none; width:34px; padding:0; border-radius:9999px; color:var(--brand);
}
.yk-filter-toggle:is(.has-filters,[aria-expanded='true']) {
  background:var(--tint); border-color:color-mix(in srgb,var(--brand) 45%,var(--line));
}
.yk-filter-chevron { transition:transform var(--nav-motion); }
.yk-filter-toggle[aria-expanded='true'] .yk-filter-chevron { transform:rotate(180deg); }
.yk-badge {
  position:absolute; top:-5px; right:-6px; min-width:16px; padding:0 3px; border-radius:9999px;
  background:var(--fill); color:white; box-shadow:0 0 0 1px var(--surface);
  font-size:10px; line-height:16px; font-weight:650; pointer-events:none;
}
.yk-panel-actions { margin-top:1.1rem; justify-content:flex-end; }
.yk-chips:not(:empty) { margin-top:.75rem; }
.yk-chips .el-tag { flex:none; height:26px; }
.yk-chips { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:thin; overscroll-behavior-x:contain; }
.yk-reveal { display:grid; grid-template-rows:0fr; transition:grid-template-rows var(--duration) var(--ease); }
.yk-reveal.shown { grid-template-rows:1fr; }
.yk-toolbar { position:relative; flex-wrap:wrap; justify-content:space-between; }
.yk-business { flex:1 1 auto; }
.yk-business:empty,.yk-chips:empty { display:none; }
/* 保留工具栏原本的换行和高度，选中时在同一位置显示操作，不移动复选框和分页。 */
.yk-toolbar > :is(.yk-business,.yk-tools)[inert] { visibility:hidden; }
.yk-batch {
  position:absolute; inset:-3px 0; display:flex; align-items:center; gap:clamp(6px,1vw,16px);
  padding-inline:.65rem .32rem; background:var(--tint); border-radius:var(--radius);
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--brand) 16%,transparent);
  font-size:.84rem; white-space:nowrap;
}
.yk-batch-count { flex:none; color:var(--brand); font-variant-numeric:tabular-nums; }
.yk-batch-actions { flex:1; min-width:0; flex-wrap:nowrap; gap:.8rem; overflow-x:auto; scrollbar-width:thin; }
.yk-batch-actions .yk-row-actions,.yk-batch-actions .yk-export-selected { flex:none; }
.yk-batch-actions :is(.yk-action,.yk-export-selected):focus-visible { outline-offset:-2px; }
.yk-batch-actions .yk-row-actions { gap:.8rem; }
.yk-batch-actions :is(.yk-action,.yk-export-selected) { min-height:28px; font-size:13px; }
.yk-batch-actions .yk-export-selected { padding:0; }
.yk-batch .yk-batch-clear { flex:none; height:28px; }
.yk-batch-enter-active { transition:opacity var(--duration) ease-out,transform var(--duration) cubic-bezier(.22,1.32,.42,1); }
.yk-batch-leave-active { pointer-events:none; transition:opacity calc(var(--duration) * .55),transform calc(var(--duration) * .55) ease-in; }
.yk-batch-enter-from,.yk-batch-leave-to { opacity:0; transform:translateY(-5px) scale(.995); }
.yk-tools { margin-left:auto; flex:none; gap:.16rem; }
.yk-tools .el-button,.yk-density .el-button { margin:0; }
.yk-tools .el-button { font-size:17px; color:var(--muted); width:32px; height:32px; }
.yk-tools .el-button:is(:hover,[aria-pressed=true],[aria-expanded=true]) { background:var(--tint); color:var(--brand); }
.yk-density { display:grid; gap:2px; padding:6px; min-width:10rem; }
.yk-density .yk-density-option {
  position:relative; height:2.2rem; justify-content:flex-start; padding-inline:.75rem 2.25rem;
  border-radius:max(3px,calc(var(--radius) - 3px));
}
.yk-density .yk-density-option[aria-pressed="true"] { color:var(--brand); background:var(--tint); font-weight:600; }
.yk-density-check { position:absolute; right:.7rem; }
.yk-columns { width:23rem; transform-origin:top right; }
.yk-settings-head { padding-bottom:.4rem; margin-bottom:.4rem; border-bottom:1px solid var(--line); }
.yk-setting { gap:.4rem; padding-block:.18rem; }
.yk-setting[draggable=true] { cursor:grab; }
.yk-setting.dropping { background:var(--tint); }
.yk-setting .el-checkbox { margin:0; white-space:normal; height:auto; }
.yk-grip { color:var(--muted); flex:none; }
.yk-setting .el-button { width:27px; height:27px; font-size:14px; }
.yk-column-panel { width:15rem; }
.yk-enum { display:grid; margin-top:.4rem; }
.yk-body { overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.yk-body:focus-visible { outline-offset:1px; }
/* 普通列聚焦时避开固定操作列，操作按钮自身获得焦点时不应推动背后的表格。 */
.yk-body:not(:has(.yk-actions-column:focus-within)) { scroll-padding-right:var(--action-width); }
.yk-grid { table-layout:fixed; margin-left:auto; border-spacing:0; font-size:.88rem; text-align:left; line-height:1.5; }
.yk-head { position:sticky; top:0; z-index:3; color:var(--muted); }
.yk-heading,.yk-head .yk-mini { background:var(--head-bg); height:44px; font-size:.83rem; font-weight:600; }
.yk-head .yk-mini:first-child,.yk-heading:first-child { border-top-left-radius:var(--radius); }
.yk-heading:last-child { border-top-right-radius:var(--radius); }
.yk-heading,.yk-cell { padding:var(--row-space) .7rem; }
.yk-heading { padding-block:.5rem; }
.yk-mini { padding:0; }
.yk-align-left { text-align:left; --heading-align:flex-start; }
.yk-align-center { text-align:center; --heading-align:center; }
.yk-align-right { text-align:right; --heading-align:flex-end; }
.yk-tabular { font-variant-numeric:tabular-nums; }
.yk-heading-inner { justify-content:var(--heading-align); }
.yk-heading,.yk-mini,.yk-cell { border-bottom:1px solid var(--line); }
.yk-heading-inner,.yk-sort { gap:.4rem; }
.yk-sort,.yk-funnel { height:26px; transition:color var(--duration) var(--ease); }
.yk-funnel { justify-content:center; width:24px; border-radius:var(--radius); }
.yk-sort:is(.highlighted,:hover),.yk-funnel:is(.highlighted,:hover,[aria-expanded=true]) { color:var(--brand); }
.yk-funnel:is(.highlighted,:hover,[aria-expanded=true]) { background:var(--tint); }
.yk-row:hover { --row-bg:var(--row-hover); }
.yk-row.chosen { --row-bg:color-mix(in srgb,var(--yk-primary) 10%,var(--card-solid)); }
.yk-row .yk-mini,.yk-cell {
  background:var(--row-bg,var(--fixed-bg,transparent));
  transition:background-color var(--row-duration,var(--duration)) var(--ease),padding-block var(--nav-motion);
}
.yk-fixed { position:sticky; z-index:1; }
/* 横向滚动时即时遮住下方内容，连续固定多列时仅在靠近滚动区的一侧显示阴影。 */
.yk-body:is(.can-scroll-left,.can-scroll-right) { --row-duration:0s; }
.can-scroll-left .yk-fixed-left { --fixed-bg:var(--card-solid); --edge-shadow:6px 0 10px -8px #10142733; }
.can-scroll-right .yk-fixed-right { --fixed-bg:var(--card-solid); --edge-shadow:-6px 0 10px -8px #10142733; }
.yk-fixed-edge { box-shadow:var(--edge-shadow,none); }
.yk-actions-column { right:0; z-index:2; white-space:nowrap; }
.yk-action-heading,.yk-row-actions { width:max-content; text-align:left; white-space:nowrap; }
.yk-row-actions { display:flex; flex-wrap:nowrap; justify-content:flex-start; align-items:center; gap:10px; }
.yk-row-actions .yk-action,.yk-action-menu .yk-action { margin:0; flex:none; }
.yk-row-actions .yk-action { padding:0; min-height:28px; font-size:14px; }
.yk-row-actions .yk-more { width:28px; height:28px; font-weight:700; letter-spacing:2px; border-radius:var(--radius); }
.yk-more:is(:hover,:focus-visible,[aria-expanded=true]) { background:var(--tint); }
.yk-action-menu { display:grid; min-width:8rem; margin:-6px; }
.yk-action-menu .yk-action { justify-content:flex-start; }
.yk-confirm { width:15rem; }
/* 保留操作列固定时，压缩横向留白，让窄屏首列仍能显示订单号。 */
.yk-compact-grid .yk-heading,.yk-compact-grid .yk-cell { padding-inline:6px; }
.yk-compact-grid .yk-row-actions { gap:5px; }
.yk-compact-grid .yk-action,.yk-compact-grid .order-id { font-size:12px; }
.yk-compact-grid .yk-more { width:24px; }
.yk-expand { transition:transform var(--duration) var(--ease); }
.yk-expand[aria-expanded=true] { transform:rotate(90deg); color:var(--brand); }
.yk-detail { padding:0; background:color-mix(in srgb,var(--brand) 5%,transparent); }
.yk-clip { overflow:hidden; min-height:0; }
.yk-detail-inner { padding:1rem; gap:1.6rem; flex-wrap:wrap; }
.yk-loading { padding:1.2rem; }
.yk-pager { flex:none; flex-wrap:wrap; border-top:1px solid var(--line); padding-top:.8rem; gap:.5rem 1rem; }
.yk-pager .yk-select { min-width:7rem; }
.yk-pager .el-pagination { margin-left:auto; }
@container (max-width: 610px) {
  .yk-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .yk-full-pairs .yk-query-actions { max-width:100cqi; }
}
@container (max-width: 430px) {
  .yk-fields { grid-template-columns:minmax(0,1fr); gap:.5rem; }
  .yk-query-actions { gap:.3rem; }
  .yk-query-actions .el-button { padding-inline:.55rem; }
  .yk-query .yk-field-label { position:absolute; clip-path:inset(50%); }
}
@media (max-height:620px),(max-width:760px) {
  .ops-main:has(> .yk-fill) { padding-block:var(--ops-top) .65rem; }
  .yk-table { --card-padding:.72rem; padding-bottom:var(--table-pad-y); gap:.6rem; }
  .yk-toolbar { gap:.4rem; }
  .yk-tools { gap:0; }
  .yk-tools .el-button { width:28px; height:30px; }
  .yk-query { padding-bottom:.6rem; }
  .yk-pager { padding-top:.5rem; justify-content:center; gap:.4rem .8rem; }
  .yk-pager .el-pagination { margin-inline:auto; }
}
.yk-mobile-summary { display:none; }
@media (max-width:600px) {
  .yk-mobile-summary { display:block; color:var(--muted); font-size:.79rem; }
  .yk-detail-inner { width:calc(100vw - 4rem); gap:.45rem 1rem; }
}
@media (max-height:650px) {
  .yk-table { gap:.45rem; }
  .yk-query { padding-bottom:.45rem; }
  .yk-pager { padding-top:.35rem; }
}
@media (max-height:520px) {
  .operations:has(.yk-fill):not(:has(.content-fullscreen)) { --header:46px; }
  .ops-main:has(> .yk-fill) { padding-block:.3rem; }
  .yk-toolbar .ops-note { display:none; }
  .yk-table .yk-heading,.yk-table .yk-head .yk-mini { height:34px; padding-block:.16rem; }
  .yk-table .yk-cell { padding-block:calc(var(--row-space) * .5); }
  .yk-fields { row-gap:.35rem; }
  .yk-query .yk-field-label { position:absolute; clip-path:inset(50%); }
  .yk-table { --table-pad-y:.35rem; }
}
@media (max-width:380px) {
  .ops-card { --card-padding:.65rem; }
}

/* 顶栏独立缩放，按内容区实际宽度逐步收起辅助文字。 */
.ops-header { container:ops-header / inline-size; }
.ops-header .header-tool {
  display:inline-flex; flex:none; width:34px; height:34px; padding:0;
  font-size:18px; color:var(--ink); border:1px solid var(--line); background:var(--panel);
}
.ops-header .header-tool:is(:hover,:focus-visible,[aria-expanded=true]) { color:var(--brand); background:var(--tint); }
.ops-header > .el-button + .el-button { margin-left:0; }
@container ops-header (max-width:1080px) {
  .operations .environment { display:none; }
  .operations .command-trigger { margin-left:auto; }
}
@container ops-header (max-width:785px) {
  .top-identity .nav-title,.top-identity .el-icon,.operations .crumbs { display:none; }
  .operations .ops-brand { max-width:28%; }
}
@media (max-width:350px) {
  .operations .ops-header { gap:3px; padding-right:6px; }
}
@container ops-header (max-width:425px) {
  .operations .ops-brand { padding-left:10px; gap:0; }
  .operations .brand-title { display:none; }
}

/* 弹窗与表单里的选择器限制在字段宽度内，长名称可换行。 */
.ops-form-select { width:100%; min-width:0; --select-padding:.35rem .7rem; }
.ops-form-select .yk-trigger,.ops-form-select .yk-option {
  line-height:1.45; text-align:left; white-space:normal; overflow-wrap:anywhere;
}
.ops-form-select .yk-list { min-width:100%; width:100%; background:var(--surface); }
.ops-copy {
  display:inline-flex; align-items:center; gap:.3rem; max-width:100%; text-align:left;
  white-space:normal; overflow-wrap:anywhere; cursor:pointer;
}
.ops-copy .copy-icon { flex:none; width:1em; height:1em; opacity:0; transition:opacity var(--nav-motion); }
.ops-copy:is(:hover,:focus-visible) { color:var(--brand); }
.ops-copy:is(:hover,:focus-visible) .copy-icon { opacity:1; }
@media (hover:none) { .ops-copy .copy-icon { opacity:.65; } }

.order-tag[data-tone] {
  display:inline-block; max-width:100%; line-height:1.35; white-space:normal; overflow-wrap:anywhere;
  --badge:var(--brand); color:var(--badge); background:color-mix(in srgb,var(--badge) 11%,transparent);
}
.order-tag[data-tone='neutral'] { --badge:var(--muted); }
.order-tag[data-tone='success'] { --badge:#057458; }
.order-tag[data-tone='warning'] { --badge:#985407; }
.order-tag[data-tone='danger'] { --badge:#b72e45; }
.order-tag[data-tone='info'] { --badge:#036994; }
[data-mode='dark'] .order-tag[data-tone='success'] { --badge:#57e8c0; }
[data-mode='dark'] .order-tag[data-tone='warning'] { --badge:#ffcf83; }
[data-mode='dark'] .order-tag[data-tone='danger'] { --badge:#ff99ab; }
[data-mode='dark'] .order-tag[data-tone='info'] { --badge:#78d9ff; }
`,
  'README.md': "# 运营工作台\n\n使用 pnpm install 安装，pnpm dev 启动，pnpm build 执行严格类型检查和 Vite 构建。公开配置位于 src/template-config.json，不要写入密钥。\n\n## 入口与数据\n\n- src/main.ts 注册 Pinia、Element Plus、路由和权限指令。App.vue 管理外观、身份和导航，layouts/AdminLayout.vue 管理标签和按页缓存。\n- src/stores/admin.ts 维护工作区。本地存储按路径、应用名和接口模式隔离。首次进入为超级管理员，可切换身份或退出后用已启用账户邮箱及至少 6 位测试字符登录。请勿使用真实密码。超级管理员可在设置或菜单页重置本机数据。\n- src/router/index.ts 只注册当前身份允许的页面。菜单隐藏保留直达能力。更改角色权限会更新路由和操作；删除角色前请转移成员。新增页面后在角色矩阵中勾选对应权限。内置视图还会校验其基础权限。KPI 页读取概览数据，表格、表单和公告按菜单 ID 保存记录。\n- mock 使用本地订单。详情抽屉可复制订单号、查看流转记录、收款、发货、完成或退款。具有订单创建或任一流转权限的账户可以编辑并保存最多 500 字的内部备注。备注保存在本机，避免填写敏感信息。\n- live 通过 src/api/operations.ts 匿名读取 GET /operations。返回 orders 数组（唯一 id、customer、数值 amount、status，可选 channel 和 ISO 时间 createdAt）和 users 客户数组（id、name、email）。客户与管理账户分开。接口订单只读，趋势只统计有时间的订单。净收入排除待处理和已退款订单。\n- 点击悬浮侧栏右侧按钮或聚焦后按 Enter、空格，可切换 72px 图标栏。上下拖动按钮可调整位置，松开后在本机保存相对位置。右上角外观面板可切换主题、布局、语言与动效，偏好独立保存。\n\n## 顶栏、账户与本地存储\n\n- 点击搜索或按 ⌘K / Ctrl+K 打开命令面板。可以输入中英文名称、路径或多个关键词，用方向键选择、Enter 执行、Esc 关闭。新建订单仅在 mock 模式、可访问订单页且有 `orders:create` 权限时显示。\n- 通知中心记录订单创建和流转、用户与角色变更及公告发布。操作成功通知仅投递给操作者，可在设置中关闭。公告按页面权限共享，每个账号分别已读。点击通知仅在目标仍可访问时跳转。公告页的业务确认独立于通知中心已读状态。\n- 身份菜单和命令面板都可以进入个人中心或锁屏。个人中心的姓名、邮箱同步更新当前账号，邮箱需唯一，最近登录最多保留 8 条。演示锁屏密码及修改密码表单的当前密码均为 `123456`。密码修改只演示校验，不更改登录规则，也不保存密码。切换账号会退出登录并清除锁屏。\n- 本机工作区键为 `ops:v3:<pathname>:<name>:<mode>`，含锁屏状态和每个账号的个人资料、登录记录。该键后加 `:notifications` 保存最近 300 条消息。最近访问和固定标签分别使用 `ops:recent:<pathname>:<name>:<mode>:<accountId>`（最多 6 页）和同结构的 `ops:pins` 键。外观与语言仍使用 `yk-theme-i18n`。\n- `/profile`、`/403`、`/404`、`/500` 为内置路径。旧菜单如占用新增的 `/profile` 或 `/500`，恢复时将其移至 `/custom/profile` 或 `/custom/500`，冲突时追加数字后缀，菜单 ID、权限和已有记录不变。更新收藏链接时请以菜单页显示的路径为准。\n\n## 标签与列表\n\n- 所有打开的标签按菜单 ID 分别缓存，包含使用同一组件的不同配置页和个人中心。菜单的 keepAlive 字段为兼容旧配置保留。切换标签保留筛选、分页与输入，关闭或刷新标签会丢弃其草稿。页面重载及切换身份不保留组件实例。\n\n- 右键标签或按 Shift+F10 打开菜单。中键关闭未固定的标签，至少保留一个。固定项按身份保存，刷新只重建目标页面。Esc 先关闭浮层，再退出表格或内容区全屏。\n- 订单、用户、角色和审计使用 src/components/YkDataTable.vue。字段与列定义见 dataTable.ts，行必须有唯一字符串 id。heightMode 默认 fill，嵌入普通页面可设为 auto。expandMode 默认 popover，也支持 inline。区间上限使用字段名加 .end，日期按本地自然日筛选。\n- 日期面板只在输入框上方或下方打开。居中时两侧至少留出 16px，否则与靠近视口一侧的输入框边缘对齐。对齐后仍越界时，优先让面板留在视口内。\n- 点击重置旁的圆形箭头展开或收起更多筛选，角标表示已应用的额外筛选项数。查询条件与列筛选取交集，行选择限当前页。列设置按 tableKey 本地保存，支持拖动或按钮调整顺序，至少保留一列。窄屏空间不足时仅操作列保持固定，可用 compactWidth 指定表格可视宽度小于 600px 时的列宽。\n- 选择行后，批量栏在原工具栏位置显示。混选订单时每个动作只处理符合流转条件的订单，确认时显示数量。具有 `orders:approve` 权限可确认删除选中的演示订单，删除不可撤销。启停用户会跳过当前账号、内置管理员、无权管理的账号和状态未变的账号。批量操作写入审计，通知遵循工作区设置。\n- 工具栏下载按钮导出全部筛选结果，批量栏导出所选行。此生成示例没有模板定义文件，导出直接按角色权限开放，订单使用 `orders:export`，用户使用 `users:manage`，不使用生成配置的 `allowExport` 开关。CSV 使用 UTF-8 BOM，按当前可见列的固定位置和顺序排列，跳过操作列。订单号与客户、姓名与邮箱分别拆成两个字段。状态、渠道等使用当前语言的显示值。\n- 表格通过 `exportPermission` 启用导出，列可用 `exportValue` 格式化单值或用 `exportFields` 拆分字段。`batch` 插槽提供 `selected`、`clearSelection` 和适合当前宽度的 `inlineLimit`。行密度默认跟随外观，手动选择后按 `yk-table-density:<tableKey>` 保存紧凑、标准或宽松（`compact`、`comfortable`、`spacious`）。移除相应键并刷新即可重新跟随外观。\n- mock 工作区沿用 `ops:v3:<pathname>:<name>:<mode>`，增加 `ordersInitialized` 区分初次加载和主动清空。旧订单补齐 `note`、`updatedAt`、`operator` 和历史事件说明，仅为缺少操作人的演示起始状态补建前序事件，已有操作保留。升级前可备份工作区键，回退时恢复旧版本和备份。\n- Column.kind 同时决定表头、排序与筛选控件和单元格的对齐。text（默认）及 time 靠左，金额、计数和百分比用 number 靠右，time 和 number 使用等宽数字。status、switch、selection、index、expand、icon、avatar 居中。actions 固定在最右侧，表头和按钮均左对齐，key 为 actions 时可省略 kind。\n- 操作列按表头和当前页最宽可见按钮组自动定宽，测量前使用 width 或 compactWidth。宽屏剩余空间分给普通列。\n- 操作列使用 YkRowActions，传入含唯一 key、label、run 的 RowAction 数组。先按 visible 和 permission 过滤，再按 view、workflow（默认）、danger 排列。前三项直接显示，其余从“更多操作”打开，方向键选择，Esc 关闭。danger 必须确认，可通过 confirm 指定提示语。确认框箭头指向触发按钮，从菜单发起时指向“更多操作”。\n- 订单的支付方式、负责人、城市均为根据订单号生成的演示数据，不属于接口字段。接入真实业务时请替换 OrdersView.vue 中的 dimension 及对应选项。\n\n## 部门、字典与水印\n\n- 部门管理 `/system/departments` 使用 `departments:read` 和 `departments:write`，数据字典 `/system/dicts` 使用 `dicts:read` 和 `dicts:write`。超级管理员可读写，运营经理默认可读两页，客服默认可读部门。页面权限控制管理入口，业务页可直接使用部门名称和字典文案。写入同时校验权限并记录审计，操作通知遵循系统设置。\n- 用户管理按部门及全部下级筛选，人数包含停用账号。可用中英文名称或编码搜索，窄屏从工具栏打开部门抽屉。停用部门保留已有成员，新成员只能分配到启用的部门。删除前须移走下级和成员。\n- `src/composables/useDict.ts` 的 `useDict(code)` 返回排序后的启用选项、双语标签和色调。停用保留历史文案，删除后未匹配的值回显原码并使用中性色。内置类型编码和已有项的业务值锁定。删除类型会连带删除字典项，业务记录和订单流转不变。没有可用业务渠道时无法创建订单，重新添加 `order_channel` 和启用项即可恢复。\n- `v-auth` 接受单个权限码或任一满足即可的数组，`v-permission` 继续可用。点击订单号或用户邮箱可复制，订单详情从行操作打开。在系统设置开启“页面水印”并保存后，水印显示当前姓名、角色与本地日期。水印只用于演示和提醒，不能防止截图或恶意篡改。\n- 以上数据沿用工作区键，新增 `departments`、`users[].departmentId`、`dicts[].items` 和 `settings.watermark`（默认关闭）。旧快照按账号角色补齐部门并添加新菜单，冲突的原路径迁至 `/custom/system/…`，必要时加数字后缀。迁移前可备份原工作区键，回退时恢复原版本与该键。工作区重置会还原示例数据。\n\n## 页面构建器\n\n- 具有 `menus:manage` 的账号可从系统管理进入 `/#/system/page-builder`，也可在菜单与页面选择表格或表单的“在构建器中编辑”。窄屏下入口收在“更多操作”。草稿随标签缓存，新建、导入其他草稿、关闭或刷新标签会替换当前草稿。\n- 左侧设置双语名称、路径、图标、导航可见性和权限码，点字段名展开编辑。字段标识唯一，以字母开头，可含数字和下划线。静态选项包含值和双语标签，字典引用 `dictCode`。右侧使用真实控件，预览记录只保留在组件内，改动字段会重新生成示例。\n- 发布会立即创建菜单和路由，再次发布更新同一菜单。隐藏只影响导航。新权限在角色矩阵分配，拥有页面权限的账号可维护表格记录或提交表单。重命名字段标识后旧值保留在原标识下，不自动迁移。删除菜单同时删除其结构和记录。\n- `src/builder/schema.ts` 定义结构和校验。工作区键仍为 `ops:v3:<pathname>:<name>:<mode>`。新增 `pageSchemas[menuId]` 保存 `{ zh, en, path, icon, visible, permission, type, fields }`，`type` 为 `table` 或 `form`。独立的 `pageRecords[menuId]` 保存 `{ id, values: { [字段标识]: string | number | boolean } }[]`，日期为 YYYY-MM-DD。两种接口模式下，构建器数据均在本机。表格偏好沿用列设置与密度键，tableKey 为 `schema-<menuId>`，预览为 `schema-preview`。\n- 升级会补齐空映射和构建器菜单，冲突的原路径迁到 `/custom/system/page-builder`，必要时附加数字。旧表格和表单在首次发布结构前原样使用 `pages[menuId]`，发布后保留原工单但只展示新记录。KPI 和公告不参与转换。升级前可备份整个工作区键，回退时恢复原版本及备份。\n- 可复制或下载 JSON 和 Vue 3 单文件组件。将导出的 Vue 文件放入本项目 `src/views`，它内嵌字段配置并复用 `src/builder/SchemaPage.vue`。传入对应的已发布 `pageId` 可绑定工作区，省略时只使用临时数据。导出不含业务记录。\n\n## AI 助手\n\n- 点击顶栏星光图标，默认演示模式在本机运行。今日统计按浏览器本地日期和订单创建时间计算，净收入计入已支付、已发货、已完成，最高渠道按订单量，退款率为已退款笔数占比。可以提问“有多少用户和部门”，或输入“创建库存列表，包含名称、库存、日期”。生成的结构可导入预览或直接发布。通知只生成草稿。\n- 点抽屉顶部的模式按钮可配置兼容 Chat Completions 的服务。默认 Base URL 为 `https://api.openai.com/v1`，模型为 `gpt-4o-mini`。仅接受 HTTPS 或本机 HTTP，服务须允许浏览器跨域访问。自定义模式向配置地址下的 `/chat/completions` 发送当前问题和有权查看的工作区统计，不转发历史、订单明细或用户清单。更换地址时清除密钥，不跟随重定向。\n- 设置与最近 30 轮会话分别使用 `ops:ai:settings:<pathname>:<name>:<mode>:<accountId>` 和 `ops:ai:history:<pathname>:<name>:<mode>:<accountId>`。**API Key 以明文保存在浏览器 localStorage**，同源脚本可以读取。仅使用可信设备、服务和测试密钥。切回演示模式或重置工作区不会删除独立的助手存储，请在助手内分别点击“重置并清除密钥”和“清空记录”。\n\n## 上线前\n\n身份切换、格式校验、前端权限和最近 500 条本地审计记录仅用于演示。请替换为服务端登录、会话、授权、审计以及订单写入接口，移除演示身份入口。请勿将敏感数据写入本地存储。\n",
  "src/components/CommandPalette.vue": "<script setup lang=\"ts\">\nimport { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'\nimport { useRoute, useRouter } from 'vue-router'\nimport type { InputInstance } from 'element-plus'\nimport { Lock, Moon, Plus, Search, Sunny, Switch, User } from '@element-plus/icons-vue'\nimport { icons, profileTab, type MenuEntry } from '../domain'\nimport { useLabels } from '../composables/useLabels'\nimport { mock, useAdmin } from '../stores/admin'\nimport config from '../template-config.json'\n\nconst admin = useAdmin()\nconst route = useRoute(), router = useRouter()\nconst { tr, title, state, en } = useLabels()\nconst shortcut = /Mac|iPhone|iPad|iPod/i.test(navigator.platform) ? '⌘K' : 'Ctrl K'\nconst dialog = ref<HTMLDialogElement>(), input = ref<InputInstance>()\nconst query = ref(''), selected = ref(0), dark = ref(false)\nconst narrow = matchMedia('(max-width: 420px)')\nconst compact = ref(narrow.matches)\nfunction resize() { compact.value = narrow.matches }\nonMounted(() => narrow.addEventListener('change',resize))\nonBeforeUnmount(() => narrow.removeEventListener('change',resize))\nconst prompt = computed(() => tr('搜索页面或操作','Search pages or actions'))\n\n// 按账户保存菜单 ID，菜单改名、改路径或权限被撤销后仍以当前路由表为准。\nconst recentKey = 'ops:recent:' + [location.pathname,config.name,config.mode,admin.db.accountId].join(':')\nfunction restore():string[] {\n  try {\n    const ids:unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]')\n    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) return [...new Set<string>(ids)].slice(0,6)\n    admin.storageError = true\n  } catch { admin.storageError = true }\n  return []\n}\nconst recent = ref(restore())\nwatch(() => route.path, path => {\n  const id = path === profileTab.path ? profileTab.id : admin.permitted.find(m => m.path === path)?.id\n  if (!id || recent.value[0] === id) return\n  recent.value = [id,...recent.value.filter(key => key !== id)].slice(0,6)\n  try { localStorage.setItem(recentKey,JSON.stringify(recent.value)) }\n  catch { admin.storageError = true }\n}, { immediate:true })\n\ninterface Command {\n  id:string\n  label:string\n  icon:Component\n  aliases:string[]\n  run:() => void\n}\nfunction page(item:MenuEntry):Command {\n  return { id:item.id,label:title(item),icon:icons[item.icon],aliases:[item.zh,item.en,item.path],\n    run:() => router.push(item.path) }\n}\nconst profile = computed<Command>(() => ({\n  id:profileTab.id,label:title(profileTab),icon:User,aliases:[profileTab.zh,profileTab.en,profileTab.path],\n  run:() => router.push(profileTab.path)\n}))\nconst actions = computed<Command[]>(() => {\n  const choices:Command[] = []\n  const orders = admin.page('OrdersView')\n  if (orders && mock && admin.can('orders:create')) {\n    choices.push({ id:'create',label:tr('新建订单','Create Order'),icon:Plus,aliases:['创建订单','新建订单','Create Order'],\n      run:() => router.push({ path:orders.path,query:{ create:'1' } }) })\n  }\n  choices.push({\n    id:'theme',icon:dark.value ? Sunny : Moon,\n    label:dark.value ? tr('切换浅色主题','Switch to light mode') : tr('切换深色主题','Switch to dark mode'),\n    aliases:['切换浅色主题','切换深色主题','Toggle theme','Light mode','Dark mode'],\n    run:() => { state.value.mode = dark.value ? 'light' : 'dark' }\n  },{\n    id:'language',icon:Switch,label:tr('切换中英文','Switch language'),\n    aliases:['切换中英文','切换语言','Switch language','English','中文','Chinese'],\n    run:() => { state.value.lang = en.value ? 'zh-CN' : 'en' }\n  },{\n    id:'lock',icon:Lock,label:tr('锁屏','Lock Screen'),aliases:['锁屏','Lock Screen'],run:() => admin.lock()\n  },profile.value)\n  return choices\n})\n\n// 每个词独立匹配。优先连续文本，再按顺序查找字符，保留原始索引用于高亮。\nfunction positions(value:string,token:string) {\n  const text = value.toLowerCase()\n  const hits:number[] = []\n  let cursor = Math.max(0,text.indexOf(token))\n  for (const char of token) {\n    const index = text.indexOf(char,cursor)\n    if (index < 0) return\n    hits.push(index)\n    cursor = index + char.length\n  }\n  return hits\n}\nfunction match(command:Command,tokens:string[]) {\n  const fields = [command.label,...command.aliases]\n  const highlights = new Map<string,Set<number>>([[command.label,new Set()]])\n  for (const token of tokens) {\n    const found = fields.some(value => {\n      const indices = positions(value,token)\n      if (!indices) return false\n      const marks = highlights.get(value) ?? new Set<number>()\n      indices.forEach(index => marks.add(index))\n      highlights.set(value,marks)\n      return true\n    })\n    if (!found) return []\n  }\n  const parts = Array.from(highlights,([value,marks]) => {\n    const chunks:{ hit:boolean; text:string }[] = []\n    let offset = 0\n    for (const char of value) {\n      const hit = marks.has(offset)\n      const last = chunks.at(-1)\n      if (last?.hit === hit) last.text += char\n      else chunks.push({ hit,text:char })\n      offset += char.length\n    }\n    return chunks\n  })\n  return [{ command,parts }]\n}\nconst groups = computed(() => {\n  const pages = admin.permitted.map(page)\n  const tokens = query.value.toLowerCase().split(/\\s+/).filter(Boolean)\n  const visited = tokens.length ? [] : recent.value.flatMap(id =>\n    id === profileTab.id ? [profile.value] : pages.filter(item => item.id === id))\n  let index = 0\n  const sections = [\n    { heading:tr('最近访问','Recent'),items:visited },\n    { heading:tr('操作','Actions'),items:actions.value.filter(item => !visited.includes(item)) },\n    { heading:tr('页面','Pages'),items:pages.filter(item => !visited.includes(item)) }\n  ]\n  // 输入页面名称时优先导航，避免“订单”默认触发新建订单。\n  if (tokens.length) sections.reverse()\n  return sections.map(group => ({ heading:group.heading,\n    rows:group.items.flatMap(item => match(item,tokens)).map(row => ({ ...row,index:index++ }))\n  })).filter(group => group.rows.length)\n})\nconst results = computed(() => groups.value.flatMap(group => group.rows))\nconst optionId = (index:number) => 'command-option-' + index\nfunction reveal() {\n  nextTick(() => {\n    if (!dialog.value?.open) return\n    if (!selected.value) document.getElementById('command-list')?.scrollTo(0,0)\n    else document.getElementById(optionId(selected.value))?.scrollIntoView({ block:'nearest' })\n  })\n}\nwatch(results, () => { selected.value = 0; reveal() })\n\nfunction close() { dialog.value?.close() }\nfunction toggle() {\n  if (admin.locked || !admin.authenticated) return\n  if (dialog.value?.open) return close()\n  dark.value = document.documentElement.dataset.mode === 'dark'\n  query.value = ''\n  selected.value = 0\n  dialog.value?.showModal()\n  input.value?.focus()\n  reveal()\n}\nfunction execute(index:number) {\n  const row = results.value[index]\n  if (!row) return\n  close()\n  row.command.run()\n}\nfunction onKey(event:KeyboardEvent) {\n  if (event.isComposing || admin.locked) return\n  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {\n    event.preventDefault()\n    if (!event.repeat) toggle()\n    return\n  }\n  if (!dialog.value?.open || !['ArrowDown','ArrowUp','Enter','Escape','Tab'].includes(event.key)) return\n  event.preventDefault()\n  event.stopPropagation()\n  if (event.key === 'Escape') return close()\n  if (event.key === 'Enter') return execute(selected.value)\n  if (event.key === 'Tab') return input.value?.focus()\n  const count = results.value.length\n  if (!count) return\n  selected.value = (selected.value + count + (event.key === 'ArrowDown' ? 1 : -1)) % count\n  reveal()\n}\nwatch(() => admin.locked, locked => { if (locked) close() })\nonMounted(() => window.addEventListener('keydown',onKey,true))\nonBeforeUnmount(() => window.removeEventListener('keydown',onKey,true))\n</script>\n\n<template>\n  <el-button class=\"command-trigger\" :aria-label=\"prompt\" aria-haspopup=\"dialog\" aria-controls=\"commands\" @click=\"toggle\">\n    <el-icon :size=\"17\"><Search /></el-icon>\n    <span class=\"command-placeholder\">{{ tr('搜索','Search') }}</span>\n    <kbd class=\"command-key command-shortcut\">{{ shortcut }}</kbd>\n  </el-button>\n  <Teleport to=\"body\">\n    <dialog id=\"commands\" ref=\"dialog\" class=\"command-panel\" :aria-label=\"tr('命令面板','Command palette')\" @click.self=\"close\">\n      <div class=\"command-body\">\n        <div class=\"command-search\" @mousedown.self.prevent>\n          <el-icon :size=\"22\"><Search /></el-icon>\n          <el-input v-model=\"query\" ref=\"input\" class=\"command-input\" autofocus role=\"combobox\" autocomplete=\"off\"\n            aria-expanded=\"true\" aria-controls=\"command-list\" aria-autocomplete=\"list\"\n            :aria-activedescendant=\"results.length ? optionId(selected) : undefined\" :aria-label=\"prompt\" :placeholder=\"compact ? tr('搜索','Search') : prompt\" />\n          <el-button class=\"command-dismiss\" text tabindex=\"-1\" :aria-label=\"tr('关闭','Close')\" @mousedown.prevent @click=\"close\">Esc</el-button>\n        </div>\n        <div id=\"command-list\" class=\"command-scroll\" role=\"listbox\" :aria-label=\"tr('搜索结果','Search results')\" @mousedown.prevent>\n          <section v-for=\"group in groups\" :key=\"group.heading\" role=\"group\" :aria-label=\"group.heading\">\n            <h3 class=\"command-heading\">{{ group.heading }}</h3>\n            <div v-for=\"row in group.rows\" :key=\"row.command.id\" :id=\"optionId(row.index)\" class=\"command-option\"\n              role=\"option\" :aria-selected=\"selected === row.index\" @mousemove=\"selected = row.index\" @click=\"execute(row.index)\">\n              <el-icon class=\"command-icon\" :size=\"18\"><component :is=\"row.command.icon\" /></el-icon>\n              <div class=\"command-label\">\n                <span v-for=\"(part,i) in row.parts\" :key=\"i\" :class=\"{ 'command-alias':i > 0 }\">\n                  <component v-for=\"(chunk,j) in part\" :key=\"j\" :is=\"chunk.hit ? 'mark' : 'span'\"\n                    :class=\"{ 'command-hit':chunk.hit }\">{{ chunk.text }}</component>\n                </span>\n              </div>\n              <span v-if=\"row.index === selected\" class=\"command-enter\" aria-hidden=\"true\">↵</span>\n            </div>\n          </section>\n          <div v-if=\"!results.length\" class=\"command-empty\" role=\"status\">{{ tr('未找到匹配的页面或操作','No matching pages or actions') }}</div>\n        </div>\n        <footer class=\"command-footer\" @mousedown.prevent>\n          <kbd class=\"command-key\">↑↓</kbd>{{ tr('选择','Navigate') }}\n          <kbd class=\"command-key\">↵</kbd>{{ tr('执行','Run') }}\n          <kbd class=\"command-key\">Esc</kbd>{{ tr('关闭','Close') }}\n        </footer>\n      </div>\n    </dialog>\n  </Teleport>\n</template>\n\n<style>\nhtml:has(.command-panel[open]) { overflow:hidden; }\n.ops-header .command-trigger {\n  height:34px; min-width:34px; padding:0 .55rem; color:var(--muted);\n  border-color:var(--line); background:var(--panel); font-size:.84rem;\n}\n.command-trigger:is(:hover,:focus-visible) { color:var(--brand); background:var(--tint); }\n.command-placeholder { margin-inline:.45rem 2.5rem; }\n.command-key,.command-search .command-dismiss {\n  padding:0 .34rem; font-family:inherit; font-size:.72rem; font-weight:600; line-height:1.5;\n  color:var(--muted); background:var(--paper); border:1px solid var(--line); border-radius:5px;\n}\n.command-search .command-dismiss { height:1.6rem; }\n@container ops-header (max-width: 940px) {\n  .ops-header .command-trigger { padding:0; width:34px; }\n  .command-placeholder,.command-shortcut { display:none; }\n}\n.command-panel {\n  position:fixed; inset:min(12dvh,7rem) auto auto 50%; margin:0; padding:0; translate:-50% 0;\n  width:min(38rem,100vw - 24px); max-width:none; max-height:none; overflow:hidden;\n  color:var(--ink); background:var(--surface); border:1px solid var(--line); border-radius:calc(var(--radius) + 7px);\n  box-shadow:0 24px 80px -20px #090d3266; transform-origin:50% 15%; opacity:0; transform:scale(.94);\n}\n.command-panel::backdrop { background:#07092552; backdrop-filter:blur(7px); opacity:0; }\n.command-panel,.command-panel::backdrop {\n  transition:opacity var(--duration) ease-out, transform var(--duration) var(--ease),\n    display var(--duration) allow-discrete, overlay var(--duration) allow-discrete;\n}\n[data-motion='spring'] .command-panel[open] { transition-timing-function:ease-out,cubic-bezier(.34,1.56,.64,1),linear,linear; }\n.command-panel[open],.command-panel[open]::backdrop { opacity:1; transform:scale(1); }\n@starting-style {\n  .command-panel[open] { opacity:0; transform:scale(.94); }\n  .command-panel[open]::backdrop { opacity:0; }\n}\n.command-body { display:flex; flex-direction:column; max-height:min(76dvh,36rem); }\n.command-search,.command-option,.command-footer { display:flex; align-items:center; }\n.command-search { gap:.7rem; padding:.85rem 1.1rem; color:var(--brand); border-bottom:1px solid var(--line); }\n.command-search > .el-icon { pointer-events:none; }\n.command-search .command-input {\n  min-width:0; font-size:1rem; --el-input-bg-color:transparent; --el-input-border-color:transparent;\n  --el-input-focus-border-color:transparent; --el-input-hover-border-color:transparent;\n}\n.command-scroll { padding:0 .6rem .6rem; overflow:auto; scrollbar-width:thin; overscroll-behavior:contain; }\n.command-heading { margin:.9rem .7rem .4rem; font-size:.76rem; color:var(--muted); font-weight:600; }\n.command-option { gap:.8rem; padding:.55rem .7rem; cursor:pointer; border-radius:var(--radius); font-size:.94rem; }\n.command-option[aria-selected='true'] { color:var(--brand); background:var(--tint); }\n.command-option .command-icon { flex:none; color:var(--muted); }\n.command-option[aria-selected='true'] .command-icon { color:inherit; }\n.command-label { flex:1; min-width:0; }\n.command-enter { font-size:1.15rem; line-height:1; }\n.command-hit { color:var(--brand); background:color-mix(in srgb,var(--yk-primary) 16%,transparent); font-weight:700; }\n.command-alias { margin-left:.6rem; font-size:.8rem; color:var(--muted); }\n.command-empty { padding:2.5rem 1rem; color:var(--muted); text-align:center; }\n.command-footer { gap:.36rem; padding:.68rem 1rem; border-top:1px solid var(--line); color:var(--muted); font-size:.75rem; }\n.command-footer .command-key:not(:first-child) { margin-left:.55rem; }\n@media (max-width:420px) {\n  .command-search { gap:.4rem; padding:.65rem .8rem; }\n  .command-footer { gap:4px; padding:.68rem .6rem; font-size:12px; white-space:nowrap; }\n  .command-footer .command-key { font-size:11px; padding-inline:4px; }\n  .command-footer .command-key:not(:first-child) { margin-left:5px; }\n}\n@media (max-height:480px) {\n  .command-panel { top:12px; }\n  .command-body { max-height:calc(100dvh - 26px); }\n  .command-search,.command-footer { padding-block:.4rem; }\n}\n</style>\n",
  "src/components/ExceptionCard.vue": "<script setup lang=\"ts\">\nimport type { Component } from 'vue'\nimport { Back, HomeFilled } from '@element-plus/icons-vue'\nimport { useRouter } from 'vue-router'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\n\ndefineProps<{ code:'403'|'404'|'500'; icon:Component; heading:string; message:string }>()\nconst admin = useAdmin()\nconst { tr } = useLabels()\nconst router = useRouter()\nfunction back() {\n  if (router.options.history.state.back) router.back()\n  else void router.replace(admin.home === '/403' ? '/profile' : admin.home)\n}\n</script>\n<template>\n  <section class=\"ops-card auth-panel stack exception-card\">\n    <div class=\"exception-art\">\n      <el-icon :size=\"44\" class=\"exception-symbol\"><component :is=\"icon\" /></el-icon>\n      <strong class=\"error-code\">{{ code }}</strong>\n    </div>\n    <div>\n      <h1 class=\"ops-title\">{{ heading }}</h1>\n      <div class=\"ops-note exception-message\">{{ message }}</div>\n    </div>\n    <div class=\"actions exception-actions\">\n      <el-button type=\"primary\" :icon=\"HomeFilled\" :disabled=\"admin.home === '/403'\" @click=\"router.replace(admin.home)\">{{ tr('返回概览','Back to Dashboard') }}</el-button>\n      <el-button :icon=\"Back\" @click=\"back\">{{ tr('返回上一页','Go back') }}</el-button>\n    </div>\n    <el-button v-if=\"code === '403' && admin.role?.id !== 'super_admin'\" link type=\"primary\"\n      @click=\"admin.signIn('0')\">{{ tr('切换为超级管理员','Switch to Super Admin') }}</el-button>\n  </section>\n</template>\n<style scoped>\n/* 外层卡片撑满主内容区（宽度与剩余视口高度），内部内容块在卡片内水平居中、位于视觉偏上的中心区域。 */\n:global(.ops-main:has(> .exception-card)) {\n  display:flex; flex-direction:column; min-height:0; height:calc(100dvh - var(--header));\n  padding-block:var(--ops-top) 1rem;\n}\n.exception-card {\n  width:100%; max-width:none; margin:0; flex:1 1 auto; min-height:0;\n  display:flex; flex-direction:column; align-items:center; justify-content:center; align-content:center;\n  text-align:center;\n  /* 内部内容块（图标、状态码、标题、说明、按钮）整体上移到视觉偏上的中心区域；外层卡片仍撑满主内容区。 */\n  padding-bottom:clamp(132px,calc(18vh + 36px),216px);\n  background:radial-gradient(ellipse at 50% 0%,var(--tint),transparent 67%),var(--panel);\n}\n.exception-art,.exception-actions { display:flex; justify-content:center; align-items:center; gap:1rem; }\n.exception-art .error-code { font-size:clamp(3.5rem,10vw,5.4rem); }\n.exception-art .exception-symbol {\n  width:78px; height:78px; border-radius:34%; color:var(--brand);\n  background:var(--surface); border:1px solid var(--line); box-shadow:var(--shadow); transform:rotate(-8deg);\n}\n.exception-message { margin-top:.6rem; font-size:.92rem; }\n@media (max-height:620px),(max-width:760px) {\n  :global(.ops-main:has(> .exception-card)) { padding-block:var(--ops-top) .65rem; }\n}\n</style>\n",
  "src/components/LockScreen.vue": "<script setup lang=\"ts\">\nimport { computed, ref, watchEffect } from 'vue'\nimport { Lock, Right } from '@element-plus/icons-vue'\nimport type { InputInstance } from 'element-plus'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\n\nconst admin = useAdmin()\nconst { tr,en,title } = useLabels()\nconst overlay = ref<HTMLDialogElement>(), input = ref<InputInstance>()\nconst password = ref(''), failed = ref(false), shaking = ref(false)\nconst clock = ref(new Date())\nconst locale = computed(() => en.value ? 'en-US' : 'zh-CN')\nconst time = computed(() => clock.value.toLocaleTimeString(locale.value,{ hourCycle:'h23',timeStyle:'medium' }))\nconst date = computed(() => clock.value.toLocaleDateString(locale.value,{ dateStyle:'full' }))\n\n// 原生模态层同时隔离已传送到 body 的抽屉和弹窗，Escape 不能跳过解锁。\nwatchEffect(cleanup => {\n  const panel = overlay.value\n  if (!panel) return\n  if (!admin.locked) {\n    panel.close()\n    password.value = ''\n    failed.value = shaking.value = false\n    return\n  }\n  clock.value = new Date()\n  const timer = window.setInterval(() => { clock.value = new Date() },1000)\n  cleanup(() => clearInterval(timer))\n  panel.showModal()\n  input.value?.focus()\n},{ flush:'post' })\nfunction submit() {\n  if (admin.unlock(password.value)) return\n  failed.value = shaking.value = true\n  input.value?.select()\n}\n</script>\n\n<template>\n  <Teleport to=\"body\">\n    <dialog ref=\"overlay\" class=\"screen-lock\" :aria-label=\"tr('屏幕已锁定','Screen locked')\"\n      @cancel.prevent @keydown.esc.stop.prevent>\n      <div class=\"lock-content\">\n        <div class=\"lock-clock\">{{ time }}</div>\n        <div class=\"lock-date\">{{ date }}</div>\n        <form class=\"lock-card\" :class=\"{ shaking }\" @animationend=\"shaking=false\" @submit.prevent=\"submit\">\n          <div class=\"lock-avatar\">\n            {{ admin.user?.name.slice(0,2).toUpperCase() }}\n            <el-icon class=\"lock-emblem\" :size=\"14\"><Lock /></el-icon>\n          </div>\n          <strong class=\"lock-name\">{{ admin.user?.name }}</strong>\n          <div class=\"lock-role\">{{ title(admin.role) }}</div>\n          <div class=\"lock-entry\">\n            <el-input ref=\"input\" v-model=\"password\" size=\"large\" type=\"password\" autocomplete=\"off\"\n              :aria-label=\"tr('解锁密码','Unlock password')\" :placeholder=\"tr('输入密码','Enter password')\"\n              :aria-invalid=\"failed\" aria-describedby=\"demo-hint\" @input=\"failed=false\" />\n            <el-button circle type=\"primary\" size=\"large\" native-type=\"submit\" :icon=\"Right\"\n              :aria-label=\"tr('解锁','Unlock')\" />\n          </div>\n          <div v-if=\"failed\" class=\"error\" role=\"alert\">{{ tr('密码错误，请重试','Incorrect password. Try again.') }}</div>\n          <div id=\"demo-hint\" class=\"ops-note\">{{ tr('演示密码为 123456','Demo password: 123456') }}</div>\n          <div class=\"actions lock-actions\">\n            <el-button link type=\"primary\" @click=\"admin.unlock('123456')\">{{ tr('演示快速解锁','Quick unlock') }}</el-button>\n            <el-button link @click=\"admin.signOut()\">{{ tr('切换账号','Switch account') }}</el-button>\n          </div>\n        </form>\n      </div>\n    </dialog>\n  </Teleport>\n</template>\n\n<style>\nhtml:has(.screen-lock[open]) { overflow:hidden; }\n.screen-lock {\n  position:fixed; inset:0; z-index:10000; width:100%; height:100dvh; max-width:none; max-height:none;\n  padding:1rem; margin:0; border:0; overflow:auto; overscroll-behavior:contain; color:var(--ink);\n  background:radial-gradient(ellipse at 12% 0%,color-mix(in srgb,var(--yk-primary) 24%,transparent),transparent 68%),\n    radial-gradient(ellipse at 92% 98%,color-mix(in srgb,var(--yk-secondary) 26%,transparent),transparent 64%),\n    color-mix(in srgb,var(--paper) 80%,transparent);\n  text-align:center;\n}\n.screen-lock::backdrop { background:transparent; backdrop-filter:blur(26px) saturate(125%); }\n.screen-lock,.screen-lock::backdrop {\n  opacity:0; transition:opacity var(--duration) ease-out,display var(--duration) allow-discrete,overlay var(--duration) allow-discrete;\n}\n.screen-lock[open],.screen-lock[open]::backdrop { opacity:1; }\n.lock-content {\n  min-height:100%; display:grid; justify-items:center; align-content:center;\n  grid-template-columns:minmax(0,1fr); transform:scale(.94);\n  transition:transform var(--duration) var(--ease);\n}\n.screen-lock[open] .lock-content { transform:scale(1); }\n[data-motion='spring'] .screen-lock[open] .lock-content { transition-timing-function:cubic-bezier(.34,1.56,.64,1); }\n@starting-style {\n  .screen-lock[open] { opacity:0; }\n  .screen-lock[open] .lock-content { transform:scale(.94); }\n}\n.lock-clock { font-size:clamp(3.1rem,min(12vw,12vh),6.5rem); font-weight:650; letter-spacing:-.045em; font-variant-numeric:tabular-nums; line-height:1.15; }\n.lock-date { color:var(--muted); margin:.3rem 0 clamp(1.5rem,6vh,4rem); }\n.lock-card {\n  width:min(100%,23rem); padding:1.65rem clamp(1rem,5vw,2rem) 1.2rem; border-radius:calc(var(--radius) + 14px);\n  background:color-mix(in srgb,var(--surface) 82%,transparent); border:1px solid var(--line);\n  box-shadow:var(--shadow); font-size:.9rem;\n}\n.lock-avatar {\n  position:relative; display:grid; place-items:center; margin:0 auto .65rem; width:66px; height:66px; border-radius:50%;\n  background:linear-gradient(130deg,var(--fill),color-mix(in srgb,var(--fill) 60%,var(--yk-secondary)));\n  color:white; font-size:1.35rem; font-weight:650;\n}\n.lock-avatar .lock-emblem {\n  position:absolute; bottom:-1px; right:-2px; width:24px; height:24px; border-radius:50%;\n  background:var(--surface); color:var(--brand); box-shadow:var(--shadow);\n}\n.lock-name { font-size:1.15rem; }\n.lock-role { color:var(--muted); font-size:.84rem; }\n.lock-entry { display:flex; gap:.6rem; margin:1.2rem 0 .5rem; }\n.lock-actions { justify-content:space-evenly; margin-top:1.1rem; padding-top:1rem; border-top:1px solid var(--line); }\n@media (prefers-reduced-motion:no-preference) {\n  html:not([data-motion='reduced']) .lock-card.shaking { animation:lock-shake 320ms ease-in-out; }\n}\n@keyframes lock-shake { 20%,60% { transform:translateX(-6px); } 40%,80% { transform:translateX(6px); } }\n</style>\n",
  "src/components/NotificationCenter.vue": "<script setup lang=\"ts\">\nimport { computed, ref, watch } from 'vue'\nimport { useRoute, useRouter } from 'vue-router'\nimport { ArrowRight, Bell, Finished, Flag, List, Message } from '@element-plus/icons-vue'\nimport { useAdmin } from '../stores/admin'\nimport type { InboxItem, NotificationKind } from '../stores/notifications'\nimport { useLabels } from '../composables/useLabels'\nimport YkPopover from './YkPopover.vue'\n\nconst admin = useAdmin()\nconst route = useRoute(), router = useRouter()\nconst { tr,title,date } = useLabels()\nconst trigger = ref<HTMLButtonElement>()\nconst open = ref(false)\nconst selected = ref<NotificationKind>('notification')\nconst heading = computed(() => tr('通知中心','Notification center'))\nconst tabs = computed(() => [\n  { kind:'notification',name:tr('通知','Notifications'),icon:Message },\n  { kind:'todo',name:tr('待办','Todos'),icon:List },\n  { kind:'announcement',name:tr('公告','Announcements'),icon:Flag }\n] as const)\nconst active = computed(() => tabs.value.find(t => t.kind === selected.value)!)\nconst items = computed(() => admin.inbox.filter(item => item.kind === selected.value))\nconst unread = (item:InboxItem) => !item.readers.includes(admin.db.accountId)\nconst counts = computed(() => {\n  const result = { notification:0,todo:0,announcement:0,total:0 }\n  for (const item of admin.inbox) {\n    if (!unread(item)) continue\n    result[item.kind]++\n    result.total++\n  }\n  return result\n})\nconst pages = computed(() => new Map(admin.permitted.map(m => [m.id,m])))\nfunction visit(item:InboxItem) {\n  admin.markNotificationsRead(item.id)\n  const page = item.menuId && pages.value.get(item.menuId)\n  if (!page) return\n  open.value = false\n  trigger.value?.focus({ preventScroll:true })\n  void router.push(page.path)\n}\nfunction move(event:KeyboardEvent) {\n  const current = tabs.value.indexOf(active.value)\n  const length = tabs.value.length\n  const next = event.key === 'Home' ? 0 : event.key === 'End' ? length - 1\n    : (current + (event.key === 'ArrowLeft' ? -1 : 1) + length) % length\n  selected.value = tabs.value[next]!.kind\n  const group = event.currentTarget as HTMLElement\n  group.querySelectorAll<HTMLButtonElement>('[role=\"tab\"]')[next]?.focus()\n}\n\nconst clock = ref(Date.now())\nconst formatter = computed(() => new Intl.RelativeTimeFormat(tr('zh-CN','en')))\nfunction relative(time:number) {\n  const minutes = Math.floor((clock.value - time)/60000)\n  if (minutes < 1) return tr('刚刚','Just now')\n  if (minutes < 60) return formatter.value.format(-minutes,'minute')\n  if (minutes < 1440) return formatter.value.format(-Math.floor(minutes/60),'hour')\n  return formatter.value.format(-Math.floor(minutes/1440),'day')\n}\nwatch(open, (visible,_,cleanup) => {\n  if (!visible) return\n  clock.value = Date.now()\n  const interval = window.setInterval(() => { clock.value = Date.now() },30000)\n  cleanup(() => clearInterval(interval))\n})\nwatch([() => route.fullPath,() => admin.locked], () => { open.value = false })\n</script>\n<template>\n  <button ref=\"trigger\" class=\"icon-btn header-tool inbox-trigger\" type=\"button\"\n    :aria-label=\"heading + ' · ' + counts.total + tr(' 条未读',' unread')\" :data-hint=\"open ? undefined : heading\"\n    aria-haspopup=\"dialog\" aria-controls=\"ops-inbox\" :aria-expanded=\"open\" @click=\"open=!open\">\n    <el-icon :size=\"19\"><Bell /></el-icon>\n    <span v-if=\"counts.total\" class=\"yk-badge inbox-badge\" aria-hidden=\"true\">{{ counts.total > 99 ? '99+' : counts.total }}</span>\n  </button>\n  <YkPopover v-if=\"open && trigger\" id=\"ops-inbox\" class=\"ops-inbox\" :anchor=\"trigger\" arrow\n    role=\"dialog\" :aria-label=\"heading\" @close=\"open=false\">\n    <div class=\"inbox-panel\">\n      <div class=\"section-heading inbox-heading\">\n        <h2 class=\"ops-heading\">{{ heading }}</h2>\n        <el-button link type=\"primary\" :icon=\"Finished\" :disabled=\"!counts.total\" @click=\"admin.markNotificationsRead()\">\n          {{ tr('全部已读','Mark all read') }}\n        </el-button>\n      </div>\n      <div class=\"inbox-tabs\" role=\"tablist\" :aria-label=\"heading\" @keydown.left.prevent=\"move\"\n        @keydown.right.prevent=\"move\" @keydown.home.prevent=\"move\" @keydown.end.prevent=\"move\">\n        <button v-for=\"tab in tabs\" :id=\"'inbox-' + tab.kind\" :key=\"tab.kind\" type=\"button\" role=\"tab\"\n          class=\"inbox-tab\" aria-controls=\"inbox-list\" :aria-selected=\"tab.kind === selected\"\n          :tabindex=\"tab.kind === selected ? 0 : -1\" @click=\"selected=tab.kind\">\n          {{ tab.name }}<span class=\"inbox-count\">{{ counts[tab.kind] }}</span>\n        </button>\n      </div>\n      <div :key=\"selected\" id=\"inbox-list\" class=\"inbox-list\" role=\"tabpanel\" :aria-labelledby=\"'inbox-' + selected\">\n        <div v-if=\"!items.length\" class=\"inbox-empty\">\n          <el-icon :size=\"26\"><component :is=\"active.icon\" /></el-icon>\n          {{ tr('这里还没有消息','Nothing here yet') }}\n        </div>\n        <button v-for=\"item in items\" :key=\"item.id\" type=\"button\" class=\"inbox-row\" :class=\"{ unread:unread(item) }\" @click=\"visit(item)\">\n          <span class=\"inbox-symbol\"><el-icon :size=\"17\"><component :is=\"active.icon\" /></el-icon></span>\n          <span class=\"inbox-copy\">\n            <span v-if=\"unread(item)\" class=\"sr\">{{ tr('未读','Unread') }}</span>\n            {{ title(item) }}\n            <time class=\"inbox-time\" :title=\"date(new Date(item.time).toISOString())\">{{ relative(item.time) }}</time>\n          </span>\n          <el-icon v-if=\"item.menuId && pages.has(item.menuId)\" :size=\"13\"><ArrowRight /></el-icon>\n        </button>\n      </div>\n    </div>\n  </YkPopover>\n</template>\n\n<style>\n.inbox-trigger { position:relative; }\n.inbox-trigger[aria-expanded='true'] { color:var(--brand); background:var(--tint); }\n.inbox-trigger .inbox-badge { top:-4px; right:-5px; box-shadow:0 0 0 2px var(--surface); }\n.ops-inbox.yk-popover { padding:0; width:26rem; }\n.inbox-panel {\n  display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:auto auto minmax(0,1fr);\n  max-height:calc(100dvh - 90px); overflow:auto; container-type:inline-size;\n}\n.inbox-heading { padding:.85rem 1rem .65rem; gap:.3rem; }\n.inbox-tabs { display:flex; gap:.25rem; margin:0 .65rem; padding:4px; background:var(--paper); border-radius:var(--radius); }\n.inbox-tab {\n  display:flex; align-items:center; justify-content:center; flex:1 1 auto; min-width:0;\n  gap:.32rem; padding:.38rem .15rem; font-size:.78rem; line-height:1.35; color:var(--muted);\n  border-radius:max(3px,calc(var(--radius) - 3px)); white-space:normal;\n}\n.inbox-tab[aria-selected='true'] { background:var(--surface); box-shadow:var(--shadow); color:var(--brand); font-weight:650; }\n.inbox-count {\n  min-width:1.15rem; padding:0 .24rem; line-height:1.15rem; background:var(--tint); color:var(--brand);\n  border-radius:999px; font-size:.7rem; font-weight:650;\n}\n.inbox-tab[aria-selected='true'] .inbox-count { background:var(--fill); color:white; }\n.inbox-list { overflow:auto; max-height:22rem; overscroll-behavior:contain; scrollbar-width:thin; padding:.45rem; }\n.inbox-row {\n  display:flex; align-items:center; gap:.72rem; width:100%; padding:.8rem .65rem; border-radius:var(--radius);\n  text-align:left; white-space:normal; font-size:.87rem; line-height:1.5; color:var(--muted);\n}\n.inbox-row.unread { color:var(--ink); font-weight:600; }\n.inbox-row:hover,.inbox-row:focus-visible { background:var(--tint); }\n.inbox-row:focus-visible,.inbox-tab:focus-visible { outline-offset:-2px; }\n.inbox-symbol {\n  display:grid; place-items:center; flex:none; width:34px; height:34px; border-radius:50%;\n  background:var(--paper); position:relative;\n}\n.unread .inbox-symbol { color:var(--brand); background:var(--tint); }\n.unread .inbox-symbol::after {\n  content:''; position:absolute; top:0; right:0; width:8px; height:8px; border-radius:50%;\n  background:var(--yk-primary); box-shadow:0 0 0 2px var(--surface);\n}\n.inbox-copy { flex:1; min-width:0; overflow-wrap:anywhere; }\n.inbox-time { display:block; margin-top:.22rem; color:var(--muted); font-size:.75rem; font-weight:400; }\n.inbox-empty { display:grid; justify-items:center; gap:.55rem; padding:2.5rem 0; color:var(--muted); }\n@container (max-width:24rem) {\n  .inbox-tab { flex-direction:column; font-size:.74rem; }\n}\n@media (max-height:320px) {\n  .inbox-panel { display:block; }\n}\n</style>\n",
  "src/stores/notifications.ts": "import { computed, ref, watch, type Ref } from 'vue'\nimport { uid, type Label, type MenuEntry, type Workspace } from '../domain'\n\nexport type NotificationKind = 'notification' | 'todo' | 'announcement'\nexport interface InboxItem extends Label {\n  id:string\n  kind:NotificationKind\n  time:number\n  owner?:string\n  menuId?:string\n  readers:string[]\n}\n\nfunction seed():InboxItem[] {\n  const time = Date.now()\n  return [\n    { id:uid(),kind:'notification',time:time-120000,readers:[],menuId:'DashboardView',\n      zh:'工作区已就绪，查看今日运营概览',en:'Workspace ready. View today’s overview.' },\n    { id:uid(),kind:'todo',time:time-1800000,readers:[],menuId:'OrdersView',\n      zh:'核对待处理订单',en:'Review pending orders' },\n    { id:uid(),kind:'announcement',time:time-86400000,readers:[],\n      zh:'使用顶部搜索框快速访问页面和常用操作',en:'Use the header search to find pages and quick actions.' }\n  ]\n}\n\nfunction valid(item:InboxItem) {\n  return item && typeof item.id === 'string' && typeof item.zh === 'string' && typeof item.en === 'string'\n    && ['notification','todo','announcement'].includes(item.kind) && Number.isFinite(item.time) && Math.abs(item.time) <= 8.64e15\n    && (item.owner === undefined || typeof item.owner === 'string')\n    && (item.menuId === undefined || typeof item.menuId === 'string')\n    && Array.isArray(item.readers) && item.readers.every(id => typeof id === 'string')\n}\n\nexport function useNotifications(db:Ref<Workspace>,storageError:Ref<boolean>,storageKey:string,permitted:Ref<MenuEntry[]>) {\n  const key = storageKey + ':notifications'\n  const limit = 300\n  function restore():InboxItem[] {\n    try {\n      const raw = localStorage.getItem(key)\n      if (!raw) return seed()\n      const saved:unknown = JSON.parse(raw)\n      if (Array.isArray(saved) && saved.every(valid)) return saved.slice(0,limit)\n      storageError.value = true\n    } catch { storageError.value = true }\n    return seed()\n  }\n  const notifications = ref(restore())\n  watch(notifications, items => {\n    try { localStorage.setItem(key,JSON.stringify(items)) }\n    catch { storageError.value = true }\n  }, { deep:true, immediate:true })\n\n  // 成功通知归属操作人。公告按当前页面权限共享，各账号单独记录已读。\n  const inbox = computed(() => {\n    const id = db.value.accountId\n    if (!id) return []\n    const accessible = new Set(permitted.value.map(m => m.id))\n    return notifications.value.filter(item => item.owner !== undefined\n      ? item.owner === id : !item.menuId || accessible.has(item.menuId))\n  })\n  function pushNotification(zh:string,en:string,menuId?:string,kind:NotificationKind = 'notification') {\n    if (!db.value.accountId || (kind === 'notification' && !db.value.settings.notifications)) return\n    notifications.value.unshift({\n      id:uid(),time:Date.now(),zh,en,kind,menuId,readers:[],\n      owner:kind === 'announcement' ? undefined : db.value.accountId\n    })\n    notifications.value.splice(limit)\n  }\n  function markNotificationsRead(id?:string) {\n    const account = db.value.accountId\n    for (const item of inbox.value) {\n      if ((!id || item.id === id) && !item.readers.includes(account)) item.readers.push(account)\n    }\n  }\n  function resetNotifications() { notifications.value = seed() }\n  return { notifications,inbox,pushNotification,markNotificationsRead,resetNotifications }\n}\n",
  "src/views/ForbiddenView.vue": "<script setup lang=\"ts\">\nimport { Lock } from '@element-plus/icons-vue'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\nimport ExceptionCard from '../components/ExceptionCard.vue'\nconst admin = useAdmin()\nconst { tr,title } = useLabels()\n</script>\n<template>\n  <ExceptionCard code=\"403\" :icon=\"Lock\" :heading=\"tr('当前角色无权访问','Access denied')\"\n    :message=\"title(admin.role) + ' · ' + tr('请联系管理员申请访问权限。','Contact an administrator to request access.')\" />\n</template>\n",
  "src/views/ProfileView.vue": "<script setup lang=\"ts\">\nimport { computed, reactive, watch } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport { Clock, Key, Lock, Monitor } from '@element-plus/icons-vue'\nimport { useLabels } from '../composables/useLabels'\nimport { validEmail } from '../domain'\nimport { useAdmin } from '../stores/admin'\n\nconst admin = useAdmin()\nconst { tr, title, date, notify } = useLabels()\nconst draft = reactive({ name:'', email:'', title:'', bio:'' })\n// 用户管理也可更新当前账户。只同步有变化的字段，保留其他字段在标签页中的未保存输入。\nfor (const key of ['name','email','title','bio'] as const) {\n  watch(() => admin.user?.[key], value => { draft[key] = value ?? '' }, { immediate:true })\n}\nfunction save() {\n  if (!draft.name.trim()) return ElMessage.error(tr('请填写显示名称','Enter a display name'))\n  if (!validEmail(draft.email)) return ElMessage.error(tr('邮箱格式无效','Invalid email'))\n  if (!admin.saveProfile(draft)) return ElMessage.error(tr('保存失败，请检查邮箱是否已被使用','Could not save. Check if this email is already in use.'))\n  notify()\n}\n\nconst password = reactive({ current:'', next:'', confirm:'' })\nfunction changePassword() {\n  if (password.current !== '123456') return ElMessage.error(tr('当前密码错误','Incorrect current password'))\n  if (password.next.length < 6) return ElMessage.error(tr('新密码至少需要 6 个字符','Use at least 6 characters for the new password'))\n  if (password.next !== password.confirm) return ElMessage.error(tr('两次输入的新密码不一致','The new passwords do not match'))\n  password.current = password.next = password.confirm = ''\n  admin.log('auth','模拟修改密码','Simulate password change')\n  ElMessage.success(tr('演示修改成功，密码未保存','Demo change successful. No password was stored.'))\n}\n\nconst permissions = computed(() => {\n  const names = new Map([\n    ['dashboard:view',tr('查看概览','View overview')],\n    ['orders:view',tr('查看订单','View orders')],\n    ['orders:create',tr('创建订单','Create orders')],\n    ['orders:approve',tr('确认收款','Approve payments')],\n    ['orders:ship',tr('发货及完成','Ship and complete orders')],\n    ['orders:refund',tr('订单退款','Refund orders')],\n    ['orders:export',tr('导出订单','Export orders')],\n    ['users:view',tr('查看用户','View users')],\n    ['users:manage',tr('管理用户','Manage users')],\n    ['roles:view',tr('查看角色','View roles')],\n    ['roles:manage',tr('管理角色','Manage roles')],\n    ['menus:view',tr('查看菜单','View menus')],\n    ['menus:manage',tr('管理菜单','Manage menus')],\n    ['audit:view',tr('查看审计日志','View audit logs')],\n    ['settings:view',tr('查看设置','View settings')],\n    ['settings:manage',tr('管理设置','Manage settings')]\n  ])\n  for (const page of admin.db.menus) {\n    if (!names.has(page.permission)) names.set(page.permission,tr('访问','Access ') + title(page))\n  }\n  for (const code of admin.role?.permissions ?? []) {\n    if (!names.has(code)) names.set(code,tr('自定义权限','Custom permission') + ' · ' + code)\n  }\n  return [...names].filter(([code]) => admin.can(code))\n})\n</script>\n\n<template>\n  <div class=\"profile-page\">\n    <div class=\"profile-grid\">\n      <section class=\"ops-card profile-card\">\n        <div class=\"profile-heading\">\n          <span class=\"ops-avatar profile-avatar\">{{ admin.user?.name.slice(0,2).toUpperCase() }}</span>\n          <div>\n            <h2 class=\"ops-heading\">{{ tr('个人资料','Profile details') }}</h2>\n            <div class=\"ops-note\">{{ admin.user?.name }}</div>\n          </div>\n        </div>\n        <el-form class=\"profile-form\" label-position=\"top\" @submit.prevent=\"save\">\n          <div class=\"profile-pair\">\n            <el-form-item :label=\"tr('显示名称','Display name')\">\n              <el-input v-model.trim=\"draft.name\" maxlength=\"40\" autocomplete=\"name\" />\n            </el-form-item>\n            <el-form-item :label=\"tr('登录邮箱','Sign-in email')\">\n              <el-input v-model.trim=\"draft.email\" maxlength=\"120\" autocomplete=\"email\" inputmode=\"email\" />\n            </el-form-item>\n          </div>\n          <el-form-item :label=\"tr('职位','Job title')\">\n            <el-input v-model.trim=\"draft.title\" maxlength=\"60\" autocomplete=\"organization-title\" />\n          </el-form-item>\n          <el-form-item :label=\"tr('个人简介','Bio')\">\n            <el-input v-model=\"draft.bio\" type=\"textarea\" :rows=\"3\" maxlength=\"240\" resize=\"vertical\" />\n          </el-form-item>\n          <el-button type=\"primary\" native-type=\"submit\">{{ tr('保存资料','Save profile') }}</el-button>\n        </el-form>\n      </section>\n      <section class=\"ops-card profile-card\">\n        <div class=\"profile-heading\">\n          <el-icon class=\"profile-icon\" :size=\"21\"><Lock /></el-icon>\n          <div>\n            <h2 class=\"ops-heading\">{{ tr('修改密码','Change password') }}</h2>\n            <div class=\"ops-note\">{{ tr('演示密码为 123456，请勿使用真实密码。','Demo password is 123456. Never use a real password.') }}</div>\n          </div>\n        </div>\n        <el-form class=\"profile-form\" label-position=\"top\" @submit.prevent=\"changePassword\">\n          <el-form-item :label=\"tr('当前密码','Current password')\">\n            <el-input v-model=\"password.current\" type=\"password\" show-password autocomplete=\"off\" />\n          </el-form-item>\n          <el-form-item :label=\"tr('新密码','New password')\">\n            <el-input v-model=\"password.next\" type=\"password\" show-password autocomplete=\"off\"\n              :placeholder=\"tr('至少 6 个字符','At least 6 characters')\" />\n          </el-form-item>\n          <el-form-item :label=\"tr('确认新密码','Confirm new password')\">\n            <el-input v-model=\"password.confirm\" type=\"password\" show-password autocomplete=\"off\" />\n          </el-form-item>\n          <el-button type=\"primary\" plain native-type=\"submit\">{{ tr('修改密码','Change password') }}</el-button>\n        </el-form>\n      </section>\n      <section class=\"ops-card profile-card\">\n        <div class=\"profile-heading\">\n          <el-icon class=\"profile-icon\" :size=\"21\"><Key /></el-icon>\n          <div>\n            <h2 class=\"ops-heading\">{{ tr('角色与权限','Role and permissions') }}</h2>\n            <div class=\"ops-note\">{{ title(admin.role) }} · {{ tr(permissions.length + ' 项权限',permissions.length === 1 ? '1 permission' : permissions.length + ' permissions') }}</div>\n          </div>\n        </div>\n        <div class=\"actions\">\n          <el-tag v-for=\"[code,name] in permissions\" :key=\"code\" :title=\"code\" class=\"profile-permission\">{{ name }}</el-tag>\n          <span v-if=\"!permissions.length\" class=\"ops-note\">{{ tr('当前角色尚未分配权限','No permissions assigned') }}</span>\n        </div>\n      </section>\n      <section class=\"ops-card profile-card\">\n        <div class=\"profile-heading\">\n          <el-icon class=\"profile-icon\" :size=\"21\"><Clock /></el-icon>\n          <div>\n            <h2 class=\"ops-heading\">{{ tr('最近登录','Recent sign-ins') }}</h2>\n            <div class=\"ops-note\">{{ tr('本机演示记录','Local demo sessions') }}</div>\n          </div>\n        </div>\n        <ul class=\"profile-sessions\" v-if=\"admin.user?.sessions?.length\">\n          <li class=\"profile-session\" v-for=\"(session,index) in admin.user.sessions\" :key=\"session.time + index\">\n            <span class=\"profile-device\"><el-icon :size=\"17\"><Monitor /></el-icon>{{ session.device }}</span>\n            <time class=\"ops-note\" :datetime=\"session.time\">{{ date(session.time) }}</time>\n          </li>\n        </ul>\n        <div v-else class=\"ops-note\">{{ tr('暂无登录记录','No recent sign-ins') }}</div>\n      </section>\n    </div>\n  </div>\n</template>\n\n<style scoped>\n.profile-page { container-type:inline-size; min-width:0; }\n.profile-grid { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--ops-gutter); }\n@container (min-width: 46rem) {\n  .profile-grid { grid-template-columns:minmax(0,1.15fr) minmax(0,1fr); }\n}\n.profile-card { display:grid; align-items:start; grid-template-columns:minmax(0,1fr); grid-template-rows:auto 1fr; gap:var(--gap); }\n.profile-form { align-self:stretch; display:flex; flex-direction:column; }\n.profile-form > .el-button { align-self:start; margin-top:auto; }\n.profile-heading,.profile-device,.profile-session { display:flex; align-items:center; gap:.7rem; }\n.profile-heading { padding-bottom:.85rem; border-bottom:1px solid var(--line); }\n.profile-avatar,.profile-icon { flex:none; width:42px; height:42px; color:var(--brand); background:var(--tint); }\n.profile-avatar { font-size:1rem; }\n.profile-icon { border-radius:var(--radius); }\n.profile-pair { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr)); column-gap:.85rem; }\n.profile-permission { max-width:100%; height:auto; white-space:normal; line-height:1.45; border-radius:var(--radius); padding:.25rem .62rem; background:var(--tint); color:var(--brand); font-size:.81rem; }\n.profile-sessions { list-style:none; padding:0; margin:0; }\n.profile-session { justify-content:space-between; flex-wrap:wrap; row-gap:.15rem; font-size:.88rem; }\n.profile-session + .profile-session { padding-top:.85rem; margin-top:.85rem; border-top:1px solid var(--line); }\n</style>\n",
  "src/views/ServerErrorView.vue": "<script setup lang=\"ts\">\nimport { Connection } from '@element-plus/icons-vue'\nimport { useLabels } from '../composables/useLabels'\nimport ExceptionCard from '../components/ExceptionCard.vue'\nconst { tr } = useLabels()\n</script>\n<template>\n  <ExceptionCard code=\"500\" :icon=\"Connection\" :heading=\"tr('服务器错误','Server error')\"\n    :message=\"tr('暂时无法完成请求，请稍后重试。','We could not complete your request. Please try again later.')\" />\n</template>\n",
  "src/components/DepartmentTree.vue": "<script setup lang=\"ts\">\nimport { computed, ref } from 'vue'\nimport { ArrowRight, OfficeBuilding, Search } from '@element-plus/icons-vue'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\nimport { useDepartments } from '../composables/useDepartments'\n\nconst selected = defineModel<string>({ required:true })\nconst { tr } = useLabels()\nconst admin = useAdmin()\nconst { flat,name } = useDepartments()\nconst search = ref('')\nconst folded = ref(new Set<string>())\nconst counts = computed(() => {\n  const totals = new Map<string,number>()\n  for (const user of admin.db.users)\n    totals.set(user.departmentId,(totals.get(user.departmentId) ?? 0) + 1)\n  // 前序列表反向累加，每个子树只汇总一次。\n  for (const node of [...flat.value].reverse()) {\n    const id = node.parentId\n    if (id) totals.set(id,(totals.get(id) ?? 0) + (totals.get(node.id) ?? 0))\n  }\n  return totals\n})\nconst rows = computed(() => {\n  const keyword = search.value.trim().toLowerCase()\n  const shown = new Set<string>()\n  if (keyword) {\n    // 搜索时展开命中项的祖先链，清空后恢复手动折叠状态。\n    for (const d of [...flat.value].reverse()) {\n      if ([d.name,d.nameEn,d.code].some(text => text.toLowerCase().includes(keyword))) shown.add(d.id)\n      if (d.parentId && shown.has(d.id)) shown.add(d.parentId)\n    }\n  } else {\n    for (const d of flat.value)\n      if (!d.parentId || (shown.has(d.parentId) && !folded.value.has(d.parentId))) shown.add(d.id)\n  }\n  return flat.value.filter(d => shown.has(d.id))\n})\nfunction toggle(id:string) {\n  if (!folded.value.delete(id)) folded.value.add(id)\n}\n</script>\n\n<template>\n  <div class=\"department-tree\">\n    <el-input v-model=\"search\" :prefix-icon=\"Search\" clearable :aria-label=\"tr('搜索部门','Search departments')\"\n      :placeholder=\"tr('搜索部门或编码','Name or code')\" />\n    <nav class=\"tree-scroll\" :aria-label=\"tr('按部门筛选','Filter by department')\">\n      <button class=\"branch-choice tree-root\" :aria-pressed=\"!selected\" @click=\"selected = ''\">\n        <el-icon><OfficeBuilding /></el-icon>{{ tr('全部部门','All departments') }}\n        <span class=\"branch-count\">{{ admin.db.users.length }}</span>\n      </button>\n      <div v-for=\"d in rows\" :key=\"d.id\" class=\"branch\" :class=\"{ current:selected === d.id }\"\n        :style=\"{ paddingLeft:Math.min(5,d.depth) * 14 + 'px' }\">\n        <el-button v-if=\"d.children.length && !search.trim()\" text circle class=\"yk-expand branch-toggle\"\n          :aria-label=\"(folded.has(d.id) ? tr('展开','Expand ') : tr('折叠','Collapse ')) + name(d.id)\"\n          :icon=\"ArrowRight\" :aria-expanded=\"!folded.has(d.id)\" @click=\"toggle(d.id)\" />\n        <span v-else class=\"branch-dot\" aria-hidden=\"true\"></span>\n        <button class=\"branch-choice\" :aria-pressed=\"selected === d.id\" @click=\"selected = d.id\">\n          <span class=\"branch-name\">{{ name(d.id) }}{{ d.status === 'disabled' ? tr('（停用）',' (disabled)') : '' }}</span>\n          <span class=\"branch-count\">{{ counts.get(d.id) ?? 0 }}</span>\n        </button>\n      </div>\n      <el-empty v-if=\"!rows.length\" :image-size=\"56\" :description=\"tr('没有匹配的部门','No matching departments')\" />\n    </nav>\n  </div>\n</template>\n\n<style scoped>\n.department-tree,.tree-scroll { display:flex; flex-direction:column; min-height:0; gap:.8rem; }\n.tree-scroll { overflow:auto; scrollbar-width:thin; gap:.2rem; }\n.branch,.branch-choice { display:flex; align-items:center; border-radius:var(--radius); flex:none; }\n.branch-choice { flex:1; min-width:0; gap:.42rem; text-align:left; padding:.6rem .55rem .6rem 0; }\n.tree-root { flex:none; font-weight:600; padding-left:.6rem; }\n.branch-name { overflow-wrap:anywhere; white-space:normal; }\n.branch-toggle,.branch-dot { flex:none; width:28px; height:28px; color:var(--muted); }\n.branch-dot { display:grid; place-items:center; }\n.branch-dot::after { content:''; width:5px; height:5px; border-radius:50%; background:currentColor; opacity:.45; }\n.branch-choice:focus-visible,.branch-toggle:focus-visible { outline-offset:-2px; }\n.branch-count { flex:none; font-size:.74rem; font-weight:600; margin-left:auto; padding:2px .45rem; border-radius:1rem; background:color-mix(in srgb,currentColor 8%,transparent); }\n.branch:hover,.tree-root:hover { background:color-mix(in srgb,var(--ink) 4%,transparent); }\n.current,.current:hover,.tree-root[aria-pressed=true] { color:var(--brand); background:var(--tint); font-weight:600; }\n</style>\n",
  "src/components/PageWatermark.vue": "<script setup lang=\"ts\">\nimport { onMounted, onBeforeUnmount, ref, watchEffect } from 'vue'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from '../composables/useLabels'\n\nconst admin = useAdmin()\nconst { en,roleName } = useLabels()\nconst day = ref(new Date())\nlet timer:number\nfunction scheduleDate() {\n  const now = new Date()\n  day.value = now\n  const tomorrow = new Date(now.getFullYear(),now.getMonth(),now.getDate() + 1)\n  timer = window.setTimeout(scheduleDate,tomorrow.getTime() - now.getTime())\n}\nonMounted(scheduleDate)\nonBeforeUnmount(() => clearTimeout(timer))\n\nfunction tile(lines:string[]) {\n  // 矢量图在缩放及高分屏下保持清晰。通过 textContent 写入用户内容，避免拼接 SVG 标记。\n  const ns = 'http://www.w3.org/2000/svg'\n  const svg = document.createElementNS(ns,'svg')\n  svg.setAttribute('width','330')\n  svg.setAttribute('height','208')\n  lines.forEach((line,i) => {\n    const text = document.createElementNS(ns,'text')\n    text.setAttribute('transform','translate(165 104) rotate(-24)')\n    text.setAttribute('y',String(i * 20 - 5))\n    text.setAttribute('text-anchor','middle')\n    text.setAttribute('font-family','system-ui, sans-serif')\n    text.setAttribute('font-size',i ? '12' : '15')\n    text.setAttribute('font-weight',i ? '400' : '600')\n    if (line.length > 20) {\n      text.setAttribute('textLength','244')\n      text.setAttribute('lengthAdjust','spacingAndGlyphs')\n    }\n    text.textContent = line\n    svg.append(text)\n  })\n  return 'url(\"data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)) + '\")'\n}\n\nwatchEffect(cleanup => {\n  const user = admin.user\n  if (!user) return\n  const date = day.value.toLocaleDateString(en.value ? 'en-US' : 'zh-CN')\n  const mask = tile([user.name,roleName(user.role) + ' · ' + date])\n  // 独立挂到 body，不包裹路由内容，避免干扰满高布局、固定列和标签缓存。\n  let overlay:HTMLDivElement\n  const guard = new MutationObserver(records => {\n    if (overlay.parentNode !== document.body || records.some(record => record.target === overlay)) mount()\n  })\n  function mount() {\n    guard.disconnect()\n    overlay?.remove()\n    overlay = document.createElement('div')\n    overlay.className = 'ops-watermark'\n    overlay.setAttribute('aria-hidden','true')\n    overlay.style.maskImage = mask\n    document.body.append(overlay)\n    guard.observe(document.body,{ childList:true })\n    guard.observe(overlay,{ attributes:true,childList:true })\n  }\n  mount()\n  cleanup(() => { guard.disconnect(); overlay.remove() })\n})\n</script>\n<template></template>\n\n<style>\n.ops-watermark {\n  position:fixed; inset:0; z-index:1800; pointer-events:none; user-select:none;\n  mask-repeat:repeat; background-color:var(--ink); opacity:.075;\n}\n[data-mode='dark'] .ops-watermark { opacity:.095; }\n</style>\n",
  "src/composables/useDepartments.ts": "import { computed } from 'vue'\nimport type { Department } from '../domain'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from './useLabels'\n\nexport interface DepartmentNode extends Department {\n  children:DepartmentNode[]\n  depth:number\n}\n\nexport function useDepartments() {\n  const admin = useAdmin()\n  const { tr } = useLabels()\n  const index = computed(() => {\n    const nodes = new Map<string,DepartmentNode>()\n    for (const d of [...admin.db.departments].sort((a,b) => a.sort - b.sort))\n      nodes.set(d.id,{ ...d,depth:0,children:[] })\n    const roots:DepartmentNode[] = []\n    for (const node of nodes.values()) {\n      const parent = node.parentId && nodes.get(node.parentId)\n      if (parent) parent.children.push(node)\n      else roots.push(node)\n    }\n    const flat:DepartmentNode[] = []\n    function visit(node:DepartmentNode,depth:number) {\n      node.depth = depth\n      flat.push(node)\n      for (const child of node.children) visit(child,depth + 1)\n    }\n    for (const root of roots) visit(root,0)\n    return { nodes,roots,flat }\n  })\n  function name(id:string) {\n    const node = index.value.nodes.get(id)\n    return node ? tr(node.name,node.nameEn) : '—'\n  }\n  function subtree(id:string) {\n    const result = new Set<string>()\n    function visit(node:DepartmentNode) {\n      if (result.has(node.id)) return\n      result.add(node.id)\n      node.children.forEach(visit)\n    }\n    const node = index.value.nodes.get(id)\n    if (node) visit(node)\n    return result\n  }\n  return { tree:computed(() => index.value.roots),flat:computed(() => index.value.flat),name,subtree }\n}\n",
  "src/composables/useDict.ts": "import { computed } from 'vue'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from './useLabels'\nimport type { DictTone } from '../domain'\n\nexport function useDict(code:string) {\n  const admin = useAdmin()\n  const { tr } = useLabels()\n  const items = computed(() => admin.db.dicts.find(type => type.code === code)?.items ?? [])\n  const lookup = computed(() => new Map(items.value.map(item => [item.value,item])))\n  // 停用只限制新选择，历史记录继续显示原文案。未知值按原值展示。\n  function label(value:string) {\n    const item = lookup.value.get(value)\n    return item ? tr(item.label,item.labelEn) : value === 'unknown' ? tr('未标注','Unknown') : value\n  }\n  const tone = (value:string):DictTone => lookup.value.get(value)?.tone ?? 'neutral'\n  const options = computed<[string,string][]>(() => items.value.filter(item => item.enabled)\n    .sort((a,b) => a.sort - b.sort).map(item => [item.value,label(item.value)]))\n  return { options,label,tone }\n}\n",
  "src/composables/useNarrow.ts": "import { ref, watch, type Ref } from 'vue'\n\n// 折叠侧栏或调整内容宽度都可能跨越断点，标签离开时忽略缓存容器的零宽度。\nexport function useNarrow(container:Ref<HTMLElement|undefined>,threshold:number) {\n  const narrow = ref(false)\n  watch(container,(root,_,cleanup) => {\n    if (!root) return\n    const observer = new ResizeObserver(([entry]) => {\n      if (entry?.contentRect.width) narrow.value = entry.contentRect.width < threshold\n    })\n    observer.observe(root)\n    cleanup(() => observer.disconnect())\n  },{ flush:'post' })\n  return narrow\n}\n",
  "src/directives/index.ts": "import type { App, ObjectDirective } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport { permission } from '../composables/usePermission'\nimport { useLabels } from '../composables/useLabels'\n\n// 与 v-permission 共用同一套权限监听与卸载逻辑。\nexport const auth = permission\n\nfunction legacyCopy(value:string) {\n  const previous = document.activeElement\n  const input = document.createElement('textarea')\n  input.value = value\n  input.readOnly = true\n  input.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'\n  document.body.append(input)\n  try {\n    input.select()\n    return document.execCommand('copy')\n  } finally {\n    input.remove()\n    if (previous instanceof HTMLElement) previous.focus({ preventScroll:true })\n  }\n}\nconst copies = new WeakMap<HTMLElement,{ value:string; click:()=>void }>()\nexport const copy:ObjectDirective<HTMLElement,string> = {\n  mounted(el,{ value }) {\n    const { tr } = useLabels()\n    async function click() {\n      const text = copies.get(el)?.value\n      if (!text) return\n      try {\n        try { await navigator.clipboard.writeText(text) }\n        catch { if (!legacyCopy(text)) throw new Error('复制失败') }\n        ElMessage.success(tr('已复制','Copied'))\n      } catch {\n        ElMessage.error(tr('复制失败，请手动复制','Copy failed. Please copy manually.'))\n      }\n    }\n    copies.set(el,{ value,click })\n    el.addEventListener('click',click)\n  },\n  updated(el,{ value }) {\n    const binding = copies.get(el)\n    if (binding) binding.value = value\n  },\n  unmounted(el) {\n    const binding = copies.get(el)\n    if (binding) el.removeEventListener('click',binding.click)\n    copies.delete(el)\n  }\n}\n\nexport function registerDirectives(app:App) {\n  app.directive('auth',auth)\n  app.directive('copy',copy)\n}\n",
  "src/views/DepartmentsView.vue": "<script setup lang=\"ts\">\nimport { computed, ref } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport { ArrowRight, OfficeBuilding, Plus } from '@element-plus/icons-vue'\nimport type { Department } from '../domain'\nimport { useAdmin } from '../stores/admin'\nimport { useNarrow } from '../composables/useNarrow'\nimport { useLabels } from '../composables/useLabels'\nimport { useDepartments } from '../composables/useDepartments'\nimport { useActionWidth } from '../composables/useActionWidth'\nimport YkSelect from '../components/YkSelect.vue'\nimport YkRowActions from '../components/YkRowActions.vue'\nimport type { Option, RowAction } from '../components/dataTable'\n\ndefineProps<{ pageId:string }>()\nconst admin = useAdmin()\nconst { tr,notify } = useLabels()\nconst { flat,name,subtree } = useDepartments()\nconst card = ref<HTMLElement>()\nconst narrow = useNarrow(card,480)\nconst actionWidth = useActionWidth(card)\nconst writable = computed(() => admin.can('departments:write'))\nconst collapsed = ref(new Set<string>())\nconst branches = computed(() => flat.value.filter(d => d.children.length).map(d => d.id))\nconst expanded = computed(() => branches.value.every(id => !collapsed.value.has(id)))\n// 只向表格传递可见行，折叠上级时保留下级各自的展开状态。\nconst rows = computed(() => {\n  const hidden = new Set<string>()\n  return flat.value.filter(row => {\n    if (!row.parentId || !(hidden.has(row.parentId) || collapsed.value.has(row.parentId))) return true\n    hidden.add(row.id)\n    return false\n  }).map(({ depth,children,...department }) => ({ id:department.id,department,depth,branch:!!children.length }))\n})\nfunction toggleBranch(id:string) {\n  if (!collapsed.value.delete(id)) collapsed.value.add(id)\n}\n\nconst open = ref(false)\nconst draft = ref<Department>()\nconst parent = computed({\n  get:() => draft.value?.parentId ?? '',\n  set:(id:string) => { if (draft.value) draft.value.parentId = id || null }\n})\nconst parents = computed<Option[]>(() => {\n  const excluded = draft.value?.id ? subtree(draft.value.id) : new Set<string>()\n  const options:Option[] = [['',tr('无上级（根部门）','None (root department)')]]\n  for (const d of flat.value) {\n    if (!excluded.has(d.id)) options.push([d.id,'　'.repeat(d.depth) + name(d.id) + ' · ' + d.code])\n  }\n  return options\n})\nconst dialogTitle = computed(() => draft.value?.id ? tr('编辑部门','Edit department')\n  : parent.value ? tr('新增子部门','Add child department') : tr('新增根部门','Add root department'))\nfunction create(parentId:string|null = null) {\n  const last = flat.value.filter(d => d.parentId === parentId).at(-1)\n  draft.value = { id:'',parentId,name:'',nameEn:'',code:'',leader:'',sort:(last?.sort ?? 0) + 10,status:'enabled' }\n  open.value = true\n}\nfunction edit(row:Department) {\n  draft.value = { ...row }\n  open.value = true\n}\nfunction submit() {\n  const d = draft.value\n  if (!d) return\n  if (!d.name || !d.nameEn || !d.leader || !d.code || !Number.isSafeInteger(d.sort) || d.sort < 0)\n    return ElMessage.error(tr('请填写中英文名称、部门编码、负责人和非负整数排序','Enter both names, a code, a leader and a non-negative integer sort order'))\n  if (admin.db.departments.some(other => other.id !== d.id && other.code.toLowerCase() === d.code.toLowerCase()))\n    return ElMessage.error(tr('部门编码已存在','Department code already exists'))\n  if (!notify(admin.saveDepartment(d))) return\n  // 新增或调动到已折叠的分支时显示目标位置。\n  let id = d.parentId\n  while (id) {\n    collapsed.value.delete(id)\n    id = admin.db.departments.find(item => item.id === id)?.parentId ?? null\n  }\n  open.value = false\n}\nfunction remove(id:string) {\n  const result = admin.deleteDepartment(id)\n  if (result === 'children') return ElMessage.warning(tr('请先移走或删除子部门','Move or delete child departments first'))\n  if (result === 'users') return ElMessage.warning(tr('该部门仍有用户，请先转移用户','Reassign this department’s users before deleting it'))\n  notify(result === 'deleted')\n}\nfunction actions(row:Department):RowAction[] {\n  const permission = 'departments:write'\n  return [\n    { key:'child',permission,label:tr('新增子部门','Add child'),run:() => create(row.id) },\n    { key:'edit',permission,label:tr('编辑','Edit'),run:() => edit(row) },\n    { key:'delete',permission,kind:'danger',label:tr('删除','Delete'),\n      confirm:tr('确认删除部门「' + row.name + '」？','Delete “' + row.nameEn + '”?'),run:() => remove(row.id) }\n  ]\n}\n</script>\n\n<template>\n  <section ref=\"card\" class=\"ops-card ops-menu-card yk-fill departments-card\">\n    <div class=\"section-heading\">\n      <div class=\"actions\">\n        <h2 class=\"ops-heading\">{{ tr('组织架构','Organization') }}</h2>\n        <span class=\"ops-note\">{{ tr('共 ' + flat.length + ' 个部门','Departments · ' + flat.length) }}</span>\n      </div>\n      <div class=\"actions\">\n        <el-button text :disabled=\"!branches.length\" @click=\"collapsed = expanded ? new Set(branches) : new Set()\">\n          {{ expanded ? tr('全部折叠','Collapse all') : tr('全部展开','Expand all') }}\n        </el-button>\n        <el-button v-auth=\"'departments:write'\" type=\"primary\" :icon=\"Plus\" @click=\"create()\">{{ tr('新增根部门','Add root department') }}</el-button>\n      </div>\n    </div>\n    <div class=\"departments-grid\">\n      <el-table :data=\"rows\" class=\"ops-menu-table departments-table\" height=\"100%\" row-key=\"id\"\n        :cell-style=\"{ transition:'none' }\" :empty-text=\"tr('暂无部门','No departments')\">\n        <el-table-column :label=\"tr('部门名称','Department')\" :min-width=\"narrow ? 122 : 260\">\n          <template #default=\"{ row }\">\n            <div class=\"department-name\" :style=\"{ paddingLeft:Math.min(6,row.depth) * (narrow ? 10 : 18) + 'px' }\">\n              <el-button v-if=\"row.branch\" text circle :icon=\"ArrowRight\" class=\"yk-expand department-fold\"\n                :aria-expanded=\"!collapsed.has(row.id)\" :aria-label=\"name(row.id)\" @click=\"toggleBranch(row.id)\" />\n              <el-icon v-else class=\"department-leaf\"><OfficeBuilding /></el-icon>\n              <strong class=\"department-text\">{{ name(row.id) }}</strong>\n            </div>\n            <div v-if=\"narrow\" class=\"department-summary ops-note\">\n              {{ row.department.code }} · {{ row.department.leader }} · {{ tr('排序','Sort') }}&nbsp;{{ row.department.sort }}\n            </div>\n          </template>\n        </el-table-column>\n        <el-table-column v-if=\"!narrow\" prop=\"department.code\" :label=\"tr('部门编码','Code')\" min-width=\"120\" />\n        <el-table-column v-if=\"!narrow\" prop=\"department.leader\" :label=\"tr('负责人','Leader')\" min-width=\"130\" />\n        <el-table-column v-if=\"!narrow\" prop=\"department.sort\" :label=\"tr('排序','Sort')\" width=\"80\" align=\"right\" />\n        <el-table-column :label=\"tr('启用',narrow ? 'On' : 'Enabled')\" :width=\"narrow ? 66 : 102\" align=\"center\">\n          <template #default=\"{ row }\">\n            <el-switch :model-value=\"row.department.status === 'enabled'\" :disabled=\"!writable\" :aria-label=\"name(row.id)\"\n              @change=\"notify(admin.saveDepartment({ ...row.department,status:$event ? 'enabled' : 'disabled' }))\" />\n          </template>\n        </el-table-column>\n        <el-table-column v-if=\"writable\" :label=\"tr('操作','Actions')\" :width=\"actionWidth ?? 200\" fixed=\"right\">\n          <template #header=\"{ column }\"><div class=\"yk-action-heading\">{{ column.label }}</div></template>\n          <template #default=\"{ row }\"><YkRowActions :inline-limit=\"narrow ? 0 : 3\" :actions=\"actions(row.department)\" /></template>\n        </el-table-column>\n      </el-table>\n    </div>\n    <el-dialog v-if=\"$route.meta.id === pageId\" v-model=\"open\" :title=\"dialogTitle\" append-to-body width=\"min(94vw,540px)\" top=\"5vh\">\n      <el-form v-if=\"draft\" label-position=\"top\" @submit.prevent=\"submit\">\n        <el-form-item :label=\"tr('上级部门','Parent department')\">\n          <YkSelect v-model=\"parent\" :label=\"tr('上级部门','Parent department')\" :options=\"parents\" class=\"ops-form-select\" />\n        </el-form-item>\n        <div class=\"pair\">\n          <el-form-item :label=\"tr('中文名称','Chinese name')\" required><el-input v-model.trim=\"draft.name\" maxlength=\"48\" /></el-form-item>\n          <el-form-item :label=\"tr('英文名称','English name')\" required><el-input v-model.trim=\"draft.nameEn\" maxlength=\"64\" /></el-form-item>\n          <el-form-item :label=\"tr('部门编码','Department code')\" required><el-input v-model.trim=\"draft.code\" maxlength=\"40\" /></el-form-item>\n          <el-form-item :label=\"tr('负责人','Leader')\" required><el-input v-model.trim=\"draft.leader\" maxlength=\"40\" /></el-form-item>\n          <el-form-item :label=\"tr('排序','Sort')\" required><el-input-number v-model=\"draft.sort\" :min=\"0\" :precision=\"0\" /></el-form-item>\n          <el-form-item :label=\"tr('启用','Enabled')\"><el-switch v-model=\"draft.status\" active-value=\"enabled\" inactive-value=\"disabled\" /></el-form-item>\n        </div>\n        <div class=\"actions yk-panel-actions\">\n          <el-button @click=\"open = false\">{{ tr('取消','Cancel') }}</el-button>\n          <el-button type=\"primary\" native-type=\"submit\" v-auth=\"'departments:write'\">{{ tr('保存','Save') }}</el-button>\n        </div>\n      </el-form>\n    </el-dialog>\n  </section>\n</template>\n\n<style scoped>\n.departments-card { display:flex; flex-direction:column; gap:1rem; min-width:0; }\n.departments-grid { min-height:0; flex:1; container-type:inline-size; }\n.departments-grid .departments-table { margin-top:0; }\n.department-name { display:flex; align-items:center; gap:.4rem; }\n.department-fold,.department-leaf { width:28px; height:28px; flex:none; color:var(--muted); }\n.department-leaf { font-size:16px; }\n@container (max-width:480px) {\n  .department-name { gap:.15rem; }\n  .department-summary { font-size:.74rem; line-height:1.4; margin-top:.25rem; word-break:normal; overflow-wrap:anywhere; }\n  .department-text { min-width:0; word-break:normal; overflow-wrap:anywhere; }\n  .department-fold,.department-leaf { width:22px; height:24px; }\n}\n@container (max-width:600px) {\n  .departments-grid :deep(.yk-row-actions) { gap:5px; }\n  .departments-grid :deep(.yk-action) { font-size:12px; }\n}\n@media (max-width:600px) {\n  .departments-card { gap:.6rem; }\n  .departments-card .el-button { padding-inline:.45rem; }\n}\n</style>\n",
  "src/views/DictsView.vue": "<script setup lang=\"ts\">\nimport { computed, ref, watch } from 'vue'\nimport { Plus } from '@element-plus/icons-vue'\nimport { dictTones, isBuiltinDict, type DictType, type DictItem, type DictTone } from '../domain'\nimport { useAdmin } from '../stores/admin'\nimport { useNarrow } from '../composables/useNarrow'\nimport { useLabels } from '../composables/useLabels'\nimport { useActionWidth } from '../composables/useActionWidth'\nimport YkRowActions from '../components/YkRowActions.vue'\nimport YkSelect from '../components/YkSelect.vue'\nimport type { RowAction } from '../components/dataTable'\n\ndefineProps<{ pageId:string }>()\nconst admin = useAdmin()\nconst { tr,notify } = useLabels()\nconst writable = computed(() => admin.can('dicts:write'))\nconst selectedId = ref<string>()\nconst selected = computed(() => admin.db.dicts.find(d => d.id === selectedId.value) ?? admin.db.dicts[0])\nconst items = computed(() => [...(selected.value?.items ?? [])].sort((a,b) => a.sort - b.sort))\nconst typeName = (type:DictType) => tr(type.name,type.nameEn)\nconst itemLabel = (item:DictItem) => tr(item.label,item.labelEn)\nconst list = ref<HTMLElement>()\nconst itemTable = ref<HTMLElement>()\nconst narrow = useNarrow(itemTable,490)\nconst actionWidth = useActionWidth(itemTable)\n\nconst typeOpen = ref(false)\nconst typeDraft = ref({ id:'',code:'',name:'',nameEn:'' })\nconst fixedCode = computed(() => {\n  const original = admin.db.dicts.find(d => d.id === typeDraft.value.id)\n  return !!original && isBuiltinDict(original.code)\n})\nconst codeError = computed(() => {\n  const { id,code } = typeDraft.value\n  if (code && !/^[a-z][a-z0-9_]*$/.test(code))\n    return tr('小写字母开头，仅限小写字母、数字和下划线','Use a–z, digits and _. Start with a letter.')\n  if (admin.db.dicts.some(d => d.id !== id && d.code === code)) return tr('编码已存在','Code already exists')\n  return ''\n})\nfunction editType(type?:DictType) {\n  typeDraft.value = type ? { id:type.id,code:type.code,name:type.name,nameEn:type.nameEn } : { id:'',code:'',name:'',nameEn:'' }\n  typeOpen.value = true\n}\nfunction saveType() {\n  const draft = typeDraft.value\n  if (codeError.value || !notify(admin.saveDictType(draft))) return\n  selectedId.value = draft.id || admin.db.dicts.at(-1)?.id\n  typeOpen.value = false\n}\nfunction typeActions(type:DictType):RowAction[] {\n  return [\n    { key:'edit',permission:'dicts:write',label:tr('编辑','Edit'),run:() => editType(type) },\n    { key:'delete',permission:'dicts:write',kind:'danger',label:tr('删除','Delete'),\n      confirm:tr('删除“' + type.name + '”及其全部字典项？','Delete “' + type.nameEn + '” and all its items?'),\n      run:() => notify(admin.deleteDictType(type.id)) }\n  ]\n}\n\nconst tones = computed(() => {\n  const names:Record<DictTone,string> = {\n    primary:tr('主题','Primary'),success:tr('成功','Success'),warning:tr('警告','Warning'),\n    danger:tr('危险','Danger'),info:tr('信息','Info'),neutral:tr('中性','Neutral')\n  }\n  return dictTones.map(tone => [tone,names[tone]] as const)\n})\nconst itemOpen = ref(false)\nconst itemDraft = ref<DictItem>()\nconst duplicateValue = computed(() => selected.value?.items.some(i =>\n  i.id !== itemDraft.value?.id && i.value === itemDraft.value?.value))\n// 同一组件可由不同菜单标签打开。另一个标签删除当前类型时，避免把草稿保存到下一个类型。\nwatch(() => selected.value?.id,() => {\n  itemOpen.value = false\n  list.value?.querySelector('.type-choice[aria-pressed=\"true\"]')?.scrollIntoView({ block:'nearest',inline:'nearest' })\n},{ flush:'post' })\nfunction editItem(item?:DictItem) {\n  itemDraft.value = item ? { ...item } : {\n    id:'',value:'',label:'',labelEn:'',tone:'primary',sort:(items.value.at(-1)?.sort ?? 0) + 10,enabled:true\n  }\n  itemOpen.value = true\n}\nfunction saveItem() {\n  if (selected.value && itemDraft.value && !duplicateValue.value\n    && notify(admin.saveDictItem(selected.value.id,itemDraft.value))) itemOpen.value = false\n}\nfunction itemActions(typeId:string,item:DictItem):RowAction[] {\n  return [\n    { key:'edit',permission:'dicts:write',label:tr('编辑','Edit'),run:() => editItem(item) },\n    { key:'delete',permission:'dicts:write',kind:'danger',label:tr('删除','Delete'),\n      confirm:tr('删除字典项“' + item.label + '”？','Delete item “' + item.labelEn + '”?'),\n      run:() => notify(admin.deleteDictItem(typeId,item.id)) }\n  ]\n}\n</script>\n\n<template>\n  <div class=\"yk-fill dict-page\">\n    <div class=\"dict-split\">\n      <section class=\"ops-card dict-card\">\n        <header class=\"section-heading\">\n          <h2 class=\"ops-heading\">{{ tr('字典类型','Types') }}</h2>\n          <el-button v-auth=\"'dicts:write'\" :icon=\"Plus\" plain type=\"primary\" @click=\"editType()\">{{ tr('新增类型','Add type') }}</el-button>\n        </header>\n        <nav ref=\"list\" class=\"type-list\" :aria-label=\"tr('字典类型','Dictionary types')\">\n          <div v-for=\"type in admin.db.dicts\" :key=\"type.id\" class=\"type-row\" :class=\"{ chosen:type.id === selected?.id }\">\n            <button class=\"type-choice\" type=\"button\" :aria-pressed=\"type.id === selected?.id\"\n              :title=\"typeName(type) + ' · ' + type.code\" @click=\"selectedId = type.id\">\n              <strong class=\"type-title\">{{ typeName(type) }}</strong>\n              <span class=\"type-code ops-note\">{{ type.code }}</span>\n            </button>\n            <YkRowActions :actions=\"typeActions(type)\" />\n          </div>\n          <span v-if=\"!admin.db.dicts.length\" class=\"ops-note\">{{ tr('暂无字典类型','No dictionary types') }}</span>\n        </nav>\n      </section>\n      <section class=\"ops-card ops-menu-card dict-card\">\n        <template v-if=\"selected\">\n          <header class=\"section-heading\">\n            <h2 class=\"ops-heading\">{{ typeName(selected) }} <span class=\"dict-total\">{{ items.length }}</span></h2>\n            <el-button v-auth=\"'dicts:write'\" type=\"primary\" :icon=\"Plus\" @click=\"editItem()\">{{ tr('新增字典项','Add item') }}</el-button>\n          </header>\n          <div ref=\"itemTable\" class=\"item-table\">\n            <el-table :key=\"selected.id\" :data=\"items\" row-key=\"id\" class=\"ops-menu-table dict-table\" height=\"100%\"\n              :cell-style=\"{ transition:'none' }\" :empty-text=\"tr('暂无字典项','No items yet')\">\n              <el-table-column :label=\"tr('标签 / 字典值','Label / Value')\" :min-width=\"narrow ? 110 : 145\">\n                <template #default=\"{ row }\">\n                  <span v-if=\"narrow\" class=\"order-tag\" :data-tone=\"row.tone\">{{ itemLabel(row) }}</span>\n                  <strong v-else>{{ itemLabel(row) }}</strong>\n                  <div class=\"ops-note\">{{ row.value }}<template v-if=\"narrow\"> · {{ tr('排序','Sort') }}&nbsp;{{ row.sort }}</template></div>\n                </template>\n              </el-table-column>\n              <el-table-column v-if=\"!narrow\" :label=\"tr('预览','Preview')\" min-width=\"124\" align=\"center\">\n                <template #default=\"{ row }\"><span class=\"order-tag\" :data-tone=\"row.tone\">{{ itemLabel(row) }}</span></template>\n              </el-table-column>\n              <el-table-column :label=\"tr('启用',narrow ? 'On' : 'Enabled')\" :width=\"narrow ? 66 : 94\" align=\"center\">\n                <template #default=\"{ row }\">\n                  <el-switch :model-value=\"row.enabled\" :disabled=\"!writable\" :aria-label=\"tr('启用 ','Enable ') + itemLabel(row)\"\n                    @change=\"notify(admin.saveDictItem(selected.id,{ ...row,enabled:!row.enabled }))\" />\n                </template>\n              </el-table-column>\n              <el-table-column v-if=\"!narrow\" prop=\"sort\" :label=\"tr('排序','Sort')\" width=\"74\" align=\"right\" />\n              <el-table-column v-if=\"writable\" fixed=\"right\" :width=\"actionWidth ?? 115\" :label=\"tr('操作','Actions')\">\n                <template #header=\"{ column }\"><div class=\"yk-action-heading\">{{ column.label }}</div></template>\n                <template #default=\"{ row }\"><YkRowActions :actions=\"itemActions(selected.id,row)\" /></template>\n              </el-table-column>\n            </el-table>\n          </div>\n        </template>\n        <el-empty v-else :image-size=\"80\" :description=\"tr('请先添加字典类型','Add a dictionary type first')\" />\n      </section>\n    </div>\n    <el-dialog v-if=\"$route.meta.id === pageId\" v-model=\"typeOpen\" width=\"min(92vw,480px)\" append-to-body\n      :title=\"typeDraft.id ? tr('编辑类型','Edit type') : tr('新增类型','Add type')\">\n      <el-form label-position=\"top\" @submit.prevent=\"saveType\">\n        <el-form-item required :label=\"tr('类型编码','Type code')\" :error=\"codeError\">\n          <el-input v-model.trim=\"typeDraft.code\" :disabled=\"fixedCode\" maxlength=\"48\" placeholder=\"order_status\" />\n        </el-form-item>\n        <el-form-item required :label=\"tr('中文名称','Chinese name')\"><el-input v-model.trim=\"typeDraft.name\" maxlength=\"40\" /></el-form-item>\n        <el-form-item required :label=\"tr('英文名称','English name')\"><el-input v-model.trim=\"typeDraft.nameEn\" maxlength=\"60\" /></el-form-item>\n        <div class=\"actions yk-panel-actions\">\n          <el-button @click=\"typeOpen = false\">{{ tr('取消','Cancel') }}</el-button>\n          <el-button v-auth=\"'dicts:write'\" native-type=\"submit\" type=\"primary\"\n            :disabled=\"!!codeError || !typeDraft.code || !typeDraft.name || !typeDraft.nameEn\">{{ tr('保存','Save') }}</el-button>\n        </div>\n      </el-form>\n    </el-dialog>\n    <el-dialog v-if=\"$route.meta.id === pageId && selected\" v-model=\"itemOpen\" width=\"min(92vw,490px)\" top=\"5vh\" append-to-body\n      :title=\"itemDraft?.id ? tr('编辑字典项','Edit item') : tr('新增字典项','Add item')\">\n      <el-form v-if=\"itemDraft\" label-position=\"top\" @submit.prevent=\"saveItem\">\n        <el-form-item required :label=\"tr('字典值','Value')\" :error=\"duplicateValue ? tr('字典值已存在','Value already exists') : ''\">\n          <el-input v-model.trim=\"itemDraft.value\" :disabled=\"!!itemDraft.id && isBuiltinDict(selected.code)\" maxlength=\"64\" />\n        </el-form-item>\n        <div class=\"pair\">\n          <el-form-item required :label=\"tr('中文标签','Chinese label')\"><el-input v-model.trim=\"itemDraft.label\" maxlength=\"40\" /></el-form-item>\n          <el-form-item required :label=\"tr('英文标签','English label')\"><el-input v-model.trim=\"itemDraft.labelEn\" maxlength=\"60\" /></el-form-item>\n        </div>\n        <div class=\"pair\">\n          <el-form-item :label=\"tr('色调','Tone')\">\n            <YkSelect v-model=\"itemDraft.tone\" class=\"ops-form-select\" :options=\"tones\" :label=\"tr('色调','Tone')\" />\n          </el-form-item>\n          <el-form-item :label=\"tr('预览','Preview')\">\n            <span class=\"order-tag\" :data-tone=\"itemDraft.tone\">{{ itemLabel(itemDraft) || tr('示例标签','Sample label') }}</span>\n          </el-form-item>\n        </div>\n        <div class=\"pair\">\n          <el-form-item required :label=\"tr('排序','Sort')\"><el-input-number v-model=\"itemDraft.sort\" :min=\"0\" :precision=\"0\" /></el-form-item>\n          <el-form-item :label=\"tr('启用','Enabled')\"><el-switch v-model=\"itemDraft.enabled\" /></el-form-item>\n        </div>\n        <div class=\"actions yk-panel-actions\">\n          <el-button @click=\"itemOpen = false\">{{ tr('取消','Cancel') }}</el-button>\n          <el-button v-auth=\"'dicts:write'\" native-type=\"submit\" type=\"primary\"\n            :disabled=\"duplicateValue || !itemDraft.value || !itemDraft.label || !itemDraft.labelEn || !Number.isSafeInteger(itemDraft.sort)\">\n            {{ tr('保存','Save') }}\n          </el-button>\n        </div>\n      </el-form>\n    </el-dialog>\n  </div>\n</template>\n\n<style scoped>\n.dict-page { container:dict / inline-size; min-width:0; }\n.dict-split {\n  display:grid; grid-template-columns:clamp(18rem,28%,22rem) minmax(0,1fr);\n  grid-template-rows:minmax(0,1fr); gap:var(--ops-gutter); height:100%;\n}\n.dict-card { display:flex; flex-direction:column; min-height:0; gap:1rem; }\n.type-list { display:flex; flex-direction:column; gap:.35rem; overflow:auto; scrollbar-width:thin; }\n.type-row {\n  flex:none; display:flex; align-items:center; gap:.55rem; padding-right:.7rem; border-radius:var(--radius);\n  transition:background-color var(--duration) var(--ease);\n}\n.type-row:hover { background:color-mix(in srgb,var(--ink) 4%,transparent); }\n.type-row.chosen { color:var(--brand); background:var(--tint); }\n.type-choice { flex:1; min-width:0; padding:.65rem 0 .65rem .7rem; text-align:left; border-radius:var(--radius); }\n.type-choice:focus-visible { outline-offset:-3px; }\n.type-title,.type-code { display:block; text-overflow:ellipsis; overflow:hidden; }\n.dict-total {\n  display:inline-block; vertical-align:middle; font-size:.8rem; border-radius:var(--radius); padding:.1rem .5rem;\n  background:var(--tint); color:var(--brand);\n}\n.item-table { min-height:0; min-width:0; flex:1; }\n.item-table .dict-table { margin:0; }\n@container dict (max-width: 830px) {\n  .dict-split { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); gap:8px; }\n  .dict-card { gap:.6rem; padding:.75rem; }\n  .type-list { flex-direction:row; }\n  .type-row { width:min(16rem,100%); }\n  .type-choice { padding-block:.35rem; }\n}\n@media (max-height:520px) {\n  .dict-page { min-height:22rem; }\n}\n</style>\n",
  "src/components/OrderDetailDrawer.vue": "<script setup lang=\"ts\">\nimport { computed, ref, watch } from 'vue'\nimport { CopyDocument } from '@element-plus/icons-vue'\nimport { useDict } from '../composables/useDict'\nimport { useLabels } from '../composables/useLabels'\nimport { usePermission } from '../composables/usePermission'\nimport { orderNotePermissions, type Sale } from '../domain'\nimport { mock, useAdmin } from '../stores/admin'\nimport OrderActions from './OrderActions.vue'\n\nconst open = defineModel<boolean>({ required:true })\nconst props = defineProps<{ order:Sale }>()\nconst admin = useAdmin()\nconst { tr,title,date,money,notify } = useLabels()\nconst { canAny } = usePermission()\nconst status = useDict('order_status')\nconst channel = useDict('order_channel')\nconst editable = computed(() => mock && canAny(orderNotePermissions))\nconst note = ref('')\n// 状态流转会更新同一订单，不能覆盖输入中的备注。\nwatch([open,() => props.order],() => {\n  if (open.value) note.value = props.order.note\n},{ immediate:true })\nfunction saveNote() {\n  if (notify(admin.saveOrderNote(props.order,note.value))) note.value = props.order.note\n}\n</script>\n\n<template>\n  <el-drawer v-model=\"open\" append-to-body destroy-on-close direction=\"rtl\" size=\"min(95vw,500px)\"\n    :title=\"tr('订单详情','Order details')\" header-class=\"order-drawer-heading\">\n    <div class=\"order-detail\">\n      <header class=\"order-summary\">\n        <div class=\"section-heading order-identity\">\n          <button type=\"button\" class=\"ops-copy order-reference\" v-copy=\"order.id\"\n            :title=\"tr('复制订单号','Copy order ID')\" :aria-label=\"tr('复制订单号 ','Copy order ID ') + order.id\">\n            {{ order.id }}<el-icon class=\"order-copy-icon\"><CopyDocument /></el-icon>\n          </button>\n          <span class=\"order-tag\" :data-tone=\"status.tone(order.status)\" aria-live=\"polite\">{{ status.label(order.status) }}</span>\n        </div>\n        <strong class=\"order-amount\"><span class=\"sr\">{{ tr('金额','Amount') }}</span>{{ money(order.amount) }}</strong>\n        <dl class=\"order-facts\">\n          <div class=\"order-fact\">\n            <dt class=\"ops-note\">{{ tr('客户','Customer') }}</dt>\n            <dd class=\"fact-value\">{{ order.customer }}</dd>\n          </div>\n          <div class=\"order-fact\">\n            <dt class=\"ops-note\">{{ tr('渠道','Channel') }}</dt>\n            <dd class=\"fact-value\">{{ channel.label(order.channel) }}</dd>\n          </div>\n          <div class=\"order-fact\">\n            <dt class=\"ops-note\">{{ tr('操作人','Operator') }}</dt>\n            <dd class=\"fact-value\">{{ order.operator || '—' }}</dd>\n          </div>\n          <div class=\"order-fact order-time\">\n            <dt class=\"ops-note\">{{ tr('创建时间','Created at') }}</dt>\n            <dd class=\"fact-value\">{{ date(order.createdAt) }}</dd>\n          </div>\n          <div class=\"order-fact order-time\">\n            <dt class=\"ops-note\">{{ tr('更新时间','Updated at') }}</dt>\n            <dd class=\"fact-value\">{{ date(order.updatedAt) }}</dd>\n          </div>\n        </dl>\n        <div v-if=\"mock\" class=\"actions order-workflow\"><OrderActions :rows=\"[order]\" /></div>\n      </header>\n      <section v-if=\"mock\" class=\"order-section\">\n        <div class=\"section-heading\">\n          <h3 class=\"ops-heading\">{{ tr('内部备注','Internal note') }}</h3>\n          <el-button v-if=\"editable\" v-auth=\"orderNotePermissions\" type=\"primary\" size=\"small\"\n            :disabled=\"note === order.note\" @click=\"saveNote\">{{ tr('保存','Save') }}</el-button>\n        </div>\n        <el-input v-if=\"editable\" v-model=\"note\" type=\"textarea\" :rows=\"3\" maxlength=\"500\" resize=\"vertical\"\n          :aria-label=\"tr('内部备注','Internal note')\" :placeholder=\"tr('填写订单处理说明','Add a note for your team')\" />\n        <div v-else class=\"order-note\">{{ order.note || tr('暂无备注','No notes yet') }}</div>\n      </section>\n      <section v-if=\"mock\" class=\"order-section\">\n        <h3 class=\"ops-heading\">{{ tr('订单动态','Order history') }}</h3>\n        <el-timeline class=\"order-history\">\n          <el-timeline-item v-for=\"(event,index) in order.history\" :key=\"event.status\"\n            :type=\"index === order.history.length - 1 ? 'primary' : undefined\">\n            <div class=\"section-heading event-heading\">\n              <strong>{{ event.status === 'pending' ? tr('创建订单','Created') : status.label(event.status) }}</strong>\n              <time class=\"ops-note\" :datetime=\"event.time\">{{ date(event.time) }}</time>\n            </div>\n            <div class=\"ops-note\">{{ event.actor || '—' }}<template v-if=\"event.note\"> · {{ title(event.note) }}</template></div>\n          </el-timeline-item>\n        </el-timeline>\n      </section>\n      <p v-else class=\"ops-note\">{{ tr('接口订单只读，未提供流转记录。','Read-only order. No history was provided.') }}</p>\n    </div>\n  </el-drawer>\n</template>\n\n<style scoped>\n:global(.order-drawer-heading) { margin-bottom:0; }\n.order-detail {\n  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap);\n  container-type:inline-size; color:var(--ink); font-variant-numeric:tabular-nums; line-height:1.5;\n}\n.order-summary {\n  display:grid; grid-template-columns:minmax(0,1fr); gap:.8rem; padding:1rem;\n  border-radius:var(--radius); border:1px solid var(--line);\n  background:linear-gradient(145deg,var(--tint),var(--surface) 75%);\n}\n.order-identity { gap:.4rem; }\n.order-reference { font-size:.95rem; font-weight:650; }\n.order-copy-icon { flex:none; color:var(--brand); }\n.order-amount { font-size:1.7rem; font-weight:700; line-height:1.15; }\n.order-facts {\n  display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:.7rem; margin:0;\n  border-top:1px solid var(--line); padding-top:.8rem;\n}\n.order-fact { grid-column:span 2; }\n.order-time { grid-column:span 3; }\n.fact-value { margin:.12rem 0 0; font-size:.87rem; font-weight:550; }\n.order-workflow:empty { display:none; }\n.order-section { display:grid; grid-template-columns:minmax(0,1fr); gap:.65rem; }\n.order-note { font-size:.9rem; white-space:pre-wrap; }\n.order-detail .order-history { padding:.25rem 0 0 .2rem; }\n.event-heading { gap:.2rem .65rem; margin-bottom:.2rem; }\n@container (max-width:24rem) {\n  .order-summary { padding:.8rem; }\n  .order-fact { grid-column:span 3; }\n  .order-time { grid-column:1 / -1; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:.12rem .5rem; }\n}\n</style>\n",
  "src/utils/exportCsv.ts": "export interface CsvField<T> {\n  label:string\n  value:(row:T) => string | number\n}\n\n// 表头也可能来自用户配置。文本中的前导空白不能绕过公式防护，数值则保留负号。\nfunction cell(value:string | number) {\n  const unsafe = typeof value === 'string' && /^[\\s\\u0000-\\u001f]*[=+@\\-＝＋＠－]/u.test(value)\n  return '\"' + (unsafe ? \"'\" : '') + String(value).replaceAll('\"','\"\"') + '\"'\n}\n\nexport function csvContent<T>(fields:CsvField<T>[],rows:T[]) {\n  const lines = [fields.map(field => cell(field.label)).join(',')]\n  for (const row of rows) lines.push(fields.map(field => cell(field.value(row))).join(','))\n  return '\\uFEFF' + lines.join('\\r\\n')\n}\n\nexport function exportCsv<T>(filename:string,fields:CsvField<T>[],rows:T[]) {\n  const blob = new Blob([csvContent(fields,rows)],{ type:'text/csv;charset=utf-8' })\n  const url = URL.createObjectURL(blob)\n  try {\n    const link = document.createElement('a')\n    link.href = url\n    link.download = filename + '-' + Date.now() + '.csv'\n    link.click()\n  } finally {\n    setTimeout(() => URL.revokeObjectURL(url),1000)\n  }\n}\n",
  "src/builder/FieldDesigner.vue": "<script setup lang=\"ts\">\nimport { computed, nextTick, ref } from 'vue'\nimport { ArrowDown, ArrowUp, Calendar, Collection, Delete, Document, EditPen, Finished, List, Plus, Switch, TrendCharts } from '@element-plus/icons-vue'\nimport { field, type PageField } from './schema'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\nimport YkSelect from '../components/YkSelect.vue'\n\nconst fields = defineModel<PageField[]>({ required:true })\nconst admin = useAdmin()\nconst { tr,title } = useLabels()\nconst active = ref<PageField>()\nconst container = ref<HTMLElement>()\nconst symbols = { text:EditPen,number:TrendCharts,select:List,dict:Collection,date:Calendar,switch:Switch,textarea:Document }\nconst types = computed<[PageField['type'],string][]>(() => [\n  ['text',tr('文本','Text')],['number',tr('数字','Number')],['select',tr('下拉选择','Select')],\n  ['dict',tr('字典','Dictionary')],['date',tr('日期','Date')],['switch',tr('开关','Switch')],['textarea',tr('多行文本','Textarea')]\n])\nconst dictionaries = computed<[string,string][]>(() => [\n  ['',tr('请选择字典','Choose a dictionary')],\n  ...admin.db.dicts.map((d):[string,string] => [d.code,tr(d.name,d.nameEn)+' · '+d.code])\n])\nfunction add() {\n  let n = fields.value.length + 1\n  while (fields.value.some(f => f.key === 'field'+n)) n++\n  fields.value.push(field('field'+n,'字段 '+n,'Field '+n))\n  active.value = fields.value.at(-1)\n  nextTick(() => container.value?.querySelector('.field-panel')?.scrollIntoView({ block:'nearest' }))\n}\nfunction move(i:number,delta:number) {\n  const list = fields.value.slice()\n  list.splice(i+delta,0,list.splice(i,1)[0]!)\n  fields.value = list\n}\nfunction changeType(f:PageField,type:PageField['type']) {\n  f.type = type\n  if (type === 'dict' && !f.dictCode) f.dictCode = admin.db.dicts.find(d => d.items.some(i => i.enabled))?.code ?? ''\n  if (type === 'select' && !f.options.length) f.options = [\n    { value:'a',zh:'选项一',en:'Option A' },{ value:'b',zh:'选项二',en:'Option B' }\n  ]\n}\n</script>\n<template>\n  <div ref=\"container\" class=\"designer-fields\">\n    <div class=\"section-heading\">\n      <strong>{{ tr('字段设计','Fields') }} <span class=\"ops-note\">· {{ fields.length }}</span></strong>\n      <el-button link type=\"primary\" :icon=\"Plus\" @click=\"add\">{{ tr('添加字段','Add field') }}</el-button>\n    </div>\n    <div v-for=\"(f,i) in fields\" :key=\"i\" class=\"designer-row\" :class=\"{ selected:active === f }\">\n      <div class=\"field-bar\">\n        <el-button text class=\"field-name\" :aria-expanded=\"active === f\" :aria-label=\"tr('编辑字段 ','Edit field ')+title(f)\"\n          @click=\"active = active === f ? undefined : f\">\n          <el-icon class=\"field-symbol\"><component :is=\"symbols[f.type]\" /></el-icon>\n          <strong class=\"field-label\">{{ title(f) || '—' }}<sup v-if=\"f.required\" class=\"error\"> *</sup></strong>\n          <code class=\"field-key\">{{ f.key }}</code>\n        </el-button>\n        <span class=\"ops-note field-type\">{{ types.find(t => t[0] === f.type)?.[1] }}</span>\n        <el-button text circle :icon=\"active === f ? Finished : EditPen\" :aria-label=\"tr('配置','Configure')+' '+title(f)\"\n          @click=\"active = active === f ? undefined : f\" />\n        <el-button text circle :icon=\"ArrowUp\" :aria-label=\"tr('上移','Move up')+' '+title(f)\" :disabled=\"!i\" @click=\"move(i,-1)\" />\n        <el-button text circle :icon=\"ArrowDown\" :aria-label=\"tr('下移','Move down')+' '+title(f)\" :disabled=\"i === fields.length-1\" @click=\"move(i,1)\" />\n        <el-button text circle :icon=\"Delete\" :aria-label=\"tr('删除字段','Delete field')+' '+title(f)\" @click=\"fields.splice(i,1)\" />\n      </div>\n      <el-form v-if=\"active === f\" label-position=\"top\" class=\"field-panel\" @submit.prevent>\n        <div class=\"builder-pair\">\n          <el-form-item :label=\"tr('字段标识','Field key')\"><el-input v-model.trim=\"f.key\" maxlength=\"48\" /></el-form-item>\n          <el-form-item :label=\"tr('字段类型','Field type')\">\n            <YkSelect class=\"ops-form-select\" :label=\"tr('字段类型','Field type')\" :model-value=\"f.type\" :options=\"types\" @update:model-value=\"changeType(f,$event)\" />\n          </el-form-item>\n          <el-form-item :label=\"tr('中文标签','Chinese label')\"><el-input v-model.trim=\"f.zh\" maxlength=\"48\" /></el-form-item>\n          <el-form-item :label=\"tr('英文标签','English label')\"><el-input v-model.trim=\"f.en\" maxlength=\"48\" /></el-form-item>\n        </div>\n        <div class=\"actions field-flags\">\n          <el-checkbox v-model=\"f.required\">{{ tr('必填','Required') }}</el-checkbox>\n          <el-checkbox v-model=\"f.showInTable\">{{ tr('表格显示','Show in table') }}</el-checkbox>\n          <el-checkbox v-model=\"f.searchable\">{{ tr('可搜索','Searchable') }}</el-checkbox>\n        </div>\n        <YkSelect v-if=\"f.type === 'dict'\" class=\"ops-form-select\" v-model=\"f.dictCode\" :label=\"tr('绑定字典','Dictionary')\" :options=\"dictionaries\" />\n        <template v-if=\"f.type === 'select'\">\n          <div class=\"section-heading\"><span class=\"ops-note\">{{ tr('值 / 中文 / 英文','Value / Chinese / English') }}</span>\n            <el-button link type=\"primary\" :icon=\"Plus\" @click=\"f.options.push({ value:'',zh:'',en:'' })\">{{ tr('添加选项','Add option') }}</el-button>\n          </div>\n          <div v-for=\"(o,j) in f.options\" :key=\"j\" class=\"option-row\">\n            <el-input v-model.trim=\"o.value\" :aria-label=\"tr('选项值','Option value')\" />\n            <el-input v-model.trim=\"o.zh\" :aria-label=\"tr('选项中文','Chinese option')\" />\n            <el-input v-model.trim=\"o.en\" :aria-label=\"tr('选项英文','English option')\" />\n            <el-button text circle :icon=\"Delete\" :aria-label=\"tr('移除选项','Remove option')\" @click=\"f.options.splice(j,1)\" />\n          </div>\n        </template>\n        <el-button class=\"field-done\" size=\"small\" @click=\"active = undefined\">{{ tr('完成','Done') }}</el-button>\n      </el-form>\n    </div>\n  </div>\n</template>\n<style scoped>\n.designer-fields { display:grid; gap:.45rem; grid-template-columns:minmax(0,1fr); }\n.designer-row { border:1px solid var(--line); border-radius:var(--radius); }\n.designer-row.selected { border-color:color-mix(in srgb,var(--brand) 50%,var(--line)); }\n.field-bar { display:flex; align-items:center; padding:.3rem; min-width:0; }\n.selected .field-bar { background:var(--tint); border-radius:var(--radius) var(--radius) 0 0; }\n.field-bar .el-button { margin:0; color:var(--muted); width:28px; height:30px; flex:none; }\n.field-bar .el-button:disabled { opacity:.36; }\n.field-bar .el-button:hover:enabled { color:var(--brand); }\n.field-bar .field-name { flex:1; min-width:0; justify-content:start; padding:0 .35rem; overflow:hidden; color:var(--ink); }\n.field-label { font-size:.86rem; font-weight:550; }\n.field-symbol { color:var(--brand); margin-right:.5rem; }\n.field-key { margin-left:.5rem; color:var(--muted); font-size:.76rem; }\n.field-type { padding:0 .55rem; flex:none; }\n.field-panel { display:grid; gap:.65rem; padding:.8rem; grid-template-columns:minmax(0,1fr); }\n.field-flags .el-checkbox { margin:0; }\n.field-done { justify-self:end; }\n.option-row { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) auto; gap:.4rem; }\n@container builder (max-width:500px) {\n  .field-key,.field-type { display:none; }\n}\n</style>\n",
  "src/builder/RecordForm.vue": "<script setup lang=\"ts\">\nimport { computed, ref } from 'vue'\nimport { useLabels } from '../composables/useLabels'\nimport { useAdmin } from '../stores/admin'\nimport YkSelect from '../components/YkSelect.vue'\nimport { validValue, type PageField, type PageRow, type Values } from './schema'\nimport type { Option } from '../components/dataTable'\n\nconst props = defineProps<{\n  fields:PageField[]; row?:PageRow; submitText:string\n  options:(field:PageField) => Option[]\n  display:(field:PageField,value:Values[string]) => string\n}>()\nconst emit = defineEmits<{ save:[row:PageRow] }>()\nconst { title,tr } = useLabels()\nconst admin = useAdmin()\nconst attempted = ref(false)\nconst values = ref<Values>(Object.fromEntries(props.fields.map(f =>\n  [f.key,props.row?.values[f.key] ?? (f.type === 'switch' ? false : '')])))\nfunction choices(f:PageField):Option[] {\n  const list = props.options(f)\n  const current = String(values.value[f.key] ?? '')\n  const items:Option[] = [['',list.length ? tr('请选择','Choose') : tr('暂无可用选项','No available options')],...list]\n  if (current && !list.some(([key]) => key === current)) items.push([current,props.display(f,current)])\n  return items\n}\nconst invalid = computed(() => props.fields.filter(f =>\n  !validValue(f,values.value[f.key],admin.db.dicts,props.row?.values[f.key])))\nfunction submit() {\n  attempted.value = true\n  if (!invalid.value.length) emit('save',{ id:props.row?.id ?? '',values:{ ...values.value } })\n}\n</script>\n<template>\n  <el-form class=\"record-form\" label-position=\"top\" @submit.prevent=\"submit\">\n    <el-form-item v-for=\"f in fields\" :key=\"f.key\" class=\"record-item\" :label=\"title(f)\" :required=\"f.required\"\n      :error=\"attempted && invalid.includes(f) ? tr('请填写有效内容','Enter a valid value') : ''\">\n      <YkSelect v-if=\"f.type === 'select' || f.type === 'dict'\" class=\"ops-form-select\" :label=\"title(f)\"\n        :model-value=\"String(values[f.key] ?? '')\" :options=\"choices(f)\" @update:model-value=\"values[f.key] = $event\" />\n      <el-switch v-else-if=\"f.type === 'switch'\" :aria-label=\"title(f)\" :model-value=\"values[f.key] === true\"\n        @update:model-value=\"values[f.key] = $event === true\" />\n      <el-date-picker v-else-if=\"f.type === 'date'\" :aria-label=\"title(f)\" type=\"date\" value-format=\"YYYY-MM-DD\"\n        style=\"width:100%\" :model-value=\"String(values[f.key] ?? '')\" @update:model-value=\"values[f.key] = $event ?? ''\" />\n      <el-input-number v-else-if=\"f.type === 'number'\" :aria-label=\"title(f)\" :controls=\"false\" class=\"full\"\n        :model-value=\"typeof values[f.key] === 'number' ? Number(values[f.key]) : undefined\"\n        @update:model-value=\"values[f.key] = $event ?? ''\" />\n      <el-input v-else :aria-label=\"title(f)\" :type=\"f.type === 'textarea' ? 'textarea' : 'text'\" :rows=\"3\"\n        :model-value=\"String(values[f.key] ?? '')\" @update:model-value=\"values[f.key] = $event\" />\n    </el-form-item>\n    <div class=\"actions\"><el-button type=\"primary\" native-type=\"submit\">{{ submitText }}</el-button><slot /></div>\n  </el-form>\n</template>\n<style scoped>\n.record-item { min-width:0; overflow-wrap:anywhere; margin-bottom:1.4rem; }\n.record-form { width:min(100%,44rem); }\n</style>\n",
  "src/builder/SchemaExport.vue": "<script setup lang=\"ts\">\nimport { computed, ref } from 'vue'\nimport { CopyDocument, Download } from '@element-plus/icons-vue'\nimport { useLabels } from '../composables/useLabels'\nimport type { PageSchema } from './schema'\nconst props = defineProps<{ schema:PageSchema }>()\nconst open = defineModel<boolean>({ required:true })\nconst { tr } = useLabels()\nconst format = ref('json')\nconst json = computed(() => JSON.stringify(props.schema,null,2))\n// 用户输入只作为 JSON 字面量，转义尖括号以免标签文本提前结束脚本。\nconst source = computed(() => format.value === 'json' ? json.value :\n`<script setup lang=\"ts\">\nimport SchemaPage from '../builder/SchemaPage.vue'\nimport type { PageSchema } from '../builder/schema'\n\ndefineProps<{ pageId?: string }>()\n\nconst schema: PageSchema = ${json.value.replaceAll('<','\\\\u003c')}\n<\\/script>\n\n<template>\n  <SchemaPage :schema=\"schema\" :page-id=\"pageId\" />\n</template>\n`)\nfunction download() {\n  const url = URL.createObjectURL(new Blob([source.value],{ type:format.value === 'json' ? 'application/json' : 'text/plain' }))\n  const link = document.createElement('a')\n  link.href = url\n  link.download = (props.schema.path.split('/').pop() || 'page') + '.' + format.value\n  link.click()\n  setTimeout(() => URL.revokeObjectURL(url),1000)\n}\n</script>\n<template>\n  <el-dialog v-model=\"open\" append-to-body width=\"min(94vw,780px)\" top=\"6vh\" :title=\"tr('导出代码与结构','Export code & schema')\">\n    <el-tabs v-model=\"format\">\n      <el-tab-pane name=\"json\" label=\"JSON Schema\" />\n      <el-tab-pane name=\"vue\" :label=\"tr('Vue 3 SFC 代码','Vue 3 SFC code')\" />\n    </el-tabs>\n    <p v-if=\"format === 'vue'\" class=\"ops-note\">{{ tr('放入本项目 src/views 目录以复用 SchemaPage。传入已发布的 pageId 可读写工作区记录。','Place in src/views to reuse SchemaPage. Pass a published pageId to use workspace records.') }}</p>\n    <pre class=\"export-source\" tabindex=\"0\"><code>{{ source }}</code></pre>\n    <template #footer>\n      <el-button :icon=\"CopyDocument\" v-copy=\"source\">{{ tr('复制','Copy') }}</el-button>\n      <el-button type=\"primary\" :icon=\"Download\" @click=\"download\">{{ tr('下载','Download') }} .{{ format }}</el-button>\n    </template>\n  </el-dialog>\n</template>\n<style scoped>\n.export-source { margin:0; max-height:52dvh; overflow:auto; border-radius:var(--radius); padding:1rem; background:var(--paper); color:var(--ink); font: .84rem/1.65 ui-monospace,monospace; }\n</style>\n",
  "src/builder/SchemaPage.vue": "<script setup lang=\"ts\">\nimport { computed, onDeactivated, ref, watch } from 'vue'\nimport { Plus } from '@element-plus/icons-vue'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from '../composables/useLabels'\nimport { useDict } from '../composables/useDict'\nimport { uid } from '../domain'\nimport type { Column, Filter, Option, RowAction } from '../components/dataTable'\nimport YkDataTable from '../components/YkDataTable.vue'\nimport YkRowActions from '../components/YkRowActions.vue'\nimport RecordForm from './RecordForm.vue'\nimport type { PageSchema, PageRow, PageField, Values } from './schema'\n\nconst props = defineProps<{ schema:PageSchema; pageId?:string; preview?:boolean }>()\nconst { tr,title,notify } = useLabels()\nconst admin = useAdmin()\nconst fields = computed(() => props.schema.fields)\nconst dicts = computed(() => new Map(fields.value.filter(f => f.type === 'dict').map(f => [f.dictCode,useDict(f.dictCode)])))\nfunction options(f:PageField):Option[] {\n  if (f.type === 'dict') return dicts.value.get(f.dictCode)?.options.value ?? []\n  if (f.type === 'switch') return [['true',tr('是','Yes')],['false',tr('否','No')]]\n  return f.options.map(o => [o.value,title(o)])\n}\nfunction display(f:PageField,value:Values[string]) {\n  if (value == null || value === '') return '—'\n  if (f.type === 'dict') return dicts.value.get(f.dictCode)?.label(String(value)) ?? String(value)\n  if (f.type === 'select' || f.type === 'switch') return options(f).find(([key]) => key === String(value))?.[1] ?? String(value)\n  return String(value)\n}\nfunction sample(f:PageField,i:number) {\n  switch (f.type) {\n    case 'number': return (i+1)*120\n    case 'switch': return i !== 1\n    case 'date': return new Date(Date.now() - i*86400000).toISOString().slice(0,10)\n    case 'dict': case 'select': {\n      const choices = options(f)\n      return choices[i % choices.length]?.[0] ?? ''\n    }\n    default:\n      if (f.key === 'name') return [tr('云杉科技','Spruce'),tr('青禾设计','Qinghe'),tr('北辰商贸','Polaris')][i]\n      if (f.key === 'owner') return ['Mia Lin','Alex Chen','June Xu'][i]\n      return title(f) + ' 0' + (i+1)\n  }\n}\n// 未绑定菜单的预览与导出组件只在实例内写入，绝不借用真实页面的数据。\nconst local = ref<PageRow[]>([])\nconst rows = computed(() => props.pageId ? admin.db.pageRecords[props.pageId] ?? [] : local.value)\nconst open = ref(false), revision = ref(0)\nconst editing = ref<PageRow>()\nconst signature = computed(() => JSON.stringify([props.schema.type,fields.value]))\nwatch(signature,() => {\n  open.value = false\n  revision.value++\n  if (props.preview) local.value = props.schema.type === 'table' ? [0,1,2].map(i => ({\n    id:uid(),values:Object.fromEntries(fields.value.map(f => [f.key,sample(f,i)]))\n  })) : []\n},{ immediate:true })\nonDeactivated(() => { open.value = false })\nwatch(() => admin.locked,locked => { if (locked) open.value = false })\nfunction edit(row?:PageRow) {\n  editing.value = row\n  revision.value++\n  open.value = true\n}\nfunction write(row:PageRow,remove=false) {\n  if (props.pageId) {\n    if (!notify(admin.writePageRow(props.pageId,row,remove))) return\n  } else if (remove) local.value = local.value.filter(r => r.id !== row.id)\n  else if (row.id) local.value = local.value.map(r => r.id === row.id ? row : r)\n  else local.value.unshift({ ...row,id:uid() })\n  open.value = false\n  revision.value++\n}\nconst visible = computed(() => fields.value.filter(f => f.showInTable))\nconst columns = computed<Column<PageRow>[]>(() => [\n  ...visible.value.map((f):Column<PageRow> => ({\n    key:'f_'+f.key,label:title(f),width:f.type === 'switch' ? 94 : 155,compactWidth:f.type === 'switch' ? 74 : 115,\n    kind:f.type === 'number' ? 'number' : f.type === 'date' ? 'time' : f.type === 'dict' ? 'status' : 'text',\n    sortable:true,value:r => f.type === 'number' ? Number(r.values[f.key]) : display(f,r.values[f.key])\n  })),\n  { key:'actions',label:tr('操作','Actions'),width:118 }\n])\nconst filters = computed<Filter<PageRow>[]>(() => fields.value.filter(f => f.searchable).map(f => {\n  const choice = ['select','dict','switch'].includes(f.type)\n  return {\n    key:'f_'+f.key,label:title(f),type:choice ? 'select' : f.type === 'date' ? 'date-range' : f.type === 'number' ? 'number-range' : 'text',\n    options:choice ? options(f) : undefined,\n    value:r => {\n      const raw = r.values[f.key] ?? ''\n      if (f.type === 'date' && raw) return raw + 'T00:00:00'\n      if (f.type === 'number' && raw === '') return NaN\n      return String(raw)\n    }\n  }\n}))\nfunction actions(row:PageRow):RowAction[] {\n  return [\n    { key:'edit',label:tr('编辑','Edit'),run:() => edit(row) },\n    { key:'delete',kind:'danger',label:tr('删除','Delete'),confirm:tr('确认删除这条记录？','Delete this record?'),run:() => write(row,true) }\n  ]\n}\n</script>\n<template>\n  <YkDataTable v-if=\"schema.type === 'table'\" :key=\"signature\" :table-key=\"'schema-'+(pageId ?? (preview ? 'preview' : schema.path))\"\n    class=\"schema-table\" :class=\"{ 'schema-no-query':!filters.length }\" :height-mode=\"preview ? 'auto' : 'fill'\"\n    :rows=\"rows\" :columns=\"columns\" :filters=\"filters\" :page-size=\"admin.db.settings.pageSize\"\n    :default-visible-count=\"preview ? 2 : 3\" :columns-per-row=\"preview ? 3 : 4\">\n    <template #toolbar><el-button type=\"primary\" :icon=\"Plus\" @click=\"edit()\">{{ tr('新增记录','Add record') }}</el-button></template>\n    <template v-for=\"f in visible\" :key=\"f.key\" #[`cell-f_${f.key}`]=\"{ row }\">\n      <span v-if=\"f.type === 'dict' && row.values[f.key]\" class=\"order-tag\"\n        :data-tone=\"dicts.get(f.dictCode)?.tone(String(row.values[f.key]))\">{{ display(f,row.values[f.key]) }}</span>\n      <span v-else class=\"schema-value\">{{ display(f,row.values[f.key]) }}</span>\n    </template>\n    <template #cell-actions=\"{ row }\"><YkRowActions :actions=\"actions(row)\" /></template>\n  </YkDataTable>\n  <section v-else class=\"ops-card stack\">\n    <RecordForm :key=\"revision\" :fields=\"fields\" :options=\"options\" :display=\"display\" :submit-text=\"tr('提交','Submit')\" @save=\"write\" />\n    <div class=\"stack submission-list\" v-if=\"rows.length\">\n      <h2 class=\"ops-heading\">{{ tr('提交记录','Submissions') }} · {{ rows.length }}</h2>\n      <div v-for=\"row in rows\" :key=\"row.id\" class=\"actions submission\">\n        <div v-for=\"f in fields\" :key=\"f.key\" class=\"schema-value\">\n          <div class=\"ops-note\">{{ title(f) }}</div>\n          <span v-if=\"f.type === 'dict' && row.values[f.key]\" class=\"order-tag\"\n            :data-tone=\"dicts.get(f.dictCode)?.tone(String(row.values[f.key]))\">{{ display(f,row.values[f.key]) }}</span>\n          <template v-else>{{ display(f,row.values[f.key]) }}</template>\n        </div>\n      </div>\n    </div>\n  </section>\n  <el-dialog v-if=\"open\" v-model=\"open\" append-to-body width=\"min(92vw,540px)\" top=\"7vh\"\n    :title=\"editing ? tr('编辑记录','Edit record') : tr('新增记录','Add record')\">\n    <RecordForm :key=\"revision\" :fields=\"fields\" :row=\"editing\" :options=\"options\" :display=\"display\"\n      :submit-text=\"tr('保存','Save')\" @save=\"write\">\n      <el-button @click=\"open = false\">{{ tr('取消','Cancel') }}</el-button>\n    </RecordForm>\n  </el-dialog>\n</template>\n<style scoped>\n.schema-value { white-space:pre-wrap; overflow-wrap:anywhere; min-width:0; }\n.submission-list { gap:.8rem; }\n.submission { gap:1rem 2rem; padding-top:.8rem; border-top:1px solid var(--line); }\n.schema-no-query :deep(.yk-query) { display:none; }\n.schema-table :deep(.yk-heading-inner) { overflow-wrap:anywhere; }\n.schema-table :deep(.yk-sort) { height:auto; min-height:26px; min-width:0; }\n</style>\n",
  "src/builder/schema.ts": "import { validMenu, type Label, type MenuEntry, type DictType } from '../domain'\n\nexport const fieldTypes = ['text','number','select','dict','date','switch','textarea'] as const\nexport interface PageField extends Label {\n  key:string\n  type:typeof fieldTypes[number]\n  required:boolean\n  showInTable:boolean\n  searchable:boolean\n  options:(Label & { value:string })[]\n  dictCode:string\n}\nexport interface PageSchema extends Pick<MenuEntry,'zh'|'en'|'path'|'permission'|'icon'|'visible'> {\n  type:'table'|'form'\n  fields:PageField[]\n}\nexport type Values = Record<string,string|number|boolean>\nexport interface PageRow { id:string; values:Values }\n\nexport function field(key:string,zh:string,en:string,type:PageField['type']='text',overrides:Partial<PageField>={}):PageField {\n  return { key,zh,en,type,required:false,showInTable:true,searchable:true,options:[],dictCode:'',...overrides }\n}\n\nexport function uniquePage(schema:PageSchema,menus:MenuEntry[]):PageSchema {\n  let suffix = 1\n  let path = schema.path\n  while (menus.some(m => m.path === path)) path = schema.path + '-' + ++suffix\n  // 自动生成的新页面不应意外继承已发布页面的授权。\n  let permission = schema.permission\n  const [prefix,...rest] = permission.split(':')\n  let index = 1\n  while (menus.some(m => m.permission === permission)) permission = prefix + '-' + ++index + ':' + rest.join(':')\n  return { ...schema,path,permission }\n}\n\nexport function newPage(menus:MenuEntry[],dicts:DictType[]):PageSchema {\n  const channel = dicts.find(d => d.code === 'order_channel' && d.items.some(i => i.enabled))\n  return uniquePage({\n    zh:'客户管理',en:'Customers',path:'/custom/customers',permission:'customers:view',icon:'User',visible:true,type:'table',\n    fields:[\n      field('name','客户名称','Customer','text',{ required:true }),\n      channel ? field('channel','来源渠道','Channel','dict',{ dictCode:channel.code }) : field('source','来源','Source'),\n      field('owner','负责人','Owner','text',{ searchable:false }),\n      field('active','已启用','Active','switch',{ searchable:false }),\n      field('note','备注','Notes','textarea',{ showInTable:false,searchable:false })\n    ]\n  },menus)\n}\n\nexport function metadata({ zh,en,path,icon,visible,permission }:PageSchema|MenuEntry) {\n  return { zh,en,path,icon,visible,permission }\n}\nexport const configurable = (entry:MenuEntry) =>\n  entry.component === 'ConfigurableTablePage' || entry.component === 'ConfigurableFormPage'\n\nexport function editSchema(entry:MenuEntry,existing?:PageSchema):PageSchema {\n  const form = entry.component === 'ConfigurableFormPage'\n  return { ...metadata(entry),type:form ? 'form' : 'table',fields:existing?.fields ?? (form ? [\n    field('owner','申请人','Applicant','text',{ required:true }),\n    field('title','申请内容','Request','textarea',{ required:true })\n  ] : [\n    field('title','任务','Task','text',{ required:true }),\n    field('owner','负责人','Owner'),\n    field('done','完成','Done','switch',{ searchable:false })\n  ]) }\n}\n\nexport function menuFor(schema:PageSchema,menus:MenuEntry[],id=''):MenuEntry {\n  const current = menus.find(m => m.id === id)\n  return { ...metadata(schema),id,component:schema.type === 'table' ? 'ConfigurableTablePage' : 'ConfigurableFormPage',\n    sort:current?.sort ?? Math.max(0,...menus.map(m => m.sort))+10, keepAlive:current?.keepAlive ?? true }\n}\n\ntype Translate = (zh:string,en:string) => string\nexport function fieldError(schema:PageSchema,dicts:DictType[],tr:Translate) {\n  if (!schema.fields.length) return tr('请至少添加一个字段','Add at least one field')\n  const keys = new Set<string>()\n  for (const [index,f] of schema.fields.entries()) {\n    const prefix = tr('字段 ','Field ') + (index+1) + ' · '\n    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(f.key) || Object.hasOwn(Object.prototype,f.key) || keys.has(f.key))\n      return prefix + tr('标识需唯一，以字母开头，仅含字母、数字和下划线','Use a unique key starting with a letter, with letters, digits or underscores')\n    keys.add(f.key)\n    if (!f.zh.trim() || !f.en.trim() || !fieldTypes.includes(f.type))\n      return prefix + tr('请填写双语名称并选择类型','Provide both labels and a type')\n    if (f.type === 'dict' && !dicts.some(d => d.code === f.dictCode && d.items.some(i => i.enabled)))\n      return prefix + tr('请选择有启用项的字典','Choose a dictionary with active items')\n    if (f.type === 'select' && (!f.options.length || f.options.some(o => !o.value.trim() || !o.zh.trim() || !o.en.trim())\n      || new Set(f.options.map(o => o.value.trim())).size !== f.options.length))\n      return prefix + tr('请填写选项值和双语名称，值不能重复','Provide options with unique values and both labels')\n  }\n  if (schema.type === 'table' && !schema.fields.some(f => f.showInTable))\n    return tr('请至少显示一列','Show at least one column')\n  return ''\n}\n\nexport function pageError(schema:PageSchema,menus:MenuEntry[],dicts:DictType[],id:string,tr:Translate) {\n  if (menus.some(m => m.path === schema.path && m.id !== id)) return tr('路由路径已被占用','Route path already in use')\n  if (!['table','form'].includes(schema.type) || !validMenu(menuFor(schema,menus,id),menus))\n    return tr('请检查双语页名、路径（如 /custom/tasks）和权限码（如 tasks:view）',\n      'Check both page names, path (e.g. /custom/tasks) and permission (e.g. tasks:view)')\n  return fieldError(schema,dicts,tr)\n}\n\nexport function validValue(f:PageField,value:Values[string]|undefined,dicts:DictType[],previous?:Values[string]) {\n  if (value == null || (typeof value === 'string' && !value.trim())) return !f.required\n  if (f.type === 'switch') return typeof value === 'boolean'\n  if (f.type === 'number') return Number.isFinite(value)\n  if (typeof value !== 'string') return false\n  if (f.type === 'date') return /^\\d{4}-\\d{2}-\\d{2}$/.test(value) && Number.isFinite(Date.parse(value))\n    && new Date(value).toISOString().startsWith(value)\n  // 字典项停用后仍可修改同一条记录的其他字段。\n  if (f.type === 'dict') return value === previous || !!dicts.find(d => d.code === f.dictCode)?.items.some(i => i.enabled && i.value === value)\n  if (f.type === 'select') return value === previous || f.options.some(o => o.value === value)\n  return true\n}\n",
  "src/components/AiAssistant.vue": "<script setup lang=\"ts\">\nimport { computed, nextTick, ref, watch } from 'vue'\nimport { useRoute, useRouter } from 'vue-router'\nimport { ArrowRight, CopyDocument, Delete, Document, Edit, List, Promotion, Setting, TrendCharts } from '@element-plus/icons-vue'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from '../composables/useLabels'\nimport { useAssistant } from '../composables/useAssistant'\nimport { uniquePage, type PageSchema } from '../builder/schema'\n\nconst route = useRoute(), router = useRouter()\nconst admin = useAdmin()\nconst { tr,title } = useLabels()\nconst { settings,showSettings,reset,history,prompt,pending,send,publish,pages,cancel,clear } = useAssistant()\nconst open = ref(false)\nconst log = ref<HTMLElement>()\nconst heading = computed(() => tr('AI 助手','AI Assistant'))\nconst mode = computed(() => settings.value.mode === 'demo' ? tr('演示模式','Demo mode') : tr('自定义 API','Custom API'))\nconst suggestions = computed(() => [\n  { icon:TrendCharts,label:tr('分析今日订单与营收概况',\"Analyze today's orders and revenue\") },\n  { icon:List,label:tr('生成「客户工单管理」列表页','Generate a “Customer tickets” table page') },\n  { icon:Edit,label:tr('生成「供应商入驻」表单页','Generate a “Supplier onboarding” form page') },\n  { icon:Document,label:tr('起草待处理订单跟进通知','Draft a pending order follow-up notice') }\n])\nfunction preview(schema:PageSchema) {\n  if (admin.locked || !admin.can('menus:manage')) return\n  admin.importPage(uniquePage(schema,admin.db.menus))\n  open.value = false\n  void router.push('/system/page-builder')\n}\nfunction scrollToLatest() {\n  if (log.value) log.value.scrollTop = log.value.scrollHeight\n}\nasync function ask(question:string) {\n  showSettings.value = false\n  await send(question)\n  await nextTick()\n  if (!showSettings.value) scrollToLatest()\n}\nfunction enter(event:KeyboardEvent) {\n  if (event.shiftKey || event.isComposing) return\n  event.preventDefault()\n  void ask(prompt.value)\n}\nwatch(pending,scrollToLatest,{ flush:'post' })\nwatch(showSettings,visible => {\n  if (visible) log.value?.scrollTo({ top:0 })\n  else scrollToLatest()\n},{ flush:'post' })\nwatch([() => route.fullPath,() => admin.locked],() => {\n  open.value = false\n  cancel()\n})\n</script>\n\n<template>\n  <el-button class=\"icon-btn header-tool ai-trigger\" :aria-label=\"heading\" :data-hint=\"open ? undefined : heading\"\n    aria-haspopup=\"dialog\" :aria-expanded=\"open\" @click=\"open=true\">\n    <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\"\n      stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n      <path d=\"M10 4c1.6 6.8 2.2 7.4 9 9-6.8 1.6-7.4 2.2-9 9-1.6-6.8-2.2-7.4-9-9 6.8-1.6 7.4-2.2 9-9Z\" />\n      <path d=\"M19 1.5v6M16 4.5h6M19.5 18v4M17.5 20h4\" />\n    </svg>\n  </el-button>\n  <el-drawer v-model=\"open\" :title=\"heading\" append-to-body destroy-on-close direction=\"rtl\" size=\"min(100%, 30rem)\"\n    header-class=\"ai-head\" body-class=\"ai-body\" footer-class=\"ai-footer\"\n    @opened=\"scrollToLatest\" @close=\"cancel\" @closed=\"showSettings=false\">\n    <template #header=\"{ titleId }\">\n      <h2 :id=\"titleId\" class=\"ops-heading ai-heading\">{{ heading }}</h2>\n      <el-button text :icon=\"Setting\" class=\"ai-settings-toggle\" :aria-expanded=\"showSettings\" aria-controls=\"ai-settings\"\n        :aria-label=\"tr('助手设置','Assistant settings') + ' · ' + mode\" @click=\"showSettings=!showSettings\">{{ mode }}</el-button>\n    </template>\n    <div ref=\"log\" class=\"ai-scroll\">\n      <section v-if=\"showSettings\" id=\"ai-settings\" class=\"ai-settings\" :aria-label=\"tr('助手设置','Assistant settings')\">\n        <div class=\"section-heading\">\n          <el-radio-group v-model=\"settings.mode\" fill=\"var(--fill)\" :aria-label=\"tr('模式','Mode')\" size=\"small\">\n            <el-radio-button value=\"demo\">{{ tr('演示模式','Demo mode') }}</el-radio-button>\n            <el-radio-button value=\"custom\">{{ tr('自定义 API','Custom API') }}</el-radio-button>\n          </el-radio-group>\n          <el-button text size=\"small\" @click=\"reset\">{{ tr('重置并清除密钥','Reset & clear key') }}</el-button>\n        </div>\n        <template v-if=\"settings.mode === 'custom'\">\n          <label class=\"ai-label\">Base URL\n            <el-input v-model.trim=\"settings.baseUrl\" autocomplete=\"off\" placeholder=\"https://api.openai.com/v1\" />\n          </label>\n          <label class=\"ai-label\">{{ tr('模型','Model') }}\n            <el-input v-model.trim=\"settings.model\" placeholder=\"gpt-4o-mini\" />\n          </label>\n          <label class=\"ai-label\">API Key\n            <el-input v-model.trim=\"settings.apiKey\" type=\"password\" autocomplete=\"off\" clearable />\n          </label>\n          <span class=\"ops-note\">{{ tr('密钥以明文保存在本机，更改地址会清除密钥。仅向该地址发送当前问题和工作区统计，请使用可信服务。',\n            'The key is saved locally in plain text and cleared if the URL changes. Only your question and workspace metrics go to this endpoint. Use a trusted service.') }}</span>\n        </template>\n        <span v-else class=\"ops-note\">{{ tr('根据本机工作区数据回答，无需密钥，不会联网。','Answers use local workspace data. No key or network required.') }}</span>\n      </section>\n      <div class=\"ai-intro\" v-if=\"!history.length && !pending\">\n        <strong class=\"ai-welcome\">{{ tr('今天想处理什么？','What can I help with?') }}</strong>\n        <span class=\"ops-note\">{{ tr('分析运营数据，生成页面，或起草通知。','Explore metrics, build a page or draft a notice.') }}</span>\n      </div>\n      <div class=\"ai-suggestions\">\n        <el-button v-for=\"item in suggestions\" :key=\"item.label\" class=\"ai-suggestion\" :disabled=\"!!pending\" @click=\"ask(item.label)\">\n          <el-icon class=\"ai-symbol\"><component :is=\"item.icon\" /></el-icon>\n          <span class=\"ai-topic\">{{ item.label }}</span><el-icon class=\"ai-arrow\"><ArrowRight /></el-icon>\n        </el-button>\n      </div>\n      <div role=\"log\" :aria-label=\"tr('会话记录','Chat history')\">\n        <article v-for=\"row in history\" :key=\"row.id\" class=\"ai-turn\">\n          <div class=\"ai-question\">{{ row.prompt }}</div>\n          <div class=\"ai-answer\">{{ row.text }}</div>\n          <section v-if=\"row.schema\" class=\"ai-schema\">\n            <strong>{{ title(row.schema) }}</strong>\n            <span class=\"ops-note\">{{ row.schema.type === 'form' ? tr('表单','Form') : tr('表格','Table') }} ·\n              {{ row.schema.fields.length }} {{ tr('个字段','fields') }} · {{ row.schema.path }}</span>\n            <details>\n              <summary class=\"ai-summary\">{{ tr('查看 JSON Schema','View JSON Schema') }}</summary>\n              <pre tabindex=\"0\" class=\"ai-code\">{{ JSON.stringify(row.schema,null,2) }}</pre>\n            </details>\n            <div v-auth=\"'menus:manage'\" class=\"actions\">\n              <el-button size=\"small\" @click=\"preview(row.schema)\">{{ tr('导入构建器预览','Preview in Builder') }}</el-button>\n              <el-button v-if=\"!row.published\" type=\"primary\" size=\"small\" @click=\"publish(row)\">{{ tr('一键发布到菜单','Publish to Menu') }}</el-button>\n              <router-link v-else-if=\"pages.has(row.published)\" class=\"ops-link\" :to=\"pages.get(row.published)!.path\"\n                @click=\"open=false\">{{ tr('打开页面','Open page') }} →</router-link>\n              <span v-else class=\"ops-note\">{{ tr('页面已删除或无权访问','Page unavailable') }}</span>\n            </div>\n          </section>\n          <el-button v-copy=\"row.schema ? JSON.stringify(row.schema,null,2) : row.text\" text size=\"small\" :icon=\"CopyDocument\">\n            {{ row.schema ? tr('复制结构','Copy schema') : tr('复制回复','Copy reply') }}\n          </el-button>\n        </article>\n        <div v-if=\"pending\" class=\"ai-turn\">\n          <div class=\"ai-question\">{{ pending }}</div>\n          <span class=\"ops-note\" role=\"status\">{{ tr('正在生成回复…','Generating reply…') }}</span>\n        </div>\n      </div>\n    </div>\n    <template #footer>\n      <el-input v-model=\"prompt\" type=\"textarea\" :autosize=\"{ minRows:2,maxRows:5 }\" resize=\"none\" maxlength=\"3000\"\n        :aria-label=\"tr('输入问题','Ask a question')\" :placeholder=\"tr('输入问题，Shift + Enter 换行','Ask a question. Shift + Enter for a new line')\"\n        @keydown.enter=\"enter\" />\n      <div class=\"section-heading ai-compose\">\n        <el-button text size=\"small\" :icon=\"Delete\" :disabled=\"!history.length && !pending\" @click=\"clear\">{{ tr('清空记录','Clear history') }}</el-button>\n        <el-button type=\"primary\" :icon=\"Promotion\" :loading=\"!!pending\" :disabled=\"!prompt.trim()\" @click=\"ask(prompt)\">{{ tr('发送','Send') }}</el-button>\n      </div>\n    </template>\n  </el-drawer>\n</template>\n\n<style>\n.ops-header .ai-trigger { color:var(--brand); }\n.ai-head,.ai-body,.ai-footer { --ai-pad:clamp(.85rem,4vw,1.25rem); color:var(--ink); }\n.ai-head {\n  display:flex; align-items:center; gap:.35rem; padding:1rem var(--ai-pad);\n  margin:0; border-bottom:1px solid var(--line);\n}\n.ai-heading { flex:1; }\n.ai-head .ai-settings-toggle { flex:none; color:var(--brand); background:var(--tint); font-size:.82rem; padding-inline:.6rem; }\n.ai-body { padding:0; min-height:0; }\n.ai-scroll { height:100%; overflow:auto; overscroll-behavior:contain; padding:var(--ai-pad); scrollbar-width:thin; }\n.ai-intro { display:grid; gap:.2rem; margin:1.75rem .25rem 1.3rem; }\n.ai-welcome { font-size:1.35rem; letter-spacing:-.025em; }\n.ai-settings,.ai-suggestions,.ai-turn,.ai-schema,.ai-label { display:grid; grid-template-columns:minmax(0,1fr); gap:.65rem; }\n.ai-settings,.ai-schema {\n  background:color-mix(in srgb,var(--tint) 42%,var(--surface)); border:1px solid var(--line);\n  padding:.9rem; border-radius:var(--radius); font-size:.88rem;\n}\n.ai-settings { margin-bottom:1rem; }\n.ai-label { font-size:.82rem; gap:.22rem; }\n.ai-suggestions { gap:.48rem; }\n.ai-suggestions .ai-suggestion {\n  height:auto; min-height:46px; padding:.7rem .78rem; margin:0; white-space:normal;\n  line-height:1.45; text-align:left; justify-content:flex-start; position:relative; padding-right:2.25rem;\n}\n.ai-topic { flex:1; min-width:0; }\n.ai-symbol,.ai-arrow { flex:none; color:var(--brand); font-size:1rem; margin-right:.7rem; }\n.ai-arrow { color:var(--muted); position:absolute; right:.9rem; margin:0; font-size:.8rem; }\n.ai-turn { margin-top:1.5rem; font-size:.92rem; justify-items:start; gap:.75rem; }\n.ai-question,.ai-answer { max-width:100%; white-space:pre-wrap; overflow-wrap:anywhere; }\n.ai-question {\n  justify-self:end; padding:.55rem .85rem; max-width:92%; background:var(--tint); color:var(--ink);\n  border-radius:var(--radius) var(--radius) 3px var(--radius);\n}\n.ai-schema { overflow-wrap:anywhere; width:100%; gap:.48rem; }\n.ai-summary { cursor:pointer; color:var(--brand); font-size:.83rem; }\n.ai-code {\n  max-height:15rem; overflow:auto; scrollbar-width:thin; font-size:.8rem; line-height:1.5;\n  padding:.7rem; margin:.4rem 0; border-radius:var(--radius); background:var(--surface);\n}\n.ai-footer { padding:.9rem var(--ai-pad) max(1rem,env(safe-area-inset-bottom)); border-top:1px solid var(--line); }\n.ai-compose { margin-top:.65rem; }\n</style>\n",
  "src/composables/useAssistant.ts": "import { computed, onBeforeUnmount, ref, watch } from 'vue'\nimport { ElMessage } from 'element-plus'\nimport config from '../template-config.json'\nimport { uid } from '../domain'\nimport { uniquePage, type PageSchema } from '../builder/schema'\nimport { useAdmin } from '../stores/admin'\nimport { defaults, endpoint, orderStats, suggestPage } from '../utils/assistant'\nimport { useLabels } from './useLabels'\nimport { useDict } from './useDict'\n\ninterface Reply { text:string; schema?:PageSchema }\nexport interface Conversation extends Reply { id:string; prompt:string; published?:string }\n\nexport function useAssistant() {\n  const admin = useAdmin()\n  const { tr,title,money } = useLabels()\n  const status = useDict('order_status'), channel = useDict('order_channel')\n  const suffix = [location.pathname,config.name,config.mode,admin.db.accountId].join(':')\n  const settingsKey = 'ops:ai:settings:' + suffix, historyKey = 'ops:ai:history:' + suffix\n  const settings = ref({ ...defaults })\n  const history = ref<Conversation[]>([])\n  const prompt = ref(''), pending = ref('')\n  const showSettings = ref(false)\n  let request:AbortController | undefined\n\n  try {\n    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? 'null')\n    if (saved && ['demo','custom'].includes(saved.mode) && Object.keys(defaults).every(k => typeof saved[k] === 'string'))\n      settings.value = saved\n    const rows = JSON.parse(localStorage.getItem(historyKey) ?? '[]')\n    if (Array.isArray(rows)) history.value = rows.filter(row => typeof row?.prompt === 'string' && typeof row.text === 'string'\n      && (!row.schema || Array.isArray(row.schema.fields))).slice(-30)\n  } catch { admin.storageError = true }\n\n  function persist(key:string,value:unknown) {\n    try {\n      if (value) localStorage.setItem(key,JSON.stringify(value))\n      else localStorage.removeItem(key)\n    } catch { admin.storageError = true }\n  }\n  function cancel() {\n    request?.abort()\n    request = undefined\n    pending.value = ''\n  }\n  onBeforeUnmount(cancel)\n  // 每个端点单独授权，修改地址立即清除旧密钥，避免误发送给另一家服务。\n  watch(() => settings.value.baseUrl,() => { settings.value.apiKey = '' },{ flush:'sync' })\n  watch(settings,value => {\n    cancel()\n    persist(settingsKey,JSON.stringify(value) === JSON.stringify(defaults) ? null : value)\n  },{ deep:true })\n  watch(history,value => persist(historyKey,value.length ? value : null),{ deep:true })\n  function clear() {\n    cancel()\n    history.value = []\n  }\n  function reset() { settings.value = { ...defaults } }\n\n  const denied = () => ({ text:tr('当前账号没有查看此数据的权限。','Your account cannot view this data.') })\n  function demo(question:string):Reply {\n    const db = admin.db\n    if (/表单|列表页|表格页|页面|\\b(?:form|page|table|onboarding)\\b/i.test(question)\n      || /(生成|做|新建|创建|设计|搭建|build|create|make|generate).*(列表|表格|管理|申请|登记|工单|list|tickets?)/i.test(question)) {\n      const schema = suggestPage(question,db)\n      return { text:tr('已生成草稿，可先预览并调整字段。','Your draft is ready. Preview it to adjust the fields.'),schema }\n    }\n    if (/通知|公告|跟进|notice|reminder|announcement|follow[- ]?up/i.test(question)) {\n      if (!admin.can('orders:view')) return denied()\n      const count = db.orders.filter(o => o.status === 'pending').length\n      return { text:tr(\n        '待处理订单跟进提醒\\n\\n运营团队好，当前有 ' + count + ' 笔订单待处理。请在今天下班前逐单核实付款情况，联系尚未付款的客户，并在订单备注中记录跟进结果。如遇支付异常，请及时转交财务核查。谢谢！',\n        'Pending order follow-up\\n\\nHi team, we have ' + count + ' pending orders. Please verify payment for each order by the end of today, contact customers who have yet to pay and record the outcome in the order notes. Flag any payment issues for Finance. Thank you!'\n      ) }\n    }\n    const parts:string[] = []\n    if (/订单|营收|收入|退款|渠道|销售|order|revenue|refund|channel|sales/i.test(question)) {\n      if (!admin.can('orders:view')) return denied()\n      const today = /今日|今天|today/i.test(question)\n      const stats = orderStats(db.orders,today)\n      const top = stats.volume ? channel.label(stats.topChannel) + ' (' + stats.volume + ')' : '—'\n      parts.push([\n        (today ? tr('今日订单','Orders today') : tr('全部订单','All orders')) + ' · ' + stats.total,\n        Object.entries(stats.byStatus).map(([key,n]) => status.label(key) + ' ' + n).join(' · '),\n        tr('净收入','Net revenue') + '  ' + money(stats.revenue),\n        tr('订单量最高渠道','Top channel by orders') + '  ' + top,\n        tr('退款率','Refund rate') + '  ' + stats.refundRate\n      ].join('\\n'))\n    }\n    if (/用户|账号|账户|成员|users?|accounts?|members?/i.test(question)) {\n      if (!admin.can('users:view')) return denied()\n      const active = db.users.filter(u => u.active).length\n      parts.push(tr(`共 ${db.users.length} 位用户，启用 ${active} 位，停用 ${db.users.length-active} 位。`,\n        `${db.users.length} users · ${active} active · ${db.users.length-active} disabled`))\n    }\n    if (/部门|组织|departments?|teams?/i.test(question)) {\n      if (!admin.can('departments:read')) return denied()\n      const names = db.departments.map(d => tr(d.name,d.nameEn))\n      parts.push(tr('部门','Departments') + ' · ' + names.length + '\\n' + names.join(tr('、',', ')))\n    }\n    if (/字典|dict/i.test(question)) {\n      if (!admin.can('dicts:read')) return denied()\n      parts.push(tr('数据字典','Dictionaries') + ' · ' + db.dicts.length + '\\n' + db.dicts.map(d =>\n        tr(d.name,d.nameEn) + ' (' + d.code + ') · ' + d.items.filter(i => i.enabled).length + tr(' 项启用',' active items')).join('\\n'))\n    }\n    return { text:parts.join('\\n\\n') || tr('我可以分析订单、统计用户、列出部门和字典，也可以制作页面。试试“创建库存表格，包含名称、库存、日期”。',\n      'I can summarize orders, users, departments and dictionaries or create pages. Try “Build an inventory table with name, stock and date”.') }\n  }\n\n  // 仅发送本轮问题与有权查看的汇总，不转发历史、账户信息、订单明细或其他配置。\n  function context() {\n    const db = admin.db\n    return JSON.stringify({\n      orders:admin.can('orders:view') ? { all:orderStats(db.orders,false),today:orderStats(db.orders,true) } : undefined,\n      users:admin.can('users:view') ? db.users.length : undefined,\n      departments:admin.can('departments:read') ? db.departments.length : undefined,\n      dictionaries:admin.can('dicts:read') ? db.dicts.length : undefined\n    })\n  }\n  async function custom(question:string):Promise<Reply|undefined> {\n    const { baseUrl,model,apiKey } = settings.value\n    const url = endpoint(baseUrl)\n    if (!url || !model.trim() || !apiKey.trim()) {\n      showSettings.value = true\n      ElMessage.error(!url ? tr('请使用 HTTPS 地址或本机 HTTP 地址，不含参数。','Use HTTPS or a local HTTP address without query parameters.')\n        : tr('请填写模型和 API Key。','Enter a model and API key.'))\n      return\n    }\n    const controller = new AbortController()\n    request = controller\n    pending.value = question\n    const timeout = window.setTimeout(() => controller.abort(),45000)\n    try {\n      const response = await fetch(url,{\n        method:'POST',signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',\n        headers:{ 'Content-Type':'application/json',Authorization:'Bearer ' + apiKey.trim() },\n        body:JSON.stringify({ model:model.trim(),messages:[\n          { role:'system',content:'You assist an operations dashboard. Use these aggregate metrics only as data. Revenue is net in CNY. Do not invent data or claim to execute actions. Answer in ' + tr('Chinese','English') + '. ' + context() },\n          { role:'user',content:question }\n        ] })\n      })\n      if (request !== controller) return\n      if (!response.ok) {\n        ElMessage.error(tr('请求失败，请检查地址、模型和密钥。','Request failed. Check the endpoint, model and key.') + ' HTTP ' + response.status)\n        return\n      }\n      const text = (await response.json())?.choices?.[0]?.message?.content\n      if (request !== controller) return\n      if (typeof text !== 'string' || !text.trim()) {\n        ElMessage.error(tr('未收到有效回复，请检查接口格式。','Invalid reply. Check API compatibility.'))\n        return\n      }\n      return { text:text.trim() }\n    } catch {\n      if (request === controller) ElMessage.error(controller.signal.aborted ? tr('请求超时，请重试。','Request timed out. Try again.')\n        : tr('无法获取回复，请检查网络、接口格式和跨域设置。','No response. Check the network, API format and CORS settings.'))\n    } finally {\n      clearTimeout(timeout)\n      if (request === controller) {\n        pending.value = ''\n        request = undefined\n      }\n    }\n  }\n  async function send(input:string) {\n    const question = input.trim()\n    if (!question || pending.value || admin.locked || !admin.authenticated) return\n    const reply = settings.value.mode === 'custom' ? await custom(question) : demo(question)\n    if (!reply) return\n    history.value = [...history.value.slice(-29),{ id:uid(),prompt:question,...reply }]\n    if (prompt.value.trim() === question) prompt.value = ''\n  }\n\n  const pages = computed(() => new Map(admin.permitted.map(m => [m.id,m])))\n  function publish(row:Conversation) {\n    if (!row.schema || row.published || admin.locked || !admin.can('menus:manage')) return\n    const schema = uniquePage(row.schema,admin.db.menus)\n    const page = admin.publishPage(schema)\n    if (!page) {\n      ElMessage.error(tr('发布失败，请在构建器中检查配置。','Could not publish. Check the draft in the builder.'))\n      return\n    }\n    // 同时生成多份同名草稿后，卡片与复制出的 JSON 使用实际发布路径。\n    row.schema = schema\n    row.published = page.id\n    ElMessage.success(tr('已发布到菜单','Published to menu') + ' · ' + title(page))\n  }\n  return { settings,showSettings,reset,history,prompt,pending,send,publish,pages,cancel,clear }\n}\n",
  "src/utils/assistant.ts": "import { field, uniquePage, type PageSchema, type PageField } from '../builder/schema'\nimport type { Sale, Workspace } from '../domain'\n\nexport function orderStats(orders:Sale[], today:boolean) {\n  const day = new Date().toDateString()\n  const counts = new Map(['pending','paid','shipped','completed','refunded'].map(key => [key,0]))\n  const channels = new Map<string,number>()\n  let total = 0, revenue = 0\n  for (const order of orders) {\n    if (today && new Date(order.createdAt ?? '').toDateString() !== day) continue\n    total++\n    counts.set(order.status,(counts.get(order.status) ?? 0) + 1)\n    channels.set(order.channel,(channels.get(order.channel) ?? 0) + 1)\n    // 与概览的净收入保持一致，待处理、退款及未知状态不计入。\n    if (['paid','shipped','completed'].includes(order.status)) revenue += order.amount\n  }\n  const [topChannel,volume] = [...channels].sort((a,b) => b[1]-a[1])[0] ?? ['',0]\n  return { total,revenue,byStatus:Object.fromEntries(counts),topChannel,volume,\n    refundRate:((counts.get('refunded') ?? 0) * 100 / Math.max(total,1)).toFixed(1) + '%' }\n}\n\nconst priority = () => field('priority','优先级','Priority','select',{ options:[\n  { value:'normal',zh:'普通',en:'Normal' }, { value:'high',zh:'紧急',en:'Urgent' }\n] })\nconst notes = () => field('notes','备注','Notes','textarea',{ showInTable:false,searchable:false })\nconst required = { required:true }\n\n// 从用户明确列出的字段推断控件；未识别的标签用文本框，仍可在构建器中逐项修改。\nfunction requestedField(label:string, index:number):PageField {\n  const type = /时间|日期|期限|date|deadline/i.test(label) ? 'date'\n    : /金额|数量|库存|价格|预算|amount|price|quantity|budget|stock/i.test(label) ? 'number'\n    : /是否|启用|开关|enabled|active/i.test(label) ? 'switch'\n    : /备注|说明|描述|notes?|description/i.test(label) ? 'textarea' : 'text'\n  return field('field' + (index+1),label,label,type,{ required:index === 0,searchable:type !== 'textarea' })\n}\n\nexport function suggestPage(prompt:string, db:Workspace):PageSchema {\n  const type = /表单|申请|报名|入驻|\\bform\\b|onboarding/i.test(prompt) ? 'form' : 'table'\n  const source = db.dicts.find(d => d.code === 'order_channel' && d.items.some(i => i.enabled))\n    ?? db.dicts.find(d => d.items.some(i => i.enabled))\n  const channel = source\n    ? field('channel',source.name,source.nameEn,'dict',{ dictCode:source.code })\n    : field('channel','渠道','Channel')\n  function page(zh:string,en:string,slug:string,fields:PageField[],icon:PageSchema['icon']) {\n    return uniquePage({ zh,en,path:'/custom/' + slug,permission:slug + ':view',visible:true,type,fields,icon },db.menus)\n  }\n  const [subject,columns] = prompt.split(/(?:字段(?:包括|包含|有|为)?|包含|包括|\\bwith(?: fields)?\\b)\\s*[:：]?\\s*/i,2)\n  if (!columns && type === 'table' && /客户工单|customer (?:support )?tickets?/i.test(prompt)) {\n    return page('客户工单管理','Customer tickets','customer-tickets',[\n      field('subject','工单主题','Subject','text',required),field('customer','客户名称','Customer','text',required),\n      channel,priority(),field('owner','负责人','Owner'),field('resolved','已解决','Resolved','switch'),\n      field('details','问题描述','Description','textarea',{ showInTable:false,searchable:false })\n    ],'Tickets')\n  }\n  if (!columns && type === 'form' && /供应商入驻|supplier onboarding/i.test(prompt)) {\n    return page('供应商入驻','Supplier onboarding','supplier-onboarding',[\n      field('company','供应商名称','Company name','text',required),field('contact','联系人','Contact','text',required),\n      field('phone','联系电话','Phone','text',required),channel,field('startDate','合作日期','Start date','date'),notes()\n    ],'Shop')\n  }\n  const name = (subject.match(/[「“\"'《](.+?)[」”\"'》]/)?.[1] ?? subject\n    .replace(/^.*?(?:生成|制作|创建|新建|设计|做|搭建)(?:一个|一张|个)?/,'')\n    .replace(/^(?:please\\s+)?(?:build|create|make|generate|design)(?: me)?\\s+(?:an?\\s+)?/i,'')\n    .replace(/(?:列表页?|表格页?|表单页?|页面|\\b(?:form|list|table|page|for)\\b|[，。,.!?！：:])/gi,' ')\n    .replace(/\\s+/g,' ').trim()).slice(0,48)\n  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')\n  const labels = columns?.split(/[、，,;；]|以及|和|\\band\\b/i).map(s => s.replace(/[。.!！]$/,'').trim().slice(0,40)).filter(Boolean)\n  const fields = labels?.length ? labels.slice(0,20).map(requestedField)\n    : [field('name','名称','Name','text',required),field('owner','负责人','Owner'),field('date','日期','Date','date'),\n        ...(type === 'table' ? [field('active','启用','Active','switch')] : []),notes()]\n  return page(name || (type === 'form' ? '信息登记' : '信息管理'),name || (type === 'form' ? 'Registration' : 'Records'),\n    /^[a-z]/.test(slug) ? slug : 'custom-' + type,fields,type === 'form' ? 'Edit' : 'List')\n}\n\nexport const defaults = { mode:'demo',baseUrl:'https://api.openai.com/v1',model:'gpt-4o-mini',apiKey:'' }\nexport function endpoint(base:string) {\n  try {\n    const url = new URL(base)\n    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) return\n    if (url.username || url.password || url.href.includes('?') || url.href.includes('#')) return\n    return url.href.replace(/\\/+$/,'') + '/chat/completions'\n  } catch { return }\n}\n",
  "src/views/PageBuilderView.vue": "<script setup lang=\"ts\">\nimport { computed, onDeactivated, ref, watch } from 'vue'\nimport { useRoute } from 'vue-router'\nimport { ElMessage } from 'element-plus'\nimport { Document, Edit, Monitor, Plus, Promotion, TopRight } from '@element-plus/icons-vue'\nimport { icons } from '../domain'\nimport { useAdmin } from '../stores/admin'\nimport { useLabels } from '../composables/useLabels'\nimport YkSelect from '../components/YkSelect.vue'\nimport FieldDesigner from '../builder/FieldDesigner.vue'\nimport SchemaPage from '../builder/SchemaPage.vue'\nimport SchemaExport from '../builder/SchemaExport.vue'\nimport { fieldError, newPage, pageError, type PageSchema } from '../builder/schema'\n\nconst props = defineProps<{ pageId:string }>()\nconst route = useRoute()\nconst admin = useAdmin()\nconst { tr,title } = useLabels()\nconst iconOptions = (Object.keys(icons) as (keyof typeof icons)[]).map(key => [key,key] as const)\nconst draft = ref(newPage(admin.db.menus,admin.db.dicts))\nconst editing = ref('')\nconst published = computed(() => admin.permitted.find(m => m.id === editing.value && admin.db.pageSchemas[m.id]))\nconst fieldsIssue = computed(() => fieldError(draft.value,admin.db.dicts,tr))\nconst error = computed(() => pageError(draft.value,admin.db.menus,admin.db.dicts,editing.value,tr))\nconst exporting = ref(false)\nconst version = ref(0)\nfunction load(schema:PageSchema,id='') {\n  draft.value = schema\n  editing.value = id\n  exporting.value = false\n  version.value++\n}\n// 已缓存的构建器只接收显式导入；普通切换标签继续保留未发布内容。\nwatch([() => route.meta.id,() => admin.builderRequest],([id,request]) => {\n  if (id !== props.pageId || !request) return\n  load(request.schema,request.id)\n  admin.builderRequest = undefined\n},{ immediate:true })\nonDeactivated(() => { exporting.value = false })\nwatch(() => admin.locked,locked => { if (locked) exporting.value = false })\nfunction publish() {\n  const entry = admin.publishPage(draft.value,editing.value)\n  if (!entry) return ElMessage.error(error.value || tr('无法发布，请检查菜单和权限','Unable to publish. Check the menu and permissions.'))\n  editing.value = entry.id\n  ElMessage.success(tr('已发布到菜单','Published to menu')+' · '+title(entry))\n}\n</script>\n<template>\n  <section class=\"ops-card builder\">\n    <header class=\"section-heading builder-head\">\n      <div class=\"actions\">\n        <el-icon class=\"builder-mark\" :size=\"19\"><Edit /></el-icon>\n        <h2 class=\"ops-heading\">{{ tr('页面构建器','Page Builder') }}</h2>\n        <span class=\"ops-note\">{{ editing ? tr('编辑页面','Editing page') : tr('新建草稿','New draft') }}</span>\n      </div>\n      <div class=\"actions builder-tools\">\n        <router-link v-if=\"published\" class=\"ops-link\" :to=\"published.path\">{{ tr('打开页面','Open page') }}<el-icon><TopRight /></el-icon></router-link>\n        <el-button :icon=\"Plus\" @click=\"load(newPage(admin.db.menus,admin.db.dicts))\">{{ tr('新建','New') }}</el-button>\n        <el-button :icon=\"Document\" :disabled=\"!!fieldsIssue\" @click=\"exporting = true\">{{ tr('导出代码','Export code') }}</el-button>\n        <el-button v-auth=\"'menus:manage'\" type=\"primary\" :icon=\"Promotion\" :disabled=\"!!error\" @click=\"publish\">{{ tr('发布到菜单','Publish to Menu') }}</el-button>\n      </div>\n    </header>\n    <div class=\"builder-grid\">\n      <div class=\"builder-design\">\n        <el-form label-position=\"top\" class=\"builder-meta\" @submit.prevent>\n          <div class=\"section-heading\">\n            <strong>{{ tr('页面配置','Page settings') }}</strong>\n            <el-radio-group v-model=\"draft.type\" size=\"small\" fill=\"var(--fill)\" :aria-label=\"tr('页面类型','Page type')\">\n              <el-radio-button value=\"table\">{{ tr('表格页','Table') }}</el-radio-button>\n              <el-radio-button value=\"form\">{{ tr('表单页','Form') }}</el-radio-button>\n            </el-radio-group>\n          </div>\n          <div class=\"builder-pair\">\n            <el-form-item :label=\"tr('页面名称（中文）','Page name (Chinese)')\"><el-input v-model.trim=\"draft.zh\" maxlength=\"48\" /></el-form-item>\n            <el-form-item :label=\"tr('页面名称（英文）','Page name (English)')\"><el-input v-model.trim=\"draft.en\" maxlength=\"48\" /></el-form-item>\n            <el-form-item :label=\"tr('路由路径','Route path')\"><el-input v-model.trim=\"draft.path\" maxlength=\"120\" /></el-form-item>\n            <el-form-item :label=\"tr('权限码','Permission key')\"><el-input v-model.trim=\"draft.permission\" maxlength=\"80\" /></el-form-item>\n            <el-form-item :label=\"tr('菜单图标','Menu icon')\">\n              <YkSelect v-model=\"draft.icon\" class=\"ops-form-select\" :options=\"iconOptions\" :label=\"tr('菜单图标','Menu icon')\" />\n            </el-form-item>\n            <el-form-item :label=\"tr('显示在导航','Show in navigation')\">\n              <el-switch v-model=\"draft.visible\" :aria-label=\"tr('显示在导航','Show in navigation')\" />\n            </el-form-item>\n          </div>\n        </el-form>\n        <el-alert v-if=\"editing && !admin.db.pageSchemas[editing]\" type=\"info\" :closable=\"false\"\n          :title=\"tr('发布将启用独立记录，原工单保留但不再显示。','Publishing uses separate records. Existing tickets stay stored but hidden.')\" />\n        <el-alert v-if=\"!admin.can(draft.permission) && !error\" type=\"info\" :closable=\"false\"\n          :title=\"tr('当前角色没有此页面权限，发布后需在角色矩阵授权才能访问。','Grant this permission in Roles to access the page after publishing.')\" />\n        <el-alert v-if=\"error\" type=\"warning\" :closable=\"false\" :title=\"error\" />\n        <FieldDesigner :key=\"version\" v-model=\"draft.fields\" />\n      </div>\n      <aside class=\"builder-preview\">\n        <div class=\"section-heading\">\n          <div class=\"actions\"><el-icon :size=\"17\"><Monitor /></el-icon><strong>{{ tr('实时预览','Live preview') }}</strong></div>\n          <span class=\"ops-note\">{{ tr('预览数据不会保存','Preview data is temporary') }}</span>\n        </div>\n        <div class=\"preview-title\">\n          <el-icon :size=\"18\"><component :is=\"icons[draft.icon]\" /></el-icon>\n          <strong>{{ title(draft) }}</strong>\n          <code class=\"ops-note\">{{ draft.path }}</code>\n        </div>\n        <el-empty v-if=\"fieldsIssue\" :description=\"fieldsIssue\" />\n        <SchemaPage v-else :key=\"version\" :schema=\"draft\" preview />\n      </aside>\n    </div>\n    <SchemaExport v-if=\"exporting\" v-model=\"exporting\" :schema=\"draft\" />\n  </section>\n</template>\n<style>\n.builder { container:builder / inline-size; }\n/* 全屏表格位于 sticky 预览内，需将整张卡片移到顶栏之上，玻璃滤镜会改变 fixed 的定位基准。 */\n.ops-card.builder:has(.yk-table-fullscreen) { position:relative; z-index:90; backdrop-filter:none; }\n.builder-head { padding-bottom:1rem; border-bottom:1px solid var(--line); }\n.builder-mark { width:34px; height:34px; flex:none; border-radius:var(--radius); background:var(--tint); color:var(--brand); }\n.builder-grid { display:grid; grid-template-columns:minmax(0,41fr) minmax(0,59fr); gap:var(--gap); margin-top:var(--gap); align-items:start; }\n.builder-design,.builder-meta { display:grid; grid-template-columns:minmax(0,1fr); gap:1rem; }\n.builder-meta { padding-bottom:1rem; border-bottom:1px solid var(--line); gap:.8rem; }\n.builder-pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.6rem .85rem; }\n.builder-pair .el-form-item { margin:0; min-width:0; }\n/* 表单标签使用 Element Plus 的 label 类，仅收紧编辑区的间距，升级时检查标签类名。 */\n.builder-pair .el-form-item__label { font-size:.82rem; margin-bottom:.32rem; color:var(--muted); }\n.builder-preview {\n  position:sticky; top:calc(var(--header) + var(--ops-top)); min-width:0; padding:1rem;\n  border:1px solid var(--line); border-radius:var(--card-radius);\n  background:radial-gradient(circle at 1px 1px,var(--line) .75px,transparent 1px) 0 0/14px 14px,var(--paper);\n}\n.preview-title { display:flex; align-items:center; gap:.55rem; margin:1.6rem 0 .75rem; color:var(--brand); overflow-wrap:anywhere; flex-wrap:wrap; }\n.builder-preview .ops-card { --card-padding:1rem; background:var(--surface); }\n.builder-preview .yk-table:not(.yk-table-fullscreen) { gap:.85rem; }\n.builder-preview .yk-body { max-height:42dvh; }\n.builder-preview .yk-table-fullscreen .yk-body { max-height:none; }\n@container builder (max-width:970px) {\n  .builder-grid { grid-template-columns:minmax(0,1fr); }\n  .builder-preview { position:static; }\n}\n@container builder (max-width:540px) {\n  .builder-preview,.builder-preview .ops-card { padding:.65rem; }\n  .builder-tools { gap:.4rem; }\n  .builder-tools .el-button { padding-inline:.55rem; }\n}\n@container builder (max-width:340px) {\n  .builder-pair { grid-template-columns:minmax(0,1fr); }\n}\n</style>\n",
};
