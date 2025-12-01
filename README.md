# 币安稳定币现货行情监听系统

一个用于监听币安交易所稳定币现货行情的Node.js程序，当价格涨跌幅超过设定阈值时自动报警，帮助实现低买高卖策略。

## 功能特点

- 🔄 实时监听多个稳定币交易对的价格变化
- 📊 自动计算涨跌幅百分比
- 🚨 价格异常时自动报警（支持自定义报警逻辑）
- 💰 **自动交易套利**：报警触发时自动执行买卖交易
- 🔁 自动重连机制，确保监控不中断
- ⚙️ 可配置的涨跌幅阈值
- 💡 提供买入/卖出建议
- 📝 完整的日志记录系统（按日期分割日志文件）
- 📈 交易记录和统计功能
- 🚀 PM2 进程管理支持（自动重启、日志管理）

## 安装

```bash
# 安装依赖（包括PM2）
npm install

# 全局安装PM2（可选，推荐）
npm install -g pm2
```

## 配置

编辑 `config.json` 文件来配置监控参数：

```json
{
  "symbols": [
    "USDCUSDT",
    "BUSDUSDT",
    "TUSDUSDT",
    "USDPUSDT",
    "FDUSDUSDT"
  ],
  "priceThreshold": 0.001,
  "showRealtimePrice": true,
  "logDir": "./logs"
}
```

### 配置说明

- **symbols**: 要监控的交易对列表（币安交易对符号，如 USDCUSDT）
- **priceThreshold**: 涨跌幅阈值（小数形式，0.001 表示 0.1%）
- **showRealtimePrice**: 是否实时显示价格变化
- **logDir**: 日志文件存储目录（默认：./logs）
- **api**: API配置（用于自动交易）
  - **apiKey**: 币安API Key（从币安账户API管理获取）
  - **secretKey**: 币安Secret Key（从币安账户API管理获取）
  - **testnet**: 是否使用测试网（true=测试网，false=正式网，**强烈建议先用测试网测试**）
- **trading**: 交易配置
  - **enableAutoTrade**: 是否启用自动交易（true=启用，false=仅报警）
  - **tradeAmount**: 每次交易金额（USDT），建议从10开始测试
  - **maxPosition**: 最大持仓金额（USDT），防止过度持仓

### 获取币安API密钥

1. 登录币安账户
2. 进入 **API管理** 页面
3. 创建新的API密钥
4. **重要**：只授予**现货交易**权限，不要授予提币权限
5. 复制 API Key 和 Secret Key 到配置文件

### 安全建议

⚠️ **重要安全提示**：

1. **首次使用请务必使用测试网**：设置 `api.testnet: true`
2. **从小金额开始**：建议 `tradeAmount: 10` USDT
3. **不要授予提币权限**：API密钥只授予现货交易权限
4. **保护好密钥**：不要将包含密钥的配置文件提交到Git
5. **定期检查交易记录**：查看 `logs/trades-*.json` 文件

## 使用方法

### 方式一：直接运行（开发/测试）

```bash
# 启动监控
npm start
```

或者：

```bash
node binance_monitor.js
```

### 方式二：使用 PM2（生产环境推荐）

PM2 提供了进程管理、自动重启、日志管理等功能，适合在生产环境使用。

```bash
# 使用PM2启动
npm run pm2:start

# 查看运行状态
npm run pm2:status

# 查看实时日志
npm run pm2:logs

# 重启服务
npm run pm2:restart

# 停止服务
npm run pm2:stop

# 删除PM2进程
npm run pm2:delete
```

或者直接使用 PM2 命令：

```bash
# 启动
pm2 start ecosystem.config.js

# 查看状态
pm2 status

# 查看日志
pm2 logs binance-monitor

# 查看实时日志（最后100行）
pm2 logs binance-monitor --lines 100

# 重启
pm2 restart binance-monitor

# 停止
pm2 stop binance-monitor

# 删除
pm2 delete binance-monitor

# 保存PM2进程列表（开机自启）
pm2 save
pm2 startup
```

### PM2 高级功能

```bash
# 监控资源使用情况
pm2 monit

# 查看详细信息
pm2 show binance-monitor

# 清空所有日志
pm2 flush

# 重新加载（零停机重启）
pm2 reload binance-monitor
```

## 日志系统

程序会自动记录所有操作和报警信息到日志文件：

- **日志目录**: `./logs/`（可在config.json中配置）
- **日志文件格式**: `monitor-YYYY-MM-DD.log`（按日期分割）
- **日志级别**: INFO、WARN、ERROR、ALERT
- **PM2日志**: `./logs/pm2-error.log`、`./logs/pm2-out.log`、`./logs/pm2-combined.log`

