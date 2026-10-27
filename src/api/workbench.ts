import {request,ApiError} from './client'
export type BusinessType='supplier'|'application'
export type TodoAction='approve'|'resubmit'
export interface TodoItem {action:TodoAction;label:string;count:number}
export interface TodoGroup {businessType:BusinessType;businessName:string;actions:TodoItem[]}
/** Reject partial/unknown/zero entries rather than misrepresenting them as a successful empty inbox. */
function validate(data:TodoGroup[]|undefined):TodoGroup[]{
 const bad=()=>new ApiError('待办数据不完整，请重新读取。',502)
 if(!Array.isArray(data))throw bad()
 const businesses=new Set<string>()
 for(const group of data){
  if(!group||!['supplier','application'].includes(group.businessType)||businesses.has(group.businessType)||!Array.isArray(group.actions)||!group.actions.length)throw bad()
  businesses.add(group.businessType);const actions=new Set<string>()
  for(const item of group.actions){if(!item||!['approve','resubmit'].includes(item.action)||actions.has(item.action)||!Number.isSafeInteger(item.count)||item.count<=0)throw bad();actions.add(item.action)}
 }
 return data
}
export const workbenchApi={
 async available(signal?:AbortSignal){const data=(await request<{enabled:boolean;version:number}>('/workbench/capabilities',{signal})).data;return data?.enabled===true&&Number.isInteger(data.version)&&data.version>=2},
 async summary(signal?:AbortSignal):Promise<TodoGroup[]>{return validate((await request<TodoGroup[]>('/workbench/todos',{signal})).data)}
}
