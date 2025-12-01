/**
 * 余额显示服务类
 * 定期查询并显示账户余额
 */
class BalanceDisplayService {
  /**
   * @param {Object} config - 配置对象
   * @param {Object} config.tradeService - BinanceTradeService实例
   * @param {Object} config.logger - Logger实例
   * @param {string[]} config.symbols - 监控的交易对列表
   * @param {number} config.updateInterval - 更新间隔（毫秒，默认30秒）
   * @param {boolean} config.showBalance - 是否显示余额（默认true）
   */
  constructor(config) {
    this.tradeService = config.tradeService;
    this.logger = config.logger;
    this.symbols = config.symbols || [];
    this.updateInterval = config.updateInterval || 30000; // 默认30秒
    this.showBalance = config.showBalance !== false;
    this.intervalId = null;
    this.lastBalance = new Map(); // 存储上次的余额，用于对比
  }

  /**
   * 获取所有相关资产的余额
   * @returns {Promise<Map<string, number>>} 资产和余额的映射
   */
  async getAllBalances() {
    const balances = new Map();
    
    if (!this.tradeService) {
      return balances;
    }
    
    try {
      // 获取USDT余额
      const usdtBalance = await this.tradeService.getBalance('USDT');
      balances.set('USDT', usdtBalance);
      
      // 获取监控交易对的基础资产余额
      for (const symbol of this.symbols) {
        const baseAsset = symbol.replace('USDT', '');
        if (baseAsset && baseAsset !== 'USDT') {
          try {
            const balance = await this.tradeService.getBalance(baseAsset);
            if (balance > 0.0001) { // 只显示有余额的资产
              balances.set(baseAsset, balance);
            }
          } catch (error) {
            // 忽略获取失败的资产
          }
        }
      }
    } catch (error) {
      this.logger.error(`获取余额失败: ${error.message}`);
    }
    
    return balances;
  }

  /**
   * 格式化余额显示
   * @param {Map<string, number>} balances - 余额映射
   * @returns {string} 格式化后的余额字符串
   */
  formatBalance(balances) {
    if (balances.size === 0) {
      return '💰 账户余额: 无法获取';
    }
    
    const usdtBalance = balances.get('USDT') || 0;
    const timestamp = new Date().toLocaleTimeString('zh-CN');
    
    // 构建余额显示字符串
    let balanceStr = `💰 账户余额 [${timestamp}]: USDT: ${usdtBalance.toFixed(2)}`;
    
    // 显示其他资产余额（如果有）
    const otherAssets = [];
    for (const [asset, balance] of balances.entries()) {
      if (asset !== 'USDT' && balance > 0.0001) {
        otherAssets.push(`${asset}: ${balance.toFixed(8)}`);
      }
    }
    
    if (otherAssets.length > 0) {
      balanceStr += ` | ${otherAssets.join(' | ')}`;
    }
    
    return balanceStr;
  }

  /**
   * 显示余额信息
   */
  async displayBalance() {
    if (!this.showBalance || !this.tradeService) {
      return;
    }
    
    try {
      const balances = await this.getAllBalances();
      
      // 检查余额是否有变化
      let hasChange = false;
      for (const [asset, balance] of balances.entries()) {
        const lastBalance = this.lastBalance.get(asset) || 0;
        if (Math.abs(balance - lastBalance) > 0.01) {
          hasChange = true;
          break;
        }
      }
      
      // 格式化并显示余额
      const balanceStr = this.formatBalance(balances);
      
      // 如果有变化或首次显示，换行显示
      if (hasChange || this.lastBalance.size === 0) {
        console.log(balanceStr);
      } else {
        // 余额无变化，在同一行更新
        process.stdout.write(`\r${balanceStr}`);
      }
      
      // 保存当前余额
      this.lastBalance = new Map(balances);
    } catch (error) {
      this.logger.error(`显示余额失败: ${error.message}`);
    }
  }

  /**
   * 启动余额显示
   */
  start() {
    if (!this.showBalance) {
      this.logger.warn('余额显示已禁用');
      return;
    }
    
    if (!this.tradeService) {
      this.logger.warn('交易服务未初始化，无法显示余额');
      return;
    }
    
    this.logger.info(`余额显示已启动，更新间隔: ${this.updateInterval / 1000}秒`);
    
    // 立即显示一次
    this.displayBalance().catch(error => {
      this.logger.error(`首次显示余额失败: ${error.message}`);
    });
    
    // 定期更新
    this.intervalId = setInterval(() => {
      this.displayBalance().catch(error => {
        this.logger.error(`更新余额失败: ${error.message}`);
      });
    }, this.updateInterval);
  }

  /**
   * 停止余额显示
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * 手动刷新余额显示
   */
  async refresh() {
    await this.displayBalance();
  }
}

module.exports = BalanceDisplayService;

