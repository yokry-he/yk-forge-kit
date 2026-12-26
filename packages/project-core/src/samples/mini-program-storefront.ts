export const files: Record<string, string> = {
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"mode\": $M{api.mode},\n  \"baseUrl\": $M{api.baseUrl},\n  \"currency\": $M{shop.currency},\n  \"appId\": $M{weapp.appId}\n}\n",
  "src/shop.ts": "import { reactive } from 'vue'\nimport config from './template-config.json'\nexport interface Product { id: string; name: string; description: string; price: number }\nconst demo: Product[] = [{ id: 'notebook', name: '方格笔记本', description: '记录每一天的灵感，A5 再生纸。', price: 28 }, { id: 'cup', name: '陶瓷随行杯', description: '温润釉色，适合桌面与出行。', price: 68 }, { id: 'bag', name: '帆布手提袋', description: '轻便耐用的日常收纳。', price: 39 }]\nexport const cart = reactive<Record<string, number>>(Object.create(null) as Record<string, number>)\nexport const products = reactive<Product[]>([])\nexport function money(value: number): string { return (config.currency === 'USD' ? '$' : '¥') + value.toFixed(2) }\nfunction validProduct(value: unknown): value is Product {\n  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && /^[a-z0-9-]+$/.test(value.id) && 'name' in value && typeof value.name === 'string' && 'description' in value && typeof value.description === 'string' && 'price' in value && typeof value.price === 'number' && Number.isFinite(value.price) && value.price >= 0\n}\nexport async function loadProducts(): Promise<void> {\n  if (config.mode === 'mock') { products.splice(0, products.length, ...demo); return }\n  // Mini-program runtimes do not universally expose the browser URL constructor.\n  if (!/^https?:\\/\\/[^\\s/@?#]+(?:\\/[^\\s?#]*)?$/.test(config.baseUrl)) throw new Error('接口地址无效，请使用不含查询或片段的 HTTP(S) 地址')\n  const data = await new Promise<unknown>((resolve, reject) => uni.request({ url: config.baseUrl.replace(/\\/$/, '') + '/products', timeout: 10000, success: result => result.statusCode === 200 ? resolve(result.data) : reject(new Error('商品请求失败')), fail: () => reject(new Error('网络请求失败')) }))\n  if (!Array.isArray(data) || !data.every(validProduct)) throw new Error('商品数据格式无效')\n  products.splice(0, products.length, ...data)\n}\nexport function add(id: string) { cart[id] = (cart[id] ?? 0) + 1 }\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"日常好物\"\n    },\n    \"api.mode\": {\n      \"label\": \"接口模式\",\n      \"default\": \"mock\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"mock\",\n        \"live\"\n      ]\n    },\n    \"api.baseUrl\": {\n      \"label\": \"接口地址\",\n      \"default\": \"https://api.example.com\",\n      \"validation\": {\n        \"format\": \"http-url\"\n      }\n    },\n    \"shop.currency\": {\n      \"label\": \"商店币种\",\n      \"default\": \"CNY\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"CNY\",\n        \"USD\"\n      ]\n    },\n    \"weapp.appId\": {\n      \"label\": \"微信小程序 AppID\",\n      \"default\": \"\",\n      \"required\": false,\n      \"validation\": {\n        \"format\": \"weapp-appid\"\n      }\n    }\n  }\n}",
  'README.md': `# 日常好物

使用 Node.js 22+、pnpm 10.18.3，依次执行 pnpm install 和 pnpm dev:h5。
pnpm build:h5 与 pnpm build:mp-weixin 包含类型检查。微信开发者工具导入 dist/build/mp-weixin，并配置自己的 AppID 和合法请求域名。

src/pages 下的首页、商品、购物车、我的共用 StoreShell 导航，详情页独立入栈。src/shop.ts 使用内存购物车，无登录或支付。修改 src/template-config.json 切换 mock / live，live 从接口地址下的 /products 获取商品数组。所有配置均公开，请勿填写凭证。

外观与语言通过 uni 存储，仅在本机保留。小程序内置四款壁纸，H5 还支持本地图片和 HTTPS 图片链接。链接会向图片服务器发出请求，跨域图片需服务器允许匿名读取才能取色。
`,
  'src/App.vue': `<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { restore } from './appearance'
onLaunch(restore)
</script>
<style>
@import './store.css';
</style>
`,
  'src/appearance.ts': `import { computed, reactive, ref, watch } from 'vue'

export const palettes = [
  ['曜石紫', 'Obsidian Violet', '#6941FF', '#22D3EE', '#8B74FF'],
  ['天青薄荷', 'Sky Mint', '#0D9488', '#38BDF8', '#2DD4BF'],
  ['晨曦蓝', 'Morning Azure', '#2563EB', '#34D399', '#60A5FA'],
  ['樱雾粉', 'Sakura Mist', '#E11D74', '#C084FC', '#F472B6'],
  ['燕麦纸', 'Oat Paper', '#B45309', '#2DD4BF', '#F59E0B'],
  ['丁香云', 'Lilac Cloud', '#8B5CF6', '#22D3EE', '#C084FC'],
  ['抹茶鼠尾草', 'Matcha Sage', '#16A34A', '#FBBF24', '#4ADE80'],
  ['蜜桃杏', 'Peach Apricot', '#EA580C', '#2DD4BF', '#FB923C'],
  ['冰川银', 'Glacier Silver', '#475569', '#38BDF8', '#CBD5E1'],
  ['靛蓝微风', 'Indigo Breeze', '#4F46E5', '#34D399', '#818CF8'],
] as const
export const walls = [
  'radial-gradient(ellipse at 82% 24%,#fff9d9 4%,transparent 30%),linear-gradient(155deg,#b6d6ec,#fff1e4 46%,#acc1cf 46%,#b5d5df 58%,#83acb9 58%,#567594)',
  'linear-gradient(124deg,#fff,#bcaffd 24%,#81eefb 48%,#f3c5e8 70%,#c7dafe)',
  'radial-gradient(circle at 30% 20%,#fff5cc 10%,transparent 30%),linear-gradient(60deg,#c18b70,#ffcea8 40%,#fce1d6 40%,#d6b199)',
  'radial-gradient(circle at 85% 27%,#11c3de,transparent 46%),radial-gradient(circle at 10% 50%,#834bfd,transparent 62%),#182350',
]
const bounds = {mode:2, palette:9, style:2, layout:2, surface:2, radius:2, scale:2, width:1, density:2,
  motion:2, lang:1, preset:3, crop:1, blur:24, scrim:85, glass:95}
export type Option = keyof typeof bounds
export const prefs = reactive({mode:0, palette:0, style:1, layout:0, surface:1, radius:1, scale:1, width:0,
  density:1, motion:0, lang:0, preset:0, crop:0, blur:6, scrim:35, glass:78, image:'', sampled:''})
const key = 'yk-shop-appearance'
const systemDark = ref(false)
export const failed = ref(false)
export const tr = (zh:string, en:string) => prefs.lang ? en : zh
export const dark = computed(() => prefs.mode === 2 ? systemDark.value : prefs.mode === 1)
export const palette = computed(() => palettes[prefs.palette]!)
export const wallpaper = computed(() => prefs.image ? 'url("' + prefs.image + '")' : walls[prefs.preset])
export const validImage = (url:string) => /^https:\\/\\/[a-z0-9.-]+(?::\\d+)?(?:\\/[^\\s"<>\\\\]*)?$/i.test(url) || /^data:image\\/jpeg;base64,[a-z0-9+/=]+$/i.test(url)

export function restore() {
  // #ifdef H5
  const media = matchMedia('(prefers-color-scheme: dark)')
  systemDark.value = media.matches
  media.addEventListener('change', e => { systemDark.value = e.matches })
  // #endif
  // #ifdef MP-WEIXIN
  systemDark.value = uni.getSystemInfoSync().theme === 'dark'
  uni.onThemeChange?.(event => { systemDark.value = event.theme === 'dark' })
  // #endif
  try {
    const saved = uni.getStorageSync(key)
    if (saved && typeof saved === 'object') {
      for (const k of Object.keys(bounds) as Option[]) {
        if (Number.isInteger(saved[k]) && saved[k] >= 0 && saved[k] <= bounds[k]) prefs[k] = saved[k]
      }
      if (typeof saved.image === 'string' && validImage(saved.image)) prefs.image = saved.image
      if (typeof saved.sampled === 'string' && /^#[a-f0-9]{6}$/i.test(saved.sampled)) prefs.sampled = saved.sampled
    }
  } catch { failed.value = true }
  watch(prefs, () => {
    try { uni.setStorageSync(key, { ...prefs }); failed.value = false }
    catch { failed.value = true }
  })
}

export const tokens = computed(() => {
  const p = palette.value
  const primary = prefs.style === 2 && prefs.sampled ? prefs.sampled : p[2]
  const color = (alpha:number) => 'rgba(' + [1,3,5].map(i => parseInt(primary.slice(i,i+2),16)).join(',') + ',' + alpha + ')'
  return {
    '--brand':dark.value ? p[4] : primary, '--accent':p[3], '--tint':color(.12), '--glow': color(.2),
    '--unit':[.92,1,1.08][prefs.scale], '--radius':[5,12,19][prefs.radius] + 'px',
    '--space':[12,18,24][prefs.density] + 'px', '--max': prefs.width ? '100%' : '1100px',
    '--speed':[260,160,0][prefs.motion] + 'ms',
    '--glass': 'rgba(' + (dark.value ? '21,27,44,' : '255,255,255,') + prefs.glass/100 + ')',
  }
})
`,
  'src/navigation.ts': `import { tr } from './appearance'
import { computed, ref } from 'vue'
import { cart, products, loadProducts, type Product } from './shop'
import config from './template-config.json'

const labels: Record<string, [string,string]> = {
  notebook:['Grid notebook','A5 recycled paper for everyday ideas.'],
  cup:['Travel tumbler','A glazed ceramic cup for home and travel.'],
  bag:['Canvas tote','Lightweight, durable everyday storage.'],
}
export const title = computed(() => config.name === '日常好物' ? tr(config.name,'Everyday') : config.name)
export const nameOf = (item:Product) => config.mode === 'mock' ? tr(item.name, labels[item.id]![0]) : item.name
export const description = (item:Product) => config.mode === 'mock' ? tr(item.description, labels[item.id]![1]) : item.description
export const count = computed(() => Object.values(cart).reduce((a,b) => a+b,0))
export const rows = computed(() => products.filter(item => cart[item.id]))
export const total = computed(() => rows.value.reduce((sum,item) => sum + item.price * cart[item.id]!,0))
export const loading = ref(false)
export const error = ref(false)
export async function load() {
  if (loading.value || products.length) return
  loading.value = true
  error.value = false
  try { await loadProducts() }
  catch { error.value = true }
  finally { loading.value = false }
}

function fail() { uni.showToast({ title: tr('无法打开页面，请重试','Unable to open page'), icon:'none' }) }
export function go(page:string) { uni.reLaunch({url:'/pages/'+page+'/index', fail}) }
export function detail(id:string) { uni.navigateTo({url:'/pages/detail/index?id='+encodeURIComponent(id), fail}) }
export function back() { uni.navigateBack({fail:() => go('list')}) }
`,
  'src/components/StoreShell.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { prefs, dark, tokens, tr, wallpaper } from '../appearance'
import { count, go, back, title } from '../navigation'
import Preferences from './Preferences.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ page:string }>()
const open = ref(false)
const tabs = computed(() => [
  {id:'index', label:tr('精选','Home')}, {id:'list', label:tr('商品','Catalog')},
  {id:'cart', label:tr('购物车','Cart')}, {id:'profile', label:tr('我的','Profile')},
])
const top = ref(0)
// #ifdef MP-WEIXIN
top.value = uni.getMenuButtonBoundingClientRect().bottom + 4
// #endif
</script>
<template>
  <view class="store" :class="['style-'+prefs.style,'layout-'+prefs.layout,'surface-'+prefs.surface,{dark}]" :style="tokens"
    :data-motion="prefs.motion===2?'reduced':prefs.motion===1?'subtle':'spring'">
    <view v-if="prefs.style===2" class="wall" :class="{heroWall:prefs.crop}" :style="{background:wallpaper,filter:'blur('+prefs.blur+'px)',opacity:1-prefs.scrim/100}"></view>
    <view class="wrap" :style="{paddingTop:top+'px'}">
      <view class="shop-header">
        <button v-if="page==='detail'" class="btn square" :aria-label="tr('返回','Back')" @click="back">←</button>
        <view v-else class="mark"><view class="mark-cut"></view></view>
        <text class="shop-title">{{ title }}</text>
        <button class="btn lang" @click="prefs.lang=1-prefs.lang">{{ tr('EN','中') }}</button>
        <button class="btn square appearance" :aria-label="tr('外观与语言','Appearance & language')" @click="open=true">
          <view class="paint"></view>
        </button>
      </view>
      <slot/>
      <view v-if="page!=='detail'" class="tabs">
        <button v-for="tab in tabs" :key="tab.id" class="btn tab" :class="['tab-'+tab.id,{active:page===tab.id}]" @click="page!==tab.id && go(tab.id)">
          <view class="symbol" :class="'icon-'+tab.id"></view>
          <text>{{ tab.label }}</text><text v-if="tab.id==='cart' && count" class="badge">{{ count>99?'99+':count }}</text>
        </button>
      </view>
    </view>
    <Preferences v-if="open" :top="top" @close="open=false"/>
  </view>
</template>
`,
  'src/components/ProductArt.vue': `<script setup lang="ts">
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ id:string }>()
</script>
<template>
  <view class="art" :class="'art-'+id">
    <view v-if="id==='notebook'" class="book"><view class="elastic"></view><view class="edition">N° 01</view></view>
    <view v-else-if="id==='cup'" class="cup"><view class="lid"></view><view class="sleeve">D A Y</view></view>
    <view v-else class="bag"><view class="handles"></view><view class="print"></view></view>
  </view>
