import type { ApiResult } from './client'
import type { User } from './session'

export interface RoleOption {
  roleId: number | string
  roleName: string
}
export interface PostOption {
  postId: number | string
  postName: string
}
export interface TreeOption {
  id: number | string
  label: string
  children?: TreeOption[]
}

/** System editor field maps are selected by the existing resource registry; extras are explicit. */
export interface SystemEditorResponse extends ApiResult<Record<string, unknown>> {
  roles?: RoleOption[]
  posts?: PostOption[]
  roleIds?: (number | string)[]
  postIds?: (number | string)[]
}
/** Checked menu IDs remain top-level; no response flattening or inferred nesting. */
export interface RoleMenuResponse extends ApiResult<void> {
  checkedKeys?: (number | string)[]
  menus?: TreeOption[]
}
export interface RoleDeptResponse extends ApiResult<void> {
  checkedKeys?: (number | string)[]
  depts?: TreeOption[]
}
export interface UserRoleResponse extends ApiResult<void> {
  user: User | null
  roles: RoleOption[]
}