### 日志内容

- 系统启动和初始化信息
- WebSocket连接状态
- 价格变化和报警信息
- 错误和警告信息

### 查看日志

```bash
# 查看今天的日志
tail -f logs/monitor-$(date +%Y-%m-%d).log

# 查看PM2日志
pm2 logs binance-monitor

# 查看错误日志
tail -f logs/pm2-error.log
```

## 报警机制

当价格涨跌幅超过设定阈值时，程序会：

1. 在控制台输出报警信息
2. 记录到日志文件（ALERT级别）
3. 显示当前价格、涨跌幅、建议操作（买入/卖出）
4. 触发 `onAlert` 回调函数（可在代码中自定义扩展）

### 报警示例

```
🔴 【币安稳定币价格报警】 🔴
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
交易对: USDCUSDT
当前价格: 0.99950000
涨跌幅: -0.0500%
方向: 📉 下跌
建议操作: 买入
时间: 2024/1/1 12:00:00
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

## 策略说明

### 低买高卖策略

- **下跌报警（绿色）**: 当价格下跌超过阈值时，建议**买入**
- **上涨报警（红色）**: 当价格上涨超过阈值时，建议**卖出**

### 使用建议

1. 设置合理的涨跌幅阈值（建议 0.1% - 0.5%）
2. 稳定币价格波动通常很小，阈值设置过大可能错过机会
3. 可以结合其他技术指标进行综合判断
4. 注意交易手续费，确保价差足够覆盖成本

## 扩展功能

### 自定义报警渠道

在 `src/index.js` 中修改 `onAlert` 回调函数，可以添加：

- Telegram Bot 通知
- 邮件通知
- 钉钉/企业微信通知
- 数据库记录
- 自动交易（需要API密钥，注意安全）

示例：

```javascript
// 在 src/index.js 中
const monitor = new BinanceMonitor({
  // ... 其他配置
  onAlert: async (symbol, price, changePercent, isUp, message) => {
    // 发送到Telegram
    // await sendTelegramMessage(message);
    
    // 记录到数据库
    // await saveToDatabase({ symbol, price, changePercent, timestamp: Date.now() });
  }
});
```

## 注意事项

1. ⚠️ **首次使用请务必使用测试网**：设置 `api.testnet: true` 进行测试
2. ⚠️ **从小金额开始**：建议 `tradeAmount: 10` USDT，确认无误后再增加
3. ⚠️ 稳定币价格波动很小，需要设置较小的阈值才能捕捉到机会
4. ⚠️ 实际交易前请充分考虑手续费、滑点等因素
5. ⚠️ **API密钥安全**：只授予现货交易权限，不要授予提币权限
6. ⚠️ **投资有风险，请谨慎操作**：本系统仅提供工具，交易决策需自行承担风险
7. ⚠️ **建议先用测试网测试**：确认策略无误后再使用正式网

## 技术栈

- Node.js
- WebSocket (ws库)
- PM2 (进程管理)
- 币安公开API

## 文件结构

```
.
├── src/                          # 源代码目录
│   ├── index.js                  # 主程序入口
│   ├── utils/                    # 工具类
│   │   └── Logger.js             # 日志工具类
│   ├── services/                 # 服务类
│   │   ├── BinanceAPI.js        # 币安API服务
│   │   ├── WebSocketService.js  # WebSocket服务
│   │   └── AlertService.js      # 报警服务
│   └── monitor/                  # 监控类
│       └── BinanceMonitor.js    # 主监控类
├── binance_monitor.js            # 向后兼容入口（已废弃）
├── config.json                   # 配置文件
├── ecosystem.config.js           # PM2配置文件
├── package.json                  # 项目依赖配置
├── README.md                     # 说明文档
├── .gitignore                    # Git忽略文件
└── logs/                         # 日志目录（自动创建）
    ├── monitor-YYYY-MM-DD.log    # 每日监控日志
    ├── pm2-error.log             # PM2错误日志
    ├── pm2-out.log               # PM2输出日志
    └── pm2-combined.log          # PM2合并日志
```

### 模块说明

- **src/index.js**: 主程序入口，负责初始化和启动监控系统
- **src/utils/Logger.js**: 日志工具类，提供日志记录功能
- **src/services/BinanceAPI.js**: 币安API服务，处理REST API请求
- **src/services/WebSocketService.js**: WebSocket服务，管理WebSocket连接
- **src/services/AlertService.js**: 报警服务，处理价格报警逻辑
- **src/monitor/BinanceMonitor.js**: 主监控类，协调各个服务

## 许可证

MIT

