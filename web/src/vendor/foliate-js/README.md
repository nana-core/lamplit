foliate-js（https://github.com/johnfactotum/foliate-js，MIT，见 LICENSE），复制自 commit 78914ae（2026-05-01）。
书房阅读页（src/reader/）用它排版 EPUB / MOBI / AZW3 / FB2 / CBZ。只拷了要用的文件；改过的地方：
- view.js：去掉 PDF 分支（pdf.js 要 13MB 的 pdfjs，先不带），TTS（tts.js 没拷）。
