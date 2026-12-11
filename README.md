# gamesallforme

https://firemoon411.github.io/gamesallforme/
小游戏合集，纯静态网页（HTML / CSS / JavaScript），无需后端，可直接部署到 GitHub Pages 等静态托管。

## 游戏

| 游戏 | 路径 | 说明 |
| --- | --- | --- |
| 数独 | `games/sudoku/` | 四种难度、计时、每局 3 次提示、笔记（备选数字）、撤销、自动存档、最佳纪录 |
| 下落方块 | `games/blocks/` | 下落方块消行，等级加速、暂存、下一个预览、落点投影、最高分；键盘和触屏操作 |
| 堆叠三消 | `games/stack/` | 层叠图形方块三消：点没被压住的方块放进 7 格槽位，凑齐 3 个消除；关卡递进、撤销/移出/洗牌道具；手机可玩 |
| 贪吃蛇 | `games/snake/` | 吃果子变长，三档速度、穿墙/撞墙两种边界、限时金果、暂停、按难度保存最高分；键盘、滑动和屏幕方向键 |
| 2048 | `games/merge/` | 滑动合并数字：相同数字相撞翻倍，目标拼出 2048 后可继续；分数和最高分本地保存、撤销一步、自动存档；方向键/WASD 和触屏滑动 |
| 交换三消 | `games/match/` | 8×8 交换相邻图案，横竖连成 3 个及以上消除；条纹块/炸弹、关卡目标分+步数、提示和自动洗牌 |

## 手机 / 电脑布局

每个页面右上角（手机布局在页面底部）有「布局：自动 / 手机 / 电脑」切换，选择存在浏览器 localStorage 里，全站共用。
默认「自动」：屏幕宽度 ≥ 900px 且用鼠标时用电脑布局（横向排版、更大的棋盘、显示键盘操作提示），否则用手机布局。

共用代码在 `assets/layout.js`、`assets/layout.css`；页面 CSS 用 `html.layout-desktop` 写电脑布局的样式。新游戏页面在 `<head>` 里引入这两个文件即可。

## 本地运行

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 添加新游戏

1. 在 `games/<游戏名>/` 下放 `index.html` 及其资源。
2. 在根目录 `index.html` 的游戏列表里加一张卡片。
3. 在游戏页 `<head>` 引入 `../../assets/layout.css` 和 `../../assets/layout.js`，并用 `html.layout-desktop` 写电脑布局样式（可选加一个 `.keys-help` 键盘提示块）。
