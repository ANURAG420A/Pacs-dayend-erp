// Run after Expo prebuild. Validates that generated WebView scripts are JavaScript.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../android/app/src/main/java/com/pacsautomation/dayend/DayEndForegroundService.kt'), 'utf8');
const loader = source.match(/private fun jsLoaderExpr\(\): String = """([\s\S]*?)"""/)[1].trim();
const substitutions = [
  ['${jsLoaderExpr()}', loader],
  ['${JSONObject.quote(expected.lowercase(Locale.US))}', '"ok"'],
  ['${JSONObject.quote(message)}', '"example"'],
  ['${JSONObject.quote(if (kind == "hangfire") "#btnclosefooterday" else "#btnclosefooter")}', '"#btnclosefooter"'],
];
let count = 0;
for (const match of source.matchAll(/private fun (js\w+)\([^\n]*\): String = """([\s\S]*?)"""/g)) {
  let js = match[2].trim();
  for (const [key, value] of substitutions) js = js.replaceAll(key, value);
  new vm.Script(js, {filename: match[1] + '.js'});
  count++;
}
if (count < 10) throw new Error('Missing generated scripts');
console.log('Generated native WebView JavaScript blocks parsed:', count);
