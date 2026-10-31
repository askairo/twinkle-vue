import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/profile-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
// Keep network code out of these pure mapping/security tests.
const source = (
  await fs.readFile(new URL('../src/api/profile.ts', import.meta.url), 'utf8')
).replace(
  "import { request, ApiError } from './client'",
  'const request=()=>{}; class ApiError extends Error{}',
)
await fs.writeFile(
  new URL('profile.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { profileInput, profilePayload, avatarFileId, profileApi } = await import(
  new URL('profile.mjs', folder).href
)
test('profile payload excludes identity/password/role fields even when mixed into input', () => {
  assert.deepEqual(
    profilePayload({
      nickName: ' Name ',
      email: ' a@example.invalid ',
      phonenumber: ' 5550100 ',
      sex: '0',
      userId: '1',
      userName: 'root',
      password: 'not-sent',
      roleIds: [1],
      status: '0',
    }),
    { nickName: 'Name', email: 'a@example.invalid', phonenumber: '5550100', sex: '0' },
  )
})
test('profile normalization preserves optional clears and safely normalizes sex', () => {
  assert.deepEqual(profileInput(), { nickName: '', email: '', phonenumber: '', sex: '2' })
  assert.equal(profilePayload({ nickName: '', email: '', phonenumber: '', sex: 'forged' }).sex, '2')
})
test('profile update rejects blank nickname and server-field length overflow before any network request', async () => {
  const valid = { nickName: 'Fixture', email: '', phonenumber: '', sex: '2' }
  await assert.rejects(profileApi.update({ ...valid, nickName: '   ' }), /昵称/)
  for (const [field, length] of [
    ['nickName', 31],
    ['email', 51],
    ['phonenumber', 12],
  ])
    await assert.rejects(profileApi.update({ ...valid, [field]: 'x'.repeat(length) }), /长度/)
  await profileApi.update(valid)
})
test('private avatar IDs remain exact strings and use only the known local object route', () => {
  assert.equal(avatarFileId('/oss/getObject?fileId=9007199254740993'), '9007199254740993')
  assert.equal(avatarFileId('/api/oss/getObject?fileId=abc-123'), 'abc-123')
})
test('remote/executable/credential-bearing avatar URLs are never requested', () => {
  for (const value of [
    'https://remote.invalid/photo',
    '//remote.invalid/photo',
    'javascript:alert(1)',
    'data:image/svg+xml,test',
    '/oss/getObject?fileId=1&token=secret',
    '/other?fileId=1',
    '/oss/getObject?fileId=../other',
  ])
    assert.equal(avatarFileId(value), undefined)
})
