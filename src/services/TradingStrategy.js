const BinanceTradeService = require('./BinanceTradeService');
const PriceHistoryService = require('./PriceHistoryService');

/**
 * 交易策略类
 * 实现低买高卖的套利策略
 * 新策略：连续下跌后，连续3小时上涨才买入，买入数量为余额的1/4
 */
class TradingStrategy {
  /**
   * @param {Object} config - 配置对象
   * @param {Object} config.tradeService - BinanceTradeService实例
   * @param {Object} config.logger - Logger实例
   * @param {Object} config.trading - 交易配置
   * @param {number} config.trading.tradeAmount - 每次交易金额（USDT）（已废弃，改用余额比例）
   * @param {number} config.trading.maxPosition - 最大持仓金额（USDT）
   * @param {boolean} config.trading.enableAutoTrade - 是否启用自动交易
   * @param {number} config.trading.buyBalanceRatio - 买入时使用的余额比例（默认0.25，即1/4）
   * @param {number} config.trading.downHours - 需要连续下跌的小时数（默认1，已废弃）
   * @param {number} config.trading.upHours - 需要连续上涨的小时数（默认3）
   * @param {number} config.trading.minDownPercent - 最小下跌幅度百分比（默认10%）
   * @param {Object} config.priceHistoryService - PriceHistoryService实例
   */
  constructor(config) {
    this.tradeService = config.tradeService;
    this.logger = config.logger;
    this.tradeAmount = config.trading?.tradeAmount || 10; // 保留用于兼容
    this.maxPosition = config.trading?.maxPosition || 100;
    this.enableAutoTrade = config.trading?.enableAutoTrade || false;
    this.buyBalanceRatio = config.trading?.buyBalanceRatio || 0.25; // 默认1/4
    this.downHours = config.trading?.downHours || 1; // 连续下跌小时数（已废弃，现在不限制）
    this.upHours = config.trading?.upHours || 1; // 连续上涨小时数（必须满足）
    this.minDownPercent = config.trading?.minDownPercent || 2; // 最小下跌幅度百分比（默认10%）
    this.priceHistoryService = config.priceHistoryService;
    
    // 持仓记录
    this.positions = new Map(); // symbol -> { quantity, avgPrice, totalCost }
  }

  /**
   * 检查是否可以交易
   * @param {string} symbol - 交易对符号
   * @param {string} side - 买卖方向（BUY/SELL）
   * @returns {Promise<boolean>} 是否可以交易
   */
  async canTrade(symbol, side) {
    if (!this.enableAutoTrade) {
      return false;
    }
    
    try {
      // 获取账户余额
      const baseAsset = symbol.replace('USDT', '');
      const usdtBalance = await this.tradeService.getBalance('USDT');
      const assetBalance = await this.tradeService.getBalance(baseAsset);
      
      if (side === 'BUY') {
        // 计算买入金额（余额的1/4）
        const buyAmount = usdtBalance * this.buyBalanceRatio;
        
        // 检查USDT余额是否足够
        if (buyAmount < 1) {
          this.logger.warn(`USDT余额不足，买入金额: ${buyAmount.toFixed(2)} < 1`);
          return false;
        }
        
        // 检查是否超过最大持仓
        const position = this.positions.get(symbol) || { totalCost: 0 };
        if (position.totalCost + buyAmount > this.maxPosition) {
          this.logger.warn(`超过最大持仓限制: ${position.totalCost + buyAmount.toFixed(2)} > ${this.maxPosition}`);
          return false;
        }
      } else {
        // 检查资产余额是否足够
        if (assetBalance < 0.0001) {
          this.logger.warn(`${baseAsset}余额不足: ${assetBalance}`);
          return false;
        }
      }
      
      return true;
    } catch (error) {
      this.logger.error(`检查交易条件失败: ${error.message}`);
      return false;
    }
  }

  /**
   * 检查买入条件（新策略：连续下跌后连续3小时上涨）
   * 下跌的小时数是未知的，只要在连续下跌后出现连续上涨即可
   * @param {string} symbol - 交易对符号
   * @returns {boolean} 是否符合买入条件
   */
  checkBuyCondition(symbol) {
    if (!this.priceHistoryService) {
      this.logger.warn('价格历史服务未初始化，无法检查买入条件');
      return false;
    }
    
    // 检查是否有连续下跌后连续上涨的模式
    // 下跌小时数未知，只要在下跌后连续upHours小时上涨即可
    // 且下跌幅度必须超过minDownPercent
    const patternInfo = this.priceHistoryService.hasDownThenUpPattern(
      symbol,
      this.upHours,  // 需要连续上涨的小时数
      24,  // 最多向前查找24小时
      this.minDownPercent  // 最小下跌幅度百分比
    );
    
    if (patternInfo && patternInfo.hasPattern) {
      this.logger.info(`✅ ${symbol} 符合买入条件: 连续${patternInfo.downHours}小时下跌后连续${patternInfo.upHours}小时上涨`);
      this.logger.info(`   下跌: ${patternInfo.downStartPrice.toFixed(8)} → ${patternInfo.downEndPrice.toFixed(8)} (${patternInfo.downChangePercent.toFixed(4)}%，超过最小要求${this.minDownPercent}%)`);
      this.logger.info(`   上涨: ${patternInfo.upStartPrice.toFixed(8)} → ${patternInfo.upEndPrice.toFixed(8)} (${patternInfo.upChangePercent.toFixed(4)}%)`);
      return true;
    } else {
      // 如果找到了模式但下跌幅度不足，记录日志
      if (patternInfo && !patternInfo.hasPattern) {
        this.logger.debug(`⏸️ ${symbol} 有下跌后上涨模式，但下跌幅度不足${this.minDownPercent}%`);
      }
    }
    
    return false;
  }

