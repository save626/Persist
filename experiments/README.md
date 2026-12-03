# 独立三维与可视化实验

本目录汇总工作区中不属于 Persist 产品主流程的独立 HTML 实验。它们不参与线上 Nginx 路由，也不影响 `app/`、`landing/` 或 `server/`。

| 分类 | 入口 | 内容 |
| --- | --- | --- |
| 行星发动机 | `planetary-engine/行星发动机拆解可视化.html` | 行星发动机结构拆解与可视化实验 |
| 雨夜便利店 | `rain-night-store/雨夜便利店街角.html` | 雨夜便利店街角三维场景；个人首页静帧来源于同一视觉方向 |
| 郑州航海体育场 | `zhengzhou-stadium/郑州航海体育场_复刻.html` | 体育场复刻与信息卡展示 |
| 郑州航海体育场白模 | `zhengzhou-stadium/郑州航海体育场_白模.html` | 早期白模结构稿 |
| 体育场预览图 | `zhengzhou-stadium/previews/` | 白模、内场、日景、夜景与信息卡截图 |

这些 HTML 没有相对路径的本地资源依赖，可直接打开对应文件查看；若文件自身引用公网资源，则仍需联网。

个人首页的三维兜底静帧源图另存于 `design/hero-diorama-fallback.jpg`，实际网站使用带版本名的 `assets/hero-diorama-fallback.v1.jpg`。