</template>
`,
  'src/components/Catalog.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '../appearance'
import { products, money, add } from '../shop'
import { loading, error, load, detail, go, nameOf, description } from '../navigation'
import ProductArt from './ProductArt.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ home?:boolean }>()
const query = ref('')
const found = computed(() => products.filter(item => (nameOf(item)+description(item)).toLowerCase().includes(query.value.trim().toLowerCase())))
void load()
</script>
<template>
  <view v-if="home" class="campaign panel">
    <view class="campaign-copy">
      <text class="eyebrow">DAY BY DAY</text>
      <text class="headline">{{ tr('日常里的','Little things,') }}</text>
      <text class="headline brand">{{ tr('小确幸。','daily joys.') }}</text>
      <button class="btn primary explore" @click="go('list')">{{ tr('浏览全部','Explore') }}　→</button>
    </view>
    <view class="still"><view class="plinth"></view><ProductArt id="cup"/></view>
  </view>
  <view class="section">
    <text class="heading">{{ home?tr('本期精选','Our picks'):tr('全部商品','Catalog') }}</text>
    <button v-if="home" class="btn brand more" @click="go('list')">{{ tr('查看全部','View all') }}　→</button>
    <text v-else class="secondary">{{ found.length }} {{ tr('件商品','items') }}</text>
  </view>
  <input v-if="!home" v-model="query" class="search panel" :placeholder="tr('搜索名称或描述','Search by name or description')" />
  <view v-if="loading" class="empty">{{ tr('正在加载…','Loading…') }}</view>
  <view v-else-if="error" class="empty">{{ tr('商品加载失败','Could not load products') }}<button class="btn brand" @click="load">{{ tr('重试','Retry') }}</button></view>
  <view v-else-if="!found.length" class="empty">{{ tr('暂无匹配商品','No matching products') }}</view>
  <view v-else class="products" :class="{listing:!home}">
    <view v-for="item in found" :key="item.id" class="panel product">
      <button class="btn inspect" @click="detail(item.id)">
        <ProductArt :id="item.id"/>
        <view class="summary"><text class="item-name">{{ nameOf(item) }}</text><text class="description secondary">{{ description(item) }}</text></view>
      </button>
      <view class="buy-row">
        <text class="price">{{ money(item.price) }}</text>
        <button class="btn plus" :aria-label="tr('加入购物车 ','Add to cart ')+nameOf(item)" @click="add(item.id)">＋</button>
      </view>
    </view>
  </view>
</template>
`,
  'src/pages/index/index.vue': `<script setup lang="ts">
import StoreShell from '../../components/StoreShell.vue'
import Catalog from '../../components/Catalog.vue'
</script>
<template><StoreShell page="index"><Catalog home/></StoreShell></template>
`,
  'src/pages/list/index.vue': `<script setup lang="ts">
import StoreShell from '../../components/StoreShell.vue'
import Catalog from '../../components/Catalog.vue'
</script>
<template><StoreShell page="list"><Catalog/></StoreShell></template>
`,
  'src/pages/detail/index.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import StoreShell from '../../components/StoreShell.vue'
