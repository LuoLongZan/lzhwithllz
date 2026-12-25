#!/usr/bin/env bash
# 网页和相册云函数一起发布。只在已绑定的腾讯云中国站免费工作区更新现有生产项目。
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")" && pwd -P)"
command -v node >/dev/null || { echo '请安装 Node.js' >&2; exit 1; }
command -v makers >/dev/null || { echo '请运行 npm install -g @edgeone/makers' >&2; exit 1; }

work="$(mktemp -d "${TMPDIR:-/tmp}/llzwithlzh.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
# 避免读取项目目录里的 .env 或 .edgeone 关联，使用 CLI 的用户级登录。
cd "$work"
unset MAKERS_API_TOKEN EDGEONE_PAGES_API_TOKEN MEMORIES_DEPLOY_KEY
mkdir dist
node --check "$root/scene.js"
node --check "$root/memories.js"
node - "$root" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = process.argv[2];
const files = [
  'index.html','style.css','scene.js','memories.js',
  'memories/index.json','edgeone.json','cloud-functions/go.mod','cloud-functions/go.sum','cloud-functions/api/memories.go',
  ...['camera.svg','fir.webp','fusion.woff2','greeting.svg','heart.svg',
      'letter.svg','music.svg','mute.svg','night.webp','pair.webp',
      'portrait.webp','replay.svg','star.svg'].map(x => 'assets/'+x),
  'licenses/atree.txt','licenses/fusion-pixel.txt',
  'licenses/font-sources/ark-pixel/OFL.txt','licenses/font-sources/cubic-11/OFL.txt',
  'licenses/font-sources/galmuri/LICENSE.txt',
];
let size=0;
for (const file of files) {
  const source=path.join(root,file), target=path.join('dist',file);
  const stat=fs.lstatSync(source);
  if (fs.realpathSync(source)!==source || !stat.isFile() || !stat.size || stat.size>25*1024*1024)
    throw new Error('无效文件或链接 '+file);
  if (!/\.(webp|woff2)$/.test(file) &&
      /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:AKID[A-Za-z0-9]{28,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{50,})/.test(fs.readFileSync(source,'utf8')))
    throw new Error('文件可能包含私钥或访问凭证，已停止发布 '+file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(source,target);
  size+=stat.size;
}
for (const entry of files.slice(0,4)) {
  const text=fs.readFileSync(path.join('dist',entry),'utf8');
  for (const [asset] of text.matchAll(/assets\/[\w./-]+/g))
    if (!files.includes(asset)) throw new Error('请检查部署清单中缺失的资源 '+asset);
}
console.log('已检查 '+files.length+' 个网站和云函数文件，共 '+size+' 字节。');
function query(...args) {
  try {
    return JSON.parse(execFileSync('makers',[...args,'--json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
  } catch {
    throw new Error('无法查询工作区或项目，请检查网络并运行 makers login --site china');
  }
}
if (!query('whoami').authenticated) throw new Error('请先运行 makers login --site china');
const spaces=query('workspace','list');
const ws=spaces.workspaces.find(w=>w.id===spaces.active);
if (!ws || ws.region!=='china' || ws.planType!=='plan-free' || ws.status!=='Active' || !ws.usable)
  throw new Error('当前工作区不符合中国站、免费、已启用的要求，已停止。');
const project=query('project','get','--project-id','makers-2czejchhzxtu');
if (project.ProjectId!=='makers-2czejchhzxtu' || project.Name!=='llzwithlzh' ||
    project.ZoneId!==ws.id || project.Area!=='overseas' ||
    project.Provider!=='Upload' || project.IsAgent)
  throw new Error('项目、工作区、加速区域或上传类型不匹配，已停止。');
console.log('中国站 · 免费 · 全球（不含中国大陆） · '+project.Name+' · 生产环境');
NODE
# 仅在临时目录中构建，保留线上同步接口。链接项目时跳过环境变量同步。
export PATH="$HOME/Library/Caches/lzhwithllz/go/bin:$PATH"
command -v go >/dev/null || { echo '构建云函数需要 Go 1.26 或更高版本。' >&2; exit 1; }
export GOPROXY="${GOPROXY:-https://goproxy.cn,https://proxy.golang.org,direct}"
cd dist
workspace='zone-3z1blqs5t1le'
makers link --mode link_existing --name llzwithlzh --skip-env-sync \
  --workspace "$workspace" --expected-workspace "$workspace"
# CLI 会给预览链接附加短期签名。终端和流水线日志只显示无参数地址。
makers deploy --name llzwithlzh --workspace "$workspace" --area overseas --env production --skip-ai-gateway-sync 2>&1 \
  | sed -E 's#(https?://[^[:space:]?]+)\?[^[:space:]]+#\1#g'
printf '\n正式访问地址\n  https://llzwithlzh.cn/\n  https://www.llzwithlzh.cn/\n'
