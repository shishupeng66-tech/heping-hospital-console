模型品牌图标来自LobeHub lobe-icons（MIT），仅用于标识对应厂商/模型，不代表合作或背书。
来源：https://github.com/lobehub/lobe-icons/tree/master/packages/static-svg/icons
以本地SVG加载并使用当前主题颜色，不在页面运行时请求外部CDN。许可见同目录LICENSE。

小红书标识单独来自Simple Icons（CC0）：https://github.com/simple-icons/simple-icons/blob/develop/icons/xiaohongshu.svg ，许可见SIMPLE-ICONS-LICENSE。

2026-12-16：扩展 Gemini、Claude、Kimi、智谱及 MiniMax，并保存上游提供的 `*-color.svg` 原色资源。所有文件随应用本地发布；主题模式使用单色SVG蒙版，原色模式使用上游原色文件（OpenAI及小红书采用单色标识）。模型图标经 `src/components/icons.tsx` 统一导出 `AIModelIcon`，可按 `model`、`variant="theme"|"brand"`、`size` 复用。未知型号使用工作台通用图标。
