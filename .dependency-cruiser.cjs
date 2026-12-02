// Which part of the code may import which. `shared` is pure and knows no process; the renderer
// reaches the system only through the bridge the preload script exposes; the scanner process and
// the main process do not depend on each other, and what both need for reaching the system is in
// `node`, which depends on neither. Every rule is an error.
const electron = '(^|node_modules/)electron(/|$)';
const react = '(^|node_modules/)react(-dom)?(/|$)';
const node = '^(node:|fs$|path$|os$|child_process$|net$|dgram$|dns$|crypto$|http$|https$|url$|util$|stream$|events$|worker_threads$)';

module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', comment: 'Modules that import each other cannot be understood or loaded apart.', from: {}, to: { circular: true } },
    {
      name: 'shared-is-pure',
      severity: 'error',
      comment: 'Code in src/shared runs in every process: it imports no Electron, Node, React or process-specific module.',
      from: { path: '^src/shared/' },
      to: { path: [electron, node, react, '^src/(main|renderer|scanner|preload|node)/'] },
    },
    {
      name: 'renderer-reaches-the-system-through-the-bridge',
      severity: 'error',
      comment: 'The renderer imports no Electron, Node, main-process or scanner module.',
      from: { path: '^src/renderer/' },
      to: { path: [electron, node, '^src/(main|scanner|preload|node)/'] },
    },
    {
      name: 'scanner-is-independent-of-main',
      severity: 'error',
      comment: 'The scanner runs in a process of its own and imports nothing from the main process or Electron.',
      from: { path: '^src/scanner/' },
      to: { path: [electron, '^src/(main|renderer|preload)/'] },
    },
    {
      name: 'main-reaches-the-scanner-as-a-process',
      severity: 'error',
      comment: 'The main process starts the scanner as a process of its own and imports nothing of it; what both need is in src/node or src/shared.',
      from: { path: '^src/main/' },
      to: { path: '^src/scanner/' },
    },
    {
      name: 'node-helpers-stand-alone',
      severity: 'error',
      comment: 'What the main process and the scanner share for reaching the system imports neither of them, nor Electron.',
      from: { path: '^src/node/' },
      to: { path: [electron, '^src/(main|renderer|scanner|preload)/'] },
    },
    {
      name: 'main-does-not-import-the-renderer',
      severity: 'error',
      comment: 'The main process imports no renderer module.',
      from: { path: '^src/main/' },
      to: { path: '^src/renderer/' },
    },
    {
      name: 'source-does-not-import-tests',
      severity: 'error',
      comment: 'Application code never imports test code.',
      from: { path: '^src/' },
      to: { path: '^tests/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.web.json' },
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.js', '.json'] },
  },
};
