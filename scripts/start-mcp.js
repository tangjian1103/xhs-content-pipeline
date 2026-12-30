'use strict';
/**
 * 启动 xiaohongshu-mcp（读取 .env 里的 MCP_BROWSER_BIN 复用本机 Chromium）
 * 用法: node scripts/start-mcp.js [--headless]
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('../src/config');

const VENDOR = path.join(config.root, 'vendor');
const EXE = path.join(VENDOR, 'xiaohongshu-mcp-windows-amd64.exe');

if (!fs.existsSync(EXE)) {
  console.error('未找到 MCP 程序，先运行: node scripts/download-mcp.js');
  process.exit(1);
}

const headless = process.argv.includes('--headless');
const args = [headless ? '-headless=true' : '-headless=false'];
if (config.mcpBrowserBin && fs.existsSync(config.mcpBrowserBin)) {
  args.push(`-rod=bin=${config.mcpBrowserBin.replace(/\\/g, '/')}`);
  console.log('复用浏览器:', config.mcpBrowserBin);
} else {
  console.log('未配置 MCP_BROWSER_BIN，首次运行会自行下载浏览器（约 190MB）');
}

console.log(`启动 MCP: ${config.search.mcp.url}`);
const child = spawn(EXE, args, { cwd: VENDOR, stdio: 'inherit', windowsHide: false });

child.on('exit', (code) => {
  console.log('MCP 已退出，code =', code);
  process.exit(code ?? 0);
});
