# 敦煌采纹互动项目

这是可本地运行的洞窟全景、纹样采集、试衣间转场和服饰编辑项目。`public` 中包含运行所需的高清全景、视频、10 件服饰及首饰 GLB 模型和空白模板。

## 启动

需要 Node.js 18 或更新版本。在项目目录运行：

```powershell
npm.cmd ci
npm.cmd run dev -- --port 5174 --strictPort
```

打开 <http://127.0.0.1:5174/>。在 Windows PowerShell 中使用 `npm.cmd` 可避开 `npm.ps1` 的脚本执行限制。

## 图片与 3D 生成功能

复制 `.env.example` 为 `.env.local`，填入自己的 `ARK_API_KEY` 和 `HUNYUAN_API_KEY`，然后重新启动开发服务。浏览器只访问本地 Vite 中间件，密钥不会写入前端代码。未配置密钥时，全景、采纹、编辑和已有 GLB 模型预览仍可使用。

`npm.cmd run build` 会生成静态前端到 `dist`。部署生成功能还需要运行 `vite.config.js` 中接入的服务端中间件，单独托管 `dist` 不提供生成接口。

纹样手记存于当前浏览器会话，刷新后清空。编辑页中的「清除」会清空手记素材和所有位置的纹样勾选。
