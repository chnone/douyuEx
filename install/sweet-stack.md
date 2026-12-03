# 斗鱼甜品叠塔助手

**[点击安装 / 更新甜品叠塔助手](https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js)**

在装有 [Tampermonkey（油猴）](https://www.tampermonkey.net/) 的电脑浏览器中点击上方链接，然后在油猴页面确认安装。可以与 DouyuEx 一起使用。

## 在直播间使用

更新后刷新直播间，打开「甜品叠塔」，正常点击「开始游戏」。助手尝试根据放置按钮、蛋糕的横向运动和塔层位置自动识别控件。若已经开局，可在游戏所在页面从油猴菜单打开助手并点「自动识别」。

每次放置后会重新识别下一层，最多发出 15 次放置点击。切到后台会停止。若未能唯一识别控件，或游戏使用整块 Canvas 绘制，面板会提示识别结果。

本版基于通用网页控件特征，尚未在本次斗鱼活动中验证。
