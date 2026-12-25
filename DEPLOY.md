# 更新圣诞小镇

正式地址为 [llzwithlzh.cn](https://llzwithlzh.cn/) 和 [www.llzwithlzh.cn](https://www.llzwithlzh.cn/)。两个域名都指向腾讯云中国站的 EdgeOne Makers 免费项目 `llzwithlzh`，使用直接上传，生产环境加速区域为全球（不含中国大陆，`overseas`）。

## 平时更新

在项目根目录修改网页后执行

```bash
bash deploy.sh
```

脚本使用本地文件更新 Makers，浏览器登录过期时重新执行 `makers login --site china`。脚本不会提交或推送 Git。要更新 GitHub Pages，请另外将网页改动推送到 `LuoLongZan/lzhwithllz` 的 `main`，先同步远端以保留线上新增的照片和留言。

HTML、CSS、JS、图片和字体由静态托管提供。相册和信箱共用项目内已有的 Go 云函数 `/api/memories`，数据存放在公开 GitHub 仓库。访客无需登录即可增删改查，删除后的内容可能保留在 Git 历史中。日常发照片、写信无需部署。

## 换电脑时

安装 Node.js、npm 和 Go 1.26 或更高版本。本机已验证 Node.js 25.4.0、Go 1.26.12 和 Makers CLI 1.0.5。

```bash
npm install -g @edgeone/makers
makers login --site china
makers whoami
makers workspace list
bash deploy.sh
```

脚本核对中国站、免费套餐、项目和区域，仅将清单中的文件复制到临时目录并构建。新增静态资源时请更新 `deploy.sh` 内的文件清单。保留生产环境中已有的 `MEMORIES_DEPLOY_KEY`，凭证仅在平台托管。请勿将密钥写入仓库。单独上传静态目录会使同步接口下线。

## 域名与 HTTPS

[Makers 域名管理](https://console.cloud.tencent.com/edgeone/makers/zone-3z1blqs5t1le/makers-2czejchhzxtu/domain) 已绑定两个生产域名。DNSPod 免费版使用默认线路，TTL 为 600 秒。

| 主机记录 | 类型 | 记录值 |
| --- | --- | --- |
| `@` | CNAME | `llzwithlzh.cn.pages.dnsoe4.com` |
| `www` | CNAME | `www.llzwithlzh.cn.pages.dnsoe5.com` |
| `edgeonereclaim` | TXT | 已填写根域名归属验证值，保留原记录 |
| `edgeonereclaim.www` | TXT | 已填写 www 归属验证值，保留原记录 |

两站均使用 [平台免费证书](https://cloud.tencent.com/document/product/1552/127407)，自动续期。HTTP 用 301 跳转到同一域名的 HTTPS，保留路径和查询参数。重新绑定时以控制台当次返回的值为准。中国大陆访问 [平台预置域名](https://llzwithlzh-xlpzwjkm.edgeone.dev/) 可能返回 401，详见 [预置域名访问规则](https://edgeone.cloud.tencent.com/pages/document/175191784523485184)。请用上面的正式地址分享和验收。

## 发布后核对

预期依次看到 HTTP 301、HTTPS 200 和接口 200。

```bash
for host in llzwithlzh.cn www.llzwithlzh.cn; do
  curl -sSIL "http://$host/" | grep -iE '^(HTTP/|location:)'
  curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' "https://$host/api/memories"
done
```

打开网页，等人物出场后试一下音乐、相册和留言信箱。若出现离线提示，先检查同步接口和 Makers 生产环境配置。
