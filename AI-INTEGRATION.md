# 编辑服饰 AI 二创

项目内的生成规则在 `skills/dunhuang-pattern-transfer/SKILL.md`，由 `server/motif-templates.js` 执行。它按用户提供的新版 skill 调整到当前编辑页：“采集纹样”就是全局素材池，不增加另一组素材按钮；各位置勾选的是优先使用的主纹样；三处“纹样大小”独立保存，作为大小而非密度传入提示词。

## 图片生成

首次点击“确认搭配”或首次提交“描述修改”，前端把当前品类、采集纹样、分区勾选、各位置大小、配色和用户描述发给 `/api/design3d/jobs`。五个需要版型参考的品类（男士帽饰、男士袍服、男士官服、女士曲裾、女士襦裙）还会从 `public/editor/templates/` 读取用户提供的对应空白模板，在**本次请求**中发送。服务端不自行读取模板。其他五个配饰品类不发送模板。

同一品类已经生成过设计图后，再提交“描述修改”，前端传上一轮任务 ID。服务端读取该任务保存的设计图，把它放在即梦输入图片的首位，再放本次模板（需要时）与全部采集纹样，并把新描述写进提示词。前端不把用户的描述当作已经完成的修改；生成成功后才展示新图。项目按 Seedream 5.5 最多 10 张参考图做请求校验；超过上限会提示用户，不会悄悄丢弃纹样。

生成图先展示给用户。只有点击“3D 展示”才调用混元 `hy-3d-3.6`；不点击则不会启动 3D 任务。生成的 GLB 在中央预览区旋转查看，原模型仍可切回。

## 本地运行

在 `.env.local` 配置 `ARK_API_KEY=...` 与 `HUNYUAN_API_KEY=...`，然后在项目根目录运行 `npm.cmd run dev -- --port 5174 --strictPort`。密钥只由本地服务端读取。`npm.cmd run build` 只输出静态前端；正式部署还需要运行 `server/design3d.js` 的 Node 接口。

接口：`GET /api/design3d/health`、`POST /api/design3d/jobs`、`GET /api/design3d/jobs/:id`、`POST /api/design3d/jobs/:id/convert`、`GET /api/design3d/assets/:id.png|.glb`。图片和模型写到被 Git 忽略的 `.generated-ai/`；进程重启会失去任务状态。图片超过 6 MB 或 GLB 超过 100 MB 会报错。

新版 skill 提及的素材相似度、重绘幅度和模板参考强度属于设计目标。当前对接的 [火山方舟图片生成接口](https://docs.volcengine.com/docs/ark/image-generation-api?lang=zh)没有确认可用于 Seedream 5.5 的同名独立数值参数，因此代码通过提示词表达这些意图，没有发送未经文档确认的字段。
