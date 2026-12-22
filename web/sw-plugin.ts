import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/// Emits sw.js with the exact list of files of this build. It only ever serves
/// that list: Google's answers never go through its cache.
export function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'tagoror-sw',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const hash = createHash('sha256');
        const files = Object.values(bundle)
          .map((f) => f.fileName)
          .sort();
        for (const name of files) {
          const f = bundle[name]!;
          hash.update(name).update(f.type === 'chunk' ? f.code : f.source);
        }
        for (const name of readdirSync(publicDir).sort()) {
          hash.update(name).update(readFileSync(join(publicDir, name)));
          files.push(name);
        }
        const entry = Object.values(bundle).find((f) => f.type === 'chunk' && f.isEntry)!.fileName;
        const source = readFileSync(join(import.meta.dirname, 'sw.template.js'), 'utf8')
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__ENTRY__', entry)
          .replace('[/* FILES */]', JSON.stringify(files.filter((f) => f !== 'index.html')));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}
