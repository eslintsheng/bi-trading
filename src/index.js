const BinanceMonitor = require('./monitor/BinanceMonitor');

/**
 * 主程序入口
 */
function main() {
  const config = require('../config.json');
  
  // 检查API配置
  if (config.trading?.enableAutoTrade) {
    if (!config.api?.apiKey || !config.api?.secretKey) {
      console.error('❌ 错误: 启用自动交易需要配置API Key和Secret Key');
      console.error('请在 config.json 中配置 api.apiKey 和 api.secretKey');
      process.exit(1);
    }
    
    console.log('⚠️  警告: 自动交易已启用，将执行真实交易！');
    console.log(`交易金额: ${config.trading.tradeAmount} USDT`);
    console.log(`最大持仓: ${config.trading.maxPosition} USDT`);
    console.log('使用测试网:', config.api.testnet ? '是' : '否');
    console.log('');
  }
  
  const monitor = new BinanceMonitor({
    symbols: config.symbols,
    priceThreshold: config.priceThreshold,
    showRealtimePrice: config.showRealtimePrice || false,
    showBalance: config.showBalance !== false,
    balanceUpdateInterval: config.balanceUpdateInterval || 30000,
    logDir: config.logDir || './logs',
    api: config.api || {},
    trading: config.trading || {},
    onAlert: (symbol, price, changePercent, isUp, message) => {
      // 可以在这里添加自定义报警逻辑
      // 例如：发送到Telegram、邮件、钉钉等
    }
  });
  
  // 启动监控
  monitor.start().catch(error => {
    monitor.logger.error(`启动失败: ${error.message}`);
    process.exit(1);
  });
  
  // 优雅退出
  process.on('SIGINT', () => {
    monitor.stop();
    process.exit(0);
  });
  
  process.on('SIGTERM', () => {
    monitor.stop();
    process.exit(0);
  });
  
  // 捕获未处理的异常
  process.on('uncaughtException', (error) => {
    monitor.logger.error(`未捕获的异常: ${error.message}`);
    monitor.logger.error(error.stack);
    process.exit(1);
  });
  
  process.on('unhandledRejection', (reason, promise) => {
    monitor.logger.error(`未处理的Promise拒绝: ${reason}`);
    process.exit(1);
  });
}

// 如果直接运行此文件，则执行主函数
if (require.main === module) {
  main();
}

module.exports = { BinanceMonitor };

