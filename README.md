# LZH ♥ LLZ

[一起看圣诞树](https://luolongzan.github.io/lzhwithllz/)

两束星光盘旋而上，树顶亮起时，两个小人就会出现。点小人听他们说话，点树看星光绽放。右上角可以重播动画，也可以开启音乐盒。使用系统的「减少动态效果」时会直接显示完整场景。

## 照片和信件

- 进入「我们的相册」添加照片，点开照片可以填写说明。照片会在浏览器端转为长边不超过 1920 像素的 JPEG，原图请另行保存。
- 点击「打包相册」下载含有照片和说明的 JSON 文件。对方在同一网站点击「导入相册」并选择文件，就可以看到这些照片。相同的照片记录只导入一次。
- 进入「留言信箱」写一封信，选择 LZH 或 LLZ 署名。保存后点「复制分享链接」，对方打开链接时，信会在开场动画结束后出现。点击「收进信箱」可以保存到对方的浏览器。
- 数据存放在当前浏览器的 IndexedDB 中，无自动同步或云端备份。换浏览器、清除网站数据或离开隐私模式可能导致内容不可用。请保留重要照片和信件的副本。
- 链接的片段内含整封信，相册文件内含照片，任何拿到链接或文件的人都能查看。删除本机记录无法撤回已发出的内容。

## 开发

静态 HTML、CSS 和 JavaScript，无构建步骤。在项目目录运行 `python3 -m http.server 8000 --bind 127.0.0.1` 并用浏览器打开 http://127.0.0.1:8000/ 即可预览。GitHub Pages 从 main 分支根目录发布。

## 素材与致谢

- [anvaka/atree](https://github.com/anvaka/atree/tree/ae19c1c9682afe58ddf25dbf28e6907741e700e0) 的双螺旋投影和等距采样算法用于 [开场动画](./scene.js)，添加了逐段点亮、星光、雪花和人物出场效果。[MIT 许可证](./licenses/atree.txt)。
- [缝合像素字体 Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) 的简体中文 12px 比例字体经字符子集化后使用，内部名称为 LZH Winter Pixel。[SIL OFL 1.1](./licenses/fusion-pixel.txt) 和[字形来源许可](./licenses/font-sources/)。
- [场景插画](./ARTWORK.md) 由 OpenAI ImageGen 生成。标题和界面图标是独立的像素 SVG。
- 音乐盒用 Web Audio 合成传统圣诞歌曲《We Wish You a Merry Christmas》的旋律，默认静音。
