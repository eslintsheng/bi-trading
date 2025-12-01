const BinanceAPI = require('../services/BinanceAPI');
const WebSocketService = require('../services/WebSocketService');
const AlertService = require('../services/AlertService');
const BinanceTradeService = require('../services/BinanceTradeService');
const TradingStrategy = require('../services/TradingStrategy');
const TradeRecordService = require('../services/TradeRecordService');
const PriceHistoryService = require('../services/PriceHistoryService');
const BalanceDisplayService = require('../services/BalanceDisplayService');
const Logger = require('../utils/Logger');

/**
 * 币安稳定币现货行情监听和报警系统
 * 监控指定稳定币的价格变化，当涨跌幅超过阈值时发送报警并执行交易
 */
class BinanceMonitor {
  /**
   * @param {Object} config - 配置对象
   * @param {string[]} config.symbols - 要监控的交易对列表
   * @param {number} config.priceThreshold - 涨跌幅阈值（小数形式，0.001表示0.1%）
   * @param {boolean} config.showRealtimePrice - 是否实时显示价格变化
   * @param {string} config.logDir - 日志文件存储目录
   * @param {Function} config.onAlert - 报警回调函数
   * @param {Object} config.trading - 交易配置
   * @param {Object} config.api - API配置
   */
  constructor(config) {
    this.config = config;
    this.symbols = config.symbols || [];
    this.priceThreshold = config.priceThreshold || 0.001;
    this.showRealtimePrice = config.showRealtimePrice || false;
    
    // 初始化日志系统
    this.logger = new Logger(config.logDir || './logs');
    
    // 初始化服务
    this.binanceAPI = new BinanceAPI(this.logger);
    
    // 初始化交易记录服务
    this.tradeRecordService = new TradeRecordService({
      logDir: config.logDir || './logs',
      logger: this.logger
    });
    
    // 初始化价格历史服务（用于策略判断）
    this.priceHistoryService = new PriceHistoryService({
      logger: this.logger
    });
    
    // 初始化交易服务（如果提供了API密钥）
    this.tradeService = null;
    this.tradingStrategy = null;
    this.balanceDisplayService = null;
    
    if (config.api?.apiKey && config.api?.secretKey) {
      try {
        this.tradeService = new BinanceTradeService({
          apiKey: config.api.apiKey,
          secretKey: config.api.secretKey,
          logger: this.logger,
          testnet: config.api.testnet || false
        });
        
        this.tradingStrategy = new TradingStrategy({
          tradeService: this.tradeService,
          logger: this.logger,
          trading: config.trading || {},
          priceHistoryService: this.priceHistoryService
        });
        
        const tradeStatus = this.tradingStrategy.enableAutoTrade ? '已启用' : '已禁用';
        this.logger.info(`✅ 交易服务已初始化，自动交易: ${tradeStatus}`);
        if (this.tradingStrategy.enableAutoTrade) {
          this.logger.info(`   买入比例: ${(this.tradingStrategy.buyBalanceRatio * 100).toFixed(0)}% (余额的1/4)`);
          this.logger.info(`   策略: 连续下跌（跌幅>${this.tradingStrategy.minDownPercent}%）后连续${this.tradingStrategy.upHours}小时上涨才买入`);
          this.logger.info(`   最大持仓: ${this.tradingStrategy.maxPosition} USDT`);
        }
        
        // 初始化余额显示服务
        if (config.showBalance !== false) {
          this.balanceDisplayService = new BalanceDisplayService({
            tradeService: this.tradeService,
            logger: this.logger,
            symbols: this.symbols,
            updateInterval: config.balanceUpdateInterval || 30000, // 默认30秒
            showBalance: true
          });
        }
      } catch (error) {
        this.logger.error(`交易服务初始化失败: ${error.message}`);
      }
    } else {
      this.logger.warn('⚠️ 未配置API密钥，交易功能已禁用');
    }
    
    // 初始化报警服务，集成交易功能
    // 注意：使用箭头函数确保 this 指向正确
    const monitorInstance = this;
    this.alertService = new AlertService({
      logger: this.logger,
      priceThreshold: this.priceThreshold,
      onAlert: async (symbol, price, changePercent, isUp, message) => {
        monitorInstance.logger.info(`🔔 报警触发: ${symbol} ${isUp ? '上涨' : '下跌'} ${changePercent > 0 ? '+' : ''}${changePercent.toFixed(4)}%`);
        
        // 执行交易（如果启用了自动交易）
        if (monitorInstance.tradingStrategy && monitorInstance.tradingStrategy.enableAutoTrade) {
          monitorInstance.logger.info(`💰 开始执行交易: ${symbol} ${isUp ? '卖出' : '买入'}`);
          await monitorInstance.executeTrade(symbol, price, changePercent, isUp);
        } else {
          if (!monitorInstance.tradingStrategy) {
            monitorInstance.logger.warn(`⚠️ 交易策略未初始化，跳过交易`);
          } else if (!monitorInstance.tradingStrategy.enableAutoTrade) {
            monitorInstance.logger.info(`ℹ️ 自动交易未启用，仅报警不交易`);
          }
        }
        
        // 调用用户自定义回调
        if (config.onAlert) {
          try {
            await config.onAlert(symbol, price, changePercent, isUp, message);
          } catch (error) {
            monitorInstance.logger.error(`用户报警回调执行失败: ${error.message}`);
          }
        }
      }
    });
    
    // 状态管理
    this.priceHistory = new Map(); // 存储每个交易对的价格历史
    this.websocketServices = new Map(); // 存储WebSocket服务实例
    this.isRunning = false;
  }

