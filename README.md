# 数字孪生城市虚拟仿真实验

在 Chrome 或 Edge 打开 [index.html](index.html) 即可进入实验首页。页面使用原生 HTML、CSS、JavaScript 和随项目提供的 Three.js r186。运行时可离线使用。

## 实验

- **数字孪生城市搭建（第 1–10 步）**。在与教学街区配准的仿真航拍底图上选定测区，导入资料、校核坐标、布点和航拍，练习影像匹配、成果生成、精度核验和对象建档。
- **多源数据融合（第 11–16 步）**。在两栋居民楼、两个路口和一处河岸的现场模拟照片中用红框选出设备，识别成功后点击“完成”，地图显示设备图标，右侧台账逐行登记五台设备，逐台关联并接入观测。先对传感器读数和视频帧去重、补缺并按秒对齐，再提取公园东南路口的车辆特征，按来源与位置生成 A、B、C 三个数据集。
- **智能态势感知（第 17–20 步）**。核对东岸居民楼同一探测器的温度和烟感，按公园东南路口三个时间窗的车速判断拥堵，再用河道西岸同一监测点的水尺读数和岸面刻度判断积水。下一时刻设备离线时记录为未知。最后任选一个场景移除一项观测，重跑判断并提交复验报告。

场景包含中央湖泊公园、河道、两岸街区和跨河桥梁。街区使用 Three.js 实时绘制，可拖动旋转、滚轮缩放。观测窗口采用教学样本；视频车辆、烟雾状态及传感器观测均采用离线教学模拟。切换方案可先预览场景，完成工作台操作后应用结果。

查看已完成的早期步骤可以回看当时的城市状态。应用更改后的前序配置时，会提示重新执行受影响的后续步骤。模块、步骤、草稿及已应用配置保存在本机浏览器。首页可在确认后从空场景重做。

## 实验空间正式接入

本课程 APPID 为 `110582`，后端访问 `https://www.ilab-x.com/open/api/v2/`。学生从实验空间点击“我要做实验”，根路径和 `/entry` 均支持带 ticket 进入。服务端换票成功后设置站内会话并跳转到干净的首页地址。学生按实验空间账号恢复进度，第 20 步完成后可以回传成绩、查询结果、上传不超过 5 MiB 的 PDF。本校学生直接访问首页即可进行全部实验，同一浏览器保存并恢复进度，完成后可导出结果。直接访问不会使用已有的实验空间 Cookie，也不会向实验空间回传。

### 在已有 Cloudflare Pages 项目发布

1. 在项目根目录运行 `node scripts/build-pages.cjs`。产物 `dist/` 包含网页、资源和单文件 `_worker.js`。无需安装构建依赖。
2. 在 Cloudflare 控制台创建 D1 数据库（例如 `digitalcity-ilab`）。打开该库的 Console，执行 [schema.sql](cloudflare/schema.sql) 中的建表语句。可逐条执行。
3. 打开 **Workers & Pages → digitalcity-ideal → Settings → Bindings**，在 Production 添加 D1 database 绑定，变量名为 `DB`，选择上一步的数据库。
4. 在 Production 的 Variables and Secrets 添加 Secret，名称为 `ILAB_SECRET`，值填本课程当前的正式密钥。Worker 在运行时从该绑定读取密钥。可选变量 `ILAB_TITLE` 用于指定回传的课程名称。
5. 在 Production 的 **Runtime / Compatibility** 设置支持 Node.js 的兼容日期及标志，例如兼容日期 `2025-09-01` 并开启 `nodejs_compat`。Worker 使用内建 `node:crypto` 生成接口要求的 MD5 签名。
6. 在同一 Pages 项目创建新的生产部署。Direct Upload 项目上传整个 `dist/` 的内容，确保 `index.html` 和 `_worker.js` 位于上传根目录。Git 集成项目设置构建命令 `node scripts/build-pages.cjs`，输出目录 `dist`。数据库绑定配置后重新部署。
7. 无痕打开 `https://digitalcity-ideal.pages.dev/api/ilab/session` 应收到 HTTP 200 和 `{"connected":false,"attempt":null}`。从正式课程新点击“我要做实验”，带票据的请求应返回 303，跳转到首页后会话中的 `connected` 为 true。保存一个步骤后重新进入，同一学生应恢复相同的 `originId` 和进度。完成真实实验后，按该 `originId` 在实验空间查询成绩，再核对 PDF 上传回执。

接口规范见[实验空间正式接入](https://www.ilab-x.com/wiki/v2#2-2)、[换票](https://www.ilab-x.com/wiki/v2#5)和[成绩回传](https://www.ilab-x.com/wiki/v2#6)。线上错误提示区分票据过期、签名不匹配和站内接口异常。学生浏览器只接收站内会话。构建过程无需提供密钥。对外提供学生访问网址，发布时使用 Pages 的 Worker 部署方式。

### 本机运行

直接打开 HTML 可以使用本机演示进度。在任意安装 Node.js 20 或更新版本的电脑上，进入项目目录执行 `node local-server.cjs` 即可运行本校入口，无需配置密钥。需要在本机联调实验空间时，通过服务进程的环境变量 `ILAB_SECRET` 提供凭据。本地入口为 `http://127.0.0.1:4173/entry`，仅供同一台电脑使用。可通过 `PORT` 和 `ILAB_STATE_FILE` 调整端口和本地数据文件。

运行 `node --test scripts/*.test.cjs` 验证课程操作、签名与回传结构。Node.js 22.13 或更新版本可另运行 `node --test scripts/pages.test.mjs`，用 SQLite 和模拟的实验空间响应验证部署包内的 Worker。

街区由 city-simulation.js 生成，city-view.js 负责渲染、相机和设备取景。Three.js 的许可见 [MIT 许可](assets/vendor/THREE-LICENSE.txt)。
