# 服务器优选工具

一个简化版的Cloudflare Workers优选工具，用来生成订阅链接。

GitHub: https://github.com/byJoey/yx-auto

## 主要功能

- 优选域名：内置了一些常用的优选域名
- 优选IP：从wetest.vip获取动态IP，支持IPv4/IPv6
- GitHub优选：可以从GitHub仓库拉取IP列表
- 多协议支持：VLESS、Trojan、VMess
- 多客户端格式：Clash、Surge、Quantumult X等
- 运营商筛选：可以按移动/联通/电信筛选
- 国家/地区筛选：可按国家码（US/JP/SG…）筛选优选IP，自动识别 LAX/SJC/HKG 等机房码
- XHTTP传输：可切换 XHTTP（默认仍是 WebSocket），支持上下行分离（上行/下行走不同地址）

## 部署

1. 去Cloudflare Dashboard，找到Workers & Pages
2. 创建个新Worker
3. 把`_worker.js`的代码复制进去
4. 保存部署就完事了

## 使用

打开你的Worker地址，会看到一个界面：

1. 填域名和UUID
2. 选协议（VLESS/Trojan/VMess）
3. 选客户端类型
4. 点按钮生成订阅链接

就这么简单。

## 订阅链接格式

生成的链接大概长这样：
```
https://your-worker.workers.dev/{UUID}/sub?domain=your-domain.com&epd=yes&epi=yes&egi=yes
```

可以通过`&target=`参数指定输出格式：
- `base64` - 默认格式
- `clash` - Clash配置
- `surge` - Surge配置  
- `quantumult` - Quantumult配置

## URL参数

所有配置都通过URL参数控制，不需要环境变量。

主要参数：
- `domain` - 你的域名（必填）
- `epd` - 启用优选域名（默认yes）
- `epi` - 启用优选IP（默认yes）
- `egi` - 启用GitHub优选（默认yes）
- `piu` - 自定义IP来源URL（可选）
- `ev` - 启用VLESS（默认yes）
- `et` - 启用Trojan（默认no）
- `mess` - 启用VMess（默认no，注意不是vm，会被屏蔽）
- `ipv4/ipv6` - IP版本选择（默认都开启）
- `ispMobile/ispUnicom/ispTelecom` - 运营商筛选（默认都开启）
- `cc` - 国家/地区筛选（可选，不传=不筛选），例如 `cc=US` 或 `cc=US,JP,SG`
- `target` - 输出格式（base64/clash/surge/quantumult）
- `path` - 自定义路径（默认`/`）

国家/地区筛选（`cc`）说明：

- 按节点名里标注的国家码或机房码筛选。`cc=US` 会同时匹配 `US`、`LAX`、`SJC`、`SEA` 这类美国机房码，不用自己换算
- 支持中文地区名（如 `cc=US` 也能匹配节点名里的「美国」）
- 多个代码用逗号/空格/分号分隔，如 `cc=US,JP,SG`，命中任意一个即保留
- 筛选语义与「运营商选择」一致：**只排除明确标了其它地区的节点**。节点名里完全不带地区标记的（如某些自建节点源），无法判断归属会原样保留，不会被误删
- 若候选全部标注了其它地区、筛选后一条不剩，则返回空列表（提示该组合没有可用节点），不会把不匹配的节点退回
- 第三方列表常在字母间插入零宽字符（`U\u200bS\u200b`），已做清理，不影响匹配

XHTTP 相关参数（不传 `xt` 则完全沿用原来的 WebSocket 行为）：

- `xt` - 设为 `1` 或 `yes` 启用 XHTTP 传输
- `xmode` - XHTTP 模式：`auto`（默认）/`stream-up`/`packet-up`/`stream-one`，需与服务端入站一致
- `xsplit` - 设为 `1` 启用上下行分离（必须同时提供 `xdown`）
- `xdown` - 下行地址（域名或 IP，可写成 `host:port`），上下行分离时必填
- `xdownport` - 下行端口（默认 443）
- `xdownhost` - 下行 Host 头（默认同下行地址）
- `xdownsni` - 下行 TLS SNI（默认同下行 Host，证书必须匹配）
- `xdownpath` - 下行路径（默认同上行路径）
- `xdownmode` - 下行 XHTTP 模式（默认跟随上行）

示例（上行走 Cloudflare、下行走 CloudFront）：

```
https://your-worker.workers.dev/{UUID}/sub?domain=proxy.example.com&xt=1&xmode=stream-up&path=/CloudFront/&xsplit=1&xdown=d111111abcdef8.cloudfront.net&xdownsni=d111111abcdef8.cloudfront.net&xdownpath=/CloudFront/
```

## 注意事项

- 这只是一个订阅生成工具，不提供代理服务
- 生成的节点需要配合你自己的服务器使用
- UUID必须是标准格式（xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx）
- VMess参数用的是`mess`不是`vm`，因为`vm`会被某些地方屏蔽
- **XHTTP 需要客户端支持**：Xray-core 1.8.16+、mihomo（Clash.Meta）1.19+、sing-box 目前不支持 XHTTP
- **`stream-one` 不能做上下行分离**，因为它上下行共用一条连接；面板选中 stream-one 时会自动禁用分离开关
- **Surge 不支持 XHTTP**，选择 Surge 输出时会自动跳过 XHTTP 节点；Quantumult X 同理只保留 ws 节点
- 上下行分离时，下行不通会导致整个节点不可用（客户端先建下行连接再建上行），排查时请先确认 `xdown` 地址可达、证书与 SNI 匹配
- **优选列表自动去重**：同一个 `ip:port` 只保留一个节点。重复时优先保留节点名里**不带广告标记**（`BestCF.pages.dev`、`分享免费优选网` 等）的那条——因为各类优选源习惯把推广行塞在首行/末行。若某个 `ip:port` 只出现过一次，即使名字带广告标记也会保留，不会被误删。
- **`path` 必须与服务端入站一致**，改过入站的 XHTTP 路径（如 `/CloudFront/` → `/Cloudflare/`）后记得同步这里的 `path` 参数，否则生成出来的节点全部 404