import ProductArt from '../../components/ProductArt.vue'
import { products, money, add } from '../../shop'
import { load, loading, error, count, nameOf, description, go } from '../../navigation'
import { tr } from '../../appearance'
const id = ref('')
const item = computed(() => products.find(product=>product.id===id.value))
onLoad(query=>{ id.value=String(query?.id??''); void load() })
</script>
<template>
  <StoreShell page="detail">
    <view v-if="loading" class="empty">{{ tr('正在加载…','Loading…') }}</view>
    <view v-else-if="error" class="empty">{{ tr('商品加载失败','Could not load products') }}<button class="btn brand" @click="load">{{ tr('重试','Retry') }}</button></view>
    <view v-else-if="item" class="panel detail">
      <ProductArt :id="item.id"/>
      <view class="detail-copy">
        <text class="eyebrow">DAY BY DAY</text>
        <text class="heading">{{ nameOf(item) }}</text>
        <text class="secondary">{{ description(item) }}</text>
        <text class="heading brand">{{ money(item.price) }}</text>
        <button class="btn primary add" @click="add(item.id)">{{ tr('加入购物车','Add to cart') }}</button>
        <button class="btn brand" @click="go('cart')">{{ tr('查看购物车','View cart') }} ({{ count }})　→</button>
      </view>
    </view>
    <view v-else class="empty">{{ tr('商品暂不可用','Product unavailable') }}</view>
  </StoreShell>
</template>
`,
  'src/pages/cart/index.vue': `<script setup lang="ts">
import StoreShell from '../../components/StoreShell.vue'
import ProductArt from '../../components/ProductArt.vue'
import { cart, money, add } from '../../shop'
import { rows, count, total, detail, nameOf, go } from '../../navigation'
import { tr } from '../../appearance'
function remove(id:string) { cart[id]=Math.max(0,(cart[id]??0)-1) }
</script>
<template>
  <StoreShell page="cart">
    <text class="heading">{{ tr('购物车','Cart') }} ({{ count }})</text>
    <view class="group">
      <view v-for="item in rows" :key="item.id" class="panel basket-item">
        <button class="btn thumb" :aria-label="nameOf(item)" @click="detail(item.id)"><ProductArt :id="item.id"/></button>
        <view class="summary">
          <text class="item-name">{{ nameOf(item) }}</text><text class="price">{{ money(item.price) }}</text>
        </view>
        <view class="stepper"><button class="btn plus" :aria-label="tr('减少一件','Remove one')" @click="remove(item.id)">−</button>
          <text>{{ cart[item.id] }}</text><button class="btn plus" :aria-label="tr('增加一件','Add one')" @click="add(item.id)">＋</button></view>
      </view>
      <view v-if="!count" class="empty panel">{{ tr('购物车还是空的','Your cart is empty') }}
        <button class="btn brand" @click="go('list')">{{ tr('浏览商品','Browse products') }} →</button>
      </view>
      <view class="section"><text>{{ tr('合计','Total') }}</text><text class="heading brand">{{ money(total) }}</text></view>
      <text class="secondary">{{ tr('仅限当前会话，不提供支付。','Session only. No payments.') }}</text>
    </view>
  </StoreShell>
