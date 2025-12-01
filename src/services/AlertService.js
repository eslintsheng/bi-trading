/**
 * 报警服务类
 * 处理价格报警逻辑和报警消息格式化
 */
class AlertService {
  /**
   * @param {Object} config - 配置对象
   * @param {Object} config.logger - Logger实例
   * @param {number} config.priceThreshold - 涨跌幅阈值
   * @param {Function} config.onAlert - 报警回调函数
   */
  constructor(config) {
    this.logger = config.logger;
    this.priceThreshold = config.priceThreshold || 0.001;
    this.onAlert = config.onAlert;
  }

  /**
   * 计算涨跌幅百分比
   * @param {number} currentPrice - 当前价格
   * @param {number} basePrice - 基准价格
   * @returns {number} 涨跌幅百分比
   */
  calculateChangePercent(currentPrice, basePrice) {
    return ((currentPrice - basePrice) / basePrice) * 100;
  }

  /**
   * 检查是否需要发送报警
   * @param {string} symbol - 交易对符号
   * @param {number} currentPrice - 当前价格
   * @param {number} basePrice - 基准价格
   * @param {Object} alertState - 报警状态对象（用于避免重复报警）
   * @returns {Object|null} 报警信息，如果不需要报警则返回null
   */
  checkAlert(symbol, currentPrice, basePrice, alertState) {
    const changePercent = this.calculateChangePercent(currentPrice, basePrice);
    const threshold = this.priceThreshold * 100; // 转换为百分比
    const absChange = Math.abs(changePercent);

    // 检查是否超过涨跌幅阈值
    if (absChange >= threshold) {
      const isUp = changePercent > 0;
      const alertType = isUp ? 'high' : 'low';
      
      // 避免重复报警（同一方向）
      if (!alertState[alertType]) {
        alertState[alertType] = true;
        // 重置另一个方向的报警标志
        alertState[isUp ? 'low' : 'high'] = false;
        
        return {
          symbol,
          price: currentPrice,
          changePercent,
          isUp,
          basePrice
        };
      }
    } else {
      // 价格回到正常范围，重置报警标志
      alertState.high = false;
      alertState.low = false;
    }
    
    return null;
  }

  /**
   * 格式化报警消息
   * @param {Object} alertInfo - 报警信息
   * @returns {string} 格式化后的报警消息
   */
  formatAlertMessage(alertInfo) {
    const { symbol, price, changePercent, isUp } = alertInfo;
    const direction = isUp ? '📈 上涨' : '📉 下跌';
    const action = isUp ? '卖出' : '买入';
    const emoji = isUp ? '🔴' : '🟢';
    
    return `
${emoji} 【币安稳定币价格报警】 ${emoji}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
交易对: ${symbol}
当前价格: ${price.toFixed(8)}
涨跌幅: ${changePercent > 0 ? '+' : ''}${changePercent.toFixed(4)}%
方向: ${direction}
建议操作: ${action}
时间: ${new Date().toLocaleString('zh-CN')}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    `.trim();
  }

  /**
   * 发送报警
   * @param {Object} alertInfo - 报警信息
   */
  async sendAlert(alertInfo) {
    const { symbol, price, changePercent, isUp } = alertInfo;
    const action = isUp ? '卖出' : '买入';
    
    // 格式化消息
    const message = this.formatAlertMessage(alertInfo);
    
    // 输出到控制台
    console.log('\n' + message + '\n');
    
    // 记录到日志文件
    const alertLog = `${symbol} | 价格: ${price.toFixed(8)} | 涨跌幅: ${changePercent > 0 ? '+' : ''}${changePercent.toFixed(4)}% | 操作: ${action}`;
    this.logger.alert(alertLog);
    
    // 触发自定义报警回调（异步执行，不阻塞）
    if (this.onAlert) {
      try {
        await this.onAlert(symbol, price, changePercent, isUp, message);
      } catch (error) {
        this.logger.error(`报警回调执行失败: ${error.message}`);
      }
    }
  }
}

module.exports = AlertService;

