import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const UNSET = '(unset)';

function usage() {
  console.log(
    [
      'Usage: node desktop/scripts/style-snapshot-diff.mjs <labelA> <labelB> [options]',
      '',
      'Options:',
      '  --root <dir>          snapshot root (default ~/sonare-style-snapshots)',
      '  --filter <substr>     only state keys containing substr (repeatable, OR)',
      '  --ignore-props <a,b>  comma-separated CSS properties to skip',
      '  --group               collapse identical differences across states (default)',
      '  --no-group            show differences per state',
      '  --max <n>             max difference lines to print (default 400)',
      '  --json <file>         also write the full ungrouped diff list as JSON',
      '  -h, --help            show this help',
    ].join('\n'),
  );
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  const opts = {
    labels: [],
    root: path.join(os.homedir(), 'sonare-style-snapshots'),
    filters: [],
    ignoreProps: new Set(),
    group: true,
    max: 400,
    json: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    }
    if (arg === '--group') {
      opts.group = true;
    } else if (arg === '--no-group') {
      opts.group = false;
    } else if (
      arg === '--root' ||
      arg === '--filter' ||
      arg === '--ignore-props' ||
      arg === '--max' ||
      arg === '--json'
    ) {
      const value = argv[++i];
      if (value === undefined) fail(`missing value for ${arg}`);
      if (arg === '--root') {
        opts.root = value;
      } else if (arg === '--filter') {
        opts.filters.push(value);
      } else if (arg === '--ignore-props') {
        for (const prop of value.split(',')) {
          const trimmed = prop.trim();
          if (trimmed) opts.ignoreProps.add(trimmed);
        }
      } else if (arg === '--max') {
        if (!/^\d+$/.test(value)) fail(`invalid --max value: ${value}`);
        opts.max = Number(value);
      } else {
        opts.json = value;
      }
    } else if (arg.startsWith('-')) {
      fail(`unknown option: ${arg}`);
    } else {
      opts.labels.push(arg);
    }
  }

  if (opts.labels.length !== 2) fail('expected exactly two labels <labelA> <labelB>');
  return opts;
}

function loadLabel(root, label) {
  const dir = path.join(root, label);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`snapshot label directory not found: ${dir}`);
  }
  const states = new Map();
  for (const entry of fs.readdirSync(dir).sort()) {
    if (!entry.endsWith('.json.gz')) continue;
    const key = entry.slice(0, -'.json.gz'.length);
    const file = path.join(dir, entry);
    let data;
    try {
      data = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
    } catch (err) {
      fail(`failed to read snapshot ${file}: ${err.message}`);
    }
    states.set(key, data);
  }
  return states;
}

function formatValue(value) {
  return value === undefined ? UNSET : String(value);
}

function compareProps(stateKey, elementPath, where, propsA, propsB, ignoreProps, diffs) {
  const keys = new Set([...Object.keys(propsA || {}), ...Object.keys(propsB || {})]);
  for (const prop of [...keys].sort()) {
    if (ignoreProps.has(prop)) continue;
    const a = propsA ? propsA[prop] : undefined;
    const b = propsB ? propsB[prop] : undefined;
    if (a === b) continue;
    diffs.push({
      state: stateKey,
      path: elementPath,
      where,
      prop,
      a: formatValue(a),
      b: formatValue(b),
      kind: 'prop',
    });
  }
}

function diffState(stateKey, snapshotA, snapshotB, ignoreProps) {
  const diffs = [];
  const elementsA = snapshotA.elements || {};
  const elementsB = snapshotB.elements || {};
  const elementPaths = new Set([...Object.keys(elementsA), ...Object.keys(elementsB)]);

  for (const elementPath of [...elementPaths].sort()) {
    const a = elementsA[elementPath];
    const b = elementsB[elementPath];
    if (!a) {
      diffs.push({
        state: stateKey,
        path: elementPath,
        where: 'element',
        prop: '',
        a: 'absent',
        b: 'present',
        kind: 'el',
      });
      continue;
    }
    if (!b) {
      diffs.push({
        state: stateKey,
        path: elementPath,
        where: 'element',
        prop: '',
        a: 'present',
        b: 'absent',
        kind: 'el',
      });
      continue;
    }

    compareProps(stateKey, elementPath, 'base', a.base, b.base, ignoreProps, diffs);

    for (const pseudo of ['::before', '::after']) {
      const hasA = a[pseudo] !== undefined;
      const hasB = b[pseudo] !== undefined;
      if (hasA && !hasB) {
        diffs.push({
          state: stateKey,
          path: elementPath,
          where: pseudo,
          prop: '',
          a: 'present',
          b: 'absent',
          kind: 'pseudo',
        });
      } else if (!hasA && hasB) {
        diffs.push({
          state: stateKey,
          path: elementPath,
          where: pseudo,
          prop: '',
          a: 'absent',
          b: 'present',
          kind: 'pseudo',
        });
      }
      compareProps(stateKey, elementPath, pseudo, a[pseudo], b[pseudo], ignoreProps, diffs);
    }
  }

  const forcedA = snapshotA.forced || {};
  const forcedB = snapshotB.forced || {};
  const pseudoClasses = new Set([...Object.keys(forcedA), ...Object.keys(forcedB)]);

  for (const pseudoClass of [...pseudoClasses].sort()) {
    const mapA = forcedA[pseudoClass] || {};
    const mapB = forcedB[pseudoClass] || {};
    const paths = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);
    for (const elementPath of [...paths].sort()) {
      const subMapA = mapA[elementPath] || {};
      const subMapB = mapB[elementPath] || {};
      const subPaths = new Set([...Object.keys(subMapA), ...Object.keys(subMapB)]);
      for (const subPath of [...subPaths].sort()) {
        const where = subPath === '' ? pseudoClass : `${pseudoClass} ${subPath}`;
        compareProps(stateKey, elementPath, where, subMapA[subPath], subMapB[subPath], ignoreProps, diffs);
      }
    }
  }

  return diffs;
}