</template>
`,
  'src/pages/profile/index.vue': `<script setup lang="ts">
import StoreShell from '../../components/StoreShell.vue'
import { count, go, total } from '../../navigation'
import { money } from '../../shop'
import { tr, palette } from '../../appearance'
import config from '../../template-config.json'
</script>
<template>
  <StoreShell page="profile">
    <text class="heading">{{ tr('我的','Profile') }}</text>
    <view class="group panel profile">
      <text class="eyebrow">DAY BY DAY</text>
      <text class="heading">{{ tr('访客','Guest') }}</text>
      <text class="secondary">{{ tr('无需登录，购物车仅在本次访问中保留。','No login required. Your cart lasts for this session.') }}</text>
      <button class="btn profile-cart brand" @click="go('cart')">{{ tr('购物车','Cart') }} ({{ count }}) · {{ money(total) }}　→</button>
      <text>{{ tr('配色','Palette') }} · {{ tr(palette[0],palette[1]) }}</text>
      <text>{{ tr('币种','Currency') }} · {{ config.currency }}</text>
      <text v-if="config.mode==='mock'" class="secondary">{{ tr('当前展示演示商品','Showing demo products') }}</text>
    </view>
  </StoreShell>
</template>
`,
  'src/components/YkSelect.vue': `<script setup lang="ts">
import { getCurrentInstance, ref } from 'vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props = defineProps<{ listId:string; label:string; options:string[]; modelValue:number }>()
const emit = defineEmits<{ 'update:modelValue':[index:number] }>()
const vm = getCurrentInstance()!.proxy
const open = ref(false)
const above = ref(true)
const active = ref(0)

