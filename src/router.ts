import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from './stores/session'
import { isDraftRevocation } from './features/designer/drafts'
import { getToken, isTokenClearedEvent } from './features/auth/token'
import { workspace } from './features/workspace/runtime'
import { workspaceLeaves, hasBizExampleMenu } from './features/workspace/model'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('./views/LoginView.vue') },
    {
      path: '/',
      component: () => import('./layouts/WorkspaceLayout.vue'),
      children: [
        {
          path: '',
          component: () => import('./views/OverviewView.vue'),
          meta: { title: '工作空间' },
        },
        {
          path: 'system/dict/data/:dictId',
          component: () => import('./views/SystemListView.vue'),
          meta: { title: '字典值', resource: 'data' },
        },
        {
          path: 'system/job/log',
          component: () => import('./views/JobLogView.vue'),
          meta: { title: '调度日志' },
        },
        {
          path: 'system/job',
          component: () => import('./views/JobScheduleView.vue'),
          meta: { title: '定时任务' },
        },
        {
          path: 'system/:resource',
          component: () => import('./views/SystemListView.vue'),
          meta: { title: '系统管理' },
        },
        {
          path: 'workflow',
          component: () => import('./views/WorkflowView.vue'),
          meta: { title: '审批查询' } /* left nav removed; route kept */,
        },
        {
          path: 'memos',
          component: () => import('./views/MemosView.vue'),
          meta: { title: '备忘' },
        },
        {
          path: 'biz-examples',
          component: () => import('./views/BizExamplesView.vue'),
          meta: { title: '业务功能示例' },
          children: [
            {
              path: 'new',
              component: () => import('./views/BizExampleEditView.vue'),
              meta: { title: '新增业务单据' },
            },
            {
              path: ':id/edit',
              component: () => import('./views/BizExampleEditView.vue'),
              meta: { title: '编辑业务单据' },
            },
            {
              path: ':id',
              component: () => import('./views/BizExampleDetailView.vue'),
              meta: { title: '业务单据详情' },
            },
          ],
        },
        {
          path: 'definitions',
          component: () => import('./views/DefinitionsView.vue'),
          meta: { title: '流程定义' },
        },
        {
          path: 'files',
          component: () => import('./views/FilesView.vue'),
          meta: { title: '文件存储' },
        },
        {
          path: 'exports',
          component: () => import('./views/ExportsView.vue'),
          meta: { title: '导出中心' },
        },
        {
          path: ':pathMatch(.*)*',
          component: () => import('./views/NotFoundView.vue'),
          meta: { title: '尚未接入' },
        },
      ],
    },
  ],
})

router.beforeEach(async to => {
  if (to.path === '/login') return true
  if (!getToken()) return { path: '/login' }
  const session = useSession()
  if (!session.loaded) {
    try {
      await session.load()
    } catch {
      session.clear()
      return { path: '/login' }
    }
  }
  const allowed = workspaceLeaves()
    .filter(
      menu =>
        (!menu.permission || session.can(menu.permission)) &&
        (!menu.bizExample || hasBizExampleMenu(session.menus)) &&
        (!menu.reports || session.exportsEnabled),
    )
    .map(menu => menu.path)
  workspace.ensure(session.user!.userId, allowed, to.path)
  return true
})
router.afterEach((to, _from, failure) => {
  if (!failure && to.path !== '/login') workspace.accept(to)
  document.title = `Twinkle · ${String(to.meta.title || '登录')}`
})
window.addEventListener('storage', event => {
  if (isDraftRevocation(event) || isTokenClearedEvent(event)) {
    useSession().clear(false)
    void router.replace('/login')
  }
})
window.addEventListener('twinkle:unauthorized', () => {
  useSession().clear()
  void router.replace('/login')
})
