# 斗鱼甜品叠塔助手

**[点击安装 / 更新甜品叠塔助手](https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js)**

在装有 [Tampermonkey（油猴）](https://www.tampermonkey.net/) 的电脑浏览器中点击上方链接，然后在油猴页面确认安装。可以与 DouyuEx 一起使用。

## 在直播间使用

1. 更新后刷新直播间，手动打开活动并开局。按住 Alt（Mac 用 Option），在游戏里依次右键点选移动蛋糕、塔顶、放置按钮或点击区。助手会在游戏所在的斗鱼网页框架内打开。
2. 点击「启动」。脚本每个动画帧读取两个控件的中心横坐标，根据相对位移预测对齐时刻。提前量默认 0 毫秒。
3. 点击「停止」可随时结束。切换到后台或选中的元素被移除也会停止。每次启动最多发出 15 次点击，请以游戏显示的层数为准。

本版无需共享标签页。适用于蛋糕和塔顶各自有独立网页元素的游戏页面。如果命中 Canvas，面板会显示活动页地址，供定位实际渲染代码。活动实局效果尚未验证。