function describeRecord(rec) {
  const prefix = rec.kind === 'prop' ? `${rec.path}  [${rec.where}]  ${rec.prop}: ${rec.a} → ${rec.b}` : null;
  if (prefix) return prefix;
  if (rec.kind === 'el') return rec.a === 'present' ? `- ${rec.path}` : `+ ${rec.path}`;
  const change = rec.a === 'present' ? 'removed' : 'added';
  return `${rec.path}  [${rec.where}] ${change}`;
}

function groupKey(rec) {
  if (rec.kind === 'prop') return ['prop', rec.path, rec.where, rec.prop, rec.a, rec.b].join('\u0000');
  if (rec.kind === 'el') return ['el', rec.path, rec.a, rec.b].join('\u0000');
  return ['pseudo', rec.path, rec.where, rec.a, rec.b].join('\u0000');
}

function groupDiffs(diffs) {
  const groups = new Map();
  for (const rec of diffs) {
    const key = groupKey(rec);
    let group = groups.get(key);
    if (!group) {
      group = { rec, states: [] };
      groups.set(key, group);
    }
    if (!group.states.includes(rec.state)) group.states.push(rec.state);
  }
  return [...groups.values()];
}

function printSummary(compared, statesWithDiffs, diffs) {
  console.log('\nSummary');
  console.log(`  States compared: ${compared}`);
  console.log(`  States with differences: ${statesWithDiffs}`);
  console.log(`  Total differing (element, where, prop) entries: ${diffs.length}`);

  const propCounts = new Map();
  const pathCounts = new Map();
  for (const rec of diffs) {
    pathCounts.set(rec.path, (pathCounts.get(rec.path) || 0) + 1);
    if (rec.kind === 'prop') propCounts.set(rec.prop, (propCounts.get(rec.prop) || 0) + 1);
  }

  const topProps = [...propCounts.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 15);
  const topPaths = [...pathCounts.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 10);

  console.log('  Top properties by count:');
  if (topProps.length === 0) console.log('    (none)');
  for (const [prop, count] of topProps) console.log(`    ${prop}: ${count}`);

  console.log('  Top element paths by count:');
  if (topPaths.length === 0) console.log('    (none)');
  for (const [p, count] of topPaths) console.log(`    ${p}: ${count}`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [labelA, labelB] = opts.labels;
  const statesAAll = loadLabel(opts.root, labelA);
  const statesBAll = loadLabel(opts.root, labelB);

  const matchesFilter = (key) => opts.filters.length === 0 || opts.filters.some((substr) => key.includes(substr));
  const keysA = [...statesAAll.keys()].filter(matchesFilter).sort();
  const keysB = [...statesBAll.keys()].filter(matchesFilter).sort();
  const setA = new Set(keysA);
  const setB = new Set(keysB);

  const onlyA = keysA.filter((k) => !setB.has(k));
  const onlyB = keysB.filter((k) => !setA.has(k));
  const common = keysA.filter((k) => setB.has(k));

  console.log(`Style snapshot diff: ${labelA} → ${labelB}`);
  console.log(`Root: ${opts.root}`);

  console.log(`\nStates only in ${labelA}:${onlyA.length === 0 ? ' (none)' : ''}`);
  for (const k of onlyA) console.log(`  - ${k}`);
  console.log(`States only in ${labelB}:${onlyB.length === 0 ? ' (none)' : ''}`);
  for (const k of onlyB) console.log(`  + ${k}`);

  const allDiffs = [];
  const perState = [];
  for (const key of common) {
    const diffs = diffState(key, statesAAll.get(key), statesBAll.get(key), opts.ignoreProps);
    if (diffs.length > 0) perState.push({ key, diffs });
    allDiffs.push(...diffs);
  }

  let printedLines = 0;
  let skippedLines = 0;
  const emit = (line, isDiffLine) => {
    if (isDiffLine && printedLines >= opts.max) {
      skippedLines++;
      return;
    }
    if (isDiffLine) printedLines++;
    console.log(line);
  };

  if (opts.group) {
    const groups = groupDiffs(allDiffs);
    if (groups.length > 0) console.log('\nGrouped differences:');
    for (const group of groups) {
      const examples = group.states.slice(0, 3).join(', ');
      emit(`  ${describeRecord(group.rec)}  ×${group.states.length} states (${examples})`, true);
    }
  } else {
    for (const { key, diffs } of perState) {
      if (printedLines >= opts.max && skippedLines >= 0) {
        skippedLines += diffs.length;
        continue;
      }
      console.log(`\nState: ${key}`);
      for (const rec of diffs) emit(`  ${describeRecord(rec)}`, true);
    }
  }

  if (skippedLines > 0) {
    console.log(`\n... ${skippedLines} more difference lines not shown (--max ${opts.max})`);
  }

  printSummary(common.length, perState.length, allDiffs);

  if (opts.json) {
    const jsonList = allDiffs.map(({ state, path: p, where, prop, a, b }) => ({ state, path: p, where, prop, a, b }));
    try {
      fs.writeFileSync(opts.json, `${JSON.stringify(jsonList, null, 2)}\n`);
    } catch (err) {
      fail(`failed to write JSON file ${opts.json}: ${err.message}`);
    }
    console.log(`\nWrote ${jsonList.length} entries to ${opts.json}`);
  }

  const hasDiff = allDiffs.length > 0 || onlyA.length > 0 || onlyB.length > 0;
  process.exit(hasDiff ? 1 : 0);
}

main();
