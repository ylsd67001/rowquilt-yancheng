'use strict';
// 复用单文件原型中的纯数据函数，避免浏览器和服务端的字段规范漂移。
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const code=html.slice(html.indexOf('const samples='),html.indexOf("let source='',data,"));
const core=vm.runInNewContext(code+'\n;({samples,targets,labelName,aliases,classifier,evalLabels,evalKeys,exam,parse,autoMap,recommend,mergeAdvice,inspect,csv,benchmark,normalize,validateReply,outbound,traps,guardColumn,unusualDiscounts})',{TextEncoder,URL},{timeout:2000});
module.exports={...core,html};
