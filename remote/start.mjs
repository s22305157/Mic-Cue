import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { parseArgs } from 'node:util'
import { startRemote } from './server.mjs'

try {
  const { values } = parseArgs({ options: {
    host: { type: 'string' },
    port: { type: 'string', default: '4178' },
    cert: { type: 'string' },
    key: { type: 'string' }
  } })
  const lan = Object.values(networkInterfaces()).flat().filter(item =>
    item.family === 'IPv4' && !item.internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(item.address))
  const host = values.host ?? (lan.length === 1 ? lan[0].address : undefined)
  if (!lan.some(item => item.address === host)) {
    throw new Error('請用 --host 指定電腦連接舞台網路的 IPv4。可用位址：' + (lan.map(item => item.address).join('、') || '無'))
  }
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('連接埠須為 1024～65535 的整數。')
  if (!!values.cert !== !!values.key) throw new Error('HTTPS 需要同時指定 --cert 和 --key。')
  const tls = values.cert && { cert: readFileSync(values.cert), key: readFileSync(values.key) }
  const remote = await startRemote({ host, port, desktopPort: 4178, tls })
  console.log('在 Chrome 開啟電腦控制台：' + remote.desktopUrl)
  console.log('手機入口：' + remote.phoneUrl + '（請掃描控制台的配對 QR Code）')
  console.log('按 Ctrl+C 結束這次演出的連線。')
  process.once('SIGINT', () => remote.close())
  process.once('SIGTERM', () => remote.close())
} catch (error) {
  console.error(error.code === 'EADDRINUSE' ? '遙控器的連接埠已被使用。請先關閉上一個遙控器或占用連接埠的程式。' : error.message)
  process.exitCode = 1
}
