# dsh-web-auth-token-patch

Fix `dsh web` so its launch URL stops changing.

给**本机安装的 dsh** 打一个固定 web launch token 的补丁，并且可以精确回退。不是插件，不改 profile、不注册任何服务——只改一处编译产物里的两条语句。

- 起因：`dsh web` 每次启动都会随机生成 launch token，打印出来的 `?token=...` 每次都变。
- 补丁效果：`processLaunchToken()` 改为读 `DSH_WEB_AUTH_TOKEN`，未设置时仍回退到随机 token。于是 `dsh web` 打印的 URL 每次一样，书签/二维码/脚本都能固定下来。
- 做法：只改一处编译产物里的两条语句。

## 按版本分文件

dsh 还在 pre-stable，这段代码的**位置**随版本变过（函数体本身没变）。所以补丁按 dsh 版本拆成独立的 set：

```
dsh-web-auth-token-patch/
├── patch.mjs                  # CLI：list / status / apply / revert
├── lib/
│   ├── common.mjs             # 定位 dsh 安装、解析目标文件
│   ├── sets.mjs               # 版本 -> set 匹配、extends 链
│   └── runner.mjs             # 锚点校验、原子写入、语法检查、幂等
└── sets/
    └── <set-id>/
        ├── manifest.json      # { versions, extends?, default?, notes? }
        ├── index.mjs          # export const rewrites = [...]
        └── NOTES.md           # 锚点与核对记录（别名 set 可省略）
```

set 里只有**文本**：哪个文件、函数锚点、`original` / `patched` / 能识别的旧变体。写入、校验、回退这些机制都在 `lib/`，所以新增一个 dsh 版本通常不用改代码。

当前覆盖（**只做 rc，不做 alpha**）：

| set | dsh 版本 | 目标文件 |
|---|---|---|
| `0.2.0-rc.1` | 0.2.0-rc.1、0.2.0-rc.2、0.2.1-rc.1 … rc.5、0.2.2-rc.1 … rc.5（共 12 个） | `dsh-client-connection/lib/index.js` |
| `0.3.0-rc.1` | 0.3.0-rc.1 … rc.4（共 4 个） | `dsh-host-authentication-token/lib/index.js` |

分组依据：`processLaunchToken()` 从 0.2.0-rc.1 到 0.3.0-rc.4 函数体逐字节相同，只有所在包变过（上游 `71753fdf91` 把 `BrowserAuth` 搬进了 `dsh-host-authentication-token`）。所以按"代码在哪"分了两代，每代一个 set；同代版本只加 `versions` 一行。核对记录见各 set 的 `NOTES.md`。

alpha 版本（0.1.x、0.2.x-alpha、0.2.3-alpha.*、0.3.0-alpha.1）不在覆盖范围内：`status`/`apply` 会直接报 `no patch set`，需要时临时用 `DSH_REWRITE_FALLBACK=1` 试探，或把版本号加进对应 manifest。

## 用法

```bash
cd dsh-web-auth-token-patch

node patch.mjs list              # 看有哪些 set、各自覆盖哪些版本
node patch.mjs status            # 看当前是 original / patched / unknown
node patch.mjs apply --dry-run   # 只报告，不写文件
node patch.mjs apply             # 打补丁
node patch.mjs revert            # 回退
```

默认自动找安装位置：先看 `PATH` 上的 `dsh`（解析符号链接后向上找 `@deepseek-ai/dsh` 包目录），再看当前 Node 的全局前缀。找不到或有多个安装时用 `--dsh` 指定：

```bash
node patch.mjs status --dsh ~/.nvm/versions/node/<version>/lib/node_modules/@deepseek-ai/dsh
node patch.mjs apply  --dsh ~/.nvm/versions/node/<version>/bin/dsh   # 指 bin 也行
node patch.mjs apply  --set 0.2.0-rc.1                               # 强制某个 set
```

退出码：`0` 成功；`1` 出错（含 `status` 发现 `unknown` 文件形态）。非 `--dry-run` 的 `apply`/`revert` 会打印 set、目标文件和包版本。

## 设置 token

```bash
export DSH_WEB_AUTH_TOKEN='...'
```

