import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findProject, findPlatform, findFile } from './model.js';
import { encSeg, dirNamesOfVid } from './diff.js';

/**
 * 生成位置的路径解析。
 *
 * 这段逻辑原本放在 AiWorkspace 组件里；这里用同样的步骤在纯 JS 下复算，
 * 目的是锁定「目录 + 文件名 → 平台相对路径」的规则，避免编码/层级出错
 * （编码错了会让后端把它当成另一条路径，写进错误的项目）。
 */

// 与 AiWorkspace 中 toCascaderValue / parseCascaderValue 一致
function parseCascaderValue(value) {
  const seg = String(value || '').split(':');
  const kind = seg[0];
  if (kind === 'pr') return { prid: seg[1] || null, pid: null, vid: null, fid: null };
  if (kind === 'p') return { prid: seg[1] || null, pid: seg[2] || null, vid: null, fid: null };
  if (kind === 'v') return { prid: seg[1] || null, pid: seg[2] || null, vid: seg[3] || null, fid: null };
  if (kind === 'f') return { prid: seg[1] || null, pid: seg[2] || null, vid: seg[3] || null, fid: seg[4] || null };
  return { prid: null, pid: null, vid: null, fid: null };
}

/** 复算 AiWorkspace 的 resolvedTarget（保持与组件内实现一致）。 */
function resolveTarget(domain, selValue, newFileName) {
  const sel = parseCascaderValue(selValue);
  const pr = findProject(domain, sel.prid);
  if (!pr) return null;
  const names = [pr.name];
  if (sel.pid) {
    const p = findPlatform(domain, sel.prid, sel.pid);
    if (p) {
      names.push(p.name);
      if (sel.vid) {
        const dirs = dirNamesOfVid(domain, sel.prid, sel.pid, sel.vid);
        if (dirs && dirs.length) names.push(...dirs);
      }
    }
  }
  let file = '';
  if (sel.fid) {
    const f = findFile(domain, sel.prid, sel.pid || null, sel.vid || null, sel.fid);
    if (f) file = f.name;
  }
  if (!file) file = String(newFileName || '').trim();
  if (!file) return { sel, file: '', label: names.join(' / ') + ' / （未填写文件名）', rel: '', missing: true };
  return {
    sel,
    file,
    label: [...names, file + '.csv'].join(' / '),
    rel: [...names.map(encSeg), encSeg(file)].join('/'),
    missing: false,
  };
}

function makeDomain() {
  return {
    _uid: 100,
    projects: [{
      id: 'n1', name: '趣耕田', files: [],
      platforms: [{
        id: 'n2', name: '小程序', files: [],
        versions: [{
          id: 'n3', name: 'v1.2', files: [{ id: 'n4', name: '农场通知', cases: [] }],
          folders: [{
            id: 'n5', name: '农事管理', files: [{ id: 'n6', name: '已有用例', cases: [{ id: 'n7', name: '旧用例' }] }],
            folders: [],
          }],
        }],
      }],
    }],
  };
}

test('选中目录 + 新文件名 → 路径含项目/平台/版本/文件名', () => {
  const domain = makeDomain();
  const r = resolveTarget(domain, 'v:n1:n2:n3', 'AI生成-农场通知');
  assert.equal(r.missing, false);
  assert.equal(r.label, '趣耕田 / 小程序 / v1.2 / AI生成-农场通知.csv');
  // rel 不含扩展名：writeFileToPath 写入时统一补 .csv
  assert.equal(r.rel, [encSeg('趣耕田'), encSeg('小程序'), encSeg('v1.2'), encSeg('AI生成-农场通知')].join('/'));
});

test('选中深层子目录 → 路径包含子目录层级', () => {
  const domain = makeDomain();
  const r = resolveTarget(domain, 'v:n1:n2:n3/n5', '深层用例');
  assert.equal(
    r.rel,
    [encSeg('趣耕田'), encSeg('小程序'), encSeg('v1.2'), encSeg('农事管理'), encSeg('深层用例')].join('/'),
  );
  assert.ok(r.label.includes('农事管理'));
});

test('选中已有文件 → 用该文件名，忽略新文件名输入', () => {
  const domain = makeDomain();
  const r = resolveTarget(domain, 'f:n1:n2:n3/n5:n6', '别的新名字');
  assert.equal(r.file, '已有用例');
  assert.equal(
    r.rel,
    [encSeg('趣耕田'), encSeg('小程序'), encSeg('v1.2'), encSeg('农事管理'), encSeg('已有用例')].join('/'),
  );
});

test('未选项目 → 返回 null（不允许写入）', () => {
  const domain = makeDomain();
  assert.equal(resolveTarget(domain, '', '随便'), null);
});

test('选了目录但没填文件名 → missing 为 true，提示补文件名', () => {
  const domain = makeDomain();
  const r = resolveTarget(domain, 'v:n1:n2:n3', '   ');
  assert.equal(r.missing, true);
  assert.equal(r.rel, '');
  assert.ok(r.label.includes('未填写文件名'));
});

test('含特殊字符的名称按段编码，不与路径分隔符混淆', () => {
  const domain = makeDomain();
  const r = resolveTarget(domain, 'v:n1:n2:n3', 'a/b 测试#1');
  // 文件名里的 / 与 # 必须被编码，否则会被后端当成多层路径
  // 文件名整体作为一段编码：/ 与 # 必须被转义，否则会被后端当成多层路径
  assert.equal(
    r.rel,
    [encSeg('趣耕田'), encSeg('小程序'), encSeg('v1.2'), encSeg('a/b 测试#1')].join('/'),
  );
  assert.ok(r.rel.includes('a%2Fb'));
  assert.ok(!r.rel.includes('/a/b'));
});
