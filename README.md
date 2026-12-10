# gamesallforme

小游戏合集，纯静态网页（HTML / CSS / JavaScript），无需后端，可直接部署到 GitHub Pages 等静态托管。

## 游戏

| 游戏 | 路径 | 说明 |
| --- | --- | --- |
| 数独 | `games/sudoku/` | 四种难度、计时、每局 3 次提示、笔记（备选数字）、撤销、自动存档、最佳纪录 |

## 本地运行

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 添加新游戏

1. 在 `games/<游戏名>/` 下放 `index.html` 及其资源。
2. 在根目录 `index.html` 的游戏列表里加一张卡片。
