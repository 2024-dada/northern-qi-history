# 北齐高家皇室怪异史 · 人物图谱与生存闯关

中国历史概论课程交互网页：以变态程度色阶可视化北齐（550—577）高氏皇室三代核心成员的史载异行，涵盖二十六则人物猎奇故事、北齐兴衰编年、特征与成因剖析、五人纯文言 AI 角色对话、《越过宫门》全屏生存闯关游戏，以及汇总于网站底部的 64 条正史古籍原文依据总录。

- 在线主站：https://2024-dada.github.io/northern-qi-history/
- 生存闯关：https://2024-dada.github.io/northern-qi-history/survival.html
- 项目仓库：https://github.com/2024-dada/northern-qi-history

## 2026-12-08 主站全面整合更新

1. **主站裁剪与升级**：移除旧主站《帝怒之后》的四案导读、16 张动画卡、41 条检索面板与讲解石视频页，将《北齐高家皇室怪异史》四大分页（人物图谱、北齐兴衰、特征与成因、史料说明）正式升格为网站根首页 `index.html`（原 `beipi/` 与 `webpage/` 自动无损跳转首页）。
2. **全站古籍原文核校与底部总录**：对照识典古籍与《北齐书》《北史》《魏书》《隋书》《资治通鉴》录文，逐句修正了人物简介、故事与彩蛋中的失实混淆表述（如纠正高洋“杀弟烹食”为铁笼火焚二弟与刳食路晖礼、高演害高殷为进鸩不从后扼杀、高孝琬“倒鞭挝之”为倒持马鞭击打而非倒吊、高纬筑西鄙城删去无据的“一次射死数百人”、祖珽“髻藏金叵罗”实载《北齐书·祖珽传》等）。所有正史书名卷篇、文言原文摘录与识典古籍入口统一收纳于网站最底部《全站古籍原文依据总录》（共 64 条），正文保持整洁不杂乱。
3. **《越过宫门》游戏、UI 画质中心与古风雅乐合入**：
   - 顶部导航栏与人物图谱页漆黑鎏金宫门横幅均直达《越过宫门》（`survival.html`），游戏内返回入口与 41 条史料索引无缝联动回主站底部原文总录。
   - 完整迁移 9 款主题画卷（含邺城青绿重彩宫阙画卷）、实时动态气象舞台（`stage-bg.js`）、四档渲染画质引擎与排版设置中心（`theme.js` / `polish.css`），五档变态程度红阶在深浅各色主题下均保持清晰高对比。
   - 主站背景音乐更换为舒缓悦耳的古风二胡竹笛曲 PeriTune《Taohua（桃花）》（[出处](https://peritune.com/?p=6292) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），保留 Web Audio 合成木鱼与丝弦点击音效开关；游戏内继续使用 PeriTune《Wuxia》（[出处](https://peritune.com/blog/2018/06/24/wuxia/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。

## 主要文件结构

| 文件 | 用途 |
| --- | --- |
| `index.html` | 主站首页（人物图谱、二十六则人物故事、五人 AI 文言对话、北齐兴衰、特征与成因、史料说明及底部原文总录） |
| `sources-compendium.js` | 全站 64 条正史古籍书名卷篇、文言原文摘录、异文说明与识典古籍链接数据 |
| `survival.html` / `survival.css` / `survival.js` / `survival-engine.js` / `survival-hazards.js` / `survival-audio.js` | 《越过宫门》独立全屏生存闯关游戏及三档难度、九种兵器、预判 AI 与本机排行榜 |
| `theme.js` / `theme.css` / `theme-landscapes.css` / `polish.css` / `stage-bg.js` / `stage-bg.css` | 九主题画卷、实时动态景深舞台、四档画质与字号排版统一设置中心 |
| `music.js` / `music.css` / `ui-sound.js` / `assets/gufeng-taohua.mp3` | 主站古风雅乐《桃花》渐入渐出播放控制与界面点击合成音效 |
| `build.ps1` | 刷新 `index.html` 与 `survival.html` 静态资源版本号并同步生成游戏史料索引 |
