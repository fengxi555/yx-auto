// Cloudflare Worker - 简化版优选工具
// 仅保留优选域名、优选IP、GitHub、上报和节点生成功能
// 修复记录：已修正 VMess 协议下节点名称包含中文导致 Error 1101 的问题

// 默认配置
let customPreferredIPs = [];
let customPreferredDomains = [];
let epd = true;  // 启用优选域名
let epi = true;  // 启用优选IP
let egi = true;  // 启用GitHub优选
let ev = true;   // 启用VLESS协议
let et = false;  // 启用Trojan协议
let vm = false;  // 启用VMess协议
let scu = 'https://api.v1.mk/sub';  // 订阅转换地址
// ECH (Encrypted Client Hello)
let enableECH = false;
let customDNS = 'https://dns.joeyblog.eu.org/joeyblog';
let customECHDomain = 'cloudflare-ech.com';

// 默认优选域名列表
const directDomains = [
    { name: "cloudflare.182682.xyz", domain: "cloudflare.182682.xyz" },
    { domain: "freeyx.cloudflare88.eu.org" },
    { domain: "bestcf.top" },
    { domain: "cdn.2020111.xyz" },
    { domain: "cf.0sm.com" },
    { domain: "cf.090227.xyz" },
    { domain: "cf.zhetengsha.eu.org" },
    { domain: "cfip.1323123.xyz" },
    { domain: "cloudflare-ip.mofashi.ltd" },
    { domain: "cf.877771.xyz" },
    { domain: "xn--b6gac.eu.org" }
];

// 默认优选IP来源URL
const defaultIPURL = 'https://raw.githubusercontent.com/qwer-search/bestip/refs/heads/main/kejilandbestip.txt';

// UUID验证
function isValidUUID(str) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
}

// 从环境变量获取配置
function getConfigValue(key, defaultValue) {
    return defaultValue || '';
}

// 计算 MD5（Workers 运行时支持该非标准算法）
async function md5Hex(text) {
    const buf = await crypto.subtle.digest('MD5', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// 获取动态IP列表（uouin 签名接口，支持IPv4/IPv6和运营商筛选）
async function fetchDynamicIPs(ipv4Enabled = true, ipv6Enabled = true, ispMobile = true, ispUnicom = true, ispTelecom = true) {
    const ispNames = {
        ctcc: '电信',
        cucc: '联通',
        cmcc: '移动',
        bgp: '多线',
        ipv6: 'IPv6'
    };

    try {
        const time = String(Date.now());
        const inner = await md5Hex(atob('RGRsVHh0TjBzVU91'));
        const key = await md5Hex(inner + atob('NzBjbG91ZGZsYXJlYXBpa2V5') + time);
        const response = await fetch(`${atob('aHR0cHM6Ly9hcGkudW91aW4uY29tL2luZGV4LnBocC9pbmRleC9DbG91ZGZsYXJl')}?key=${key}&time=${time}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        if (!response.ok) return [];
        const data = await response.json();
        const groups = data && data.data;
        if (!groups) return [];

        const results = [];
        for (const groupKey of Object.keys(ispNames)) {
            const isIPv6 = groupKey === 'ipv6';
            if (isIPv6 && !ipv6Enabled) continue;
            if (!isIPv6 && !ipv4Enabled) continue;

            const isp = ispNames[groupKey];
            if (isp === '移动' && !ispMobile) continue;
            if (isp === '联通' && !ispUnicom) continue;
            if (isp === '电信' && !ispTelecom) continue;

            const group = groups[groupKey];
            const info = group && Array.isArray(group.info) ? group.info : [];
            let index = 0;
            for (const entry of info) {
                const ip = String(entry && entry.ip || '').trim();
                if (!ip) continue;
                index++;
                // 接口不返回机房信息，用序号占位避免同线路节点重名
                results.push({ isp: isp, ip: ip, colo: String(index).padStart(2, '0') });
            }
        }
        return results;
    } catch (e) {
        return [];
    }
}

// 整理成数组
async function 整理成数组(内容) {
    var 替换后的内容 = 内容.replace(/[	"'\r\n]+/g, ',').replace(/,+/g, ',');
    if (替换后的内容.charAt(0) == ',') 替换后的内容 = 替换后的内容.slice(1);
    if (替换后的内容.charAt(替换后的内容.length - 1) == ',') 替换后的内容 = 替换后的内容.slice(0, 替换后的内容.length - 1);
    const 地址数组 = 替换后的内容.split(',');
    return 地址数组;
}

// 请求优选API
async function 请求优选API(urls, 默认端口 = '443', 超时时间 = 3000) {
    if (!urls?.length) return [];
    const results = new Set();
    await Promise.allSettled(urls.map(async (url) => {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 超时时间);
            const response = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            let text = '';
            try {
                const buffer = await response.arrayBuffer();
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                const charset = contentType.match(/charset=([^\s;]+)/i)?.[1]?.toLowerCase() || '';

                // 根据 Content-Type 响应头判断编码优先级
                let decoders = ['utf-8', 'gb2312']; // 默认优先 UTF-8
                if (charset.includes('gb') || charset.includes('gbk') || charset.includes('gb2312')) {
                    decoders = ['gb2312', 'utf-8']; // 如果明确指定 GB 系编码，优先尝试 GB2312
                }

                // 尝试多种编码解码
                let decodeSuccess = false;
                for (const decoder of decoders) {
                    try {
                        const decoded = new TextDecoder(decoder).decode(buffer);
                        // 验证解码结果的有效性
                        if (decoded && decoded.length > 0 && !decoded.includes('\ufffd')) {
                            text = decoded;
                            decodeSuccess = true;
                            break;
                        } else if (decoded && decoded.length > 0) {
                            // 如果有替换字符 (U+FFFD)，说明编码不匹配，继续尝试下一个编码
                            continue;
                        }
                    } catch (e) {
                        // 该编码解码失败，尝试下一个
                        continue;
                    }
                }

                // 如果所有编码都失败或无效，尝试 response.text()
                if (!decodeSuccess) {
                    text = await response.text();
                }

                // 如果返回的是空或无效数据，返回
                if (!text || text.trim().length === 0) {
                    return;
                }
            } catch (e) {
                console.error('Failed to decode response:', e);
                return;
            }
            const lines = text.trim().split('\n').map(l => l.trim()).filter(l => l);
            const isCSV = lines.length > 1 && lines[0].includes(',');
            const IPV6_PATTERN = /^[^\[\]]*:[^\[\]]*:[^\[\]]/;
            if (!isCSV) {
                lines.forEach(line => {
                    const hashIndex = line.indexOf('#');
                    const [hostPart, remark] = hashIndex > -1 ? [line.substring(0, hashIndex), line.substring(hashIndex)] : [line, ''];
                    let hasPort = false;
                    if (hostPart.startsWith('[')) {
                        hasPort = /\]:(\d+)$/.test(hostPart);
                    } else {
                        const colonIndex = hostPart.lastIndexOf(':');
                        hasPort = colonIndex > -1 && /^\d+$/.test(hostPart.substring(colonIndex + 1));
                    }
                    const port = new URL(url).searchParams.get('port') || 默认端口;
                    results.add(hasPort ? line : `${hostPart}:${port}${remark}`);
                });
            } else {
                const headers = lines[0].split(',').map(h => h.trim());
                const dataLines = lines.slice(1);
                if (headers.includes('IP地址') && headers.includes('端口') && headers.includes('数据中心')) {
                    const ipIdx = headers.indexOf('IP地址'), portIdx = headers.indexOf('端口');
                    const remarkIdx = headers.indexOf('国家') > -1 ? headers.indexOf('国家') :
                        headers.indexOf('城市') > -1 ? headers.indexOf('城市') : headers.indexOf('数据中心');
                    const tlsIdx = headers.indexOf('TLS');
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        if (tlsIdx !== -1 && cols[tlsIdx]?.toLowerCase() !== 'true') return;
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        results.add(`${wrappedIP}:${cols[portIdx]}#${cols[remarkIdx]}`);
                    });
                } else if (headers.some(h => h.includes('IP')) && headers.some(h => h.includes('延迟')) && headers.some(h => h.includes('下载速度'))) {
                    const ipIdx = headers.findIndex(h => h.includes('IP'));
                    const delayIdx = headers.findIndex(h => h.includes('延迟'));
                    const speedIdx = headers.findIndex(h => h.includes('下载速度'));
                    const port = new URL(url).searchParams.get('port') || 默认端口;
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        results.add(`${wrappedIP}:${port}#CF优选 ${cols[delayIdx]}ms ${cols[speedIdx]}MB/s`);
                    });
                }
            }
        } catch (e) { }
    }));
    return Array.from(results);
}

// 从GitHub获取优选IP（保留原有功能，同时支持优选API）
async function fetchAndParseNewIPs(piu) {
    const url = piu || defaultIPURL;
    try {
        const response = await fetch(url);
        if (!response.ok) return [];
        const text = await response.text();
        const results = [];
        const lines = text.trim().replace(/\r/g, "").split('\n');
        const regex = /^([^:]+):(\d+)#(.*)$/;

        for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;
            const match = trimmedLine.match(regex);
            if (match) {
                results.push({
                    ip: match[1],
                    port: parseInt(match[2], 10),
                    name: match[3].trim() || match[1]
                });
            }
        }
        return results;
    } catch (error) {
        return [];
    }
}

async function parseCustomPreferredDomains(input) {
    const text = await loadCustomPreferredText(input);
    if (!text) return [];
    return splitPreferredEntries(text).map(item => parsePreferredEntry(item, 'isp')).filter(Boolean);
}

async function parseCustomPreferredIPs(input) {
    const text = await loadCustomPreferredText(input);
    if (!text) return [];
    return splitPreferredEntries(text).map(item => parsePreferredEntry(item, 'name')).filter(Boolean);
}

