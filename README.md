# gamesallforme

https://firemoon411.github.io/gamesallforme/
小游戏合集，纯静态网页（HTML / CSS / JavaScript），无需后端，可直接部署到 GitHub Pages 等静态托管。

## 游戏

| 游戏 | 路径 | 说明 |
| --- | --- | --- |
| 数独 | `games/sudoku/` | 四种难度、计时、每局 3 次提示、笔记（备选数字）、撤销、自动存档、最佳纪录 |
| 方块消除 | `games/blocks/` | 下落方块消行，等级加速、暂存、下一个预览、落点投影、最高分；键盘和触屏操作 |
| 叠叠消 | `games/stack/` | 层叠图形方块三消：点没被压住的方块放进 7 格槽位，凑齐 3 个消除；关卡递进、撤销/移出/洗牌道具；手机可玩 |
| 贪吃蛇 | `games/snake/` | 吃果子变长，三档速度、穿墙/撞墙两种边界、限时金果、暂停、按难度保存最高分；键盘、滑动和屏幕方向键 |

## 本地运行

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 添加新游戏

1. 在 `games/<游戏名>/` 下放 `index.html` 及其资源。
2. 在根目录 `index.html` 的游戏列表里加一张卡片。