  /**
   * 执行买入交易
   * @param {string} symbol - 交易对符号
   * @param {number} price - 当前价格
   * @param {number} changePercent - 涨跌幅百分比
   * @returns {Promise<Object|null>} 交易结果
   */
  async executeBuy(symbol, price, changePercent) {
    // 检查买入条件（新策略）
    if (!this.checkBuyCondition(symbol)) {
      this.logger.info(`⏸️ ${symbol} 不符合买入条件，跳过交易`);
      return null;
    }
    
    if (!await this.canTrade(symbol, 'BUY')) {
      return null;
    }
    
    try {
      // 获取USDT余额
      const usdtBalance = await this.tradeService.getBalance('USDT');
      
      // 计算买入金额：余额的1/4
      const buyAmount = usdtBalance * this.buyBalanceRatio;
      
      this.logger.info(`执行买入: ${symbol} 价格: ${price} 跌幅: ${changePercent.toFixed(4)}%`);
      this.logger.info(`USDT余额: ${usdtBalance.toFixed(2)}, 买入金额: ${buyAmount.toFixed(2)} (${(this.buyBalanceRatio * 100).toFixed(0)}%)`);
      
      // 获取最小交易金额
      const minTradeInfo = await this.tradeService.getMinTradeInfo(symbol);
      if (buyAmount < minTradeInfo.minNotional) {
        this.logger.warn(`买入金额 ${buyAmount.toFixed(2)} 小于最小交易金额 ${minTradeInfo.minNotional}`);
        return null;
      }
      
      // 执行买入
      const orderResult = await this.tradeService.buy(symbol, buyAmount);
      
      // 更新持仓记录
      const executedQty = parseFloat(orderResult.executedQty);
      const avgPrice = parseFloat(orderResult.fills?.[0]?.price || price);
      const totalCost = buyAmount;
      
      const position = this.positions.get(symbol) || { quantity: 0, avgPrice: 0, totalCost: 0 };
      const newQuantity = position.quantity + executedQty;
      const newTotalCost = position.totalCost + totalCost;
      const newAvgPrice = newTotalCost / newQuantity;
      
      this.positions.set(symbol, {
        quantity: newQuantity,
        avgPrice: newAvgPrice,
        totalCost: newTotalCost
      });
      
      this.logger.info(`买入成功: ${symbol} 数量: ${executedQty} 均价: ${avgPrice} 总持仓: ${newQuantity}`);
      
      return {
        success: true,
        symbol,
        side: 'BUY',
        quantity: executedQty,
        price: avgPrice,
        amount: totalCost,
        orderId: orderResult.orderId,
        position: this.positions.get(symbol)
      };
    } catch (error) {
      this.logger.error(`买入失败: ${symbol} - ${error.message}`);
      return {
        success: false,
        symbol,
        side: 'BUY',
        error: error.message
      };
    }
  }

  /**
   * 执行卖出交易
   * @param {string} symbol - 交易对符号
   * @param {number} price - 当前价格
   * @param {number} changePercent - 涨跌幅百分比
   * @returns {Promise<Object|null>} 交易结果
   */
  async executeSell(symbol, price, changePercent) {
    if (!await this.canTrade(symbol, 'SELL')) {
      return null;
    }
    
    try {
      const position = this.positions.get(symbol);
      if (!position || position.quantity < 0.0001) {
        this.logger.warn(`没有 ${symbol} 持仓可卖出`);
        return null;
      }
      
      this.logger.info(`执行卖出: ${symbol} 价格: ${price} 涨幅: ${changePercent.toFixed(4)}%`);
      
      // 获取最小交易数量
      const minTradeInfo = await this.tradeService.getMinTradeInfo(symbol);
      if (position.quantity < minTradeInfo.minQty) {
        this.logger.warn(`持仓数量 ${position.quantity} 小于最小交易数量 ${minTradeInfo.minQty}`);
        return null;
      }
      
      // 卖出全部持仓
      const sellQuantity = position.quantity;
      
      // 执行卖出
      const orderResult = await this.tradeService.sell(symbol, sellQuantity);
      
      // 计算盈亏
      const executedQty = parseFloat(orderResult.executedQty);
      const avgPrice = parseFloat(orderResult.fills?.[0]?.price || price);
      const revenue = executedQty * avgPrice;
      const profit = revenue - position.totalCost;
      const profitPercent = (profit / position.totalCost) * 100;
      
      this.logger.info(`卖出成功: ${symbol} 数量: ${executedQty} 价格: ${avgPrice} 收入: ${revenue} 盈亏: ${profit.toFixed(4)} (${profitPercent.toFixed(4)}%)`);
      
      // 清除持仓记录
      this.positions.delete(symbol);
      
      return {
        success: true,
        symbol,
        side: 'SELL',
        quantity: executedQty,
        price: avgPrice,
        revenue: revenue,
        profit: profit,
        profitPercent: profitPercent,
        orderId: orderResult.orderId,
        cost: position.totalCost
      };
    } catch (error) {
      this.logger.error(`卖出失败: ${symbol} - ${error.message}`);
      return {
        success: false,
        symbol,
        side: 'SELL',
        error: error.message
      };
    }
  }

  /**
   * 获取持仓信息
   * @param {string} symbol - 交易对符号（可选）
   * @returns {Object|Map} 持仓信息
   */
  getPositions(symbol) {
    if (symbol) {
      return this.positions.get(symbol);
    }
    return this.positions;
  }

  /**
   * 清除持仓记录
   * @param {string} symbol - 交易对符号（可选，不传则清除所有）
   */
  clearPosition(symbol) {
    if (symbol) {
      this.positions.delete(symbol);
    } else {
      this.positions.clear();
    }
  }
}

module.exports = TradingStrategy;

