# adapt-handlebarsCSPCompiler

Uses compiler from https://github.com/cgkineo/handlebars-csp-compiler

For `default-src` or `script-src` from https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP where `new Function` and `eval()` are disabled by the content security policy, preventing the normal handlebars compiler from working.


### References 
* https://www.getfishtank.com/insights/how-to-use-handlebars-js-when-unsafe-eval-is-disabled
* https://github.com/handlebars-lang/handlebars.js/issues/1934
* https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src#unsafe_eval_expressions
* https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