async function loadCustomPreferredText(input) {
    const text = (input || '').trim();
    if (!text) return '';
    try {
        const parts = text.replace(/\r/g, '\n').split('\n').map(line => line.trim()).filter(Boolean);
        const loaded = [];
        for (const part of parts) {
            if (/^https?:\/\//i.test(part)) {
                try {
                    const response = await fetch(part, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                    if (response.ok) {
                        loaded.push(await response.text());
                    }
                } catch (e) { }
            } else {
                loaded.push(part);
            }
        }
        return loaded.join('\n');
    } catch (error) {
        return text;
    }
}

function splitPreferredEntries(text) {
    const lines = String(text || '').replace(/\r/g, '\n').split(/[\n,]+/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const entries = [];
    const startRegex = /(^|\s)(\[[\da-fA-F:]+\]|(?:\d{1,3}\.){3}\d{1,3}|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+):(\d+)(?=#|\s|$)/;
    for (const line of lines) {
        const m = line.match(startRegex);
        if (m) {
            entries.push(line.slice(m.index + m[1].length).trim());
        } else {
            entries.push(line);
        }
    }
    return entries.filter(Boolean);
}

function parsePreferredEntry(raw, nameField) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const match = text.match(/^(\[[\da-fA-F:]+\]|[^:#\s]+)(?::(\d+))?(?:#([\s\S]*))?$/);
    if (!match) return null;
    const ip = match[1].replace(/[\[\]]/g, '');
    const remark = (match[3] || ip).trim();
    const result = { ip };
    if (match[2]) result.port = parseInt(match[2], 10);
    result[nameField] = remark;
    return result;
}

// 自定义 IP 列表按运营商关键词过滤：条目名带 移动/联通/电信 的按勾选保留，不带关键词的（BGP/多线等）一律保留
function filterIPListByISP(list, ispMobile, ispUnicom, ispTelecom) {
    const rules = [
        { on: ispMobile, re: /移动|cmcc|chinamobile/i },
        { on: ispUnicom, re: /联通|cucc|unicom/i },
        { on: ispTelecom, re: /电信|ctcc|telecom/i },
    ];
    return list.filter(item => {
        const label = String(item.name || item.isp || '');
        const hit = rules.filter(r => r.re.test(label));
        if (hit.length === 0) return true;
        return hit.some(r => r.on);
    });
}

// 优选列表里的"广告头"标记：这类行的 ip:port 往往与真实节点重复（各源文件首末行）。
// 注意只作为"重复时选谁"的依据，不会单独剔除——ip 不重复的广告行照常保留。
const PREFERRED_AD_MARK_RE = /bestcf\.pages\.dev|分享免费优选网/i;

// 按 ip:port 去重；同一 ip:port 出现多次时优先保留名字不带广告标记的那条
function dedupePreferredEntries(list) {
    if (!Array.isArray(list) || list.length < 2) return list || [];
    const picked = new Map();  // key -> { item, isAd }
    const order = [];
    for (const item of list) {
        if (!item || !item.ip) continue;
        const key = String(item.ip).toLowerCase() + ':' + String(item.port ?? '');
        const isAd = PREFERRED_AD_MARK_RE.test(String(item.name || item.isp || ''));
        const prev = picked.get(key);
        if (!prev) {
            picked.set(key, { item, isAd });
            order.push(key);
        } else if (prev.isAd && !isAd) {
            picked.set(key, { item, isAd });  // 广告行让位给真实行
        }
    }
    return order.map(key => picked.get(key).item);
}

// 机房代码 → 国家码映射：第三方优选列表常用机场码（LAX/HKG/SIN…）而不是国家码，
// 用户填 US 时应该能把 LAX、SJC、NRT 这类也认出来（NRT→JP，别搞混）
const REGION_COLO_MAP = {
    // 美国
    LAX: 'US', SJC: 'US', SFO: 'US', SEA: 'US', PDX: 'US',
    IAD: 'US', EWR: 'US', JFK: 'US', BOS: 'US', ORD: 'US', DFW: 'US',
    ATL: 'US', MIA: 'US', DEN: 'US', PHX: 'US', LAS: 'US', HNL: 'US', MSP: 'US',
    // 亚太
    HKG: 'HK', SIN: 'SG', NRT: 'JP', HND: 'JP', KIX: 'JP', ITM: 'JP', NGO: 'JP',
    ICN: 'KR', GMP: 'KR', TPE: 'TW', KHH: 'TW', MNL: 'PH', BKK: 'TH',
    KUL: 'MY', CGK: 'ID', SGN: 'VN', HAN: 'VN', BOM: 'IN', DEL: 'IN',
    MAA: 'IN', SYD: 'AU', MEL: 'AU', BNE: 'AU', PER: 'AU', AKL: 'NZ',
    // 欧洲
    FRA: 'DE', MUC: 'DE', BER: 'DE', DUS: 'DE', HAM: 'DE',
    LHR: 'GB', LON: 'GB', MAN: 'GB', AMS: 'NL', CDG: 'FR', PAR: 'FR', MRS: 'FR',
    MAD: 'ES', BCN: 'ES', MXP: 'IT', MIL: 'IT', FCO: 'IT', ROM: 'IT',
    ZRH: 'CH', VIE: 'AT', WAW: 'PL', PRG: 'CZ', BUD: 'HU',
    ARN: 'SE', OSL: 'NO', HEL: 'FI', CPH: 'DK', DUB: 'IE', BRU: 'BE', LIS: 'PT',
    DME: 'RU', SVO: 'RU', IST: 'TR', TLV: 'IL',
    // 中东 / 非洲 / 美洲
    DXB: 'AE', DOH: 'QA', RUH: 'SA', JNB: 'ZA', CPT: 'ZA', CAI: 'EG', LOS: 'NG',
    NBO: 'KE', GRU: 'BR', GIG: 'BR', EZE: 'AR', SCL: 'CL', BOG: 'CO', LIM: 'PE',
    MEX: 'MX', YYZ: 'CA', YVR: 'CA', YUL: 'CA',
};

// 部分列表直接写中文地区名
const REGION_CN_ALIASES = {
    US: ['美国', '美國'], JP: ['日本'], KR: ['韩国', '韓國'], HK: ['香港'],
    TW: ['台湾', '台灣'], SG: ['新加坡'], MY: ['马来西亚'], TH: ['泰国'],
    VN: ['越南'], PH: ['菲律宾'], ID: ['印尼', '印度尼西亚'], IN: ['印度'],
    AU: ['澳大利亚', '澳洲'], NZ: ['新西兰'], DE: ['德国', '德國'],
    GB: ['英国', '英國'], FR: ['法国', '法國'], NL: ['荷兰'], IT: ['意大利'],
    ES: ['西班牙'], CH: ['瑞士'], SE: ['瑞典'], NO: ['挪威'], FI: ['芬兰'],
    DK: ['丹麦'], PL: ['波兰'], RU: ['俄罗斯'], TR: ['土耳其'], AE: ['阿联酋'],
    BR: ['巴西'], CA: ['加拿大'], MX: ['墨西哥'], ZA: ['南非'], IL: ['以色列'],
};

// 去掉零宽水印，但**保留大小写**：列表里的国家码/机房码都是大写（US、LAX、SJC），
// 保留大小写能避免「Mia优选」中的 Mia 被误判成迈阿密机房码 MIA
function stripInvisibleChars(name) {
    return String(name || '').replace(/[\u200b-\u200f\ufeff]/g, '');
}

// 把 "US,JP sg" / "US JP" / "US；SG" 这类输入拆成大写代码数组
function parseCountryCodes(input) {
    return String(input || '')
        .split(/[\s,，;；、|/\\]+/)
        .map(s => s.trim().toUpperCase())
        .filter(Boolean);
}

// 字母边界匹配。国家码用忽略大小写（用户自建列表可能写小写 us），
// 机房码用大小写敏感（避免「Mia优选」命中 MIA、「RELAX」命中 LAX）
function regionCodeRegex(code, ignoreCase) {
    const escaped = String(code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?<![A-Za-z])' + escaped + '(?![A-Za-z])', ignoreCase ? 'i' : '');
}

// 节点名是否命中所选国家/机房码：直接命中代码，或命中映射到该国家的机房码/中文名
function matchRegionByName(name, codes) {
    if (!codes || codes.length === 0) return true;
    const raw = stripInvisibleChars(name);
    if (!raw) return false;
    for (const code of codes) {
        if (regionCodeRegex(code, true).test(raw)) return true;
        for (const colo of Object.keys(REGION_COLO_MAP)) {
            if (REGION_COLO_MAP[colo] === code && regionCodeRegex(colo, false).test(raw)) return true;
        }
        const aliases = REGION_CN_ALIASES[code];
        if (aliases && aliases.some(a => raw.includes(a))) return true;
    }
    return false;
}

// 会被认作「地区标记」的国家码：机房码映射表里出现过的国家，外加列表里偶尔直接写的 CN。
// 大小写敏感匹配（列表里都是大写 US/JP/SG），避免把英文单词 in / no / it 当成国家码
const REGION_MARKER_CODES = Array.from(new Set(Object.values(REGION_COLO_MAP))).concat(['CN']);

// 节点名里是否带有任何可识别的地区标记（国家码 / 机房码 / 中文地区名）。
// 用于区分「明确标了别的地区」和「压根没标地区」这两种情况
function hasRegionMarker(name) {
    const raw = stripInvisibleChars(name);
    if (!raw) return false;
    for (const colo of Object.keys(REGION_COLO_MAP)) {
        if (regionCodeRegex(colo, false).test(raw)) return true;
    }
    for (const code of REGION_MARKER_CODES) {
        if (regionCodeRegex(code, false).test(raw)) return true;
    }
    for (const aliases of Object.values(REGION_CN_ALIASES)) {
        if (aliases.some(a => raw.includes(a))) return true;
    }
    return false;
}

// 按国家/地区码过滤优选列表。语义是「黑名单」——只排除明确标了其它地区的，与 filterIPListByISP 对齐：
//   · 名字里带地区标记、命中所选 → 保留
//   · 名字里带地区标记、不命中   → 排除
//   · 名字里完全不带地区标记     → 保留（信息不足，不凭猜测剔除）
function filterIPListByCountry(list, codes) {
    if (!Array.isArray(list) || list.length === 0) return list || [];
    if (!codes || codes.length === 0) return list;
    const kept = list.filter(item => {
        const label = item && (item.name || item.isp || '');
        if (!hasRegionMarker(label)) return true;   // 没标地区 → 保留
        return matchRegionByName(label, codes);     // 标了地区 → 只留命中的
    });
    if (kept.length === 0) {
        console.warn('国家码筛选后无可用节点（候选全部标注了其它地区）:', codes.join(','));
    }
    return kept;
}

// 统一清理节点名（去零宽水印等不可见字符）并在本订阅内去重（重复名追加 _2/_3…）
function sanitizeAndDedupeLinkNames(links) {
    const used = new Map();
    for (let i = 0; i < links.length; i++) {
        const hashIdx = links[i].indexOf('#');
        if (hashIdx === -1) continue;
        let name;
        try {
            name = decodeURIComponent(links[i].slice(hashIdx + 1));
        } catch (e) {
            name = links[i].slice(hashIdx + 1);
        }
        name = name.replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s{2,}/g, ' ').trim();
        if (!name) name = 'node';
        const count = (used.get(name) || 0) + 1;
        used.set(name, count);
        links[i] = links[i].slice(0, hashIdx + 1) + encodeURIComponent(count > 1 ? name + '_' + count : name);
    }
}

// ===== XHTTP 支持 =====
// 解析 host:port（兼容 IPv6 方括号写法）
function parseHostPort(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    const v6 = raw.match(/^\[([^\]]+)\](?::(\d+))?$/);
    if (v6) return { host: v6[1], port: v6[2] ? parseInt(v6[2], 10) : null };
    const idx = raw.lastIndexOf(':');
    if (idx > 0 && raw.indexOf(':') === idx) {
        const host = raw.slice(0, idx);
        const portStr = raw.slice(idx + 1);
        if (/^\d+$/.test(portStr)) return { host, port: parseInt(portStr, 10) };
    }
    return { host: raw, port: null };
}


// 构造 XHTTP 的 extra（上下行分离时带 downloadSettings；stream-one 不支持分离）
function buildXhttpExtra(opts) {
    const extra = {};
    if (!opts) return extra;
    const canSplit = !!opts.split && opts.mode !== 'stream-one' && !!opts.download;
    if (canSplit) {
        const rawDown = String(opts.download).trim();
        const parsed = parseHostPort(rawDown);
        const dlAddr = parsed ? parsed.host : rawDown;
        const dlHost = String(opts.dlHost || '').trim() || dlAddr;
        const dlSni = String(opts.dlSni || '').trim() || dlHost;
        let dlPort = parseInt(opts.dlPort, 10);
        if (!Number.isFinite(dlPort) && parsed && parsed.port) dlPort = parsed.port;
        extra.downloadSettings = {
            address: dlAddr,
            port: Number.isFinite(dlPort) && dlPort > 0 ? dlPort : 443,
            network: 'xhttp',
            security: 'tls',
            xhttpSettings: {
                host: dlHost,
                path: opts.dlPath || opts.path || '/',
                mode: opts.dlMode || opts.mode || 'auto'
            },
            tlsSettings: {
                serverName: dlSni,
                alpn: ['h2', 'h3']
            }
        };
    }
    return extra;
}

// XHTTP 节点名后缀
function xhttpSuffix(tls, split) {
    const base = tls ? 'XHTTP-TLS' : 'XHTTP';
    return split ? `-${base}-分离` : `-${base}`;
}

// 生成VLESS链接
function generateLinksFromSource(list, user, workerDomain, disableNonTLS = false, customPath = '/', echConfig = null, xhttp = null) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const defaultHttpsPorts = [443];
    const defaultHttpPorts = disableNonTLS ? [] : [80];
    const links = [];
    const wsPath = customPath || '/';
    const proto = 'vless';

    list.forEach(item => {
        let nodeNameBase = item.isp ? item.isp.replace(/\s/g, '_') : (item.name || item.domain || item.ip);
        if (item.colo && item.colo.trim()) {
            nodeNameBase = `${nodeNameBase}-${item.colo.trim()}`;
        }
        const safeIP = item.ip.includes(':') ? `[${item.ip}]` : item.ip;
        
        let portsToGenerate = [];
        
        if (item.port) {
            const port = item.port;
            if (CF_HTTPS_PORTS.includes(port)) {
                portsToGenerate.push({ port: port, tls: true });
            } else if (CF_HTTP_PORTS.includes(port)) {
                // 仅TLS节点：显式写死的明文端口条目也要一并剔除
                if (!disableNonTLS) {
                    portsToGenerate.push({ port: port, tls: false });
                }
            } else {
                portsToGenerate.push({ port: port, tls: true });
            }
        } else {
            defaultHttpsPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: true });
            });
            defaultHttpPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: false });
            });
        }

        portsToGenerate.forEach(({ port, tls }) => {
            const useXhttp = !!(xhttp && xhttp.enabled);
            const split = useXhttp && !!(xhttp.split && xhttp.download) && (xhttp.mode || 'auto') !== 'stream-one';
            if (useXhttp) {
                const xNodeName = `${nodeNameBase}-${port}${xhttpSuffix(tls, split)}`;
                const xParams = new URLSearchParams({
                    encryption: 'none',
                    security: tls ? 'tls' : 'none',
                    type: 'xhttp',
                    host: workerDomain,
                    path: wsPath,
                    mode: xhttp.mode || 'auto'
                });
                if (tls) {
                    xParams.set('sni', workerDomain);
                    xParams.set('fp', 'chrome');
                }
                if (echConfig) {
                    xParams.set('alpn', 'h3,h2,http/1.1');
                    xParams.set('ech', echConfig);
                }
                if (split) {
                    const extra = buildXhttpExtra({
                        split: true,
                        mode: xhttp.mode || 'auto',
                        download: xhttp.download,
                        dlHost: xhttp.dlHost,
                        dlPort: xhttp.dlPort,
                        dlSni: xhttp.dlSni,
                        dlPath: xhttp.dlPath,
                        dlMode: xhttp.dlMode,
                        path: wsPath
                    });
                    if (extra.downloadSettings) {
                        xParams.set('extra', JSON.stringify(extra));
                    }
                }
                links.push(`${proto}://${user}@${safeIP}:${port}?${xParams.toString()}#${encodeURIComponent(xNodeName)}`);
                return;
            }
            if (tls) {
                const wsNodeName = `${nodeNameBase}-${port}-WS-TLS`;
                const wsParams = new URLSearchParams({ 
                    encryption: 'none', 
                    security: 'tls', 
                    sni: workerDomain, 
                    fp: 'chrome', 
                    type: 'ws', 
                    host: workerDomain, 
                    path: wsPath
                });
                if (echConfig) {
                    wsParams.set('alpn', 'h3,h2,http/1.1');
                    wsParams.set('ech', echConfig);
                }
                links.push(`${proto}://${user}@${safeIP}:${port}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            } else {
                const wsNodeName = `${nodeNameBase}-${port}-WS`;
                const wsParams = new URLSearchParams({
                    encryption: 'none',
                    security: 'none',
                    type: 'ws',
                    host: workerDomain,
                    path: wsPath
                });
                links.push(`${proto}://${user}@${safeIP}:${port}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            }
        });
    });
    return links;
}

// 生成Trojan链接
async function generateTrojanLinksFromSource(list, user, workerDomain, disableNonTLS = false, customPath = '/', echConfig = null) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const defaultHttpsPorts = [443];
    const defaultHttpPorts = disableNonTLS ? [] : [80];
    const links = [];
    const wsPath = customPath || '/';
    const password = user;  // Trojan使用UUID作为密码

    list.forEach(item => {
        let nodeNameBase = item.isp ? item.isp.replace(/\s/g, '_') : (item.name || item.domain || item.ip);
        if (item.colo && item.colo.trim()) {
            nodeNameBase = `${nodeNameBase}-${item.colo.trim()}`;
        }
        const safeIP = item.ip.includes(':') ? `[${item.ip}]` : item.ip;
        
        let portsToGenerate = [];
        
        if (item.port) {
            const port = item.port;
            if (CF_HTTPS_PORTS.includes(port)) {
                portsToGenerate.push({ port: port, tls: true });
            } else if (CF_HTTP_PORTS.includes(port)) {
                if (!disableNonTLS) {
                    portsToGenerate.push({ port: port, tls: false });
                }
            } else {
                portsToGenerate.push({ port: port, tls: true });
            }
        } else {
            defaultHttpsPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: true });
            });
            defaultHttpPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: false });
            });
        }

        portsToGenerate.forEach(({ port, tls }) => {
            if (tls) {
                const wsNodeName = `${nodeNameBase}-${port}-Trojan-WS-TLS`;
                const wsParams = new URLSearchParams({ 
                    security: 'tls', 
                    sni: workerDomain, 
                    fp: 'chrome', 
                    type: 'ws', 
                    host: workerDomain, 
                    path: wsPath
                });
                if (echConfig) {
                    wsParams.set('alpn', 'h3,h2,http/1.1');
                    wsParams.set('ech', echConfig);
                }
                links.push(`trojan://${password}@${safeIP}:${port}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            } else {
                const wsNodeName = `${nodeNameBase}-${port}-Trojan-WS`;
                const wsParams = new URLSearchParams({
                    security: 'none',
                    type: 'ws',
                    host: workerDomain,
                    path: wsPath
                });
                links.push(`trojan://${password}@${safeIP}:${port}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            }
        });
    });
    return links;
}

