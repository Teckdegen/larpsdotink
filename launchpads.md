# Launchpads on Ink (chain 57073)

Checked 24 December 2026. "24h" is counted from contract events over the last 86,400 blocks.

| Launchpad | Site | Contract | 24h |
|---|---|---|---|
| Hookit | hookit.fun | `0x8098ed381d8145682618eb2de779db0d06d4050a` (main) | 782 launches |
| Hookit | | `0xa770fdc230ac498563279d00d0519ece7b04f109` (second) | 57 launches |
| Hookit | | `0xab6eae3092ae574bef0a16505fdf137072dcafdd` (older, made HKT) | 0 |
| Sentry | sentry.trading | `0x802ee2d4fd825075ca133d406214905033504314` (Calamari pools) | 447 launches |
| Sentry | | `0xcf44b151aee1ef69677f24caded4d2d61b0d45bd`, `0xdc37e11b68052d1539fa23386ee58ac444bf5be1`, `0x733733e8eabb94832847abf0e0eed6031c3eb2e4` (older) | 0 |
| Krakt | krakt.fun | `0xb68a4ba9c58656e7d442309eb24ae471cb4607f7` (router) | 75 launch-and-buys, plain launches not counted |
| Tsunami | not found | `0x5934a5c377309453746ee8aa5194f671930c09fa` | 7 |
| InkyPump | inkypump.com | `0x1d74317d760f2c72a94386f50e8d10f2c902b899` (V1, closed to new launches) | newer contract not found yet |
| Kalos | m.kalos.fun | `0x9ab821df794d93f985bba88691684ec4234b65cf` (hook) | 1 |
| inkcoming | inkcoming.fun | lockers `0x9ea8ac56375ea093f83893dce7a820bb80a45b1e`, `0xe51a98043dd90fc0e1119b0e2a39f702e2fc45d8`, `0x5103e2739ab46ec2168f76f057c631eee7d4b844` | about 2 locker events |
| Octopad | octopad.fun | `0x5cee8fbd2613dcd57721f38d1352271340325723` | none on this contract, launches may use another |
| KrakinK | not found | `0x7e038e8ceedab75294f9c41a9f670f4cfcbda704` | 0 |
| ALPHA | not found | `0x486df81e026826455fd783c56aaaced86cd4cc50` | 0 |
| inkLaunch | inklaunch.fun | not found yet | unknown |

Published source: Hookit (all three), Krakt router, KrakinK.

## Data sources on Ink

Works: Alchemy (token transfers, wallet funding), DexScreener, GeckoTerminal, Sourcify, GoPlus wallet check,
public RPC logs (1,000 blocks a call).

Doesn't work: Ink explorer API (blocks automated requests), Etherscan, Routescan, Honeypot.is, GoPlus token check,
Alchemy internal transfers.

Holder lists have to be built from transfers. A small token (118 transfers) took 2.5s and its top 5 matched the chain.
WIRED was still unfinished after 25,000 transfers and 20s, so busy tokens need another method.
