/**
 * 向后兼容的入口文件
 * 实际入口已迁移到 src/index.js
 * 此文件仅用于向后兼容
 */
const { BinanceMonitor } = require('./src/index.js');

// 导出BinanceMonitor类以保持向后兼容
module.exports = BinanceMonitor;

// 如果直接运行此文件，则执行主函数
if (require.main === module) {
  require('./src/index.js');
}