- 写进 shell 启动文件即可长期生效；临时试一次就直接前缀。
- 空字符串等同于没设置，仍用随机 token。
- token 内容不限制字符集（URL 侧走 `searchParams.set`，比较按原始字符串），但建议用无空白的随机串，`[A-Za-z0-9_-]` 最稳。
- 打补丁后**重启 `dsh web` 才会生效**；重启后打印的 URL 就是固定的那条。
- 注意：token 会出现在打印的 URL 里，也会在浏览器地址栏出现一次（之后 303 到 `./` 并换成签名 cookie）。别把它当长期共享密码用。

## 为什么没有备份文件

`apply` / `revert` 是一对**精确的文本变换**（含锚点校验），因此：

- 回退只重写 `apply` 写进去的那段代码，不会拿"旧文件"覆盖新版本。
- dsh 升级后 `node_modules` 被整体替换，补丁自然消失，此时 `revert` 只会说 `not patched`，不会误写。
- 若保留一份备份再恢复，升级后就会把旧版本文件盖回新安装目录，那才是真正会搞坏环境的做法。

另外几道保护：

1. 写之前确认函数锚点还在，且语句块没跑出该函数；不匹配就报错退出，一个字节都不写。
2. 原子写入（临时文件 + rename）后用 `node --check` 校验语法，不通过就写回原内容并报错。
3. 幂等：`apply` 只认 `patched` / 旧变体 / `original` 三种已知形态，重复执行不会二次改写。

## 新增一个 dsh 版本

dsh 升级后：

```bash
node patch.mjs status   # 新安装一般是 original
node patch.mjs apply
```

如果 `status`/`apply` 说 `no patch set for dsh <version>` 或 `unknown`，说明这个版本还没有 set（不是工具坏了）。**不要强行改**，按下面加一个 set：

1. 试跑现成的 set，看锚点是否还对得上：

   ```bash
   DSH_REWRITE_FALLBACK=1 node patch.mjs status   # 会用标记 default 的 set 试探
   ```

2. **锚点没变** → 加一个别名 set，不复制代码：

   ```sh
   mkdir sets/<new-version>
   cat > sets/<new-version>/manifest.json <<'EOF'
   { "versions": ["<new-version>"], "extends": "<existing-set-id>" }
   EOF
   ```

3. **锚点或文件路径变了** → 复制最接近的 set，改 `versions` 和 `file`，按新产物调整锚点文本，去掉 `extends`：

   ```sh
   cp -r sets/<closest> sets/<new-version>
   # 改 index.mjs 里的 file / functionAnchor / original / patched
   ```

   变量查不到就 `grep -n "processLaunchToken" <dsh>/node_modules/@deepseek-ai/<pkg>/lib/index.js`。

4. 在 `NOTES.md` 里记下核对日期、包版本和函数体 hash，然后跑 `status` / `apply --dry-run` 确认每个 set 都报 `would rewrite`。

判断"锚点没变"最省事的办法：比对函数体

```bash
node -e 'const s=require("node:fs").readFileSync(process.argv[1],"utf8");
const i=s.indexOf("function processLaunchToken(owner) {");
console.log(s.slice(i, s.indexOf("\n}", i)+2))' <目标文件>
```

两个版本输出一致就只需别名。

## 兜底

`revert` 报 `unknown`（比如手动改过这个文件），最干净的做法是重装同版本：

```bash
npm i -g @deepseek-ai/dsh@<version>      # 当前 npm latest 是 0.3.0-rc.4
```

## 兼容

- 兼容本工具 2026-12 之前的旧形态（没有 marker 行、当时还读 `DSH_WEB_TOKEN` 别名）：`status` 显示 `patched (legacy variant)`，`apply` 会升级成当前形态，`revert` 能还原成原始两行。这个识别块只为迁移保留，新补丁只读 `DSH_WEB_AUTH_TOKEN`。
- 全局安装目录属主不是自己时会报 `EACCES`，按提示 `chown` 或 `sudo`。

## 为什么必须改编译产物

dsh 的 token 插件（`@deepseek-ai/dsh-host-authentication-token`）没有提供指定固定 token 的入口：它的 `Config` 只有 cookie 生命周期、登出策略、realm 这些字段，包内也不读任何环境变量，`processLaunchToken()` 直接随机生成。所以只能改这两条语句。

副作用要知道：补丁改的是 `node_modules` 里的文件，dsh 升级会整体替换掉，需要重新 `apply`。

## 许可证

MIT，见 [LICENSE](LICENSE)。