  /**
   * 执行交易
   * @param {string} symbol - 交易对符号
   * @param {number} price - 当前价格
   * @param {number} changePercent - 涨跌幅百分比
   * @param {boolean} isUp - 是否上涨
   */
  async executeTrade(symbol, price, changePercent, isUp) {
    if (!this.tradingStrategy) {
      return;
    }
    
    try {
      let tradeResult = null;
      
      if (isUp) {
        // 价格上涨，执行卖出
        tradeResult = await this.tradingStrategy.executeSell(symbol, price, changePercent);
      } else {
        // 价格下跌，执行买入
        tradeResult = await this.tradingStrategy.executeBuy(symbol, price, changePercent);
      }
      
      if (tradeResult && tradeResult.success) {
        // 保存交易记录
        this.tradeRecordService.saveRecord(tradeResult);
        
        // 记录交易日志
        const tradeLog = `交易成功: ${symbol} ${tradeResult.side} 数量: ${tradeResult.quantity} 价格: ${tradeResult.price}`;
        if (tradeResult.profit !== undefined) {
          this.logger.info(`${tradeLog} 盈亏: ${tradeResult.profit.toFixed(4)} (${tradeResult.profitPercent.toFixed(4)}%)`);
        } else {
          this.logger.info(tradeLog);
        }
      }
    } catch (error) {
      this.logger.error(`执行交易失败: ${symbol} - ${error.message}`);
    }
  }

  /**
   * 初始化价格历史（获取当前价格作为基准）
   */
  async initializePrices() {
    this.logger.info('正在初始化价格基准...');
    
    const priceMap = await this.binanceAPI.getMultiplePrices(this.symbols);
    
    for (const [symbol, price] of priceMap) {
      this.priceHistory.set(symbol, {
        lastPrice: price,
        basePrice: price,
        timestamp: Date.now(),
        alerts: {
          high: false,
          low: false
        }
      });
      this.logger.info(`${symbol}: ${price}`);
    }
  }

