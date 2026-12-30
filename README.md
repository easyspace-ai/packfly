# PackFly · OpenPack Studio

面向中小非标电池包 PACK 厂的接单出图工具：询盘反推 → 选芯排布（拖拽/批量复制）→ 汇流排/BMS/支架/箱体开孔 → DFM 体检 → BOM/阶梯报价 → 演示动画 → 制造交付导出。

## 运行

```bash
bun install
bun run dev        # http://localhost:3000
bun run gate       # typecheck + bun test + build
```

拉代码冲突（多半是 bun.lock 被本地 `bun install` 改写）：不要忽略锁文件，它保证所有人装到同一依赖。正确姿势：

```bash
git restore bun.lock        # 丢弃本地锁文件改动（或 git checkout -- bun.lock）
git pull
bun install --frozen-lockfile
```

若已在冲突状态：`git checkout --theirs bun.lock && git add bun.lock` 后继续。bun 版本建议与 package.json 的 packageManager 一致（1.4.4），版本不同会再生锁文件造成反复冲突。

## 功能

- **排布编辑**：S×P 矩阵/蜂窝错位/多层叠层，单颗与 Shift 批量复制拖拽、整行整列复制、极性翻转、改串组、编号贴纸、碰撞/越界实时反馈
- **电芯库**：21 款（圆柱/方壳/刀片/软包）+ 自定义电芯录入
- **箱体**：参数化尺寸/形态/配色，7 类面板组件任意面贴合 + 越界/重叠/纵深三重校验，6 面开孔可编辑尺寸位置
- **电气**：自动汇流排拓扑、手绘跨接（宽厚/材质/拐点）、BMS 选型与采样线序校验、温升估算
- **支架/包覆**：壁厚/高度/材料参数，包覆三层厚度
- **体检报价**：DFM 6 项真计算，BOM 明细，价格库本地覆盖，阶梯报价
- **演示**：story/orbit/explode 三脚本、电流路径动画、WebM/GIF/PNG 导出
- **交付导出**：分件 STL（zip）、STEP 装配（faceted 壳，非 B-rep）、钣金展开 DXF（矩形六面；异形仓底/盖板+侧壁条逐段，折弯线+开孔）、排布 DXF、SOP 摆芯图 SVG、BOM CSV、报价单 PDF（客户版不含成本）、只读分享链接
- **工程**：多工程本地库、JSON 导入（schema 校验）/导出、bluefly 旧版工程兼容导入

## 说明

- STL/STEP 为包络几何：支架为包络盒、箱体为六面钣金盒，开孔未做布尔切除；加工以展开 DXF 的 CUT 图层为准。
- 展开 DXF 的折弯扣除为报价/激光参考（K 因子 0.44），非钣金厂折弯表；BACK/LEFT/TOP 面折叠后与展开图镜像，非对称开孔下料前核对。异形仓为两件式参考（底/盖板按外轮廓、侧壁条按周长逐段、接缝 V1、凹角内角 >180°），焊接与折弯下料前核对。
- 全部数据存浏览器 localStorage，无后端、无账号。

## 结构

`src/App.tsx` 应用壳与状态 · `src/three/` 3D 视口 · `src/components/` 面板与弹窗 · `src/utils/` 排布/工程计算 · `src/export/` 交付导出纯函数 · `src/data/` 电芯库与价格库 · `src/io/` 导入校验 · `tests/` bun test
