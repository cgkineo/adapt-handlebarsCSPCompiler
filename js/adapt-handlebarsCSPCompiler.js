import { evaluate } from './lib/evaluator';
import { parse } from './lib/parser';

let isCSPEnabled = false;
try {
  Handlebars.compile('')();
} catch (err) {
  isCSPEnabled = true;
}
if (isCSPEnabled) {
  Handlebars.compile = function(template) {
    let value = '';
    const ast = parse(template);
    value = function(...args2) {
      return evaluate(ast, ...args2, { Handlebars, keepPartials: true });
    };
    return value;
  };
}
