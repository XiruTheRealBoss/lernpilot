/**
 * Finds the texts passed to t() and tx(), and compares them with the dictionaries in src/i18n.
 * Run `node scripts/i18n-keys.mjs` to list what is missing or left over in each language.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '..')
const LITERAL = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"`
const CALL = new RegExp(String.raw`(?<![\w.$])tx?\(\s*(${LITERAL})?`, 'g')
const API_ERROR = new RegExp(String.raw`new ApiError\(\s*\d+,\s*'[A-Z_]+',\s*(${LITERAL})`, 'g')

const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((name) => path.join(dir, String(name)))
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !/[\\/]i18n[\\/]index\.ts$/.test(name))
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8')
const unquote = (literal) => new Function(`return ${literal}`)()

/** `keys`: every text to translate. `dynamic`: t() calls without a literal, which only API messages may use. */
export function collect() {
  const keys = new Set()
  const dynamic = []
  for (const name of files('src')) {
    const source = read(name)
    for (const call of source.matchAll(CALL)) {
      if (call[1]) keys.add(unquote(call[1]))
      else dynamic.push(`${name.replaceAll('\\', '/')}: ${source.slice(call.index, call.index + 60).split('\n')[0]}`)
    }
  }
  // The account area shows the messages the API sends.
  for (const name of files('server')) {
    for (const error of read(name).matchAll(API_ERROR)) keys.add(unquote(error[1]))
  }
  return { keys: [...keys].sort(), dynamic }
}

const marks = (text) => [...text.matchAll(/\{\w+\}/g)].map(String).sort().join()

export function problems() {
  const { keys } = collect()
  return ['en', 'de', 'es'].flatMap((language) => {
    const dictionary = JSON.parse(read(`src/i18n/${language}.json`))
    return [
      ...keys.filter((key) => !dictionary[key]).map((key) => `${language}: falta "${key}"`),
      ...Object.keys(dictionary).filter((key) => !keys.includes(key)).map((key) => `${language}: sobra "${key}"`),
      ...keys.filter((key) => dictionary[key] && marks(key) !== marks(dictionary[key])).map((key) => `${language}: valores diferentes em "${key}"`),
    ]
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const list = problems()
  console.log(list.join('\n') || 'Traduções completas.')
  process.exitCode = list.length ? 1 : 0
}