// 生成VMess链接 (已修复中文名导致1101报错的问题)
function generateVMessLinksFromSource(list, user, workerDomain, disableNonTLS = false, customPath = '/', echConfig = null) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const defaultHttpsPorts = [443];
    const defaultHttpPorts = disableNonTLS ? [] : [80];
    const links = [];
    const wsPath = customPath || '/';

    list.forEach(item => {
        let nodeNameBase = item.isp ? item.isp.replace(/\s/g, '_') : (item.name || item.domain || item.ip);
        if (item.colo && item.colo.trim()) {
            nodeNameBase = `${nodeNameBase}-${item.colo.trim()}`;
        }
        const safeIP = item.ip.includes(':') ? `[${item.ip}]` : item.ip;
        
        let portsToGenerate = [];
        
        if (item.port) {
            const port = item.port;
            if (CF_HTTPS_PORTS.includes(port)) {
                portsToGenerate.push({ port: port, tls: true });
            } else if (CF_HTTP_PORTS.includes(port)) {
                if (!disableNonTLS) {
                    portsToGenerate.push({ port: port, tls: false });
                }
            } else {
                portsToGenerate.push({ port: port, tls: true });
            }
        } else {
            defaultHttpsPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: true });
            });
            defaultHttpPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: false });
            });
        }

        portsToGenerate.forEach(({ port, tls }) => {
            const vmessConfig = {
                v: "2",
                ps: tls ? `${nodeNameBase}-${port}-VMess-WS-TLS` : `${nodeNameBase}-${port}-VMess-WS`,
                add: safeIP,
                port: port.toString(),
                id: user,
                aid: "0",
                scy: "auto",
                net: "ws",
                type: "none",
                host: workerDomain,
                path: wsPath,
                tls: tls ? "tls" : "none"
            };
            if (tls) {
                vmessConfig.sni = workerDomain;
                vmessConfig.fp = "chrome";
            }
            
            // 核心修复：处理中文编码，防止 btoa 报错
            const jsonStr = JSON.stringify(vmessConfig);
            const vmessBase64 = btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g,
                function toSolidBytes(match, p1) {
                    return String.fromCharCode('0x' + p1);
            }));
            
            links.push(`vmess://${vmessBase64}`);
        });
    });
    return links;
}

// 从GitHub IP生成链接（VLESS）
function generateLinksFromNewIPs(list, user, workerDomain, customPath = '/', echConfig = null, xhttp = null, disableNonTLS = false) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const links = [];
    const wsPath = customPath || '/';
    const proto = 'vless';
    const echSuffix = echConfig ? `&alpn=h3%2Ch2%2Chttp%2F1.1&ech=${encodeURIComponent(echConfig)}` : '';
    const useXhttp = !!(xhttp && xhttp.enabled);
    const split = useXhttp && !!(xhttp.split && xhttp.download) && (xhttp.mode || 'auto') !== 'stream-one';
    const xExtra = split ? buildXhttpExtra({
        split: true,
        mode: xhttp.mode || 'auto',
        download: xhttp.download,
        dlHost: xhttp.dlHost,
        dlPort: xhttp.dlPort,
        dlSni: xhttp.dlSni,
        dlPath: xhttp.dlPath,
        dlMode: xhttp.dlMode,
        path: wsPath
    }) : null;
    const xExtraSuffix = xExtra && xExtra.downloadSettings ? `&extra=${encodeURIComponent(JSON.stringify(xExtra))}` : '';

    list.forEach(item => {
        const nodeName = item.name.replace(/\s/g, '_');
        const port = item.port;
        const safeAddr = String(item.ip).includes(':') ? `[${item.ip}]` : item.ip;

        if (useXhttp) {
            const xMode = xhttp.mode || 'auto';
            if (CF_HTTPS_PORTS.includes(port)) {
                const xNodeName = `${nodeName}-${port}${xhttpSuffix(true, split)}`;
                links.push(`${proto}://${user}@${safeAddr}:${port}?encryption=none&security=tls&sni=${workerDomain}&fp=chrome&type=xhttp&host=${workerDomain}&path=${wsPath}&mode=${xMode}${echSuffix}${xExtraSuffix}#${encodeURIComponent(xNodeName)}`);
            } else if (CF_HTTP_PORTS.includes(port)) {
                // 仅TLS节点：明文端口不生成
                if (disableNonTLS) return;
                const xNodeName = `${nodeName}-${port}${xhttpSuffix(false, false)}`;
                links.push(`${proto}://${user}@${safeAddr}:${port}?encryption=none&security=none&type=xhttp&host=${workerDomain}&path=${wsPath}&mode=${xMode}#${encodeURIComponent(xNodeName)}`);
            } else {
                const xNodeName = `${nodeName}-${port}${xhttpSuffix(true, split)}`;
                links.push(`${proto}://${user}@${safeAddr}:${port}?encryption=none&security=tls&sni=${workerDomain}&fp=chrome&type=xhttp&host=${workerDomain}&path=${wsPath}&mode=${xMode}${echSuffix}${xExtraSuffix}#${encodeURIComponent(xNodeName)}`);
            }
            return;
        }

        if (CF_HTTPS_PORTS.includes(port)) {
            const wsNodeName = `${nodeName}-${port}-WS-TLS`;
            const link = `${proto}://${user}@${item.ip}:${port}?encryption=none&security=tls&sni=${workerDomain}&fp=chrome&type=ws&host=${workerDomain}&path=${wsPath}${echSuffix}#${encodeURIComponent(wsNodeName)}`;
            links.push(link);
        } else if (CF_HTTP_PORTS.includes(port)) {
            // 仅TLS节点：明文端口不生成
            if (disableNonTLS) return;
            const wsNodeName = `${nodeName}-${port}-WS`;
            const link = `${proto}://${user}@${item.ip}:${port}?encryption=none&security=none&type=ws&host=${workerDomain}&path=${wsPath}#${encodeURIComponent(wsNodeName)}`;
            links.push(link);
        } else {
            const wsNodeName = `${nodeName}-${port}-WS-TLS`;
            const link = `${proto}://${user}@${item.ip}:${port}?encryption=none&security=tls&sni=${workerDomain}&fp=chrome&type=ws&host=${workerDomain}&path=${wsPath}${echSuffix}#${encodeURIComponent(wsNodeName)}`;
            links.push(link);
        }
    });
    return links;
}

