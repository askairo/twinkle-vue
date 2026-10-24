import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from './stores/session'
import { isDraftRevocation } from './features/designer/drafts'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('./views/LoginView.vue') },
    { path: '/', component: () => import('./layouts/WorkspaceLayout.vue'), children: [
      { path: '', component: () => import('./views/OverviewView.vue'), meta: { title: '工作空间' } },
      { path: 'system/:resource', component: () => import('./views/SystemListView.vue'), meta: { title: '系统管理' } },
      { path: 'workflow', component: () => import('./views/WorkflowView.vue'), meta: { title: '审批查询' } },
      { path: 'applications', component: () => import('./views/ApplicationsView.vue'), meta: { title: '通用申请' } },
      { path: 'definitions', component: () => import('./views/DefinitionsView.vue'), meta: { title: '流程定义' } },
      { path: 'files', component: () => import('./views/FilesView.vue'), meta: { title: '文件存储' } },
      { path: ':pathMatch(.*)*', component: () => import('./views/NotFoundView.vue'), meta: { title: '尚未接入' } },
    ] },
  ],
})

router.beforeEach(async to => {
  if (to.path === '/login') return true
  if (!sessionStorage.getItem('twinkle.token')) return { path: '/login' }
  const session = useSession()
  if (!session.loaded) {
    try { await session.load() } catch { session.clear(); return { path: '/login' } }
  }
  return true
})
router.afterEach(to => { document.title = `Twinkle · ${String(to.meta.title || '登录')}` })
window.addEventListener('storage', event => {
  if (isDraftRevocation(event)) { useSession().clear(false); void router.replace('/login') }
})
window.addEventListener('twinkle:unauthorized', () => {
  useSession().clear()
  void router.replace('/login')
})
