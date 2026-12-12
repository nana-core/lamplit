# lamplit 演示后端 / demo backend

**中文**

一个零依赖的演示后端：用 Node 自带的 `http` 模块提供 `web/dist` 里构建好的页面，并用编造的数据回答页面要的每一个 `/ui/api/*` 接口（聊天、主页、窗外、书房和阅读页、记忆、德扑、群聊、木木、小黑盒、基底……）。不需要登录，不连任何外部服务；所有状态都在内存里，重启就回到初始样子。聊天里发一句话，DD 会用几句写好的短回复“流式”回你；德扑可以真的打，演示版的 DD 只会过牌和跟注。

```bash
npm run build   # 先构建页面（web/dist）
npm run demo    # 打开 http://127.0.0.1:5480/
npm start       # 构建 + 启动
```

端口用 `PORT=…` 改。数据在 `demo/data/`，都是编的；日期会在启动时挪到今天。

**English**

A zero-dependency demo backend: it serves the built page from `web/dist` with Node's own `http` module and answers every `/ui/api/*` call the page makes with invented data (chat, home, topic cards, bookshelf and reader, memory, poker, group chat, the helper agent, the box, the prompts page…). No login, no external services; all state lives in memory and a restart resets it. Send a chat message and DD streams back one of a few canned short replies; the poker table is playable (the demo DD only checks and calls).

```bash
npm run build   # build the page into web/dist first
npm run demo    # then open http://127.0.0.1:5480/
npm start       # build + run
```

Set `PORT=…` to change the port. Fixtures live in `demo/data/` (all invented); their dates are moved to today at startup. Unknown endpoints answer `404 {"error":"NOT_FOUND"}` and are logged to stderr.