// 生成订阅内容
async function handleSubscriptionRequest(request, user, customDomain, piu, ipv4Enabled, ipv6Enabled, ispMobile, ispUnicom, ispTelecom, evEnabled, etEnabled, vmEnabled, disableNonTLS, customPath, echConfig = null, preferredDomainInput = '', preferredIPInput = '', xhttp = null, countryCodes = []) {
    const url = new URL(request.url);
    const finalLinks = [];
    const workerDomain = url.hostname;  // workerDomain始终是请求的hostname
    const nodeDomain = customDomain || url.hostname;  // 用户输入的域名用于生成节点时的host/sni
    const target = url.searchParams.get('target') || 'base64';
    const wsPath = customPath || '/';

    async function addNodesFromList(list) {
        // 确保至少有一个协议被启用
        const hasProtocol = evEnabled || etEnabled || vmEnabled;
        const useVL = hasProtocol ? evEnabled : true;  // 如果没有选择任何协议，默认使用VLESS
        
        if (useVL) {
            finalLinks.push(...generateLinksFromSource(list, user, nodeDomain, disableNonTLS, wsPath, echConfig, xhttp));
        }
        if (etEnabled) {
            finalLinks.push(...await generateTrojanLinksFromSource(list, user, nodeDomain, disableNonTLS, wsPath, echConfig));
        }
        if (vmEnabled) {
            finalLinks.push(...generateVMessLinksFromSource(list, user, nodeDomain, disableNonTLS, wsPath, echConfig));
        }
    }

    // 优选域名
    if (epd) {
        const customDomainList = dedupePreferredEntries(await parseCustomPreferredDomains(preferredDomainInput));
        const domainList = customDomainList.length > 0 ? customDomainList : directDomains.map(d => ({ ip: d.domain, isp: d.name || d.domain }));
        await addNodesFromList(domainList);
    }

    // 优选IP
    if (epi) {
        try {
            // 注意：这里不能先去重。有些列表会把同一批 IP 同时标成「移动/联通/电信」（如 cfyes），
            // 若在运营商筛选之前去重，会只留下先出现的那份（通常是「移动」），
            // 之后再按「联通」筛选就一个都剩不下。必须先按运营商筛、再去重。
            const customIPList = await parseCustomPreferredIPs(preferredIPInput);
            const dynamicIPList = customIPList.length > 0
                ? filterIPListByCountry(dedupePreferredEntries(filterIPListByISP(customIPList, ispMobile, ispUnicom, ispTelecom)), countryCodes)
                : filterIPListByCountry(dedupePreferredEntries(await fetchDynamicIPs(ipv4Enabled, ipv6Enabled, ispMobile, ispUnicom, ispTelecom)), countryCodes);
            if (dynamicIPList.length > 0) {
                await addNodesFromList(dynamicIPList);
            }
        } catch (error) {
            console.error('获取动态IP失败:', error);
        }
    }

    // GitHub优选 / 优选API
    if (egi) {
        try {
            // 注意：多行输入（多个URL/IP混排）必须优先走多行分支，
            // 否则整段字符串因以 https:// 开头会被当成一个 URL 去 fetch 而失败
            if (piu && piu.includes('\n')) {
                // 支持多行文本，包含混合格式（优选API URL + IP列表）
                const 完整优选列表 = await 整理成数组(piu);
                const 优选API = [], 优选IP = [], 其他节点 = [];

                for (const 元素 of 完整优选列表) {
                    if (元素.toLowerCase().startsWith('https://')) {
                        优选API.push(元素);
                    } else if (元素.toLowerCase().includes('://')) {
                        其他节点.push(元素);
                    } else {
                        优选IP.push(元素);
                    }
                }

                // 从优选API获取IP
                if (优选API.length > 0) {
                    const 优选API的IP = await 请求优选API(优选API);
                    优选IP.push(...优选API的IP);
                }

                // 解析所有IP并生成节点
                if (优选IP.length > 0) {
                    const IP列表 = filterIPListByCountry(dedupePreferredEntries(filterIPListByISP(优选IP.map(原始地址 => {
                        const regex = /^(\[[\da-fA-F:]+\]|[\d.]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*)(?::(\d+))?(?:#(.+))?$/;
                        const match = 原始地址.match(regex);

                        if (match) {
                            const 节点地址 = match[1].replace(/[\[\]]/g, '');
                            const 节点端口 = match[2] || 443;
                            const 节点备注 = match[3] || 节点地址;
                            return {
                                ip: 节点地址,
                                port: parseInt(节点端口),
                                name: 节点备注
                            };
                        }
                        return null;
                    }).filter(item => item !== null), ispMobile, ispUnicom, ispTelecom)), countryCodes);

                    if (IP列表.length > 0) {
                        const hasProtocol = evEnabled || etEnabled || vmEnabled;
                        const useVL = hasProtocol ? evEnabled : true;

                        if (useVL) {
                            finalLinks.push(...generateLinksFromNewIPs(IP列表, user, nodeDomain, wsPath, echConfig, xhttp, disableNonTLS));
                        }
                    }
                }
            } else if (piu && piu.toLowerCase().startsWith('https://')) {
                // 从优选API获取IP列表
                const 优选API的IP = await 请求优选API([piu]);
                if (优选API的IP && 优选API的IP.length > 0) {
                    // 解析IP字符串格式：IP:端口#备注
                    const IP列表 = filterIPListByCountry(dedupePreferredEntries(filterIPListByISP(优选API的IP.map(原始地址 => {
                        // 统一正则: 匹配 域名/IPv4/IPv6地址 + 可选端口 + 可选备注
                        const regex = /^(\[[\da-fA-F:]+\]|[\d.]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*)(?::(\d+))?(?:#(.+))?$/;
                        const match = 原始地址.match(regex);

                        if (match) {
                            const 节点地址 = match[1].replace(/[\[\]]/g, ''); // 移除IPv6的方括号
                            const 节点端口 = match[2] || 443;
                            const 节点备注 = match[3] || 节点地址;
                            return {
                                ip: 节点地址,
                                port: parseInt(节点端口),
                                name: 节点备注
                            };
                        }
                        return null;
                    }).filter(item => item !== null), ispMobile, ispUnicom, ispTelecom)), countryCodes);

                    if (IP列表.length > 0) {
                        const hasProtocol = evEnabled || etEnabled || vmEnabled;
                        const useVL = hasProtocol ? evEnabled : true;

                        if (useVL) {
                            finalLinks.push(...generateLinksFromNewIPs(IP列表, user, nodeDomain, wsPath, echConfig, xhttp, disableNonTLS));
                        }
                    }
                }
            } else {
                // 原有的GitHub优选逻辑（单URL）
                const newIPList = filterIPListByCountry(dedupePreferredEntries(filterIPListByISP(await fetchAndParseNewIPs(piu), ispMobile, ispUnicom, ispTelecom)), countryCodes);
                if (newIPList.length > 0) {
                    const hasProtocol = evEnabled || etEnabled || vmEnabled;
                    const useVL = hasProtocol ? evEnabled : true;
                    
                    if (useVL) {
                        finalLinks.push(...generateLinksFromNewIPs(newIPList, user, nodeDomain, wsPath, echConfig, xhttp, disableNonTLS));
                    }
                }
            }
        } catch (error) {
            console.error('获取优选IP失败:', error);
        }
    }

    if (finalLinks.length === 0) {
        const errorRemark = "所有节点获取失败";
        const errorLink = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:80?encryption=none&security=none&type=ws&host=error.com&path=%2F#${encodeURIComponent(errorRemark)}`;
        finalLinks.push(errorLink);
    }

    // 统一清理节点名并去重，保证 clash / 原始链接等所有输出目标的名字干净且唯一
    sanitizeAndDedupeLinkNames(finalLinks);

    let subscriptionContent;
    let contentType = 'text/plain; charset=utf-8';
    
    switch (target.toLowerCase()) {
        case 'clash':
        case 'clashr':
            subscriptionContent = generateClashConfig(finalLinks);
            contentType = 'text/yaml; charset=utf-8';
            break;
        case 'surge':
        case 'surge2':
        case 'surge3':
        case 'surge4':
            subscriptionContent = generateSurgeConfig(finalLinks);
            break;
        case 'quantumult':
        case 'quanx':
            subscriptionContent = generateQuantumultConfig(finalLinks);
            break;
        default:
            subscriptionContent = btoa(finalLinks.join('\n'));
    }
    
    return new Response(subscriptionContent, {
        headers: { 
            'Content-Type': contentType,
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
    });
}

// ===== 自定义 Clash 底座（fake-ip DNS）与 ACL4SSR 规则模板 =====
const CUSTOM_CLASH_BASE_YAML = [
  "port: 7890",
  "socks-port: 7891",
  "allow-lan: true",
  "bind-address: \"*\"",
  "ipv6: false",
  "mode: Rule",
  "log-level: info",
  "external-controller: 127.0.0.1:9090",
  "unified-delay: true",
  "tcp-concurrent: true",
  "find-process-mode: strict",
  "dns:",
  "  enable: true",
  "  ipv6: false",
  "  listen: 0.0.0.0:53",
  "  enhanced-mode: fake-ip",
  "  fake-ip-range: 198.18.0.1/16",
  "  use-hosts: true",
  "  fake-ip-filter:",
  "    - \"+.lan\"",
  "    - \"+.local\"",
  "    - \"+.stun.*.*\"",
  "    - \"+.stun.*.*.*\"",
  "    - \"+.stun.*.*.*.*\"",
  "    - \"+.msftconnecttest.com\"",
  "    - \"+.msftncsi.com\"",
  "    - \"localhost.ptlogin2.qq.com\"",
  "    - \"+.srv.nintendo.net\"",
  "    - \"+.stun.playstation.net\"",
  "    - \"xbox.*.microsoft.com\"",
  "    - \"+.xboxlive.com\"",
  "    - \"time.*.com\"",
  "    - \"ntp.*.com\"",
  "    - \"+.pool.ntp.org\"",
  "    - \"+.mcdn.bilivideo.cn\"",
  "  default-nameserver:",
  "    - 223.5.5.5",
  "    - 119.29.29.29",
  "  nameserver:",
  "    - 223.5.5.5",
  "    - 119.29.29.29",
  "  proxy-server-nameserver:",
  "    - 223.5.5.5",
  "    - 119.29.29.29",
  "sniffer:",
  "  enable: true",
  "  force-dns-mapping: true",
  "  parse-pure-ip: true",
  "  override-destination: false",
  "  sniff:",
  "    TLS:",
  "      ports: [443, 8443]",
  "    HTTP:",
  "      ports: [80, 8080-8880]",
  "      override-destination: true",
  "    QUIC:",
  "      ports: [443, 8443]",
];
const ACL4SSR_INI_LINES = [
  ";不要随意改变关键字，否则会导致出错",
  ";acl4SSR规则",
  "",
  ";去广告：支持",
  ";自动测速：支持",
  ";微软分流：支持",
  ";苹果分流：支持",
  ";增强中国IP段：支持",
  ";增强国外GFW：支持",
  "",
  ";设置规则标志位",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/LocalAreaNetwork.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/UnBan.list",
  "ruleset=🛑 广告拦截,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanAD.list",
  "ruleset=🍃 应用净化,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanProgramAD.list",
  "ruleset=🆎 AdBlock,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanEasyList.list",
  "ruleset=🆎 AdBlock,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanEasyListChina.list",
  "ruleset=🛡️ 隐私防护,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanEasyPrivacy.list",
  "ruleset=📢 谷歌FCM,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/GoogleFCM.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GoogleCN.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/SteamCN.list",
  "ruleset=Ⓜ️ 微软Bing,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Bing.list",
  "ruleset=Ⓜ️ 微软云盘,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/OneDrive.list",
  "ruleset=Ⓜ️ 微软服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Microsoft.list",
  "ruleset=🍎 苹果服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Apple.list",
  "ruleset=📲 电报消息,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Telegram.list",
  "ruleset=💬 Ai平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/AI.list",
  "ruleset=💬 Ai平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/OpenAi.list",
  "ruleset=🎶 网易音乐,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/NetEaseMusic.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Epic.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Origin.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Sony.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Steam.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Nintendo.list",
  "ruleset=📹 油管视频,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/YouTube.list",
  "ruleset=🎥 奈飞视频,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Netflix.list",
  "ruleset=📺 巴哈姆特,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Bahamut.list",
  "ruleset=📺 哔哩哔哩,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/BilibiliHMT.list",
  "ruleset=📺 哔哩哔哩,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Bilibili.list",
  "ruleset=🌏 国内媒体,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaMedia.list",
  "ruleset=🌍 国外媒体,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyMedia.list",
  "ruleset=🚀 节点选择,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyGFWlist.list",
  ";ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaIp.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaDomain.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaCompanyIp.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Download.list",
  ";ruleset=🎯 全球直连,[]GEOIP,LAN",
  "ruleset=🎯 全球直连,[]GEOIP,CN",
  "ruleset=🐟 漏网之鱼,[]FINAL",
  ";设置规则标志位",
  "",
  ";设置分组标志位",
  "custom_proxy_group=🚀 节点选择`select`[]♻️ 自动选择`[]🔯 故障转移`[]🔮 负载均衡`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🚀 手动切换`select`.*",
  "custom_proxy_group=♻️ 自动选择`url-test`.*`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🔯 故障转移`fallback`.*`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🔮 负载均衡`load-balance`.*`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=📲 电报消息`select`[]🚀 节点选择`[]♻️ 自动选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=💬 Ai平台`select`[]🚀 节点选择`[]♻️ 自动选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📹 油管视频`select`[]🚀 节点选择`[]♻️ 自动选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🎥 奈飞视频`select`[]🎥 奈飞节点`[]🚀 节点选择`[]♻️ 自动选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📺 巴哈姆特`select`[]🇨🇳 台湾节点`[]🚀 节点选择`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📺 哔哩哔哩`select`[]🎯 全球直连`[]🇨🇳 台湾节点`[]🇭🇰 香港节点",
  "custom_proxy_group=🌍 国外媒体`select`[]🚀 节点选择`[]♻️ 自动选择`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🌏 国内媒体`select`[]DIRECT`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🚀 手动切换",
  "custom_proxy_group=📢 谷歌FCM`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软Bing`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软云盘`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软服务`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🍎 苹果服务`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🎮 游戏平台`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🎶 网易音乐`select`[]DIRECT`[]🚀 节点选择`[]♻️ 自动选择`(网易|音乐|解锁|Music|NetEase)",
  "custom_proxy_group=🎯 全球直连`select`[]DIRECT`[]🚀 节点选择`[]♻️ 自动选择",
  "custom_proxy_group=🛑 广告拦截`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🍃 应用净化`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🆎 AdBlock`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🛡️ 隐私防护`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🐟 漏网之鱼`select`[]🚀 节点选择`[]♻️ 自动选择`[]DIRECT`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🇭🇰 香港节点`url-test`(港|HK|hk|Hong Kong|HongKong|hongkong)`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🇯🇵 日本节点`url-test`(日本|川日|东京|大阪|泉日|埼玉|沪日|深日|JP|Japan)`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🇺🇲 美国节点`url-test`(美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|US|United States)`http://www.gstatic.com/generate_204`300,,150",
  "custom_proxy_group=🇨🇳 台湾节点`url-test`(台|新北|彰化|TW|Taiwan)`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🇸🇬 狮城节点`url-test`(新加坡|坡|狮城|SG|Singapore)`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🇰🇷 韩国节点`url-test`(KR|Korea|KOR|首尔|韩|韓)`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🎥 奈飞节点`select`(NF|奈飞|解锁|Netflix|NETFLIX|Media)",
  ";设置分组标志位",
  "",
  "enable_rule_generator=true",
  "overwrite_original_rules=true",
  "",
  ";clash_rule_base=https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GeneralClashConfig.yml",
  "",
  ";luck",
];
const ACL4SSR_NOAUTO_INI_LINES = [
  ";不要随意改变关键字，否则会导致出错",
  ";acl4SSR规则",
  "",
  ";去广告：支持",
  ";自动测速：不支持",
  ";微软分流：支持",
  ";苹果分流：支持",
  ";增强中国IP段：支持",
  ";增强国外GFW：支持",
  "",
  ";设置规则标志位",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/LocalAreaNetwork.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/UnBan.list",
  "ruleset=🛑 广告拦截,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanAD.list",
  "ruleset=🍃 应用净化,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanProgramAD.list",
  "ruleset=📢 谷歌FCM,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/GoogleFCM.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GoogleCN.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/SteamCN.list",
  "ruleset=Ⓜ️ 微软Bing,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Bing.list",
  "ruleset=Ⓜ️ 微软云盘,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/OneDrive.list",
  "ruleset=Ⓜ️ 微软服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Microsoft.list",
  "ruleset=🍎 苹果服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Apple.list",
  "ruleset=📲 电报消息,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Telegram.list",
  "ruleset=💬 Ai平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/AI.list",
  "ruleset=💬 Ai平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/OpenAi.list",
  "ruleset=🎶 网易音乐,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/NetEaseMusic.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Epic.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Origin.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Sony.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Steam.list",
  "ruleset=🎮 游戏平台,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Nintendo.list",
  "ruleset=📹 油管视频,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/YouTube.list",
  "ruleset=🎥 奈飞视频,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Netflix.list",
  "ruleset=📺 巴哈姆特,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Bahamut.list",
  "ruleset=📺 哔哩哔哩,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/BilibiliHMT.list",
  "ruleset=📺 哔哩哔哩,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/Bilibili.list",
  "ruleset=🌏 国内媒体,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaMedia.list",
  "ruleset=🌍 国外媒体,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyMedia.list",
  "ruleset=🚀 节点选择,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyGFWlist.list",
  ";ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaIp.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaDomain.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaCompanyIp.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Download.list",
  ";ruleset=🎯 全球直连,[]GEOIP,LAN",
  "ruleset=🎯 全球直连,[]GEOIP,CN",
  "ruleset=🐟 漏网之鱼,[]FINAL",
  ";设置规则标志位",
  "",
  ";设置分组标志位",
  "custom_proxy_group=🚀 节点选择`select`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🚀 手动切换`select`.*",
  "custom_proxy_group=📲 电报消息`select`[]🚀 节点选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=💬 Ai平台`select`[]🚀 节点选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📹 油管视频`select`[]🚀 节点选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🎥 奈飞视频`select`[]🎥 奈飞节点`[]🚀 节点选择`[]🇸🇬 狮城节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📺 巴哈姆特`select`[]🇨🇳 台湾节点`[]🚀 节点选择`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=📺 哔哩哔哩`select`[]🎯 全球直连`[]🇨🇳 台湾节点`[]🇭🇰 香港节点",
  "custom_proxy_group=🌍 国外媒体`select`[]🚀 节点选择`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换`[]DIRECT",
  "custom_proxy_group=🌏 国内媒体`select`[]DIRECT`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🚀 手动切换",
  "custom_proxy_group=📢 谷歌FCM`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软Bing`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软云盘`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=Ⓜ️ 微软服务`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🍎 苹果服务`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🎮 游戏平台`select`[]DIRECT`[]🚀 节点选择`[]🇺🇲 美国节点`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🎶 网易音乐`select`[]DIRECT`[]🚀 节点选择`(网易|音乐|解锁|Music|NetEase)",
  "custom_proxy_group=🎯 全球直连`select`[]DIRECT`[]🚀 节点选择",
  "custom_proxy_group=🛑 广告拦截`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🍃 应用净化`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🐟 漏网之鱼`select`[]🚀 节点选择`[]DIRECT`[]🇭🇰 香港节点`[]🇨🇳 台湾节点`[]🇸🇬 狮城节点`[]🇯🇵 日本节点`[]🇺🇲 美国节点`[]🇰🇷 韩国节点`[]🚀 手动切换",
  "custom_proxy_group=🇭🇰 香港节点`select`(港|HK|hk|Hong Kong|HongKong|hongkong)",
  "custom_proxy_group=🇯🇵 日本节点`select`(日本|川日|东京|大阪|泉日|埼玉|沪日|深日|JP|Japan)",
  "custom_proxy_group=🇺🇲 美国节点`select`(美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|US|United States)",
  "custom_proxy_group=🇸🇬 狮城节点`select`(新加坡|坡|狮城|SG|Singapore)",
  "custom_proxy_group=🇨🇳 台湾节点`select`(台|新北|彰化|TW|Taiwan)",
  "custom_proxy_group=🇰🇷 韩国节点`select`(KR|Korea|KOR|首尔|韩|韓)",
  "custom_proxy_group=🎥 奈飞节点`select`(NF|奈飞|解锁|Netflix|NETFLIX|Media)",
  ";设置分组标志位",
  "",
  "enable_rule_generator=true",
  "overwrite_original_rules=true",
  "",
  ";clash_rule_base=https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GeneralClashConfig.yml",
  "",
  ";luck",
];
const SONY_INI_LINES = [
  ";不要随意改变关键字，否则会导致出错",
  ";acl4SSR规则-在线版",
  "",
  ";去广告：支持",
  ";自动测速：不支持",
  ";微软分流：不支持",
  ";苹果分流：不支持",
  ";增强中国IP段：不支持",
  ";增强国外GFW：不支持",
  "",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/LocalAreaNetwork.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/UnBan.list",
  "ruleset=🛑 全球拦截,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanAD.list",
  "ruleset=🛑 全球拦截,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanProgramAD.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GoogleCN.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/SteamCN.list",
  "ruleset=🚀 国外流量,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Telegram.list",
  "ruleset=🚀 国外流量,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyMedia.list",
  "ruleset=🚀 国外流量,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyLite.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaDomain.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaCompanyIp.list",
  ";ruleset=🎯 全球直连,[]GEOIP,LAN",
  "ruleset=🎯 全球直连,[]GEOIP,CN",
  "ruleset=🐟 漏网之鱼,[]FINAL",
  "",
  "custom_proxy_group=🚀 国外流量`select`[]DIRECT`.*",
  "custom_proxy_group=🎯 全球直连`select`[]DIRECT`[]🚀 国外流量",
  "custom_proxy_group=🛑 全球拦截`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🐟 漏网之鱼`select`[]🚀 国外流量`[]🎯 全球直连`.*",
  "",
  "enable_rule_generator=true",
  "overwrite_original_rules=true",
];

// ===== ACL4SSR 官方 Online.ini 原样搬入（第 5 套模板，2.8KB / 14 个 ruleset）=====
// 来源：https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/config/ACL4SSR_Online.ini
const ACL4SSR_ONLINE_INI_LINES = [
  ";不要随意改变关键字，否则会导致出错",
  ";acl4SSR规则-在线版（ACL4SSR_Online.ini 官方原版）",
  "",
  ";去广告：支持",
  ";自动测速：支持",
  ";微软分流：支持",
  ";苹果分流：支持",
  ";增强中国IP段：不支持",
  ";增强国外GFW：不支持",
  "",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/LocalAreaNetwork.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/UnBan.list",
  "ruleset=🛑 全球拦截,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanAD.list",
  "ruleset=🍃 应用净化,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/BanProgramAD.list",
  "ruleset=📢 谷歌FCM,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/GoogleFCM.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/GoogleCN.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Ruleset/SteamCN.list",
  "ruleset=Ⓜ️ 微软服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Microsoft.list",
  "ruleset=🍎 苹果服务,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Apple.list",
  "ruleset=📲 电报信息,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/Telegram.list",
  "ruleset=🌍 国外媒体,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyMedia.list",
  "ruleset=🚀 节点选择,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ProxyLite.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaDomain.list",
  "ruleset=🎯 全球直连,https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/Clash/ChinaCompanyIp.list",
  ";ruleset=🎯 全球直连,[]GEOIP,LAN",
  "ruleset=🎯 全球直连,[]GEOIP,CN",
  "ruleset=🐟 漏网之鱼,[]FINAL",
  "",
  "custom_proxy_group=🚀 节点选择`select`[]♻️ 自动选择`[]DIRECT`.*",
  "custom_proxy_group=♻️ 自动选择`url-test`.*`http://www.gstatic.com/generate_204`300,,50",
  "custom_proxy_group=🌍 国外媒体`select`[]🚀 节点选择`[]♻️ 自动选择`[]🎯 全球直连`.*",
  "custom_proxy_group=📲 电报信息`select`[]🚀 节点选择`[]🎯 全球直连`.*",
  "custom_proxy_group=Ⓜ️ 微软服务`select`[]🎯 全球直连`[]🚀 节点选择`.*",
  "custom_proxy_group=🍎 苹果服务`select`[]🚀 节点选择`[]🎯 全球直连`.*",
  "custom_proxy_group=📢 谷歌FCM`select`[]🚀 节点选择`[]🎯 全球直连`[]♻️ 自动选择`.*",
  "custom_proxy_group=🎯 全球直连`select`[]DIRECT`[]🚀 节点选择`[]♻️ 自动选择",
  "custom_proxy_group=🛑 全球拦截`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🍃 应用净化`select`[]REJECT`[]DIRECT",
  "custom_proxy_group=🐟 漏网之鱼`select`[]🚀 节点选择`[]🎯 全球直连`[]♻️ 自动选择`.*",
  "",
  "enable_rule_generator=true",
  "overwrite_original_rules=true",
];

// 生成Clash配置（返回YAML格式；含 fake-ip DNS，被污染域名也能按域名规则走代理）
function generateClashConfig(links) {
    let yaml = 'port: 7890\n';
    yaml += 'socks-port: 7891\n';
    yaml += 'allow-lan: false\n';
    yaml += 'mode: rule\n';
    yaml += 'log-level: info\n';
    yaml += 'unified-delay: false\n';
    yaml += 'tcp-concurrent: true\n';
    yaml += '\n';
    yaml += 'dns:\n';
    yaml += '  enable: true\n';
    yaml += '  listen: 0.0.0.0:53\n';
    yaml += '  ipv6: false\n';
    yaml += '  enhanced-mode: fake-ip\n';
    yaml += '  fake-ip-range: 198.18.0.1/16\n';
    yaml += '  use-hosts: true\n';
    yaml += '  fake-ip-filter:\n';
    yaml += '    - "+.lan"\n';
    yaml += '    - "+.local"\n';
    yaml += '    - "+.stun.*.*"\n';
    yaml += '    - "+.stun.*.*.*"\n';
    yaml += '    - "+.stun.*.*.*.*"\n';
    yaml += '    - "+.msftconnecttest.com"\n';
    yaml += '    - "+.msftncsi.com"\n';
    yaml += '    - "msftconnecttest.com"\n';
    yaml += '    - "msftncsi.com"\n';
    yaml += '    - "localhost.ptlogin2.qq.com"\n';
    yaml += '    - "+.srv.nintendo.net"\n';
    yaml += '    - "+.stun.playstation.net"\n';
    yaml += '    - "xbox.*.microsoft.com"\n';
    yaml += '    - "+.xboxlive.com"\n';
    yaml += '    - "+.battlenet.com.cn"\n';
    yaml += '    - "+.wotgame.cn"\n';
    yaml += '    - "+.wggames.cn"\n';
    yaml += '    - "proxy.golang.org"\n';
    yaml += '    - "+.stun.wtf"\n';
    yaml += '    - "time.*.com"\n';
    yaml += '    - "ntp.*.com"\n';
    yaml += '    - "+.time.edu.cn"\n';
    yaml += '    - "+.ntp.org.cn"\n';
    yaml += '    - "+.pool.ntp.org"\n';
    yaml += '    - "time1.cloud.tencent.com"\n';
    yaml += '    - "+.mcdn.bilivideo.cn"\n';
    yaml += '  default-nameserver:\n';
    yaml += '    - 223.5.5.5\n';
    yaml += '    - 119.29.29.29\n';
    yaml += '  nameserver:\n';
    yaml += '    - 223.5.5.5\n';
    yaml += '    - 119.29.29.29\n';
    yaml += '\n';
    yaml += 'sniffer:\n';
    yaml += '  enable: true\n';
    yaml += '  force-dns-mapping: true\n';
    yaml += '  parse-pure-ip: true\n';
    yaml += '  override-destination: false\n';
    yaml += '  sniff:\n';
    yaml += '    TLS:\n';
    yaml += '      ports: [443, 8443]\n';
    yaml += '    HTTP:\n';
    yaml += '      ports: [80, 8080-8880]\n';
    yaml += '      override-destination: true\n';
    yaml += '    QUIC:\n';
    yaml += '      ports: [443, 8443]\n';
    yaml += '\n';
    yaml += 'proxies:\n';

    const yamlStr = (v) => JSON.stringify(String(v));
    const safeDecode = (v) => { try { return decodeURIComponent(v); } catch { return v; } };

    links.forEach((link, index) => {
        const rawName = safeDecode(link.split('#')[1] || `节点${index + 1}`);
        const name = yamlStr(rawName);
        const server = link.match(/@([^:]+):(\d+)/)?.[1] || '';
        const port = link.match(/@[^:]+:(\d+)/)?.[1] || '443';
        const uuid = link.match(/vless:\/\/([^@]+)@/)?.[1] || '';
        const tls = link.includes('security=tls');
        const path = safeDecode(link.match(/path=([^&#]+)/)?.[1] || '/');
        const host = link.match(/host=([^&#]+)/)?.[1] || '';
        const sni = link.match(/sni=([^&#]+)/)?.[1] || '';
        const echParam = link.match(/[?&]ech=([^&#]+)/)?.[1];
        const echDomain = echParam ? safeDecode(echParam).split('+')[0] : '';
        const isXhttp = /[?&]type=xhttp(&|#|$)/.test(link);
        const xMode = (link.match(/[?&]mode=([^&#]+)/)?.[1] || 'auto').toLowerCase();
        let dl = null;
        if (isXhttp) {
            const extraRaw = link.match(/[?&]extra=([^&#]+)/)?.[1];
            if (extraRaw) {
                try {
                    const extraObj = JSON.parse(safeDecode(extraRaw));
                    const ds = extraObj && extraObj.downloadSettings;
                    if (ds) {
                        const dsx = ds.xhttpSettings || {};
                        const dst = ds.tlsSettings || {};
                        dl = {
                            server: ds.address || dst.serverName || '',
                            port: ds.port || 443,
                            path: dsx.path || path,
                            host: dsx.host || dst.serverName || '',
                            sni: dst.serverName || '',
                            mode: dsx.mode || 'auto'
                        };
                    }
                } catch (e) {
                    dl = null;
                }
            }
        }

        yaml += `  - name: ${name}\n`;
        yaml += `    type: vless\n`;
        yaml += `    server: ${server}\n`;
        yaml += `    port: ${port}\n`;
        yaml += `    uuid: ${uuid}\n`;
        yaml += `    tls: ${tls}\n`;
        if (isXhttp) {
            yaml += `    network: xhttp\n`;
            yaml += `    xhttp-opts:\n`;
            yaml += `      mode: ${xMode}\n`;
            yaml += `      path: ${path}\n`;
            if (host) {
                yaml += `      host: ${host}\n`;
                yaml += `      headers:\n`;
                yaml += `        Host: ${host}\n`;
            }
            if (dl) {
                yaml += `      download-settings:\n`;
                yaml += `        server: ${dl.server}\n`;
                yaml += `        port: ${dl.port}\n`;
                yaml += `        path: ${dl.path}\n`;
                if (dl.host) yaml += `        host: ${dl.host}\n`;
                if (dl.sni) yaml += `        sni: ${dl.sni}\n`;
                yaml += `        mode: ${String(dl.mode).toLowerCase()}\n`;
            }
        } else {
            yaml += `    network: ws\n`;
            yaml += `    ws-opts:\n`;
            yaml += `      path: ${path}\n`;
            yaml += `      headers:\n`;
            yaml += `        Host: ${host}\n`;
        }
        if (sni) {
            yaml += `    servername: ${sni}\n`;
        }
        if (echDomain) {
            yaml += `    ech-opts:\n`;
            yaml += `      enable: true\n`;
            yaml += `      query-server-name: ${echDomain}\n`;
        }
    });

    yaml += '\nproxy-groups:\n';
    yaml += '  - name: "🚀 节点选择"\n';
    yaml += '    type: select\n';
    yaml += '    include-all: true\n';
    yaml += '  - name: "♻️ 自动选择"\n';
    yaml += '    type: url-test\n';
    yaml += '    include-all: true\n';
    yaml += '    url: http://www.gstatic.com/generate_204\n';
    yaml += '    interval: 300\n';
    yaml += '    tolerance: 50\n';
    yaml += '\nrules:\n';
    yaml += '  - DOMAIN-SUFFIX,local,DIRECT\n';
    yaml += '  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve\n';
    yaml += '  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve\n';
    yaml += '  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve\n';
    yaml += '  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve\n';
    yaml += '  - IP-CIDR6,fe80::/10,DIRECT,no-resolve\n';
    yaml += '  - GEOSITE,private,DIRECT\n';
    yaml += '  - GEOSITE,CN,DIRECT\n';
    yaml += '  - GEOIP,CN,DIRECT,no-resolve\n';
    yaml += '  - MATCH,"🚀 节点选择"\n';

    return yaml;
}

// 生成Surge配置（Surge 不支持 XHTTP，此处会跳过 XHTTP 节点）
function generateSurgeConfig(links) {
    const isXhttpLink = (link) => /[?&]type=xhttp(&|#|$)/.test(link);
    const usable = links.filter(link => !isXhttpLink(link));
    let config = '[Proxy]\n';
    usable.forEach(link => {
        const name = decodeURIComponent(link.split('#')[1] || '节点');
        config += `${name} = vless, ${link.match(/@([^:]+):(\d+)/)?.[1] || ''}, ${link.match(/@[^:]+:(\d+)/)?.[1] || '443'}, username=${link.match(/vless:\/\/([^@]+)@/)?.[1] || ''}, tls=${link.includes('security=tls')}, ws=true, ws-path=${link.match(/path=([^&#]+)/)?.[1] || '/'}, ws-headers=Host:${link.match(/host=([^&#]+)/)?.[1] || ''}\n`;
    });
    if (usable.length === 0) {
        config += '# 当前订阅仅包含 XHTTP 节点，Surge 不支持 XHTTP 传输，请在面板中关闭 XHTTP 后重新生成\n';
    }
    config += '\n[Proxy Group]\nPROXY = select, ' + usable.map((link, i) => decodeURIComponent(link.split('#')[1] || `节点${i + 1}`)).join(', ') + '\n';
    return config;
}

// 生成Quantumult配置（Quantumult X 不支持 XHTTP，此处会跳过 XHTTP 节点）
function generateQuantumultConfig(links) {
    const isXhttpLink = (link) => /[?&]type=xhttp(&|#|$)/.test(link);
    return btoa(links.filter(link => !isXhttpLink(link)).join('\n'));
}

// 生成iOS 26风格的主页
function generateHomePage(scuValue) {
    const scu = scuValue || 'https://api.v1.mk/sub';
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <title>服务器优选工具</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
            -webkit-tap-highlight-color: transparent;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif;
            background: linear-gradient(180deg, #f5f5f7 0%, #ffffff 50%, #fafafa 100%);
            color: #1d1d1f;
            min-height: 100vh;
            padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
            overflow-x: hidden;
        }
        
        .container {
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        
        .header {
            text-align: center;
            padding: 48px 20px 32px;
        }
        
        .header h1 {
            font-size: 40px;
            font-weight: 700;
            letter-spacing: -0.3px;
            color: #1d1d1f;
            margin-bottom: 8px;
            line-height: 1.1;
        }
        
        .header p {
            font-size: 17px;
            color: #86868b;
            font-weight: 400;
            line-height: 1.5;
        }
        
        .card {
            background: rgba(255, 255, 255, 0.75);
            backdrop-filter: blur(30px) saturate(200%);
            -webkit-backdrop-filter: blur(30px) saturate(200%);
            border-radius: 24px;
            padding: 28px;
            margin-bottom: 20px;
            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.05);
            border: 0.5px solid rgba(0, 0, 0, 0.06);
            will-change: transform;
        }
        
        .form-group {
            margin-bottom: 24px;
        }
        
        .form-group:last-child {
            margin-bottom: 0;
        }
        
        .form-group label {
            display: block;
            font-size: 13px;
            font-weight: 600;
            color: #86868b;
            margin-bottom: 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        
        .form-group input,
        .form-group textarea,
        .form-group select {
            width: 100%;
            padding: 14px 16px;
            font-size: 17px;
            font-weight: 400;
            color: #1d1d1f;
            background: rgba(142, 142, 147, 0.12);
            border: 2px solid transparent;
            border-radius: 12px;
            outline: none;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            -webkit-appearance: none;
        }
        
        .form-group select {
            cursor: pointer;
            padding-right: 36px;
            background-image: linear-gradient(45deg, transparent 50%, #86868b 50%), linear-gradient(135deg, #86868b 50%, transparent 50%);
            background-position: calc(100% - 18px) 52%, calc(100% - 12px) 52%;
            background-size: 6px 6px, 6px 6px;
            background-repeat: no-repeat;
        }
        
        .form-group input:focus,
        .form-group textarea:focus,
        .form-group select:focus {
            background: rgba(142, 142, 147, 0.16);
            border-color: #007AFF;
            transform: scale(1.005);
        }
        
        .form-group input::placeholder,
        .form-group textarea::placeholder {
            color: #86868b;
        }
        
        .form-group small {
            display: block;
            margin-top: 8px;
            color: #86868b;
            font-size: 13px;
            line-height: 1.4;
        }
        
        .list-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 0;
            min-height: 52px;
            cursor: pointer;
            border-bottom: 0.5px solid rgba(0, 0, 0, 0.08);
            transition: background-color 0.15s ease;
        }
        
        .list-item:last-child {
            border-bottom: none;
        }
        
        .list-item:active {
            background-color: rgba(142, 142, 147, 0.08);
            margin: 0 -28px;
            padding-left: 28px;
            padding-right: 28px;
        }
        
        .list-item-label {
            font-size: 17px;
            font-weight: 400;
            color: #1d1d1f;
            flex: 1;
        }
        
        .list-item-description {
            font-size: 13px;
            color: #86868b;
            margin-top: 4px;
            line-height: 1.4;
        }
        
        .switch {
            position: relative;
            width: 51px;
            height: 31px;
            background: rgba(142, 142, 147, 0.3);
            border-radius: 16px;
            transition: background 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            cursor: pointer;
            flex-shrink: 0;
        }
        
        .switch.active {
            background: #34C759;
        }
        
        .switch::after {
            content: '';
            position: absolute;
            top: 2px;
            left: 2px;
            width: 27px;
            height: 27px;
            background: #ffffff;
            border-radius: 50%;
            transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0, 0, 0, 0.1);
        }
        
        .switch.active::after {
            transform: translateX(20px);
        }
        
        .btn {
            width: 100%;
            padding: 16px;
            font-size: 17px;
            font-weight: 600;
            color: #ffffff;
            background: #007AFF;
            border: none;
            border-radius: 14px;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            margin-top: 8px;
            -webkit-appearance: none;
            box-shadow: 0 4px 12px rgba(0, 122, 255, 0.25);
            will-change: transform;
        }
        
        .btn:hover {
            background: #0051D5;
            box-shadow: 0 6px 16px rgba(0, 122, 255, 0.3);
        }
        
        .btn:active {
            transform: scale(0.97);
            box-shadow: 0 2px 8px rgba(0, 122, 255, 0.2);
        }
        
        .btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
            transform: none;
        }
        
        .btn-secondary {
            background: rgba(142, 142, 147, 0.12);
            color: #007AFF;
            box-shadow: none;
        }
        
        .btn-secondary:hover {
            background: rgba(142, 142, 147, 0.16);
        }
        
        .btn-secondary:active {
            background: rgba(142, 142, 147, 0.2);
        }
        
        .result {
            margin-top: 20px;
            padding: 16px;
            background: rgba(142, 142, 147, 0.12);
            border-radius: 12px;
            font-size: 15px;
            color: #1d1d1f;
            word-break: break-all;
            display: none;
            line-height: 1.5;
        }
        
        .result.show {
            display: block;
        }
        
        .result-card {
            padding: 16px;
            background: rgba(255, 255, 255, 0.9);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border-radius: 12px;
            margin-bottom: 12px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
            border: 0.5px solid rgba(0, 0, 0, 0.06);
        }
        
        .result-url {
            margin-top: 12px;
            padding: 12px;
            background: rgba(0, 122, 255, 0.1);
            border-radius: 10px;
            font-size: 13px;
            color: #007aff;
            word-break: break-all;
            line-height: 1.5;
        }
        
        .copy-btn {
            margin-top: 8px;
            padding: 10px 16px;
            font-size: 15px;
            background: rgba(0, 122, 255, 0.1);
            color: #007aff;
            border: none;
            border-radius: 10px;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        
        .copy-btn:active {
            background: rgba(0, 122, 255, 0.2);
            transform: scale(0.98);
        }
        
        .client-btn {
            padding: 12px 16px;
            font-size: 14px;
            font-weight: 500;
            color: #007AFF;
            background: rgba(0, 122, 255, 0.1);
            border: 1px solid rgba(0, 122, 255, 0.2);
            border-radius: 12px;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            -webkit-appearance: none;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        
        .client-btn:active {
            transform: scale(0.97);
            background: rgba(0, 122, 255, 0.2);
            border-color: rgba(0, 122, 255, 0.3);
        }
        
        .checkbox-label {
            display: flex;
            align-items: center;
            cursor: pointer;
            font-size: 17px;
            font-weight: 400;
            user-select: none;
            -webkit-user-select: none;
            position: relative;
            z-index: 1;
            padding: 8px 0;
        }
        
        .checkbox-label input[type="checkbox"] {
            margin-right: 12px;
            width: 22px;
            height: 22px;
            cursor: pointer;
            flex-shrink: 0;
            position: relative;
            z-index: 2;
            -webkit-appearance: checkbox;
            appearance: checkbox;
        }
        
        .checkbox-label span {
            cursor: pointer;
            position: relative;
            z-index: 1;
        }
        
        @media (max-width: 480px) {
            .client-btn {
                font-size: 12px;
                padding: 10px 12px;
            }
            
            .header h1 {
                font-size: 34px;
            }
        }
        
        .footer {
            text-align: center;
            padding: 32px 20px;
            color: #86868b;
            font-size: 13px;
        }
        
        .footer a {
            color: #007AFF;
            text-decoration: none;
            font-weight: 500;
            transition: opacity 0.2s ease;
        }
        
        .footer a:active {
            opacity: 0.6;
        }
        
        @media (prefers-color-scheme: dark) {
            body {
                background: linear-gradient(180deg, #000000 0%, #1c1c1e 50%, #2c2c2e 100%);
                color: #f5f5f7;
            }
            
            .card {
                background: rgba(28, 28, 30, 0.75);
                border: 0.5px solid rgba(255, 255, 255, 0.12);
                box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3), 0 1px 3px rgba(0, 0, 0, 0.2);
            }
            
            .form-group input,
            .form-group textarea,
            .form-group select {
                background: rgba(142, 142, 147, 0.2);
                color: #f5f5f7;
            }
            
            .form-group input:focus,
            .form-group textarea:focus,
            .form-group select:focus {
                background: rgba(142, 142, 147, 0.25);
                border-color: #5ac8fa;
            }
            
            .list-item {
                border-bottom-color: rgba(255, 255, 255, 0.1);
            }
            
            .list-item:active {
                background-color: rgba(255, 255, 255, 0.08);
            }
            
            .list-item-label {
                color: #f5f5f7;
            }
            
            .switch {
                background: rgba(142, 142, 147, 0.4);
            }
            
            .switch.active {
                background: #30d158;
            }
            
            .switch::after {
                background: #ffffff;
            }
            
            .result {
                background: rgba(142, 142, 147, 0.2);
                color: #f5f5f7;
            }
            
            .result-card {
                background: rgba(28, 28, 30, 0.9);
                border-color: rgba(255, 255, 255, 0.1);
            }
            
            .checkbox-label span {
                color: #f5f5f7;
            }
            
            .client-btn {
                background: rgba(0, 122, 255, 0.15) !important;
                border-color: rgba(0, 122, 255, 0.3) !important;
                color: #5ac8fa !important;
            }
            
            .footer a {
                color: #5ac8fa !important;
            }
            
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>服务器优选工具</h1>
            <p>智能优选 • 一键生成</p>
        </div>
        
        <div class="card">
            <div class="form-group">
                <label>域名</label>
                <input type="text" id="domain" placeholder="请输入您的域名">
            </div>

            <div class="form-group">
                <label>中转地址（可选）</label>
                <input type="text" id="relayBase" placeholder="留空则直连本站；格式 http://你的VPS:端口">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">填写 VPS 反代地址后，生成的订阅链接改从该地址拉取（仅 CLASH/SING-BOX 等经 /final 的客户端生效）</small>
            </div>
            
            <div class="form-group">
                <label>UUID/Password</label>
                <input type="text" id="uuid" placeholder="请输入UUID或Password">
            </div>
            
            <div class="form-group">
                <label>WebSocket路径（可选）</label>
                <input type="text" id="customPath" placeholder="留空则使用默认路径 /" value="/">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">自定义WebSocket路径，例如：/v2ray 或 /</small>
            </div>
            
            <div class="form-group">
                <label>订阅命名（可选）</label>
                <input type="text" id="subscriptionName" placeholder="留空则使用转换器默认名称">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">用于支持文件名的客户端显示订阅名称</small>
            </div>
            
            <div class="form-group">
                <label>远程配置</label>
                <select id="remoteConfig">
                    <option value="__noauto__" selected>默认</option>
                    <option value="__adblock__">默认（自动测速）</option>
                    <option value="__sony__">默认（索尼电视专用）</option>
                    <option value="__online__">ACL4SSR 官方在线版（精简，3.5 千条）</option>
                              <option value="https://gist.githubusercontent.com/tindy2013/1fa08640a9088ac8652dbd40c5d2715b/raw/default_with_clash_adg.yml">默认（附带用于 Clash 的 AdGuard DNS）</option>
                    <option value="__nodefault__">不指定（使用后端默认）</option>
                </select>
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">用于订阅转换器生成代理组和分流规则</small>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchDomain')">
                <div>
                    <div class="list-item-label">启用优选域名</div>
                </div>
                <div class="switch active" id="switchDomain"></div>
            </div>
            <div class="form-group" id="preferredDomainGroup" style="margin-top: 12px;">
                <label>自定义优选域名（可选）</label>
                <textarea id="preferredDomains" rows="4" placeholder="留空则使用内置优选域名&#10;支持一行一个域名，或填写来源链接&#10;例如：https://bestcf.pages.dev/domain/all.txt" style="font-size: 14px; resize: vertical;"></textarea>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchIP')">
                <div>
                    <div class="list-item-label">启用优选IP</div>
                </div>
                <div class="switch active" id="switchIP"></div>
            </div>
            <div class="form-group" id="preferredIPGroup" style="margin-top: 12px;">
                <label>自定义优选IP（可选）</label>
                <textarea id="preferredIPs" rows="4" placeholder="留空则使用 uouin 动态优选IP&#10;支持一行一个IP，或 IP:端口#备注，或填写来源链接&#10;例如：https://bestcf.pages.dev/vps789/top20.txt" style="font-size: 14px; resize: vertical;"></textarea>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchGitHub')">
                <div>
                    <div class="list-item-label">启用GitHub优选</div>
                </div>
                <div class="switch active" id="switchGitHub"></div>
            </div>
            
            <div class="form-group" id="githubUrlGroup" style="margin-top: 12px;">
                <label>GitHub优选URL（可选）</label>
                <input type="text" id="githubUrl" placeholder="留空则使用默认地址" style="font-size: 15px;">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">自定义优选IP列表来源URL，留空则使用默认地址</small>
            </div>
            
            <div class="form-group" style="margin-top: 24px;">
                <label>协议选择</label>
                <div style="margin-top: 8px;">
                    <div class="list-item" onclick="toggleSwitch('switchVL')">
                        <div>
                            <div class="list-item-label">VLESS (vl)</div>
                        </div>
                        <div class="switch active" id="switchVL"></div>
                    </div>
                    <div class="list-item" onclick="toggleSwitch('switchTJ')">
                        <div>
                            <div class="list-item-label">Trojan (tj)</div>
                        </div>
                        <div class="switch" id="switchTJ"></div>
                    </div>
                    <div class="list-item" onclick="toggleSwitch('switchVM')">
                        <div>
                            <div class="list-item-label">VMess (vm)</div>
                        </div>
                        <div class="switch" id="switchVM"></div>
                    </div>
                </div>
            </div>
            
            <div class="form-group" style="margin-top: 24px;">
                <label>客户端选择</label>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin-top: 8px;">
                    <button type="button" class="client-btn" onclick="generateClientLink('clash', 'CLASH')">CLASH</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('clash', 'STASH')">STASH</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('surge', 'SURGE')">SURGE</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('sing-box', 'SING-BOX')">SING-BOX</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('loon', 'LOON')">LOON</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('quanx', 'QUANTUMULT X')" style="font-size: 13px;">QUANTUMULT X</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('v2ray', 'V2RAY')">V2RAY</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('v2ray', 'V2RAYNG')">V2RAYNG</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('v2ray', 'NEKORAY')">NEKORAY</button>
                    <button type="button" class="client-btn" onclick="generateClientLink('v2ray', 'Shadowrocket')" style="font-size: 13px;">Shadowrocket</button>
                </div>
                <div class="result-url" id="clientSubscriptionUrl" style="display: none; margin-top: 12px; padding: 12px; background: rgba(0, 122, 255, 0.1); border-radius: 8px; font-size: 13px; color: #007aff; word-break: break-all;"></div>
                <div style="display: flex; align-items: center; gap: 8px; margin-top: 10px;">
                    <label for="shortUrlProvider" style="margin: 0; font-size: 14px; color: #1d1d1f;">生成短链接</label>
                    <select id="shortUrlProvider" style="font-size: 14px; padding: 6px 10px; border-radius: 8px; border: 1px solid rgba(0,0,0,0.15); background: #fff; color: #1d1d1f;">
                        <option value="">不使用</option>
                        <option value="v1mk">v1.mk</option>
                        <option value="d1mk">d1.mk</option>
                        <option value="suoyt">suo.yt</option>
                        <option value="isgd">is.gd</option>
                    </select>
                </div>
            </div>
            
            <div class="form-group">
                <label>IP版本选择</label>
                <div style="display: flex; gap: 16px; margin-top: 8px;">
                    <label class="checkbox-label">
                        <input type="checkbox" id="ipv4Enabled" checked>
                        <span>IPv4</span>
                    </label>
                    <label class="checkbox-label">
                        <input type="checkbox" id="ipv6Enabled" checked>
                        <span>IPv6</span>
                    </label>
                </div>
            </div>
            
            <div class="form-group">
                <label>运营商选择</label>
                <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-top: 8px;">
                    <label class="checkbox-label">
                        <input type="checkbox" id="ispMobile" checked>
                        <span>移动</span>
                    </label>
                    <label class="checkbox-label">
                        <input type="checkbox" id="ispUnicom" checked>
                        <span>联通</span>
                    </label>
                    <label class="checkbox-label">
                        <input type="checkbox" id="ispTelecom" checked>
                        <span>电信</span>
                    </label>
                </div>
            </div>

            <div class="form-group">
                <label>国家/地区筛选（可选）</label>
                <input type="text" id="countryCodes" placeholder="留空则不限，例如：US 或 US,JP,SG">
                <small>按节点名里标注的国家码/机房码筛选，例如 US 会同时匹配 LAX、SJC、SEA 这类美国机房。多个用逗号分隔。只排除标了其它地区的节点，没标地区的会保留。</small>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchTLS')" style="margin-top: 8px;">
                <div>
                    <div class="list-item-label">仅TLS节点</div>
                    <div class="list-item-description">启用后只生成带TLS的节点，不生成非TLS节点（如80端口）</div>
                </div>
                <div class="switch" id="switchTLS"></div>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchECH')" style="margin-top: 8px;">
                <div>
                    <div class="list-item-label">ECH (Encrypted Client Hello)</div>
                    <div class="list-item-description">启用后节点链接将携带 ECH 参数，需客户端支持；开启时自动仅TLS</div>
                </div>
                <div class="switch" id="switchECH"></div>
            </div>
            <div class="form-group" id="echOptionsGroup" style="margin-top: 12px; display: none;">
                <label>ECH 自定义 DNS（可选）</label>
                <input type="text" id="customDNS" placeholder="例如: https://dns.joeyblog.eu.org/joeyblog" style="font-size: 14px;">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">用于 ECH 配置查询的 DoH 地址</small>
                <label style="margin-top: 12px; display: block;">ECH 域名（可选）</label>
                <input type="text" id="customECHDomain" placeholder="例如: cloudflare-ech.com" style="font-size: 14px;">
            </div>

            <div class="list-item" onclick="toggleSwitch('switchXHTTP')" style="margin-top: 8px;">
                <div>
                    <div class="list-item-label">XHTTP 传输</div>
                    <div class="list-item-description">启用后节点改用 XHTTP 传输（关闭则保持 WebSocket）</div>
                </div>
                <div class="switch" id="switchXHTTP"></div>
            </div>
            <div class="form-group" id="xhttpOptionsGroup" style="margin-top: 12px; display: none;">
                <label>XHTTP 模式</label>
                <select id="xhttpMode" style="font-size: 14px;">
                    <option value="auto" selected>auto（推荐，服务端自适应）</option>
                    <option value="stream-up">stream-up（上行长连接，需 CDN 支持 gRPC）</option>
                    <option value="packet-up">packet-up（上行分片 POST）</option>
                    <option value="stream-one">stream-one（单连接，不支持上下行分离）</option>
                </select>
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">需与服务端入站的 XHTTP 模式一致；stream-one 无法做上下行分离</small>
            </div>

            <div class="list-item" id="xsplitItem" onclick="toggleSwitch('switchXSplit')" style="margin-top: 8px; display: none;">
                <div>
                    <div class="list-item-label">上下行分离</div>
                    <div class="list-item-description">上行与下行分别走不同的地址（例如上行 CF、下行 CloudFront）</div>
                </div>
                <div class="switch" id="switchXSplit"></div>
            </div>
            <div class="form-group" id="xsplitGroup" style="margin-top: 12px; display: none;">
                <label>下行地址（必填）</label>
                <input type="text" id="xdown" placeholder="例如: d111111abcdef8.cloudfront.net" style="font-size: 14px;">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">下行流量的目标域名或 IP，可写成 host:port</small>
                <label style="margin-top: 12px; display: block;">下行端口（可选）</label>
                <input type="text" id="xdownport" placeholder="默认 443" style="font-size: 14px;">
                <label style="margin-top: 12px; display: block;">下行 Host 头（可选，默认同下行地址）</label>
                <input type="text" id="xdownhost" placeholder="例如: d111111abcdef8.cloudfront.net" style="font-size: 14px;">
                <label style="margin-top: 12px; display: block;">下行 SNI（可选，默认同下行 Host）</label>
                <input type="text" id="xdownsni" placeholder="下行 TLS 握手用的 SNI，证书需匹配" style="font-size: 14px;">
                <label style="margin-top: 12px; display: block;">下行路径（可选，默认同上行路径）</label>
                <input type="text" id="xdownpath" placeholder="例如: /CloudFront/" style="font-size: 14px;">
                <label style="margin-top: 12px; display: block;">下行模式（可选，默认 auto）</label>
                <select id="xdownmode" style="font-size: 14px;">
                    <option value="" selected>跟随上行</option>
                    <option value="auto">auto</option>
                    <option value="stream-up">stream-up</option>
                    <option value="packet-up">packet-up</option>
                </select>
            </div>
        </div>
        
        <div class="footer">
            <p>简化版优选工具 • 仅用于节点生成</p>
            <div style="margin-top: 20px; display: flex; justify-content: center; gap: 24px; flex-wrap: wrap;">
                <a href="https://github.com/byJoey/yx-auto" target="_blank" style="color: #007aff; text-decoration: none; font-size: 15px; font-weight: 500;">GitHub 项目</a>
                <a href="https://www.youtube.com/@joeyblog" target="_blank" style="color: #007aff; text-decoration: none; font-size: 15px; font-weight: 500;">YouTube @joeyblog</a>
            </div>
        </div>
    </div>
    
    <script>
        let switches = {
            switchDomain: true,
            switchIP: true,
            switchGitHub: true,
            switchVL: true,
            switchTJ: false,
            switchVM: false,
            switchTLS: false,
            switchECH: false,
            switchXHTTP: false,
            switchXSplit: false
        };
        
        function toggleSwitch(id) {
            const switchEl = document.getElementById(id);
            switches[id] = !switches[id];
            switchEl.classList.toggle('active');
            if (id === 'switchECH') {
                const echOpt = document.getElementById('echOptionsGroup');
                if (echOpt) echOpt.style.display = switches.switchECH ? 'block' : 'none';
                if (switches.switchECH && !switches.switchTLS) {
                    switches.switchTLS = true;
                    const tlsEl = document.getElementById('switchTLS');
                    if (tlsEl) tlsEl.classList.add('active');
                }
            }
            if (id === 'switchXHTTP') {
                const xOpt = document.getElementById('xhttpOptionsGroup');
                if (xOpt) xOpt.style.display = switches.switchXHTTP ? 'block' : 'none';
                const splitItem = document.getElementById('xsplitItem');
                if (splitItem) splitItem.style.display = switches.switchXHTTP ? 'flex' : 'none';
                if (!switches.switchXHTTP) {
                    switches.switchXSplit = false;
                    const splitEl = document.getElementById('switchXSplit');
                    if (splitEl) splitEl.classList.remove('active');
                    const splitGroup = document.getElementById('xsplitGroup');
                    if (splitGroup) splitGroup.style.display = 'none';
                }
                syncXSplitAvailability();
            }
            if (id === 'switchXSplit') {
                const splitGroup = document.getElementById('xsplitGroup');
                if (splitGroup) splitGroup.style.display = switches.switchXSplit ? 'block' : 'none';
            }
        }

        // stream-one 无法上下行分离，选中时禁用分离开关
        function syncXSplitAvailability() {
            const modeEl = document.getElementById('xhttpMode');
            const splitItem = document.getElementById('xsplitItem');
            if (!modeEl || !splitItem) return;
            const isStreamOne = modeEl.value === 'stream-one';
            splitItem.style.opacity = isStreamOne ? '0.45' : '';
            splitItem.style.pointerEvents = isStreamOne ? 'none' : '';
            if (isStreamOne && switches.switchXSplit) {
                switches.switchXSplit = false;
                const splitEl = document.getElementById('switchXSplit');
                if (splitEl) splitEl.classList.remove('active');
                const splitGroup = document.getElementById('xsplitGroup');
                if (splitGroup) splitGroup.style.display = 'none';
            }
        }

        // 脚本在表单之后执行，可直接绑定（不依赖 DOMContentLoaded）
        (function () {
            const modeEl = document.getElementById('xhttpMode');
            if (modeEl) modeEl.addEventListener('change', syncXSplitAvailability);
        })();
        
        
        // 订阅转换地址（从服务器注入）
        const SUB_CONVERTER_URL = "${ scu }";
        
        
        function generateClientLink(clientType, clientName) {
            const domain = document.getElementById('domain').value.trim();
            const uuid = document.getElementById('uuid').value.trim();
            const customPath = document.getElementById('customPath').value.trim() || '/';
            const subscriptionName = document.getElementById('subscriptionName').value.trim();
            const remoteConfig = document.getElementById('remoteConfig').value.trim();
            
            if (!domain || !uuid) {
                alert('请先填写域名和UUID/Password');
                return;
            }
            
            // 检查至少选择一个协议
            if (!switches.switchVL && !switches.switchTJ && !switches.switchVM) {
                alert('请至少选择一个协议（VLESS、Trojan或VMess）');
                return;
            }
            
            const ipv4Enabled = document.getElementById('ipv4Enabled').checked;
            const ipv6Enabled = document.getElementById('ipv6Enabled').checked;
            const ispMobile = document.getElementById('ispMobile').checked;
            const ispUnicom = document.getElementById('ispUnicom').checked;
            const ispTelecom = document.getElementById('ispTelecom').checked;
            const countryCodesInput = ((document.getElementById('countryCodes') || {}).value || '').trim();
            
            const githubUrl = document.getElementById('githubUrl').value.trim();
            const preferredDomains = document.getElementById('preferredDomains').value.trim();
            const preferredIPs = document.getElementById('preferredIPs').value.trim();
            
            const currentUrl = new URL(window.location.href);
            const baseUrl = currentUrl.origin;
            let relayBase = ((document.getElementById('relayBase') || {}).value || '').trim();
            while (relayBase.slice(-1) === '/') relayBase = relayBase.slice(0, -1);
            const outputBase = relayBase || baseUrl;
            const CFG_FILE_MAP = { '__noauto__': 'clash-rules-noauto.ini', '__adblock__': 'clash-rules.ini', '__sony__': 'clash-rules-sony.ini', '__online__': 'clash-rules-online.ini', '__nodefault__': 'clash-rules-default.ini' };
            const effectiveRemote = CFG_FILE_MAP[remoteConfig] ? baseUrl + '/' + uuid + '/' + CFG_FILE_MAP[remoteConfig] : remoteConfig;
            let subscriptionUrl = \`\${baseUrl}/\${uuid}/sub?domain=\${encodeURIComponent(domain)}&epd=\${switches.switchDomain ? 'yes' : 'no'}&epi=\${switches.switchIP ? 'yes' : 'no'}&egi=\${switches.switchGitHub ? 'yes' : 'no'}\`;
            
            if (preferredDomains) {
                subscriptionUrl += \`&pdu=\${encodeURIComponent(preferredDomains)}\`;
            }
            if (preferredIPs) {
                subscriptionUrl += \`&ipu=\${encodeURIComponent(preferredIPs)}\`;
            }
            
            // 添加GitHub优选URL
            if (githubUrl) {
                subscriptionUrl += \`&piu=\${encodeURIComponent(githubUrl)}\`;
            }
            
            // 添加协议选择
            if (switches.switchVL) subscriptionUrl += '&ev=yes';
            if (switches.switchTJ) subscriptionUrl += '&et=yes';
            if (switches.switchVM) subscriptionUrl += '&mess=yes';
            
            if (!ipv4Enabled) subscriptionUrl += '&ipv4=no';
            if (!ipv6Enabled) subscriptionUrl += '&ipv6=no';
            if (!ispMobile) subscriptionUrl += '&ispMobile=no';
            if (!ispUnicom) subscriptionUrl += '&ispUnicom=no';
            if (!ispTelecom) subscriptionUrl += '&ispTelecom=no';
            if (countryCodesInput) subscriptionUrl += \`&cc=\${encodeURIComponent(countryCodesInput)}\`;
            
            // 添加TLS控制（ECH 开启时也会在服务端强制仅 TLS）
            if (switches.switchTLS) subscriptionUrl += '&dkby=yes';
            if (switches.switchECH) {
                subscriptionUrl += '&ech=yes';
                const dnsVal = document.getElementById('customDNS') && document.getElementById('customDNS').value.trim();
                if (dnsVal) subscriptionUrl += \`&customDNS=\${encodeURIComponent(dnsVal)}\`;
                const domainVal = document.getElementById('customECHDomain') && document.getElementById('customECHDomain').value.trim();
                if (domainVal) subscriptionUrl += \`&customECHDomain=\${encodeURIComponent(domainVal)}\`;
            }
            
            // 添加自定义路径
            if (customPath && customPath !== '/') {
                subscriptionUrl += \`&path=\${encodeURIComponent(customPath)}\`;
            }

            // XHTTP 传输与上下行分离
            if (switches.switchXHTTP) {
                subscriptionUrl += '&xt=1';
                const xModeEl = document.getElementById('xhttpMode');
                const xMode = xModeEl ? xModeEl.value : 'auto';
                if (xMode && xMode !== 'auto') {
                    subscriptionUrl += \`&xmode=\${encodeURIComponent(xMode)}\`;
                }
                if (switches.switchXSplit && xMode !== 'stream-one') {
                    const xdown = (document.getElementById('xdown').value || '').trim();
                    if (!xdown) {
                        alert('已开启上下行分离，请填写下行地址');
                        return;
                    }
                    subscriptionUrl += '&xsplit=1';
                    subscriptionUrl += \`&xdown=\${encodeURIComponent(xdown)}\`;
                    const xdownport = (document.getElementById('xdownport').value || '').trim();
                    if (xdownport) subscriptionUrl += \`&xdownport=\${encodeURIComponent(xdownport)}\`;
                    const xdownhost = (document.getElementById('xdownhost').value || '').trim();
                    if (xdownhost) subscriptionUrl += \`&xdownhost=\${encodeURIComponent(xdownhost)}\`;
                    const xdownsni = (document.getElementById('xdownsni').value || '').trim();
                    if (xdownsni) subscriptionUrl += \`&xdownsni=\${encodeURIComponent(xdownsni)}\`;
                    const xdownpath = (document.getElementById('xdownpath').value || '').trim();
                    if (xdownpath) subscriptionUrl += \`&xdownpath=\${encodeURIComponent(xdownpath)}\`;
                    const xdownmodeEl = document.getElementById('xdownmode');
                    const xdownmode = xdownmodeEl ? xdownmodeEl.value : '';
                    if (xdownmode) subscriptionUrl += \`&xdownmode=\${encodeURIComponent(xdownmode)}\`;
                }
            }
            
            let finalUrl = subscriptionUrl;
            let displayName = clientName || '';
            
            if (clientType !== 'v2ray') {
                const encodedUrl = encodeURIComponent(subscriptionUrl);
                // 走本站 /final 中转（worker 云端代拉 api.v1.mk 并缓存），客户端只访问本域，避开被劣化的第三方 SNI
                finalUrl = outputBase + '/' + uuid + '/final?target=' + clientType + '&url=' + encodedUrl + '&insert=false';
                if (effectiveRemote) {
                    finalUrl += '&config=' + encodeURIComponent(effectiveRemote);
                }
                finalUrl += '&emoji=true&list=false&xudp=false&udp=false&tfo=false&expand=true&scv=false&fdn=false&new_name=true';
            }
            
            const finishDisplay = (urlToShow) => {
                const urlElement = document.getElementById('clientSubscriptionUrl');
                urlElement.textContent = urlToShow;
                urlElement.style.display = 'block';
                navigator.clipboard.writeText(urlToShow).then(() => {
                    alert(displayName + ' 订阅链接已复制');
                }, () => {
                    alert(displayName + ' 订阅链接已生成');
                });
            };
            
            const providerEl = document.getElementById('shortUrlProvider');
            const provider = providerEl ? providerEl.value : '';
            if (provider) {
                fetch('/shorten?url=' + encodeURIComponent(finalUrl) + '&provider=' + encodeURIComponent(provider))
                    .then(r => { if (!r.ok) throw new Error('fail'); return r.text(); })
                    .then(t => {
                        const shortUrl = (t || '').trim();
                        finishDisplay(shortUrl.startsWith('http') ? shortUrl : finalUrl);
                    })
                    .catch(() => finishDisplay(finalUrl));
            } else {
                finishDisplay(finalUrl);
            }
        }
    </script>
</body>
</html>`;
}

// 最终订阅中转: /{UUID}/final?<与 api.v1.mk 相同的参数>
// worker 在云端代拉 api.v1.mk（服务器到服务器，不经过被劣化的线路），结果进 CF 边缘缓存；
// 上游 5xx/网络失败自动重试一次，仍失败则回退最长 7 天的旧快照（stale-if-error）；
// 客户端只访问本站域名，响应为 text/plain 且不带 content-disposition，浏览器直接内联显示。
// 判断转换结果是否完整：clash 必须有 MATCH 收尾规则、sing-box 必须是完整 JSON、surge/loon/quanx 必须有收尾规则
function looksCompleteSubscription(buf, target) {
    if (!buf || buf.byteLength < 4096) return false;
    let text = '';
    try {
        text = new TextDecoder().decode(buf);
    } catch (e) {
        return false;
    }
    if (!/\n\s*$/.test(text)) return false;
    const t = String(target || 'clash').toLowerCase();
    if (t === 'singbox' || t === 'sing-box') {
        return /^\s*\{/.test(text) && /\}\s*$/.test(text);
    }
    if (/\bMATCH,/.test(text)) return true;
    if (/\bFINAL,/.test(text)) return true;
    return /\bfinal,\s*(DIRECT|PROXY|REJECT)/i.test(text);
}

async function handleFinalRequest(request, env, ctx) {
    const FRESH_SEC = 1800;
    const STALE_SEC = 604800;
    const url = new URL(request.url);
    const ALLOW = ['target', 'url', 'config', 'insert', 'emoji', 'list', 'xudp', 'udp', 'tfo', 'expand', 'scv', 'fdn', 'new_name', 'ver'];
    const qs = new URLSearchParams();
    for (const k of ALLOW) {
        const v = url.searchParams.get(k);
        if (v !== null) qs.set(k, v);
    }
    if (!qs.get('url')) {
        return new Response('missing url', { status: 400 });
    }
    if (!qs.get('target')) {
        qs.set('target', 'clash');
    }
    // 内层订阅地址统一改写为本次请求的域名：换域名/换访问入口后旧链接依然可用
    try {
        const inner = new URL(qs.get('url'));
        inner.protocol = url.protocol;
        inner.host = url.host;
        qs.set('url', inner.toString());
    } catch (e) { }
    const upstream = (env && env.scu ? env.scu : scu) + '?' + qs.toString();
    // 缓存键带版本号：校验规则变更后自动作废旧快照
    const cacheKey = new Request(upstream + '&__cfgv=2', { method: 'GET' });
    const now = Math.floor(Date.now() / 1000);
    const cached = await caches.default.match(cacheKey);
    const storedAt = cached ? (parseInt(cached.headers.get('X-Stored-At') || '0', 10) || 0) : 0;
    if (cached && now - storedAt < FRESH_SEC) {
        const out = new Response(cached.body, cached);
        out.headers.set('X-Final-Cache', 'HIT');
        out.headers.set('Cache-Control', 'public, max-age=600');
        return out;
    }
    let upstreamResp = null;
    for (let attempt = 0; attempt < 2 && !upstreamResp; attempt++) {
        try {
            const r = await fetch(upstream, {
                headers: { 'User-Agent': request.headers.get('User-Agent') || 'clash.meta' },
                signal: AbortSignal.timeout(30000)
            });
            if (r.ok || r.status < 500) {
                upstreamResp = r;
            }
        } catch (e) { }
    }
    if (upstreamResp && upstreamResp.ok) {
        let body = null;
        try {
            body = await upstreamResp.arrayBuffer();
        } catch (e) {
            body = null;
        }
        // 上游抖动时会返回截断的 200（Content-Length 也可能一致）：校验不过就当作失败
        if (!looksCompleteSubscription(body, qs.get('target'))) {
            body = null;
            upstreamResp = null;
        } else {
            ctx.waitUntil(caches.default.put(cacheKey, new Response(body, {
                headers: {
                    'Content-Type': 'text/plain; charset=utf-8',
                    'Cache-Control': 'public, max-age=' + STALE_SEC,
                    'X-Stored-At': String(now)
                }
            })));
            return new Response(body, {
                headers: {
                    'Content-Type': 'text/plain; charset=utf-8',
                    'Cache-Control': 'public, max-age=600',
                    'X-Final-Cache': 'MISS'
                }
            });
        }
    }
    if (upstreamResp) {
        return new Response(upstreamResp.body, {
            status: upstreamResp.status,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Final-Cache': 'PASS' }
        });
    }
    if (cached) {
        const out = new Response(cached.body, cached);
        out.headers.set('X-Final-Cache', 'STALE');
        out.headers.set('Cache-Control', 'public, max-age=60');
        return out;
    }
    return new Response('upstream unavailable, retry later', { status: 502 });
}

// 主处理函数
export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const path = url.pathname;
        
        // 主页
        if (path === '/' || path === '') {
            const scuValue = env?.scu || scu;
            return new Response(generateHomePage(scuValue), {
                headers: { 'Content-Type': 'text/html; charset=utf-8' }
            });
        }
        
        // 短链接生成: /shorten?url=<长链接>&provider=<v1mk|d1mk|suoyt|isgd|tinyurl>
        // mk 系协议: POST https://{host}/short，multipart 字段 longUrl=base64(长链接)，需带浏览器 UA + suburl Origin/Referer，返回 {Code:1, ShortUrl}
        if (path === '/shorten') {
            const longUrl = url.searchParams.get('url');
            if (!longUrl) {
                return new Response('missing url', { status: 400 });
            }
            const provider = url.searchParams.get('provider') || 'v1mk';
            const MK_HOSTS = { v1mk: 'v1.mk', d1mk: 'd1.mk', suoyt: 'suo.yt' };
            const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
            const tryText = async (api) => {
                const resp = await fetch(api, { headers: { 'User-Agent': BROWSER_UA } });
                if (!resp.ok) return '';
                const text = (await resp.text()).trim();
                return (text.startsWith('http') && text.length < 100) ? text : '';
            };
            const chain = [];
            if (MK_HOSTS[provider]) chain.push('mk');
            if (provider !== 'tinyurl') chain.push('isgd');
            chain.push('tinyurl');
            for (const kind of chain) {
                try {
                    if (kind === 'mk') {
                        const fd = new FormData();
                        fd.append('longUrl', btoa(longUrl));
                        const resp = await fetch('https://' + MK_HOSTS[provider] + '/short', {
                            method: 'POST',
                            body: fd,
                            headers: {
                                'User-Agent': BROWSER_UA,
                                'Origin': 'https://suburl.v1.mk',
                                'Referer': 'https://suburl.v1.mk/'
                            }
                        });
                        const data = await resp.json();
                        if (data && data.Code === 1 && data.ShortUrl) {
                            return new Response(data.ShortUrl, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
                        }
                    } else if (kind === 'isgd') {
                        const shortUrl = await tryText('https://is.gd/create.php?format=simple&url=' + encodeURIComponent(longUrl));
                        if (shortUrl) {
                            return new Response(shortUrl, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
                        }
                    } else {
                        const shortUrl = await tryText('https://tinyurl.com/api-create.php?url=' + encodeURIComponent(longUrl));
                        if (shortUrl) {
                            return new Response(shortUrl, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
                        }
                    }
                } catch (e) { }
            }
            return new Response('shorten failed', { status: 502 });
        }
        
        // 测试优选API API: /test-optimize-api?url=xxx&port=443
        if (path === '/test-optimize-api') {
            if (request.method === 'OPTIONS') {
                return new Response(null, {
                    headers: {
                        'Access-Control-Allow-Origin': '*',
                        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                        'Access-Control-Allow-Headers': 'Content-Type'
                    }
                });
            }
            
            const apiUrl = url.searchParams.get('url');
            const port = url.searchParams.get('port') || '443';
            const timeout = parseInt(url.searchParams.get('timeout') || '3000');
            
            if (!apiUrl) {
                return new Response(JSON.stringify({ 
                    success: false, 
                    error: '缺少url参数' 
                }), {
                    status: 400,
                    headers: { 
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            }
            
            try {
                const results = await 请求优选API([apiUrl], port, timeout);
                return new Response(JSON.stringify({ 
                    success: true, 
                    results: results,
                    total: results.length,
                    message: `成功获取 ${results.length} 个优选IP`
                }, null, 2), {
                    headers: { 
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            } catch (error) {
                return new Response(JSON.stringify({ 
                    success: false, 
                    error: error.message 
                }), {
                    status: 500,
                    headers: { 
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            }
        }
        
        // 自定义 Clash 底座: /{UUID}/clash-base.yaml （fake-ip DNS，供 api.v1.mk 的 clash_rule_base 使用）
        if (path.endsWith('/clash-base.yaml')) {
            return new Response(CUSTOM_CLASH_BASE_YAML.join(String.fromCharCode(10)), {
                headers: { 'Content-Type': 'text/yaml; charset=utf-8', 'Cache-Control': 'no-store' }
            });
        }

        // 自定义规则模板: /{UUID}/clash-rules*.ini （各模板原文 + 指向底座的 clash_rule_base，供 api.v1.mk 的 config= 使用）
        const RULE_TPL_FILES = {
            'clash-rules.ini': ACL4SSR_INI_LINES,
            'clash-rules-noauto.ini': ACL4SSR_NOAUTO_INI_LINES,
            'clash-rules-sony.ini': SONY_INI_LINES,
            'clash-rules-online.ini': ACL4SSR_ONLINE_INI_LINES,
                      'clash-rules-default.ini': null
        };
        for (const ruleFile in RULE_TPL_FILES) {
            if (path.endsWith('/' + ruleFile)) {
                const iniUuid = path.slice(1, path.length - ruleFile.length - 1);
                const origin = new URL(request.url).origin;
                const iniLines = ['[custom]', 'clash_rule_base=' + origin + '/' + iniUuid + '/clash-base.yaml'];
                const tplBody = RULE_TPL_FILES[ruleFile];
                if (tplBody) {
                    iniLines.push.apply(iniLines, tplBody);
                }
                return new Response(iniLines.join(String.fromCharCode(10)) + String.fromCharCode(10), {
                    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
                });
            }
        }

        // 最终订阅中转: /{UUID}/final?target=clash&url=...&config=...  云端代拉 api.v1.mk + 边缘缓存
        if (/^\/[^\/]+\/final$/.test(path)) {
            return await handleFinalRequest(request, env, ctx);
        }
        
        // 订阅请求格式: /{UUID或Password}/sub?domain=xxx&epd=yes&epi=yes&egi=yes
        const pathMatch = path.match(/^\/([^\/]+)\/sub$/);
        if (pathMatch) {
            const uuid = pathMatch[1];
            
            const domain = url.searchParams.get('domain');
            if (!domain) {
                return new Response('缺少域名参数', { status: 400 });
            }
            
            // 从URL参数获取配置
            epd = url.searchParams.get('epd') !== 'no';
            epi = url.searchParams.get('epi') !== 'no';
            egi = url.searchParams.get('egi') !== 'no';
            const piu = url.searchParams.get('piu') || defaultIPURL;
            const preferredDomainInput = url.searchParams.get('pdu') || '';
            const preferredIPInput = url.searchParams.get('ipu') || '';
            
            // 协议选择
            const evEnabled = url.searchParams.get('ev') === 'yes' || (url.searchParams.get('ev') === null && ev);
            const etEnabled = url.searchParams.get('et') === 'yes';
            const vmEnabled = url.searchParams.get('mess') === 'yes';
            
            // IPv4/IPv6选择
            const ipv4Enabled = url.searchParams.get('ipv4') !== 'no';
            const ipv6Enabled = url.searchParams.get('ipv6') !== 'no';
            
            // 运营商选择
            const ispMobile = url.searchParams.get('ispMobile') !== 'no';
            const ispUnicom = url.searchParams.get('ispUnicom') !== 'no';
            const ispTelecom = url.searchParams.get('ispTelecom') !== 'no';

            // 国家/地区筛选（cc=US 或 cc=US,JP；不传 = 不筛选）
            const countryCodes = parseCountryCodes(url.searchParams.get('cc') || '');
            
            // TLS控制（ECH 开启时强制仅 TLS）
            let disableNonTLS = url.searchParams.get('dkby') === 'yes';
            const echParam = url.searchParams.get('ech');
            const echEnabled = echParam === 'yes' || (echParam === null && enableECH);
            if (echEnabled) disableNonTLS = true;
            const customDNSParam = url.searchParams.get('customDNS') || customDNS;
            const customECHDomainParam = url.searchParams.get('customECHDomain') || customECHDomain;
            const echConfig = echEnabled ? `${customECHDomainParam}+${customDNSParam}` : null;

            // 自定义路径
            const customPath = url.searchParams.get('path') || '/';

            // XHTTP 传输（xt=1 启用；xsplit=1 开启上下行分离）
            const xtParam = url.searchParams.get('xt');
            const xhttpEnabled = xtParam === '1' || xtParam === 'yes';
            const xhttp = xhttpEnabled ? {
                enabled: true,
                mode: url.searchParams.get('xmode') || 'auto',
                split: (url.searchParams.get('xsplit') || '') === '1',
                download: url.searchParams.get('xdown') || '',
                dlHost: url.searchParams.get('xdownhost') || '',
                dlPort: url.searchParams.get('xdownport') || '',
                dlSni: url.searchParams.get('xdownsni') || '',
                dlPath: url.searchParams.get('xdownpath') || '',
                dlMode: url.searchParams.get('xdownmode') || ''
            } : null;
            if (xhttp && xhttp.split && !xhttp.download) {
                xhttp.split = false;
            }

            return await handleSubscriptionRequest(request, uuid, domain, piu, ipv4Enabled, ipv6Enabled, ispMobile, ispUnicom, ispTelecom, evEnabled, etEnabled, vmEnabled, disableNonTLS, customPath, echConfig, preferredDomainInput, preferredIPInput, xhttp, countryCodes);
        }
        
        return new Response('Not Found', { status: 404 });
    }
};
