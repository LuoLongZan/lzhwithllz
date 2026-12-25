# LZH ♥ LLZ

[一起看圣诞树](https://luolongzan.github.io/lzhwithllz/)

两束星光盘旋而上，树顶亮起时，两个小人就会出现。点小人听他们说话，点树看星光绽放。右上角可以重播动画，也可以开启音乐盒。使用系统的「减少动态效果」时会直接显示完整场景。

## 公开相册和信箱

[圣诞小镇](https://llzwithlzh.cn/) 和 [GitHub Pages](https://luolongzan.github.io/lzhwithllz/) 共用一份相册和信箱。无需登录，任何人都能查看、上传、编辑和删除。LZH 与 LLZ 仅用作署名。

- 在「我们的相册」选照片后会直接公开。点开照片可以保存说明、下载或删除。照片会转成最长边不超过 1920 像素的 JPEG，请另存原图。
- 在「留言信箱」选择署名，写好信后点「公开寄出」。复制分享链接可以直达信件。编辑后，同一个链接会显示新内容。
- 打开列表、切回页面或恢复网络时会自动读取最新内容。列表保持可见时每 15 秒检查一次。修改同一条记录发生冲突时，返回列表再打开，可查看对方的新版。
- 每次保存都会提交到公开 GitHub 仓库。删除会同步到全部设备，旧版本仍保留在 Git 历史里。请勿上传敏感内容。旧浏览器里已有的数据不会自动上传。

## 开发与发布

前端是静态 HTML、CSS 和 JavaScript，GitHub Pages 从 `main` 根目录发布。两站通过腾讯云 EdgeOne Makers 的 `/api/memories` 云函数访问同一分支。每次保存都是一次普通 Git 提交，无需手动重新部署。数据在 `memories/index.json` 和 `memories/photos/`。云函数短暂缓存最新版本。同步服务不可用时，页面提示当前只显示静态快照。

云函数在 `cloud-functions/api/memories.go`。它只处理照片、说明和信件，写入前检查尺寸、文本长度和版本。当前相册限制为 500 张、存量图片总计 64 MiB，信箱限制为 2000 封。云函数的专用部署密钥仅授权此仓库，在生产环境中通过 `MEMORIES_DEPLOY_KEY` 配置。不要把私钥写进仓库或前端。

- 本地测试需要 Go 1.26 或更高版本和 Git。在 `cloud-functions` 目录执行 `go test ./...`，测试使用独立的临时 Git 仓库。
- 腾讯云发布时一并构建站点、`edgeone.json`、`cloud-functions/go.mod`、`cloud-functions/go.sum` 和 `cloud-functions/api/memories.go`，使用 Makers CLI 的构建部署模式。单独上传静态目录会导致写入接口下线。
- GitHub Pages 可独立更新静态页面。发布新代码前先同步远端 `main`，避免覆盖网站写入的照片与信件。

## 素材与致谢

- [anvaka/atree](https://github.com/anvaka/atree/tree/ae19c1c9682afe58ddf25dbf28e6907741e700e0) 的双螺旋投影和等距采样算法用于 [开场动画](./scene.js)，添加了逐段点亮、星光、雪花和人物出场效果。[MIT 许可证](./licenses/atree.txt)。
- [缝合像素字体 Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) 的简体中文 12px 比例字体经字符子集化后使用，内部名称为 LZH Winter Pixel。[SIL OFL 1.1](./licenses/fusion-pixel.txt) 和[字形来源许可](./licenses/font-sources/)。
- [场景插画](./ARTWORK.md) 由 OpenAI ImageGen 生成。标题和界面图标是独立的像素 SVG。
- 音乐盒用 Web Audio 合成传统圣诞歌曲《We Wish You a Merry Christmas》的旋律，默认静音。