  /**
   * 处理WebSocket消息
   * @param {string} symbol - 交易对符号
   * @param {Object} ticker - 价格数据
   */
  handlePriceUpdate(symbol, ticker) {
    const currentPrice = parseFloat(ticker.c); // c是当前价格
    
    if (!currentPrice || isNaN(currentPrice)) {
      return;
    }
    
    const history = this.priceHistory.get(symbol);
    if (!history) {
      return;
    }
    
    // 更新价格历史
    history.lastPrice = currentPrice;
    history.timestamp = Date.now();
    
    // 记录到价格历史服务（按小时记录，用于策略判断）
    if (this.priceHistoryService) {
      this.priceHistoryService.recordPrice(symbol, currentPrice, Date.now());
    }
    
    // 检查报警
    const alertInfo = this.alertService.checkAlert(
      symbol,
      currentPrice,
      history.basePrice,
      history.alerts
    );
    
    if (alertInfo) {
      // 异步发送报警（会触发交易）
      this.alertService.sendAlert(alertInfo).catch(error => {
        this.logger.error(`发送报警失败: ${error.message}`);
      });
    }
    
    // 实时显示价格变化（可选）
    if (this.showRealtimePrice) {
      const changePercent = this.alertService.calculateChangePercent(
        currentPrice,
        history.basePrice
      );
      const changeStr = changePercent > 0 
        ? `+${changePercent.toFixed(4)}%` 
        : `${changePercent.toFixed(4)}%`;
      process.stdout.write(
        `\r${symbol}: ${currentPrice.toFixed(8)} (${changeStr})`
      );
    }
  }

  /**
   * 处理WebSocket错误
   * @param {string} symbol - 交易对符号
   * @param {Error} error - 错误对象
   */
  handleWebSocketError(symbol, error) {
    this.logger.error(`${symbol} WebSocket错误: ${error.message}`);
  }

  /**
   * 处理WebSocket关闭
   * @param {string} symbol - 交易对符号
   */
  handleWebSocketClose(symbol) {
    const wsService = this.websocketServices.get(symbol);
    if (wsService && this.isRunning) {
      wsService.reconnect();
    }
  }

  /**
   * 启动WebSocket连接监听单个交易对
   * @param {string} symbol - 交易对符号
   */
  startSymbolMonitor(symbol) {
    const wsService = new WebSocketService(symbol, {
      logger: this.logger,
      onMessage: (sym, ticker) => this.handlePriceUpdate(sym, ticker),
      onError: (sym, error) => this.handleWebSocketError(sym, error),
      onClose: (sym) => this.handleWebSocketClose(sym),
      reconnectDelay: 5000
    });
    
    this.websocketServices.set(symbol, wsService);
    wsService.connect();
  }

  /**
   * 启动所有监控
   */
  async start() {
    if (this.isRunning) {
      this.logger.warn('监控已在运行中');
      return;
    }
    
    this.logger.info('🚀 启动币安稳定币监控系统...');
    this.logger.info(`监控交易对: ${this.symbols.join(', ')}`);
    this.logger.info(`涨跌幅阈值: ±${(this.priceThreshold * 100).toFixed(2)}%`);
    
    // 初始化价格基准
    await this.initializePrices();
    
    // 启动每个交易对的WebSocket监听
    this.isRunning = true;
    for (const symbol of this.symbols) {
      this.startSymbolMonitor(symbol);
      // 避免同时建立太多连接，稍微延迟
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    // 启动余额显示
    if (this.balanceDisplayService) {
      this.balanceDisplayService.start();
    }
    
    this.logger.info('✅ 所有监控已启动');
  }

  /**
   * 停止所有监控
   */
  stop() {
    this.logger.info('正在停止监控...');
    this.isRunning = false;
    
    // 停止余额显示
    if (this.balanceDisplayService) {
      this.balanceDisplayService.stop();
    }
    
    for (const [symbol, wsService] of this.websocketServices) {
      wsService.close();
    }
    
    this.websocketServices.clear();
    this.logger.info('监控已停止');
  }

  /**
   * 更新基准价格（用于重新计算涨跌幅）
   * @param {string} symbol - 交易对符号
   */
  updateBasePrice(symbol) {
    const history = this.priceHistory.get(symbol);
    if (history) {
      history.basePrice = history.lastPrice;
      history.alerts.high = false;
      history.alerts.low = false;
      this.logger.info(`${symbol} 基准价格已更新为: ${history.basePrice}`);
    }
  }
}

module.exports = BinanceMonitor;