function focusTrigger() {
  // #ifdef H5
  document.getElementById(props.listId+'-trigger')?.focus({preventScroll:true})
  // #endif
}
function toggle() {
  focusTrigger()
  active.value = props.modelValue
  open.value = !open.value
  if (!open.value) return
  // 抽屉滚动区占满视口，默认朝上避免底部溢出。按行高、内边距和间隔判断下方空间。
  uni.createSelectorQuery().in(vm).select('.menu-trigger').boundingClientRect(rect => {
    if (!rect || Array.isArray(rect) || rect.bottom == null) return
    above.value = uni.getWindowInfo().windowHeight - rect.bottom < props.options.length * 44 + 12 + 6
  }).exec()
}
function close() {
  open.value = false
  focusTrigger()
}
function choose(index:number) {
  emit('update:modelValue',index)
  close()
}
function onKey(event:KeyboardEvent) {
  if (event.key==='Tab') { open.value=false; return }
  if (event.key==='Escape' && !open.value) return
  if (!['Escape','Enter',' ','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.key==='Escape') return close()
  if (event.key==='Enter' || event.key===' ') return open.value ? choose(active.value) : toggle()
  if (!open.value) toggle()
  const count = props.options.length
  if (event.key==='Home') active.value=0
  else if (event.key==='End') active.value=count-1
  else active.value=(active.value+(event.key==='ArrowDown'?1:-1)+count)%count
}
</script>
<template>
  <view class="select-menu" :class="{expanded:open,above}">
    <view v-if="open" class="menu-dismiss" @click.stop="close" @touchmove.stop.prevent @wheel.stop.prevent></view>
    <view :id="listId+'-trigger'" class="menu-trigger" role="combobox" tabindex="0"
      :aria-label="label" aria-haspopup="listbox" :aria-controls="listId" :aria-expanded="open"
      :aria-activedescendant="open?listId+'-'+active:undefined" @click="toggle" @keydown="onKey">
      <text>{{ options[modelValue] }}</text><view class="menu-chevron" aria-hidden="true"></view>
    </view>
    <view :id="listId" class="menu-list" role="listbox" :aria-label="label" :aria-hidden="!open">
      <view v-for="(option,i) in options" :key="option" :id="listId+'-'+i" class="menu-item"
        :class="{selected:i===modelValue,highlighted:i===active}" role="option" :aria-selected="i===modelValue"
        @click="choose(i)">
        <text>{{ option }}</text><view v-if="i===modelValue" class="menu-check" aria-hidden="true"></view>
      </view>
    </view>
  </view>
</template>
`,
  'src/components/Preferences.vue': `<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { prefs as p, tr, failed, palettes, palette, walls, validImage, type Option } from '../appearance'
import YkSelect from './YkSelect.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{top:number}>()
const emit = defineEmits<{close:[]}>()
const groups = computed(() => {
  const group = (key:Option,label:string,options:string[],tiles=false) => ({key,label,options,tiles})
  return [
    group('mode',tr('模式','Mode'),[tr('浅色','Light'),tr('深色','Dark'),tr('跟随系统','System')]),
    group('style',tr('视觉氛围','Atmosphere'),[tr('简约','Minimal'),tr('色彩','Vibrant'),tr('背景图','Wallpaper')],true),
    group('layout',tr('商品布局','Catalog layout'),[tr('双列','Grid'),tr('列表','List'),tr('大图','Gallery')],true),
    group('surface',tr('表面材质','Surface'),[tr('平面','Flat'),tr('浮起','Raised'),tr('磨砂','Glass')],true),
    group('radius',tr('圆角','Corners'),[tr('利落','Sharp'),tr('均衡','Balanced'),tr('柔和','Soft')],true),
    group('width',tr('内容宽度','Width'),[tr('居中','Centered'),tr('流式','Fluid')]),
    group('density',tr('密度','Density'),[tr('紧凑','Compact'),tr('舒适','Comfort'),tr('宽松','Spacious')]),
    group('motion',tr('动效','Motion'),[tr('弹簧','Spring'),tr('轻柔','Subtle'),tr('减弱','Reduced')]),
  ]
})
const sliders = computed(() => [
  {key:'blur' as const, label:tr('模糊','Blur'), min:0, max:24},
  {key:'scrim' as const, label:tr('蒙层','Scrim'), min:10, max:85},
  {key:'glass' as const, label:tr('玻璃感','Glass'), min:50, max:95},
])
const languages = ['ZH · 简体中文','EN · English']
function choose(k:Option,n:number) {
  p[k]=n
  if (k==='palette' || k==='preset') p.sampled=''
  if (k==='preset') { p.image=''; fault.value=false; request++ }
}
const link=ref(p.image.startsWith('https:')?p.image:'')
const fault=ref(false)
let request=0
function sample() {
  if (!p.image) { p.sampled=['#567594','#7155C9','#A4603D','#285EB7'][p.preset]!; return }
  loadImage(p.image,false,true)
}
// 只在 H5 编译上传和取色逻辑。小程序使用内置壁纸及对应的取色结果。
function loadImage(url:string,local=false,extract=false) {
  // #ifdef H5
  if (!local && !validImage(url)) { fault.value=true; return }
  const seq=++request
  const image = new Image()
  image.referrerPolicy='no-referrer'
  if(extract) image.crossOrigin='anonymous'
  image.onerror=()=>{ if(seq===request) fault.value=true }
  image.onload=()=>{
    if(seq!==request) return
    fault.value=false
    try {
      if (!extract && !local) { p.image=url; p.sampled=''; return }
      const canvas=document.createElement('canvas')
      const ratio=Math.min(1,(extract?32:1024)/Math.max(image.width,image.height))
      canvas.width=Math.max(1,Math.round(image.width*ratio))
      canvas.height=Math.max(1,Math.round(image.height*ratio))
      const ctx=canvas.getContext('2d')!
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      if (local) { p.image=canvas.toDataURL('image/jpeg',.78); p.sampled=''; link.value=''; return }
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
      const rgb=[0,0,0]
      for(let i=0;i<data.length;i++) if(i%4<3) rgb[i%4]=rgb[i%4]!+data[i]!
      const factor=Math.max(...rgb,1)/164
      p.sampled='#'+rgb.map(n=>Math.round(n/factor).toString(16).padStart(2,'0')).join('')
    } catch { fault.value=true }
  }
  image.src=url
  // #endif
}
function upload(){
  uni.chooseImage({ count:1, sourceType:['album'], success:res=>{
    const url=Array.isArray(res.tempFilePaths)?res.tempFilePaths[0]:res.tempFilePaths
    if(url) loadImage(url,true)
  } })
}
// #ifdef H5
function escape(event: KeyboardEvent) { if(event.key==='Escape') emit('close') }
let content: HTMLElement | null = null
const overflow = document.body.style.overflow
onMounted(() => {
  content = document.querySelector<HTMLElement>('.store .shade')?.closest('.store')?.querySelector<HTMLElement>('.wrap') ?? null
  if (content) content.inert = true
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown',escape)
  document.querySelector<HTMLElement>('.shade .close')?.focus()
})
onBeforeUnmount(() => {
  request++
  document.removeEventListener('keydown',escape)
  document.body.style.overflow = overflow
  if (content) {
    content.inert = false
    content.querySelector<HTMLElement>('.appearance')?.focus({preventScroll:true})
  }
})
// #endif
</script>
<template>
  <view class="shade" role="dialog" aria-modal="true" :aria-label="tr('外观与语言','Appearance & language')" @click.self="emit('close')">
    <scroll-view class="drawer" scroll-y>
      <view class="pref-body" :style="{paddingTop:(top+14)+'px'}">
        <view class="pref-row">
          <text class="heading">{{ tr('外观与语言','Appearance & language') }}</text>
          <button class="btn square close" :aria-label="tr('关闭','Close')" @click="emit('close')">×</button>
        </view>
        <text v-if="failed" class="secondary">{{ tr('无法保存，更改仅本次生效。','Storage unavailable.') }}</text>
        <view v-for="g in groups" :key="g.key" class="control">
          <text class="label">{{ g.label }}</text>
          <view class="options" :class="[g.key,g.tiles?'tiles':'segment']">
            <view v-if="!g.tiles" class="slider" :style="{width:100/g.options.length+'%',transform:'translateX('+100*p[g.key]+'%)'}"></view>
            <button v-for="(option,i) in g.options" :key="option" class="btn option" :aria-pressed="p[g.key]===i" :class="{chosen:p[g.key]===i}" @click="choose(g.key,i)">
              <view v-if="g.tiles" class="preview" :class="g.key+'-tile-'+i"></view>{{ option }}
            </button>
          </view>
          <view v-if="g.key==='mode'" class="control">
            <view class="pref-row"><text class="label">{{ tr('配色','Palette') }}</text><text class="secondary">{{ tr(palette[0],palette[1]) }}</text></view>
            <view class="swatches">
              <button v-for="(color,i) in palettes" :key="color[0]" class="btn swatch" :aria-label="tr(color[0],color[1])" :style="{background:'linear-gradient(130deg,'+color[2]+' 56%,'+color[3]+' 56%)'}" @click="choose('palette',i)">{{ p.palette===i?'✓':'' }}</button>
            </view>
          </view>
          <view v-if="g.key==='style' && p.style===2" class="control">
            <view class="options segment">
              <view class="slider" :style="{width:'50%',transform:'translateX('+p.crop*100+'%)'}"></view>
              <button class="btn option" @click="p.crop=0">{{ tr('全局','Full') }}</button>
              <button class="btn option" @click="p.crop=1">{{ tr('顶部','Hero') }}</button>
            </view>
            <view class="options tiles">
              <button v-for="(bg,i) in walls" :key="i" class="btn option" :class="{chosen:!p.image && p.preset===i}" :style="{background:bg}" :aria-label="tr('壁纸','Preset')+(i+1)" @click="choose('preset',i)"></button>
            </view>
            <!-- #ifdef H5 -->
            <button class="btn brand upload" @click="upload">{{ tr('上传本地图片','Upload image') }}</button>
            <view class="pref-row">
              <input v-model="link" class="search" placeholder="https://…" />
              <button class="btn brand apply" @click="loadImage(link)">{{ tr('应用','Apply') }}</button>
            </view>
            <text v-if="fault" class="secondary">{{ tr('无法读取图片，请检查地址和跨域授权。','Cannot read this image. Check the URL and CORS.') }}</text>
            <!-- #endif -->
            <view v-for="s in sliders" :key="s.key" class="pref-row">
              <text>{{ s.label }}</text><slider class="range" :min="s.min" :max="s.max" :block-size="20" :value="p[s.key]" :active-color="palette[2]" @change="choose(s.key,$event.detail.value)"/><text>{{ p[s.key] }}</text>
            </view>
            <button class="btn brand" @click="sample">{{ tr('按配图取色','Sample colors') }} {{ p.sampled }}</button>
          </view>
          <view v-if="g.key==='radius'" class="pref-row control">
            <text class="label">{{ tr('字号','Size') }}</text><text>A</text>
            <slider class="range" :value="p.scale" :min="0" :max="2" :step="1" :block-size="20" :active-color="palette[2]" @change="choose('scale',$event.detail.value)"/>
            <text class="heading">A</text><text>{{ 92+8*p.scale }}%</text>
          </view>
        </view>
        <view class="control language"><text class="label">{{ tr('语言','Language') }}</text>
          <YkSelect v-model="p.lang" list-id="shop-language" :label="tr('语言','Language')" :options="languages"/>
        </view>
      </view>
    </scroll-view>
  </view>
</template>
`,
  'src/store.css': `.store {
  --paper:#f8f9fd; --ink:#1b1b39; --muted:#61637a; --solid:#fff; --line:rgba(39,33,80,.12);
  --panel:var(--solid); --shadow:0 7px 20px -12px rgba(27,23,67,.23);
  --ease:cubic-bezier(0.22,1,0.36,1); --motion:var(--speed) var(--ease);
  min-height:100vh; position:relative; font:calc(16px * var(--unit))/1.5 system-ui,-apple-system,'PingFang SC',sans-serif;
  color:var(--ink); background:var(--paper); overflow-wrap:anywhere;
}
.dark { --paper:#0b0f1a; --ink:#f3f3ff; --muted:#abb3c8; --solid:#161c2e; --line:rgba(190,204,238,.18) }
.style-1 { background:radial-gradient(ellipse 88% 460px at 92% 0,var(--glow),transparent),var(--paper) }
.style-2,.surface-2 { --panel:var(--glass) }
.surface-0 { --shadow:none }
.wall { position:fixed; inset:-25px; pointer-events:none }
.heroWall { bottom:auto; height:540px; mask-image:linear-gradient(black 24%,transparent) }
.wrap { position:relative; max-width:var(--max); margin:auto; padding:0 var(--space) calc(100px + env(safe-area-inset-bottom)); box-sizing:border-box }
.btn { display:flex; align-items:center; justify-content:center; margin:0; border:none; padding:0; min-height:42px; line-height:1.4; font:inherit; color:inherit; background:transparent; border-radius:var(--radius); cursor:pointer; transition:transform var(--motion),background-color var(--motion) }
.btn::after { border:0 }
.btn:active { transform:scale(.96) }
.btn:focus-visible,.menu-trigger:focus-visible,.search:focus-within { outline:2px solid var(--brand); outline-offset:2px }
.shop-header,.section,.buy-row,.pref-row,.basket-item,.stepper { display:flex; align-items:center; gap:10px }
.shop-header { min-height:74px; gap:8px }
.shop-title,.item-name { font-weight:700; font-size:1.02em }
.shop-title { flex:1; font-size:1.17em }
.mark { width:29px; height:27px; flex:none; background:var(--brand); position:relative; border-radius:6px 6px 9px 9px; margin:4px 2px 0 0 }
.mark::before,.mark-cut,.icon-cart::before { content:''; position:absolute; width:12px; height:9px; left:50%; transform:translateX(-50%); border:3px solid var(--brand); border-bottom:0; border-radius:12px 12px 0 0; top:-6px }
.mark-cut { border-color:white; top:5px; transform:translateX(-50%) rotate(180deg); height:6px }
.square,.lang { width:42px; flex:none; font-size:1.16em; font-weight:600 }
.lang,.more { font-size:.86em }
.square { background:var(--panel); border:1px solid var(--line) }
.paint { width:17px; height:16px; border:2px solid currentColor; border-radius:50% 50% 35% 50%; transform:rotate(-24deg); position:relative }
.paint::before { content:''; position:absolute; width:3px; height:3px; border-radius:50%; background:currentColor; top:5px; left:2px; box-shadow:5px -3px currentColor,10px 0 currentColor }
.paint::after { content:''; position:absolute; width:8px; height:6px; border:2px solid currentColor; border-bottom:0; border-right:0; border-radius:7px 0 0; background:var(--solid); bottom:-2px; right:-2px }
.tabs { display:flex; position:fixed; z-index:3; bottom:0; left:0; right:0; justify-content:center; background:var(--solid); border-top:1px solid var(--line); padding:9px 0 calc(8px + env(safe-area-inset-bottom)) }
.tab { flex:1; max-width:180px; color:var(--muted); font-size:.75em; gap:5px; flex-direction:column; position:relative; padding:5px 0 0 }
.active,.brand,.price,.eyebrow { color:var(--brand); font-weight:650 }
.badge { position:absolute; top:0; left:55%; font-size:11px; color:white; background:#6234dc; min-width:17px; line-height:17px; border-radius:12px }
.symbol { position:relative; height:20px; width:20px; box-sizing:border-box }
.icon-index { border:2px solid; transform:rotate(45deg) scale(.88); border-radius:6px }
.icon-index::after { content:''; position:absolute; inset:4px; background:currentColor; border-radius:3px }
.icon-list { width:9px; height:9px; border:2px solid; border-radius:3px; margin:0 11px 11px 0; box-shadow:11px 0,0 11px,11px 11px }
.icon-cart { border:2px solid; border-radius:4px 4px 6px 6px; margin-top:5px; height:15px }
.icon-cart::before { width:7px; height:6px; top:-8px; border:2px solid; border-bottom:none }
.icon-profile { border:2px solid; border-radius:10px 10px 3px 3px; height:9px; margin-top:11px }
.icon-profile::before { content:''; position:absolute; top:-13px; left:3px; width:6px; height:6px; border:2px solid; border-radius:50% }
.panel { background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow); overflow:hidden }
.surface-2 .panel,.style-2 .panel { backdrop-filter:blur(16px) }
.campaign { position:relative; display:flex; align-items:center; min-height:226px; padding:0 6%; border-radius:calc(var(--radius) * 1.5); background:linear-gradient(130deg,var(--tint),transparent),var(--panel) }
.campaign-copy { position:relative; z-index:1; padding:24px 0 }
.eyebrow { font-size:.69em; letter-spacing:.17em; display:block; margin-bottom:12px }
.headline { display:block; font-size:clamp(1.55em,7.6vw,3.1em); font-weight:800; line-height:1.18; letter-spacing:-.04em }
.primary { background:var(--brand); color:white; font-weight:650; padding:0 1.1em; border-radius:calc(var(--radius) * .8); box-shadow:0 5px 12px -5px var(--brand) }
.dark .primary { color:#0b0f1a }
.explore { font-size:.86em; margin-top:21px }
.still { position:absolute; width:52%; height:100%; right:0; top:0; background:radial-gradient(ellipse at bottom,var(--accent),transparent 72%) }
.still::before { content:''; position:absolute; width:88%; aspect-ratio:1; border-radius:50%; top:8%; left:8%; background:linear-gradient(150deg,var(--glow),transparent); border:1px solid rgba(255,255,255,.55) }
.plinth { position:absolute; width:88%; height:40%; top:80%; right:3%; background:linear-gradient(90deg,#c8bbef,#faf8ff 25%,#e3e0ff 66%,#9782d5); border-radius:50% 50% 0 0 / 18% 18% 0 0 }
.plinth::before { content:''; position:absolute; width:100%; height:38%; background:linear-gradient(#edeaff,#fff); border-radius:50% }
.still .art { height:100%; width:100%; background:none; transform:translateY(2%) rotate(9deg) scale(1.14) }
.still .cup { width:46%; height:59% }
.still .sleeve { background:linear-gradient(90deg,#7863d2,#c3b6fb 36%,#9986ef 76%,#5b48b8); color:#443887 }
.section { justify-content:space-between; margin:20px 0 12px }
.heading { display:block; font-size:1.26em; font-weight:750; line-height:1.35 }
.secondary { font-size:.85em; color:var(--muted) }
.products { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:calc(var(--space) * .76) }
.inspect,.thumb { display:block; text-align:left; border-radius:0; width:100%; overflow:hidden }
.summary { padding:12px 12px 0; min-width:0 }
.buy-row { justify-content:space-between; padding:3px 8px 8px 12px }
.price { display:block; font-variant-numeric:tabular-nums }
.plus { flex:none; width:38px; min-height:38px; background:var(--tint); color:var(--brand); font-size:1.15em; border-radius:50% }
.description { display:none; margin-top:5px; line-height:1.55 }
.search { height:46px; padding:0 14px; background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); margin-bottom:var(--space); min-width:0; flex:1 }
.art { position:relative; width:100%; aspect-ratio:1.16; overflow:hidden; background:linear-gradient(140deg,#ffeedd,#e8ccba) }
.art-notebook { background:linear-gradient(145deg,#eceaff,#c9c0f4) }
.art-cup { background:linear-gradient(150deg,#e6faf7,#bcdfd9) }
.book,.cup,.bag { position:absolute; top:18%; left:27%; height:64%; width:46%; box-shadow:3px 8px 10px #3a274732,10px 12px 18px #3a274722 }
.book { transform:skewY(-8deg) rotate(-14deg); background:linear-gradient(90deg,#5c4baf,#9481f5 6%,#8070da 9%,#7062ce); border-radius:3% 8% 8% 4%; box-shadow:0 3px #eeeaf9,0 5px #5949ad,3px 11px 15px #3a274750 }
.elastic { position:absolute; width:5%; height:100%; right:10%; background:#40378a; box-shadow:2px 0 3px #211a7236 }
.edition { position:absolute; top:18%; left:16%; color:#f8ebd0; font:600 .69em Georgia,serif }
.cup { width:37%; height:65%; left:32%; top:19%; border-radius:8% 8% 21% 21% / 9% 9% 11% 11%; transform:perspective(140px) rotateX(-8deg); background:linear-gradient(90deg,#c2bab5,#fffcf3 32%,#e7e1da 76%,#a59d97) }
.lid { position:absolute; top:-5%; left:-4%; width:108%; height:13%; border-radius:18% / 40%; background:linear-gradient(90deg,#242337,#58596d,#262538); box-shadow:0 3px 3px #0b0f1a55; border-top:2px solid #686779 }
.lid::before { content:''; position:absolute; left:17%; top:-24%; width:25%; height:28%; border-radius:40% 40% 0 0; background:#343347 }
.sleeve { position:absolute; display:flex; justify-content:center; align-items:center; top:31%; width:104%; left:-2%; height:42%; background:linear-gradient(90deg,#60847d,#b4ded5 36%,#90b9b1 76%,#537a71); color:#30504e; font-size:.56em; font-weight:750; border-radius:6% 6% 14% 14%; box-shadow:0 2px 3px #0b0f1a3b }
.bag { top:34%; height:49%; width:50%; transform:rotate(8deg); background:repeating-linear-gradient(115deg,#ffffff26 0 1px,transparent 1px 3px),linear-gradient(95deg,#baa288,#fff3da 25%,#e7d6ba 84%,#b8a68c); border-radius:3% 3% 10% 10% }
.handles { position:absolute; bottom:94%; left:20%; width:45%; height:48%; border:solid #cfad88; border-width:6px 6px 0; border-radius:50% 50% 0 0 }
.print { position:absolute; width:34%; height:42%; top:33%; left:33%; border-radius:50%; background:linear-gradient(155deg,#e79564 50%,#fff1c6 50% 55%,#c07155 55%) }
.listing,.layout-1 .products,.layout-2 .products { grid-template-columns:minmax(0,1fr) }
.listing .product,.layout-1 .product { position:relative }
.listing .inspect,.layout-1 .inspect { display:grid; grid-template-columns:34% 1fr; align-items:start; min-height:138px }
.listing .art,.layout-1 .product .art { aspect-ratio:auto; height:100%; min-height:138px }
.listing .description,.layout-1 .description,.layout-2 .description { display:block }
.listing .buy-row,.layout-1 .buy-row { position:absolute; bottom:0; right:0; left:34% }
.listing .summary,.layout-1 .product .summary { padding-bottom:51px }
.group,.detail-copy { display:flex; flex-direction:column; gap:var(--space); margin-top:var(--space) }
.detail-copy,.profile,.empty { padding:1.4em }
.detail-copy { margin:0 }
.empty { text-align:center }
.basket-item { padding:10px; flex-wrap:wrap }
.thumb { width:74px; border-radius:var(--radius) }
.basket-item .summary { padding:0; flex:1; min-width:74px }
.stepper { margin-left:auto; gap:6px }
.profile-cart { background:var(--tint) }
@media(min-width:720px) {
  .wrap { padding-left:36px; padding-right:36px }
  .shop-header { min-height:88px }
  .campaign { min-height:268px }
  .still { max-width:430px; right:6% }
  .still .cup { width:26%; left:37% }
  .products { grid-template-columns:repeat(3,minmax(0,1fr)); gap:var(--space) }
  .description { display:block }
  .summary { padding:18px 18px 0 }
  .buy-row { padding:6px 18px 14px }
  .section { margin:18px 0 12px }
  .layout-0 .products:not(.listing) .art { aspect-ratio:1.56 }
  .layout-0 .products:not(.listing) .book { width:34%; left:33% }
  .layout-0 .products:not(.listing) .cup { width:28%; left:36% }
  .layout-0 .products:not(.listing) .bag { width:38%; left:31% }
  .layout-1 .products { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .layout-2 .products { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .layout-1 .inspect { grid-template-columns:30% 1fr }
  .layout-1 .buy-row { left:30% }
  .detail { display:grid; grid-template-columns:50% 1fr; align-items:center }
  .detail-copy { padding:3em }
}
.shade { position:fixed; inset:0; z-index:10; background:rgba(14,13,33,.34); display:flex; justify-content:flex-end }
.drawer { width:400px; max-width:100%; height:100vh; background:var(--solid); animation:arrive var(--motion); overscroll-behavior:contain }
@keyframes arrive { from { transform:translateX(100%) } to { transform:translateX(0) } }
.pref-body { padding:18px 22px calc(36px + env(safe-area-inset-bottom)); font-size:.91em }
.pref-row { justify-content:space-between }
.close { flex:none }
.control { margin-top:23px }
.label { display:block; font-weight:650 }
.options,.swatches { display:flex; position:relative; margin-top:10px }
.segment { background:var(--paper); border:3px solid var(--paper); border-radius:12px }
.slider { height:100%; position:absolute; left:0; top:0; background:var(--solid); border-radius:9px; box-shadow:0 2px 6px #10122917; transition:transform var(--motion) }
.option { flex:1; font-size:.93em; position:relative; flex-direction:column; line-height:1.35; min-width:0; color:var(--muted); min-height:40px }
.chosen { color:var(--brand); font-weight:650 }
.tiles { gap:8px }
.tiles .option { border:1px solid var(--line); padding:9px 2px; gap:6px; border-radius:10px }
.tiles .chosen { border-color:var(--brand); background-color:var(--tint); box-shadow:0 0 0 1px var(--brand) }
.preview { width:62%; height:34px; border-radius:5px; background:var(--paper); border:1px solid var(--line); position:relative; box-sizing:border-box }
.style-tile-0 { background:linear-gradient(145deg,#e5e7ef,#fff) }
.style-tile-1 { background:linear-gradient(145deg,var(--brand),var(--accent)) }
.style-tile-2 { background:linear-gradient(150deg,#dff4ff,#ffe8c9 55%,#a8bece 55% 70%,#617ba8 70%) }
.style-tile-0::after,.style-tile-1::after,.style-tile-2::after,.surface-tile-0::after,.surface-tile-1::after,.surface-tile-2::after { content:''; position:absolute; inset:25% 18%; background:#ffffffd4; border-radius:3px; border:1px solid #24264e1c }
.layout-tile-0 { background:linear-gradient(90deg,transparent 47%,var(--solid) 47% 53%,transparent 53%),linear-gradient(0deg,var(--glow) 45%,transparent 45% 55%,var(--glow) 55%) }
.layout-tile-1 { background:repeating-linear-gradient(var(--glow) 0 8px,var(--solid) 8px 12px) }
.layout-tile-2 { background:linear-gradient(var(--glow) 72%,transparent 72%) }
.surface-tile-1::after { box-shadow:0 4px 6px #16132840 }
.surface-tile-2 { background:linear-gradient(120deg,var(--tint),var(--brand)) }
.surface-tile-2::after { background:#ffffff55; backdrop-filter:blur(8px) }
.radius-tile-0,.radius-tile-1,.radius-tile-2 { width:38px; border:0; background:var(--glow); border-top:2px solid var(--brand); border-left:2px solid var(--brand); border-radius:4px 0 0 }
.radius-tile-1 { border-radius:10px 0 0 }
.radius-tile-2 { border-radius:16px 0 0 }
.swatches { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px }
.swatch { min-height:36px; color:white; font-weight:750; text-shadow:0 1px 4px #12132b; border-radius:9px }
.range { flex:1; min-width:0 }
.select-menu { position:relative; margin-top:8px; --duration:220ms; user-select:none; -webkit-tap-highlight-color:transparent }
[data-motion="reduced"] .select-menu { --duration:0ms }
.menu-dismiss { position:fixed; inset:0; z-index:1 }
.menu-trigger,.menu-item { display:flex; align-items:center; justify-content:space-between; cursor:pointer; padding:0 14px }
.menu-trigger,.menu-list { background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); z-index:2 }
.menu-trigger { position:relative; min-height:44px; transition:border-color var(--duration) var(--ease) }
.menu-trigger:hover,.expanded .menu-trigger { border-color:var(--brand) }
.menu-chevron,.menu-check { flex:none; width:7px; height:7px; border:solid currentColor; border-width:0 2px 2px 0; transform:translateY(-2px) rotate(45deg) }
.menu-chevron { color:var(--muted); transition:transform var(--duration) var(--ease) }
.expanded .menu-chevron { color:var(--brand); transform:translateY(2px) rotate(225deg) }
.menu-check { width:5px; height:11px; margin-right:2px }
.menu-list {
  position:absolute; left:0; right:0; top:calc(100% + 6px); padding:5px; box-shadow:0 10px 32px -8px rgba(15,15,45,.26);
  visibility:hidden; opacity:0; pointer-events:none; transform-origin:top; transform:translateY(-5px) scale(.98);
  transition:opacity var(--duration) var(--ease),transform var(--duration) var(--ease),visibility 0s var(--duration)
}
.above .menu-list { top:auto; bottom:calc(100% + 6px); transform-origin:bottom; transform:translateY(5px) scale(.98) }
.expanded .menu-list { visibility:visible; opacity:1; pointer-events:auto; transform:none; transition-delay:0s }
.surface-2 .menu-list,.style-2 .menu-list { backdrop-filter:blur(20px) }
.menu-item { height:44px; border-radius:calc(var(--radius) * .7) }
.menu-item.selected { color:var(--brand); font-weight:650; background:var(--tint) }
.menu-item.highlighted:not(.selected),.menu-item:hover { background:var(--glow) }
.pref-row .search { margin:0 }
.upload { margin:8px 0 }
@media(prefers-reduced-motion:reduce) {
  .store { --motion:0ms linear }
  .select-menu { --duration:0ms }
  .btn:active { transform:none }
}
`,
};
