export interface Choice {
  value: string | number
  label: string
  ancestors?: string[]
}
export interface Field {
  key: string
  label: string
  type?: 'text' | 'number' | 'password' | 'textarea' | 'select' | 'multiple'
  required?: boolean
  createOnly?: boolean
  options?: Choice[]
  source?: 'departments' | 'roles' | 'posts' | 'menus' | 'dictionaries'
}
export interface Resource {
  title: string
  base: string
  permission: string
  id: string
  search: string
  tree?: { parent: string; order: string }
  columns: { key: string; title: string }[]
  fields: Field[]
  defaults: Record<string, unknown>
}
const status: Field = {
  key: 'status',
  label: '状态',
  type: 'select',
  options: [
    { value: '0', label: '正常' },
    { value: '1', label: '停用' },
  ],
}
const remark: Field = { key: 'remark', label: '备注', type: 'textarea' }
export const resources: Record<string, Resource> = {
  user: {
    title: '人员管理',
    base: '/system/user',
    permission: 'system:user',
    id: 'userId',
    search: 'userName',
    columns: [
      { key: 'userName', title: '账号' },
      { key: 'nickName', title: '姓名' },
      { key: 'email', title: '邮箱' },
      { key: 'status', title: '状态' },
    ],
    defaults: { status: '0', sex: '2', deptId: 100, roleIds: [], postIds: [] },
    fields: [
      { key: 'userName', label: '登录账号', required: true },
      { key: 'nickName', label: '显示姓名', required: true },
      {
        key: 'password',
        label: '初始密码（12–64 位）',
        type: 'password',
        required: true,
        createOnly: true,
      },
      { key: 'deptId', label: '所属组织', type: 'select', source: 'departments', required: true },
      { key: 'roleIds', label: '角色（可多选）', type: 'multiple', source: 'roles' },
      { key: 'postIds', label: '岗位（可多选）', type: 'multiple', source: 'posts' },
      { key: 'email', label: '邮箱' },
      { key: 'phonenumber', label: '手机号' },
      status,
      remark,
    ],
  },
  role: {
    title: '角色权限',
    base: '/system/role',
    permission: 'system:role',
    id: 'roleId',
    search: 'roleName',
    columns: [
      { key: 'roleName', title: '角色名称' },
      { key: 'roleKey', title: '角色标识' },
      { key: 'roleSort', title: '排序' },
      { key: 'status', title: '状态' },
    ],
    defaults: {
      status: '0',
      roleSort: 1,
      dataScope: '1',
      menuCheckStrictly: true,
      deptCheckStrictly: true,
      menuIds: [],
      deptIds: [],
    },
    fields: [
      { key: 'roleName', label: '角色名称', required: true },
      { key: 'roleKey', label: '角色标识', required: true },
      { key: 'roleSort', label: '排序', type: 'number', required: true },
      { key: 'menuIds', label: '授权菜单及操作（可多选）', type: 'multiple', source: 'menus' },
      status,
      remark,
    ],
  },
  dept: {
    title: '公司与组织架构',
    base: '/system/dept',
    permission: 'system:dept',
    id: 'deptId',
    search: 'deptName',
    tree: { parent: 'parentId', order: 'orderNum' },
    columns: [
      { key: 'deptName', title: '组织名称' },
      { key: 'parentId', title: '上级 ID' },
      { key: 'leader', title: '负责人' },
      { key: 'status', title: '状态' },
    ],
    defaults: { parentId: 100, orderNum: 1, status: '0' },
    fields: [
      { key: 'deptName', label: '公司 / 部门名称', required: true },
      {
        key: 'parentId',
        label: '上级组织（顶级可作为公司）',
        type: 'select',
        source: 'departments',
      },
      { key: 'orderNum', label: '排序', type: 'number', required: true },
      { key: 'leader', label: '负责人' },
      { key: 'phone', label: '联系电话' },
      { key: 'email', label: '邮箱' },
      status,
    ],
  },
  menu: {
    title: '菜单管理',
    base: '/system/menu',
    permission: 'system:menu',
    id: 'menuId',
    search: 'menuName',
    tree: { parent: 'parentId', order: 'orderNum' },
    columns: [
      { key: 'menuName', title: '菜单名称' },
      { key: 'shortName', title: '短名' },
      { key: 'path', title: '路由' },
      { key: 'perms', title: '权限标识' },
      { key: 'menuType', title: '类型' },
    ],
    defaults: {
      parentId: 0,
      orderNum: 1,
      menuType: 'C',
      isFrame: '1',
      isCache: '0',
      visible: '0',
      status: '0',
      icon: '#',
      shortName: '',
    },
    fields: [
      { key: 'menuName', label: '菜单名称', required: true },
      { key: 'shortName', label: '侧栏短名（收起轨，≤16）' },
      { key: 'parentId', label: '上级菜单', type: 'select', source: 'menus' },
      {
        key: 'menuType',
        label: '类型',
        type: 'select',
        options: [
          { value: 'M', label: '目录' },
          { value: 'C', label: '页面' },
          { value: 'F', label: '操作按钮' },
        ],
      },
      { key: 'path', label: '路由' },
      { key: 'component', label: '页面组件标识' },
      { key: 'perms', label: '权限标识' },
      { key: 'orderNum', label: '排序', type: 'number', required: true },
      status,
      remark,
    ],
  },
  dict: {
    title: '字典管理',
    base: '/system/dict/type',
    permission: 'system:dict',
    id: 'dictId',
    search: 'dictName',
    columns: [
      { key: 'dictName', title: '字典名称' },
      { key: 'dictType', title: '字典类型' },
      { key: 'status', title: '状态' },
    ],
    defaults: { status: '0' },
    fields: [
      { key: 'dictName', label: '字典名称', required: true },
      { key: 'dictType', label: '字典类型（唯一标识）', required: true },
      status,
      remark,
    ],
  },
  data: {
    title: '字典值',
    base: '/system/dict/data',
    permission: 'system:dict',
    id: 'dictCode',
    search: 'dictLabel',
    columns: [
      { key: 'dictLabel', title: '显示名称' },
      { key: 'dictValue', title: '值' },
      { key: 'dictType', title: '所属字典' },
      { key: 'status', title: '状态' },
    ],
    defaults: { dictSort: 1, status: '0', isDefault: 'N', listClass: 'primary' },
    fields: [
      {
        key: 'dictType',
        label: '所属字典',
        type: 'select',
        source: 'dictionaries',
        required: true,
      },
      { key: 'dictLabel', label: '显示名称', required: true },
      { key: 'dictValue', label: '字典值', required: true },
      { key: 'dictSort', label: '排序', type: 'number', required: true },
      status,
      remark,
    ],
  },
  config: {
    title: '配置管理',
    base: '/system/config',
    permission: 'system:config',
    id: 'configId',
    search: 'configName',
    columns: [
      { key: 'configName', title: '配置名称' },
      { key: 'configKey', title: '键名' },
      { key: 'configValue', title: '值' },
      { key: 'configType', title: '内置' },
    ],
    defaults: { configType: 'N' },
    fields: [
      { key: 'configName', label: '配置名称', required: true },
      { key: 'configKey', label: '键名', required: true },
      { key: 'configValue', label: '配置值', required: true },
      remark,
    ],
  },
  post: {
    title: '岗位管理',
    base: '/system/post',
    permission: 'system:post',
    id: 'postId',
    search: 'postName',
    columns: [
      { key: 'postName', title: '岗位名称' },
      { key: 'postCode', title: '岗位编码' },
      { key: 'postSort', title: '排序' },
      { key: 'status', title: '状态' },
    ],
    defaults: { postSort: 1, status: '0' },
    fields: [
      { key: 'postName', label: '岗位名称', required: true },
      { key: 'postCode', label: '岗位编码', required: true },
      { key: 'postSort', label: '排序', type: 'number', required: true },
      status,
      remark,
    ],
  },
}
